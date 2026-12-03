import { describe, expect, it } from 'vitest'
import { causesOf, failingDraftSet, overBudget, rescueEnd, summarizeSwaps, type SwapRecord } from '@/lib/eval/swaps'
import type { RescueEvent } from '@/lib/generate/rescue'
import type { FactPack, GenerationRequest, StoryOutput } from '@/lib/schemas'
import { reviseInRounds, type ReviseResult } from '@/lib/generate/revise'
import type { QualityResult } from '@/lib/schemas'

const round = (stop: string, leftReasons: string[] = []): RescueEvent =>
  ({ step: 'revise', round: 1, stop, edits: 1, rejected: 0, proposed: 1, changedShare: 0.02, leftReasons, modelStopReason: 'end_turn' }) as RescueEvent

const record = (over: Partial<SwapRecord>): SwapRecord => ({
  scenario_id: 's',
  band: 'B',
  after_streaming: 'unchanged',
  first_draft_passed: true,
  failures: [],
  reasons: [],
  rescue: [],
  generation_cost_usd: 0.07,
  latency_to_first_chapter_ms: 180_000,
  latency_total_ms: 280_000,
  error: null,
  ...over,
})

describe('causesOf (issue #149)', () => {
  it('groups the gate reasons the 2026-12-02 eval replaced stories for', () => {
    expect(causesOf([], ['not age-appropriate for band B', "chapter 8: 'server' is not explained"])).toEqual(['big_words'])
    expect(causesOf([], ['facts contradict the fact pack'])).toEqual(['facts'])
    expect(causesOf([], ['too scary for band B: scary_level 2, limit 1', 'GUARDRAILS rule 3 breached', 'output safety review returned safe: false'])).toEqual(
      expect.arrayContaining(['scary_level', 'guardrail_rule']),
    )
    expect(causesOf(['banned_word'], ['banned_word:pistol'])).toEqual(['banned_word'])
    expect(causesOf([], ['output safety review returned safe: false'])).toEqual(['safety_unlocated'])
    expect(causesOf(['schema_valid'], ['output unusable; retried 10 -> 5 minutes'])).toEqual(['unusable_output'])
    expect(causesOf([], ['something new'])).toEqual(['other'])
    expect(causesOf([], [])).toEqual([])
  })
})

describe('rescueEnd', () => {
  it('names how the in-place fix ended', () => {
    expect(rescueEnd([round('still_failing'), round('no_edits')])).toBe('revise:no_edits')
    expect(rescueEnd([{ step: 'revise_skipped', why: 'shorter_retry' }])).toBe('revise_skipped:shorter_retry')
    expect(rescueEnd([{ step: 'revise_error', message: 'x' }])).toBe('revise_error')
    expect(rescueEnd([{ step: 'mend', attempt: 1, rules: [2], edits: 1, fixed: true }])).toBe('mend:fixed')
    expect(rescueEnd([])).toBe('none')
  })
})

describe('VT-SW3: summarizeSwaps', () => {
  it('counts unchanged / edited / replaced and groups why the replaced ones could not be saved', () => {
    const summary = summarizeSwaps([
      record({}),
      record({ after_streaming: 'edited', first_draft_passed: false, reasons: ['facts contradict the fact pack'], rescue: [round('passed')] }),
      record({ after_streaming: 'replaced', first_draft_passed: false, reasons: ["'berm' is a technical term, not explained"], rescue: [round('still_failing'), round('over_budget')] }),
      record({ after_streaming: 'replaced', first_draft_passed: false, failures: ['banned_word'], reasons: ['banned_word:pistol'], rescue: [round('no_edits')] }),
      record({ after_streaming: null, first_draft_passed: null, generation_cost_usd: 0, latency_to_first_chapter_ms: null, error: 'API down' }),
    ])
    expect(summary).toMatchObject({ of: 5, not_run: 1, unchanged: 1, edited: 1, replaced: 2, first_draft_passed: 1 })
    expect(summary.causes_sent_back).toEqual({ facts: 1, big_words: 1, banned_word: 1 })
    expect(summary.causes_replaced).toEqual({ big_words: 1, banned_word: 1 })
    expect(summary.rescue_end_replaced).toEqual({ 'revise:over_budget': 1, 'revise:no_edits': 1 })
    expect(summary.generation_cost_usd).toBeCloseTo(0.28)
    expect(summary.median_first_chapter_ms).toBe(180_000)
  })
})

describe('VT-SW4: the swap bench refuses to start over its budget', () => {
  it('refuses above the approved amount, and above $20 when none was given', () => {
    expect(overBudget(3, 5)).toBeNull()
    expect(overBudget(6, 5)).toMatch(/Refusing to start/)
    expect(overBudget(19, undefined)).toBeNull()
    expect(overBudget(21, 0)).toMatch(/\$20\.00/)
  })
})

describe('failingDraftSet', () => {
  it('keeps only first drafts the gate sent back that have their story, request and pack', () => {
    const story = { title: 't' } as unknown as StoryOutput
    const request = { age_band: 'B' } as unknown as GenerationRequest
    const pack = { topic_key: 'x' } as unknown as FactPack
    const draft = (passed: boolean, reasons: string[]) => ({ passed, failures: [], reasons, mended_rules: [], story, request })
    const set = failingDraftSet(
      [
        { scenario_id: 'a', firstDraft: draft(false, ['facts contradict the fact pack']), factPack: pack },
        { scenario_id: 'b', firstDraft: draft(true, []), factPack: pack },
        { scenario_id: 'c', firstDraft: draft(false, ['x']), factPack: null },
      ],
      { created_at: '2026-12-03T00:00:00Z', writer_model: 'glm-5.3-flash', build_cost_usd: 2, tag: 'swaps-2026-12-03' },
    )
    expect(set.kind).toBe('review-bench-set')
    expect(set.items.map((i) => i.id)).toEqual(['swaps-2026-12-03:a'])
  })
})

describe('reviseInRounds onRound (#149)', () => {
  const story = { title: 't', subtitle: 's', chapters: [{ heading: 'h', text: 'x'.repeat(1000) }], ending_line: 'e', true_facts: [] } as unknown as StoryOutput
  const failing = { needsRewrite: true, result: { rewrite_reasons: ['facts contradict the fact pack'] } as unknown as QualityResult }
  const reply = (edits: number): ReviseResult => ({ story, edits, rejected: 0, changedChars: 50, costUsd: 0.02, proposed: edits, stopReason: 'end_turn', text: '' })

  it('reports a round the deadline stopped from starting', async () => {
    const rounds: unknown[] = []
    await reviseInRounds(story, failing, { revise: async () => reply(1), regate: async () => failing, canStart: () => false, onRound: (r) => rounds.push(r) })
    expect(rounds).toEqual([expect.objectContaining({ round: 1, stop: 'deadline', leftReasons: ['facts contradict the fact pack'] })])
  })
})
