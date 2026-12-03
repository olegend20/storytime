import billing from '@/config/billing.json'
import { storyCreditsEnabled } from '@/lib/limits/credits'

/**
 * Issue #135: what a family can buy, from `config/billing.json`. Prices live in Stripe and
 * are found by lookup key, so the same code runs in test and live mode; `usd` and `stories`
 * here are what the app shows and grants.
 */

export type PlanKey = keyof typeof billing.plans

export interface Plan {
  key: PlanKey
  name: string
  stories: number
  usd: number
  lookupKey: string
}

export const PLANS: readonly Plan[] = (Object.keys(billing.plans) as PlanKey[]).map((key) => ({
  key,
  name: billing.plans[key].name,
  stories: billing.plans[key].stories,
  usd: billing.plans[key].usd,
  lookupKey: billing.plans[key].lookup_key,
}))

/** Monthly stories roll over this many months after the month they were for (#128, decision 4). */
export const ROLLOVER_MONTHS: number = billing.monthly_rollover_months

export function isPlanKey(v: unknown): v is PlanKey {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(billing.plans, v)
}

export function planByKey(key: PlanKey): Plan {
  const plan = PLANS.find((p) => p.key === key)
  if (!plan) throw new Error(`[billing] unknown plan ${key}`)
  return plan
}

export function planByLookupKey(lookupKey: string | null | undefined): Plan | null {
  if (!lookupKey) return null
  return PLANS.find((p) => p.lookupKey === lookupKey) ?? null
}

/** The cheapest monthly plan, for "from $5 a month". */
export function cheapestPlan(): Plan {
  const [cheapest] = [...PLANS].sort((a, b) => a.usd - b.usd)
  if (!cheapest) throw new Error('[billing] config/billing.json has no plans')
  return cheapest
}

/**
 * The switch. Needs the balance switched on too: a plan grants stories to a balance, and with
 * balances off there is nothing to grant to. Read on every call; fails closed to off.
 */
export function billingEnabled(): boolean {
  const v = process.env.BILLING_ENABLED?.trim().toLowerCase()
  return (v === 'true' || v === '1') && storyCreditsEnabled()
}

/** `n` months after `from`, in UTC, clamped to the month's last day (Jan 31 + 1 = Feb 28). */
export function addMonths(from: Date, n: number): Date {
  const d = new Date(from.getTime())
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + n)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return d
}
