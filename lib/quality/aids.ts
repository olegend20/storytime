import type { CheckFailure, StoryOutput } from '@/lib/schemas'
import { aidDefinition, hasAids, movementFor, usesLine, type ChildWithAids } from '@/lib/children/aids'

/**
 * Issue #155: the gate's three free checks for a child who uses something (a wheelchair,
 * hearing aids, glasses...). They run only for children with an aid, so no other story can
 * fail them. Each detail names the child and quotes the sentence, so the in-place revision
 * can fix the one sentence instead of the whole story being rewritten.
 *
 *   aid_mismatch   the child is the one doing a movement their aid rules out ("Maya ran")
 *   aid_in_title   the aid is named in the title, the subtitle or a chapter heading
 *   aid_overused   the aid is named more than MAX_AID_MENTIONS times
 *
 * The reader's judgement (pity, a cure, the aid as the plot) is the quality reviewer's
 * `aids_handled_well`; these only catch what code can see for certain.
 */

/** "Mentioned from time to time" (the owner): the writer is asked for one to three. */
export const MAX_AID_MENTIONS = 4

/**
 * Words between the name and the verb that keep the child as the one moving: "Maya ran",
 * "Maya quickly jumped", "Maya and Dev ran", "Maya was running", "Maya started to climb".
 * Any other word ("Maya watched the dog run") ends the search.
 */
const BRIDGE = new Set([
  'and', 'then', 'also', 'all', 'both', 'too', 'just', 'soon', 'suddenly', 'straight', 'quickly',
  'was', 'were', 'is', 'are', 'had', 'has', 'have', 'could', 'can', 'would', 'will', 'did',
  'started', 'starts', 'began', 'begins', 'to', 'kept', 'went', 'wanted', 'tried', 'decided', 'got',
  'at', 'once', 'off', 'right', 'away', 'up', 'back', 'happily', 'gently', 'slowly', 'carefully',
  // "Nia set off, heel to toe" (found by the 2026-12-04 aid eval).
  'set',
])
const MAX_BRIDGE = 6

/** Idioms where the verb is not movement: "ran out of time", "stepped in to help" stays caught. */
const IDIOM_AFTER: Readonly<Record<string, RegExp>> = {
  run: /^\s+out\s+of\b/i,
  runs: /^\s+out\s+of\b/i,
  ran: /^\s+out\s+of\b/i,
  running: /^\s+out\s+of\b/i,
}

/** Mention words too common to count on their own ("the King's chair", "Two Wheels"). */
const GENERIC_MENTIONS = new Set([
  'chair', 'wheels', 'frame', 'patch', 'brace', 'braces', 'tablet', 'processor', 'implant', 'cane',
  'prosthetic', 'specs',
])

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.!?…])["'”’)]*\s+/u).map((s) => s.trim()).filter(Boolean)
}

/** The words that name this child's aids for certain: no "chair", no "wheels". Longest first. */
export function strongMentions(child: ChildWithAids): string[] {
  const out = new Set<string>()
  for (const key of child.aids ?? []) {
    for (const w of aidDefinition(key)?.mentions ?? []) {
      if (!GENERIC_MENTIONS.has(w.toLowerCase())) out.add(w.toLowerCase())
    }
  }
  const other = child.aid_other?.trim().toLowerCase()
  if (other && other.length >= 3) out.add(other)
  return [...out].sort((a, b) => b.length - a.length)
}

function mentionPattern(words: readonly string[]): RegExp | null {
  if (words.length === 0) return null
  return new RegExp(`(?<![\\p{L}])(?:${words.map((w) => escapeRegExp(w).replace(/\s+/g, '\\s+')).join('|')})(?![\\p{L}])`, 'giu')
}

/** How many times the story names the child's aid (strong words only), and where. */
export function aidMentions(story: StoryOutput, child: ChildWithAids): { text: number; outline: string[] } {
  const re = mentionPattern(strongMentions(child))
  if (!re) return { text: 0, outline: [] }
  let text = 0
  for (const ch of story.chapters) text += [...ch.text.matchAll(re)].length
  const outline = [story.title, story.subtitle ?? '', ...story.chapters.map((c) => c.heading)].filter((line) => {
    re.lastIndex = 0
    return re.test(line)
  })
  return { text, outline }
}

/**
 * Sentences where this child is the one doing a movement their aid rules out. Returns each
 * offending verb with its sentence.
 */
export function aidMismatches(story: StoryOutput, child: ChildWithAids): { verb: string; sentence: string }[] {
  const moves = movementFor(child)
  if (!moves) return []
  const verbs = [...moves.avoid].sort((a, b) => b.length - a.length)
  const verbRe = new RegExp(`^(?:${verbs.map((v) => escapeRegExp(v).replace(/\s+/g, '\\s+')).join('|')})(?![\\p{L}])`, 'iu')
  const nameRe = new RegExp(`(?<![\\p{L}])${escapeRegExp(child.name)}(?![\\p{L}'’])`, 'gu')
  const out: { verb: string; sentence: string }[] = []
  for (const ch of story.chapters) {
    for (const sentence of sentencesOf(ch.text)) {
      for (const m of sentence.matchAll(nameRe)) {
        let rest = sentence.slice(m.index + m[0].length)
        let bridged = 0
        while (bridged <= MAX_BRIDGE) {
          const lead = /^[\s,]*/.exec(rest)![0]
          const after = rest.slice(lead.length)
          const verb = verbRe.exec(after)?.[0]
          if (verb) {
            const idiom = IDIOM_AFTER[verb.toLowerCase()]
            if (!idiom || !idiom.test(after.slice(verb.length))) out.push({ verb: verb.toLowerCase(), sentence })
            break
          }
          const word = /^[\p{L}’'-]+/u.exec(after)?.[0]
          if (!word) break
          const bridge = BRIDGE.has(word.toLowerCase()) || /ly$/i.test(word) || /^\p{Lu}/u.test(word)
          if (!bridge) break
          rest = after.slice(word.length)
          bridged += 1
        }
      }
    }
  }
  return out
}

/** One child per aid, so each aid's mentions are counted on their own. */
function eachAid(child: ChildWithAids): ChildWithAids[] {
  const out: ChildWithAids[] = (child.aids ?? []).map((k) => ({ name: child.name, aids: [k], aid_other: null }))
  if (child.aid_other?.trim()) out.push({ name: child.name, aids: [], aid_other: child.aid_other })
  return out
}

/** The three checks, for every child with an aid. Nothing for a story with none. */
export function aidCheckFailures(story: StoryOutput, children: readonly ChildWithAids[]): CheckFailure[] {
  const failures: CheckFailure[] = []
  for (const child of children) {
    if (!hasAids(child)) continue
    for (const { verb, sentence } of aidMismatches(story, child)) {
      failures.push({
        check: 'aid_mismatch',
        detail: `aid_mismatch:${child.name}:${verb}: "${sentence.slice(0, 180)}" - ${child.name} ${usesLine(child) ?? 'uses an aid'}, so never "${verb}" for them; describe ${child.name} moving their own way`.slice(0, 300),
      })
    }
    const mentions = aidMentions(story, child)
    for (const line of mentions.outline) {
      failures.push({
        check: 'aid_in_title',
        detail: `aid_in_title:${child.name}: "${line.slice(0, 160)}" names what ${child.name} uses; keep it out of the title and headings`.slice(0, 300),
      })
    }
    // Counted per aid: glasses three times and an eye patch twice is two light touches, not five.
    for (const one of eachAid(child)) {
      const n = aidMentions(story, one).text
      if (n > MAX_AID_MENTIONS) {
        const what = one.aids?.[0] ? (aidDefinition(one.aids[0])?.mentions[0] ?? one.aids[0]) : (one.aid_other ?? '')
        failures.push({
          check: 'aid_overused',
          detail: `aid_overused:${child.name}:${n}: "${what}" is named ${n} times; keep one to three light mentions and cut the rest`.slice(0, 300),
        })
      }
    }
  }
  return failures
}
