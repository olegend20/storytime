import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTestSupabaseEnv, dbReachable, service, SKIP_REASON, TestWorld } from '../helpers/db'
import { FakeStripe, TEST_WEBHOOK_SECRET } from '../helpers/fake-stripe'

/**
 * Issue #136: the top-up pack and founder prices, against the real `founder_seats` and
 * `story_credit_grants` tables, the real routes and the real webhook signature check.
 */

const session = vi.hoisted(() => ({ ctx: null as null | { familyId: string; userId: string; email: string } }))

vi.mock('@/lib/auth/session', async () => {
  const { service } = await import('../helpers/db')
  return {
    currentFamily: async () =>
      session.ctx
        ? { db: service(), user: { id: session.ctx.userId, email: session.ctx.email }, family: { id: session.ctx.familyId } }
        : null,
  }
})

const { POST: checkout } = await import('@/app/api/billing/checkout/route')
const { POST: portal } = await import('@/app/api/billing/portal/route')
const { POST: webhook } = await import('@/app/api/stripe/webhook/route')
const { setStripeForTests } = await import('@/lib/billing/stripe')
const { resetPortalConfigCacheForTests } = await import('@/lib/billing/handlers')
const { isFounder } = await import('@/lib/billing/founder')
const { switchOnBilling } = await import('@/lib/billing/switch-on')

applyTestSupabaseEnv()
const reachable = await dbReachable()
const world = new TestWorld()
let fake: FakeStripe

const ENV = ['BILLING_ENABLED', 'STORY_CREDITS_ENABLED', 'STRIPE_WEBHOOK_SECRET', 'SITE_URL', 'OWNER_USER_ID'] as const
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]))

beforeEach(() => {
  process.env.BILLING_ENABLED = 'true'
  process.env.STORY_CREDITS_ENABLED = 'true'
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET
  process.env.SITE_URL = 'https://lastten.example'
  delete process.env.OWNER_USER_ID
  fake = new FakeStripe()
  setStripeForTests(fake.asStripe())
  resetPortalConfigCacheForTests()
  session.ctx = null
})

afterEach(() => {
  setStripeForTests(null)
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  }
})

afterAll(async () => {
  if (reachable) await world.cleanup()
})

if (!reachable) console.warn(`[skip] test/int/billing-founder-topup.test.ts - ${SKIP_REASON}`)

const tag = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

function post(body: unknown) {
  return new Request('http://localhost/api/billing/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function signIn(label: string) {
  const fam = await world.createFamily({ label })
  session.ctx = { familyId: fam.familyId, userId: fam.userId, email: fam.email }
  return fam
}

/** A family with a Stripe customer on file. */
async function customerFamily(label: string) {
  const fam = await world.createFamily({ label })
  const customer = `cus_${label}_${tag()}`
  const { error } = await service().from('billing_accounts').insert({ family_id: fam.familyId, stripe_customer_id: customer })
  if (error) throw new Error(error.message)
  return { ...fam, customer }
}

async function grantsOf(familyId: string) {
  const { data } = await service()
    .from('story_credit_grants')
    .select('amount, remaining, reason, expires_at, source_ref')
    .eq('family_id', familyId)
    .neq('reason', 'trial')
    .order('created_at')
  return data ?? []
}

async function seat(familyId: string) {
  const { data } = await service().from('founder_seats').select('*').eq('family_id', familyId).maybeSingle()
  return data as null | { source: string; lapsed_at: string | null; forfeited_at: string | null }
}

/** A paid pack checkout, as Stripe would announce it. */
function packSession(customer: string, opts: { paid?: boolean; quantity?: number } = {}) {
  const id = `cs_pack_${tag()}`
  fake.sessionLines.set(id, [{ lookupKey: 'lastten_topup_10', quantity: opts.quantity ?? 1 }])
  return { id, object: 'checkout.session', mode: 'payment', customer, payment_status: opts.paid === false ? 'unpaid' : 'paid' }
}

describe.skipIf(!reachable)('issue #136: the top-up pack', () => {
  it('starts a one-off Checkout for the pack, for a family with or without a plan', async () => {
    await signIn('t-start')
    const res = await checkout(post({ item: 'top_up' }))
    expect(res.status).toBe(200)
    expect(fake.checkoutSessions[0]).toMatchObject({
      mode: 'payment',
      line_items: [{ price: 'price_lastten_topup_10', quantity: 1 }],
    })
  })

  it('VT-T1: a paid pack grants 10 never-expiring stories, once', async () => {
    const f = await customerFamily('t1')
    const s = packSession(f.customer)
    const event = fake.event('checkout.session.completed', s)
    expect((await webhook(fake.signedRequest(event))).status).toBe(200)
    expect((await webhook(fake.signedRequest(event))).status).toBe(200)
    expect(await grantsOf(f.familyId)).toEqual([
      { amount: 10, remaining: 10, reason: 'top_up', expires_at: null, source_ref: `checkout:${s.id}` },
    ])
  })

  it('VT-T2: an async payment grants only when it succeeds; a failed one grants nothing', async () => {
    const f = await customerFamily('t2')
    const pending = packSession(f.customer, { paid: false })
    await webhook(fake.signedRequest(fake.event('checkout.session.completed', pending)))
    expect(await grantsOf(f.familyId)).toEqual([])

    const failed = packSession(f.customer, { paid: false })
    await webhook(fake.signedRequest(fake.event('checkout.session.async_payment_failed', failed)))
    expect(await grantsOf(f.familyId)).toEqual([])

    await webhook(fake.signedRequest(fake.event('checkout.session.async_payment_succeeded', { ...pending, payment_status: 'paid' })))
    expect((await grantsOf(f.familyId)).map((g) => g.amount)).toEqual([10])
  })

  it('VT-T3: a refunded pack takes back what is left of it', async () => {
    const f = await customerFamily('t3')
    const s = packSession(f.customer)
    await webhook(fake.signedRequest(fake.event('checkout.session.completed', s)))
    await service().from('story_credit_grants').update({ remaining: 7 }).eq('source_ref', `checkout:${s.id}`)
    fake.sessionByPi.set('pi_t3', s.id)
    await webhook(fake.signedRequest(fake.event('charge.refunded', { id: 'ch_t3', object: 'charge', refunded: true, payment_intent: 'pi_t3' })))
    expect(await grantsOf(f.familyId)).toMatchObject([{ amount: 10, remaining: 0 }])
  })

  it('a subscription Checkout completing grants nothing by itself (invoice.paid does)', async () => {
    const f = await customerFamily('t-sub')
    await webhook(fake.signedRequest(fake.event('checkout.session.completed', { id: `cs_${tag()}`, object: 'checkout.session', mode: 'subscription', customer: f.customer, payment_status: 'paid' })))
    expect(await grantsOf(f.familyId)).toEqual([])
  })
})

describe.skipIf(!reachable)('issue #136: founder prices', () => {
  it('VT-F1: seats never go past the limit, even when claimed at the same moment', async () => {
    const { count: held } = await service().from('founder_seats').select('family_id', { count: 'exact', head: true }).is('forfeited_at', null)
    const limit = (held ?? 0) + 3
    const families = await Promise.all([1, 2, 3, 4, 5, 6, 7].map((i) => world.createFamily({ label: `f1-${i}` })))
    const results = await Promise.all(
      families.map((f) =>
        service().rpc('founder_seat', { p_family_id: f.familyId, p_claim: true, p_seats: limit, p_return_days: 60 }),
      ),
    )
    // Other test files add seats to the same database while this runs, so fewer than 3 may win;
    // what must never happen is more than the limit allows.
    expect(results.filter((r) => r.data === true).length).toBeLessThanOrEqual(3)
    const { count: after } = await service().from('founder_seats').select('family_id', { count: 'exact', head: true }).is('forfeited_at', null)
    const ours = (await service().from('founder_seats').select('family_id').in('family_id', families.map((f) => f.familyId))).data ?? []
    expect(ours.length).toBe(results.filter((r) => r.data === true).length)
    expect(after).toBeGreaterThanOrEqual(ours.length)
  })

  it('VT-F2: a founder’s checkout uses the founder price; with no seat, the standard price', async () => {
    const fam = await signIn('f2')
    // A shared database may already hold every seat; the price must follow whichever is true.
    const { count: held } = await service().from('founder_seats').select('family_id', { count: 'exact', head: true }).is('forfeited_at', null)
    const free = (held ?? 0) < 50
    await checkout(post({ plan: 'monthly_35' }))
    expect(fake.checkoutSessions[0]).toMatchObject({
      line_items: [{ price: free ? 'price_lastten_monthly_35_founder' : 'price_lastten_monthly_35', quantity: 1 }],
    })
    if (free) expect(await seat(fam.familyId)).toMatchObject({ source: 'checkout' })

    // A family whose seat was forfeited pays the standard price, and never takes a seat again.
    const other = await signIn('f2-std')
    await service().from('founder_seats').insert({ family_id: other.familyId, lapsed_at: '2020-01-01T00:00:00Z', forfeited_at: '2020-03-01T00:00:00Z' })
    await checkout(post({ plan: 'monthly_35' }))
    expect(fake.checkoutSessions[1]).toMatchObject({ line_items: [{ price: 'price_lastten_monthly_35', quantity: 1 }] })
  })

  it('VT-F2: the owner’s family is never given a seat', async () => {
    const fam = await signIn('f2-owner')
    process.env.OWNER_USER_ID = fam.userId
    await checkout(post({ plan: 'monthly_15' }))
    expect(fake.checkoutSessions[0]).toMatchObject({ line_items: [{ price: 'price_lastten_monthly_15', quantity: 1 }] })
    expect(await seat(fam.familyId)).toBeNull()
  })

  it('VT-F3: back within 60 days keeps the price; after 60 days the seat is forfeited', async () => {
    const f = await customerFamily('f3')
    const sub = `sub_f3_${tag()}`
    await service().from('founder_seats').insert({ family_id: f.familyId })
    fake.subs.set(sub, { id: sub, customer: f.customer, status: 'canceled', lookupKey: 'lastten_monthly_15_founder', periodEnd: 0 })
    await webhook(fake.signedRequest(fake.event('customer.subscription.deleted', { id: sub, object: 'subscription' })))
    const lapsed = await seat(f.familyId)
    expect(lapsed?.lapsed_at).not.toBeNull()
    expect(await isFounder(f.familyId)).toBe(true)

    // 59 days on: still a founder.
    await service().from('founder_seats').update({ lapsed_at: new Date(Date.now() - 59 * 86_400_000).toISOString() }).eq('family_id', f.familyId)
    expect(await isFounder(f.familyId)).toBe(true)
    // 61 days on: forfeited, for good.
    await service().from('founder_seats').update({ lapsed_at: new Date(Date.now() - 61 * 86_400_000).toISOString() }).eq('family_id', f.familyId)
    expect(await isFounder(f.familyId)).toBe(false)
    expect((await seat(f.familyId))?.forfeited_at).not.toBeNull()
    expect(await isFounder(f.familyId, { claim: true })).toBe(false)
  })

  it('VT-F3: a live plan again clears the lapse', async () => {
    const f = await customerFamily('f3b')
    const sub = `sub_f3b_${tag()}`
    await service().from('founder_seats').insert({ family_id: f.familyId, lapsed_at: new Date(Date.now() - 10 * 86_400_000).toISOString() })
    fake.subs.set(sub, { id: sub, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_15_founder', periodEnd: 2_000_000_000 })
    await webhook(fake.signedRequest(fake.event('customer.subscription.created', { id: sub, object: 'subscription' })))
    expect((await seat(f.familyId))?.lapsed_at).toBeNull()
  })

  it('a subscription checkout that expires unpaid gives back a seat it took, but never a switch-on seat', async () => {
    const f = await customerFamily('exp')
    await service().from('founder_seats').insert({ family_id: f.familyId, source: 'checkout' })
    await webhook(fake.signedRequest(fake.event('checkout.session.expired', { id: `cs_${tag()}`, object: 'checkout.session', mode: 'subscription', customer: f.customer })))
    expect(await seat(f.familyId)).toBeNull()

    const g = await customerFamily('exp-on')
    await service().from('founder_seats').insert({ family_id: g.familyId, source: 'switch_on' })
    await webhook(fake.signedRequest(fake.event('checkout.session.expired', { id: `cs_${tag()}`, object: 'checkout.session', mode: 'subscription', customer: g.customer })))
    expect(await seat(g.familyId)).toMatchObject({ source: 'switch_on' })
  })

  it('a founder price on an invoice grants that plan’s stories', async () => {
    const f = await customerFamily('fgrant')
    const sub = `sub_fg_${tag()}`
    fake.subs.set(sub, { id: sub, customer: f.customer, status: 'active', lookupKey: 'lastten_monthly_35_founder', periodEnd: 2_000_000_000 })
    const inv = fake.invoice({ customer: f.customer, subscription: sub, lookupKey: 'lastten_monthly_35_founder', periodStart: 1_900_000_000, periodEnd: 2_000_000_000 })
    await webhook(fake.signedRequest(fake.event('invoice.paid', inv)))
    expect((await grantsOf(f.familyId)).map((g) => g.amount)).toEqual([35])
    const { data } = await service().from('billing_accounts').select('plan').eq('family_id', f.familyId).single()
    expect(data?.plan).toBe('monthly_35')
  })

  it('VT-F5: a founder’s portal offers founder prices; everyone else’s, standard ones', async () => {
    fake.portalConfigs.push({ id: 'bpc_std', metadata: { lastten_portal: 'standard' } }, { id: 'bpc_founder', metadata: { lastten_portal: 'founder' } })
    const founder = await signIn('f5-founder')
    await service().from('billing_accounts').insert({ family_id: founder.familyId, stripe_customer_id: `cus_f5f_${tag()}` })
    await service().from('founder_seats').insert({ family_id: founder.familyId })
    await portal(post({}))

    const standard = await signIn('f5-std')
    await service().from('billing_accounts').insert({ family_id: standard.familyId, stripe_customer_id: `cus_f5s_${tag()}` })
    await portal(post({}))

    expect(fake.portalSessions.map((p) => p.configuration)).toEqual(['bpc_founder', 'bpc_std'])
  })
})

describe.skipIf(!reachable)('issue #136: from the /code-review of PR #139', () => {
  it('a seat is kept while another subscription checkout is still open', async () => {
    const f = await customerFamily('open2')
    await service().from('founder_seats').insert({ family_id: f.familyId, source: 'checkout' })
    fake.openSessions.push({ id: 'cs_still_open', customer: f.customer, mode: 'subscription' })
    await webhook(fake.signedRequest(fake.event('checkout.session.expired', { id: 'cs_gone', object: 'checkout.session', mode: 'subscription', customer: f.customer })))
    expect(await seat(f.familyId)).not.toBeNull()
  })

  it('a seat taken by a checkout that fails to start is given back; one held before is kept', async () => {
    const fam = await signIn('nostart')
    fake.noPrices = true
    const res = await checkout(post({ plan: 'monthly_15' }))
    expect(res.status).toBe(500)
    expect(await seat(fam.familyId)).toBeNull()

    const had = await signIn('nostart-had')
    await service().from('founder_seats').insert({ family_id: had.familyId })
    await checkout(post({ plan: 'monthly_15' }))
    expect(await seat(had.familyId)).not.toBeNull()
  })

  it('an incomplete subscription does not restart a lapsed founder’s 60 days', async () => {
    const f = await customerFamily('incomp')
    const lapsedAt = new Date(Date.now() - 55 * 86_400_000).toISOString()
    await service().from('founder_seats').insert({ family_id: f.familyId, lapsed_at: lapsedAt })
    const sub = `sub_inc_${tag()}`
    fake.subs.set(sub, { id: sub, customer: f.customer, status: 'incomplete', lookupKey: 'lastten_monthly_15_founder', periodEnd: 0 })
    await webhook(fake.signedRequest(fake.event('customer.subscription.created', { id: sub, object: 'subscription' })))
    fake.subs.set(sub, { ...fake.subs.get(sub)!, status: 'incomplete_expired' })
    await webhook(fake.signedRequest(fake.event('customer.subscription.updated', { id: sub, object: 'subscription' })))
    expect(new Date((await seat(f.familyId))!.lapsed_at!).toISOString()).toBe(lapsedAt)
  })

  it('the plans page only reads: a seat past its 60 days shows the standard price and is not written', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: PlansPage } = await import('@/app/plans/page')
    const fam = await signIn('pure')
    await service().from('founder_seats').insert({ family_id: fam.familyId, lapsed_at: new Date(Date.now() - 70 * 86_400_000).toISOString() })
    const html = renderToStaticMarkup(await PlansPage({ searchParams: Promise.resolve({}) }))
    expect(html).toContain('<strong>$5</strong> a month')
    expect(html).not.toContain('founder-price')
    expect((await seat(fam.familyId))?.forfeited_at).toBeNull()
  })

  it('the owner’s family is not offered the pack, and cannot buy it', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: PlansPage } = await import('@/app/plans/page')
    const fam = await signIn('owner-pack')
    process.env.OWNER_USER_ID = fam.userId
    const html = renderToStaticMarkup(await PlansPage({ searchParams: Promise.resolve({}) }))
    expect(html).not.toContain('plans-topup')
    expect((await checkout(post({ item: 'top_up' }))).status).toBe(400)
    expect(fake.checkoutSessions).toHaveLength(0)
  })

  it('switch-on stops when the owner is not named, unless told to go on without', async () => {
    const f = await world.createFamily({ label: 'noowner' })
    delete process.env.OWNER_USER_ID
    await expect(switchOnBilling({ onlyFamilyIds: [f.familyId] })).rejects.toThrow(/OWNER_USER_ID/)
    expect(await grantsOf(f.familyId)).toEqual([])
    const r = await switchOnBilling({ onlyFamilyIds: [f.familyId], allowNoOwner: true })
    expect(r.gifted).toBe(1)
  })

  it('switch-on’s dry run counts seats as they really are', async () => {
    const kept = await world.createFamily({ label: 'dry-kept' })
    const gone = await world.createFamily({ label: 'dry-gone' })
    const owner = await world.createFamily({ label: 'dry-owner' })
    process.env.OWNER_USER_ID = owner.userId
    await service().from('founder_seats').insert([
      { family_id: kept.familyId },
      { family_id: gone.familyId, lapsed_at: '2020-01-01T00:00:00Z', forfeited_at: '2020-03-01T00:00:00Z' },
    ])
    const dry = await switchOnBilling({ dryRun: true, onlyFamilyIds: [kept.familyId, gone.familyId, owner.familyId] })
    expect(dry.founders).toBe(1) // kept counts; the forfeited one does not; the owner is skipped
  })
})

describe.skipIf(!reachable)('issue #136: switching billing on', () => {
  it('VT-F4: every family gets the 10-story thank-you once; seats go oldest first; the owner is skipped', async () => {
    const owner = await world.createFamily({ label: 'sw-owner' })
    const first = await world.createFamily({ label: 'sw-1' })
    const second = await world.createFamily({ label: 'sw-2' })
    process.env.OWNER_USER_ID = owner.userId

    const only = [owner.familyId, first.familyId, second.familyId]
    const dry = await switchOnBilling({ dryRun: true, onlyFamilyIds: only })
    expect(dry.skippedOwner).toBe(true)
    expect(await grantsOf(first.familyId)).toEqual([]) // a dry run changes nothing

    await switchOnBilling({ onlyFamilyIds: only })
    for (const f of [first, second]) {
      expect(await grantsOf(f.familyId)).toEqual([
        { amount: 10, remaining: 10, reason: 'adjustment', expires_at: null, source_ref: `thanks:${f.familyId}` },
      ])
    }
    expect(await grantsOf(owner.familyId)).toEqual([])
    expect(await seat(owner.familyId)).toBeNull()

    // Seats: the shared test database may already hold 50, so only check what was decided.
    const s1 = await seat(first.familyId)
    const s2 = await seat(second.familyId)
    if (s2) expect(s1).not.toBeNull() // never a younger family ahead of an older one
    if (s1) expect(s1.source).toBe('switch_on')

    // Twice: nothing more.
    const again = await switchOnBilling({ onlyFamilyIds: only })
    expect(again.gifted).toBe(0)
    expect((await grantsOf(first.familyId)).length).toBe(1)
  })
})
