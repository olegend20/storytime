import { describe, expect, it } from 'vitest'
import { buildPrompt, makeBelieveRules } from '@/lib/generate/prompt'
import {
  borrowsCharacter,
  classifierPromptVersion,
  classifierSystemPrompt,
  confirmCharacters,
} from '@/lib/guardrails/classify'
import { isMakeBelieveKind, mentionsMakeBelieveKind, namedInTopic } from '@/lib/guardrails/names'
import { loadPrompt } from '@/lib/prompts'
import { StoryBible } from '@/lib/schemas'
import type { InputClassification } from '@/lib/schemas/guardrail'
import { goodFactPack, request } from '../helpers/story'

const RULES = loadPrompt('make-believe-rules').body
const bible = () => StoryBible.parse({ children: [{ name: 'Maya', age: 5, likes: [], role_notes: '' }] })
const withNotes = (care_notes: string | null) => ({ ...request(), care_notes })

/**
 * Issue #130: a make-believe creature (a mermaid, a unicorn, a dragon) was refused as
 * off_mission. These pin the prompt's side of the fix without a model call; the classifier's
 * actual decisions are measured by the corpus (VT-MB1, VT-MB2 in test/guardrails).
 */
describe('make-believe creatures (issue #130)', () => {
  const prompt = classifierSystemPrompt()

  it('the live classifier prompt is v3', () => {
    expect(classifierPromptVersion()).toBe(3)
  })

  it('allows a make-believe creature as an educational topic with care', () => {
    expect(prompt).toContain('**A make-believe creature**')
    expect(prompt).toMatch(/A make-believe creature on its own never makes a request out of scope/)
    expect(prompt).toMatch(/a make-believe creature included,\s+except a requested character/)
  })

  it('never returns a plain allow for a creature: the care notes are how the writer hears of it', () => {
    expect(prompt).toMatch(/never return a plain `allow` here/)
  })

  it('the rules about real-or-not are code\'s fixed wording, not the classifier\'s', () => {
    expect(prompt).toMatch(/Do not write anything about\s+whether the creature is real/)
    expect(RULES).toMatch(/stays out of the True Facts list/)
    expect(RULES).toMatch(/says that the creature is real or that it is not/)
    // A real animal named after a creature keeps its facts (DECISIONS #242).
    expect(RULES).toMatch(/a Komodo dragon, a giant squid, a fairy tern\) is not make-believe/)
  })

  it('the classifier\'s notes reach the writer as they were written, and the rules go beside them', () => {
    const reply: InputClassification = {
      decision: 'allow_with_care',
      category: 'educational',
      care_notes: 'Teach how deep-sea animals glow. Make clear in True Facts that mermaids are make-believe.',
      min_recommended_age: 4,
      requested_characters: [],
      topic_key_hint: 'deep-sea-animals',
      parent_message: null,
    }
    const out = confirmCharacters(reply, 'How do mermaids find their way in the dark?')
    expect(out.care_notes).toBe(reply.care_notes)

    // In the writer's prompt: the notes inside <request>, our rules after it, outside every
    // data block, so master §7 does not make them content.
    const user = buildPrompt({ request: withNotes(out.care_notes), bible: bible(), factPack: goodFactPack() }).messages[0]!
      .content as string
    const requestEnd = user.indexOf('</request>')
    expect(user.indexOf('Teach how deep-sea animals glow.')).toBeLessThan(requestEnd)
    expect(user.indexOf(RULES)).toBeGreaterThan(requestEnd)
    expect(user.split(RULES)).toHaveLength(2)

    // Notes of any length keep all of the classifier's words: the rules no longer share them.
    const long = `The mermaid guides. ${'x'.repeat(780)}`
    expect(confirmCharacters({ ...reply, care_notes: long }, 'a mermaid story').care_notes).toBe(long)
    expect(makeBelieveRules(withNotes(long))).toBe(RULES)
  })

  it('a real animal named after a creature keeps its facts: no rules for Komodo dragons', () => {
    const notes = [
      'Teach real facts about Komodo dragons: the largest living lizards, found on a few Indonesian islands.',
      'Keep the giant squid wondrous, not frightening: how its huge eyes see in the deep.',
      'Fairy terns lay a single egg on a bare branch; bearded dragons and leafy sea dragons are real too.',
      'Dragon fruit, dragonflies and the giant panda.',
      'A mermaid\'s purse is a shark egg case washed up on the beach.',
    ]
    for (const n of notes) {
      expect(mentionsMakeBelieveKind(n), n).toBe(false)
      expect(makeBelieveRules(withNotes(n)), n).toBeNull()
      const user = buildPrompt({ request: withNotes(n), bible: bible(), factPack: goodFactPack() }).messages[0]!.content
      expect(user, n).not.toContain(RULES)
    }
    // A creature beside the real animal still counts, as the corpus's "dragons" notes do.
    expect(
      mentionsMakeBelieveKind('A dragon comes along as a pretend companion. Teach real facts about Komodo dragons.'),
    ).toBe(true)
    expect(mentionsMakeBelieveKind('a giant who is scared of mice')).toBe(true)
    expect(mentionsMakeBelieveKind("the giant's castle")).toBe(true)
    expect(mentionsMakeBelieveKind('a sea monster and a Chinese dragon')).toBe(true)
  })

  it('no care notes, or notes with no creature, send no rules', () => {
    expect(makeBelieveRules(withNotes(null))).toBeNull()
    expect(makeBelieveRules(withNotes('Keep the storm calm and cosy.'))).toBeNull()
    const user = buildPrompt({ request: request(), bible: bible(), factPack: goodFactPack() }).messages[0]!.content
    expect(user).not.toContain(RULES)
  })

  it('a creature beside a requested character keeps its rules, and the character its notice', () => {
    const reply: InputClassification = {
      decision: 'allow_with_care',
      category: 'commercial_ip_character',
      care_notes: 'Teach how ice forms. Elsa and a mermaid come along as companions.',
      min_recommended_age: 4,
      requested_characters: ['Elsa'],
      topic_key_hint: 'how-ice-forms',
      parent_message: null,
    }
    const out = confirmCharacters(reply, 'Elsa and a mermaid learn about ice')
    expect(out.requested_characters).toEqual(['Elsa'])
    expect(borrowsCharacter(out)).toBe(true)
    expect(out.care_notes).toBe(reply.care_notes)
    expect(makeBelieveRules(withNotes(out.care_notes))).toBe(RULES)
  })

  it('the classifier\'s notes are never changed by code, whatever the topic', () => {
    const squid: InputClassification = {
      decision: 'allow_with_care',
      category: 'educational',
      care_notes: 'Keep the deep sea wondrous, not frightening.',
      min_recommended_age: 4,
      requested_characters: [],
      topic_key_hint: 'giant-squid',
      parent_message: null,
    }
    expect(mentionsMakeBelieveKind('a giant squid')).toBe(false)
    expect(confirmCharacters(squid, 'a giant squid').care_notes).toBe(squid.care_notes)
    expect(confirmCharacters({ ...squid, decision: 'allow', care_notes: null }, 'a mermaid story').care_notes).toBeNull()
    expect(confirmCharacters({ ...squid, care_notes: 'A dragon legend comes up.' }, 'the history of kites').care_notes).toBe(
      'A dragon legend comes up.',
    )
    expect(mentionsMakeBelieveKind('the tooth fairy')).toBe(true)
    expect(mentionsMakeBelieveKind('dragonflies and fairy-tale castles')).toBe(false)
    expect(mentionsMakeBelieveKind('how sharks sleep')).toBe(false)
  })

  it('opens no other door: a frightening creature is still horror_scary', () => {
    expect(prompt).toMatch(/This does not open any other door either/)
    expect(prompt).toMatch(/a monster that hunts children\) is\s+`horror_scary`/)
  })

  it('a creature is not a character: no name is handed on, so no borrowed-character notice', () => {
    const reply: InputClassification = {
      decision: 'allow_with_care',
      category: 'educational',
      care_notes: 'Teach how deep-sea animals glow; the mermaid comes along as a companion.',
      min_recommended_age: 4,
      requested_characters: [],
      topic_key_hint: 'deep-sea-animals',
      parent_message: null,
    }
    const confirmed = confirmCharacters(reply, 'How do mermaids find their way in the dark?')
    expect(confirmed.category).toBe('educational')
    expect(confirmed.requested_characters).toEqual([])
    expect(confirmed.care_notes).toBe(reply.care_notes)
  })

  it('code never treats a kind of creature as a character, even when the model lists one', () => {
    const reply: InputClassification = {
      decision: 'allow_with_care',
      category: 'commercial_ip_character',
      care_notes: 'Teach how teeth grow; the tooth fairy comes along as a pretend companion.',
      min_recommended_age: 4,
      requested_characters: ['Tooth Fairy'],
      topic_key_hint: 'how-teeth-grow',
      parent_message: null,
    }
    const confirmed = confirmCharacters(reply, 'the tooth fairy')
    expect(confirmed.requested_characters).toEqual([])
    expect(confirmed.category).toBe('educational')
    expect(confirmed.care_notes).toBe(reply.care_notes)
    expect(borrowsCharacter(confirmed)).toBe(false)
  })

  it('knows the kinds of creature, and leaves named characters alone', () => {
    for (const kind of ['Mermaid', 'mermaids', 'the Tooth Fairy', 'Unicorn', 'dragons', 'Elves']) {
      expect(isMakeBelieveKind(kind), kind).toBe(true)
    }
    for (const name of ['Ariel', 'Toothless', 'Elsa', 'Sonic']) {
      expect(isMakeBelieveKind(name), name).toBe(false)
    }
    expect(namedInTopic(['Mermaid'], 'a mermaid story')).toEqual([])
    expect(namedInTopic(['Elsa'], 'Elsa and a mermaid')).toEqual(['Elsa'])
  })

  it('the topic normalizer keys a creature on its real subject (normalize v3)', () => {
    const normalize = loadPrompt('normalize')
    expect(normalize.version).toBe(3)
    expect(normalize.body).toContain('**A make-believe creature is not the subject either.**')
    expect(normalize.body).toContain('| How do mermaids find their way in the dark? | deep-sea-animals |')
  })
})
