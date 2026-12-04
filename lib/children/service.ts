import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import {
  ChildAge,
  ChildAidOther,
  ChildAids,
  ChildFirstName,
  ChildInput,
  ChildLike,
  MAX_CHILDREN_PER_FAMILY,
  ReadingLevel,
} from '@/lib/schemas'
import { childAidsEnabled } from './aids'
import { FIELD_MAX_LENGTH, sanitize, sanitizeLikes } from '@/lib/http/sanitize'
import { pickGeneratedName } from './names'

/**
 * F3 - children profiles. CRUD against `children`, RLS-scoped to the caller's family.
 *
 * The field list is closed (kickoff rule 7): first name, age, likes, notes, reading level,
 * and since issue #155 the things a child uses (`aids`, `aid_other`), stored only with the
 * parent's agreement (`aids_consent_at`) and only while `CHILD_AIDS_ENABLED` is on.
 * `ChildInput` in `lib/schemas/child.ts` is the shared contract and is used verbatim; the
 * patch schema below composes its pieces rather than restating the rules.
 */

export interface ChildRow {
  id: string
  family_id: string
  first_name: string
  age: number
  likes: string[]
  notes: string | null
  reading_level: 'younger' | 'typical' | 'older' | null
  aids: string[]
  aid_other: string | null
  aids_consent_at: string | null
  created_at: string
  updated_at: string
}

const BASE_COLUMNS = 'id,family_id,first_name,age,likes,notes,reading_level,created_at,updated_at'

/**
 * Issue #155: the aid columns are read only while the switch is on. The switch goes on after
 * the migration has run in production (DEPLOY.md), so this code is safe to deploy before it.
 */
function selectColumns(): string {
  return childAidsEnabled() ? `${BASE_COLUMNS},aids,aid_other,aids_consent_at` : BASE_COLUMNS
}

/** A row with the aid fields always present (empty while the switch is off). */
function withAidFields(row: Record<string, unknown>): ChildRow {
  return {
    ...(row as unknown as ChildRow),
    aids: (row.aids as string[] | undefined) ?? [],
    aid_other: (row.aid_other as string | null | undefined) ?? null,
    aids_consent_at: (row.aids_consent_at as string | null | undefined) ?? null,
  }
}

/** PATCH accepts any subset of the fields; every rule is reused from `ChildInput`'s parts. */
export const ChildPatch = z
  .object({
    /** `null` asks for a generated name, as on create (issue #43). */
    first_name: ChildFirstName.nullable().optional(),
    age: ChildAge.optional(),
    likes: z.array(ChildLike).max(10, 'Up to 10 likes per child.').optional(),
    notes: z
      .string()
      .trim()
      .max(FIELD_MAX_LENGTH.notes, 'Notes can be up to 300 characters.')
      .nullable()
      .optional(),
    reading_level: ReadingLevel.nullable().optional(),
    aids: ChildAids.optional(),
    aid_other: ChildAidOther.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'There is nothing to update.')
export type ChildPatch = z.infer<typeof ChildPatch>

/** The family's other children's names, so a generated name never repeats one. */
async function siblingNames(db: SupabaseClient, familyId: string, exceptId?: string): Promise<string[]> {
  const { data, error } = await db.from('children').select('id,first_name').eq('family_id', familyId)
  if (error) throw new ChildServiceError(`Could not load the family's children: ${error.message}`, error)
  return ((data ?? []) as { id: string; first_name: string }[])
    .filter((c) => c.id !== exceptId)
    .map((c) => c.first_name)
}

export class ChildLimitError extends Error {
  readonly limit = MAX_CHILDREN_PER_FAMILY
  constructor() {
    super(
      `You can add up to ${MAX_CHILDREN_PER_FAMILY} children. ` +
        'Remove one before adding another.',
    )
    this.name = 'ChildLimitError'
  }
}

/**
 * Issue #155: an aid is stored only when the parent ticked "I agree to store this". The
 * handlers turn this into a 400 naming the tick box.
 */
export class AidsConsentError extends Error {
  constructor() {
    super('Please tick the box to agree before we save the things your child uses.')
    this.name = 'AidsConsentError'
  }
}

/**
 * The aid columns for an insert or an update, from what the parent sent. Nothing about aids
 * is written while the switch is off. Clearing both clears the consent; adding any needs it.
 */
export function aidColumns(
  sent: { aids?: string[] | undefined; aid_other?: string | null | undefined },
  consent: boolean,
  now: () => Date = () => new Date(),
): { aids?: string[]; aid_other?: string | null; aids_consent_at?: string | null } {
  if (!childAidsEnabled()) return {}
  if (sent.aids === undefined && sent.aid_other === undefined) return {}
  const out: { aids?: string[]; aid_other?: string | null; aids_consent_at?: string | null } = {}
  if (sent.aids !== undefined) out.aids = sent.aids
  if (sent.aid_other !== undefined) out.aid_other = sent.aid_other?.trim() ? sent.aid_other.trim() : null
  const adding = (out.aids?.length ?? 0) > 0 || !!out.aid_other
  if (adding) {
    if (!consent) throw new AidsConsentError()
    out.aids_consent_at = now().toISOString()
  } else if (sent.aids !== undefined && sent.aid_other !== undefined) {
    out.aids_consent_at = null
  }
  return out
}

export class ChildServiceError extends Error {
  constructor(
    message: string,
    readonly detail?: unknown,
  ) {
    super(message)
    this.name = 'ChildServiceError'
  }
}

export async function listChildren(db: SupabaseClient, familyId: string): Promise<ChildRow[]> {
  const { data, error } = await db
    .from('children')
    .select(selectColumns())
    .eq('family_id', familyId)
    .order('created_at', { ascending: true })
  if (error) throw new ChildServiceError(`Could not load children: ${error.message}`, error)
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(withAidFields)
}

export async function countChildren(db: SupabaseClient, familyId: string): Promise<number> {
  const { count, error } = await db
    .from('children')
    .select('id', { count: 'exact', head: true })
    .eq('family_id', familyId)
  if (error) throw new ChildServiceError(`Could not count children: ${error.message}`, error)
  return count ?? 0
}

export async function getChild(
  db: SupabaseClient,
  familyId: string,
  childId: string,
): Promise<ChildRow | null> {
  const { data, error } = await db
    .from('children')
    .select(selectColumns())
    .eq('family_id', familyId)
    .eq('id', childId)
    .maybeSingle()
  if (error) throw new ChildServiceError(`Could not load the child: ${error.message}`, error)
  return data ? withAidFields(data as unknown as Record<string, unknown>) : null
}

/**
 * F3 AC: max 8 children per family, enforced on the server.
 *
 * The count-then-insert is racy under two simultaneous submissions; the ceiling is small
 * and the consequence of losing the race is a 9th row rather than a security problem, so
 * it is not worth a serialized transaction. A parent double-clicking "Add" is the only
 * realistic case and the second request sees the first one's row.
 */
export async function createChild(
  db: SupabaseClient,
  familyId: string,
  input: ChildInput,
  opts: { aidsConsent?: boolean } = {},
): Promise<ChildRow> {
  const aids = aidColumns({ aids: input.aids, aid_other: input.aid_other }, opts.aidsConsent === true)
  const existing = await countChildren(db, familyId)
  if (existing >= MAX_CHILDREN_PER_FAMILY) throw new ChildLimitError()

  const firstName = input.first_name ?? pickGeneratedName(await siblingNames(db, familyId))
  const { data, error } = await db
    .from('children')
    .insert({
      family_id: familyId,
      first_name: firstName,
      age: input.age,
      likes: input.likes,
      notes: input.notes,
      reading_level: input.reading_level,
      ...aids,
    })
    .select(selectColumns())
    .single()
  if (error) throw new ChildServiceError(`Could not save the child: ${error.message}`, error)
  return withAidFields(data as unknown as Record<string, unknown>)
}

export async function updateChild(
  db: SupabaseClient,
  familyId: string,
  childId: string,
  patch: ChildPatch,
  opts: { aidsConsent?: boolean } = {},
): Promise<ChildRow | null> {
  const { aids: sentAids, aid_other: sentOther, ...rest } = patch
  const aidUpdate = aidColumns(
    { ...(sentAids !== undefined ? { aids: sentAids } : {}), ...(sentOther !== undefined ? { aid_other: sentOther } : {}) },
    opts.aidsConsent === true,
  )
  if (Object.keys(rest).length === 0 && Object.keys(aidUpdate).length === 0) {
    // Only aid fields were sent while the switch is off: nothing to write, so read it back.
    return getChild(db, familyId, childId)
  }
  const named =
    rest.first_name === null
      ? { ...rest, first_name: pickGeneratedName(await siblingNames(db, familyId, childId)) }
      : rest
  const update = { ...named, ...aidUpdate }
  const { data, error } = await db
    .from('children')
    .update(update)
    .eq('family_id', familyId)
    .eq('id', childId)
    .select(selectColumns())
    .maybeSingle()
  if (error) throw new ChildServiceError(`Could not save the change: ${error.message}`, error)
  if (!data) return null
  const row = withAidFields(data as unknown as Record<string, unknown>)
  // Removing the last aid in a patch that sent only one of the two fields: nothing is stored
  // any more, so neither is the agreement (DECISIONS #276).
  if ('aids' in aidUpdate || 'aid_other' in aidUpdate) {
    if (row.aids.length === 0 && row.aid_other === null && row.aids_consent_at !== null) {
      const { data: cleared, error: clearError } = await db
        .from('children')
        .update({ aids_consent_at: null })
        .eq('family_id', familyId)
        .eq('id', childId)
        .select(selectColumns())
        .maybeSingle()
      if (clearError) throw new ChildServiceError(`Could not save the change: ${clearError.message}`, clearError)
      return cleared ? withAidFields(cleared as unknown as Record<string, unknown>) : null
    }
  }
  return row
}

export interface ChildDeletionResult {
  id: string
  /**
   * How many series still list this child. F3 AC: deleting a child must not break an
   * existing series. `series.child_ids` is a uuid[] with no foreign key, so those rows
   * are left exactly as they are - see DECISIONS.md.
   */
  affected_series: number
}

export async function deleteChild(
  db: SupabaseClient,
  familyId: string,
  childId: string,
): Promise<ChildDeletionResult | null> {
  const seriesCount = await db
    .from('series')
    .select('id', { count: 'exact', head: true })
    .eq('family_id', familyId)
    .contains('child_ids', [childId])
  if (seriesCount.error) {
    throw new ChildServiceError(
      `Could not check this child's series: ${seriesCount.error.message}`,
      seriesCount.error,
    )
  }

  const { data, error } = await db
    .from('children')
    .delete()
    .eq('family_id', familyId)
    .eq('id', childId)
    .select('id')
  if (error) throw new ChildServiceError(`Could not delete the child: ${error.message}`, error)
  if (!data || data.length === 0) return null
  return { id: childId, affected_series: seriesCount.count ?? 0 }
}

export interface SanitizedChildPayload {
  input: Record<string, unknown>
  /** The first field that contained HTML, or null. F11 AC rejects those payloads. */
  htmlField: string | null
}

/**
 * Clean a raw child payload before validation (GUARDRAILS.md s3.2).
 *
 * Only keys the client actually sent are returned, so the same function serves POST
 * (validated with `ChildInput`) and PATCH (validated with `ChildPatch`).
 *
 * `first_name` and `notes` are cleaned but deliberately NOT cut to length (`cap: false`).
 * s3.2's "enforce max lengths" is the right default for a programmatic caller, but at a
 * parent-facing endpoint silently shortening someone's child's name is worse than saying
 * "First names can be up to 30 characters" - and the F3 AC asks for that length to be
 * *validated* on the server, which a pre-truncated value could never fail. Likes are the
 * exception and are still capped at 40 characters each: a trimmed tag loses nothing, and
 * `ChildLike` in the shared contract has no custom message to show instead.
 */
export function sanitizeChildPayload(raw: unknown): SanitizedChildPayload {
  const body = (raw ?? {}) as Record<string, unknown>
  const input: Record<string, unknown> = {}
  let htmlField: string | null = null
  const flag = (field: string, hadHtml: boolean) => {
    if (hadHtml && htmlField === null) htmlField = field
  }

  if ('first_name' in body) {
    if (body.first_name === null) {
      input.first_name = null
    } else {
      const cleaned = sanitize('first_name', body.first_name, { cap: false })
      flag('first_name', cleaned.removed.html)
      // A blank name is "choose one for me" (issue #43), not a validation error.
      input.first_name = cleaned.value === '' ? null : cleaned.value
    }
  }
  if ('age' in body) {
    // Forms post numbers as strings; coerce here so the schema's own message is shown.
    const raw = body.age
    input.age = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
  }
  if ('likes' in body) {
    const cleaned = sanitizeLikes(body.likes)
    flag('likes', cleaned.removed.html)
    input.likes = cleaned.value
  }
  if ('notes' in body) {
    if (body.notes === null) {
      input.notes = null
    } else {
      const cleaned = sanitize('notes', body.notes, { cap: false })
      flag('notes', cleaned.removed.html)
      input.notes = cleaned.value === '' ? null : cleaned.value
    }
  }
  if ('reading_level' in body) {
    input.reading_level =
      body.reading_level === '' || body.reading_level === undefined ? null : body.reading_level
  }
  // Issue #155: keys from a closed list (the schema rejects anything else) and one short
  // free-text item, cleaned like a like but not cut: the schema says "up to 40 characters".
  if ('aids' in body) {
    input.aids = Array.isArray(body.aids) ? body.aids.filter((k): k is string => typeof k === 'string') : body.aids
  }
  if ('aid_other' in body) {
    if (body.aid_other === null) {
      input.aid_other = null
    } else {
      const cleaned = sanitize('aid_other', body.aid_other, { cap: false })
      flag('aid_other', cleaned.removed.html)
      input.aid_other = cleaned.value === '' ? null : cleaned.value
    }
  }
  return { input, htmlField }
}

export { MAX_CHILDREN_PER_FAMILY }
