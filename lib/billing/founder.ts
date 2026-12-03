import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseService } from '@/lib/supabase/service'
import { FOUNDER } from './config'

/**
 * Issue #136: the founder offer. The first 50 families pay the founder price while
 * subscribed; a founder whose plan ends keeps it if back within 60 days.
 *
 * A seat is taken when a family first starts a checkout (owner's default on #136: a sign-up
 * who never pays does not use one), and given back if that checkout expires unpaid. Families
 * with an account at switch-on are given seats by `scripts/billing/switch-on.ts`.
 */

function db(client?: SupabaseClient): SupabaseClient {
  return client ?? supabaseService()
}

/**
 * Whether the family pays the founder price. With `claim`, takes a free seat if it has none.
 * The count and the claim happen under one lock in the database (`founder_seat`).
 */
export async function isFounder(
  familyId: string,
  opts: { claim?: boolean; source?: 'checkout' | 'switch_on'; client?: SupabaseClient } = {},
): Promise<boolean> {
  const { data, error } = await db(opts.client).rpc('founder_seat', {
    p_family_id: familyId,
    p_claim: opts.claim === true,
    p_seats: FOUNDER.seats,
    p_return_days: FOUNDER.returnDays,
    p_source: opts.source ?? 'checkout',
  })
  if (error) throw new Error(`[billing] founder_seat failed: ${error.message}`)
  return data === true
}

export interface SeatRow {
  family_id: string
  source: 'checkout' | 'switch_on'
  lapsed_at: string | null
  forfeited_at: string | null
}

/** A seat still gives the founder price: not forfeited, and not lapsed past the window. */
export function seatStillHolds(row: Pick<SeatRow, 'lapsed_at' | 'forfeited_at'>, now = Date.now()): boolean {
  if (row.forfeited_at) return false
  if (!row.lapsed_at) return true
  return new Date(row.lapsed_at).getTime() >= now - FOUNDER.returnDays * 86_400_000
}

/**
 * Whether a checkout by this family would get the founder price: it holds a seat that still
 * holds, or has none and one is free. A pure read, for the plans page; nothing is claimed or
 * forfeited here (the checkout does that, under the lock).
 */
export async function wouldGetFounderPrice(familyId: string, client?: SupabaseClient): Promise<boolean> {
  const { data: own, error } = await db(client)
    .from('founder_seats')
    .select('family_id, source, lapsed_at, forfeited_at')
    .eq('family_id', familyId)
    .maybeSingle()
  if (error) throw new Error(`[billing] read founder seat failed: ${error.message}`)
  if (own) return seatStillHolds(own as SeatRow)
  const { count, error: countError } = await db(client)
    .from('founder_seats')
    .select('family_id', { count: 'exact', head: true })
    .is('forfeited_at', null)
  if (countError) throw new Error(`[billing] count founder seats failed: ${countError.message}`)
  return (count ?? 0) < FOUNDER.seats
}

/** The family's plan ended: the return window starts now (once; a later end does not move it). */
export async function markFounderLapsed(familyId: string, client?: SupabaseClient): Promise<void> {
  const { error } = await db(client)
    .from('founder_seats')
    .update({ lapsed_at: new Date().toISOString() })
    .eq('family_id', familyId)
    .is('lapsed_at', null)
    .is('forfeited_at', null)
  if (error) throw new Error(`[billing] mark founder lapsed failed: ${error.message}`)
}

/** The family has a live plan again within the window: the lapse is forgotten. */
export async function clearFounderLapse(familyId: string, client?: SupabaseClient): Promise<void> {
  const { error } = await db(client)
    .from('founder_seats')
    .update({ lapsed_at: null })
    .eq('family_id', familyId)
    .is('forfeited_at', null)
  if (error) throw new Error(`[billing] clear founder lapse failed: ${error.message}`)
}

/**
 * A checkout that claimed a seat expired unpaid: give the seat back. Only a seat taken by a
 * checkout, never one given at switch-on, and only while the family has never subscribed
 * (the caller checks that; a lapse on record also means it was a founder already).
 */
export async function releaseUnusedSeat(familyId: string, client?: SupabaseClient): Promise<void> {
  const { error } = await db(client)
    .from('founder_seats')
    .delete()
    .eq('family_id', familyId)
    .eq('source', 'checkout')
    .is('lapsed_at', null)
    .is('forfeited_at', null)
  if (error) throw new Error(`[billing] release founder seat failed: ${error.message}`)
}
