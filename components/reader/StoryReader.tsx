'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { describeTones, joinNames, type ReaderStory } from '@/lib/client/reader'
import { friendlyDate } from '@/lib/client/library'
import { ChapterNav } from './ChapterNav'
import { Phase } from '@/components/Phase'
import { Prose } from './Prose'
import { useWakeLock } from './useWakeLock'
import { swipeDirection, type Point } from '@/lib/client/swipe'
import { ReaderControls } from './ReaderControls'
import { TrueFactsChecklist } from './TrueFactsChecklist'
import { StoryReactionAsk } from './StoryReactionAsk'
import { CONTENT_NOTICE_COPY } from '@/lib/client/content-notice'
import { useScrollMemory } from './useScrollMemory'

/**
 * The reader. Used both for a saved story (F9) and for a story arriving over SSE (F10).
 *
 * Layout choices all come from the same picture: one narrow column of large serif type, the
 * title set like a book's title page, a fixed nav bar at thumb height, and enough bottom
 * padding that the last line of the story is never hidden behind that bar.
 */
export function StoryReader({
  story,
  streaming = false,
  progress = null,
  flagged = false,
  actions,
  notice,
  footer,
  askReaction = true,
}: {
  story: ReaderStory
  streaming?: boolean
  progress?: number | null
  /** `quality.outcome === 'flagged'` - the soft banner the contract asks for. */
  flagged?: boolean
  /** Chrome-level actions (delete, etc). Hidden in reading mode. */
  actions?: React.ReactNode
  /** The outcome of an action (a Kindle send), shown under the controls. Hidden in reading mode. */
  notice?: React.ReactNode
  footer?: React.ReactNode
  /**
   * Ask "Did they enjoy it?" (issue #165) once the story is not streaming. The creator passes
   * false unless the story finished and was saved, so a story that broke off is never rated.
   */
  askReaction?: boolean
}) {
  /**
   * Which chapter the counter shows. While streaming it is derived - the newest chapter, by
   * definition - and only a finished story tracks the scroll position, so there is no state to
   * keep in sync with the stream.
   */
  const [scrolledTo, setScrolledTo] = useState(0)
  const current = streaming ? Math.max(0, story.chapters.length - 1) : scrolledTo
  const sectionRefs = useRef<Array<HTMLElement | null>>([])
  const headings = story.chapters.map((c) => c.heading)

  // Scroll memory only for a finished, saved story: restoring into a stream would fight the
  // prose still arriving underneath.
  useScrollMemory(streaming ? null : story.id, !streaming && story.chapters.length > 0)
  // The screen stays on while a story is open - a chapter is longer than a phone's lock timer.
  useWakeLock(story.chapters.length > 0)

  // Which chapter the parent is actually looking at. Top-third rootMargin so the heading
  // becoming visible is what changes the counter, not the section's midpoint.
  useEffect(() => {
    const nodes = sectionRefs.current.filter((n): n is HTMLElement => n !== null)
    if (nodes.length === 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (!visible) return
        const index = Number((visible.target as HTMLElement).dataset.chapterIndex)
        if (Number.isInteger(index)) setScrolledTo(index)
      },
      { rootMargin: '0px 0px -66% 0px', threshold: 0 },
    )
    for (const node of nodes) observer.observe(node)
    return () => observer.disconnect()
  }, [story.chapters.length])

  const goToChapter = useCallback((index: number) => {
    const node = sectionRefs.current[index]
    if (!node) return
    node.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setScrolledTo(index)
  }, [])

  // Swipe to turn the page, once the story is complete (while streaming the newest chapter
  // is the one being read, and there is nothing to turn to). Pointer events, fingers only:
  // a mouse drag is how a parent selects text, and must not turn the page.
  const swipeStart = useRef<Point | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    swipeStart.current =
      e.pointerType === 'touch' || e.pointerType === 'pen'
        ? { x: e.clientX, y: e.clientY, t: Date.now() }
        : null
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start || streaming) return
    const dir = swipeDirection(start, { x: e.clientX, y: e.clientY, t: Date.now() })
    if (dir === 'next' && current < story.chapters.length - 1) goToChapter(current + 1)
    if (dir === 'prev' && current > 0) goToChapter(current - 1)
  }

  const heroes = joinNames([...story.childNames])
  const meta = [
    story.readMinutes ? `${story.readMinutes} min read aloud` : null,
    story.tones.length > 0 ? describeTones(story.tones) : null,
    story.createdAt ? friendlyDate(story.createdAt) : null,
  ].filter((part): part is string => Boolean(part))

  return (
    <div data-reader className="st-reader">
      <ReaderControls>{actions}</ReaderControls>
      {notice ? <div data-chrome>{notice}</div> : null}

      <div data-chrome className="st-rprogress">
        {progress !== null && streaming && <StreamProgress value={progress} />}
      </div>

      <header className="st-title-block">
        {heroes && <p className="st-eyebrow">A bedtime book for {heroes}</p>}
        <h1 className="st-rtitle">{story.title || 'Writing your story…'}</h1>
        {story.subtitle && <p className="st-rsub">{story.subtitle}</p>}
        {meta.length > 0 && (
          <p data-chrome className="st-rmeta">
            {meta.join(' · ')}
          </p>
        )}
        <div className="st-ornament" aria-hidden>
          <i />
          <Phase lit={0.28} size={13} />
          <i />
        </div>
      </header>

      {story.contentNotice && (
        <p data-chrome data-testid="content-notice" role="note" className="st-rborrowed">
          {CONTENT_NOTICE_COPY[story.contentNotice]}
        </p>
      )}

      {flagged && (
        <p
          className="card st-rflag p-4 text-sm"
          role="status"
          style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent)' }}
        >
          We had a second look at this one before showing it to you. If anything reads oddly,
          make another — it won&rsquo;t use one of your stories.
        </p>
      )}

      <div
        aria-live={streaming ? 'polite' : 'off'}
        aria-busy={streaming}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        data-testid="chapters"
      >
        {story.chapters.map((chapter, index) =>
          // A chapter with nothing in it yet is one the server cleared after a dropped
          // connection, while the rest of the story is written (issue #74).
          streaming && !chapter.heading && !chapter.text ? (
            <p
              key={index}
              data-testid="still-writing"
              className="st-chapter mt-6 text-center text-sm"
              style={{ color: 'var(--fg-muted)' }}
            >
              Still writing the rest of your story…
            </p>
          ) : (
            <section
              key={index}
              data-chapter-index={index}
              id={`chapter-${index}`}
              ref={(node) => {
                sectionRefs.current[index] = node
              }}
              aria-labelledby={`chapter-heading-${index}`}
              className="st-chapter"
            >
              <h2 id={`chapter-heading-${index}`} className="st-chapter-h">
                {chapter.heading || `Chapter ${index + 1}`}
              </h2>
              <Prose text={chapter.text} dropCap={index === 0} />
              {chapter.shout_line && (
                <p className="sound mt-4 mb-0 text-center text-xl">{chapter.shout_line}</p>
              )}
            </section>
          ),
        )}
      </div>

      {story.endingLine && (
        <section aria-label="The end" className="st-end">
          <p className="st-theend">The End</p>
          <p className="prose st-ending">{story.endingLine}</p>
        </section>
      )}

      <TrueFactsChecklist storyId={streaming ? null : story.id} facts={story.trueFacts} />

      {/* Issue #165: asked only once the story is whole and saved. */}
      {/* Keyed by story: moving to another story starts the question afresh. */}
      {askReaction && !streaming && story.id && <StoryReactionAsk key={story.id} storyId={story.id} />}

      {footer && (
        <div data-chrome className="st-rfooter">
          {footer}
        </div>
      )}

      {!streaming && <ChapterNav headings={headings} currentIndex={current} onGo={goToChapter} />}
    </div>
  )
}

/**
 * F10: "a subtle progress indicator". Subtle means a thin bar and a word count, not a spinner
 * and a percentage - the story itself is the feedback, this only says it is still coming.
 */
function StreamProgress({ value }: { value: number }) {
  const percent = Math.round(value * 100)
  return (
    <div>
      <div
        role="progressbar"
        aria-label="Writing the story"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1 w-full overflow-hidden rounded-full"
        style={{ background: 'var(--bg-sunken)' }}
      >
        <div
          className="h-full rounded-full transition-[width] duration-500 ease-out"
          style={{ width: `${percent}%`, background: 'var(--accent)' }}
        />
      </div>
      <p className="mt-2 mb-0 text-sm" style={{ color: 'var(--fg-muted)' }}>
        Writing the story… you can start reading now.
      </p>
    </div>
  )
}
