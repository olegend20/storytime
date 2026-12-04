import childAids from '@/config/child-aids.json'
import { CHILD_AID_KEYS, type ChildAidKey } from '@/lib/schemas'

/**
 * Issue #155 (owner's decisions, 2026-12-04): the things a child uses - a wheelchair, hearing
 * aids, glasses - so their stories fit them. A wheelchair user rolls and zooms and never
 * runs; the aid is mentioned lightly, never the plot, a lesson, a reason for pity or something
 * to cure. Only the aid is stored, never a diagnosis.
 *
 * The closed list and the words the writer is given are config (config/child-aids.json);
 * the stored keys are a contract (CHILD_AID_KEYS in lib/schemas/child.ts) and VT-AID1 keeps
 * the two equal.
 */

export interface AidDefinition {
  key: ChildAidKey
  label: string
  phrase: string
  group: 'mobility' | 'limb' | 'sight' | 'hearing' | 'communication'
  /** Movement words never used with this child as the subject. Empty outside mobility. */
  avoid: readonly string[]
  /** Words the writer is offered in their place. */
  instead: readonly string[]
  /** Words that count as mentioning the aid (the title and over-use checks). */
  mentions: readonly string[]
}

interface AidsConfig {
  max_per_child: number
  other_max_chars: number
  aids: AidDefinition[]
}

export const AIDS_CONFIG = childAids as unknown as AidsConfig
export const AID_DEFINITIONS: readonly AidDefinition[] = AIDS_CONFIG.aids
const BY_KEY = new Map(AID_DEFINITIONS.map((a) => [a.key, a]))

export function aidDefinition(key: string): AidDefinition | null {
  return BY_KEY.get(key as ChildAidKey) ?? null
}

/** The known keys, in the order the profile page lists them. */
export function aidKeys(): readonly ChildAidKey[] {
  return CHILD_AID_KEYS
}

/**
 * The switch (off unless it says true, as billing's are). Off: the profile page hides the
 * section, the API stores nothing new, and the writer is never told about stored aids.
 */
export function childAidsEnabled(): boolean {
  const v = process.env.CHILD_AIDS_ENABLED?.trim().toLowerCase()
  return v === 'true' || v === '1'
}

/** A child as the writer and the gate see them. */
export interface ChildWithAids {
  name: string
  aids?: readonly string[] | null
  aid_other?: string | null
}

export function hasAids(child: ChildWithAids): boolean {
  return (child.aids?.length ?? 0) > 0 || !!child.aid_other?.trim()
}

/** "uses a wheelchair; wears glasses; also uses: weighted blanket" - for the profile block. */
export function usesLine(child: ChildWithAids): string | null {
  const parts = (child.aids ?? []).map((k) => aidDefinition(k)?.phrase).filter((p): p is string => !!p)
  const other = child.aid_other?.trim()
  if (other) parts.push(`also uses: ${other}`)
  return parts.length > 0 ? parts.join('; ') : null
}

/** The movement words for a child, or null when none of their aids limits movement. */
export function movementFor(child: ChildWithAids): { avoid: string[]; instead: string[] } | null {
  const avoid = new Set<string>()
  const instead = new Set<string>()
  for (const key of child.aids ?? []) {
    const def = aidDefinition(key)
    if (!def) continue
    def.avoid.forEach((w) => avoid.add(w))
    def.instead.forEach((w) => instead.add(w))
  }
  // A walker's "walked" is offered, but a wheelchair (also ticked) forbids it: avoid wins.
  for (const w of avoid) instead.delete(w)
  if (avoid.size === 0) return null
  return { avoid: [...avoid], instead: [...instead] }
}

/**
 * "moves: rolls, zooms ...; never: ran, jumped ..." - the line under `uses` in the profile
 * block, listing past-tense and base forms the story should and should not use for this child.
 */
export function movesLine(child: ChildWithAids): string | null {
  const m = movementFor(child)
  if (!m) return null
  const never = m.avoid.filter((w) => !/ing$/.test(w))
  return `${m.instead.length > 0 ? `use words like: ${m.instead.join(', ')}. ` : ''}never for this child: ${never.join(', ')}`
}

/** Every word that counts as mentioning one of this child's aids. Lower-case, longest first. */
export function mentionWords(child: ChildWithAids): string[] {
  const words = new Set<string>()
  for (const key of child.aids ?? []) aidDefinition(key)?.mentions.forEach((w) => words.add(w.toLowerCase()))
  const other = child.aid_other?.trim().toLowerCase()
  if (other) words.add(other)
  return [...words].sort((a, b) => b.length - a.length)
}

/**
 * The request's children with their aids applied: as stored when the switch is on, none when
 * it is off (a stored aid is never sent while the feature is switched off, VT-AID7).
 */
export function aidsForRequest(
  child: { aids?: readonly string[] | null; aid_other?: string | null },
  enabled: boolean = childAidsEnabled(),
): { aids: string[]; aid_other: string | null } {
  if (!enabled) return { aids: [], aid_other: null }
  return {
    aids: (child.aids ?? []).filter((k) => BY_KEY.has(k as ChildAidKey)),
    aid_other: child.aid_other?.trim() ? child.aid_other.trim() : null,
  }
}

/**
 * A child as the writer's request carries them. The aid fields are added only when the
 * switch is on and the child has one, so every other request is byte-identical to before
 * (VT-AID7).
 */
export function requestChild(
  c: { first_name: string; age: number; likes?: string[] | null; notes?: string | null; aids?: readonly string[] | null; aid_other?: string | null },
  enabled: boolean = childAidsEnabled(),
): { name: string; age: number; likes: string[]; notes: string | null; aids?: string[]; aid_other?: string | null } {
  const base = { name: c.first_name, age: c.age, likes: c.likes ?? [], notes: c.notes ?? null }
  const a = aidsForRequest(c, enabled)
  if (a.aids.length === 0 && a.aid_other === null) return base
  return { ...base, aids: a.aids, aid_other: a.aid_other }
}
