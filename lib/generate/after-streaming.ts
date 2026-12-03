import type { QualityResult, StoryOutput } from '@/lib/schemas'

/**
 * What the parent saw happen to the story after it began streaming (issue #85): nothing, a
 * few sentences edited in place (the mend, the cut or the revision), or the whole story
 * replaced by a rewrite or a shorter retry.
 *
 * Here, not in `lib/eval`, since issue #132: the owner's writer trial records it for each
 * saved story, and nothing in the request path may import the eval harness. The eval reads
 * the same function, so a trial book and an eval story are counted the same way.
 */
export type AfterStreaming = 'unchanged' | 'edited' | 'replaced'

/**
 * Read from the stories themselves: a new title or new headings is a replaced story (a
 * rewrite), the same ones with different text, or with a renamed word in them, an edited one.
 * A lost rewrite that fell back to attempt 1 (#72) is not replaced, whatever the ladder did to it after. Rung 3's shorter retry
 * is replaced: the unusable draft streamed first. Without the stories, the gate's record is
 * the guess.
 */
export function afterStreaming(quality: QualityResult, first?: StoryOutput, delivered?: StoryOutput): AfterStreaming {
  if ((quality.first_attempt?.reasons ?? []).some((r) => r.startsWith('output unusable; retried'))) return 'replaced'
  if (first && delivered) {
    const outline = (s: StoryOutput) => [s.title, s.subtitle ?? '', ...s.chapters.map((c) => c.heading)]
    const body = (s: StoryOutput) => JSON.stringify([s.chapters.map((c) => c.text), s.ending_line, s.true_facts])
    const a = outline(first)
    const b = outline(delivered)
    if (a.length !== b.length || a.some((line, i) => !sameLine(line, b[i]!))) return 'replaced'
    if (a.some((line, i) => line !== b[i])) return 'edited'
    return body(first) !== body(delivered) ? 'edited' : 'unchanged'
  }
  const fellBack = quality.rewrite_reasons.some((r) => r.startsWith('rewrite output unusable'))
  if (quality.attempt === 2 && !fellBack) return 'replaced'
  return (quality.mended?.edits ?? 0) + (quality.mended?.cut ?? 0) > 0 ? 'edited' : 'unchanged'
}

/**
 * A title or heading kept apart from a word or two: a renamed word (issue #149: a liked water
 * pistol becomes a "water squirter" in "The Water Pistol That Glowed") is an edit the parent
 * sees in one line, not a new story. A rewrite brings new headings, which share few words.
 */
function sameLine(a: string, b: string): boolean {
  if (a === b) return true
  const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []
  const left = words(a)
  const right = words(b)
  const pool = [...right]
  let differ = 0
  for (const w of left) {
    const i = pool.indexOf(w)
    if (i >= 0) pool.splice(i, 1)
    else differ++
  }
  differ = Math.max(differ, pool.length)
  return differ <= 2 && differ * 2 < Math.max(left.length, right.length)
}

/**
 * "First draft untouched", the owner's hill-climb count (2026-10-08): one writing call, the
 * gate sent nothing back, no hard rule was mended, and the text the parent read is the text
 * that was saved.
 */
export function firstDraftUntouched(quality: QualityResult, writeCalls: number, after: AfterStreaming): boolean {
  return (
    writeCalls <= 1 &&
    (quality.first_attempt ?? null) === null &&
    (quality.mended?.rules ?? []).length === 0 &&
    after === 'unchanged' &&
    quality.outcome !== 'discarded'
  )
}
