'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { fetchChildren, fetchGenerationProgress, fetchQuota, fetchSeries, fetchSuggestedTopics } from '@/lib/client/api'
import { NOT_FINISHED, NOT_KNOWN, newGenerationId, visibilityAwareSleep } from '@/lib/client/finish'
import { resumeStory } from '@/lib/client/resume'
import {
  initialStreamState,
  readGenerationEvents,
  startGeneration,
  streamProgress,
  streamReducer,
} from '@/lib/client/generate'
import {
  formBlocker,
  formToBody,
  initialFormState,
  toggleChild,
  toggleTone,
  type StoryFormState,
} from '@/lib/client/form'
import { TONE_LABELS } from '@/lib/client/form'
import { joinNames, readerFromStream } from '@/lib/client/reader'
import {
  DEFAULT_FORM_MEMORY,
  FORM_KEY,
  StoryFormMemory,
  loadFormMemory,
  saveFormMemory,
} from '@/lib/client/storage'
import { useStoredJson } from '@/lib/client/useStored'
import {
  forgetSuggestedTopics,
  ideaPool,
  ideasFrom,
  offsetForDay,
  recallSuggestedTopics,
  rememberSuggestedTopics,
  type SuggestedTopic,
} from '@/lib/client/topics'
import { useHydrated } from '@/lib/client/useHydrated'
import { checkTopic } from '@/lib/client/validate'
import type { Child, LengthMinutes, QuotaResponse, Tone } from '@/lib/schemas'
import type { CreatorInitial } from '@/lib/newstory/initial'
import { seriesFor, type SeriesSummary } from '@/lib/newstory/series'
import { KindleStatus, SendToKindleButton, useSendToKindle } from '@/components/reader/SendToKindleButton'
import { StoryReader } from '@/components/reader/StoryReader'
import { ArrowRight, ChevronDown } from '@/components/Icons'
import { Phase } from '@/components/Phase'
import { PrivacyNote } from '@/components/PrivacyCopy'
import { GenerationError } from './GenerationError'
import { HeroesCard } from './HeroesCard'
import { LengthPicker, TonePicker } from './Pickers'
import { outOfStories, OUT_OF_STORIES_NOTE, OUT_OF_STORIES_PLANS_NOTE, QuotaIndicator, resetTimeLabel } from './QuotaIndicator'
import { TopicField } from './TopicField'
import { Waiting } from './Waiting'

/** How many ideas sit under the topic field (the calm design shows three; the pool rotates). */
const CHIPS_SHOWN = 3

/**
 * F10, the nightly flow: creator → calm waiting → streaming reader → saved story.
 *
 * This is the one creator: `/` (signed in), `/dashboard` and `/new` all mount it (issue #17).
 *
 * Tap budget (AC: "≤3 taps before typing the topic on a phone"). Children, length and tones are
 * restored from the last story (a new family's tones start as Calm & sleepy), every child is selected on a first
 * visit, and tone and length sit behind "Story options" with their values in view — so reaching
 * the topic costs one tap at most. With a mouse the field is focused for you; on a touch screen
 * it is not, so the keyboard does not jump up before the parent has looked at the page.
 *
 * A pre-stream failure never navigates away: the form keeps its contents so the parent can edit
 * the topic instead of retyping it.
 */
export function NewStoryFlow({
  below,
  initial,
}: {
  /** Shown under the creator (the dashboard's family strip). */
  below?: ReactNode
  /**
   * What the page that mounts this already read on the server (`/` and `/dashboard`): the
   * creator then opens complete and asks the API for nothing until the parent acts.
   */
  initial?: CreatorInitial
} = {}) {
  const [children, setChildren] = useState<Child[] | null>(initial?.children ?? null)
  const [quota, setQuota] = useState<QuotaResponse | null>(initial?.quota ?? null)
  /** UX spike 3: null until known - the series line says nothing rather than guess. */
  const [series, setSeries] = useState<SeriesSummary[] | null>(initial?.series ?? null)
  const [serverTopics, setServerTopics] = useState<readonly SuggestedTopic[]>(initial?.topics ?? [])
  const [chipOffset] = useState(() => offsetForDay())
  /** Where the three visible ideas start within the pool. */
  const [chipStart, setChipStart] = useState(0)
  /** Story options: open because the parent opened it, or because what blocks the story is inside. */
  const [optionsOpen, setOptionsOpen] = useState(false)
  const hydrated = useHydrated()
  const [loadFailed, setLoadFailed] = useState(false)
  /** Bumped by the retry button so the load effect runs again. */
  const [loadAttempt, setLoadAttempt] = useState(0)

  /**
   * The remembered children, length and feelings (F10 AC), read through the external store rather than a
   * `useState` initializer.
   *
   * This matters and it cost a failing test to find: `/new` is statically prerendered, so the
   * server markup has the default length selected. React does not re-apply mismatched ATTRIBUTES
   * during hydration, so a `useState(() => loadFormMemory())` initializer left `aria-checked` on
   * the wrong length button even though the state was right - the parent's remembered "15 min"
   * silently looked unselected. `useSyncExternalStore` renders the server snapshot during
   * hydration and then re-renders normally with the stored value, which does patch the DOM.
   *
   * `draft` is null until the parent touches something, so the form follows storage until then.
   */
  const remembered = useStoredJson(FORM_KEY, StoryFormMemory, DEFAULT_FORM_MEMORY)
  const [draft, setDraft] = useState<StoryFormState | null>(null)
  const allChildIds = useMemo(() => (children ?? []).map((c) => c.id), [children])
  const form = draft ?? initialFormState(remembered, allChildIds)
  const setForm = useCallback(
    (update: (current: StoryFormState) => StoryFormState) =>
      setDraft((current) => update(current ?? initialFormState(loadFormMemory(), allChildIds))),
    [allChildIds],
  )
  const [showTopicError, setShowTopicError] = useState(false)
  const [stream, dispatch] = useReducer(streamReducer, initialStreamState)
  const router = useRouter()
  const abortRef = useRef<AbortController | null>(null)
  const topicRef = useRef<HTMLInputElement>(null)
  const focusedOnce = useRef(false)

  // ------------------------------------------------------------------ load
  const refreshQuota = useCallback((signal?: AbortSignal) => {
    return fetchQuota(signal)
      .then(setQuota)
      .catch(() => {
        /* the indicator simply stays hidden; it must never block the form */
      })
  }, [])

  /** Only the newest series request may set the line: an older answer must not overwrite it. */
  const seriesRequest = useRef(0)
  const refreshSeries = useCallback((signal?: AbortSignal) => {
    const request = ++seriesRequest.current
    return fetchSeries(signal)
      .then((res) => {
        if (request === seriesRequest.current) setSeries(res.series)
      })
      .catch(() => {
        // Unknown means silent: a line that may be out of date (a story made or deleted
        // elsewhere) is hidden rather than shown with the wrong number or a dead link.
        if (request === seriesRequest.current && !signal?.aborted) setSeries(null)
      })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    // Only ask for what the page does not already have: whatever the server passed in, and
    // topic ideas this browser session has seen in the last few minutes. "Try again" asks
    // for everything, afresh.
    const first = loadAttempt === 0
    if (first && initial?.topics) rememberSuggestedTopics(initial.topics)
    const recalled = first ? recallSuggestedTopics() : null
    Promise.all([
      first && initial?.children
        ? null
        : fetchChildren(controller.signal).then((res) => {
            setChildren(res.children)
            setLoadFailed(false)
          }),
      first && initial?.quota ? null : refreshQuota(controller.signal),
      first && initial?.series ? null : refreshSeries(controller.signal),
      first && initial?.topics
        ? null
        : recalled
          ? Promise.resolve().then(() => setServerTopics(recalled))
          : fetchSuggestedTopics(controller.signal)
            .then((res) => {
              setServerTopics(res.topics)
              rememberSuggestedTopics(res.topics)
            })
            .catch(() => setServerTopics([])),
    ]).catch(() => {
      if (!controller.signal.aborted) setLoadFailed(true)
    })
    return () => controller.abort()
    // `initial` is a server-rendered prop: it does not change after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshQuota, refreshSeries, loadAttempt])

  /**
   * The remembered selection can name a child who has since been removed, so the effective
   * selection is derived rather than corrected in an effect - `form.childIds` stays the parent's
   * stated intent, and this is what we act on.
   */
  const selectedIds = useMemo(
    () => (children ? form.childIds.filter((id) => children.some((c) => c.id === id)) : []),
    [children, form.childIds],
  )

  // Focus the topic field once, and only when there is nothing else to decide first: this is what
  // turns the returning-parent case into zero taps before typing.
  useEffect(() => {
    if (focusedOnce.current || !children || stream.phase !== 'idle') return
    if (selectedIds.length === 0) return
    focusedOnce.current = true
    // A fine pointer means a keyboard is already there; on touch, focus would summon one.
    if (window.matchMedia?.('(pointer: fine)').matches) topicRef.current?.focus({ preventScroll: true })
  }, [children, selectedIds.length, stream.phase])

  // Three ideas on show; "More ideas" pages through every idea there is - ready fact packs
  // first, then the whole evergreen pool - and only then comes round again.
  const ideas = useMemo(
    () => ideaPool({ fromServer: serverTopics, offset: chipOffset }),
    [serverTopics, chipOffset],
  )
  // Which ideas lead depends on today's date as the browser sees it, and `/new` is rendered
  // ahead of time: the ideas appear once hydrated, so server and client markup always agree.
  const chips = useMemo(
    () => (hydrated ? ideasFrom(ideas, chipStart, CHIPS_SHOWN) : []),
    [hydrated, ideas, chipStart],
  )
  const moreIdeas = useCallback(
    () => setChipStart((start) => (ideas.length === 0 ? 0 : (start + CHIPS_SHOWN) % ideas.length)),
    [ideas.length],
  )

  // The quota the server rendered can go stale: a tab left open past the nightly reset, or a
  // page restored from the back/forward cache after a story was made elsewhere. Ask again
  // whenever the page comes back into view. The series line too (issue #163): a story made or
  // deleted in another tab changes its number and its "last time" link.
  useEffect(() => {
    const revalidate = (event: Event) => {
      if (document.visibilityState !== 'visible') return
      void refreshQuota()
      // Not on a first load's own pageshow: the load effect has just asked, and every extra
      // call counts against the per-IP API limit (F11). A tab coming back, or a page restored
      // from the back/forward cache, asks again.
      if (event.type === 'visibilitychange' || (event as PageTransitionEvent).persisted) {
        void refreshSeries()
      }
    }
    document.addEventListener('visibilitychange', revalidate)
    window.addEventListener('pageshow', revalidate)
    return () => {
      document.removeEventListener('visibilitychange', revalidate)
      window.removeEventListener('pageshow', revalidate)
    }
  }, [refreshQuota, refreshSeries])

  // ------------------------------------------------------------------ submit
  /** The form as it will actually be submitted: stated intent minus children that are gone. */
  const effectiveForm = useMemo<StoryFormState>(
    () => ({ ...form, childIds: selectedIds }),
    [form, selectedIds],
  )
  const topicCheck = checkTopic(form.topic)
  const blocker = formBlocker(effectiveForm)
  const quotaLeft = quota ? Math.max(0, quota.limit - quota.used) : null
  // Issue #128: with balances switched on, an empty balance blocks as the daily limit does.
  const noStoriesLeft = quota ? outOfStories(quota) : false
  const quotaBlocked = quotaLeft === 0 || noStoriesLeft || quota?.generation_enabled === false
  // A clock time in the parent's own locale: only the browser knows it, so not before hydration.
  const resetLabel = hydrated ? resetTimeLabel(quota?.resets_at) : null
  const busy = stream.phase === 'connecting' || stream.phase === 'streaming' || stream.phase === 'finishing'

  const submit = useCallback(async () => {
    if (busy) return
    const body = formToBody(effectiveForm)
    if (!body) {
      setShowTopicError(true)
      topicRef.current?.focus()
      return
    }
    setShowTopicError(false)
    // F10 AC: "the form remembers the last-used children and length" - and the feelings too.
    saveFormMemory({
      childIds: effectiveForm.childIds,
      lengthMinutes: effectiveForm.lengthMinutes,
      tones: effectiveForm.tones,
    })

    // Before 'start': nothing here may throw once the page shows it is connecting.
    const generationId = newGenerationId()
    dispatch({ kind: 'start' })
    const sentAt = Date.now()
    const controller = new AbortController()
    abortRef.current = controller

    const started = await startGeneration(body, controller.signal, generationId ?? undefined)
    if (!started.ok || !started.stream) {
      // Pre-stream failure: back to the form with the message and the contents intact.
      dispatch({ kind: 'fail', error: started.error ?? { code: 'generation_failed', message: 'Please try again.', quota_consumed: false, resets_at: null } })
      void refreshQuota()
      return
    }
    // The server accepted the request the moment the stream opened, so a connection lost
    // after this point is not "we couldn't reach StoryTime": the story is still being made
    // on the server and lands in the library (2026-10-08, a phone that gave up mid-wait).
    let finished = false
    try {
      for await (const action of readGenerationEvents(started.stream, controller.signal)) {
        if (action.kind === 'event' && (action.event.type === 'done' || action.event.type === 'error')) finished = true
        dispatch(action)
      }
    } catch {
      /* the connection dropped; handled below */
    }
    if (!finished && !controller.signal.aborted) {
      // Issues #59 and #82: follow the story the server is still writing - the chapters carry
      // on appearing here, and it ends here - instead of sending the parent to a library the
      // story has not reached yet. Reads only: a retry would make a second story.
      dispatch({ kind: 'finishing' })
      const result = !generationId
        ? ({ kind: 'unknown' } as const) // no id to ask by (a browser without crypto)
        : await resumeStory(
        { generationId, sentAt },
        {
          progress: (id, after) => fetchGenerationProgress(id, after, controller.signal),
          apply: (events) => dispatch({ kind: 'replay', events }),
          now: Date.now,
          sleep: visibilityAwareSleep(controller.signal),
          signal: controller.signal,
        },
      )
      if (result.kind === 'saved') router.push(`/stories/${result.storyId}`)
      else if (result.kind === 'not_made') dispatch({ kind: 'fail', error: NOT_FINISHED })
      else if (result.kind === 'unknown') dispatch({ kind: 'fail', error: NOT_KNOWN })
    }
    // A new story can leave a new fact pack ready: next time, ask for the ideas again.
    forgetSuggestedTopics()
    void refreshQuota()
    // Tonight's story is now the series' newest: the line under the heroes moves on with it.
    void refreshSeries()
  }, [busy, effectiveForm, refreshQuota, refreshSeries, router])

  useEffect(() => () => abortRef.current?.abort(), [])

  const backToForm = useCallback(() => {
    abortRef.current?.abort()
    dispatch({ kind: 'reset' })
  }, [])

  // ------------------------------------------------------------------ views
  const selectedChildren = (children ?? []).filter((c) => selectedIds.includes(c.id))
  const readerStory = readerFromStream(stream, {
    childNames: selectedChildren.map((c) => c.first_name),
    tones: form.tones,
  })

  // Waiting for the writer, quietly. The reader takes over the moment the title (`meta`)
  // arrives; until then the moon shows the stage the server has reached.
  const names = selectedChildren.map((c) => c.first_name)
  // No message (issue #82): the page carries on as if nothing happened, because for the parent
  // nothing has - the story keeps coming. Screen readers are told it is still being written.
  const finishingNote =
    stream.phase === 'finishing' ? (
      <p className="sr-only-text" role="status" data-testid="finishing">
        Still writing your story.
      </p>
    ) : null

  if ((stream.phase === 'connecting' || stream.phase === 'streaming' || stream.phase === 'finishing') && !stream.meta) {
    return (
      <main id="main" className="st-main">
        {finishingNote}
        <Waiting
          names={names}
          topicLabel={stream.facts?.topic_label ?? null}
          stage={stream.facts ? 'writing' : 'facts'}
          // Not while finishing: the story is still coming, and the form would start a second.
          onCancel={stream.phase === 'finishing' ? undefined : backToForm}
        />
      </main>
    )
  }

  // Streaming, or finished: the reader takes over the page.
  if (stream.phase === 'streaming' || stream.phase === 'done' || stream.meta) {
    return (
      <main id="main">
        {finishingNote}
        {stream.error && (
          <div className="st-reader-aside">
            <GenerationError error={stream.error} onRetry={() => void submit()} />
            <button type="button" className="btn btn-quiet" onClick={backToForm}>
              Change the topic
            </button>
          </div>
        )}
        <StoryReader
          story={readerStory}
          streaming={stream.phase !== 'done' && stream.phase !== 'error'}
          askReaction={stream.phase === 'done'}
          progress={streamProgress(stream)}
          flagged={stream.quality?.outcome === 'flagged'}
          footer={
            stream.phase === 'done' ? (
              <div className="st-again">
                <h2>Saved to your library</h2>
                <p>You can read it again any night — re-reading is always free.</p>
                <QuotaIndicator quota={quota} />
                {/* Only here, in the finished panel: a book is sent whole or not at all (issue #119). */}
                <SavedActions storyId={readerStory.id ?? null} />
              </div>
            ) : null
          }
        />
      </main>
    )
  }

  const optionsSummary = `${form.tones.map((t) => TONE_LABELS[t]).join(' + ') || 'No feeling chosen'} · ${form.lengthMinutes} min`
  const paused = quota?.generation_enabled === false
  const note = quotaBlocked
    ? paused
      ? 'New stories are paused right now. Everything in your library is still there to read.'
      : noStoriesLeft
        ? quota?.plans_available
          ? (
              <>
                {OUT_OF_STORIES_PLANS_NOTE}{' '}
                {/* Issue #135: the way to more stories, only while plans are on sale. */}
                <a href="/plans" data-testid="see-plans">
                  See plans
                </a>
                {' · '}
                {/* Issue #152: the fairy tales are free and never counted. */}
                <Link href="/fairytales" data-testid="see-fairytales">
                  Fairy tales
                </Link>
              </>
            )
          : OUT_OF_STORIES_NOTE
        : `That's all ${quota?.limit ?? 3} for today${resetLabel ? ` — your next story unlocks at ${resetLabel}` : ''}.`
    : blocker === 'no_children'
      ? 'Pick who the story is about.'
      : blocker === 'no_tone'
        ? 'Pick at least one feeling in Story options.'
        : quota?.credits
          ? `${form.lengthMinutes} min read aloud`
          : `Free for families · ${form.lengthMinutes} min read aloud`
  const sampleA = names[0] ?? 'Milo'
  const sampleB = names.length === 0 ? 'Juno' : names[1]
  const sampleNames = names.length === 0 ? 'Milo & Juno' : joinNames(names)

  return (
    <main id="main" className="st-main">
      <div className="st-home">
        <div className="st-creator">
          <p className="st-eyebrow">Ten minutes. Together.</p>
          <h1 className="st-h1">
            Make the last ten minutes <em>memorable.</em>
          </h1>
          <p className="st-lead">
            A bedtime story where your children are the heroes, and there’s something new to discover.
          </p>

          {loadFailed && (
            <div className="card mt-6 p-4" role="alert">
              <p className="mt-0 mb-3">
                We couldn&rsquo;t load your family details. Nothing is lost — have another go.
              </p>
              {/* A dead form with no way out is the worst version of this failure. */}
              <button type="button" className="btn btn-quiet" onClick={() => setLoadAttempt((n) => n + 1)}>
                Try again
              </button>
            </div>
          )}

          {stream.error && (
            <div className="mt-6">
              <GenerationError error={stream.error} onRetry={quotaBlocked ? undefined : () => void submit()} />
            </div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <HeroesCard
              options={children}
              failed={loadFailed}
              selected={selectedIds}
              series={series === null ? undefined : seriesFor(series, selectedIds)}
              onToggle={(id) => setForm((f) => toggleChild(f, id))}
            />

            <TopicField
              value={form.topic}
              onChange={(topic) => setForm((f) => ({ ...f, topic }))}
              chips={chips}
              onShuffle={moreIdeas}
              message={showTopicError && !topicCheck.ok ? topicCheck.message : null}
              inputRef={topicRef}
            />

            {/* Open by itself when the thing blocking the story is inside it. */}
            <details
              className="st-options"
              open={optionsOpen || blocker === 'no_tone'}
              onToggle={(event) => setOptionsOpen(event.currentTarget.open)}
            >
              {/*
                Laid out like the heroes card above it - a small label, what will be used in the
                story's own type, and "Change" - so it reads as something to tap, not fine print.
              */}
              <summary>
                <span className="st-options-head">
                  <span className="st-label-sm">Story options</span>
                  <span className="st-options-value" data-testid="options-summary">
                    {optionsSummary}
                  </span>
                </span>
                <span className="st-options-summary">
                  <span className="st-options-change">Change</span>
                  <ChevronDown width={16} height={16} className="st-chev" />
                </span>
              </summary>
              <div className="st-options-body">
                <TonePicker selected={form.tones} onToggle={(tone: Tone) => setForm((f) => toggleTone(f, tone))} />
                <LengthPicker
                  value={form.lengthMinutes}
                  onChange={(lengthMinutes: LengthMinutes) => setForm((f) => ({ ...f, lengthMinutes }))}
                />
              </div>
            </details>

            <button
              type="submit"
              className="st-primary st-submit"
              disabled={busy || quotaBlocked || blocker === 'no_children' || blocker === 'no_tone'}
            >
              Make tonight’s book <ArrowRight />
            </button>
            <p className="st-note" aria-live="polite">
              {note}
            </p>
            <div className="st-quota">
              <QuotaIndicator quota={quota} />
            </div>
          </form>
        </div>

        <aside className="st-sample" aria-label="A sample of a bedtime book">
          <p className="st-sample-label">A sample of a bedtime book</p>
          <div className="st-book">
            <p className="st-book-by">A story starring {sampleNames}</p>
            <p className="st-book-title">{sampleNames} and the Moon’s Secret</p>
            <div className="st-ornament" aria-hidden>
              <i />
              <Phase lit={0.28} size={13} />
              <i />
            </div>
            <div className="st-book-prose">
              <p className="st-dropcap">
                {sampleB
                  ? `${sampleA} was pulling the blanket up, chin-high, when ${sampleB} noticed a little silver light on the windowsill.`
                  : `${sampleA} was pulling the blanket up, chin-high, when a little silver light appeared on the windowsill.`}
              </p>
              <p>
                “I think the Moon has left {sampleB ? 'us' : 'me'} a question,” {sampleB ?? sampleA} whispered.
              </p>
            </div>
            <span className="st-book-folio" aria-hidden>
              1
            </span>
          </div>
          <p className="st-sample-caption">Their names. Their curiosity. Your time together.</p>
        </aside>
      </div>
      <PrivacyNote className="st-privacy-note" />
      {below}
    </main>
  )
}

/**
 * The buttons under "Saved to your library". Send to Kindle (issue #119) is among them once
 * the story has an id; what happened to the send comes last, a row of its own under the
 * buttons, so nothing a parent is about to press moves.
 */
function SavedActions({ storyId }: { storyId: string | null }) {
  const kindle = useSendToKindle(storyId ?? '')
  return (
    <div className="st-again-actions">
      <Link href="/library" className="btn btn-quiet no-underline">
        Back to library
      </Link>
      {storyId && (
        <SendToKindleButton state={kindle.state} onSend={() => void kindle.send()} testId="send-to-kindle-end" />
      )}
      {storyId && (
        <Link href={`/stories/${storyId}`} className="st-primary st-primary-inline">
          Open the saved story <ArrowRight />
        </Link>
      )}
      <KindleStatus state={kindle.state} />
    </div>
  )
}
