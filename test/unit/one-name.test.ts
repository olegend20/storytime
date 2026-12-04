import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRAND } from '@/lib/brand'

/**
 * One name for parents. The ads and lastten.org say "The Last Ten"; a parent who taps through
 * must not land on a page, tab, home-screen icon or email that calls the app something else.
 * "StoryTime" was the working name and may stay in code identifiers and comments only.
 *
 * Left on purpose: the owner-only /admin pages (not parent-facing) and prompts/*.md (changing
 * a writer, judge or guardrail prompt needs an eval run, CLAUDE.md rule 5).
 */

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path, ext) : ext.test(name) ? [path] : []
  })
}

/** Lines that are code comments, which no parent ever sees. */
const COMMENT = /^\s*(\/\/|\/?\*|\{\/\*)/

describe('one name for parents', () => {
  it('the app is called what the ads and the homepage call it', () => {
    expect(BRAND.app).toBe('The Last Ten')
    expect(BRAND.app).toBe(BRAND.wordmark)
  })

  it('no parent-facing source text says "StoryTime"', () => {
    const sources = [
      ...files('app', /\.tsx?$/).filter((f) => !f.startsWith(join('app', 'admin'))),
      ...files('components', /\.tsx?$/),
      ...files('lib', /\.(tsx?|json)$/),
      ...files(join('config', 'guardrails'), /\.json$/),
      ...files(join('supabase', 'templates'), /\.html$/),
      // Writes the picture credit into lib/fairytales/illustrations.json.
      join('scripts', 'fairytales', 'make-illustrations.ts'),
    ]
    const offenders = sources.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, at: `${file}:${i + 1}` }))
        .filter(({ line }) => /StoryTime/.test(line) && !COMMENT.test(line))
        .map(({ at, line }) => `${at}  ${line.trim()}`),
    )
    expect(offenders).toEqual([])
  })
})
