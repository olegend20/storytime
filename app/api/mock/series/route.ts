import { mockSeries } from '@/lib/mock/series'
import { json, withSession } from '@/lib/mock/store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Mock `GET /api/series` (UX spike 3): the session's library, grouped as the real route does. */
export async function GET(req: Request): Promise<Response> {
  return withSession(req, ({ state }) => json({ series: mockSeries([...state.stories.values()]) }))
}
