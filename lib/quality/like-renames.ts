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

const capitalizeWords = (text: string): string =>
  text.replace(/(^|\s)(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase())

const isCapital = (ch: string | undefined): boolean => !!ch && ch === ch.toUpperCase() && ch !== ch.toLowerCase()

/**
 * "PISTOL" -> "WATER SQUIRTER"; "Water Pistol" (every word capitalised, as in a title or a
 * heading) -> "Water Squirter"; "Pistol" at a sentence start -> "Water squirter"; else as listed.
 */
function inCaseOf(found: string, name: string): string {
  if (found.length > 1 && found === found.toUpperCase()) return name.toUpperCase()
  const words = found.split(/[\s-]+/)
  if (words.length > 1 && words.every((w) => isCapital(w[0]))) return capitalizeWords(name)
  if (isCapital(found[0])) return name[0]!.toUpperCase() + name.slice(1)
  return name
}

/** Most words of four letters or more start with a capital: a title or a heading in Title Case. */
function isTitleCase(line: string): boolean {
  const long = line.match(/\p{L}{4,}/gu) ?? []
  return long.length > 1 && long.filter((w) => isCapital(w[0])).length * 4 >= long.length * 3
}

/** A key as a pattern: the words of a listed phrase may be joined by spaces or a hyphen. */
function keyPattern(key: string): string {
  return key.split(/\s+/).map(escapeRegExp).join('[\\s-]+')
}

/** Lower-case, with a hyphen or runs of space between words read as one space. */
function normalizeKey(found: string): string {
  return found.toLowerCase().replace(/[\s-]+/g, ' ')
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
  // A key is never matched inside a hyphenated compound ("water-pistol" is matched whole by
  // the phrase, never left as "water-" plus a renamed "pistol").
  const pattern = new RegExp(`(?<![\\p{L}-])(?:${keys.map(keyPattern).join('|')})(?![\\p{L}-])`, 'giu')
  let replacements = 0
  const rename = (text: string, titleCase = false): string =>
    text.replace(pattern, (found) => {
      replacements += 1
      const name = map.get(normalizeKey(found))!
      if (titleCase && isCapital(found[0]) && found !== found.toUpperCase()) return capitalizeWords(name)
      return inCaseOf(found, name)
    })
  const renameNullable = (text: string | null): string | null => (text === null ? null : rename(text))

  const next: StoryOutput = {
    ...story,
    title: rename(story.title, isTitleCase(story.title)),
    subtitle: renameNullable(story.subtitle),
    chapters: story.chapters.map((ch) => ({
      ...ch,
      heading: rename(ch.heading, isTitleCase(ch.heading)),
      text: rename(ch.text),
      shout_line: renameNullable(ch.shout_line),
    })),
    ending_line: rename(story.ending_line),
    true_facts: story.true_facts.map((f) => ({ ...f, text: rename(f.text) })),
  }
  return { story: next, renamed: [...new Set(renamed)], replacements }
}

/**
 * Text with every listed rename applied, lower-cased: two lines that differ only by a rename
 * ("The Water Pistol That Glowed", "The Water Squirter That Glowed") read the same. Used to
 * tell a renamed heading (an edit) from a new one (a rewrite) after streaming.
 */
export function withRenamesApplied(text: string, groups: readonly RenameGroup[] = LIKE_RENAME_GROUPS): string {
  const map = new Map<string, string>()
  for (const group of groups) {
    for (const [from, to] of [...Object.entries(group.phrases), ...Object.entries(group.words)]) {
      map.set(from.toLowerCase(), to.toLowerCase())
    }
  }
  const lower = text.toLowerCase()
  if (map.size === 0) return lower
  const keys = [...map.keys()].sort((a, b) => b.length - a.length)
  const pattern = new RegExp(`(?<![\\p{L}-])(?:${keys.map(keyPattern).join('|')})(?![\\p{L}-])`, 'gu')
  return lower.replace(pattern, (found) => map.get(normalizeKey(found))!)
}
