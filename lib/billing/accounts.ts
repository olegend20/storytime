import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import { createHash } from 'node:crypto'
import { supabaseService } from '@/lib/supabase/service'
import { planOfPrice, type PlanKey } from './config'
import { clearFounderLapse, markFounderLapsed } from './founder'
import { idOf, stripe } from './stripe'

/**
 * Issue #135: a family's Stripe customer and subscription (`billing_accounts`).
 *
 * Written only with the service role. What a subscription IS comes from Stripe on every
 * change (`syncSubscription` reads it fresh), never from the event that announced the change,
 * so two events delivered out of order cannot leave the older state behind.
 */

export interface BillingAccount {
  family_id: string
  stripe_customer_id: string
  subscription_id: string | null
  subscription_status: string | null
  plan: PlanKey | null
  current_period_end: string | null
  cancel_at_period_end: boolean
}

const COLUMNS =
  'family_id, stripe_customer_id, subscription_id, subscription_status, plan, current_period_end, cancel_at_period_end'

function db(client?: SupabaseClient): SupabaseClient {
  return client ?? supabaseService()
}

/**
 * The statuses in which a family already has a plan. A family in any of these is sent to the
 * portal, never into a second subscription. `past_due` counts: Stripe is still retrying the
 * card, and a second plan would charge twice once it succeeds.
 *
 * Issue #191: `incomplete` does not count. It is a first payment that never went through (a
 * declined card, a bank check left unfinished): nothing was charged, so it must not stop the
 * parent from trying again, and a subscription that IS paid takes its place. If the unfinished
 * one is paid after all, it is then the extra one, and is refunded and cancelled.
 */
const LIVE_STATUSES = new Set(['active', 'trialing', 'past_due', 'unpaid', 'paused'])

export function hasLivePlan(account: Pick<BillingAccount, 'subscription_status'> | null): boolean {
  return !!account?.subscription_status && LIVE_STATUSES.has(account.subscription_status)
}

/**
 * Issue #152: the statuses in which a family is being granted paid stories, so it does not
 * also get the free ones. Narrower than `hasLivePlan`: a family whose card is failing
 * (`past_due`, `unpaid`), whose plan is `paused`, or whose first payment never went through
 * (`incomplete`) gets no paid stories, so it stays on Free until a payment lands.
 */
const PAYING_STATUSES = new Set(['active', 'trialing'])

export function isPayingNow(account: Pick<BillingAccount, 'subscription_status'> | null): boolean {
  return !!account?.subscription_status && PAYING_STATUSES.has(account.subscription_status)
}

export async function billingAccountFor(familyId: string, client?: SupabaseClient): Promise<BillingAccount | null> {
  const { data, error } = await db(client).from('billing_accounts').select(COLUMNS).eq('family_id', familyId).maybeSingle()
  if (error) throw new Error(`[billing] read billing account failed: ${error.message}`)
  return (data as BillingAccount | null) ?? null
}

export async function billingAccountByCustomer(customerId: string, client?: SupabaseClient): Promise<BillingAccount | null> {
  const { data, error } = await db(client)
    .from('billing_accounts')
    .select(COLUMNS)
    .eq('stripe_customer_id', customerId)
    .maybeSingle()
  if (error) throw new Error(`[billing] read billing account failed: ${error.message}`)
  return (data as BillingAccount | null) ?? null
}

/**
 * The family's Stripe customer, created the first time it is needed. Stripe is told the
 * parent's email and the family id, nothing about a child (rule 7).
 *
 * The idempotency key makes two clicks at once create one customer at Stripe; the unique
 * family_id makes them store one row here.
 */
export async function ensureCustomer(args: { familyId: string; email: string | null | undefined }): Promise<string> {
  const existing = await billingAccountFor(args.familyId)
  if (existing) return existing.stripe_customer_id

  const customer = await stripe().customers.create(
    { ...(args.email ? { email: args.email } : {}), metadata: { family_id: args.familyId } },
    // Covers the email too: Stripe refuses a key reused with different parameters.
    { idempotencyKey: `customer:${args.familyId}:${createHash('sha256').update(args.email ?? '').digest('hex').slice(0, 16)}` },
  )
  const { error } = await db()
    .from('billing_accounts')
    .upsert({ family_id: args.familyId, stripe_customer_id: customer.id }, { onConflict: 'family_id', ignoreDuplicates: true })
  if (error) throw new Error(`[billing] store customer failed: ${error.message}`)
  const stored = await billingAccountFor(args.familyId)
  if (!stored) throw new Error('[billing] customer row missing after insert')
  return stored.stripe_customer_id
}

/** The plan a subscription is on, from its price's lookup key. Null for a price we do not sell. */
export function planOfSubscription(sub: Stripe.Subscription): PlanKey | null {
  const item = sub.items.data[0]
  return planOfPrice(item?.price)?.key ?? null
}

/**
 * Issue #144: write a subscription onto its family's row, but only if the row still holds what
 * the caller saw when it decided (`seen.subscription_id`), or already holds this subscription.
 * One statement, so the database decides: of two handlers that both read an empty row at the
 * same instant, exactly one is stored and the other gets `false` and must look again.
 */
export async function storeSubscription(
  seen: Pick<BillingAccount, 'family_id' | 'subscription_id'>,
  sub: Stripe.Subscription,
): Promise<boolean> {
  const seenId = seen.subscription_id ?? null
  const periodEnd = sub.items.data[0]?.current_period_end
  const query = db()
    .from('billing_accounts')
    .update({
      subscription_id: sub.id,
      subscription_status: sub.status,
      plan: planOfSubscription(sub),
      current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: sub.cancel_at_period_end === true,
      updated_at: new Date().toISOString(),
    })
    .eq('family_id', seen.family_id)
  // The id goes into a filter string below, so it must look like one of Stripe's and nothing else.
  if (!/^sub_[A-Za-z0-9_]+$/.test(sub.id)) throw new Error('[billing] store subscription failed: not a subscription id')
  const { data, error } = await (
    seenId === null || seenId === sub.id
      ? query.or(`subscription_id.is.null,subscription_id.eq.${sub.id}`)
      : query.in('subscription_id', [seenId, sub.id])
  ).select('family_id')
  if (error) throw new Error(`[billing] store subscription failed: ${error.message}`)
  return (data ?? []).length > 0
}

/** How many times a sync looks again after another handler changed the row under it. */
const SYNC_ATTEMPTS = 4

/**
 * Copy a subscription's current state onto its family's row. Reads the subscription fresh from
 * Stripe. Returns false when the customer is not one of ours (acknowledged and ignored).
 */
export async function syncSubscription(subscriptionId: string): Promise<boolean> {
  for (let attempt = 0; attempt < SYNC_ATTEMPTS; attempt += 1) {
    // Read fresh on every attempt: a retry must not store what Stripe said before the wait.
    const sub = await stripe().subscriptions.retrieve(subscriptionId)
    const customerId = idOf(sub.customer)
    if (!customerId) return false
    const account = await billingAccountByCustomer(customerId)
    if (!account) return false

    // A family has one plan. An older subscription's events (a cancelled one, say) must not
    // overwrite a newer live one.
    //
    // Issue #191: asked of Stripe whatever the row's status says. The row may still say
    // `incomplete` for a subscription that was paid a moment ago, and two paid at the same
    // instant must still end with one.
    if (account.subscription_id && account.subscription_id !== sub.id) {
      const other = await stripe().subscriptions.retrieve(account.subscription_id)
      if (hasLivePlan({ subscription_status: other.status })) return true
      // An attempt that has ended does not push aside one still in progress.
      if (other.status === 'incomplete' && ENDED_STATUSES.has(sub.status)) return true
    }

    // Issue #144: stored only if the row is still as it was read just above. If another
    // handler got there first, look again: its subscription is now the family's.
    if (!(await storeSubscription(account, sub))) continue

    // Issue #136: a founder's 60 days start when the plan ends, and stop if it is live again.
    // Only a paid status clears it: `incomplete` then `incomplete_expired` must not restart the window.
    if (PAID_STATUSES.has(sub.status)) await clearFounderLapse(account.family_id)
    else if (ENDED_STATUSES.has(sub.status)) await markFounderLapsed(account.family_id)
    return true
  }
  // Thrown so the webhook answers 500 and Stripe delivers the event again.
  throw new Error(`[billing] subscription ${subscriptionId}: the family's row kept changing; try again`)
}

const ENDED_STATUSES = new Set(['canceled', 'incomplete_expired'])
const PAID_STATUSES = new Set(['active', 'trialing'])
