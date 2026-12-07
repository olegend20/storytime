import { describe, expect, it } from 'vitest'
import { callModel } from '@/lib/ai'
import { fixtureKey, writeFixture } from '@/lib/ai/fixtures'
import { modelForRole } from '@/lib/ai/pricing'
import { JUDGE_EFFORT, JUDGE_MAX_TOKENS, judgeEffort } from '@/lib/eval/judge'

/**
 * Issue #194: the primary judge runs at low effort; the second judge is left as it was.
 *
 * Fixtures are keyed by the whole request, `output_config` included, so a fixture written
 * under the key WITH `effort: low` is found only if that is what the call really sends.
 */
const messages = [{ role: 'user' as const, content: 'effort probe' }]

function fixture(purpose: 'judge_score' | 'judge_pairwise', model: string, extra: Record<string, unknown>): void {
  writeFixture(purpose, fixtureKey({ model, messages, max_tokens: JUDGE_MAX_TOKENS, ...extra }), {
    purpose,
    model,
    response: { content: [{ type: 'text', text: 'ok' }] },
    usage: { input_tokens: 1, cache_read_tokens: 0, cache_write_tokens: 0, output_tokens: 1 },
    stop_reason: 'end_turn',
    recorded_at: '2026-12-07T00:00:00.000Z',
  })
}

describe('the judge effort (issue #194)', () => {
  it('VT-JE1: a primary-judge SCORE call sends effort low with adaptive thinking', async () => {
    const effort = judgeEffort('judge_primary')
    expect(effort).toBe('low')
    expect(judgeEffort()).toBe('low')
    const model = modelForRole('judge_primary')
    fixture('judge_score', model, { thinking: { type: 'adaptive' }, output_config: { effort: 'low' } })
    const res = await callModel({
      purpose: 'judge_score',
      role: 'judge_primary',
      messages,
      maxTokens: JUDGE_MAX_TOKENS,
      thinking: 'adaptive',
      ...(effort ? { effort } : {}),
    })
    expect(res.text).toBe('ok')
  })

  it('VT-JE2: a PAIRWISE call on the primary judge sends the same effort', async () => {
    const model = modelForRole('judge_primary')
    fixture('judge_pairwise', model, { thinking: { type: 'adaptive' }, output_config: { effort: 'low' } })
    const effort = judgeEffort('judge_primary')
    const res = await callModel({
      purpose: 'judge_pairwise',
      role: 'judge_primary',
      messages,
      maxTokens: JUDGE_MAX_TOKENS,
      thinking: 'adaptive',
      ...(effort ? { effort } : {}),
    })
    expect(res.text).toBe('ok')
  })

  it('VT-JE3: the second judge sends no effort', () => {
    expect(judgeEffort('judge_secondary')).toBeUndefined()
    expect(Object.keys(JUDGE_EFFORT).sort()).toEqual(['judge_primary', 'judge_secondary'])
  })
})
