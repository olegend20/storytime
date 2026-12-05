import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ensureFamily } from '@/lib/family/service'
import { handleGetReaction, handleSetReaction } from '@/lib/stories/reaction'
import { MOCK_SESSION_COOKIE } from '@/lib/mock/store'
import { stubStory } from '../helpers/fixtures'
import {
  cleanupUser,
  createTestUser,
  localDbAvailable,
  serviceClient,
  SKIP_REASON,
  type TestUser,
} from './support/lane1-db'

/**
 * "Did they enjoy it?" (issue #165): a family answers for its own stories only, the answer
 * can be changed, and the mock backend behaves the same way.
 */

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>

describe('mock reaction route', () => {
  process.env.UI_MOCK_API = '1'
  let GET: Handler
  let PUT: Handler
  beforeAll(async () => {
    const mod = await import('@/app/api/mock/stories/[id]/reaction/route')
    GET = mod.GET as Handler
    PUT = mod.PUT as Handler
  })

  const cookie = `${MOCK_SESSION_COOKIE}=reaction-test-${Date.now()}`
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
  const req = (id: string, body?: unknown) =>
    new Request(`http://localhost/api/mock/stories/${id}/reaction`, {
      method: body === undefined ? 'GET' : 'PUT',
      headers: { cookie, 'content-type': 'application/json' },
      body: body === undefined ? null : JSON.stringify(body),
    })

  it('VT-RX6: the mock route starts empty, saves, changes, and refuses junk and unknown stories', async () => {
    const { allFixtureStories } = await import('@/lib/mock/store')
    const id = allFixtureStories()[0]!.id
    expect(await (await GET(req(id), ctx(id))).json()).toEqual({ reaction: null })
    expect((await PUT(req(id, { reaction: 'loved' }), ctx(id))).status).toBe(200)
    expect((await PUT(req(id, { reaction: 'fine' }), ctx(id))).status).toBe(200)
    expect(await (await GET(req(id), ctx(id))).json()).toEqual({ reaction: 'fine' })
    expect((await PUT(req(id, { reaction: 'meh' }), ctx(id))).status).toBe(400)
    expect((await PUT(req('nope', { reaction: 'loved' }), ctx('nope'))).status).toBe(404)
  })
})

const dbUp = await localDbAvailable()
if (!dbUp) console.warn(`[story-reaction int] skipped: ${SKIP_REASON}`)

describe.runIf(dbUp)('story reactions with RLS', () => {
  let parent: TestUser
  let stranger: TestUser
  let familyId: string
  let strangerFamilyId: string
  let storyId: string
  let seriesId: string

  beforeAll(async () => {
    parent = await createTestUser('reaction')
    stranger = await createTestUser('reaction-stranger')
    familyId = (await ensureFamily(parent.client, parent.userId)).id
    strangerFamilyId = (await ensureFamily(stranger.client, stranger.userId)).id
    const db = serviceClient()
    const { data: child } = await db.from('children').insert({ family_id: familyId, first_name: 'Maya', age: 6 }).select('id').single()
    const { data: series } = await db
      .from('series')
      .insert({ family_id: familyId, child_ids: [child!.id], child_key: child!.id })
      .select('id')
      .single()
    const { data: story } = await db
      .from('stories')
      .insert({
        family_id: familyId,
        series_id: series!.id,
        topic_input: 'volcanoes',
        topic_key: 'volcanoes',
        tones: ['funny'],
        length_minutes: 10,
        age_band: 'B',
        title: 'Maya and the Sleepy Volcano',
        content: stubStory(),
        word_count: 1500,
        status: 'ready',
      })
      .select('id')
      .single()
    storyId = story!.id as string
    seriesId = series!.id as string
  })

  afterAll(async () => {
    await cleanupUser(parent)
    await cleanupUser(stranger)
  })

  it('VT-RX3: a family answers for its own story, and can change the answer', async () => {
    expect(await (await handleGetReaction(parent.client, storyId)).json()).toEqual({ reaction: null })
    expect((await handleSetReaction(parent.client, storyId, { reaction: 'loved' })).status).toBe(200)
    expect((await handleSetReaction(parent.client, storyId, { reaction: 'not_for_us' })).status).toBe(200)
    expect(await (await handleGetReaction(parent.client, storyId)).json()).toEqual({ reaction: 'not_for_us' })
    const { data } = await serviceClient().from('story_reactions').select('family_id, reaction').eq('story_id', storyId)
    expect(data).toEqual([{ family_id: familyId, reaction: 'not_for_us' }])
  })

  it('VT-RX4: refuses anything but the three answers', async () => {
    expect((await handleSetReaction(parent.client, storyId, { reaction: 'meh' })).status).toBe(400)
    expect((await handleSetReaction(parent.client, storyId, { reaction: 'loved', note: 'x' })).status).toBe(400)
    expect((await handleSetReaction(parent.client, storyId, undefined)).status).toBe(400)
  })

  it("VT-RX5: another family can neither see nor write a reaction on someone else's story", async () => {
    expect((await handleGetReaction(stranger.client, storyId)).status).toBe(404)
    expect((await handleSetReaction(stranger.client, storyId, { reaction: 'fine' })).status).toBe(404)
    // Straight through the REST API, skipping the route: RLS refuses both shapes.
    const asOwn = await stranger.client
      .from('story_reactions')
      .insert({ story_id: storyId, family_id: strangerFamilyId, reaction: 'fine' })
    expect(asOwn.error).not.toBeNull()
    const asTheirs = await stranger.client
      .from('story_reactions')
      .insert({ story_id: storyId, family_id: familyId, reaction: 'fine' })
    expect(asTheirs.error).not.toBeNull()
    const { data: seen } = await stranger.client.from('story_reactions').select('story_id')
    expect(seen).toEqual([])
    const { data } = await serviceClient().from('story_reactions').select('reaction').eq('story_id', storyId)
    expect(data).toEqual([{ reaction: 'not_for_us' }])
  })

  it('VT-RX8: a story the family cannot read (status failed) cannot be answered for', async () => {
    const { data: failed } = await serviceClient()
      .from('stories')
      .insert({
        family_id: familyId,
        series_id: seriesId,
        topic_input: 'volcanoes',
        topic_key: 'volcanoes',
        tones: ['funny'],
        length_minutes: 10,
        age_band: 'B',
        title: 'A story that never finished',
        content: stubStory(),
        word_count: 1500,
        status: 'failed',
      })
      .select('id')
      .single()
    const failedId = failed!.id as string
    expect((await handleGetReaction(parent.client, failedId)).status).toBe(404)
    expect((await handleSetReaction(parent.client, failedId, { reaction: 'loved' })).status).toBe(404)
    // Straight through the REST API, RLS refuses it too.
    const direct = await parent.client
      .from('story_reactions')
      .insert({ story_id: failedId, family_id: familyId, reaction: 'loved' })
    expect(direct.error).not.toBeNull()
  })
})
