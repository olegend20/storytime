import type { Tone } from '@/lib/schemas'

/**
 * The story-feeling constants, in a module of their own so `storage.ts` (imported by the reader,
 * the library and the theme script) can use them without pulling in the form and topic checks.
 */

/**
 * §6 F10: "tones multi-select (... max 2)". The contract enforces it too
 * (`GenerateStoryBody.tones` is `.max(2)`), and a unit test asserts the two agree, so this
 * constant cannot drift away from the schema unnoticed.
 */
export const MAX_TONES = 2

/**
 * Where a new family starts: calm & sleepy (owner's decision, 2026-12-04, issue #164). 60% of
 * stories are made between 8 and 11pm, so a first story winds down. Funny + exciting is one tap
 * away, and whatever a family picks is remembered.
 */
export const DEFAULT_TONES: Tone[] = ['calm']

/**
 * A family that used the creator before feelings were remembered has been getting funny +
 * exciting every night; it keeps that until it picks something else. Only new families start
 * on calm (the owner's decision was about new families).
 */
export const LEGACY_TONES: Tone[] = ['funny', 'exciting']
