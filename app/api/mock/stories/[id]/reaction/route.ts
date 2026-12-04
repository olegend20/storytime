import { json, withSession } from '@/lib/mock/store'
import { StoryReactionBody } from '@/lib/stories/reaction'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Ctx = { params: Promise<{ id: string }> }

/** Mock `GET /api/stories/:id/reaction` (UX spike 4). */
export async function GET(req: Request, ctx: Ctx): Promise<Response> {
  const { id } = await ctx.params
  return withSession(req, ({ state }) => {
    if (!state.stories.has(id)) return json({ code: 'not_found', message: 'Story not found.' }, { status: 404 })
    return json({ reaction: state.reactions.get(id) ?? null })
  })
}

/** Mock `PUT /api/stories/:id/reaction` (UX spike 4). */
export async function PUT(req: Request, ctx: Ctx): Promise<Response> {
  const { id } = await ctx.params
  let body: unknown
  try {
    body = await req.json()
  } catch {
    body = undefined
  }
  return withSession(req, ({ state }) => {
    if (!state.stories.has(id)) return json({ code: 'not_found', message: 'Story not found.' }, { status: 404 })
    const parsed = StoryReactionBody.safeParse(body)
    if (!parsed.success) {
      return json({ code: 'invalid_request', message: 'We could not read that request.' }, { status: 400 })
    }
    state.reactions.set(id, parsed.data.reaction)
    return json({ reaction: parsed.data.reaction })
  })
}
