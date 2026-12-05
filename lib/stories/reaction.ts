import type { SupabaseClient } from '@supabase/supabase-js'
import { apiError, apiOk } from '@/lib/http/responses'
import { zodErrorResponse } from '@/lib/http/validation'

/**
 * "Did they enjoy it?" (issue #165): one optional, changeable answer per story, so the owner
 * can see which stories families liked. Stored in `story_reactions`, whose RLS lets a family
 * write only on its own stories.
 *
 * Every function takes the CALLER's RLS client. Another family's story id is a 404, exactly
 * like reading that story.
 */

import {
  StoryReactionBody,
  type StoryReaction,
  type StoryReactionResponse,
} from './reaction-schema'

export { StoryReaction, StoryReactionBody, StoryReactionResponse } from './reaction-schema'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Only a story the family can read can be answered for: the library's readable statuses. */
const READABLE = ['ready', 'flagged']

/** The story's family, or null when it does not exist, is not readable, or is not the caller's. */
async function ownStoryFamily(db: SupabaseClient, storyId: string): Promise<string | null> {
  if (!UUID.test(storyId)) return null
  const { data, error } = await db
    .from('stories')
    .select('family_id')
    .eq('id', storyId)
    .in('status', READABLE)
    .maybeSingle()
  if (error) throw new Error(`ownStoryFamily: ${error.message}`)
  return (data?.family_id as string | undefined) ?? null
}

export async function getStoryReaction(
  db: SupabaseClient,
  storyId: string,
): Promise<StoryReactionResponse | null> {
  if (!(await ownStoryFamily(db, storyId))) return null
  const { data, error } = await db
    .from('story_reactions')
    .select('reaction')
    .eq('story_id', storyId)
    .maybeSingle()
  if (error) throw new Error(`getStoryReaction: ${error.message}`)
  return { reaction: (data?.reaction as StoryReaction | undefined) ?? null }
}

/** Null when the story does not exist or is not the caller's. */
export async function setStoryReaction(
  db: SupabaseClient,
  storyId: string,
  reaction: StoryReaction,
): Promise<StoryReactionResponse | null> {
  const familyId = await ownStoryFamily(db, storyId)
  if (!familyId) return null
  const { error } = await db
    .from('story_reactions')
    .upsert({ story_id: storyId, family_id: familyId, reaction }, { onConflict: 'story_id' })
  if (error) throw new Error(`setStoryReaction: ${error.message}`)
  return { reaction }
}

export async function handleGetReaction(db: SupabaseClient, storyId: string): Promise<Response> {
  try {
    const result = await getStoryReaction(db, storyId)
    if (!result) return apiError('not_found', 'Story not found.')
    return apiOk(result)
  } catch (err) {
    console.error('[reaction] get failed:', err)
    return apiError('server_error', 'We could not load that.')
  }
}

export async function handleSetReaction(
  db: SupabaseClient,
  storyId: string,
  body: unknown,
): Promise<Response> {
  if (body === undefined) return apiError('invalid_request', 'We could not read that request.')
  const parsed = StoryReactionBody.safeParse(body)
  if (!parsed.success) return zodErrorResponse(parsed.error)
  try {
    const result = await setStoryReaction(db, storyId, parsed.data.reaction)
    if (!result) return apiError('not_found', 'Story not found.')
    return apiOk(result)
  } catch (err) {
    console.error('[reaction] save failed:', err)
    return apiError('server_error', 'We could not save that. Please try again.')
  }
}
