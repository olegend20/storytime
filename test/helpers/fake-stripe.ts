import Stripe from 'stripe'
import { PLANS, TOP_UP } from '@/lib/billing/config'

/** Every price we sell, by lookup key, in cents (issue #136 adds founder prices and the pack). */
const CENTS = new Map<string, number>([
  ...PLANS.flatMap((p) => [[p.lookupKey, p.usd * 100], [p.founderLookupKey, p.founderUsd * 100]] as [string, number][]),
  [TOP_UP.lookupKey, TOP_UP.usd * 100],
])

/**
 * Issue #135: a Stripe stand-in for tests. Holds customers, prices, subscriptions and invoice
 * payments in memory and answers the handful of calls lib/billing makes. Signature checking
 * uses the real SDK (`webhooks`), so a webhook test exercises the real verification.
 *
 * No network: an unexpected call throws, so a test cannot quietly reach Stripe.
 */

export const TEST_WEBHOOK_SECRET = 'whsec_test_secret_for_vitest_only'
const real = new Stripe('sk_test_fake_key_for_signatures_only')

export interface FakeSub {
  id: string
  customer: string
  status: string
  lookupKey: string
  periodEnd: number
  cancelAtPeriodEnd?: boolean
}

export class FakeStripe {
  readonly customers: Array<{ id: string; email?: string; metadata: Record<string, string>; key?: string }> = []
  readonly checkoutSessions: Array<Record<string, unknown>> = []
  readonly portalSessions: Array<{ customer: string; return_url: string; configuration?: string }> = []
  readonly subs = new Map<string, FakeSub>()
  /** payment_intent id -> invoice id */
  readonly invoicePaymentsByPi = new Map<string, string>()
  readonly cancelled: string[] = []
  readonly refunds: Array<{ payment_intent: string; key?: string }> = []
  /** Make the next N refund calls fail, as a Stripe outage would. */
  failRefunds = 0
  private n = 0

  private next(prefix: string) {
    this.n += 1
    return `${prefix}_${Date.now().toString(36)}${this.n}`
  }

  priceId(lookupKey: string) {
    return `price_${lookupKey}`
  }

  /** Lookup keys whose Stripe price has drifted from config (as if edited in the Dashboard). */
  readonly wrongAmount = new Set<string>()

  price(lookupKey: string) {
    const monthly = lookupKey !== TOP_UP.lookupKey
    return {
      id: this.priceId(lookupKey),
      object: 'price',
      lookup_key: lookupKey,
      currency: 'usd',
      unit_amount: (CENTS.get(lookupKey) ?? 0) + (this.wrongAmount.has(lookupKey) ? 100 : 0),
      type: monthly ? 'recurring' : 'one_time',
      ...(monthly ? { recurring: { interval: 'month', interval_count: 1 } } : {}),
    }
  }

  /** Checkout Session id -> its line items (lookup key, quantity) and PaymentIntent. */
  readonly sessionLines = new Map<string, Array<{ lookupKey: string; quantity: number }>>()
  readonly sessionByPi = new Map<string, string>()
  /** Portal configurations, as `billingPortal.configurations.list` returns them. */
  readonly portalConfigs: Array<{ id: string; metadata: Record<string, string> }> = []
  /** Open Checkout Sessions by customer, as `checkout.sessions.list({ customer, status: 'open' })` sees them. */
  readonly openSessions: Array<{ id: string; customer: string; mode: string }> = []
  /** Make every price lookup come back empty (a catalog not set up yet). */
  noPrices = false

  readonly webhooks = real.webhooks

  /** The same object `new Stripe()` would give, for what lib/billing calls. */
  asStripe(): Stripe {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the fake methods close over this store
    const self = this
    return {
      webhooks: real.webhooks,
      customers: {
        async create(params: { email?: string; metadata?: Record<string, string> }, opts?: { idempotencyKey?: string }) {
          const same = opts?.idempotencyKey && self.customers.find((c) => c.key === opts.idempotencyKey)
          if (same) return same
          const c = { id: self.next('cus'), email: params.email, metadata: params.metadata ?? {}, key: opts?.idempotencyKey }
          self.customers.push(c)
          return c
        },
      },
      prices: {
        async list(params: { lookup_keys?: string[] }) {
          if (self.noPrices) return { data: [] }
          return { data: (params.lookup_keys ?? []).filter((k) => CENTS.has(k)).map((k) => self.price(k)) }
        },
        async retrieve(id: string) {
          const key = id.replace(/^price_/, '')
          return self.price(key)
        },
      },
      checkout: {
        sessions: {
          async create(params: Record<string, unknown>) {
            const s = { ...params, id: self.next('cs'), url: `https://checkout.stripe.test/${self.n}` }
            self.checkoutSessions.push(s)
            return s
          },
          async listLineItems(id: string) {
            return {
              data: (self.sessionLines.get(id) ?? []).map((l) => ({ quantity: l.quantity, price: self.price(l.lookupKey) })),
            }
          },
          async list(params: { payment_intent?: string; customer?: string; status?: string }) {
            if (params.customer) return { data: self.openSessions.filter((s) => s.customer === params.customer) }
            const id = params.payment_intent ? self.sessionByPi.get(params.payment_intent) : undefined
            return { data: id ? [{ id }] : [] }
          },
        },
      },
      billingPortal: {
        configurations: {
          async list() {
            return { data: self.portalConfigs }
          },
        },
        sessions: {
          async create(params: { customer: string; return_url: string; configuration?: string }) {
            self.portalSessions.push(params)
            return { id: self.next('bps'), url: `https://billing.stripe.test/${params.customer}` }
          },
        },
      },
      subscriptions: {
        async cancel(id: string) {
          const s = self.subs.get(id)
          // As Stripe does: a subscription already cancelled cannot be cancelled again.
          if (s?.status === 'canceled') throw new Error(`fake stripe: ${id} is already canceled`)
          if (s) s.status = 'canceled'
          self.cancelled.push(id)
          return { id, status: 'canceled' }
        },
        async retrieve(id: string) {
          const s = self.subs.get(id)
          if (!s) throw new Error(`fake stripe: no subscription ${id}`)
          return {
            id: s.id,
            object: 'subscription',
            customer: s.customer,
            status: s.status,
            cancel_at_period_end: s.cancelAtPeriodEnd ?? false,
            items: { data: [{ price: self.price(s.lookupKey), current_period_end: s.periodEnd }] },
          }
        },
      },
      invoicePayments: {
        async list(params: { invoice?: string; payment?: { payment_intent?: string } }) {
          if (params.invoice) {
            const pi = [...self.invoicePaymentsByPi.entries()].find(([, inv]) => inv === params.invoice)?.[0]
            return { data: pi ? [{ invoice: params.invoice, payment: { type: 'payment_intent', payment_intent: pi } }] : [] }
          }
          const inv = params.payment?.payment_intent ? self.invoicePaymentsByPi.get(params.payment.payment_intent) : undefined
          return { data: inv ? [{ invoice: inv }] : [] }
        },
      },
      refunds: {
        async create(params: { payment_intent: string }, opts?: { idempotencyKey?: string }) {
          if (self.failRefunds > 0) {
            self.failRefunds -= 1
            throw new Error('fake stripe: refund failed (outage)')
          }
          if (opts?.idempotencyKey && self.refunds.some((r) => r.key === opts.idempotencyKey)) return { id: 're_dup' }
          self.refunds.push({ payment_intent: params.payment_intent, key: opts?.idempotencyKey })
          return { id: self.next('re') }
        },
      },
    } as unknown as Stripe
  }

  /** A signed webhook request, as Stripe would send it. */
  signedRequest(event: Record<string, unknown>, secret = TEST_WEBHOOK_SECRET): Request {
    const payload = JSON.stringify(event)
    const header = real.webhooks.generateTestHeaderString({ payload, secret })
    return new Request('http://localhost/api/stripe/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': header, 'content-type': 'application/json' },
      body: payload,
    })
  }

  event(type: string, object: Record<string, unknown>) {
    return { id: this.next('evt'), object: 'event', type, api_version: '2026-11-18.endive', data: { object } }
  }

  /** An `invoice.paid` (or other invoice event) body for a subscription invoice. */
  invoice(args: {
    id?: string
    customer: string
    subscription: string
    lookupKey: string
    billingReason?: string
    periodStart: number
    periodEnd: number
    /** A proration line for another plan, placed BEFORE the plan's own line. */
    prorationLookupKey?: string
  }) {
    const proration = args.prorationLookupKey
      ? [
          {
            id: this.next('il'),
            period: { start: args.periodStart, end: args.periodEnd },
            parent: { type: 'subscription_item_details', subscription_item_details: { proration: true } },
            pricing: { type: 'price_details', price_details: { price: this.priceId(args.prorationLookupKey), product: 'prod_x' } },
          },
        ]
      : []
    return {
      id: args.id ?? this.next('in'),
      object: 'invoice',
      customer: args.customer,
      billing_reason: args.billingReason ?? 'subscription_create',
      parent: { type: 'subscription_details', subscription_details: { subscription: args.subscription } },
      lines: {
        data: [
          ...proration,
          {
            id: this.next('il'),
            period: { start: args.periodStart, end: args.periodEnd },
            pricing: { type: 'price_details', price_details: { price: this.priceId(args.lookupKey), product: 'prod_x' } },
          },
        ],
      },
    }
  }
}
