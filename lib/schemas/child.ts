import { z } from 'zod'
import { ReadingLevel } from './common'

/**
 * Children's data is MINIMAL and the field list is closed.
 * Kickoff rule 7 / F11 AC: first name, age, likes, notes, reading level - and, since issue
 * #155 (owner's decision, 2026-12-04), the things a child uses (`aids`, `aid_other`): the
 * aid only, never a diagnosis or the reason.
 * Never add birthdate, surname, photo or location. F11 VT asserts the DB has no
 * last_name / birthdate column.
 */

/** GUARDRAILS.md s3.2: letters, spaces, hyphens, apostrophes only (Unicode letters OK). */
export const CHILD_NAME_PATTERN = /^[\p{L}][\p{L}\s'’-]*$/u

export const ChildFirstName = z
  .string()
  .trim()
  .min(1, 'Please enter a first name.')
  .max(30, 'First names can be up to 30 characters.')
  .regex(CHILD_NAME_PATTERN, 'Please use letters only for a first name.')

export const ChildAge = z
  .number()
  .int()
  .min(1, 'Age must be between 1 and 17.')
  .max(17, 'Age must be between 1 and 17.')

export const ChildLike = z.string().trim().min(1).max(40)

/**
 * Issue #155: the closed list of aids, as stored. The same keys, labels and the words the
 * writer is given live in config/child-aids.json; VT-AID1 keeps the two lists equal.
 */
export const CHILD_AID_KEYS = [
  'wheelchair',
  'walker',
  'crutches',
  'leg_braces',
  'prosthetic_leg',
  'prosthetic_arm',
  'glasses',
  'eye_patch',
  'hearing_aids',
  'cochlear_implant',
  'white_cane',
  'guide_dog',
  'talker',
] as const
export const ChildAidKey = z.enum(CHILD_AID_KEYS)
export type ChildAidKey = z.infer<typeof ChildAidKey>
export const MAX_AIDS_PER_CHILD = 4
export const AID_OTHER_MAX_CHARS = 40

export const ChildAids = z
  .array(ChildAidKey)
  .max(MAX_AIDS_PER_CHILD, `Up to ${MAX_AIDS_PER_CHILD} things per child.`)
  .refine((a) => new Set(a).size === a.length, 'Each thing can be ticked once.')
export const ChildAidOther = z
  .string()
  .trim()
  .max(AID_OTHER_MAX_CHARS, `"Something else" can be up to ${AID_OTHER_MAX_CHARS} characters.`)

export const ChildInput = z.object({
  /**
   * Optional (issue #43): `null` means "choose one for me". The service then saves a name
   * from config/child-names.json, so a stored `Child` always has one.
   */
  first_name: ChildFirstName.nullable().default(null),
  age: ChildAge,
  likes: z.array(ChildLike).max(10, 'Up to 10 likes per child.').default([]),
  notes: z.string().trim().max(300, 'Notes can be up to 300 characters.').nullable().default(null),
  reading_level: ReadingLevel.nullable().default(null),
  /** Issue #155: things the child uses, from the closed list. Optional. */
  aids: ChildAids.default([]),
  /** Issue #155: one short thing not on the list ("weighted blanket"). Blank is none. */
  aid_other: ChildAidOther.nullable().default(null),
})
export type ChildInput = z.infer<typeof ChildInput>

export const Child = ChildInput.extend({
  first_name: ChildFirstName,
  id: z.string().uuid(),
  family_id: z.string().uuid(),
})
export type Child = z.infer<typeof Child>

/** F3: max 8 children per family. */
export const MAX_CHILDREN_PER_FAMILY = 8
