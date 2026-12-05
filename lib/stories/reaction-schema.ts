import { z } from 'zod'

/**
 * "Did they enjoy it?" (issue #165): the shapes only, so the browser can import them without the
 * server handlers in `./reaction`.
 */
export const StoryReaction = z.enum(['loved', 'fine', 'not_for_us'])
export type StoryReaction = z.infer<typeof StoryReaction>

export const StoryReactionBody = z.object({ reaction: StoryReaction }).strict()

export const StoryReactionResponse = z.object({ reaction: StoryReaction.nullable() })
export type StoryReactionResponse = z.infer<typeof StoryReactionResponse>
