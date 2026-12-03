import type { SceneId, Tale } from './types'
import illustrationsJson from './illustrations.json'
import threeLittlePigs from './tales/three-little-pigs'
import goldilocks from './tales/goldilocks-and-the-three-bears'
import jackAndTheBeanstalk from './tales/jack-and-the-beanstalk'
import gingerbreadMan from './tales/the-gingerbread-man'
import redRidingHood from './tales/little-red-riding-hood'
import hanselAndGretel from './tales/hansel-and-gretel'
import uglyDuckling from './tales/the-ugly-duckling'
import billyGoatsGruff from './tales/three-billy-goats-gruff'

export type { Tale, TaleBlock, SceneId, CoverCloth } from './types'

/** Shelf order: the gentlest and shortest first, as a parent would reach for them. */
export const TALES: readonly Tale[] = [
  threeLittlePigs,
  goldilocks,
  jackAndTheBeanstalk,
  gingerbreadMan,
  redRidingHood,
  hanselAndGretel,
  uglyDuckling,
  billyGoatsGruff,
]

export function getTale(slug: string): Tale | undefined {
  return TALES.find((t) => t.slug === slug)
}

export type Slot = 'cover' | SceneId

export interface Illustration {
  src: string
  width: number
  height: number
  /** Printed on the colophon page; antique plates name their illustrator and book. */
  credit: string
  source?: string
  kind: 'antique' | 'generated'
}

/**
 * Which pictures exist. A tale is written with its plates in place; a plate whose picture has
 * not been found or made yet is simply left out, so text and pictures ship independently.
 */
const ILLUSTRATIONS = illustrationsJson as Record<string, Partial<Record<Slot, Illustration>>>

export function illustration(slug: string, slot: Slot): Illustration | undefined {
  return ILLUSTRATIONS[slug]?.[slot]
}

/** Width of the small copy made beside every plate by scripts/fairytales/make-thumbnails.ts. */
export const SMALL_WIDTH = 480

export function smallSrc(art: Illustration): string {
  return art.src.replace(/\.jpg$/, `-${SMALL_WIDTH}.jpg`)
}

/** Lets a shelf thumbnail or a laptop page fetch the small copy, and a phone's dense screen the full one. */
export function srcSet(art: Illustration): string {
  return `${smallSrc(art)} ${SMALL_WIDTH}w, ${art.src} ${art.width}w`
}

export function taleIllustrations(slug: string): Illustration[] {
  return Object.values(ILLUSTRATIONS[slug] ?? {}).filter((i): i is Illustration => !!i)
}

/** Read-aloud pace, slower than silent reading: a parent doing the voices. */
const READ_ALOUD_WPM = 130

export function taleWords(tale: Tale): number {
  let words = 0
  for (const block of tale.body) {
    const text = block.kind === 'p' ? block.text : block.kind === 'verse' ? block.lines.join(' ') : ''
    words += text.split(/\s+/).filter(Boolean).length
  }
  return words
}

export function taleMinutes(tale: Tale): number {
  return Math.max(1, Math.round(taleWords(tale) / READ_ALOUD_WPM))
}
