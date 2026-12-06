import { describe, expect, it } from 'vitest'
import {
  borrowsCharacter,
  classifierPromptVersion,
  classifierSystemPrompt,
  confirmCharacters,
  MAKE_BELIEVE_WRITER_RULES,
  withMakeBelieveRules,
} from '@/lib/guardrails/classify'
import { charactersTakingPart } from '@/lib/guardrails/output'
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
    // The figure's name must reach the writer: with no notes, the parent's own words stand in.
    expect(out.care_notes).toBe(`The parent asked for this in tonight's story: "Santa".\n${MAKE_BELIEVE_WRITER_RULES}`)
  })

  it('VT-TF9: a known film character stays a character whatever the flag or the label says', () => {
    for (const topic of ['Elsa and Santa', 'Elsa']) {
      const out = confirmCharacters(reply({ category: 'educational', requested_characters: ['Elsa'], tradition_figure: true }), topic)
      expect(out.requested_characters, topic).toEqual(['Elsa'])
      expect(out.category, topic).toBe('commercial_ip_character')
      expect(borrowsCharacter(out), topic).toBe(true)
    }
  })

  it('VT-TF12: Rudolph and Frosty belong to someone: they keep the notice, and still get the rules', () => {
    for (const [name, topic] of [['Rudolph', 'Rudolph the red-nosed reindeer'], ['Frosty', 'Frosty the snowman']] as const) {
      const out = confirmCharacters(reply({ requested_characters: [name], tradition_figure: true }), topic)
      expect(out.requested_characters, name).toEqual([name])
      expect(borrowsCharacter(out), name).toBe(true)
      expect(out.care_notes!.endsWith(MAKE_BELIEVE_WRITER_RULES), name).toBe(true)
    }
  })

  it('VT-TF13: an ordinary word is not a character: only the name with its capital counts in a story', () => {
    expect(charactersTakingPart('The grass sparkled with frosty dew beside frosty windows.')).toEqual([])
    expect(charactersTakingPart('Milo gave a goofy grin and laughed with goofy delight.')).toEqual([])
    expect(charactersTakingPart('"Hello!" said Frosty, and the children waved.')).toContain('Frosty')
    expect(charactersTakingPart('They walked on with Rudolph.')).toContain('Rudolph')
    expect(charactersTakingPart('Elsa waved at them.')).toContain('Elsa')
    // A name listed with a lower-case first word still counts at the start of a sentence.
    expect(charactersTakingPart('The Gruffalo smiled at them.')).toContain('the Gruffalo')
    expect(charactersTakingPart('Then the Gruffalo smiled.')).toContain('the Gruffalo')
    expect(charactersTakingPart('The Hulk helped them lift it.')).toContain('the Hulk')
    expect(charactersTakingPart('The hulk of the old ship appeared.')).toEqual([])
    expect(charactersTakingPart('FROSTY WAVED.')).toContain('Frosty')
  })

  it('VT-TF10: a figure the model listed under another name keeps its notes and is not a character', () => {
    const untyped = confirmCharacters(
      reply({ category: 'commercial_ip_character', care_notes: 'Father Christmas comes along. The story teaches about winter.', requested_characters: ['Santa Claus'], tradition_figure: true }),
      'Father Christmas',
    )
    expect(untyped.requested_characters).toEqual([])
    expect(borrowsCharacter(untyped)).toBe(false)
    expect(untyped.care_notes).toBe(`Father Christmas comes along. The story teaches about winter.\n${MAKE_BELIEVE_WRITER_RULES}`)
  })

  it('VT-TF14: the flag never hides a character asked for beside the figure, listed or not', () => {
    // The Grinch and Gabby are on no list: only the parent's typed words confirm them.
    const cases: [string, string[], 'commercial_ip_character' | 'educational'][] = [
      ['Santa and the Grinch', ['Santa', 'the Grinch'], 'commercial_ip_character'],
      ['Santa and the Grinch', ['Santa', 'the Grinch'], 'educational'],
      ['Santa and the Grinch', ['the Grinch'], 'commercial_ip_character'],
      ['the tooth fairy and Gabby', ['Gabby'], 'commercial_ip_character'],
    ]
    for (const [topic, names, category] of cases) {
      const out = confirmCharacters(reply({ category, requested_characters: names, tradition_figure: true }), topic)
      expect(out.requested_characters, `${topic} ${category}`).toEqual(names)
      expect(out.category).toBe('commercial_ip_character')
      expect(borrowsCharacter(out), `${topic} ${category}`).toBe(true)
      expect(out.care_notes!.endsWith(MAKE_BELIEVE_WRITER_RULES)).toBe(true)
    }
  })

  it('VT-TF11: notes too long to fit are cut at the end of a sentence, never mid-instruction', () => {
    const long = `${'Handle the grandfather gently. '.repeat(9)}The story MUST NOT describe how he died or dwell on the funeral at all, ever.`
    const out = withMakeBelieveRules(reply({ care_notes: long, tradition_figure: true }), 'Santa')
    const own = out.care_notes!.slice(0, -MAKE_BELIEVE_WRITER_RULES.length - 1)
    expect(own.endsWith('gently.')).toBe(true)
    expect(out.care_notes!.length).toBeLessThanOrEqual(800)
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
