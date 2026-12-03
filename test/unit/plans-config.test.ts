import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addMonths, cheapestPlan, isPlanKey, planByLookupKey, PLANS } from '@/lib/billing/config'

/** Issue #135, VT-B13: what a family can buy, as config. */
describe('config/billing.json', () => {
  it('has the two agreed plans: 12 stories for $5 and 30 for $10', () => {
    expect(PLANS.map((p) => [p.key, p.stories, p.usd])).toEqual([
      ['monthly_12', 12, 5],
      ['monthly_30', 30, 10],
    ])
    expect(cheapestPlan().usd).toBe(5)
  })

  it('names every plan’s Stripe price by a unique lookup key', () => {
    const keys = PLANS.map((p) => p.lookupKey)
    expect(new Set(keys).size).toBe(keys.length)
    for (const p of PLANS) {
      expect(p.lookupKey).toMatch(/^lastten_[a-z0-9_]+$/)
      expect(planByLookupKey(p.lookupKey)?.key).toBe(p.key)
    }
    expect(planByLookupKey('someone_elses_price')).toBeNull()
    expect(isPlanKey('monthly_12')).toBe(true)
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
      expect(src, f).not.toMatch(/unit_amount\s*:/)
      expect(src, f).not.toMatch(/lastten_monthly_/)
    }
  })

  it('adds months by the calendar, clamped to the month’s last day', () => {
    expect(addMonths(new Date('2027-01-02T00:00:00Z'), 1).toISOString()).toBe('2027-02-02T00:00:00.000Z')
    expect(addMonths(new Date('2027-01-31T12:00:00Z'), 1).toISOString()).toBe('2027-02-28T12:00:00.000Z')
    expect(addMonths(new Date('2026-12-15T00:00:00Z'), 1).toISOString()).toBe('2027-01-15T00:00:00.000Z')
  })
})
