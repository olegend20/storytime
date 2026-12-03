import type { SupabaseClient } from '@supabase/supabase-js'
import { grantCredits } from '@/lib/limits/credits'
import { ownerUserId } from '@/lib/owner'
import { supabaseService } from '@/lib/supabase/service'
import { FOUNDER } from './config'
import { isFounder, seatStillHolds, type SeatRow } from './founder'

/**
 * Issue #136: what happens to the families already here when billing is switched on.
 *
 *   - every family gets a one-off thank-you of 10 stories that never expire
 *     (`source_ref` `thanks:<family>`), on top of the month's 3 free stories (issue #152);
 *   - the oldest families, up to 50, become founders (a seat marked `switch_on`, which an
 *     expired checkout never gives back).
 *
 * The owner's family is skipped (it is unlimited and never a founder). Safe to run twice:
 * the gift is granted once per family and a family keeps the seat it has.
 */

export interface SwitchOnResult {
  families: number
  gifted: number
  alreadyGifted: number
  founders: number
  skippedOwner: boolean
}

export async function switchOnBilling(
  opts: {
    dryRun?: boolean
    client?: SupabaseClient
    /** Tests only: limit the run to these families, so a shared database is left alone. */
    onlyFamilyIds?: readonly string[]
    /** Run with no OWNER_USER_ID set. Without this, a missing owner stops the run. */
    allowNoOwner?: boolean
  } = {},
): Promise<SwitchOnResult> {
  const db = opts.client ?? supabaseService()
  const owner = ownerUserId()
  // Without the owner named, the owner's own family (usually the oldest) would take seat 1.
  if (!owner && !opts.dryRun && !opts.allowNoOwner) {
    throw new Error('[billing] OWNER_USER_ID is not set: the owner\'s family would be given a seat and the gift. Set it, or pass --no-owner.')
  }

  const { data, error } = await db
    .from('families')
    .select('id, owner_user_id, created_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
  if (error) throw new Error(`[billing] read families failed: ${error.message}`)
  const scoped = (data ?? []).filter((f) => !opts.onlyFamilyIds || opts.onlyFamilyIds.includes(f.id as string))
  const families = scoped.filter((f) => f.owner_user_id !== owner)

  const result: SwitchOnResult = {
    families: families.length,
    gifted: 0,
    alreadyGifted: 0,
    founders: 0,
    skippedOwner: families.length !== scoped.length,
  }

  // A dry run simulates the seats from what is held now: kept seats, forfeited ones, free ones.
  const { data: seatRows, error: seatError } = await db.from('founder_seats').select('family_id, source, lapsed_at, forfeited_at')
  if (seatError) throw new Error(`[billing] read founder seats failed: ${seatError.message}`)
  const seats = new Map(((seatRows ?? []) as SeatRow[]).map((r) => [r.family_id, r]))
  let held = [...seats.values()].filter((r) => !r.forfeited_at).length

  for (const family of families) {
    const id = family.id as string
    if (opts.dryRun) {
      const { count } = await db.from('story_credit_grants').select('id', { count: 'exact', head: true }).eq('source_ref', `thanks:${id}`)
      if (count) result.alreadyGifted += 1
      else result.gifted += 1
      const row = seats.get(id)
      if (row) {
        if (seatStillHolds(row)) result.founders += 1
      } else if (held < FOUNDER.seats) {
        held += 1
        result.founders += 1
      }
      continue
    }

    const gift = await grantCredits({
      familyId: id,
      amount: FOUNDER.thankYouStories,
      reason: 'adjustment',
      sourceRef: `thanks:${id}`,
      expiresAt: null,
      client: db,
    })
    if (gift.granted) result.gifted += 1
    else result.alreadyGifted += 1

    // A family that already holds a seat (from a checkout) keeps it as it is; a new seat is
    // written as `switch_on` in the same step, so no crash can leave it releasable.
    if (await isFounder(id, { claim: true, source: 'switch_on', client: db })) result.founders += 1
  }
  return result
}
