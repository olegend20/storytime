import { currentFamilyIfAny } from '@/lib/auth/session'
import { apiError, readJsonBody } from '@/lib/http/responses'
import { handleGetReaction, handleSetReaction } from '@/lib/stories/reaction'

/**
 * "Did they enjoy it?" (issue #165).
 *
 * GET /api/stories/:id/reaction -> { reaction: 'loved' | 'fine' | 'not_for_us' | null }
 * PUT /api/stories/:id/reaction { reaction } -> { reaction }
 *
 * Read and written through the caller's RLS client, so another family's story is a 404.
 */
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Ctx) {
  const ctx = await currentFamilyIfAny()
  if (!ctx) return apiError('unauthorized', 'Please sign in.')
  const { id } = await params
  return handleGetReaction(ctx.db, id)
}

export async function PUT(req: Request, { params }: Ctx) {
  const ctx = await currentFamilyIfAny()
  if (!ctx) return apiError('unauthorized', 'Please sign in.')
  const { id } = await params
  return handleSetReaction(ctx.db, id, await readJsonBody(req))
}
