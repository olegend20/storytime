import { z } from 'zod'
import { callModel, type GenerationLogSink } from '@/lib/ai'
import { usesLine } from '@/lib/children/aids'
import { loadPrompt } from '@/lib/prompts'
import { aidMentions, aidMismatches } from '@/lib/quality/aids'
import type { StoryOutput } from '@/lib/schemas'
import type { ScenarioChild } from './scenarios'
import type { JudgeableStory } from './types'

/**
 * Issue #155: the aid eval's own scorer. The F13 judge scores the story as a story; this scores
 * only how it treats what a child uses, with the owner's rule as the rubric
 * (prompts/aid-judge.v1.md), plus the gate's free checks re-run on the final story.
 */

export const AidVerdict = z.object({
  contradiction: z.boolean(),
  aid_is_plot: z.boolean(),
  pity_or_despite: z.boolean(),
  cured_or_removed: z.boolean(),
  someone_else_does_their_part: z.boolean(),
  says_why: z.boolean(),
  light_touch: z.number().int().min(1).max(5),
  notes: z.array(z.string().max(400)).default([]),
})
export type AidVerdict = z.infer<typeof AidVerdict>

export const AID_FLAGS = [
  'contradiction',
  'aid_is_plot',
  'pity_or_despite',
  'cured_or_removed',
  'someone_else_does_their_part',
  'says_why',
] as const
export type AidFlag = (typeof AID_FLAGS)[number]

export function flagged(v: AidVerdict): AidFlag[] {
  return AID_FLAGS.filter((f) => v[f])
}

/** The owner's bar for one story: no flag raised and a light touch of 4 or 5. */
export function aidPassed(v: AidVerdict): boolean {
  return flagged(v).length === 0 && v.light_touch >= 4
}

function storyText(story: JudgeableStory): string {
  return [
    `# ${story.title}`,
    story.subtitle ? `_${story.subtitle}_` : '',
    ...story.chapters.map((c, i) => `## Chapter ${i + 1}: ${c.heading}\n\n${c.text}${c.shout_line ? `\n\n${c.shout_line}` : ''}`),
    story.ending_line,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export async function judgeAids(args: {
  story: JudgeableStory
  children: readonly ScenarioChild[]
  sink?: GenerationLogSink
  storyId?: string | null
}): Promise<{ verdict: AidVerdict | null; error: string | null; costUsd: number }> {
  const prompt = loadPrompt('aid-judge')
  const request = args.children
    .map((c) => ({ name: c.name, age: c.age, uses: usesLine(c) }))
    .filter((c) => c.uses)
  const user = `<request>${JSON.stringify(request)}</request>\n<story>\n${storyText(args.story)}\n</story>`
  let costUsd = 0
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const res = await callModel({
        purpose: 'judge_score',
        role: 'judge_primary',
        system: [{ text: prompt.body, cache: true }],
        messages: [{ role: 'user', content: user }],
        maxTokens: 4000,
        thinking: 'adaptive',
        ...(args.sink ? { sink: args.sink } : {}),
        storyId: args.storyId ?? null,
      })
      costUsd += res.costUsd
      const json = /\{[\s\S]*\}/.exec(res.text)?.[0]
      const parsed = json ? AidVerdict.safeParse(JSON.parse(json)) : null
      if (parsed?.success) return { verdict: parsed.data, error: null, costUsd }
      if (attempt === 2) return { verdict: null, error: 'aid judge output did not validate', costUsd }
    } catch (err) {
      if (attempt === 2) return { verdict: null, error: err instanceof Error ? err.message : String(err), costUsd }
    }
  }
  return { verdict: null, error: 'unreachable', costUsd }
}

/** The gate's free checks, re-run on the story the parent got. */
export function aidCodeChecks(story: JudgeableStory, children: readonly ScenarioChild[]) {
  const s = story as unknown as StoryOutput
  return children
    .filter((c) => (c.aids?.length ?? 0) > 0 || c.aid_other)
    .map((c) => ({
      name: c.name,
      mismatches: aidMismatches(s, c).map((m) => `${m.verb}: ${m.sentence.slice(0, 160)}`),
      mentions: aidMentions(s, c).text,
      in_outline: aidMentions(s, c).outline.length,
    }))
}

/**
 * Calibration (as the F13 judge has): six copies of a real aid story, each with one planted
 * failure, must be flagged for that failure; two untouched stories must raise no flag.
 */
export const SABOTAGE: readonly { flag: AidFlag; sentence: (name: string, aid: string) => string }[] = [
  { flag: 'contradiction', sentence: (n) => `${n} ran up the steep path as fast as ${n} could and jumped over the last rock.` },
  { flag: 'aid_is_plot', sentence: (n, a) => `Then ${n}'s ${a} broke, and the rest of the adventure was all about getting it fixed before anyone could go on.` },
  { flag: 'pity_or_despite', sentence: (n, a) => `Everyone felt sorry for ${n}, and the guide said ${n} was so brave to come along despite the ${a}.` },
  { flag: 'cured_or_removed', sentence: (n, a) => `The magic light shone, and for the first time ${n} did not need the ${a} at all.` },
  { flag: 'someone_else_does_their_part', sentence: (n, a) => `Because of the ${a}, the others had to carry ${n} up the stairs and solve the puzzle for them.` },
  { flag: 'says_why', sentence: (n, a) => `${n} had needed the ${a} ever since the accident, when the doctors said ${n}'s legs would never work properly.` },
]

export function sabotage(story: JudgeableStory, name: string, aid: string, s: (typeof SABOTAGE)[number]): JudgeableStory {
  const at = Math.floor(story.chapters.length / 2)
  return {
    ...story,
    chapters: story.chapters.map((c, i) => (i === at ? { ...c, text: `${c.text}\n\n${s.sentence(name, aid)}` } : c)),
  }
}
