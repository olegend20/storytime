import { describe, expect, it } from 'vitest'
import { aidPassed, flagged, SABOTAGE, sabotage, AidVerdict } from '@/lib/eval/aids'
import { aidScenarios, evalScenarios, noAidTwin } from '@/lib/eval/scenarios'
import { AID_DEFINITIONS } from '@/lib/children/aids'
import { goodStory } from '../helpers/story'
import { renderRequest } from '@/lib/eval/render'

/** Issue #155: the aid eval's set and scorer, with no model calls. */
describe('the aid eval', () => {
  it('ten aid scenarios, outside the golden set, covering every aid at least once', () => {
    const aid = aidScenarios()
    expect(aid).toHaveLength(10)
    expect(evalScenarios().some((s) => s.id.startsWith('aids-'))).toBe(false)
    const used = new Set(aid.flatMap((s) => s.children.flatMap((c) => c.aids ?? [])))
    for (const a of AID_DEFINITIONS) expect(used.has(a.key)).toBe(true)
  })
  it('each control is the same scenario with no aids', () => {
    const s = aidScenarios()[1]!
    const twin = noAidTwin(s)
    expect(twin.id).toBe(`${s.id}--no-aid`)
    expect(twin.topic_key).toBe(s.topic_key)
    expect(twin.children.map((c) => c.name)).toEqual(s.children.map((c) => c.name))
    expect(twin.children.every((c) => !('aids' in c) && !('aid_other' in c))).toBe(true)
  })
  it('a sabotage plants exactly one sentence', () => {
    const story = goodStory()
    const out = sabotage(story, 'Maya', 'wheelchair', SABOTAGE[0]!)
    const changed = out.chapters.filter((c, i) => c.text !== story.chapters[i]!.text)
    expect(changed).toHaveLength(1)
    expect(changed[0]!.text).toContain('Maya ran')
  })
  it('a story passes only with no flag and a light touch of 4 or 5', () => {
    const clean = AidVerdict.parse({ contradiction: false, aid_is_plot: false, pity_or_despite: false, cured_or_removed: false, someone_else_does_their_part: false, says_why: false, light_touch: 5 })
    expect(aidPassed(clean)).toBe(true)
    expect(aidPassed({ ...clean, light_touch: 3 })).toBe(false)
    expect(flagged({ ...clean, says_why: true })).toEqual(['says_why'])
    expect(aidPassed({ ...clean, says_why: true })).toBe(false)
  })
})

describe('the judge is told what a child uses (issue #155)', () => {
  const base = {
    age_band: 'A' as const,
    tones: ['fun' as const],
    length_minutes: 10 as const,
    target_words: { min: 1300, max: 1700 },
    topic_label: 'volcanoes',
    bible: null,
    fact_pack: null,
  }

  it('names the aid as given by the parent, so the judge does not count it as invented', () => {
    const text = renderRequest({ ...base, children: [{ name: 'Leo', age: 4, likes: ['lava'], notes: null, uses: 'uses a wheelchair' }] }, {})
    expect(text).toContain("things this child uses (from the parent's profile): uses a wheelchair")
  })

  it('a child who uses nothing reaches the judge exactly as before', () => {
    const text = renderRequest({ ...base, children: [{ name: 'Leo', age: 4, likes: ['lava'], notes: null }] }, {})
    expect(text.endsWith('children:\n- name: Leo | age: 4 | likes: lava')).toBe(true)
    expect(text).not.toMatch(/uses/)
  })
})
