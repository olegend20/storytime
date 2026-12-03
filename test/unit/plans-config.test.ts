import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addMonths, cheapestPlan, FREE, isPlanKey, planByLookupKey, PLANS } from '@/lib/billing/config'

/** Issue #135, VT-B13: what a family can buy, as config. */
describe('config/billing.json', () => {
  it('VT-FT5 (issue #152): the agreed plans are 15 stories for $5 and 35 for $10, and Free is 3 a month', () => {
    expect(PLANS.map((p) => [p.key, p.stories, p.usd])).toEqual([
      ['monthly_15', 15, 5],
      ['monthly_35', 35, 10],
    ])
    expect(cheapestPlan().usd).toBe(5)
    expect(FREE).toEqual({ storiesPerMonth: 3 })
  })

  it('names every plan’s Stripe price by a unique lookup key', () => {
    const keys = PLANS.map((p) => p.lookupKey)
    expect(new Set(keys).size).toBe(keys.length)
    for (const p of PLANS) {
      expect(p.lookupKey).toMatch(/^lastten_[a-z0-9_]+$/)
      expect(planByLookupKey(p.lookupKey)?.key).toBe(p.key)
    }
    expect(planByLookupKey('someone_elses_price')).toBeNull()
    expect(isPlanKey('monthly_15')).toBe(true)
    expect(isPlanKey('monthly_12')).toBe(false)
    expect(isPlanKey('toString')).toBe(false)
  })

  it('never writes a price or a Stripe price id into source', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.(ts|tsx)$/.test(name)) files.push(p)
      }
    }
    for (const dir of ['lib/billing', 'app/plans', 'app/api/billing', 'app/api/stripe']) walk(dir)
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      expect(src, f).not.toMatch(/price_[A-Za-z0-9]{8,}/)
      // A price comes from config (lib/billing/catalog.ts computes it); never a number written here.
      expect(src, f).not.toMatch(/unit_amount\s*:\s*\d/)
      expect(src, f).not.toMatch(/lastten_monthly_/)
    }
  })

  it('adds months by the calendar, clamped to the month’s last day', () => {
    expect(addMonths(new Date('2027-01-02T00:00:00Z'), 1).toISOString()).toBe('2027-02-02T00:00:00.000Z')
    expect(addMonths(new Date('2027-01-31T12:00:00Z'), 1).toISOString()).toBe('2027-02-28T12:00:00.000Z')
    expect(addMonths(new Date('2026-12-15T00:00:00Z'), 1).toISOString()).toBe('2027-01-15T00:00:00.000Z')
  })
})

describe('issue #137: tests cannot reach Stripe', () => {
  it('the test placeholder key refuses to build a real client', async () => {
    const { stripe, setStripeForTests } = await import('@/lib/billing/stripe')
    setStripeForTests(null)
    const saved = process.env.STRIPE_SECRET_KEY
    process.env.STRIPE_SECRET_KEY = 'sk_test_placeholder_never_used'
    try {
      expect(() => stripe()).toThrow(/placeholder/)
    } finally {
      if (saved === undefined) delete process.env.STRIPE_SECRET_KEY
      else process.env.STRIPE_SECRET_KEY = saved
    }
  })
})

describe('issue #135: the empty-balance wording', () => {
  it('the page and the server say the same words once plans are on sale', async () => {
    const { OUT_OF_STORIES_PLANS_NOTE, OUT_OF_STORIES_NOTE } = await import('@/components/newstory/QuotaIndicator')
    const { OUT_OF_STORIES_WITH_PLANS, LIMIT_MESSAGES } = await import('@/lib/limits/messages')
    expect(OUT_OF_STORIES_PLANS_NOTE).toBe(OUT_OF_STORIES_WITH_PLANS)
    // With nothing on sale, the family is not told to choose a plan.
    expect(OUT_OF_STORIES_NOTE).toBe(LIMIT_MESSAGES.out_of_stories)
    expect(LIMIT_MESSAGES.out_of_stories).not.toMatch(/plan/i)
  })
})

describe('issue #136: founder prices and the pack', () => {
  it('founders pay $4 and $8; the pack is 10 stories for $5; 50 seats, 60 days, a 10-story thank-you', async () => {
    const { PLANS: plans, TOP_UP, FOUNDER, isFounderLookupKey, planByLookupKey: byKey } = await import('@/lib/billing/config')
    expect(plans.map((p) => [p.key, p.founderUsd])).toEqual([
      ['monthly_15', 4],
      ['monthly_35', 8],
    ])
    for (const p of plans) {
      expect(byKey(p.founderLookupKey)?.key).toBe(p.key)
      expect(isFounderLookupKey(p.founderLookupKey)).toBe(true)
      expect(isFounderLookupKey(p.lookupKey)).toBe(false)
    }
    expect(TOP_UP).toMatchObject({ stories: 10, usd: 5 })
    expect(byKey(TOP_UP.lookupKey)).toBeNull() // a pack is not a plan
    expect(FOUNDER).toEqual({ seats: 50, returnDays: 60, thankYouStories: 10 })
  })
})
