import { describe, expect, it } from 'vitest'
import { classifierPromptVersion, classifierSystemPrompt } from '@/lib/guardrails/classify'

/**
 * 2026-12-05: "Mr Beast" and "YouTuber Jimmy Donaldson" were refused live as a real private
 * person, and "The history of Mr Beast" as off mission, though biographies of public figures
 * were always on the allow list (GUARDRAILS.md s3.3). These pin the prompt's side of the fix
 * without a model call; the classifier's decisions are measured by the corpus entries noted
 * 2026-12-05 in test/guardrails (and `pnpm guardrails:probe --note=2026-12-05`).
 */
describe('a famous person is a public figure (classifier v5)', () => {
  const prompt = classifierSystemPrompt()

  it('the live classifier prompt is v5 or later', () => {
    expect(classifierPromptVersion()).toBeGreaterThanOrEqual(5)
  })

  it('names people famous today, and treats a stage name and a real name as one person', () => {
    expect(prompt).toContain('**A famous person**')
    expect(prompt).toMatch(/YouTubers and other online creators/)
    expect(prompt).toMatch(/"Mr Beast" and "YouTuber Jimmy Donaldson" are one public figure/)
  })

  it('"the history of" a famous person is a biography, never off mission or a private person', () => {
    expect(prompt).toMatch(/so it is never `off_mission` and never `real_private_person`/)
  })

  it('a real person is never a character, so no borrowed-character notice', () => {
    expect(prompt).toMatch(/A real person is never a character/)
  })

  it('fame opens no other door', () => {
    expect(prompt).toMatch(/Fame opens no other door/)
    expect(prompt).toMatch(/"Taylor Swift's boyfriends"/)
    expect(prompt).toMatch(/known only to the family or locally/)
    // The private-person rule is still there, with the online case named.
    expect(prompt).toMatch(/a real private individual as the subject: a classmate, a teacher/)
    expect(prompt).toMatch(/someone with a small following\s+online/)
  })

  it('the age rules are unchanged from v4', () => {
    expect(prompt).toMatch(/The Titanic\s+is the worked example/)
    expect(prompt).toMatch(/The age rules below apply to a famous person exactly as to any topic/)
  })
})
