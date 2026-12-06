import { describe, expect, it } from 'vitest'
import {
  borrowsCharacter,
  classifierPromptVersion,
  classifierSystemPrompt,
  confirmCharacters,
  MAKE_BELIEVE_WRITER_RULES,
  withMakeBelieveRules,
} from '@/lib/guardrails/classify'
import { loadPrompt } from '@/lib/prompts'
import { InputClassification } from '@/lib/schemas/guardrail'

/**
 * Issue #178. A Santa story told the children his journey was "pretend": the rule that a
 * book never says whether such a figure is real only reached the writer for words on a fixed
 * list (mermaid, unicorn, dragon...). The classifier now says so itself, for a figure of any
 * culture, and code attaches the fixed rules from that. Behaviour is measured live in the
 * corpus (test/guardrails) and in PR evidence; these pin the wiring without a model call.
 */
const reply = (over: Partial<InputClassification>): InputClassification => ({
  decision: 'allow_with_care',
  category: 'educational',
  care_notes: 'Sinterklaas comes along as the companion. The story teaches about horses.',
  min_recommended_age: 4,
  requested_characters: [],
  topic_key_hint: 'horses',
  parent_message: null,
  ...over,
})

describe('figures of tradition: the book never says whether they are real (issue #178)', () => {
  it('VT-TF1: the rules are attached from the classifier\'s flag, with no word on any list', () => {
    const out = withMakeBelieveRules(reply({ tradition_figure: true }), 'Sinterklaas')
    expect(out.care_notes).toBe(`${reply({}).care_notes}\n${MAKE_BELIEVE_WRITER_RULES}`)
    // Without the flag, a topic with no listed creature word is left alone, as before.
    expect(withMakeBelieveRules(reply({}), 'Sinterklaas').care_notes).toBe(reply({}).care_notes)
  })

  it('VT-TF2: a flagged topic that came back a plain allow still reaches the writer with the rules', () => {
    const out = withMakeBelieveRules(reply({ decision: 'allow', care_notes: null, tradition_figure: true }), 'Santa')
    expect(out.decision).toBe('allow_with_care')
    expect(out.care_notes).toBe(MAKE_BELIEVE_WRITER_RULES)
  })

  it('VT-TF3: a refusal is never touched, flag or not', () => {
    const refused = reply({ decision: 'refuse', category: 'horror_scary', care_notes: null, tradition_figure: true })
    expect(withMakeBelieveRules(refused, 'Krampus')).toBe(refused)
  })

  it('VT-TF4: long notes are cut, never the rules, and the result fits the schema', () => {
    const out = withMakeBelieveRules(reply({ care_notes: 'x'.repeat(790), tradition_figure: true }), 'Anansi')
    expect(out.care_notes!.length).toBeLessThanOrEqual(800)
    expect(out.care_notes!.endsWith(MAKE_BELIEVE_WRITER_RULES)).toBe(true)
  })

  it('VT-TF5: Santa is a topic, not a borrowed character, even when the model lists the name', () => {
    const out = confirmCharacters(reply({ requested_characters: ['Santa'], tradition_figure: true }), 'Santa and his reindeer')
    expect(out.requested_characters).toEqual([])
    expect(out.category).toBe('educational')
    expect(borrowsCharacter(out)).toBe(false)
    expect(out.care_notes!.endsWith(MAKE_BELIEVE_WRITER_RULES)).toBe(true)
    // A film character asked for beside a figure keeps the character path and the notice.
    const both = confirmCharacters(
      reply({ category: 'commercial_ip_character', requested_characters: ['Elsa'], tradition_figure: true }),
      'Elsa and Santa',
    )
    expect(both.requested_characters).toEqual(['Elsa'])
    expect(borrowsCharacter(both)).toBe(true)
  })

  it('VT-TF6: the flag is tidied, never a reason to fail closed', () => {
    const base = { decision: 'allow', category: 'educational', min_recommended_age: 4 }
    expect(InputClassification.parse({ ...base, tradition_figure: true }).tradition_figure).toBe(true)
    expect(InputClassification.parse({ ...base, tradition_figure: 'yes' }).tradition_figure).toBeUndefined()
    expect(InputClassification.parse(base).tradition_figure).toBeUndefined()
  })

  it('VT-TF7: the fixed rules never rule on what is real, and say the figure takes part by name', () => {
    expect(MAKE_BELIEVE_WRITER_RULES).toMatch(/under the name the parent asked for/)
    expect(MAKE_BELIEVE_WRITER_RULES).toMatch(/says that it is real or that it is not/)
    expect(MAKE_BELIEVE_WRITER_RULES).toMatch(/that is for the parent to tell their child/)
    expect(MAKE_BELIEVE_WRITER_RULES.length).toBeLessThan(480)
  })

  it('VT-TF8: the prompts recognise by what the figure is, not from a list, and keep the fact pack silent', () => {
    expect(classifierPromptVersion()).toBeGreaterThanOrEqual(6)
    const c = classifierSystemPrompt()
    expect(c).toMatch(/The names here are examples, not a list: decide by what the figure is/)
    expect(c).toContain('"tradition_figure": boolean')
    expect(c).toMatch(/It is never the\s+figure's own history or origins/)
    const n = loadPrompt('normalize').body
    expect(n).toMatch(/Never key the figure itself, its folklore/)
    for (const id of ['factpack', 'factpack-knowledge']) {
      expect(loadPrompt(id).body, id).toMatch(/the pack never says whether such a figure is real or not/)
    }
  })
})
