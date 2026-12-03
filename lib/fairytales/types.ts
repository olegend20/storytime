/**
 * Classic fairy tales: hand-written, gentle retellings of public-domain tales (DECISIONS #261-262).
 * They are static content shipped with the app - no model call, no database row, nothing about a
 * child - so a parent can open one with no story credit and no connection beyond the page itself.
 */

/** One run of the book's text, in reading order. */
export type TaleBlock =
  /** An ordinary paragraph. `*word*` marks italics; nothing else is interpreted. */
  | { kind: 'p'; text: string }
  /** A refrain or rhyme ("Little pig, little pig, let me come in"), set as indented verse. */
  | { kind: 'verse'; lines: string[] }
  /** A full-width illustration plate, shown only if its picture exists (see `illustrations.json`). */
  | { kind: 'art'; scene: SceneId }
  /** A pause in the story, set as a printer's ornament. */
  | { kind: 'break' }

export type SceneId = 'scene-1' | 'scene-2' | 'scene-3'

export type CoverCloth = 'oxblood' | 'forest' | 'navy' | 'ochre' | 'plum' | 'teal' | 'russet' | 'slate'

export interface Tale {
  slug: string
  title: string
  /** Where the tale comes from, as a title page credits it: "An English folk tale". */
  origin: string
  /** One line for the shelf. */
  blurb: string
  /** The colour of the cloth binding, used when there is no cover picture. */
  cloth: CoverCloth
  /** What each illustration plate shows - its alt text, and the brief for a picture to be made. */
  scenes: Record<SceneId, string>
  body: TaleBlock[]
}
