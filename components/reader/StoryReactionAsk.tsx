'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { fetchStoryReaction, saveStoryReaction } from '@/lib/client/api'
import type { StoryReaction } from '@/lib/stories/reaction-schema'

/**
 * "Did they enjoy it?" (issue #165): one calm, optional question at the end of a story.
 *
 * Three one-tap answers, then a quiet thank-you with a way to change the answer. Never a
 * popup, never blocks anything: if the saved answer cannot be loaded (no signal, or the
 * server cannot answer) the question is not shown at all, rather than asked and then failing
 * to save; if saving fails the parent is told in one line and can tap again.
 */
export const REACTION_LABELS: Record<StoryReaction, string> = {
  loved: 'Loved it',
  fine: 'It was fine',
  not_for_us: 'Not for us',
}

const ORDER: StoryReaction[] = ['loved', 'fine', 'not_for_us']

export function StoryReactionAsk({ storyId }: { storyId: string }) {
  const headingId = useId()
  const [reaction, setReaction] = useState<StoryReaction | null>(null)
  const [changing, setChanging] = useState(false)
  const [failed, setFailed] = useState(false)
  // Hidden until the saved answer is known, so a returning parent never sees the buttons
  // flash before their thank-you.
  const [loaded, setLoaded] = useState(false)
  const [unavailable, setUnavailable] = useState(false)

  /**
   * The last answer the server confirmed; the newest tap (only its outcome is shown); and the
   * queue of saves. Saves go one after another, so the server ends on the parent's last tap and
   * `saved` always follows the order of the taps.
   */
  const saved = useRef<StoryReaction | null>(null)
  const latestSave = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    const controller = new AbortController()
    fetchStoryReaction(storyId, controller.signal)
      .then((answer) => {
        saved.current = answer
        setReaction(answer)
      })
      .catch(() => {
        // Offline, or the server cannot answer: an answer could not be saved either, so the
        // question stays out of the way. Not a fault the parent needs to hear about.
        if (!controller.signal.aborted) setUnavailable(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true)
      })
    return () => controller.abort()
  }, [storyId])

  const choose = async (next: StoryReaction) => {
    const save = ++latestSave.current
    setReaction(next)
    setChanging(false)
    setFailed(false)
    const sent = queue.current.then(() => saveStoryReaction(storyId, next))
    queue.current = sent.catch(() => undefined)
    try {
      await sent
      saved.current = next
    } catch {
      // A newer tap is already on its way: its outcome, not this one's, is what the parent sees.
      if (save !== latestSave.current) return
      setReaction(saved.current)
      setChanging(true) // keep the buttons up, under the one-line error
      setFailed(true)
    }
  }

  if (!loaded || unavailable) return null
  const answered = reaction !== null && !changing

  return (
    <section aria-labelledby={headingId} className="st-react" data-chrome data-testid="story-reaction">
      <h2 id={headingId}>Did they enjoy it?</h2>
      {answered ? (
        <div role="status">
          <p>Thank you. That helps us make better stories.</p>
          <p className="st-react-said">
            You said: {REACTION_LABELS[reaction]}
            {' · '}
            <button type="button" className="st-react-change" onClick={() => setChanging(true)}>
              Change
            </button>
          </p>
        </div>
      ) : (
        <>
          <p>Optional. One tap tells us which stories to make more of.</p>
          <div className="st-react-options">
            {ORDER.map((option) => (
              <button
                key={option}
                type="button"
                className="btn btn-quiet"
                aria-pressed={reaction === option}
                onClick={() => void choose(option)}
              >
                {REACTION_LABELS[option]}
              </button>
            ))}
          </div>
          {failed && (
            <p role="alert" className="st-react-error">
              We couldn&rsquo;t save that. Please tap again.
            </p>
          )}
        </>
      )}
    </section>
  )
}
