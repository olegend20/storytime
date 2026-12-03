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
  /** Issue #136: what a founder pays for the same plan, and its Stripe price. */
  founderUsd: number
  founderLookupKey: string
}

export const PLANS: readonly Plan[] = (Object.keys(billing.plans) as PlanKey[]).map((key) => ({
  key,
  name: billing.plans[key].name,
  stories: billing.plans[key].stories,
  usd: billing.plans[key].usd,
  lookupKey: billing.plans[key].lookup_key,
  founderUsd: billing.plans[key].founder_usd,
  founderLookupKey: billing.plans[key].founder_lookup_key,
}))

/** Issue #136: the top-up pack. One-off, never expires. */
export const TOP_UP = {
  name: billing.top_up.name,
  stories: billing.top_up.stories,
  usd: billing.top_up.usd,
  lookupKey: billing.top_up.lookup_key,
} as const

/** Issue #136: the founder offer. */
export const FOUNDER = {
  seats: billing.founder.seats,
  returnDays: billing.founder.return_days,
  thankYouStories: billing.founder.thank_you_stories,
} as const

/** Monthly stories roll over this many months after the month they were for (#128, decision 4). */
export const ROLLOVER_MONTHS: number = billing.monthly_rollover_months

/**
 * Issue #152: the free tier. A family with no paid plan gets this many stories each calendar
 * month in its own time zone, gone when the month ends (no rollover).
 */
export const FREE = {
  storiesPerMonth: billing.free.stories_per_month,
} as const

export function isPlanKey(v: unknown): v is PlanKey {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(billing.plans, v)
}

export function planByKey(key: PlanKey): Plan {
  const plan = PLANS.find((p) => p.key === key)
  if (!plan) throw new Error(`[billing] unknown plan ${key}`)
  return plan
}

/** The plan a Stripe price belongs to, standard or founder (issue #136). */
export function planByLookupKey(lookupKey: string | null | undefined): Plan | null {
  if (!lookupKey) return null
  return PLANS.find((p) => p.lookupKey === lookupKey || p.founderLookupKey === lookupKey) ?? null
}

/**
 * Issue #137: what a Stripe price is, from the price itself. The lookup key moves to a new
 * price when one is replaced (scripts/billing/setup-stripe.ts), but subscribers stay on the
 * old one; the `lastten_plan` / `lastten_founder` / `lastten_item` metadata the setup script
 * writes on every price stays with it, so their renewals still grant the right stories.
 */
export interface PriceLike {
  lookup_key?: string | null
  metadata?: Record<string, string> | null
}

export function planOfPrice(price: PriceLike | null | undefined): Plan | null {
  if (!price) return null
  const byKey = planByLookupKey(price.lookup_key)
  if (byKey) return byKey
  const key = price.metadata?.lastten_plan
  return isPlanKey(key) ? planByKey(key) : null
}

export function isFounderPrice(price: PriceLike | null | undefined): boolean {
  if (!price) return false
  return isFounderLookupKey(price.lookup_key) || price.metadata?.lastten_founder === 'true'
}

export function isTopUpPrice(price: PriceLike | null | undefined): boolean {
  if (!price) return false
  return price.lookup_key === TOP_UP.lookupKey || price.metadata?.lastten_item === 'top_up'
}

export function isFounderLookupKey(lookupKey: string | null | undefined): boolean {
  return !!lookupKey && PLANS.some((p) => p.founderLookupKey === lookupKey)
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
