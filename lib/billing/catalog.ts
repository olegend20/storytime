import type Stripe from 'stripe'
import billing from '@/config/billing.json'
import { PLANS, TOP_UP } from './config'

/**
 * Issue #137: what Stripe must hold for the app to sell anything, made from
 * `config/billing.json`, and a sync that makes it so. Safe to run again: everything is found
 * by its lookup key (prices) or `lastten_*` metadata (products, portal configurations), and
 * only what differs is changed. Works the same in test and live mode.
 *
 * Prices cannot be edited at Stripe. A price that must change is replaced: the new one takes
 * the lookup key over (`transfer_lookup_key`) and the old one is archived. Existing
 * subscriptions keep the price they were sold (that is what "founder price locked while
 * subscribed" rests on), and the `lastten_*` metadata on that old price is how the webhook
 * still knows which plan it is once the lookup key has moved.
 */

export const TAX_CODE: string = billing.tax.code
export const TAX_BEHAVIOR = billing.tax.behavior as 'exclusive' | 'inclusive'
const CURRENCY = billing.currency

export interface WantedProduct {
  key: string
  name: string
}
export interface WantedPrice {
  lookupKey: string
  productKey: string
  cents: number
  monthly: boolean
  nickname: string
  /** What the price is, kept on the price for good (config.ts `planOfPrice`). */
  metadata: Record<string, string>
}

export function wantedCatalog(): { products: WantedProduct[]; prices: WantedPrice[] } {
  const products: WantedProduct[] = [
    ...PLANS.map((p) => ({ key: p.key, name: `Last Ten — ${p.name}` })),
    { key: 'top_up', name: `Last Ten — ${TOP_UP.name}` },
  ]
  const prices: WantedPrice[] = [
    ...PLANS.flatMap((p) => [
      {
        lookupKey: p.lookupKey,
        productKey: p.key,
        cents: p.usd * 100,
        monthly: true,
        nickname: `${p.name}, $${p.usd}`,
        metadata: { lastten_plan: p.key, lastten_founder: 'false' },
      },
      {
        lookupKey: p.founderLookupKey,
        productKey: p.key,
        cents: p.founderUsd * 100,
        monthly: true,
        nickname: `${p.name}, founder $${p.founderUsd}`,
        metadata: { lastten_plan: p.key, lastten_founder: 'true' },
      },
    ]),
    {
      lookupKey: TOP_UP.lookupKey,
      productKey: 'top_up',
      cents: TOP_UP.usd * 100,
      monthly: false,
      nickname: `${TOP_UP.name}, $${TOP_UP.usd}`,
      metadata: { lastten_item: 'top_up' },
    },
  ]
  return { products, prices }
}

export interface SyncReport {
  changes: string[]
  productIds: Record<string, string>
  priceIds: Record<string, string>
}

function priceMatches(price: Stripe.Price, want: WantedPrice, productId: string): boolean {
  const product = typeof price.product === 'string' ? price.product : price.product.id
  return (
    price.active &&
    product === productId &&
    price.currency === CURRENCY &&
    price.unit_amount === want.cents &&
    price.tax_behavior === TAX_BEHAVIOR &&
    Object.entries(want.metadata).every(([k, v]) => price.metadata?.[k] === v) &&
    (want.monthly
      ? price.type === 'recurring' && price.recurring?.interval === 'month' && price.recurring.interval_count === 1
      : price.type === 'one_time')
  )
}

/** Make Stripe hold the catalog. With `dryRun`, reports what it would change and changes nothing. */
export async function syncCatalog(stripe: Stripe, opts: { dryRun?: boolean } = {}): Promise<SyncReport> {
  const dry = opts.dryRun === true
  const { products, prices } = wantedCatalog()
  const report: SyncReport = { changes: [], productIds: {}, priceIds: {} }

  // ---- products, by metadata.lastten_product
  const existing: Stripe.Product[] = []
  for await (const p of stripe.products.list({ limit: 100 })) existing.push(p)
  for (const want of products) {
    const found = existing.find((p) => p.metadata?.lastten_product === want.key)
    if (!found) {
      report.changes.push(`create product ${want.key} "${want.name}"`)
      if (!dry) {
        const made = await stripe.products.create({
          name: want.name,
          tax_code: TAX_CODE,
          metadata: { lastten_product: want.key },
        })
        report.productIds[want.key] = made.id
      } else report.productIds[want.key] = `(new ${want.key})`
      continue
    }
    report.productIds[want.key] = found.id
    const taxCode = typeof found.tax_code === 'string' ? found.tax_code : found.tax_code?.id
    if (found.name !== want.name || taxCode !== TAX_CODE || !found.active) {
      report.changes.push(`update product ${want.key}`)
      if (!dry) await stripe.products.update(found.id, { name: want.name, tax_code: TAX_CODE, active: true })
    }
  }

  // ---- prices, by lookup key
  for (const want of prices) {
    const productId = report.productIds[want.productKey]!
    const current = (await stripe.prices.list({ lookup_keys: [want.lookupKey], limit: 1 })).data[0]
    if (current && priceMatches(current, want, productId)) {
      report.priceIds[want.lookupKey] = current.id
      continue
    }
    report.changes.push(`${current ? 'replace' : 'create'} price ${want.lookupKey} (${want.cents / 100} ${CURRENCY}${want.monthly ? '/month' : ''})`)
    if (dry) continue
    const made = await stripe.prices.create({
      product: productId,
      currency: CURRENCY,
      unit_amount: want.cents,
      tax_behavior: TAX_BEHAVIOR,
      lookup_key: want.lookupKey,
      transfer_lookup_key: true,
      nickname: want.nickname,
      metadata: want.metadata,
      ...(want.monthly ? { recurring: { interval: 'month', interval_count: 1 } } : {}),
    })
    report.priceIds[want.lookupKey] = made.id
    if (current?.active) await stripe.prices.update(current.id, { active: false })
  }

  // ---- the two portals (issue #136): founders switch between founder prices, others standard.
  if (!dry || Object.keys(report.priceIds).length === prices.length) {
    await syncPortals(stripe, report, dry)
  } else {
    report.changes.push('portal configurations: after the prices exist')
  }
  return report
}

async function syncPortals(stripe: Stripe, report: SyncReport, dry: boolean): Promise<void> {
  // The products a portal offers come back only when expanded.
  const configs: Stripe.BillingPortal.Configuration[] = []
  for await (const c of stripe.billingPortal.configurations.list({
    limit: 100,
    expand: ['data.features.subscription_update.products'],
  }))
    configs.push(c)
  for (const kind of ['standard', 'founder'] as const) {
    const params: Stripe.BillingPortal.ConfigurationCreateParams = {
      business_profile: { headline: 'Last Ten — your plan' },
      metadata: { lastten_portal: kind },
      features: {
        customer_update: { enabled: true, allowed_updates: ['email', 'address'] },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode: 'at_period_end', proration_behavior: 'none' },
        // DECISIONS #244: a plan change takes effect without proration; the new allowance
        // arrives with the next renewal's invoice.
        subscription_update: {
          enabled: true,
          default_allowed_updates: ['price'],
          proration_behavior: 'none',
          products: PLANS.map((p) => ({
            product: report.productIds[p.key]!,
            prices: [report.priceIds[kind === 'founder' ? p.founderLookupKey : p.lookupKey]!],
          })),
        },
      },
    }
    const found = configs.find((c) => c.metadata?.lastten_portal === kind && c.active)
    if (found && portalMatches(found, params)) continue
    report.changes.push(`${found ? 'update' : 'create'} ${kind} portal configuration`)
    if (dry) continue
    if (found) await stripe.billingPortal.configurations.update(found.id, params)
    else await stripe.billingPortal.configurations.create(params)
  }
}

/** The parts of a portal configuration this app decides: which prices, and no proration. */
function portalMatches(found: Stripe.BillingPortal.Configuration, want: Stripe.BillingPortal.ConfigurationCreateParams): boolean {
  const got = found.features.subscription_update
  const wanted = want.features.subscription_update!
  const norm = (ps: ReadonlyArray<{ product: string; prices: readonly string[] }>) =>
    JSON.stringify(ps.map((p) => ({ product: p.product, prices: [...p.prices].sort() })).sort((a, b) => a.product.localeCompare(b.product)))
  const f = found.features
  const allowed = [...(f.customer_update.allowed_updates ?? [])].sort().join()
  return (
    got.enabled &&
    got.proration_behavior === 'none' &&
    [...(got.default_allowed_updates ?? [])].join() === 'price' &&
    norm(got.products ?? []) === norm((wanted.products as Array<{ product: string; prices: string[] }>) ?? []) &&
    f.subscription_cancel.enabled &&
    f.subscription_cancel.mode === 'at_period_end' &&
    f.subscription_cancel.proration_behavior === 'none' &&
    // The address is what tax is worked out from: a parent must be able to correct it.
    f.customer_update.enabled &&
    allowed === ['address', 'email'].sort().join() &&
    f.invoice_history.enabled &&
    f.payment_method_update.enabled &&
    found.business_profile?.headline === want.business_profile?.headline
  )
}
