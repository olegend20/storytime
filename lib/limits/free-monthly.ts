import type { SupabaseClient } from '@supabase/supabase-js'
import { billingAccountFor, isPayingNow } from '@/lib/billing/accounts'
import { supabaseService } from '@/lib/supabase/service'
import { FREE } from '@/lib/billing/config'
import { creditBalance, grantCredits } from './credits'
import { safeTimeZone, zonedParts, zonedTimeToUtc } from './timezone'

/**
 * Issue #152 (owner's decision, 2026-12-03): the free tier. A family with no paid plan gets
 * `FREE.storiesPerMonth` stories each calendar month, in its own time zone, and they are gone
 * when the month ends - no rollover. The fairy tales are always free and are not counted.
 *
 * Granted when the balance is read rather than by a job on the first of the month: one grant
 * per family per month (`free:<family>:<YYYY-MM>`; `grant_story_credits` adds nothing for a
 * reference it has seen), so reading twice, or two requests at once, cannot give six.
 *
 * Only call this where balances apply (`creditsApplyTo`): it is not meant for the owner's
 * unlimited family, and it writes a grant.
 */

/** `YYYY-MM` of the family's current month. */
export function freeMonthKey(timeZone: string, at: Date = new Date()): string {
  const p = zonedParts(safeTimeZone(timeZone), at)
  return `${p.year}-${String(p.month).padStart(2, '0')}`
}

/** Midnight on the 1st of next month in the family's time zone: when this month's free stories go. */
export function nextMonthStart(timeZone: string, at: Date = new Date()): Date {
  const p = zonedParts(safeTimeZone(timeZone), at)
  const next = new Date(Date.UTC(p.year, p.month, 1))
  return zonedTimeToUtc(timeZone, next.getUTCFullYear(), next.getUTCMonth() + 1, 1, 0, 0, 0)
}

export interface FreeMonthlyArgs {
  familyId: string
  /** The family's IANA zone (the quota snapshot already has it). */
  timezone: string
  at?: Date
  client?: SupabaseClient
}

/**
 * Grant this month's free stories to a family that is not paying now (`isPayingNow`: a lapsed,
 * failing or paused plan grants nothing, so such a family stays on Free). Returns whether a
 * grant was made now (false: already granted this month, or the family is paying).
 *
 * Checks for this month's grant first, so the usual read (already granted) is one small
 * select, not a billing lookup and an insert.
 */
export async function ensureFreeMonthly(args: FreeMonthlyArgs): Promise<boolean> {
  const at = args.at ?? new Date()
  const sourceRef = `free:${args.familyId}:${freeMonthKey(args.timezone, at)}`
  const seen = await (args.client ?? supabaseService())
    .from('story_credit_grants')
    .select('id')
    .eq('source_ref', sourceRef)
    .maybeSingle()
  if (seen.error) throw new Error(`[credits] read free grant failed: ${seen.error.message}`)
  if (seen.data) return false
  const account = await billingAccountFor(args.familyId, args.client)
  if (isPayingNow(account)) return false
  const { granted } = await grantCredits({
    familyId: args.familyId,
    amount: FREE.storiesPerMonth,
    reason: 'free_monthly',
    sourceRef,
    expiresAt: nextMonthStart(args.timezone, at),
    ...(args.client ? { client: args.client } : {}),
  })
  return granted
}

/** The family's balance, after making sure this month's free stories are there. */
export async function balanceWithFreeMonthly(args: FreeMonthlyArgs): Promise<number> {
  await ensureFreeMonthly(args)
  return creditBalance(args.familyId, args.client)
}
