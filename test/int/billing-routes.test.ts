import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyTestSupabaseEnv, anon, dbReachable, service, SKIP_REASON, TestWorld } from '../helpers/db'
import { FakeStripe } from '../helpers/fake-stripe'

/**
 * Issue #135: `POST /api/billing/checkout` and `POST /api/billing/portal`, against the real
 * `billing_accounts` table and its RLS. The signed-in family is set per test.
 */

const session = vi.hoisted(() => ({ ctx: null as null | { familyId: string; userId: string; email: string } }))

vi.mock('@/lib/auth/session', async () => {
  const { service } = await import('../helpers/db')
  return {
    currentFamily: async () =>
      session.ctx
        ? {
            db: service(),
            user: { id: session.ctx.userId, email: session.ctx.email },
            family: { id: session.ctx.familyId },
          }
        : null,
  }
})

const { POST: checkout } = await import('@/app/api/billing/checkout/route')
const { POST: portal } = await import('@/app/api/billing/portal/route')
const { setStripeForTests } = await import('@/lib/billing/stripe')

applyTestSupabaseEnv()
const reachable = await dbReachable()
const world = new TestWorld()
let fake: FakeStripe

const saved = { billing: process.env.BILLING_ENABLED, credits: process.env.STORY_CREDITS_ENABLED, site: process.env.SITE_URL }

beforeEach(() => {
  process.env.BILLING_ENABLED = 'true'
  process.env.STORY_CREDITS_ENABLED = 'true'
  process.env.SITE_URL = 'https://lastten.example'
  fake = new FakeStripe()
  setStripeForTests(fake.asStripe())
  session.ctx = null
})

afterEach(() => {
  setStripeForTests(null)
  for (const [k, v] of Object.entries({ BILLING_ENABLED: saved.billing, STORY_CREDITS_ENABLED: saved.credits, SITE_URL: saved.site })) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

afterAll(async () => {
  if (reachable) await world.cleanup()
})

if (!reachable) console.warn(`[skip] test/int/billing-routes.test.ts - ${SKIP_REASON}`)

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

describe.skipIf(!reachable)('issue #135: checkout and portal', () => {
  it('VT-B8: needs a session', async () => {
    expect((await checkout(post({ plan: 'monthly_15' }))).status).toBe(401)
    expect((await portal(post({}))).status).toBe(401)
  })

  it('VT-B8: takes only a known plan', async () => {
    await signIn('b8-plan')
    for (const body of [{}, { plan: 'monthly_999' }, { plan: 'lastten_monthly_15' }, { plan: 5 }]) {
      const res = await checkout(post(body))
      expect(res.status).toBe(400)
    }
    expect(fake.checkoutSessions).toHaveLength(0)
  })

  it('VT-B8: one Stripe customer per family, and a subscription-mode Checkout URL', async () => {
    const fam = await signIn('b8')
    // Issue #136: a founder, set here rather than depending on a free seat in a shared database.
    await service().from('founder_seats').insert({ family_id: fam.familyId })
    const first = await checkout(post({ plan: 'monthly_15' }))
    expect(first.status).toBe(200)
    const body = (await first.json()) as { url: string; kind: string }
    expect(body.kind).toBe('checkout')
    expect(body.url).toMatch(/^https:\/\/checkout\.stripe\.test\//)

    const second = await checkout(post({ plan: 'monthly_35' }))
    expect(second.status).toBe(200)
    expect(fake.customers).toHaveLength(1)
    expect(fake.customers[0]).toMatchObject({ email: fam.email, metadata: { family_id: fam.familyId } })

    const [a, b] = fake.checkoutSessions
    expect(a).toMatchObject({
      mode: 'subscription',
      customer: fake.customers[0]!.id,
      client_reference_id: fam.familyId,
      line_items: [{ price: 'price_lastten_monthly_15_founder', quantity: 1 }],
      success_url: 'https://lastten.example/plans?welcome=1',
      cancel_url: 'https://lastten.example/plans',
    })
    expect(b).toMatchObject({ line_items: [{ price: 'price_lastten_monthly_35_founder', quantity: 1 }] })
    // Stripe's guidance: payment methods are chosen dynamically, never listed.
    expect(a).not.toHaveProperty('payment_method_types')

    const { data } = await service().from('billing_accounts').select('stripe_customer_id').eq('family_id', fam.familyId)
    expect(data).toEqual([{ stripe_customer_id: fake.customers[0]!.id }])
  })

  it('VT-X3 (issue #137): every Checkout asks Stripe Tax and collects the billing address', async () => {
    await signIn('x3')
    await checkout(post({ plan: 'monthly_15' }))
    await checkout(post({ item: 'top_up' }))
    expect(fake.checkoutSessions).toHaveLength(2)
    for (const s of fake.checkoutSessions) {
      expect(s).toMatchObject({
        automatic_tax: { enabled: true },
        billing_address_collection: 'auto',
        customer_update: { address: 'auto', name: 'auto' },
      })
    }
    // Off only when asked (a test account with no tax settings).
    process.env.BILLING_AUTOMATIC_TAX = 'false'
    try {
      await checkout(post({ item: 'top_up' }))
      expect(fake.checkoutSessions[2]).not.toHaveProperty('automatic_tax')
    } finally {
      delete process.env.BILLING_AUTOMATIC_TAX
    }
  })

  it('a Stripe price that does not match config/billing.json is never sold', async () => {
    const fam = await signIn('drift')
    await service().from('founder_seats').insert({ family_id: fam.familyId })
    fake.wrongAmount.add('lastten_monthly_15_founder')
    fake.wrongAmount.add('lastten_topup_10')
    expect((await checkout(post({ plan: 'monthly_15' }))).status).toBe(500)
    expect((await checkout(post({ item: 'top_up' }))).status).toBe(500)
    expect(fake.checkoutSessions).toHaveLength(0)
    // The founder seat this family already held is kept.
    const { data } = await service().from('founder_seats').select('family_id').eq('family_id', fam.familyId)
    expect(data).toHaveLength(1)
  })

  it('VT-B9: a family with a live plan is sent to the portal, never into a second subscription', async () => {
    const fam = await signIn('b9')
    await service().from('billing_accounts').insert({
      family_id: fam.familyId,
      stripe_customer_id: 'cus_b9_' + Date.now().toString(36),
      subscription_id: 'sub_b9_' + Date.now().toString(36),
      subscription_status: 'past_due',
      plan: 'monthly_15',
    })
    const res = await checkout(post({ plan: 'monthly_35' }))
    expect(res.status).toBe(200)
    expect(((await res.json()) as { kind: string }).kind).toBe('portal')
    expect(fake.checkoutSessions).toHaveLength(0)
  })

  it('VT-I3 (issue #191): a family whose only payment attempt never went through gets a new Checkout, not the portal', async () => {
    const fam = await signIn('i3')
    await service().from('billing_accounts').insert({
      family_id: fam.familyId,
      stripe_customer_id: 'cus_i3_' + Date.now().toString(36),
      subscription_id: 'sub_i3_' + Date.now().toString(36),
      subscription_status: 'incomplete',
      plan: 'monthly_15',
    })
    const res = await checkout(post({ plan: 'monthly_35' }))
    expect(res.status).toBe(200)
    expect(((await res.json()) as { kind: string }).kind).toBe('checkout')
    expect(fake.checkoutSessions).toHaveLength(1)
    expect(fake.portalSessions).toHaveLength(0)
  })

  it('VT-B10: the portal opens for the family’s own customer only', async () => {
    const other = await world.createFamily({ label: 'b10-other' })
    await service().from('billing_accounts').insert({ family_id: other.familyId, stripe_customer_id: 'cus_b10_other_' + Date.now().toString(36) })

    const fam = await signIn('b10')
    expect((await portal(post({}))).status).toBe(404) // no customer yet

    const mine = 'cus_b10_mine_' + Date.now().toString(36)
    await service().from('billing_accounts').insert({ family_id: fam.familyId, stripe_customer_id: mine })
    const res = await portal(post({}))
    expect(res.status).toBe(200)
    expect(fake.portalSessions).toEqual([{ customer: mine, return_url: 'https://lastten.example/plans' }])
  })

  it('VT-B11: with billing off both routes are 404 and Stripe is never called', async () => {
    await signIn('b11')
    for (const v of ['false', '', undefined]) {
      if (v === undefined) delete process.env.BILLING_ENABLED
      else process.env.BILLING_ENABLED = v
      expect((await checkout(post({ plan: 'monthly_15' }))).status).toBe(404)
      expect((await portal(post({}))).status).toBe(404)
    }
    // Billing on but balances off is still off: a plan would have nothing to grant to.
    process.env.BILLING_ENABLED = 'true'
    process.env.STORY_CREDITS_ENABLED = 'false'
    expect((await checkout(post({ plan: 'monthly_15' }))).status).toBe(404)
    expect(fake.customers).toHaveLength(0)
  })
})

describe.skipIf(!reachable)('issue #135: billing_accounts RLS', () => {
  it('VT-B12: a family reads its own row, writes none, and cannot see another’s', async () => {
    const mine = await world.createFamily({ label: 'b12-mine' })
    const theirs = await world.createFamily({ label: 'b12-theirs' })
    const tag = Date.now().toString(36)
    await service().from('billing_accounts').insert([
      { family_id: mine.familyId, stripe_customer_id: `cus_b12m_${tag}` },
      { family_id: theirs.familyId, stripe_customer_id: `cus_b12t_${tag}` },
    ])

    // TestWorld users get a random password; set a known one to sign in as this parent.
    const client = anon()
    await service().auth.admin.updateUserById(mine.userId, { password: `pw-${tag}-secure` })
    const { error: signInError } = await client.auth.signInWithPassword({ email: mine.email, password: `pw-${tag}-secure` })
    if (signInError) throw new Error(signInError.message)

    const { data: rows } = await client.from('billing_accounts').select('family_id, stripe_customer_id')
    expect(rows).toEqual([{ family_id: mine.familyId, stripe_customer_id: `cus_b12m_${tag}` }])

    const upd = await client.from('billing_accounts').update({ subscription_status: 'active' }).eq('family_id', mine.familyId).select()
    expect(upd.data ?? []).toEqual([])
    const ins = await client.from('billing_accounts').insert({ family_id: mine.familyId, stripe_customer_id: `cus_b12x_${tag}` })
    expect(ins.error).not.toBeNull()

    const { data: after } = await service().from('billing_accounts').select('subscription_status').eq('family_id', mine.familyId).single()
    expect(after?.subscription_status).toBeNull()

    const rpc = await client.rpc('revoke_story_credits', { p_source_ref: `trial:${mine.familyId}` })
    expect(rpc.error).not.toBeNull()
  })
})

describe.skipIf(!reachable)('issue #135: the plans page', () => {
  async function render(searchParams: Record<string, string> = {}) {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: PlansPage } = await import('@/app/plans/page')
    return renderToStaticMarkup(await PlansPage({ searchParams: Promise.resolve(searchParams) }))
  }

  it('VT-B14: shows both plans with their prices and the balance', async () => {
    const fam = await signIn('b14')
    await service().from('founder_seats').insert({ family_id: fam.familyId })
    const html = await render()
    expect(html).toContain('data-testid="plan-monthly_15"')
    expect(html).toContain('data-testid="plan-monthly_35"')
    expect(html).toContain('15 stories a month')
    // Issue #136: a family that would get a founder seat is shown the founder price.
    expect(html).toContain('<strong>$4</strong> a month')
    expect(html).toContain('usually $10')
    expect(html).toContain('data-testid="plans-topup"')
    // The three free stories.
    expect(html).toMatch(/You have <strong>3<\/strong> stories left/)
    // VT-FT6 (issue #152): Free is shown as the family's plan now, with the fairy tales.
    expect(html).toContain('data-testid="plan-free"')
    expect(html).toContain('3 new stories every month')
    expect(html).toContain('href="/fairytales"')
  })

  it('VT-I3 (issue #191): an unfinished payment shows the plans to choose and says nothing was charged', async () => {
    const fam = await signIn('i3page')
    await service().from('billing_accounts').insert({
      family_id: fam.familyId,
      stripe_customer_id: 'cus_i3p_' + Date.now().toString(36),
      subscription_id: 'sub_i3p_' + Date.now().toString(36),
      subscription_status: 'incomplete',
      plan: 'monthly_15',
    })
    const html = await render()
    expect(html).toContain('data-testid="plans-choose"')
    expect(html).toContain('data-testid="plans-unfinished"')
    expect(html).toContain('nothing has been charged')
    expect(html).not.toContain('data-testid="plans-current"')
  })

  it('VT-B14: a subscribed family sees its plan and Manage plan instead', async () => {
    const fam = await signIn('b14-sub')
    await service().from('billing_accounts').insert({
      family_id: fam.familyId,
      stripe_customer_id: 'cus_b14_' + Date.now().toString(36),
      subscription_id: 'sub_b14_' + Date.now().toString(36),
      subscription_status: 'active',
      plan: 'monthly_35',
      current_period_end: '2027-01-02T00:00:00Z',
    })
    const html = await render()
    expect(html).toContain('data-testid="plans-current"')
    expect(html).toContain('35 stories a month')
    expect(html).toContain('renews January 2, 2027')
    expect(html).toContain('Manage plan')
    expect(html).not.toContain('data-testid="plans-choose"')
  })

  it('VT-B11: with billing off the page is a 404', async () => {
    await signIn('b14-off')
    process.env.BILLING_ENABLED = 'false'
    await expect(render()).rejects.toSatisfy((e: unknown) => String((e as { digest?: string })?.digest ?? e).includes('404'))
  })
})
