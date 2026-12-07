import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/stripe/webhook/route'
import { storeSubscription } from '@/lib/billing/accounts'
import { setStripeForTests } from '@/lib/billing/stripe'
import { applyTestSupabaseEnv, dbReachable, service, SKIP_REASON, TestWorld } from '../helpers/db'
import { FakeStripe, TEST_WEBHOOK_SECRET } from '../helpers/fake-stripe'

/**
 * Issue #135: Stripe's events against the real `billing_accounts` and `story_credit_grants`
 * tables, through the real route and the real signature check. Stripe itself is the fake in
 * test/helpers/fake-stripe.ts.
 */

applyTestSupabaseEnv()
const reachable = await dbReachable()
const world = new TestWorld()
let fake: FakeStripe

const saved = {
  billing: process.env.BILLING_ENABLED,
  credits: process.env.STORY_CREDITS_ENABLED,
  secret: process.env.STRIPE_WEBHOOK_SECRET,
}

beforeEach(() => {
  process.env.BILLING_ENABLED = 'true'
  process.env.STORY_CREDITS_ENABLED = 'true'
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET
  fake = new FakeStripe()
  setStripeForTests(fake.asStripe())
})

afterEach(() => {
  setStripeForTests(null)
  for (const [k, v] of Object.entries({
    BILLING_ENABLED: saved.billing,
    STORY_CREDITS_ENABLED: saved.credits,
    STRIPE_WEBHOOK_SECRET: saved.secret,
  })) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

afterAll(async () => {
  if (reachable) await world.cleanup()
})

if (!reachable) console.warn(`[skip] test/int/billing-webhook.test.ts - ${SKIP_REASON}`)

const DAY = 86_400
const START = Date.UTC(2026, 11, 2) / 1000 // 2026-12-02
const END = Date.UTC(2027, 0, 2) / 1000 // 2027-01-02

/** A family with a Stripe customer on file and a subscription at the fake Stripe. */
async function subscribedFamily(label: string, lookupKey = 'lastten_monthly_15') {
  const fam = await world.createFamily({ label })
  const customer = `cus_${label}_${Date.now().toString(36)}`
  const subscription = `sub_${label}_${Date.now().toString(36)}`
  const { error } = await service().from('billing_accounts').insert({ family_id: fam.familyId, stripe_customer_id: customer })
  if (error) throw new Error(error.message)
  fake.subs.set(subscription, { id: subscription, customer, status: 'active', lookupKey, periodEnd: END })
  return { ...fam, customer, subscription }
}

async function grants(familyId: string) {
  const { data, error } = await service()
    .from('story_credit_grants')
    .select('amount, remaining, reason, expires_at, source_ref')
    .eq('family_id', familyId)
    .neq('reason', 'trial')
  if (error) throw new Error(error.message)
  return data ?? []
}

async function account(familyId: string) {
  const { data } = await service().from('billing_accounts').select('*').eq('family_id', familyId).single()
  return data as Record<string, unknown>
}

async function send(event: Record<string, unknown>, secret?: string) {
  return POST(fake.signedRequest(event, secret))
}

describe.skipIf(!reachable)('issue #135: the Stripe webhook', () => {
  it('VT-B1: a bad or missing signature is refused and changes nothing', async () => {
    const f = await subscribedFamily('b1')
    const event = fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END }))

    const forged = await send(event, 'whsec_someone_else')
    expect(forged.status).toBe(400)

    const unsigned = await POST(new Request('http://localhost/api/stripe/webhook', { method: 'POST', body: JSON.stringify(event) }))
    expect(unsigned.status).toBe(400)

    expect(await grants(f.familyId)).toEqual([])
  })

  it('VT-B2: invoice.paid grants the plan once, expiring one month after the period ends', async () => {
    const f = await subscribedFamily('b2', 'lastten_monthly_35')
    const invoice = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_35', periodStart: START, periodEnd: END })
    const res = await send(fake.event('invoice.paid', invoice))
    expect(res.status).toBe(200)

    const g = await grants(f.familyId)
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ amount: 35, remaining: 35, reason: 'subscription', source_ref: `invoice:${invoice.id}` })
    expect(new Date(g[0]!.expires_at as string).toISOString()).toBe('2027-02-02T00:00:00.000Z')

    // The plan page's state came along with it.
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, subscription_status: 'active', plan: 'monthly_35' })
  })

  it('VT-B2: a renewal grants the next month; a proration invoice grants nothing', async () => {
    const f = await subscribedFamily('b2r')
    await send(fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', billingReason: 'subscription_cycle', periodStart: END, periodEnd: END + 31 * DAY })))
    await send(fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', billingReason: 'subscription_update', periodStart: START, periodEnd: END })))
    const g = await grants(f.familyId)
    expect(g.map((x) => x.amount)).toEqual([15])
  })

  it('a renewal on a price that was replaced (no lookup key any more) still grants its plan', async () => {
    const f = await subscribedFamily('retired', 'lastten_monthly_35')
    const inv = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_35', billingReason: 'subscription_cycle', periodStart: START, periodEnd: END })
    // The line's price as Stripe would expand it once setup-stripe has moved the lookup key on.
    ;(inv.lines.data[0]!.pricing as { price_details: { price: unknown } }).price_details.price = {
      id: 'price_retired_30',
      object: 'price',
      lookup_key: null,
      metadata: { lastten_plan: 'monthly_35', lastten_founder: 'false' },
    }
    expect((await send(fake.event('invoice.paid', inv))).status).toBe(200)
    expect((await grants(f.familyId)).map((g) => g.amount)).toEqual([35])
  })

  it('VT-B3: the same event delivered twice grants once', async () => {
    const f = await subscribedFamily('b3')
    const event = fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END }))
    expect((await send(event)).status).toBe(200)
    expect((await send(event)).status).toBe(200)
    const g = await grants(f.familyId)
    expect(g).toHaveLength(1)
    expect(g[0]!.amount).toBe(15)
  })

  it('VT-B4: subscription events store what Stripe says now, not what the event said', async () => {
    const f = await subscribedFamily('b4')
    // The event carries an old state; Stripe now says the subscription is cancelled.
    fake.subs.set(f.subscription, { ...fake.subs.get(f.subscription)!, status: 'canceled' })
    const stale = fake.event('customer.subscription.updated', { id: f.subscription, object: 'subscription', status: 'active', customer: f.customer })
    expect((await send(stale)).status).toBe(200)
    expect(await account(f.familyId)).toMatchObject({ subscription_status: 'canceled', plan: 'monthly_15' })

    fake.subs.set(f.subscription, { ...fake.subs.get(f.subscription)!, status: 'active', cancelAtPeriodEnd: true })
    await send(fake.event('customer.subscription.updated', { id: f.subscription, object: 'subscription' }))
    const a = await account(f.familyId)
    expect(a).toMatchObject({ subscription_status: 'active', cancel_at_period_end: true })
    expect(new Date(a.current_period_end as string).getTime()).toBe(END * 1000)
  })

  it('VT-B4: a cancelled old subscription does not overwrite a live new one', async () => {
    const f = await subscribedFamily('b4b')
    await send(fake.event('customer.subscription.created', { id: f.subscription, object: 'subscription' }))
    const old = `sub_old_${Date.now().toString(36)}`
    fake.subs.set(old, { id: old, customer: f.customer, status: 'canceled', lookupKey: 'lastten_monthly_35', periodEnd: START })
    await send(fake.event('customer.subscription.deleted', { id: old, object: 'subscription' }))
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, subscription_status: 'active' })
  })

  it('VT-B5: a failed payment grants nothing and the plan shows past_due', async () => {
    const f = await subscribedFamily('b5')
    fake.subs.set(f.subscription, { ...fake.subs.get(f.subscription)!, status: 'past_due' })
    const invoice = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', billingReason: 'subscription_cycle', periodStart: END, periodEnd: END + 31 * DAY })
    expect((await send(fake.event('invoice.payment_failed', invoice))).status).toBe(200)
    expect(await grants(f.familyId)).toEqual([])
    expect(await account(f.familyId)).toMatchObject({ subscription_status: 'past_due' })
  })

  it('VT-B6: a refund or dispute takes back what is left; used stories stay used', async () => {
    const f = await subscribedFamily('b6')
    const invoice = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    await send(fake.event('invoice.paid', invoice))
    // Two stories made from it.
    await service().from('story_credit_grants').update({ remaining: 10 }).eq('source_ref', `invoice:${invoice.id}`)

    fake.invoicePaymentsByPi.set('pi_b6', invoice.id)
    const partial = await send(fake.event('charge.refunded', { id: 'ch_b6', object: 'charge', refunded: false, payment_intent: 'pi_b6' }))
    expect(partial.status).toBe(200)
    expect((await grants(f.familyId))[0]).toMatchObject({ amount: 15, remaining: 10 })

    await send(fake.event('charge.refunded', { id: 'ch_b6', object: 'charge', refunded: true, payment_intent: 'pi_b6' }))
    expect((await grants(f.familyId))[0]).toMatchObject({ amount: 15, remaining: 0 })

    // A dispute on a second month's payment does the same.
    const second = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', billingReason: 'subscription_cycle', periodStart: END, periodEnd: END + 31 * DAY })
    await send(fake.event('invoice.paid', second))
    fake.invoicePaymentsByPi.set('pi_b6b', second.id)
    await send(fake.event('charge.dispute.created', { id: 'dp_b6', object: 'dispute', status: 'needs_response', charge: 'ch_b6b', payment_intent: 'pi_b6b' }))
    const g = await grants(f.familyId)
    expect(g.find((x) => x.source_ref === `invoice:${second.id}`)).toMatchObject({ remaining: 0 })
  })

  it('VT-B7: an event for a customer the app does not know is acknowledged and ignored', async () => {
    const sub = `sub_stranger_${Date.now().toString(36)}`
    fake.subs.set(sub, { id: sub, customer: 'cus_stranger', status: 'active', lookupKey: 'lastten_monthly_15', periodEnd: END })
    const paid = fake.invoice({ customer: 'cus_stranger', subscription: sub, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    expect((await send(fake.event('invoice.paid', paid))).status).toBe(200)
    expect((await send(fake.event('customer.subscription.updated', { id: sub, object: 'subscription' }))).status).toBe(200)
    expect((await send(fake.event('product.created', { id: 'prod_1', object: 'product' }))).status).toBe(200)
    const { count } = await service().from('billing_accounts').select('*', { count: 'exact', head: true }).eq('stripe_customer_id', 'cus_stranger')
    expect(count).toBe(0)
  })

  it('VT-B11: switching billing off still grants a paid renewal; with no webhook secret the route is a 404', async () => {
    // Billing off hides the way to buy; families already subscribed keep paying and keep getting stories.
    process.env.BILLING_ENABLED = 'false'
    const f = await subscribedFamily('b11')
    const renewal = fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', billingReason: 'subscription_cycle', periodStart: START, periodEnd: END }))
    expect((await send(renewal)).status).toBe(200)
    expect((await grants(f.familyId)).map((g) => g.amount)).toEqual([15])

    delete process.env.STRIPE_WEBHOOK_SECRET
    expect((await send(renewal)).status).toBe(404)
  })

  it('a missing Stripe key is a 500 (Stripe retries), not a "bad signature"', async () => {
    setStripeForTests(null)
    const savedKey = process.env.STRIPE_SECRET_KEY
    delete process.env.STRIPE_SECRET_KEY
    try {
      const res = await send(fake.event('product.created', { id: 'prod_1', object: 'product' }))
      expect(res.status).toBe(500)
      expect(await res.text()).toBe('Not configured')
    } finally {
      if (savedKey !== undefined) process.env.STRIPE_SECRET_KEY = savedKey
    }
  })

  it('a proration line for another plan does not decide what a month grants', async () => {
    const f = await subscribedFamily('pror')
    const inv = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', billingReason: 'subscription_cycle', periodStart: START, periodEnd: END, prorationLookupKey: 'lastten_monthly_35' })
    await send(fake.event('invoice.paid', inv))
    expect((await grants(f.familyId)).map((g) => g.amount)).toEqual([15])
  })

  it('a second subscription paid at the same time is cancelled and refunded, never granted', async () => {
    const f = await subscribedFamily('dup')
    await send(fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })))

    const second = `sub_dup2_${Date.now().toString(36)}`
    fake.subs.set(second, { id: second, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_35', periodEnd: END })
    const inv = fake.invoice({ customer: f.customer, subscription: second, lookupKey: 'lastten_monthly_35', periodStart: START, periodEnd: END })
    fake.invoicePaymentsByPi.set('pi_dup2', inv.id)
    const event = fake.event('invoice.paid', inv)
    expect((await send(event)).status).toBe(200)
    expect((await send(event)).status).toBe(200) // delivered twice: one refund

    expect(fake.cancelled).toContain(second)
    expect(fake.refunds.filter((r) => r.payment_intent === 'pi_dup2')).toHaveLength(1)
    expect((await grants(f.familyId)).map((g) => g.amount)).toEqual([15])
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, plan: 'monthly_15' })
  })

  // Issue #144: two Checkout tabs paid in the same instant. Stripe delivers both first invoices
  // together; exactly one subscription is the family's, the other is refunded and cancelled.
  it('VT-D1: two first payments handled at the same instant grant once and refund the other', async () => {
    const ROUNDS = 12
    const families = await Promise.all(
      Array.from({ length: ROUNDS }, async (_, i) => {
        const f = await subscribedFamily(`race${i}`)
        const second = `sub_race${i}b_${Date.now().toString(36)}`
        fake.subs.set(second, { id: second, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_35', periodEnd: END })
        const invA = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
        const invB = fake.invoice({ customer: f.customer, subscription: second, lookupKey: 'lastten_monthly_35', periodStart: START, periodEnd: END })
        fake.invoicePaymentsByPi.set(`pi_race${i}a`, invA.id)
        fake.invoicePaymentsByPi.set(`pi_race${i}b`, invB.id)
        return { ...f, i, second, invA, invB }
      }),
    )

    for (const f of families) {
      const [a, b] = await Promise.all([send(fake.event('invoice.paid', f.invA)), send(fake.event('invoice.paid', f.invB))])
      expect([a.status, b.status]).toEqual([200, 200])
    }

    for (const f of families) {
      const g = await grants(f.familyId)
      const row = await account(f.familyId)
      const refunded = fake.refunds.filter((r) => r.payment_intent === `pi_race${f.i}a` || r.payment_intent === `pi_race${f.i}b`)
      const cancelled = [f.subscription, f.second].filter((s) => fake.cancelled.includes(s))
      // One month granted, one payment refunded, one subscription cancelled: and they agree.
      expect(g, `family ${f.i}: grants`).toHaveLength(1)
      expect(refunded, `family ${f.i}: refunds`).toHaveLength(1)
      expect(cancelled, `family ${f.i}: cancelled`).toHaveLength(1)
      const kept = cancelled[0] === f.second ? { sub: f.subscription, inv: f.invA, pi: `pi_race${f.i}b` } : { sub: f.second, inv: f.invB, pi: `pi_race${f.i}a` }
      expect(row.subscription_id).toBe(kept.sub)
      expect(g[0]!.source_ref).toBe(`invoice:${kept.inv.id}`)
      expect(refunded[0]!.payment_intent).toBe(kept.pi)
    }
  })

  it('VT-D1: the second handler writing after the first has finished still loses', async () => {
    const f = await subscribedFamily('held')
    const second = `sub_held2_${Date.now().toString(36)}`
    fake.subs.set(second, { id: second, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_35', periodEnd: END })
    const invA = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    const invB = fake.invoice({ customer: f.customer, subscription: second, lookupKey: 'lastten_monthly_35', periodStart: START, periodEnd: END })
    fake.invoicePaymentsByPi.set('pi_held_a', invA.id)
    fake.invoicePaymentsByPi.set('pi_held_b', invB.id)

    // The exact bad timing: B reads the family's row while it is empty, and its write is held
    // back until A's whole handler has run.
    let release!: () => void
    const aDone = new Promise<void>((r) => (release = r))
    let bRead!: () => void
    const bHasRead = new Promise<void>((r) => (bRead = r))
    let held = 0
    const realFetch = globalThis.fetch
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')
      if (url.includes('/billing_accounts') && method === 'PATCH' && String(init?.body ?? '').includes(second) && held === 0) {
        held += 1
        bRead()
        await aDone
      }
      return realFetch(input as RequestInfo, init)
    })
    try {
      const b = send(fake.event('invoice.paid', invB))
      // If the write is never caught (the database client stopped using this fetch), say so
      // rather than hang.
      const caught = await Promise.race([bHasRead.then(() => true), b.then(() => false)])
      expect(caught, 'the test caught B’s write to billing_accounts').toBe(true)
      const a = await send(fake.event('invoice.paid', invA))
      release()
      expect(a.status).toBe(200)
      expect((await b).status).toBe(200)
    } finally {
      release()
      spy.mockRestore()
    }
    expect(held, 'the test held B’s write').toBe(1)

    expect((await grants(f.familyId)).map((g) => g.source_ref)).toEqual([`invoice:${invA.id}`])
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, plan: 'monthly_15' })
    expect(fake.refunds.map((r) => r.payment_intent).filter((p) => p.startsWith('pi_held'))).toEqual(['pi_held_b'])
    expect(fake.cancelled).toContain(second)
    expect(fake.cancelled).not.toContain(f.subscription)
  })

  it('VT-D2: a subscription decided on a stale read of the family’s row does not replace the one stored since', async () => {
    const f = await subscribedFamily('stale')
    const second = `sub_stale2_${Date.now().toString(36)}`
    fake.subs.set(second, { id: second, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_35', periodEnd: END })
    const stripe = fake.asStripe()
    // Both handlers read the row while it held no subscription.
    const seen = { family_id: f.familyId, subscription_id: null }
    expect(await storeSubscription(seen, await stripe.subscriptions.retrieve(f.subscription))).toBe(true)
    expect(await storeSubscription(seen, await stripe.subscriptions.retrieve(second))).toBe(false)
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, plan: 'monthly_15' })
    // The same subscription again (a later status change) is still stored.
    fake.subs.get(f.subscription)!.status = 'past_due'
    expect(await storeSubscription({ family_id: f.familyId, subscription_id: f.subscription }, await stripe.subscriptions.retrieve(f.subscription))).toBe(true)
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, subscription_status: 'past_due' })
  })

  // Issue #191: a first payment that never went through (`incomplete`) is not the family's plan.
  it('VT-I1/VT-I2: a paid subscription replaces an unfinished one; if that one is paid later, it is the one refunded', async () => {
    const f = await subscribedFamily('unfin')
    // Tab A: the card was declined. Stripe says `incomplete`, and its created event stored it.
    fake.subs.get(f.subscription)!.status = 'incomplete'
    await send(fake.event('customer.subscription.created', { id: f.subscription, customer: f.customer }))
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, subscription_status: 'incomplete' })

    // Tab B: a second attempt. Its created event arrives while it too is unfinished, and it
    // becomes the attempt in progress.
    const second = `sub_unfin2_${Date.now().toString(36)}`
    fake.subs.set(second, { id: second, customer: f.customer, status: 'incomplete', lookupKey: 'lastten_monthly_35', periodEnd: END })
    await send(fake.event('customer.subscription.created', { id: second, customer: f.customer }))
    expect(await account(f.familyId)).toMatchObject({ subscription_id: second, subscription_status: 'incomplete' })

    // The first attempt expires. It does not push the attempt in progress aside.
    fake.subs.get(f.subscription)!.status = 'incomplete_expired'
    await send(fake.event('customer.subscription.updated', { id: f.subscription, customer: f.customer }))
    expect(await account(f.familyId)).toMatchObject({ subscription_id: second, subscription_status: 'incomplete' })
    fake.subs.get(f.subscription)!.status = 'incomplete'

    // Tab B is paid.
    fake.subs.get(second)!.status = 'active'
    const invB = fake.invoice({ customer: f.customer, subscription: second, lookupKey: 'lastten_monthly_35', periodStart: START, periodEnd: END })
    fake.invoicePaymentsByPi.set('pi_unfin_b', invB.id)
    expect((await send(fake.event('invoice.paid', invB))).status).toBe(200)

    expect(await account(f.familyId)).toMatchObject({ subscription_id: second, subscription_status: 'active', plan: 'monthly_35' })
    expect((await grants(f.familyId)).map((g) => g.amount)).toEqual([35])
    expect(fake.refunds).toEqual([])
    expect(fake.cancelled).toEqual([])

    // The unfinished one's later events do not take the row back.
    await send(fake.event('customer.subscription.updated', { id: f.subscription, customer: f.customer }))
    expect(await account(f.familyId)).toMatchObject({ subscription_id: second })

    // VT-I2: tab A is paid after all. It is the extra one now.
    fake.subs.get(f.subscription)!.status = 'active'
    const invA = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    fake.invoicePaymentsByPi.set('pi_unfin_a', invA.id)
    expect((await send(fake.event('invoice.paid', invA))).status).toBe(200)
    expect(fake.refunds.map((r) => r.payment_intent)).toEqual(['pi_unfin_a'])
    expect(fake.cancelled).toEqual([f.subscription])
    expect((await grants(f.familyId)).map((g) => g.amount)).toEqual([35])
    expect(await account(f.familyId)).toMatchObject({ subscription_id: second, plan: 'monthly_35' })
  })

  it('VT-I4: two paid at the same instant over an unfinished row still grant once', async () => {
    const f = await subscribedFamily('unfinrace')
    fake.subs.get(f.subscription)!.status = 'incomplete'
    await send(fake.event('customer.subscription.created', { id: f.subscription, customer: f.customer }))
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, subscription_status: 'incomplete' })

    // Both tabs are now paid at Stripe; the row still says A is unfinished.
    fake.subs.get(f.subscription)!.status = 'active'
    const second = `sub_unfinrace2_${Date.now().toString(36)}`
    fake.subs.set(second, { id: second, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_35', periodEnd: END })
    const invA = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    const invB = fake.invoice({ customer: f.customer, subscription: second, lookupKey: 'lastten_monthly_35', periodStart: START, periodEnd: END })
    fake.invoicePaymentsByPi.set('pi_unfinrace_a', invA.id)
    fake.invoicePaymentsByPi.set('pi_unfinrace_b', invB.id)

    const [a, b] = await Promise.all([send(fake.event('invoice.paid', invA)), send(fake.event('invoice.paid', invB))])
    expect([a.status, b.status]).toEqual([200, 200])

    // A held the row and is paid, so A is the family's whatever the order: B is the extra one.
    expect((await grants(f.familyId)).map((g) => g.source_ref)).toEqual([`invoice:${invA.id}`])
    expect(fake.refunds.map((r) => r.payment_intent)).toEqual(['pi_unfinrace_b'])
    expect(fake.cancelled).toEqual([second])
    expect(await account(f.familyId)).toMatchObject({ subscription_id: f.subscription, subscription_status: 'active' })
  })

  it('a second subscription whose refund fails once is refunded exactly once when the event comes again', async () => {
    const f = await subscribedFamily('dupretry')
    await send(fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })))

    const second = `sub_dupr_${Date.now().toString(36)}`
    fake.subs.set(second, { id: second, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_15', periodEnd: END })
    const inv = fake.invoice({ customer: f.customer, subscription: second, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    fake.invoicePaymentsByPi.set('pi_dupr', inv.id)
    const event = fake.event('invoice.paid', inv)

    fake.failRefunds = 1
    expect((await send(event)).status).toBe(500) // Stripe will deliver it again
    expect((await send(event)).status).toBe(200)
    expect((await send(event)).status).toBe(200)

    expect(fake.refunds.filter((r) => r.payment_intent === 'pi_dupr')).toHaveLength(1)
    expect(fake.subs.get(second)?.status).toBe('canceled')
    expect((await grants(f.familyId)).map((g) => g.amount)).toEqual([15])
  })

  it('a second subscription with no payment to refund fails loudly, so Stripe tries again', async () => {
    const f = await subscribedFamily('dupnopay')
    await send(fake.event('invoice.paid', fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })))
    const second = `sub_dupn_${Date.now().toString(36)}`
    fake.subs.set(second, { id: second, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_15', periodEnd: END })
    const inv = fake.invoice({ customer: f.customer, subscription: second, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    expect((await send(fake.event('invoice.paid', inv))).status).toBe(500)
    expect(fake.subs.get(second)?.status).toBe('active') // not cancelled without its refund
  })

  it('a dispute that is only an inquiry takes nothing back', async () => {
    const f = await subscribedFamily('inq')
    const inv = fake.invoice({ customer: f.customer, subscription: f.subscription, lookupKey: 'lastten_monthly_15', periodStart: START, periodEnd: END })
    await send(fake.event('invoice.paid', inv))
    fake.invoicePaymentsByPi.set('pi_inq', inv.id)
    await send(fake.event('charge.dispute.created', { id: 'dp_inq', object: 'dispute', status: 'warning_needs_response', charge: 'ch_inq', payment_intent: 'pi_inq' }))
    expect((await grants(f.familyId))[0]).toMatchObject({ remaining: 15 })
  })
})
