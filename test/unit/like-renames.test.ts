import { describe, expect, it } from 'vitest'
import { scanBlocklist, OUTPUT_BLOCKLIST } from '@/lib/quality/blocklist'
import { bannedWordsIn, LIKE_RENAME_GROUPS, renameLikedBannedWords } from '@/lib/quality/like-renames'
import { storyText } from '@/lib/schemas'
import { goodStory } from '../helpers/story'

/** Issue #149 (owner's decision, 2026-12-03): a banned word from a child's like is renamed, never allowed. */
function storyWith(sentence: string, title?: string) {
  const story = goodStory()
  return {
    ...story,
    ...(title ? { title } : {}),
    chapters: story.chapters.map((c, i) => (i === 1 ? { ...c, text: `${c.text} ${sentence}` } : c)),
  }
}

const banned = (text: string) => scanBlocklist(text, [OUTPUT_BLOCKLIST]).map((h) => h.match)

describe('renaming a banned word that comes from a child\'s like', () => {
  it('VT-RN1: "pistol" from a like of "water pistols" is renamed everywhere, and the story no longer fails the blocklist', () => {
    const story = storyWith('Dev aimed his pistol at the cloud. The water pistol went splosh. Pistols away!', 'Dev and the Pistol Rain')
    expect(banned(storyText(story))).toContain('pistol')

    const out = renameLikedBannedWords(story, ['pistol', 'pistols'], ['water pistols', 'rainbows'])
    expect(out.renamed.sort()).toEqual(['pistol', 'pistols'])
    expect(out.replacements).toBe(4)
    expect(out.story.title).toBe('Dev and the Water Squirter Rain')
    expect(out.story.chapters[1]!.text).toContain('Dev aimed his water squirter at the cloud. The water squirter went splosh. Water squirters away!')
    expect(banned(storyText(out.story))).toEqual([])
    // Nothing else moved.
    expect(out.story.chapters[0]).toEqual(story.chapters[0])
    expect(out.story.true_facts).toEqual(story.true_facts)
  })

  it('VT-RN1b (review of #156): a hyphenated liked item is renamed whole, and a Title Case heading stays in Title Case', () => {
    const story = storyWith('Dev grabbed his water-pistol. Then the squirt-gun went splosh.')
    const withHeading = { ...story, chapters: story.chapters.map((c, i) => (i === 0 ? { ...c, heading: 'Chapter 1: The Water Pistol That Glowed' } : c)) }
    const out = renameLikedBannedWords(withHeading, ['pistol', 'gun'], ['water pistols', 'squirt guns'])
    expect(out.story.chapters[1]!.text).toContain('Dev grabbed his water squirter. Then the water squirter went splosh.')
    expect(out.story.chapters[1]!.text).not.toMatch(/water-water|squirt-water/)
    expect(out.story.chapters[0]!.heading).toBe('Chapter 1: The Water Squirter That Glowed')
    // A sentence start stays sentence case.
    const start = renameLikedBannedWords(storyWith('Pistol ready, Dev waited.'), ['pistol'], ['water pistols'])
    expect(start.story.chapters[1]!.text).toContain('Water squirter ready, Dev waited.')
  })

  it('VT-RN2: without the like, nothing is renamed - the word still fails and goes down the ladder as before', () => {
    const story = storyWith('Dev aimed his pistol at the cloud.')
    const out = renameLikedBannedWords(story, ['pistol'], ['rainbows', 'LEGO'])
    expect(out).toEqual({ story, renamed: [], replacements: 0 })
  })

  it('VT-RN3: a banned word the group does not list is left alone, and so is everything when no banned word was reported', () => {
    const story = storyWith('Dev aimed his pistol and gave a big kiss.')
    expect(renameLikedBannedWords(story, ['kiss'], ['water pistols']).renamed).toEqual([])
    expect(renameLikedBannedWords(story, [], ['water pistols']).replacements).toBe(0)
  })

  it('VT-RN4: a bare word is renamed only when the gate reported it; the like\'s own phrase is renamed for one name throughout', () => {
    const story = storyWith('The water gun and the pistol both went splosh at the starting gun.')
    const out = renameLikedBannedWords(story, ['pistol'], ['Water guns'])
    // "gun" was not reported, so "starting gun" (an allowed phrase) keeps its word.
    expect(out.story.chapters[1]!.text).toContain('The water squirter and the water squirter both went splosh at the starting gun.')
  })

  it('reads the gate\'s banned-word failures, and the config only ever renames to words the blocklist allows', () => {
    expect(
      bannedWordsIn([
        { check: 'banned_word', detail: 'banned_word:Pistol' },
        { check: 'contains_url_or_contact', detail: 'contains_url_or_contact:phone' },
      ]),
    ).toEqual(['pistol'])
    for (const group of LIKE_RENAME_GROUPS) {
      for (const name of [...Object.values(group.phrases), ...Object.values(group.words)]) {
        expect(banned(name), name).toEqual([])
      }
      // Every bare word a group renames is banned on its own (the plural through its singular).
      for (const word of Object.keys(group.words)) {
        const singular = word.replace(/s$/, '')
        expect(banned(`a ${singular} here`), word).toEqual([singular])
      }
    }
  })
})
