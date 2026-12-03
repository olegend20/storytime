import { afterEach, describe, expect, it, vi } from 'vitest'
import type { QualityResult, StoryOutput } from '@/lib/schemas'

/**
 * Issue #149: a revision whose first call spent every token thinking and returned no edit is
 * asked once more with thinking off - and only then, and only for a model where "off" changes
 * the request.
 */

const calls = vi.hoisted(() => ({ asked: [] as { thinking?: string; model?: string }[], replies: [] as { text: string; stopReason: string }[] }))

vi.mock('@/lib/ai', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ai')>('@/lib/ai')
  return {
    ...actual,
    callModel: async (opts: { thinking?: string; model?: string }) => {
      calls.asked.push({ ...(opts.thinking ? { thinking: opts.thinking } : {}), ...(opts.model ? { model: opts.model } : {}) })
      const reply = calls.replies.shift() ?? { text: '', stopReason: 'end_turn' }
      return { text: reply.text, stopReason: reply.stopReason, costUsd: 0.01, data: null, latencyMs: 1, model: opts.model ?? 'stub', replayed: true }
    },
  }
})

const { reviseStory } = await import('@/lib/generate/revise')

const SENTENCE = 'Dunlop was a doctor who fixed bikes.'
const story = {
  title: 'T',
  subtitle: 'S',
  chapters: [{ heading: 'Chapter 1', text: `${SENTENCE} The tyre went pop. ${'Dev rode on down the lane. '.repeat(20)}` }],
  ending_line: 'Goodnight.',
  true_facts: [],
} as unknown as StoryOutput
const result = { rewrite_reasons: ['facts contradict the fact pack'], safety: null } as unknown as QualityResult
const request = { age_band: 'B', children: [{ name: 'Dev', age: 6 }], target_words: { min: 1, max: 2 } } as never
const edit = JSON.stringify({ edits: [{ part: 'chapter', index: 0, find: SENTENCE, replace: 'Dunlop fixed bikes.' }] })

afterEach(() => {
  calls.asked.length = 0
  calls.replies.length = 0
})

describe('reviseStory: one retry without thinking (#149)', () => {
  it('GLM: an empty reply cut off at max_tokens is asked again with thinking off, and its edit is applied', async () => {
    calls.replies.push({ text: '', stopReason: 'max_tokens' }, { text: edit, stopReason: 'end_turn' })
    const out = await reviseStory(story, result, request, null, { model: 'glm-5.3-flash' })
    expect(calls.asked).toEqual([{ model: 'glm-5.3-flash' }, { model: 'glm-5.3-flash', thinking: 'off' }])
    expect(out).toMatchObject({ edits: 1, thinkingOffRetry: true, costUsd: 0.02 })
    expect(out.story.chapters[0]!.text).toContain('Dunlop fixed bikes.')
  })

  it('no retry when the first reply had edits, when it ended normally, or for a model where "off" sends nothing', async () => {
    calls.replies.push({ text: edit, stopReason: 'max_tokens' })
    expect(await reviseStory(story, result, request, null, { model: 'glm-5.3-flash' })).toMatchObject({ edits: 1, thinkingOffRetry: false })
    calls.replies.push({ text: '{"edits": []}', stopReason: 'end_turn' })
    expect(await reviseStory(story, result, request, null, { model: 'glm-5.3-flash' })).toMatchObject({ edits: 0, thinkingOffRetry: false })
    calls.replies.push({ text: '', stopReason: 'max_tokens' })
    expect(await reviseStory(story, result, request, null, { model: 'claude-sonnet-5' })).toMatchObject({ edits: 0, thinkingOffRetry: false })
    expect(calls.asked).toHaveLength(3)
  })

  it('no retry when the deadline leaves no time for another revise call', async () => {
    calls.replies.push({ text: '', stopReason: 'max_tokens' })
    const out = await reviseStory(story, result, request, null, { model: 'glm-5.3-flash', deadlineAt: Date.now() + 10_000 })
    expect(out).toMatchObject({ edits: 0, thinkingOffRetry: false })
    expect(calls.asked).toHaveLength(1)
  })
})
