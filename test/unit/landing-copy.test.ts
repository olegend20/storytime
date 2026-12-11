import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import billing from '@/config/billing.json'
import {
  allLandingCopy,
  CANCEL_QUESTION,
  EMAIL,
  heroChips,
  HOW,
  INVITE_PROMISES,
  KINDLE,
  nightsLabel,
  priceCards,
  priceHeadline,
  PROMISES,
  promisesFor,
  QUESTIONS,
  questionsFor,
  VOICES,
  type PromiseFeature,
} from '@/lib/landing/copy'
import { TONE_LABELS } from '@/lib/client/form'
import { ChildInput } from '@/lib/schemas/child'
import { LengthMinutes } from '@/lib/schemas/common'

/**
 * VT-R3 (issue #17), VT-L3 to VT-L6 and VT-L9 (issue #160): what lastten.org is allowed to say.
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

const LANDING = readFileSync('components/landing/Landing.tsx', 'utf8')
const INVITE_LAYOUT = readFileSync('lib/email/invite-layout.ts', 'utf8')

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
    // Issue #135: payment code exists, behind BILLING_ENABLED. Only the invite email still makes
    // the "free for families" promise, and it swaps it for the paid wording through promisesFor.
    // The page says it in the hero chips and the price section, which follow `paid` (VT-L3).
    'no-payment': () =>
      promisesFor(true, INVITE_PROMISES).every((p) => !/free for families/i.test(p.title)) &&
      /promisesFor\(billingEnabled\(\)/.test(INVITE_LAYOUT) &&
      !/m\.chips/.test(INVITE_LAYOUT),
    // The story contract is text: no image, audio or video field.
    'text-only': () => !/image_url|audio_url|video/i.test(readFileSync('lib/schemas/story.ts', 'utf8')),
    // Rule 7: the child shape has no surname, birthdate, photo or location.
    'child-data-minimal': () =>
      Object.keys(ChildInput.shape).sort().join() === ['age', 'first_name', 'likes', 'notes', 'reading_level'].join(),
    'true-facts': () => /true_facts/.test(readFileSync('lib/schemas/story.ts', 'utf8')),
    // No push or notification API in the service worker, and no streak or badge anywhere in
    // the interface. (The copy does not say "no scores" while a waiting game keeps one.)
    'no-engagement-mechanics': () =>
      !/Notification\.requestPermission|pushManager/.test(readFileSync('public/sw.js', 'utf8')) &&
      sourceFiles(['app', 'components']).every((f) => !/\bstreak|\bbadge/i.test(readFileSync(f, 'utf8'))),
    library: () => readFileSync('components/LibraryPage.tsx', 'utf8').length > 0,
    // GUARDRAILS.md: written to the rules for young children, then a second, separate check of
    // the finished story (L4: the deterministic output scan, and the gate that runs it).
    'safety-checked': () =>
      existsSync('lib/guardrails/output.ts') &&
      /hard_phrases/.test(readFileSync('lib/guardrails/output.ts', 'utf8')) &&
      existsSync('lib/guardrails/gate.ts'),
  }

  it.each([...PROMISES, ...INVITE_PROMISES].map((p) => [p.title, p.feature] as const))(
    '"%s" is something the app does',
    (_title, feature) => {
      expect(EVIDENCE[feature]()).toBe(true)
    },
  )

  it('the child-data promises and answer name every kind of thing the app stores', () => {
    for (const promise of [...PROMISES, ...INVITE_PROMISES].filter((p) => p.feature === 'child-data-minimal')) {
      expect(promise.body).toMatch(/first name/i)
      expect(promise.body).toMatch(/how they read/i)
      expect(promise.body).toMatch(/never a surname, a photo or a location/i)
    }
    const answer = QUESTIONS.find((x) => /keep about my child/i.test(x.q))!.a
    for (const stored of [/first name/i, /an age/i, /things they like/i, /reading level/i, /notes/i]) {
      expect(answer).toMatch(stored)
    }
  })

  // VT-L6
  it('Kindle is only mentioned in the two sentences the page shows when mail is set up', () => {
    const always = [...PROMISES.map((p) => p.body), ...QUESTIONS.map((x) => x.a), CANCEL_QUESTION.a]
    expect(always.filter((line) => /kindle/i.test(line))).toEqual([])
    expect(KINDLE.promise + KINDLE.answer).toMatch(/Kindle/)
    expect(QUESTIONS.some((x) => x.q === KINDLE.question)).toBe(true)
    expect(PROMISES.some((p) => p.title === KINDLE.promiseTitle)).toBe(true)
    expect(LANDING).toMatch(/kindle && item\.q === KINDLE\.question/)
  })
})

/** VT-L3 (issue #160): the price section follows billing, and every number is billing.json's. */
describe('price', () => {
  const plans = Object.values(billing.plans)

  it('while plans are not on sale, shows one Free card and no price but $0', () => {
    const cards = priceCards(false)
    expect(cards).toHaveLength(1)
    expect(cards[0]!.price).toBe('$0')
    const words = cards.flatMap((c) => [c.name, c.what, ...c.perks]).join(' ')
    expect(words).not.toMatch(/\$[1-9]/)
    expect(heroChips(false)).toContain('Free for families')
  })

  it('once plans are on sale, shows Free and every plan, and never "free for families"', () => {
    const cards = priceCards(true)
    expect(cards).toHaveLength(1 + plans.length)
    expect(cards[0]!.what).toBe(`${billing.free.stories_per_month} new stories a month`)
    for (const plan of plans) {
      const card = cards.find((c) => c.price === `$${plan.usd}`)!
      expect(card.what).toBe(`${plan.stories} new stories a month`)
    }
    const said = [
      ...heroChips(true),
      priceHeadline(true).headline,
      priceHeadline(true).lead,
      ...cards.flatMap((c) => [c.name, c.what, ...c.perks]),
    ].join(' ')
    expect(said).not.toMatch(/free for families/i)
    expect(questionsFor(true).every((x) => !/really free/i.test(x.q))).toBe(true)
    expect(questionsFor(true).some((x) => x.q === CANCEL_QUESTION.q)).toBe(true)
  })

  it('the page reads billing through those helpers, never the free-only lists directly', () => {
    expect(LANDING).toMatch(/priceCards\(paid\)/)
    expect(LANDING).toMatch(/heroChips\(paid\)/)
    expect(LANDING).toMatch(/questionsFor\(paid\)/)
    expect(LANDING).not.toMatch(/QUESTIONS\.map|PRICE\.free\.card/)
  })

  it('carry-over and top-up lines say what billing.json says', () => {
    const perks = priceCards(true).flatMap((c) => c.perks).join(' ')
    if (billing.monthly_rollover_months === 1) expect(perks).toMatch(/carry over to the next month/)
    const topUp = copy.find((line) => /extra stories/.test(line))!
    expect(topUp).toContain(`${billing.top_up.stories} extra stories for $${billing.top_up.usd}`)
  })
})

/** The step pictures show only choices the creator really offers (code review on PR #168). */
describe('the step pictures', () => {
  it('use the creator’s own feeling labels and story lengths', () => {
    for (const feel of HOW.picture.feels) expect(Object.values(TONE_LABELS)).toContain(feel)
    expect([...HOW.picture.lengths]).toEqual(LengthMinutes.options.map((o) => o.value))
  })

  it('the hero chips name no single thing as all the app keeps about a child', () => {
    for (const chip of [...heroChips(false), ...heroChips(true)]) expect(chip).not.toMatch(/only/i)
  })
})

/** VT-L4 (issue #160): a plan is named for the nights it covers, worked out from its stories. */
describe('plan names', () => {
  it('15 stories is a few nights a week; 35 is every night', () => {
    expect(nightsLabel(15)).toBe('A few nights a week')
    expect(nightsLabel(35)).toBe('Every night')
  })

  it('only a plan that covers every night of the longest month is called "Every night"', () => {
    expect(nightsLabel(30)).toBe('A few nights a week')
    expect(nightsLabel(31)).toBe('Every night')
    for (const plan of Object.values(billing.plans)) {
      const card = priceCards(true).find((c) => c.price === `$${plan.usd}`)!
      expect(card.name).toBe(plan.stories >= 31 ? 'Every night' : 'A few nights a week')
    }
  })
})

/**
 * VT-L9 (issue #160): the redesign changed the page, not the emails. Every email sentence that
 * used to be borrowed from the page is still the sentence people received before.
 */
describe('the emails keep their words', () => {
  it('the invite keeps its sample, steps and four promises', () => {
    expect(EMAIL.invite.sample.label).toBe('A sample of a bedtime book')
    expect(EMAIL.invite.sample.paragraphs).toEqual([
      'Milo was pulling the blanket up, chin-high, when Juno noticed a little silver light on the windowsill.',
      '“I think the Moon has left us a question,” Juno whispered.',
    ])
    expect(EMAIL.how.points.map((p) => p.title)).toEqual([
      'Choose tonight’s heroes',
      'Pick something to wonder about',
      'Read it together',
    ])
    expect(EMAIL.how.body).toBe('Then it lives in your library, free to read again.')
    expect(EMAIL.invite.promises.map((p) => p.title)).toEqual([
      'Free for families',
      'Words, not screens',
      'Only what a story needs',
      'Calm by design',
    ])
  })

  it('the confirm email keeps its "why we are building it"', () => {
    expect(EMAIL.why.eyebrow).toBe('Why we are building it')
    expect(EMAIL.why.title.join('')).toBe('No encyclopedia on the shelf? Tonight’s story is one.')
    expect(EMAIL.why.points.map((p) => p.title)).toEqual(['For your child', 'For you', 'For both of you'])
  })
})

/**
 * VT-L10a-d (issue #198): what parents say. A quote is a real parent's words, shown with the name they chose,
 * and the page never names their child: the only capital letters in a quote start a sentence or
 * are "I", so a child's name cannot slip in. Only a first name and an initial for the parent.
 */
describe('parent quotes', () => {
  it('there is at least one, and the homepage shows them all', () => {
    expect(VOICES.quotes.length).toBeGreaterThan(0)
    expect(LANDING).toMatch(/<ParentQuotes \/>/)
    expect(readFileSync('components/landing/Parts.tsx', 'utf8')).toMatch(/VOICES\.quotes\.map/)
  })

  it.each(VOICES.quotes.map((v) => [v.name, v] as const))('%s: names no child', (_name, v) => {
    // Every word but the first of each sentence, keeping only those that start with a capital.
    const capitalised = v.quote
      .split(/[.!?]\s+/)
      .flatMap((sentence) => sentence.split(/\s+/).slice(1))
      .filter((word) => /^[A-Z]/.test(word))
    expect(capitalised.filter((word) => !/^I([’'][a-z]+)?\W*$/.test(word))).toEqual([])
  })

  it.each(VOICES.quotes.map((v) => [v.name, v] as const))('%s: a first name and an initial, no surname', (_name, v) => {
    expect(v.name).toMatch(/^[A-Z][a-z]+ [A-Z]\.$/)
    expect(v.who.length).toBeGreaterThan(0)
  })

  it('the headline counts the quotes', () => {
    expect(VOICES.headline).toBe(VOICES.quotes.length > 1 ? 'In parents’ words.' : 'In a parent’s words.')
  })
})
