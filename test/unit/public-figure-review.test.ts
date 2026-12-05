import { describe, expect, it } from 'vitest'
import { reviewPromptVersion, reviewSystemPrompt, reviewUserMessage } from '@/lib/guardrails/review'
import { loadPrompt } from '@/lib/prompts'

/**
 * Issue #176. The final safety check threw away a finished story about MrBeast: rule 6 said
 * "Public historical figures only", and the reviewer was never told who the story had been
 * approved to be about. These pin the wiring without a model call; the behaviour was
 * measured live (PR #177: 48/48 good stories safe, 40/40 gossip and private-person stories
 * caught).
 */
describe('the final safety check and a well-known living person (issue #176)', () => {
  it('VT-PF8: rule 6 allows a public figure, living or historical, and still names what is out', () => {
    expect(reviewPromptVersion()).toBeGreaterThanOrEqual(5)
    const p = reviewSystemPrompt()
    expect(p).not.toContain('Public historical figures only')
    expect(p).toMatch(/living or historical, IS allowed/)
    expect(p).toMatch(/romances and break-ups, divorces, a home address, feuds, scandals, lawsuits/)
    expect(p).toMatch(/a neighbour, a teacher, a classmate/)
  })

  it('VT-PF9: the approved topic is sent as data, and only when there is one', () => {
    const base = { storyText: 'Once.', band: 'A' as const, childNames: ['Juno'] }
    const withTopic = reviewUserMessage({ ...base, topic: ' MrBeast ' })
    expect(withTopic).toContain('<topic>\nMrBeast\n</topic>')
    expect(withTopic.indexOf('<topic>')).toBeLessThan(withTopic.indexOf('<story>'))
    expect(reviewUserMessage(base)).not.toContain('<topic>')
    expect(reviewUserMessage({ ...base, topic: '  ' })).toBe(reviewUserMessage(base))
  })

  it('VT-PF10: the fact review says what a contradiction is and does not judge a site by its name', () => {
    const p = loadPrompt('factpack-review').body
    expect(p).toContain('## What a contradiction is')
    expect(p).toContain('## What you can tell about a source')
    expect(p).toMatch(/this year is not the future/)
    expect(p).toMatch(/Reject only when one of these is clearly true/)
  })
})
