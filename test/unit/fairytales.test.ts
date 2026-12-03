import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { drawsOwnChrome } from '@/components/SiteHeader'
import { getTale, illustration, TALES, taleMinutes, taleWords } from '@/lib/fairytales'
import illustrations from '@/lib/fairytales/illustrations.json'
import { bookLayout, SPREAD_MIN_WIDTH, viewAt, viewCount, viewFraction } from '@/lib/fairytales/layout'

/** Fairy tales: the eight books, their pictures, and the reader's page geometry. */

const STARTING_SHELF = [
  'three-little-pigs',
  'goldilocks-and-the-three-bears',
  'jack-and-the-beanstalk',
  'the-gingerbread-man',
  'little-red-riding-hood',
  'hansel-and-gretel',
  'the-ugly-duckling',
  'three-billy-goats-gruff',
]

const text = (slug: string) =>
  getTale(slug)!
    .body.map((b) => (b.kind === 'p' ? b.text : b.kind === 'verse' ? b.lines.join(' ') : ''))
    .join(' ')

describe('the shelf', () => {
  it('holds the owner’s eight starting tales, in order, each findable by slug', () => {
    expect(TALES.map((t) => t.slug)).toEqual(STARTING_SHELF)
    for (const slug of STARTING_SHELF) expect(getTale(slug)?.slug).toBe(slug)
    expect(getTale('cinderella')).toBeUndefined()
  })

  it.each(STARTING_SHELF)('%s is a full bedtime read with its three plates in order', (slug) => {
    const tale = getTale(slug)!
    expect(taleWords(tale)).toBeGreaterThanOrEqual(900)
    expect(taleWords(tale)).toBeLessThanOrEqual(1700)
    expect(taleMinutes(tale)).toBeGreaterThanOrEqual(5)
    const plates = tale.body.filter((b) => b.kind === 'art').map((b) => (b.kind === 'art' ? b.scene : ''))
    expect(plates).toEqual(['scene-1', 'scene-2', 'scene-3'])
    expect(tale.body[0]?.kind).toBe('p')
  })
})

describe('gentle, public-domain retellings', () => {
  // Names, songs and catchphrases that belong to film versions, not to the public-domain tales.
  const BORROWED = [
    /Practical Pig/i,
    /Fiddler Pig/i,
    /Fifer Pig/i,
    /afraid of the big bad wolf/i,
    /\bGingy\b/,
    /Dopey|Grumpy|Bashful|Sneezy/,
    /Maleficent|Flynn Rider|\bOlaf\b|\bElsa\b/,
  ]
  // The traditional endings these retellings soften (see DECISIONS.md).
  const HARSH = [/blood of an Englishman/i, /grind his bones/i, /eyeballs?/i, /\bkill(ed|s)?\b/i, /\bdead\b/i, /ate (him|her|them) up/i, /gobbled (him|her|them) up/i]

  it.each(STARTING_SHELF)('%s borrows nothing from a modern film version', (slug) => {
    for (const pattern of BORROWED) expect(text(slug)).not.toMatch(pattern)
  })

  it.each(STARTING_SHELF)('%s keeps the gentle ending', (slug) => {
    for (const pattern of HARSH) expect(text(slug)).not.toMatch(pattern)
  })
})

describe('pictures', () => {
  const manifest = illustrations as Record<string, Record<string, { src: string; kind: string; credit: string; width: number; height: number }>>

  it('every picture listed exists on disk, belongs to a shelved tale, and is credited', () => {
    for (const [slug, slots] of Object.entries(manifest)) {
      expect(STARTING_SHELF).toContain(slug)
      for (const [slot, art] of Object.entries(slots)) {
        expect(['cover', 'scene-1', 'scene-2', 'scene-3']).toContain(slot)
        expect(art.src).toBe(`/fairytales/${slug}/${slot}.jpg`)
        expect(existsSync(path.join(process.cwd(), 'public', art.src))).toBe(true)
        // The small copy the shelf and srcset point at (scripts/fairytales/make-thumbnails.ts).
        expect(existsSync(path.join(process.cwd(), 'public', art.src.replace(/\.jpg$/, '-480.jpg')))).toBe(true)
        expect(art.credit.length).toBeGreaterThan(10)
        // The plate reserves its space before the image loads, or the page count jumps.
        expect(art.width).toBeGreaterThan(0)
        expect(art.height).toBeGreaterThan(0)
      }
    }
  })

  it('one book, one illustrator: a tale never mixes antique plates with made pictures', () => {
    for (const slots of Object.values(manifest)) {
      expect(new Set(Object.values(slots).map((a) => a.kind)).size).toBeLessThanOrEqual(1)
    }
  })

  it('a missing picture is simply absent, never an error', () => {
    expect(illustration('no-such-tale', 'cover')).toBeUndefined()
  })

  it('pictures are a sensible size to ship', () => {
    for (const slots of Object.values(manifest)) {
      for (const art of Object.values(slots)) {
        const bytes = readFileSync(path.join(process.cwd(), 'public', art.src)).length
        expect(bytes).toBeLessThan(900_000)
      }
    }
  })
})

describe('bookLayout', () => {
  it('a laptop gets a two-page spread', () => {
    const l = bookLayout(1264, 660)
    expect(l.perView).toBe(2)
    expect(l.pageW * 2).toBeLessThanOrEqual(1264)
    expect(l.pageH).toBe(660)
  })

  it('a phone gets one page as wide as the screen allows', () => {
    const l = bookLayout(374, 660)
    expect(l.perView).toBe(1)
    expect(l.pageW).toBe(374)
    expect(l.textW).toBeGreaterThan(280)
  })

  it('a tall tablet, or anything narrower than the spread minimum, reads one page at a time', () => {
    expect(bookLayout(800, 1000).perView).toBe(1)
    expect(bookLayout(SPREAD_MIN_WIDTH - 1, 500).perView).toBe(1)
  })

  it('the text block always fits inside the page', () => {
    for (const [w, h] of [[320, 480], [375, 700], [1280, 720], [1920, 1000]] as const) {
      const l = bookLayout(w, h)
      expect(l.textW + 2 * l.margin).toBe(l.pageW)
      expect(l.textH + l.marginTop + l.marginBottom).toBe(l.pageH)
      expect(l.textH).toBeGreaterThan(200)
    }
  })
})

describe('turning pages', () => {
  it('counts views for one page or a spread', () => {
    expect(viewCount(11, 2)).toBe(6)
    expect(viewCount(11, 1)).toBe(11)
    expect(viewCount(0, 2)).toBe(1)
  })

  it('a remembered place survives moving from a laptop to a phone', () => {
    const laptopViews = viewCount(10, 2)
    const at = viewFraction(3, laptopViews)
    const phoneViews = viewCount(14, 1)
    expect(viewAt(at, phoneViews)).toBe(Math.round(at * (phoneViews - 1)))
    expect(viewAt(1, phoneViews)).toBe(phoneViews - 1)
    expect(viewAt(0, phoneViews)).toBe(0)
  })
})

describe('chrome', () => {
  it('an open tale is a full-screen book; the shelf keeps the app header', () => {
    expect(drawsOwnChrome('/fairytales/three-little-pigs')).toBe(true)
    expect(drawsOwnChrome('/fairytales')).toBe(false)
    expect(drawsOwnChrome('/library')).toBe(false)
  })
})
