import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  allLandingCopy,
  heroNote,
  KINDLE,
  PROMISES,
  promisesFor,
  QUESTIONS,
  questionsFor,
  type PromiseFeature,
} from '@/lib/landing/copy'
import { ChildInput } from '@/lib/schemas/child'

/**
 * VT-R3 (issue #17): what lastten.org is allowed to say.
 *
 * The page speaks for the project, so its words are held to the design brief's rules: no
 * promise about how fast a story is made, nothing dressed as research, and no promise the
 * product does not keep. Each promise is tied to the thing in the repo that makes it true.
 */

const copy = allLandingCopy()

function sourceFiles(dirs: string[]): string[] {
  return dirs.flatMap((dir) =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? sourceFiles([path]) : /\.tsx?$/.test(name) ? [path] : []
    }),
  )
}

describe('landing copy', () => {
  it('makes no claim about how fast a story is made', () => {
    const speed = /\b(seconds?|instant(ly)?|in (a|one|two|\d+) minutes?|in no time|right away|immediately|in the time it takes)\b/i
    expect(copy.filter((line) => speed.test(line))).toEqual([])
  })

  it('"ten minutes" is always about the time together, never generation', () => {
    for (const line of copy.filter((l) => /ten minutes/i.test(l))) {
      expect(line, line).not.toMatch(/ready|made|written|generat|wait/i)
    }
  })

  it('claims no research, statistics, endorsements or organisational status', () => {
    const claim = /\b(stud(y|ies)|research|proven|scientif|experts?|\d+\s?%|percent|award|trusted by|recommended by|nonprofit|non-profit|charity|registered)\b/i
    expect(copy.filter((line) => claim.test(line))).toEqual([])
  })

  it('says plainly that stories are written by AI', () => {
    expect(QUESTIONS.some((x) => /AI model/.test(x.a))).toBe(true)
  })

  /** Where each promise is kept. A promise with no evidence here cannot be added to the page. */
  const EVIDENCE: Record<PromiseFeature, () => boolean> = {
    // Issue #135: payment code exists, behind BILLING_ENABLED. The promise is kept by never
    // being shown while plans are on sale: with `paid` the page and the invite email swap it
    // (and the hero note and the "Is it really free?" answer) for the paid wording, and every
    // place that shows them goes through those helpers. `free-copy-follows-billing` below
    // renders the page both ways.
    'no-payment': () =>
      promisesFor(true, PROMISES).every((p) => !/free for families/i.test(p.title)) &&
      !/free for families/i.test(heroNote(true)) &&
      questionsFor(true).every((x) => !/really free/i.test(x.q)) &&
      !/PROMISES\.map|HERO\.note|QUESTIONS\.map/.test(readFileSync('components/landing/Landing.tsx', 'utf8')) &&
      /promisesFor\(billingEnabled\(\)/.test(readFileSync('lib/email/invite-layout.ts', 'utf8')) &&
      !/m\.chips/.test(readFileSync('lib/email/invite-layout.ts', 'utf8')),
    // The story contract is text: no image, audio or video field.
    'text-only': () => !/image_url|audio_url|video/i.test(readFileSync('lib/schemas/story.ts', 'utf8')),
    // Rule 7: the child shape has no surname, birthdate, photo or location.
    'child-data-minimal': () =>
      Object.keys(ChildInput.shape).sort().join() ===
      ['age', 'aid_other', 'aids', 'first_name', 'likes', 'notes', 'reading_level'].join(),
    'true-facts': () => /true_facts/.test(readFileSync('lib/schemas/story.ts', 'utf8')),
    // No push or notification API in the service worker, and no streak or badge anywhere in
    // the interface. (The copy does not say "no scores" while a waiting game keeps one.)
    'no-engagement-mechanics': () =>
      !/Notification\.requestPermission|pushManager/.test(readFileSync('public/sw.js', 'utf8')) &&
      sourceFiles(['app', 'components']).every((f) => !/\bstreak|\bbadge/i.test(readFileSync(f, 'utf8'))),
    library: () => readFileSync('components/LibraryPage.tsx', 'utf8').length > 0,
  }

  it.each(PROMISES.map((p) => [p.title, p.feature] as const))('"%s" is something the app does', (_title, feature) => {
    expect(EVIDENCE[feature]()).toBe(true)
  })

  it('the child-data promise and answer name every kind of thing the app stores', () => {
    const promise = PROMISES.find((p) => p.feature === 'child-data-minimal')!
    expect(promise.body).toMatch(/first name/i)
    expect(promise.body).toMatch(/how they read/i)
    expect(promise.body).toMatch(/never a surname, a photo or a location/i)
    const answer = QUESTIONS.find((x) => /keep about my child/i.test(x.q))!.a
    for (const stored of [/first name/i, /an age/i, /things they like/i, /reading level/i, /notes/i, /things they use/i]) {
      expect(answer).toMatch(stored)
    }
  })

  it('Kindle is only mentioned in the two sentences the page shows when mail is set up', () => {
    const always = [...PROMISES.map((p) => p.body), ...QUESTIONS.map((x) => x.a)]
    expect(always.filter((line) => /kindle/i.test(line))).toEqual([])
    expect(KINDLE.promise + KINDLE.answer).toMatch(/Kindle/)
    expect(QUESTIONS.some((x) => x.q === KINDLE.question)).toBe(true)
    expect(PROMISES.some((p) => p.title === KINDLE.promiseTitle)).toBe(true)
  })
})
