import type { LibraryStory } from '@/lib/client/types'
import type { SeriesSummary } from '@/lib/newstory/series'
import { MOCK_CHILDREN } from './children'

/**
 * The mock library's stories as series summaries. Fixture stories carry the children's
 * names, not their ids, so the ids are looked up from the fixture family's children.
 */
export function mockSeries(stories: readonly LibraryStory[]): SeriesSummary[] {
  const idOf = new Map(MOCK_CHILDREN.map((c) => [c.first_name, c.id]))
  const bySeries = new Map<string, LibraryStory[]>()
  for (const s of stories) bySeries.set(s.series_id, [...(bySeries.get(s.series_id) ?? []), s])
  return [...bySeries.values()].map((group) => {
    const sorted = [...group].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    const newest = sorted[0]!
    return {
      child_ids: newest.child_names
        .map((n) => {
          const id = idOf.get(n)
          // Loud, so fixture drift cannot quietly turn every line into "Tonight starts".
          if (!id) throw new Error(`mockSeries: no fixture child named ${n}`)
          return id
        })
        .sort(),
      story_count: group.length,
      last: { id: newest.id, title: newest.title },
    }
  })
}
