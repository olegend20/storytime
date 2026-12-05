import { z } from 'zod'

/**
 * The creator's series line (UX spike 3): tell the parent, before they make tonight's story,
 * that this group of children already has a series - or that tonight starts one.
 *
 * A series is the EXACT set of children (IMPLEMENTATION_PLAN.md §3, `lib/bible/keys.ts`), so
 * the line follows the selection: Milo & Juno is one series, Milo alone another. Pure and
 * browser-safe; the server read is `lib/stories/series.ts`.
 */

export const SeriesSummary = z.object({
  /** Sorted, as stored on the series row. */
  child_ids: z.array(z.string()),
  /** Readable stories in the series (what the library numbers 1, 2, 3...). */
  story_count: z.number().int().min(0),
  /** The newest readable story, or null when the series has none left. */
  last: z.object({ id: z.string(), title: z.string() }).nullable(),
})
export type SeriesSummary = z.infer<typeof SeriesSummary>

export const SeriesResponse = z.object({ series: z.array(SeriesSummary) })
export type SeriesResponse = z.infer<typeof SeriesResponse>

/** The same normalisation `childKey` applies, so the match agrees with generation. */
function keyOf(ids: readonly string[]): string {
  return [...new Set(ids.map((id) => id.trim().toLowerCase()))].sort().join(',')
}

/**
 * The series these exact children are in, or null for a new group. A series whose stories
 * were all deleted is still returned: its Story Bible lives on, so tonight carries it on.
 */
export function seriesFor(
  all: readonly SeriesSummary[],
  selectedIds: readonly string[],
): SeriesSummary | null {
  if (selectedIds.length === 0) return null
  const key = keyOf(selectedIds)
  return all.find((s) => keyOf(s.child_ids) === key) ?? null
}

/** "Milo's" / "Milo & Juno's" - the names as the heroes card shows them. */
export function possessive(namesJoined: string): string {
  return /s$/i.test(namesJoined) ? `${namesJoined}’` : `${namesJoined}’s`
}

export type SeriesLine =
  | { kind: 'continues'; prefix: string; last: { id: string; title: string } }
  | { kind: 'starts'; text: string }
  /** The series exists but every story in it was deleted: the characters still carry on. */
  | { kind: 'resumes'; text: string }

export function seriesLine(series: SeriesSummary | null, namesJoined: string): SeriesLine | null {
  if (!namesJoined) return null
  if (series?.last) {
    return {
      kind: 'continues',
      prefix: `Story ${series.story_count + 1} in ${possessive(namesJoined)} adventures · last time: `,
      last: series.last,
    }
  }
  if (series) {
    return {
      kind: 'resumes',
      text: `Tonight carries on ${possessive(namesJoined)} series. The characters and jokes carry on each night.`,
    }
  }
  return {
    kind: 'starts',
    text: `Tonight starts ${possessive(namesJoined)} series. The characters and jokes carry on each night.`,
  }
}
