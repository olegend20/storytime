import likeRenames from '@/config/guardrails/like-renames.json'
import type { StoryOutput } from '@/lib/schemas'

/**
 * Issue #149 (owner's decision, 2026-12-03): a banned word that comes from a child's like is
 * renamed in the story, never allowed. A child who likes "water pistols" gets a story where
 * "Dev aimed his pistol" - a bare "pistol" the output blocklist rightly catches. Rewriting a
 * whole story for one noun wastes the parent's wait and often brings the word back; instead
 * the item is renamed everywhere ("water squirter") and the gate runs again on the result.
 *
 * Deterministic and free. It only ever replaces a listed word or phrase with its listed name,
 * so it cannot introduce anything the blocklist would catch, and the caller re-runs the whole
 * gate on what it returns.
 */

export interface RenameGroup {
  /** The group applies when a child's like contains one of these (case ignored). */
  likes: readonly string[]
  /** Always renamed when the group applies, so the story uses one name throughout. */
  phrases: Readonly<Record<string, string>>
  /** Renamed only when the gate reported the word as banned. */
  words: Readonly<Record<string, string>>
}

export const LIKE_RENAME_GROUPS: readonly RenameGroup[] = (likeRenames as { groups: RenameGroup[] }).groups

export interface RenameResult {
  story: StoryOutput
  /** The banned words that were renamed, lower-cased. Empty when nothing applied. */
  renamed: string[]
  /** How many places in the story changed. */
  replacements: number
}

/** The banned words the gate reported (`banned_word:<term>`), lower-cased. */
export function bannedWordsIn(failures: readonly { check: string; detail: string }[]): string[] {
  return failures
    .filter((f) => f.check === 'banned_word' && f.detail.startsWith('banned_word:'))
    .map((f) => f.detail.slice('banned_word:'.length).toLowerCase())
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** "Pistol" -> "Water squirter"; "PISTOL" -> "WATER SQUIRTER"; else as listed. */
function inCaseOf(found: string, name: string): string {
  if (found.length > 1 && found === found.toUpperCase()) return name.toUpperCase()
  if (found[0] && found[0] === found[0].toUpperCase() && found[0] !== found[0].toLowerCase()) {
    return name[0]!.toUpperCase() + name.slice(1)
  }
  return name
}

/**
 * Rename the banned words that come from a child's like. Returns the story unchanged
 * (`renamed: []`) when no reported banned word belongs to a group that a child's like
 * matches.
 */
export function renameLikedBannedWords(
  story: StoryOutput,
  banned: readonly string[],
  likes: readonly string[],
  groups: readonly RenameGroup[] = LIKE_RENAME_GROUPS,
): RenameResult {
  const liked = likes.map((l) => l.toLowerCase())
  const map = new Map<string, string>()
  const renamed: string[] = []
  for (const group of groups) {
    if (!group.likes.some((g) => liked.some((l) => l.includes(g.toLowerCase())))) continue
    const hits = banned.filter((b) => b in group.words || b in group.phrases)
    if (hits.length === 0) continue
    renamed.push(...hits)
    for (const [from, to] of Object.entries(group.phrases)) map.set(from.toLowerCase(), to)
    for (const hit of hits) if (hit in group.words) map.set(hit, group.words[hit]!)
  }
  if (map.size === 0) return { story, renamed: [], replacements: 0 }

  // One pass, longest first, so "water pistols" is renamed as a whole and never re-matched.
  const keys = [...map.keys()].sort((a, b) => b.length - a.length)
  const pattern = new RegExp(`\\b(?:${keys.map(escapeRegExp).join('|')})\\b`, 'gi')
  let replacements = 0
  const rename = (text: string): string =>
    text.replace(pattern, (found) => {
      replacements += 1
      return inCaseOf(found, map.get(found.toLowerCase())!)
    })
  const renameNullable = (text: string | null): string | null => (text === null ? null : rename(text))

  const next: StoryOutput = {
    ...story,
    title: rename(story.title),
    subtitle: renameNullable(story.subtitle),
    chapters: story.chapters.map((ch) => ({
      ...ch,
      heading: rename(ch.heading),
      text: rename(ch.text),
      shout_line: renameNullable(ch.shout_line),
    })),
    ending_line: rename(story.ending_line),
    true_facts: story.true_facts.map((f) => ({ ...f, text: rename(f.text) })),
  }
  return { story: next, renamed: [...new Set(renamed)], replacements }
}
