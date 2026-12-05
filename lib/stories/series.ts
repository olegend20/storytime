import type { SupabaseClient } from '@supabase/supabase-js'
import type { SeriesSummary } from '@/lib/newstory/series'

/**
 * UX spike 3: every series of the caller's family, with its story count and newest story,
 * for the creator's series line. Two light selects on the CALLER's RLS client (`series` and
 * `stories` are family-scoped by policy); no story text is read.
 */
export async function listSeriesSummaries(
  db: SupabaseClient,
  familyId: string,
): Promise<SeriesSummary[]> {
  // Filtered by family as well as by RLS, like findSeries: a role that can read more than one
  // family must still only ever see its own series here.
  const [series, stories] = await Promise.all([
    db.from('series').select('id, child_ids').eq('family_id', familyId),
    db
      .from('stories')
      .select('id, series_id, title, created_at')
      .eq('family_id', familyId)
      .in('status', ['ready', 'flagged'])
      .order('created_at', { ascending: false }),
  ])
  if (series.error) throw new Error(`listSeriesSummaries: ${series.error.message}`)
  if (stories.error) throw new Error(`listSeriesSummaries: ${stories.error.message}`)

  const count = new Map<string, number>()
  const newest = new Map<string, { id: string; title: string }>()
  for (const s of stories.data ?? []) {
    const sid = s.series_id as string
    count.set(sid, (count.get(sid) ?? 0) + 1)
    if (!newest.has(sid)) newest.set(sid, { id: s.id as string, title: s.title as string })
  }
  return (series.data ?? []).map((row) => ({
    child_ids: [...((row.child_ids as string[] | null) ?? [])].sort(),
    story_count: count.get(row.id as string) ?? 0,
    last: newest.get(row.id as string) ?? null,
  }))
}
