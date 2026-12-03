import { z } from 'zod'
import { currentFamily } from '@/lib/auth/session'
import { apiError, apiOk } from '@/lib/http/responses'
import { billingAccountFor, ensureCustomer, hasLivePlan } from './accounts'
import { isOwner } from '@/lib/owner'
import billing from '@/config/billing.json'
import { billingEnabled, isPlanKey, planByKey, TOP_UP } from './config'

const BILLING_CURRENCY: string = billing.currency
import { isFounder, releaseUnusedSeat } from './founder'
import { stripe } from './stripe'

/**
 * Issue #135: `POST /api/billing/checkout` and `POST /api/billing/portal`.
 *
 * Both hand the parent to a page Stripe hosts: no card number ever reaches this server.
 * With billing off both are 404, as if they did not exist.
 */

/** Where Stripe sends the parent back: SITE_URL (lastten.org), else the page's own origin. */
function siteOrigin(request: Request): string {
  const site = process.env.SITE_URL?.trim()
  if (site) {
    try {
      return new URL(site).origin
    } catch {
      // fall through to the request's origin
    }
  }
  return new URL(request.url).origin
}

/**
 * Issue #137: Stripe Tax on every Checkout. The address is asked for when tax needs it, and
 * saved to the customer so renewals are taxed the same way. Stripe collects nothing until the
 * account has a registration (DEPLOY.md). `BILLING_AUTOMATIC_TAX=false` turns it off, for a
 * test account with no tax settings at all.
 */
export function taxParams() {
  if (process.env.BILLING_AUTOMATIC_TAX?.trim().toLowerCase() === 'false') return {}
  return {
    automatic_tax: { enabled: true },
    billing_address_collection: 'auto' as const,
    customer_update: { address: 'auto' as const, name: 'auto' as const },
  }
}

/** A monthly plan by key, or the top-up pack (issue #136). */
const CheckoutBody = z.union([z.object({ plan: z.string() }), z.object({ item: z.literal('top_up') })])

/** The active Stripe price with this lookup key, or null. */
async function priceFor(lookupKey: string, want: { usd: number; monthly: boolean }) {
  const prices = await stripe().prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 })
  const price = prices.data[0] ?? null
  if (!price) return null
  // Issue #137 (owner-approver on #138): never charge a price that is not what config says. A
  // price edited in the Dashboard, or left over from an old setup run, is refused, not sold.
  const ok =
    price.currency === BILLING_CURRENCY &&
    price.unit_amount === Math.round(want.usd * 100) &&
    (want.monthly
      ? price.type === 'recurring' && price.recurring?.interval === 'month' && price.recurring.interval_count === 1
      : price.type === 'one_time')
  if (!ok) {
    console.error(
      `[billing] price ${lookupKey} (${price.id}) does not match config/billing.json: ` +
        `${price.unit_amount} ${price.currency} ${price.type}; run pnpm billing:setup-stripe`,
    )
    return null
  }
  return price
}

export async function handleCheckout(request: Request): Promise<Response> {
  if (!billingEnabled()) return apiError('not_found', 'Not found.')
  const ctx = await currentFamily()
  if (!ctx) return apiError('unauthorized', 'Please sign in.')

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return apiError('invalid_request', 'Choose a plan.', { field: 'plan' })
  }
  const parsed = CheckoutBody.safeParse(raw)
  if (!parsed.success) return apiError('invalid_request', 'Choose a plan.', { field: 'plan' })
  const origin = siteOrigin(request)

  // Issue #136: the pack. One payment, stories that never expire; anyone signed in may buy it,
  // except the owner's family, which has no limit to top up.
  if ('item' in parsed.data) {
    if (isOwner(ctx.user.id)) return apiError('invalid_request', 'Your account has no story limit.', { field: 'item' })
    try {
      const customer = await ensureCustomer({ familyId: ctx.family.id, email: ctx.user.email })
      const price = await priceFor(TOP_UP.lookupKey, { usd: TOP_UP.usd, monthly: false })
      if (!price) return apiError('server_error', 'The pack is not available just now. Please try again later.')
      const session = await stripe().checkout.sessions.create({
        mode: 'payment',
        customer,
        client_reference_id: ctx.family.id,
        line_items: [{ price: price.id, quantity: 1 }],
        ...taxParams(),
        success_url: `${origin}/plans?welcome=1`,
        cancel_url: `${origin}/plans`,
      })
      if (!session.url) return apiError('server_error', 'Could not start checkout. Please try again.')
      return apiOk({ url: session.url, kind: 'checkout' as const })
    } catch (err) {
      console.error('[billing] top-up checkout failed:', err instanceof Error ? err.message : err)
      return apiError('server_error', 'Could not start checkout. Please try again.')
    }
  }

  if (!isPlanKey(parsed.data.plan)) return apiError('invalid_request', 'Choose a plan.', { field: 'plan' })
  const plan = planByKey(parsed.data.plan)

  try {
    // A family with a plan changes it in the portal; a second subscription would bill twice.
    const account = await billingAccountFor(ctx.family.id)
    if (hasLivePlan(account)) {
      const portal = await stripe().billingPortal.sessions.create({
        customer: account!.stripe_customer_id,
        return_url: `${origin}/plans`,
        ...(await portalConfigurationFor(ctx.family.id)),
      })
      return apiOk({ url: portal.url, kind: 'portal' as const })
    }

    const customer = await ensureCustomer({ familyId: ctx.family.id, email: ctx.user.email })
    // Issue #136: a founder pays the founder price; a family with no seat takes a free one.
    // The owner's family is never given a seat. A seat taken here is given back if the
    // checkout then fails to start (no session means no `expired` event would ever free it).
    const hadSeat = await isFounder(ctx.family.id)
    const founder = hadSeat || (await isFounder(ctx.family.id, { claim: !isOwner(ctx.user.id) }))
    const giveBack = async () => {
      if (founder && !hadSeat) await releaseUnusedSeat(ctx.family.id).catch(() => undefined)
    }
    const price = await priceFor(founder ? plan.founderLookupKey : plan.lookupKey, {
      usd: founder ? plan.founderUsd : plan.usd,
      monthly: true,
    }).catch(async (err) => {
      await giveBack()
      throw err
    })
    if (!price) {
      await giveBack()
      return apiError('server_error', 'That plan is not available just now. Please try again later.')
    }

    const session = await stripe()
      .checkout.sessions.create({
      mode: 'subscription',
      customer,
      client_reference_id: ctx.family.id,
      line_items: [{ price: price.id, quantity: 1 }],
      ...taxParams(),
      success_url: `${origin}/plans?welcome=1`,
      cancel_url: `${origin}/plans`,
    })
      .catch(async (err) => {
        await giveBack()
        throw err
      })
    if (!session.url) {
      await giveBack()
      return apiError('server_error', 'Could not start checkout. Please try again.')
    }
    return apiOk({ url: session.url, kind: 'checkout' as const })
  } catch (err) {
    console.error('[billing] checkout failed:', err instanceof Error ? err.message : err)
    return apiError('server_error', 'Could not start checkout. Please try again.')
  }
}

/**
 * Issue #136: which portal a family sees. A founder's portal offers only founder prices, and
 * everyone else's only standard ones, so switching plan keeps the price a family is owed. The
 * two configurations are made by scripts/billing/setup-stripe.ts (#137) and found by their
 * `lastten_portal` metadata; without them Stripe's default portal is used.
 */
let portalConfigs: { standard?: string; founder?: string; at: number } | null = null
/** Re-read now and then, so configurations made or replaced later are picked up. */
const PORTAL_CACHE_MS = 10 * 60_000

export function resetPortalConfigCacheForTests(): void {
  portalConfigs = null
}

async function portalConfigurationFor(familyId: string): Promise<{ configuration?: string }> {
  if (!portalConfigs || Date.now() - portalConfigs.at > PORTAL_CACHE_MS) {
    const found: { standard?: string; founder?: string; at: number } = { at: Date.now() }
    const list = await stripe().billingPortal.configurations.list({ active: true, limit: 100 })
    for (const c of list.data) {
      const kind = c.metadata?.lastten_portal
      if (kind === 'standard' || kind === 'founder') found[kind] = c.id
    }
    // Only a complete answer is kept: before the setup script has run, ask again next time.
    portalConfigs = found.standard && found.founder ? found : null
    if (!portalConfigs) {
      const id = (await isFounder(familyId)) ? found.founder : found.standard
      return id ? { configuration: id } : {}
    }
  }
  const id = (await isFounder(familyId)) ? portalConfigs.founder : portalConfigs.standard
  return id ? { configuration: id } : {}
}

export async function handlePortal(request: Request): Promise<Response> {
  if (!billingEnabled()) return apiError('not_found', 'Not found.')
  const ctx = await currentFamily()
  if (!ctx) return apiError('unauthorized', 'Please sign in.')

  try {
    const account = await billingAccountFor(ctx.family.id)
    if (!account) return apiError('not_found', 'You have no plan yet.')
    const portal = await stripe().billingPortal.sessions.create({
      customer: account.stripe_customer_id,
      return_url: `${siteOrigin(request)}/plans`,
      ...(await portalConfigurationFor(ctx.family.id)),
    })
    return apiOk({ url: portal.url })
  } catch (err) {
    console.error('[billing] portal failed:', err instanceof Error ? err.message : err)
    return apiError('server_error', 'Could not open your plan. Please try again.')
  }
}
