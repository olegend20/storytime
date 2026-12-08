import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { drawsOwnChrome } from '@/components/SiteHeader'
import { POSTS, type BlogBlock } from '@/lib/blog/posts'

/** The blog keeps the landing copy's claim rules (test/unit/landing-copy.test.ts). */
const SPEED = /\b(seconds?|instant(ly)?|in (a|one|two|\d+) minutes?|in no time|right away|immediately|in the time it takes)\b/i
const CLAIM = /\b(stud(y|ies)|research|proven|scientif|experts?|\d+\s?%|percent|award|trusted by|recommended by|nonprofit|non-profit|charity|registered)\b/i

const words = (b: BlogBlock): string[] => {
  switch (b.kind) {
    case 'p':
    case 'h2':
    case 'excerpt':
      return [b.text]
    case 'scenes':
      return b.items.flatMap((s) => [s.idea, s.scene])
    case 'benefits':
      return b.items.flatMap((s) => [s.title, s.body])
  }
}

describe('VT-B5: blog posts', () => {
  it('have unique slugs, an image on disk with alt text, and a valid date', () => {
    expect(new Set(POSTS.map((p) => p.slug)).size).toBe(POSTS.length)
    for (const p of POSTS) {
      expect(p.slug).toMatch(/^[a-z0-9-]+$/)
      expect(existsSync(join(process.cwd(), 'public', p.image.src))).toBe(true)
      expect(p.image.alt.length).toBeGreaterThan(10)
      expect(Number.isNaN(Date.parse(p.date))).toBe(false)
    }
  })

  it('make no speed promise and no research, expert or charity claim', () => {
    for (const p of POSTS) {
      for (const line of [p.title, p.dek, p.note ?? '', p.image.caption, ...p.blocks.flatMap(words)]) {
        expect(line, line).not.toMatch(SPEED)
        expect(line, line).not.toMatch(CLAIM)
      }
    }
  })
})

describe('VT-B6: blog chrome', () => {
  // VT-B6: the blog draws the landing header and footer, so the app's own step aside (one of each).
  it('the app header and footer step aside on every blog page', () => {
    expect(drawsOwnChrome('/blog')).toBe(true)
    for (const p of POSTS) expect(drawsOwnChrome(`/blog/${p.slug}`)).toBe(true)
    expect(drawsOwnChrome('/blogger')).toBe(false)
  })
})
