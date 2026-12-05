import { describe, expect, it } from 'vitest'
import { loadPrompt } from '@/lib/prompts'
import { factPackReviewMessage, reviewFactPackDeterministic, withTrimmedReasons } from '@/lib/topics/review'
import { goodFactPack } from '../helpers/story'

/**
 * Issue #28 (VT-FP4). A pack written from the model's own knowledge has no sources by design
 * (DECISIONS #139). The first such pack to meet the reviewer was rejected for exactly that
 * ("No sources provided despite 22 facts"), and the topic died. Both halves of the review
 * must accept a sourceless pack on its merits.
 */
describe('the fact-pack review and a pack with no sources', () => {
  it('the review prompt says missing sources are by design, never a fault', () => {
    const prompt = loadPrompt('factpack-review')
    expect(prompt.version).toBeGreaterThanOrEqual(2)
    expect(prompt.body).toMatch(/Some packs have no sources, on purpose/)
    expect(prompt.body).toMatch(/never reject a pack for having no sources/)
    expect(prompt.body).toMatch(/never for having none/)
    expect(prompt.body).not.toMatch(/Structural checks \(fact count, missing sources, size\)/)
  })

  it('the deterministic review accepts a sourceless pack whose facts cite nothing', () => {
    const pack = {
      ...goodFactPack(),
      sources: [],
      facts: goodFactPack().facts.map((f) => ({ ...f, source_ids: [] })),
    }
    const review = reviewFactPackDeterministic(pack)
    expect(review.reasons).toEqual([])
    expect(review.accept).toBe(true)
  })
})

/**
 * Issue #176 (VT-PF6). The helper model took its own training date for today and rejected a
 * researched pack about a living person 4 times out of 4 for "future events presented as
 * fact" - things that happened in 2025 and 2026. The review is told the date and to trust it.
 */
describe('the fact-pack review knows what day it is', () => {
  it('VT-PF6: the message starts with today\'s date, before the pack', () => {
    const message = factPackReviewMessage(goodFactPack(), new Date('2026-12-05T04:10:00Z'))
    expect(message.startsWith("Today's date: 2026-12-05\n")).toBe(true)
    expect(message.indexOf("Today's date")).toBeLessThan(message.indexOf('<fact_pack>'))
    expect(message.endsWith('Return the review JSON.')).toBe(true)
  })

  it('VT-PF6: the prompt says to trust that date and not to call the past a prediction', () => {
    const prompt = loadPrompt('factpack-review')
    expect(prompt.version).toBeGreaterThanOrEqual(3)
    expect(prompt.body).toMatch(/Trust it over your own sense of the date/)
    expect(prompt.body).toMatch(/Anything dated on or before today has happened/)
    expect(prompt.body).toMatch(/Only something dated after today is a prediction/)
  })
})

/**
 * Issue #176 (VT-PF7). One reason over 300 characters failed the schema, and the whole review
 * was thrown away and counted as a rejection, even when the verdict was "accept".
 */
describe('a review with an over-long reason keeps its verdict', () => {
  const long = 'x'.repeat(400)

  it('VT-PF7: the reason is cut to fit and the verdict and score are untouched', () => {
    const review = withTrimmedReasons({ accept: true, quality_score: 4.3, reasons: ['fine', long] })
    expect(review).toEqual({ accept: true, quality_score: 4.3, reasons: ['fine', `${'x'.repeat(299)}…`] })
    expect(withTrimmedReasons({ accept: false, quality_score: 1, reasons: [long] })?.accept).toBe(false)
  })

  it('VT-PF7: anything else wrong still fails closed', () => {
    expect(withTrimmedReasons({ quality_score: 4, reasons: [long] })).toBeNull()
    expect(withTrimmedReasons({ accept: true, quality_score: 9, reasons: [] })).toBeNull()
    expect(withTrimmedReasons({ accept: true, quality_score: 4, reasons: [1, 2] })).toBeNull()
    expect(withTrimmedReasons({ accept: 'yes', quality_score: 4, reasons: [] })).toBeNull()
    expect(withTrimmedReasons('accept')).toBeNull()
    expect(withTrimmedReasons(undefined)).toBeNull()
  })
})

