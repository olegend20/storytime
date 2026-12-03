import type Stripe from 'stripe'
import { describe, expect, it } from 'vitest'
import { syncCatalog, TAX_BEHAVIOR, TAX_CODE, wantedCatalog } from '@/lib/billing/catalog'
import { FOUNDER, PLANS, TOP_UP } from '@/lib/billing/config'

/**
 * Issue #137: `pnpm billing:setup-stripe` against an in-memory Stripe. The same sync ran
 * against the real test-mode account on 2026-12-02 (created 3 products, 5 prices, 2 portals;
 * the second run printed "Nothing to change").
 */

type Row = Record<string, unknown> & { id: string }

class MemoryStripe {
  products: Row[] = []
  prices: Row[] = []
  portals: Row[] = []
  writes: string[] = []
  private n = 0
  private id(p: string) {
    this.n += 1
    return `${p}_${this.n}`
  }

  client(): Stripe {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the fake methods close over this store
    const self = this
    const list = (rows: Row[]) => ({
      data: rows,
      async *[Symbol.asyncIterator]() {
        for (const r of rows) yield r
      },
    })
    return {
      products: {
        list: () => list(self.products),
        async create(p: Record<string, unknown>) {
          self.writes.push('product.create')
          const row = { id: self.id('prod'), active: true, ...p }
          self.products.push(row)
          return row
        },
        async update(id: string, p: Record<string, unknown>) {
          self.writes.push('product.update')
          Object.assign(self.products.find((r) => r.id === id)!, p)
        },
      },
      prices: {
        async list(p: { lookup_keys: string[] }) {
          return { data: self.prices.filter((r) => r.active && p.lookup_keys.includes(r.lookup_key as string)) }
        },
        async create(p: Record<string, unknown>) {
          self.writes.push('price.create')
          if (p.transfer_lookup_key) for (const r of self.prices) if (r.lookup_key === p.lookup_key) r.lookup_key = null
          const row = {
            id: self.id('price'),
            active: true,
            type: p.recurring ? 'recurring' : 'one_time',
            ...p,
          }
          self.prices.push(row)
          return row
        },
        async update(id: string, p: Record<string, unknown>) {
          self.writes.push('price.update')
          Object.assign(self.prices.find((r) => r.id === id)!, p)
        },
      },
      billingPortal: {
        configurations: {
          list() {
            return list(self.portals)
          },
          async create(p: Record<string, unknown>) {
            self.writes.push('portal.create')
            const row = { id: self.id('bpc'), active: true, ...p }
            self.portals.push(row)
            return row
          },
          async update(id: string, p: Record<string, unknown>) {
            self.writes.push('portal.update')
            Object.assign(self.portals.find((r) => r.id === id)!, p)
          },
        },
      },
    } as unknown as Stripe
  }
}

describe('issue #137: the Stripe catalog', () => {
  it('VT-X1: the first run creates each product, price and portal once; the second changes nothing', async () => {
    const mem = new MemoryStripe()
    const first = await syncCatalog(mem.client())
    expect(mem.products).toHaveLength(PLANS.length + 1)
    expect(mem.prices).toHaveLength(PLANS.length * 2 + 1)
    expect(mem.portals).toHaveLength(2)
    expect(first.changes.length).toBeGreaterThan(0)

    mem.writes = []
    const second = await syncCatalog(mem.client())
    expect(second.changes).toEqual([])
    expect(mem.writes).toEqual([])
  })

  it('VT-X1: a dry run writes nothing', async () => {
    const mem = new MemoryStripe()
    const dry = await syncCatalog(mem.client(), { dryRun: true })
    expect(mem.writes).toEqual([])
    expect(dry.changes.filter((c) => c.startsWith('create price'))).toHaveLength(PLANS.length * 2 + 1)
  })

  it('VT-X2: every product has the tax code and every price a tax behaviour, at the configured amounts', async () => {
    const mem = new MemoryStripe()
    await syncCatalog(mem.client())
    expect(TAX_CODE).toMatch(/^txcd_\d{8}$/)
    for (const p of mem.products) expect(p.tax_code).toBe(TAX_CODE)
    for (const p of mem.prices) expect(p.tax_behavior).toBe(TAX_BEHAVIOR)

    const byKey = new Map(mem.prices.map((p) => [p.lookup_key as string, p]))
    for (const plan of PLANS) {
      expect(byKey.get(plan.lookupKey)).toMatchObject({ unit_amount: plan.usd * 100, recurring: { interval: 'month', interval_count: 1 } })
      expect(byKey.get(plan.founderLookupKey)).toMatchObject({ unit_amount: plan.founderUsd * 100 })
    }
    expect(byKey.get(TOP_UP.lookupKey)).toMatchObject({ unit_amount: TOP_UP.usd * 100, type: 'one_time' })
    expect(FOUNDER.seats).toBe(50)
  })

  it('a changed price is replaced: the new one takes the lookup key and the old one is archived', async () => {
    const mem = new MemoryStripe()
    await syncCatalog(mem.client())
    const old = mem.prices.find((p) => p.lookup_key === PLANS[0]!.lookupKey)!
    old.unit_amount = 999 // as if config had moved on
    await syncCatalog(mem.client())
    expect(old.active).toBe(false)
    const now = mem.prices.filter((p) => p.lookup_key === PLANS[0]!.lookupKey)
    expect(now).toHaveLength(1)
    expect(now[0]!.unit_amount).toBe(PLANS[0]!.usd * 100)
  })

  it('the founder portal offers only founder prices, the standard one only standard prices, without proration', async () => {
    const mem = new MemoryStripe()
    const report = await syncCatalog(mem.client())
    const offered = (kind: string) => {
      const c = mem.portals.find((p) => (p.metadata as Record<string, string>).lastten_portal === kind)!
      const update = (c.features as { subscription_update: { proration_behavior: string; products: { prices: string[] }[] } })
        .subscription_update
      expect(update.proration_behavior).toBe('none')
      return update.products.flatMap((p) => p.prices)
    }
    expect(offered('founder').sort()).toEqual(PLANS.map((p) => report.priceIds[p.founderLookupKey]).sort())
    expect(offered('standard').sort()).toEqual(PLANS.map((p) => report.priceIds[p.lookupKey]).sort())
    expect(wantedCatalog().products.map((p) => p.key)).toEqual([...PLANS.map((p) => p.key), 'top_up'])
  })
})

describe('issue #137: from the /code-review of PR #140', () => {
  it('every price carries what it is, so a replaced price still names its plan', async () => {
    const { planOfPrice, isFounderPrice, isTopUpPrice } = await import('@/lib/billing/config')
    const mem = new MemoryStripe()
    await syncCatalog(mem.client())
    for (const plan of PLANS) {
      const std = mem.prices.find((p) => p.lookup_key === plan.lookupKey)!
      const fdr = mem.prices.find((p) => p.lookup_key === plan.founderLookupKey)!
      // As the old price looks after a replacement: no lookup key, only its own metadata.
      for (const old of [std, fdr]) {
        const retired = { lookup_key: null, metadata: old.metadata as Record<string, string> }
        expect(planOfPrice(retired)?.key).toBe(plan.key)
      }
      expect(isFounderPrice({ lookup_key: null, metadata: fdr.metadata as Record<string, string> })).toBe(true)
      expect(isFounderPrice({ lookup_key: null, metadata: std.metadata as Record<string, string> })).toBe(false)
    }
    const pack = mem.prices.find((p) => p.lookup_key === TOP_UP.lookupKey)!
    expect(isTopUpPrice({ lookup_key: null, metadata: pack.metadata as Record<string, string> })).toBe(true)
    expect(planOfPrice({ lookup_key: null, metadata: { lastten_plan: 'toString' } })).toBeNull()
  })

  it('a price with no metadata (made before #137) is replaced so that it gets it', async () => {
    const mem = new MemoryStripe()
    await syncCatalog(mem.client())
    const p = mem.prices.find((r) => r.lookup_key === PLANS[0]!.lookupKey)!
    p.metadata = {}
    const r = await syncCatalog(mem.client())
    expect(r.changes).toContain(`replace price ${PLANS[0]!.lookupKey} (${PLANS[0]!.usd} usd/month)`)
  })

  it('a portal that cannot update the address is corrected on the next run', async () => {
    const mem = new MemoryStripe()
    await syncCatalog(mem.client())
    const c = mem.portals.find((p) => (p.metadata as Record<string, string>).lastten_portal === 'standard')!
    ;(c.features as { customer_update: { enabled: boolean } }).customer_update = { enabled: false } as never
    const r = await syncCatalog(mem.client())
    expect(r.changes).toEqual(['update standard portal configuration'])
  })
})

describe('issue #137: the go-live runbook', () => {
  it('names exactly the webhook events the handler acts on', async () => {
    const { readFileSync } = await import('node:fs')
    const handled = new Set(
      [...readFileSync('lib/billing/webhook.ts', 'utf8').matchAll(/case '([a-z_.]+)':/g)].map((m) => m[1]!),
    )
    const deploy = readFileSync('DEPLOY.md', 'utf8')
    const section = deploy.slice(deploy.indexOf('## Billing go-live'), deploy.indexOf('## Checking a deployment'))
    const step = section.slice(section.indexOf('5. **Webhook.**'), section.indexOf('6. **Vercel'))
    const listed = new Set([...step.matchAll(/`([a-z_]+\.[a-z_.]+)`/g)].map((m) => m[1]!))
    expect([...listed].sort()).toEqual([...handled].sort())
  })
})
