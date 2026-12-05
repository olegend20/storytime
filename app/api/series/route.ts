import { currentFamilyIfAny } from '@/lib/auth/session'
import { apiError, apiOk } from '@/lib/http/responses'
import { listSeriesSummaries } from '@/lib/stories/series'

/**
 * GET /api/series - the family's series, for the creator's series line (UX spike 3).
 * `/` and `/dashboard` read this on the server; `/new` and "Try again" ask here.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  const ctx = await currentFamilyIfAny()
  if (!ctx) return apiError('unauthorized', 'Please sign in.')
  try {
    return apiOk({ series: await listSeriesSummaries(ctx.db, ctx.family.id) })
  } catch (err) {
    console.error('[series] list failed:', err)
    return apiError('server_error', 'We could not load your series.')
  }
}
