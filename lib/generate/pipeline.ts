import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseService } from '@/lib/supabase/service'
import { callModel, parseJsonLoose, streamModel, structuredOutputRejected, ModelCallError, ModelRefusalError, getDefaultLogSink, type GenerationLogSink } from '@/lib/ai'
import { serverEnv } from '@/lib/env'
import { parentMessage, type ParentMessageKey } from '@/lib/messages'
import {
  GenerateStoryBody,
  HTTP_STATUS_FOR_ERROR,
  type ContentNotice,
  type LengthMinutes,
  MAX_SCARY_LEVEL,
  type ErrorBody,
  type FactPack,
  type GenerationRequest,
  type FactPackRecord,
  type QualityResult,
  type SseEvent,
  type StoryBible,
  type StoryOutput,
  factCardsFor,
  type StoryStatus,
  storyText,
  storyWordCount,
  targetWords,
  type AgeBand,
  type Chapter,
  STORY_MAX_CHAPTERS,
} from '@/lib/schemas'
import {
  bandForChildren,
  getOrCreateSeries,
  loadBible,
  loadChildProfiles,
  scheduleBibleUpdate,
  UnknownChildrenError,
  type ChildProfile,
} from '@/lib/bible'
import {
  FactPackRejectedError,
  getOrBuildFactPack,
  normalizeTopic,
  TopicNormalizationError,
} from '@/lib/topics'
import { reviewPassed, runQualityGate } from '@/lib/quality'
import { bannedWordsIn, renameLikedBannedWords } from '@/lib/quality/like-renames'
import { requestChild } from '@/lib/children/aids'
import { strongMentions } from '@/lib/quality/aids'
import { charactersTakingPart } from '@/lib/guardrails/output'
import { borrowsCharacter, requestedCharacters } from '@/lib/guardrails/classify'
import { cutViolations, mendStory } from './mend'
import { buildContinuationPrompt, buildPrompt, type BuiltPrompt, type StorySoFar } from './prompt'
import { parseStoryOutput } from './parse'
import { salvageTrueFacts } from './normalize'
import { STORY_OUTPUT_FORMAT } from './output-schema'
import { StoryStreamParser } from './story-stream'
import { REVISE_MIN_CALL_MS, reviseInRounds, reviseStory } from './revise'
import { report } from './rescue'
import { SseChannel } from './sse'
import { resolveGuard, resolveQuota, type GenerationDeps, type QuotaState } from './deps'

/**
 * F6 - the story generation pipeline.
 *
 * Split in two on purpose, because the HTTP contract is split in two
 * (`lib/schemas/api.ts`): everything that can fail BEFORE a byte is written happens in
 * `prepareGeneration` and returns a JSON body with a real status code; everything after the
 * stream opens happens in `runGeneration` and reports failure as an `error` event on a 200.
 *
 * Exactly one writing-model call on the happy path, two at most when the gate asks for a
 * rewrite (F6 AC).
 */

export type GenerationErrorCode = Extract<SseEvent, { type: 'error' }>['code']

export interface PreStreamFailure {
  error: ErrorBody & { code: GenerationErrorCode }
  status: number
}

function failure(
  code: GenerationErrorCode,
  messageKey: ParentMessageKey,
  extra: { message?: string; resets_at?: string | null } = {},
): PreStreamFailure {
  return {
    error: {
      code,
      message: extra.message ?? parentMessage(messageKey),
      quota_consumed: false,
      resets_at: extra.resets_at ?? null,
    },
    status: HTTP_STATUS_FOR_ERROR[code] ?? 500,
  }
}

/**
 * The refusal for a family that may not start a story: the daily limit, with its reset time,
 * or an empty balance of stories (issue #128), which no midnight refills.
 */
function quotaRefusal(quota: QuotaState): PreStreamFailure {
  if (quota.blocked_code === 'out_of_stories') return failure('out_of_stories', 'out_of_stories')
  return failure('quota_exceeded', 'quota_exceeded', { resets_at: quota.resets_at })
}

export interface PreparedGeneration {
  familyId: string
  storyId: string
  seriesId: string
  children: ChildProfile[]
  band: AgeBand
  request: GenerationRequest
  factPack: FactPackRecord | null
  topicInput: string
  topicKey: string
  topicLabel: string
  quota: QuotaState
  bibleVersion: number
  /** What the reader must tell the parent about this story, if anything (issue #27). */
  contentNotice: ContentNotice | null
}

export type PrepareResult =
  | { ok: true; prepared: PreparedGeneration }
  | ({ ok: false } & PreStreamFailure)

/**
 * Everything up to (but not including) the writing-model call. Ordered cheapest-first
 * (GUARDRAILS.md §1.2): free checks, then the quota, then Haiku, then the fact pack.
 */
/**
 * The free checks of `prepareGeneration` (body, kill switch, quota, budget), on their own:
 * no model call, a few milliseconds. The route answers these with a real HTTP status before
 * it opens the stream; `prepareGeneration` runs them again, which costs one quota read.
 */
export async function precheckGeneration(
  familyId: string,
  rawBody: unknown,
  deps: GenerationDeps = {},
): Promise<{ ok: true } | ({ ok: false } & PreStreamFailure)> {
  if (!GenerateStoryBody.safeParse(rawBody).success) {
    return { ok: false, ...failure('invalid_request', 'invalid_request') }
  }
  if (!serverEnv().GENERATION_ENABLED) {
    return { ok: false, ...failure('service_paused', 'service_paused') }
  }
  const quota = await resolveQuota(deps).preflight(familyId)
  if (!quota.generation_enabled) {
    const code: GenerationErrorCode = quota.disabled_reason ?? 'service_paused'
    return { ok: false, ...failure(code, code) }
  }
  if (!quota.allowed) {
    return { ok: false, ...quotaRefusal(quota) }
  }
  return { ok: true }
}

export async function prepareGeneration(
  familyId: string,
  rawBody: unknown,
  deps: GenerationDeps = {},
): Promise<PrepareResult> {
  const db = deps.db ?? supabaseService()
  const sink = deps.sink
  const parsedBody = GenerateStoryBody.safeParse(rawBody)
  if (!parsedBody.success) {
    return { ok: false, ...failure('invalid_request', 'invalid_request') }
  }
  const body = parsedBody.data

  // ---- 1. kill switch (free) ----
  if (!serverEnv().GENERATION_ENABLED) {
    return { ok: false, ...failure('service_paused', 'service_paused') }
  }

  // ---- 2. quota preflight (lane 3), BEFORE the first model call. Consumes nothing. ----
  const quotaService = resolveQuota(deps)
  const quota = await quotaService.preflight(familyId)
  if (!quota.generation_enabled) {
    const code: GenerationErrorCode = quota.disabled_reason ?? 'service_paused'
    return { ok: false, ...failure(code, code) }
  }
  if (!quota.allowed) {
    return { ok: false, ...quotaRefusal(quota) }
  }

  // ---- 3. children ----
  let children: ChildProfile[]
  try {
    children = await loadChildProfiles(familyId, body.child_ids, db)
  } catch (err) {
    if (err instanceof UnknownChildrenError) {
      return { ok: false, ...failure('invalid_request', 'invalid_request') }
    }
    throw err
  }
  const band = bandForChildren(children)
  const youngestAge = Math.min(...children.map((c) => c.age))

  // ---- 4. input guardrails (lane 6: L1 + L2) ----
  const guard = await resolveGuard(deps).check({
    topicInput: body.topic_input,
    children,
    youngestAge,
    familyId,
    ...(sink ? { sink } : {}),
  })
  if (guard.decision === 'refuse') {
    const code: GenerationErrorCode =
      guard.category === 'too_mature_for_band' ? 'too_mature_for_band' : 'topic_refused'
    const messageKey: ParentMessageKey =
      guard.category === 'too_mature_for_band'
        ? 'too_mature_for_band'
        : guard.category === 'off_mission'
          ? 'off_mission'
          : 'topic_refused'
    return {
      ok: false,
      ...failure(code, messageKey, guard.parent_message ? { message: guard.parent_message } : {}),
    }
  }

  // ---- 5. normalize the topic (Haiku, ~$0.0003) ----
  let topicKey: string
  let topicLabel: string
  try {
    const normalized = await normalizeTopic(body.topic_input, {
      familyId,
      ...(sink ? { sink } : {}),
    })
    if (!normalized.is_appropriate_for_children) {
      return { ok: false, ...failure('topic_refused', 'topic_refused') }
    }
    // The L2 classifier's `topic_key_hint` is advisory: the normalizer is the single
    // authority on the key, because the key decides which shared fact pack is reused and two
    // sources of truth for it would fragment the library.
    topicKey = normalized.topic_key
    topicLabel = normalized.topic_label
  } catch (err) {
    // Every failure of this step is a friendly 502 with the quota untouched (F6 AC), not
    // just an unparseable response: a Haiku outage, a rate limit or a refusal must not reach
    // the parent as a 500. Logged so it stays visible rather than swallowed.
    if (!(err instanceof TopicNormalizationError)) {
      console.error('[generate] topic normalization failed:', err)
    }
    return { ok: false, ...failure('generation_failed', 'generation_failed') }
  }

  // ---- 6. fact pack: one build per topic, ever (§1 principle 2) ----
  let factPack: FactPackRecord | null = null
  try {
    const pack = await getOrBuildFactPack(topicKey, topicLabel, {
      db,
      ...(sink ? { sink } : {}),
      ...(deps.factPackBuilder ? { builder: deps.factPackBuilder } : {}),
      ...(deps.factPackReviewer ? { reviewer: deps.factPackReviewer } : {}),
    })
    factPack = pack.record
  } catch (err) {
    // Same reasoning as normalization: a rejected pack, a failed build, a search outage and a
    // lock timeout are all "we could not make a story tonight", free to the parent.
    if (!(err instanceof FactPackRejectedError)) {
      console.error('[generate] fact pack unavailable:', err)
    }
    return { ok: false, ...failure('generation_failed', 'generation_failed') }
  }

  // ---- 7. series and bible ----
  const series = await getOrCreateSeries(familyId, body.child_ids, db)
  const bible = await loadBible(series.id, { db, children, childIds: body.child_ids })

  const target = targetWords({ band, minutes: body.length_minutes })
  const request: GenerationRequest = {
    children: children.map((c) => requestChild(c)),
    age_band: band,
    tones: body.tones,
    length_minutes: body.length_minutes,
    target_words: target,
    topic_label: topicLabel,
    topic_key: topicKey,
    avoid: bible.content.avoid,
    care_notes: guard.decision === 'allow_with_care' ? guard.care_notes : null,
    requested_characters: requestedCharacters(guard),
    rewrite_reasons: [],
  }

  return {
    ok: true,
    prepared: {
      familyId,
      storyId: randomUUID(),
      seriesId: series.id,
      children,
      band,
      request,
      factPack,
      topicInput: body.topic_input,
      topicKey,
      topicLabel,
      quota,
      bibleVersion: bible.version,
      contentNotice: borrowsCharacter(guard) ? 'borrowed_character' : null,
    },
  }
}

/**
 * Attempt 1 failed only on hard-rule breaches - located quotes the mend can act on - and on
 * nothing a full rewrite would be needed for. Decided from the structure of the result, not
 * from the wording of its reasons (CLAUDE.md: reasons are prose, codes are the contract).
 */
export function onlyHardRuleBreaches(result: QualityResult, band: AgeBand): boolean {
  return (
    result.failures.length === 0 &&
    result.hard_violations.length > 0 &&
    (result.review === null || reviewPassed(result.review, band)) &&
    bandSafetyHolds(result, band)
  )
}

/**
 * Whether attempt 1 passed the safety review's band checks - scary level, positive portrayal,
 * a safe ending - the ones the mend/cut ladder cannot fix. Hard-rule breaches are the ladder's.
 * `safety === null` (no reviewer ran) counts as holding: this relies on production deps always
 * setting a safety reviewer and attempt 1 being gated with `reviewDespiteFailures: true`.
 */
export function bandSafetyHolds(result: QualityResult, band: AgeBand): boolean {
  const safety = result.safety
  return safety === null || (safety.scary_level <= MAX_SCARY_LEVEL[band] && safety.positive_portrayal && safety.ending_safe)
}

/**
 * Whether attempt 1 may stand in for a rewrite that never arrived (#72): the band checks hold,
 * and a "not safe" verdict is explained by hard-rule breaches, which the ladder mends or cuts
 * and regates. A "not safe" with no hard breach has nothing for the ladder to fix, so the
 * fallback is never looser than the gate it replaces (#73 review).
 */
export function fallbackSafetyHolds(result: QualityResult, band: AgeBand): boolean {
  const safety = result.safety
  return bandSafetyHolds(result, band) && (safety === null || safety.safe || result.hard_violations.length > 0)
}

/** Attach a saved story's earlier cost rows to it (#104). Never throws: it is bookkeeping. */
async function linkStoryCosts(sink: GenerationLogSink, storyId: string): Promise<void> {
  try {
    await sink.linkStory?.(storyId)
  } catch (err) {
    console.warn(`[costs] linking story ${storyId} to its cost rows failed: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/**
 * Why a rewrite never arrived, as a stable code (issue #72) - or null when the failure is not
 * one to fall back from: a refusal, or a 4xx other than 408/409/429, which is an error of our
 * own (a wrong model id, a prompt too long) and must fail loudly, not ship attempt 1.
 */
export function rewriteLost(err: unknown): string | null {
  if (!(err instanceof ModelCallError)) return null
  const status = err.detail.status
  if (status !== undefined) {
    return status >= 500 || status === 408 || status === 409 || status === 429 ? `rewrite_failed:status_${status}` : null
  }
  if (err.detail.servedBy) return 'rewrite_failed:served_by_other_model'
  if (err.detail.dropped === true) return 'rewrite_failed:dropped'
  if (/deadline: exceeded/.test(err.message)) return 'rewrite_failed:deadline'
  if (/terminated|Connection error/i.test(err.message)) return 'rewrite_failed:dropped'
  return 'rewrite_failed:transport'
}

/**
 * The story a continuation finishes (issue #74): the chapters the parent already has, then the
 * continuation's, under the title the page shows. Its ending, facts and bible suggestions cover
 * the whole story, so they are the continuation's. '' when its reply has no JSON object: the
 * unusable-output path (rung 3) then takes it, as it would a first write's.
 */
export function stitchContinuation(text: string, soFar: StorySoFar): string {
  const rest = parseJsonLoose(text)
  if (typeof rest !== 'object' || rest === null || Array.isArray(rest)) return ''
  const chapters = (rest as { chapters?: unknown }).chapters
  if (!Array.isArray(chapters)) return ''
  // The page's chapters are final: none is repeated, and after the last one none is added.
  const added = soFar.chaptersComplete ? [] : chapters.filter((c) => !repeatsChapter(soFar, c))
  return JSON.stringify({ ...rest, title: soFar.title, subtitle: soFar.subtitle, chapters: [...soFar.chapters, ...added] })
}

/**
 * Whether a continuation's chapter repeats one the page already has - by its heading, or its
 * text when it has one. The prompt forbids it; a writer told to "write the story" still might.
 */
export function repeatsChapter(soFar: StorySoFar, chapter: unknown): boolean {
  const { heading, text } = (chapter ?? {}) as { heading?: unknown; text?: unknown }
  const same = (a: unknown, b: string) => typeof a === 'string' && a.trim() !== '' && a.trim().toLowerCase() === b.trim().toLowerCase()
  return soFar.chapters.some((c) => same(heading, c.heading) || same(text, c.text))
}

/**
 * Below this much time before the request deadline, the ladder cuts instead of mending: the
 * mend, the gate again and possibly a cut's gate. A gate is one thinking quality review run
 * beside the safety review - median ~10 s, p95 ~30 s on the review bench (DECISIONS #201).
 */
export const MEND_MIN_MS = 70_000

/** Time the gate, the mend and the save need after a write: up to three gates (#201). */
export const AFTER_WRITE_MS = 90_000
/**
 * Below this, rung 3 does not start: a 5- or 10-minute story takes 60-90 s to write, plus
 * AFTER_WRITE_MS. A truncated first write usually spent most of the request already.
 * Tied to AFTER_WRITE_MS so the write always keeps its 90 s when that grows (PR #63 review).
 */
export const RETRY_MIN_MS = AFTER_WRITE_MS + 90_000
/** What the gate after a revision is left (issue #85): the revise call stops this much earlier. */
export const REVISE_REGATE_MS = 45_000
/**
 * Below this much time before the deadline, a failing attempt 1 goes straight to the rewrite
 * (issue #85): the revise call (at least REVISE_MIN_CALL_MS) and its gate must leave the
 * rewrite its own RETRY_MIN_MS. The call itself is cut off at that line, too.
 */
export const REVISE_MIN_MS = RETRY_MIN_MS + REVISE_REGATE_MS + REVISE_MIN_CALL_MS
/**
 * How many times a writing call the gateway drops is tried again (issue #72): on 2026-10-19,
 * 12 of 67 writes were cut before any text arrived, and one retry lost three stories. Bounded
 * by time as well - no retry starts with less than RETRY_MIN_MS left - and a dropped rewrite
 * that runs out falls back to attempt 1's story, so this is a ceiling, rarely reached.
 */
export const MAX_DROP_RETRIES = 3

/** One length tier down; the shortest stays where it is. */
export function shorterLength(minutes: LengthMinutes): LengthMinutes {
  return minutes === 15 ? 10 : 5
}

/**
 * A cap, not a cost: only tokens actually generated are billed. The writer thinks before it
 * writes, and the owner's first 1,400-word story used 13,101 output tokens against the old
 * 16,000 cap - so a 15-minute story for an older child could not have finished at all.
 *
 * Raised again on 2026-10-06 (issue #32, rung 0): a 15-minute band-C story hit 32,000 twice
 * in one day - about 6,500 tokens of story under 25,000 of thinking - and the parent got no
 * book. The story itself is bounded (`WRITER_STORY_TOKENS_MAX`); the thinking is adaptive
 * and is not. The cap leaves the longest story more than 50,000 tokens of thinking.
 */
export const WRITER_MAX_TOKENS = 64_000
/**
 * The most tokens a story's JSON can take: the longest target (15 minutes, band D) at the
 * top of its tolerance (≈ 5,700 words), at ~1.6 tokens a word for prose inside JSON, plus
 * headings, True Facts and the bible suggestions. `WRITER_MAX_TOKENS` must leave room for thinking above
 * this; test/unit/writer-call-shape.test.ts holds the two apart.
 */
export const WRITER_STORY_TOKENS_MAX = 12_000

export interface RunGenerationResult {
  storyId: string
  status: StoryStatus | 'discarded'
  story: StoryOutput | null
  quality: QualityResult | null
  wordCount: number
  writeCalls: number
  /** Resolves when the background bible update finishes. Null when no story was saved. */
  bibleUpdate: Promise<unknown> | null
  /** Why `status` is `failed`: the underlying error's message. Never shown to a parent. */
  error?: string
  /**
   * The draft the gate reviewed first, and the request it was written to: what the eval
   * keeps so the quality reviewer can be replayed on it (issue #58). Absent when no draft
   * reached the gate.
   */
  firstGated?: { story: StoryOutput; request: GenerationRequest }
  /**
   * The series bible the story was written to, before this story updated it: what the owner's
   * writer trial keeps so the book can be scored as the eval scores one (issue #132). Only on
   * a saved story.
   */
  bibleAtStart?: StoryBible
  /**
   * Why it was not saved, as a stable code safe to log and store (issue #59): the rules and
   * checks behind a discard, the error class behind a failure. Never free text from an error.
   */
  reason?: string
}

/**
 * One line per finished request (issue #59), so the share of accepted requests that end in a
 * saved story can be read from the platform's logs: `outcome=ready|flagged|discarded|failed`.
 * Topic keys, rule numbers and error classes only - never the parent's words or the story's text.
 */
function logOutcome(
  prepared: PreparedGeneration,
  startedAt: number,
  outcome: StoryStatus | 'discarded',
  writeCalls: number,
  reason?: string,
): void {
  const secs = Math.round((Date.now() - startedAt) / 1000)
  const line =
    `[generate] outcome=${outcome} band=${prepared.band} topic=${prepared.topicKey} ` +
    `secs=${secs} writes=${writeCalls}` +
    (reason ? ` reason=${reason}` : '')
  if (outcome === 'discarded' || outcome === 'failed') console.warn(line)
  else console.info(line)
}

/** A discard's reason: the hard rules that survived the ladder, and any failed checks. */
function discardReason(quality: QualityResult): string {
  const rules = [...new Set(quality.hard_violations.map((v) => v.rule))].sort((a, b) => a - b)
  const checks = [...new Set(quality.failures.map((f) => f.check))]
  return `rules ${rules.join(',') || 'none'}` + (checks.length > 0 ? `; checks ${checks.join(',')}` : '')
}

/**
 * A failure's reason: the error's class, and the HTTP status for a model call. An error's
 * message can quote a database value or the model's output, so it is not used.
 */
function failureReason(err: unknown): string {
  const name = err instanceof Error ? err.name || err.constructor.name : typeof err
  const status = err instanceof ModelCallError && err.detail.status ? ` status=${err.detail.status}` : ''
  return `${name}${status}`
}

/**
 * The streamed half. Emits `meta` as soon as the title is known, chapters as they arrive,
 * then runs the gate, saves, consumes quota and emits `done`.
 */
export async function runGeneration(
  prepared: PreparedGeneration,
  channel: SseChannel,
  deps: GenerationDeps = {},
): Promise<RunGenerationResult> {
  const startedAt = Date.now()
  /** Time left before the platform kills the request; unbounded where there is no deadline. */
  const timeLeft = () => (deps.deadlineMs === undefined ? Number.POSITIVE_INFINITY : deps.deadlineMs - Date.now())
  const db = deps.db ?? supabaseService()
  const sink = deps.sink
  const pack = prepared.factPack?.content ?? null
  let writeCalls = 0
  // Whether any chapter has reached the parent: until one has, a dropped first write can be
  // written again without contradicting the page (issue #52).
  let chapterSent = false
  // What the parent has on the page - the title and each chapter by index - so a write that
  // drops after a chapter was shown is continued from it rather than lost (issue #74).
  let shownTitle: { title: string; subtitle: string | null } | null = null
  const shown: (Chapter & { complete: boolean })[] = []
  // The forced-drop eval only (#74): the first write is cut once this many chapters are whole.
  const forcedDrop = deps.forceDropAfterChapters === undefined ? null : new AbortController()

  // Whether the latest write closed its chapters array: a drop after that needs only the
  // ending and the facts, never another chapter (#74 review).
  let chaptersDone = false

  /**
   * `resume`: what the page already has, when this parser reads a continuation. Its chapters
   * then stream on from where the page stopped, and any it repeats are not shown again.
   */
  const emitMetaAndChapters = (resume: StorySoFar | null = null): StoryStreamParser => {
    // An ending-only continuation starts with every chapter written: if it drops before its
    // empty `chapters` closes, the next one is ending-only too (reviewer agent, #75).
    chaptersDone = resume?.chaptersComplete ?? false
    // Continuation chapters that repeat one the page has, by their index in the reply.
    const repeats = new Set<number>()
    const at = (index: number) => (resume?.chapters.length ?? 0) + index - [...repeats].filter((r) => r < index).length
    return new StoryStreamParser({
      onMeta: ({ title, subtitle }) => {
        // A continuation repeats the title the page already shows; it is not sent again.
        if (resume) return
        shownTitle = { title, subtitle }
        channel.push({
          type: 'meta',
          story_id: prepared.storyId,
          series_id: prepared.seriesId,
          title,
          subtitle,
          age_band: prepared.band,
          target_words: prepared.request.target_words,
          topic_label: prepared.topicLabel,
          content_notice: prepared.contentNotice,
        })
      },
      onChapterStart: (index, heading) => {
        if (resume && (resume.chaptersComplete || repeatsChapter(resume, { heading, text: '' }))) {
          repeats.add(index)
          return
        }
        chapterSent = true
        shown[at(index)] = { heading, text: '', shout_line: null, complete: false }
        // An empty heading is the page's "Still writing…" signal (a cleared chapter), so a
        // chapter the writer left without one is sent with the reader's own fallback.
        channel.push({ type: 'chapter_start', index: at(index), heading: heading || `Chapter ${at(index) + 1}` })
      },
      onChapterDelta: (index, text) => {
        if (repeats.has(index)) return
        const chapter = shown[at(index)]
        if (chapter) chapter.text += text
        channel.push({ type: 'chapter_delta', index: at(index), text })
      },
      onChapterEnd: (index, shoutLine) => {
        if (repeats.has(index)) return
        const chapter = shown[at(index)]
        if (chapter) Object.assign(chapter, { shout_line: shoutLine, complete: true })
        channel.push({ type: 'chapter_end', index: at(index), shout_line: shoutLine })
        if (forcedDrop && shown.filter((c) => c?.complete).length >= (deps.forceDropAfterChapters ?? 0)) {
          forcedDrop.abort()
        }
      },
      onChaptersEnd: () => {
        chaptersDone = true
      },
    })
  }
  /** The title and the chapters that reached the parent whole, in order; null without a title. */
  const storySoFar = (): StorySoFar | null => {
    if (!shownTitle) return null
    const chapters: Chapter[] = []
    for (const c of shown) {
      if (!c?.complete) break
      chapters.push({ heading: c.heading, text: c.text, shout_line: c.shout_line })
    }
    return { ...shownTitle, chapters, chaptersComplete: chaptersDone || chapters.length >= STORY_MAX_CHAPTERS }
  }

  try {
    // Something for the children while the writer thinks: the facts, before any prose.
    const cards = factCardsFor(pack, Math.min(...prepared.children.map((c) => c.age)))
    if (cards) channel.push(cards)

    // ---- attempt 1: the streamed write ----
    let parser = emitMetaAndChapters()
    const bibleAtStart = (await loadBible(prepared.seriesId, { db })).content
    // The request the saved story was written to: `prepared.request`, unless rung 3 below
    // had to retry it one length tier shorter.
    let request: GenerationRequest = prepared.request
    // Issue #132: the master prompt follows the model that writes (`masterPromptIdFor`).
    const writer = deps.writingModel ? { writerModel: deps.writingModel } : {}
    const prompt = buildPrompt({
      request,
      bible: bibleAtStart,
      factPack: pack,
      ...writer,
    })
    writeCalls += 1
    const writeWith = (p: BuiltPrompt, structured: boolean, signal?: AbortSignal, continuation = false) =>
      streamModel({
        purpose: 'write',
        // Its own Understudy workload (#76): a different prompt from the first write.
        ...(continuation ? { variant: 'continuation' as const } : {}),
        role: 'writer',
        ...(deps.writingModel ? { model: deps.writingModel } : {}),
        system: p.system,
        messages: p.messages,
        maxTokens: WRITER_MAX_TOKENS,
        thinking: 'adaptive',
        ...(deps.thinkingDisplay ? { thinkingDisplay: deps.thinkingDisplay } : {}),
        ...(structured ? { outputFormat: STORY_OUTPUT_FORMAT } : {}),
        familyId: prepared.familyId,
        storyId: prepared.storyId,
        ...(sink ? { sink } : {}),
        // Text after we stopped a write - the deadline, the forced-drop eval - never reaches the page.
        onText: (delta) => {
          if (!signal?.aborted) parser.feed(delta)
        },
        ...(signal ? { signal } : {}),
      })
    const write = (structured: boolean, signal?: AbortSignal) => writeWith(prompt, structured, signal)
    let structured = true
    // The forced-drop eval's cut, reported as the gateway's would be. A replayed fixture runs
    // to the end whatever the signal, so a write that finished after the cut counts as cut too.
    const forcedCut = () =>
      new ModelCallError('write stream failed: terminated (forced by the eval)', {
        purpose: 'write', model: deps.writingModel ?? 'writer', attempts: 1, retryable: false, dropped: true,
      })
    const cutIfForced = (s: boolean) =>
      write(s, forcedDrop?.signal).then((result) => {
        if (forcedDrop?.signal.aborted) throw forcedCut()
        return result
      }, (err: unknown) => {
        throw forcedDrop?.signal.aborted ? forcedCut() : err
      })
    const firstWrite = () =>
      cutIfForced(structured).catch((err: unknown) => {
        // A rejected request fails before any text is streamed, so nothing reached the parent.
        if (!structured || !structuredOutputRejected(err)) throw err
        console.warn(`[generate] structured outputs rejected, writing without: ${(err as Error).message}`)
        structured = false
        return cutIfForced(false)
      })
    // Issue #74: once a chapter is showing, a new story would contradict the page. So the
    // chapters that arrived whole stay, the one cut partway is cleared, and the writer is asked
    // for the rest of this same story. Its chapters stream on from where the page stopped.
    const continueFrom = (soFar: StorySoFar, signal?: AbortSignal): ReturnType<typeof write> => {
      shown.length = soFar.chapters.length
      // The chapter cut partway is cleared, or the next one opened, empty: the page shows
      // "Still writing…" there until the rest arrives (the owner's decision, 2026-10-19).
      // Not when every chapter is already showing: only the ending is left to write.
      if (!soFar.chaptersComplete) channel.push({ type: 'chapter_start', index: soFar.chapters.length, heading: '' })
      parser = emitMetaAndChapters(soFar)
      const rest = buildContinuationPrompt({ request, bible: bibleAtStart, factPack: pack, soFar, ...writer })
      return writeWith(rest, structured, signal, true).then((result) => ({ ...result, text: stitchContinuation(result.text, soFar) }))
    }
    // Issue #52: the gateway can cut a stream partway, even seconds in. If no chapter has
    // reached the parent yet, nothing on the page would contradict another write - so it is
    // written again, streamed. Once one has, the rest is written instead (#74). Either way up
    // to MAX_DROP_RETRIES times (#72), and never without time to write, gate and save it.
    const writeAgainAfterDrop = (drops: number) => (err: unknown): ReturnType<typeof write> => {
      const dropped = err instanceof ModelCallError && err.detail.dropped === true
      const left = timeLeft()
      if (!dropped || drops >= MAX_DROP_RETRIES || left < RETRY_MIN_MS) throw err
      // A full-length write can think for minutes, so it is cut off in time for the gate and
      // the save: past the deadline the platform kills the request and the parent gets nothing.
      const signal = deps.deadlineMs === undefined ? undefined : AbortSignal.timeout(left - AFTER_WRITE_MS)
      if (chapterSent) {
        const soFar = storySoFar()
        if (!soFar) throw err
        console.warn(
          `[generate] the write was cut off after ${soFar.chapters.length} whole chapter(s) were sent - writing the rest (${(err as Error).message})`,
        )
        writeCalls += 1
        return continueFrom(soFar, signal).catch(writeAgainAfterDrop(drops + 1))
      }
      console.warn(`[generate] the first write was cut off before any chapter was sent - writing it again (${(err as Error).message})`)
      parser = emitMetaAndChapters()
      writeCalls += 1
      return write(structured, signal).catch(writeAgainAfterDrop(drops + 1))
    }
    const streamed = await firstWrite().catch(writeAgainAfterDrop(0))
    parser.end()

    let parsed = await parseStoryOutput(streamed.text, {
      familyId: prepared.familyId,
      storyId: prepared.storyId,
      ...(sink ? { sink } : {}),
    })
    // Field paths and rule messages only - never story text. Without them a
    // `repair_failed:schema_invalid` in the owner's first real session was undiagnosable:
    // it could equally have been a count, a length cap or a truncated response.
    const unusable = (p: typeof parsed & { ok: false }, stopReason: string | null | undefined, outputTokens: number) =>
      `story output unusable: ${p.reason}; stop_reason=${stopReason ?? 'unknown'}; ` +
      `output_tokens=${outputTokens}; issues: ${p.issues.slice(0, 8).join(' | ')}`

    // Issue #32, rung 3: an unusable first write (cut off, structurally short, unrepairable)
    // is retried once, one length tier shorter - a shorter story fits every cap and fails
    // far less. Not streamed: the client already holds attempt 1's chapters, so the retry
    // arrives in `done`, as a rewrite does. It is the second and last full writing call (a first
    // write cut off by a dropped stream and written again, #52, does not count toward this).
    let retriedShorter: { from: LengthMinutes; to: LengthMinutes; why: string } | null = null
    if (!parsed.ok) {
      const why = unusable(parsed, streamed.stopReason, streamed.usage.output_tokens)
      // Only if there is time to write it, gate it and save it before the request is killed:
      // a retry the platform cuts off sends the parent nothing at all, not even an error.
      const left = timeLeft()
      if (left < RETRY_MIN_MS) {
        throw new GenerationFailed(`${why}; no shorter retry: ${Math.round(left / 1000)} s left before the request deadline`)
      }
      const to = shorterLength(request.length_minutes)
      console.warn(`[generate] ${why} - retrying at ${to} minutes (was ${request.length_minutes})`)
      retriedShorter = { from: request.length_minutes, to, why }
      request = { ...request, length_minutes: to, target_words: targetWords({ band: prepared.band, minutes: to }) }
      const retryPrompt = buildPrompt({ request, bible: bibleAtStart, factPack: pack, ...writer })
      writeCalls += 1
      const retry = (withFormat: boolean) =>
        callModel({
          purpose: 'rewrite',
          // The first-write prompt again, not a rewrite: its own Understudy workload (#76).
          variant: 'shorter',
          role: 'writer',
          ...(deps.writingModel ? { model: deps.writingModel } : {}),
          system: retryPrompt.system,
          messages: retryPrompt.messages,
          maxTokens: WRITER_MAX_TOKENS,
          // Bounded by the time left, less what the gate and the save need after it - measured
          // at the moment of the call (the no-format fallback comes later). A drop is retried
          // like the rewrite's (#72), each attempt capped at the same deadline, so no retry
          // gets the full timeout again.
          timeoutMs: Math.min(600_000, timeLeft() - AFTER_WRITE_MS),
          ...(deps.deadlineMs !== undefined
            ? { deadlineAt: deps.deadlineMs - AFTER_WRITE_MS, minRetryMs: RETRY_MIN_MS - AFTER_WRITE_MS }
            : {}),
          maxDrops: MAX_DROP_RETRIES, maxRetries: MAX_DROP_RETRIES,
          thinking: 'adaptive',
          ...(deps.thinkingDisplay ? { thinkingDisplay: deps.thinkingDisplay } : {}),
          ...(withFormat ? { outputConfig: { format: STORY_OUTPUT_FORMAT } } : {}),
          familyId: prepared.familyId,
          storyId: prepared.storyId,
          ...(sink ? { sink } : {}),
        })
      const retried = await retry(structured).catch((err: unknown) => {
        if (!structured || !structuredOutputRejected(err)) throw err
        if (timeLeft() < RETRY_MIN_MS) throw err
        return retry(false)
      })
      parsed = await parseStoryOutput(retried.text, {
        familyId: prepared.familyId,
        storyId: prepared.storyId,
        ...(sink ? { sink } : {}),
      })
      if (!parsed.ok) {
        throw new GenerationFailed(
          `${why}; the shorter retry too: ${unusable(parsed, retried.stopReason, retried.usage.output_tokens)}`,
        )
      }
    }
    // Free local fixes: metadata slips, then True Facts items that cannot stand.
    const tidy = (draft: typeof parsed & { ok: true }) => {
      const facts = salvageTrueFacts(draft.story, pack)
      return { story: facts.value, notes: [...draft.notes, ...facts.notes] }
    }
    let { story, notes: normalized } = tidy(parsed)
    const firstGated = { story, request }
    if (deps.firstDraftOnly) {
      return { storyId: prepared.storyId, status: 'discarded', story, quality: null, wordCount: storyWordCount(story), writeCalls, bibleUpdate: null, firstGated }
    }

    // ---- the gate ----
    let gate = await runQualityGate({
      story,
      request,
      factPack: pack,
      // After a shorter retry there is no writing call left: the gate's verdict is final,
      // and a breach goes down the mend/cut ladder below.
      attempt: retriedShorter ? 2 : 1,
      // A rewrite follows any failure on attempt 1; brief it fully (DECISIONS #138).
      reviewDespiteFailures: true,
      familyId: prepared.familyId,
      storyId: prepared.storyId,
      ...(sink ? { sink } : {}),
      ...(deps.safetyReviewer ? { safetyReviewer: deps.safetyReviewer } : {}),
      ...(deps.extraBlocklists ? { extraBlocklists: deps.extraBlocklists } : {}),
    })

    // Why attempt 1 was sent back. Saved with the story, and logged for the ones never saved.
    const firstAttempt = retriedShorter
      ? {
          failures: [{ check: 'schema_valid' as const, detail: retriedShorter.why.slice(0, 300) }],
          reasons: [
            retriedShorter.from === retriedShorter.to
              ? `output unusable; retried at ${retriedShorter.to} minutes (already the shortest)`
              : `output unusable; retried ${retriedShorter.from} -> ${retriedShorter.to} minutes`,
          ],
        }
      : gate.needsRewrite
        ? { failures: gate.result.failures, reasons: gate.result.rewrite_reasons }
        : null
    if (firstAttempt) {
      console.warn(
        `[generate] first draft sent back (${prepared.band}, ${prepared.topicKey}): ` +
          firstAttempt.reasons.join(' | ').slice(0, 1200),
      )
    }

    // Issue #32: the delivery ladder. Rung 1 mends the sentences that broke a hard rule
    // (one helper call, seconds) and re-runs the gate; rung 2 cuts them (free). What is
    // tallied here is saved with the story as `quality.mended`.
    const mended = { edits: 0, cut: 0, rules: new Set<number>() }
    // The whole gate again on text the ladder changed - the safety review included, even
    // when a deterministic check fails, because the mend model wrote that text for a story
    // that had already breached a rule.
    const regate = (attempt: 1 | 2, request: GenerationRequest) =>
      runQualityGate({
        story,
        request,
        factPack: pack,
        attempt,
        reviewDespiteFailures: true,
        familyId: prepared.familyId,
        storyId: prepared.storyId,
        ...(sink ? { sink } : {}),
        ...(deps.safetyReviewer ? { safetyReviewer: deps.safetyReviewer } : {}),
        ...(deps.extraBlocklists ? { extraBlocklists: deps.extraBlocklists } : {}),
      })
    const mend = async (attempt: 1 | 2, request: GenerationRequest): Promise<boolean> => {
      // A mend is two or three helper calls (the edit, the reviews again). Near the request
      // deadline it is skipped: the cut below is free, and a function the platform kills
      // sends the parent nothing.
      if (deps.deadlineMs !== undefined && deps.deadlineMs - Date.now() < MEND_MIN_MS) {
        report(deps.onRescue, { step: 'mend_skipped', attempt, why: 'deadline' })
        return false
      }
      const violations = gate.result.hard_violations
      const result = await mendStory(story, violations, {
        familyId: prepared.familyId,
        storyId: prepared.storyId,
        ...(sink ? { sink } : {}),
      })
      const rules = [...new Set(violations.map((v) => v.rule))]
      if (result.edits === 0) {
        report(deps.onRescue, { step: 'mend', attempt, rules, edits: 0, fixed: false })
        return false
      }
      for (const v of violations) mended.rules.add(v.rule)
      mended.edits += result.edits
      story = result.story
      gate = await regate(attempt, request)
      report(deps.onRescue, { step: 'mend', attempt, rules, edits: result.edits, fixed: !gate.needsRewrite })
      return true
    }

    // Issue #149 (owner's decision, 2026-12-03): a banned word that comes from a child's like
    // ("water pistols" -> "his pistol") is renamed everywhere in the story, never allowed, and
    // the whole gate runs again. Free; what it leaves goes on down the ladder as before.
    const renameLiked = async (attempt: 1 | 2, request: GenerationRequest): Promise<void> => {
      const banned = bannedWordsIn(gate.result.failures)
      if (banned.length === 0) return
      const likes = request.children.flatMap((c) => c.likes)
      const result = renameLikedBannedWords(story, banned, likes)
      if (result.renamed.length === 0) return
      story = result.story
      gate = await regate(attempt, request)
      const fixed = attempt === 1 ? !gate.needsRewrite : gate.result.outcome === 'pass'
      report(deps.onRescue, { step: 'rename', attempt, words: result.renamed, replacements: result.replacements, fixed })
      console.info(`[generate] renamed ${result.renamed.join(', ')} from a child's like (${result.replacements} place(s))`)
    }
    if (gate.needsRewrite) await renameLiked(1, request)

    // Rung 1 in place of the full rewrite: when the only thing wrong with attempt 1 is a
    // hard-rule breach, ten seconds of mending beats two minutes of rewriting. Regated as
    // attempt 1, so if the mend did not clear it the full rewrite still follows, briefed
    // with whatever survived.
    if (gate.needsRewrite && onlyHardRuleBreaches(gate.result, prepared.band)) {
      const fixed = await mend(1, request)
      if (fixed && !gate.needsRewrite) {
        console.info(`[generate] mended attempt 1 in place of a rewrite (${[...mended.rules].join(', ')})`)
      }
    }

    // Issue #85: the parent has been reading attempt 1 as it streamed, and a full rewrite
    // replaces it - title, chapters and all. So first the sentences that failed are edited in
    // place and the whole gate runs again, as attempt 1. Only a story that still fails goes
    // to the rewrite, exactly as it would have: story and verdict are put back first. Not after
    // a shorter retry (no writing call is left), and not near the deadline, where the rewrite
    // still needs its time.
    if (gate.needsRewrite && !retriedShorter) {
      const before = { story, gate }
      try {
        const revised = await reviseInRounds(story, gate, {
          revise: (s, result) =>
            reviseStory(s, result, request, pack, {
              ...(deps.writingModel ? { model: deps.writingModel } : {}),
              familyId: prepared.familyId,
              storyId: prepared.storyId,
              ...(sink ? { sink } : {}),
              ...(deps.deadlineMs !== undefined ? { deadlineAt: deps.deadlineMs - RETRY_MIN_MS - REVISE_REGATE_MS } : {}),
            }),
          regate: (s) => {
            story = s
            return regate(1, request)
          },
          canStart: () => deps.deadlineMs === undefined || deps.deadlineMs - Date.now() >= REVISE_MIN_MS,
          onRound: (round) => report(deps.onRescue, { step: 'revise', ...round }),
        })
        if (revised.passed) {
          // Not counted in quality.mended: that is the hard-rule ladder's record (#32).
          ;({ story, gate } = revised)
          console.info(`[generate] revised attempt 1 in place of a rewrite (${revised.edits} edit(s) in ${revised.rounds} round(s), ${revised.changedChars} characters)`)
        } else {
          ;({ story, gate } = before)
        }
      } catch (err) {
        // The revision is an optimisation: any failure leaves the rewrite path as it was.
        ;({ story, gate } = before)
        report(deps.onRescue, { step: 'revise_error', message: (err as Error).message.slice(0, 300) })
        console.warn(`[generate] the in-place revision failed - rewriting instead: ${(err as Error).message}`)
      }
    } else if (gate.needsRewrite && retriedShorter) {
      report(deps.onRescue, { step: 'revise_skipped', why: 'shorter_retry' })
    }

    // ---- at most one rewrite (F6 AC: two full writing calls; a dropped first write retried
    // under #52 can make it three calls, the cut one billed only for what it streamed) ----
    if (gate.needsRewrite) {
      report(deps.onRescue, { step: 'rewrite', reasons: gate.result.rewrite_reasons })
      const rewriteRequest: GenerationRequest = {
        ...request,
        rewrite_reasons: gate.result.rewrite_reasons,
      }
      const rewritePrompt = buildPrompt({
        request: rewriteRequest,
        bible: (await loadBible(prepared.seriesId, { db })).content,
        factPack: pack,
        ...writer,
      })
      writeCalls += 1
      // Not streamed: the client has already received attempt 1's chapters, and replaying
      // the same indices would corrupt its concatenation. The rewrite arrives in `done`.
      const rewrite = (withFormat: boolean) =>
        callModel({
          purpose: 'rewrite',
          role: 'writer',
          ...(deps.writingModel ? { model: deps.writingModel } : {}),
          system: rewritePrompt.system,
          messages: rewritePrompt.messages,
          maxTokens: WRITER_MAX_TOKENS,
          // Over 300s so callModel streams it: the SDK refuses a non-streaming request this
          // large, and the deadline still bounds the whole call.
          timeoutMs: 600_000,
          // Issue #50: a stream the gateway drops is tried once more, but only with rung 3's
          // RETRY_MIN_MS left before the request deadline, and never past the gate and save.
          ...(deps.deadlineMs !== undefined
            ? { deadlineAt: deps.deadlineMs - AFTER_WRITE_MS, minRetryMs: RETRY_MIN_MS - AFTER_WRITE_MS }
            : {}),
          // Issue #72: retried while time allows; if every attempt drops, attempt 1's story
          // is still here to fall back on (below).
          maxDrops: MAX_DROP_RETRIES, maxRetries: MAX_DROP_RETRIES,
          thinking: 'adaptive',
          ...(deps.thinkingDisplay ? { thinkingDisplay: deps.thinkingDisplay } : {}),
          ...(withFormat ? { outputConfig: { format: STORY_OUTPUT_FORMAT } } : {}),
          familyId: prepared.familyId,
          storyId: prepared.storyId,
          ...(sink ? { sink } : {}),
        })
      // Issue #72: a rewrite that never arrives - dropped on every attempt, a transport
      // failure, our own deadline - is no reason to throw away the story already written. It
      // takes the same path as an unusable rewrite below, but only when attempt 1 passed the
      // safety review's band checks: a story sent back as too scary for its band, or with an
      // unsafe ending, is not delivered on a lost connection. A refusal, or an error of our
      // own making (a 4xx: a wrong model id, a prompt too long), still fails the request.
      const rewritten = await rewrite(structured)
        .catch((err: unknown) => {
          if (!structured || !structuredOutputRejected(err)) throw err
          return rewrite(false)
        })
        .catch((err: unknown) => {
          const lost = rewriteLost(err)
          if (!lost || !fallbackSafetyHolds(gate.result, prepared.band)) throw err
          console.warn(`[generate] the rewrite never arrived (${lost}) - keeping attempt 1: ${(err as Error).message}`)
          return lost
        })
      parsed =
        typeof rewritten !== 'string'
          ? await parseStoryOutput(rewritten.text, {
              familyId: prepared.familyId,
              storyId: prepared.storyId,
              ...(sink ? { sink } : {}),
            })
          : { ok: false, reason: rewritten, issues: [] }
      if (parsed.ok) {
        ;({ story, notes: normalized } = tidy(parsed))
        // The rewrite replaced the text: whatever the in-place mend did is not in it.
        mended.edits = 0
        mended.rules.clear()
        gate = await runQualityGate({
          story,
          request: rewriteRequest,
          factPack: pack,
          attempt: 2,
          familyId: prepared.familyId,
          storyId: prepared.storyId,
          ...(sink ? { sink } : {}),
          ...(deps.safetyReviewer ? { safetyReviewer: deps.safetyReviewer } : {}),
          ...(deps.extraBlocklists ? { extraBlocklists: deps.extraBlocklists } : {}),
        })
      } else {
        // Keep attempt 1's story rather than show the parent nothing - the rewrite was unusable
        // or never arrived (#72). If it still holds a hard-rule breach it goes down the ladder
        // below (mend, cut) like any second breach, instead of shipping flagged with the
        // breach in it.
        const breached = gate.result.hard_violations.length > 0
        gate = {
          ...gate,
          result: {
            ...gate.result,
            outcome: breached ? 'discarded' : 'flagged',
            attempt: 2,
            rewrite_reasons: [
              ...gate.result.rewrite_reasons,
              `rewrite output unusable: ${parsed.reason}`,
            ],
          },
          status: breached ? 'failed' : 'flagged',
          needsRewrite: false,
        }
      }
    }

    // Issue #149: the rewrite can bring the liked word back; it is renamed the same way. Not
    // when the rewrite fell back to attempt 1 (#72): regating would erase the fallback record
    // ("rewrite output unusable") the saved result and the after-streaming count rely on.
    const fellBack = gate.result.rewrite_reasons.some((r) => r.startsWith('rewrite output unusable'))
    if (gate.result.attempt === 2 && gate.result.outcome !== 'pass' && !fellBack) await renameLiked(2, request)

    // Issue #32: before a discard, mend (rung 1) and then cut (rung 2). A cut counts only
    // when every hard violation was placed and removed, and what it leaves goes through
    // the whole gate again; a breach that survives both is the one discard left.
    if (gate.result.outcome === 'discarded') {
      const ladderRequest: GenerationRequest = { ...request, rewrite_reasons: gate.result.rewrite_reasons }
      await mend(2, ladderRequest)
      if (gate.result.outcome === 'discarded') {
        const violations = gate.result.hard_violations
        const cut = cutViolations(story, violations)
        if (cut.complete) {
          const before = story
          story = cut.story
          gate = await regate(2, ladderRequest)
          if (gate.result.outcome === 'discarded') {
            story = before // nothing shipped from the cut; the record describes the discard
          } else {
            for (const v of violations) mended.rules.add(v.rule)
            mended.cut += cut.cut
            // A story that lost a sentence is shown with the "second look" banner, however
            // clean the gate now finds it.
            if (gate.result.outcome === 'pass') {
              gate = { ...gate, result: { ...gate.result, outcome: 'flagged' }, status: 'flagged' }
            }
          }
        }
      }
    }

    if (firstAttempt) gate.result.first_attempt = firstAttempt
    if (normalized.length > 0) {
      gate.result.normalized = normalized
      console.info(`[generate] fixed locally, no model call: ${normalized.join(' | ')}`)
    }
    // Recorded only for a story that ships: the record describes the text the parent reads.
    if (gate.result.outcome !== 'discarded' && (mended.edits > 0 || mended.cut > 0)) {
      gate.result.mended = { edits: mended.edits, cut: mended.cut, rules: [...mended.rules].sort((a, b) => a - b) }
      console.info(`[generate] mended: ${mended.edits} sentence(s) rewritten, ${mended.cut} cut (rules ${[...mended.rules].join(', ')})`)
    }

    // GUARDRAILS.md §4.1: a breach that survived the mend and the cut is discarded, quota untouched.
    if (gate.result.outcome === 'discarded') {
      channel.push({
        type: 'error',
        code: 'generation_failed',
        message: parentMessage('generation_failed'),
        quota_consumed: false,
        resets_at: null,
      })
      const reason = discardReason(gate.result)
      logOutcome(prepared, startedAt, 'discarded', writeCalls, reason)
      return {
        storyId: prepared.storyId,
        status: 'discarded',
        reason,
        story,
        quality: gate.result,
        wordCount: gate.result.word_count,
        writeCalls,
        bibleUpdate: null,
        firstGated,
      }
    }

    // ---- save ----
    const wordCount = storyWordCount(story)
    const status: StoryStatus = gate.status === 'ready' ? 'ready' : 'flagged'
    // Asked for, or simply in the story (rule 7 retired 2026-10-08): either way the
    // parent is told the character belongs to someone else.
    const contentNotice =
      prepared.contentNotice ?? (charactersTakingPart(storyText(story), prepared.children.map((c) => c.first_name)).length > 0 ? 'borrowed_character' : null)

    const { error: insertError } = await db.from('stories').insert({
      id: prepared.storyId,
      family_id: prepared.familyId,
      series_id: prepared.seriesId,
      topic_input: prepared.topicInput,
      topic_key: prepared.topicKey,
      fact_pack_id: prepared.factPack?.id ?? null,
      tones: prepared.request.tones,
      // The length actually written: shorter than asked when rung 3 retried it.
      length_minutes: request.length_minutes,
      age_band: prepared.band,
      title: story.title,
      content: story,
      word_count: wordCount,
      quality: gate.result,
      status,
      content_notice: contentNotice,
    })
    if (insertError) throw new GenerationFailed(`saving the story failed: ${insertError.message}`)

    // F8 AC: quota is consumed ONLY after a successful stories insert. This line and the
    // `preflight` in prepareGeneration are the whole enforcement - lane 3 cannot check it.
    const quotaAfter = await resolveQuota(deps).consumeQuota(prepared.familyId)

    // A character nobody asked for is only known now. A second `meta` replaces the first in
    // the reader, so the notice shows before the parent reaches the end, not after a reload.
    if (contentNotice !== prepared.contentNotice) {
      channel.push({
        type: 'meta',
        story_id: prepared.storyId,
        series_id: prepared.seriesId,
        title: story.title,
        subtitle: story.subtitle,
        age_band: prepared.band,
        target_words: prepared.request.target_words,
        topic_label: prepared.topicLabel,
        content_notice: contentNotice,
      })
    }

    channel.push({
      type: 'done',
      story_id: prepared.storyId,
      story,
      quality: gate.result,
      word_count: wordCount,
      quota: { used: quotaAfter.used, limit: quotaAfter.limit },
    })

    // The calls above were logged before the story row existed, so their story link waited
    // (#104). Bookkeeping only: after `done`, and a failure here never touches the story.
    const linked = linkStoryCosts(sink ?? getDefaultLogSink(), prepared.storyId)

    // Background bible update (F4 AC), started after `done` so the parent never waits on it.
    const bibleUpdate = scheduleBibleUpdate(prepared.seriesId, story, {
      db,
      ...(sink ? { sink } : {}),
      familyId: prepared.familyId,
      storyId: prepared.storyId,
      topic: prepared.topicLabel,
      tones: prepared.request.tones,
      excludeCharacters: prepared.request.requested_characters,
      excludeAidWords: prepared.request.children.flatMap((c) => strongMentions(c)),
      // `deps.now` exists so a test can pin this date: it goes into the bible-update prompt,
      // and a prompt that changes at midnight cannot be replayed from a fixture.
      date: (deps.now?.() ?? new Date()).toISOString().slice(0, 10),
    })

    logOutcome(prepared, startedAt, status, writeCalls)
    return {
      storyId: prepared.storyId,
      status,
      story,
      quality: gate.result,
      wordCount,
      writeCalls,
      // The route waits on this after the response; the cost links ride along with it.
      bibleUpdate: Promise.all([linked, bibleUpdate]),
      firstGated,
      bibleAtStart,
    }
  } catch (err) {
    const message = parentMessage('generation_failed')
    const body: ErrorBody & { code: GenerationErrorCode } = {
      code: 'generation_failed',
      message,
      quota_consumed: false,
      resets_at: null,
    }
    // The route opens the stream before the run starts (2026-10-08), so there is always a
    // committed 200 to report on: an `error` event, which the page shows with a retry.
    channel.push({ type: 'error', ...body })
    if (err instanceof ModelRefusalError || err instanceof GenerationFailed) {
      console.error(`[generate] ${err.message}`)
    } else {
      console.error('[generate] unexpected failure:', err)
    }
    const reason = failureReason(err)
    logOutcome(prepared, startedAt, 'failed', writeCalls, reason)
    return {
      reason,
      storyId: prepared.storyId,
      status: 'failed',
      story: null,
      quality: null,
      wordCount: 0,
      writeCalls,
      bibleUpdate: null,
      // The status travels with the message so a caller can tell an outage from a bad draft.
      error:
        (err instanceof ModelCallError && err.detail.status ? `status=${err.detail.status} ` : '') +
        (err instanceof Error ? err.message : String(err)),
    }
  } finally {
    channel.close()
  }
}

export class GenerationFailed extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GenerationFailed'
  }
}

/** The fact-pack content the gate and the prompt share, for tests and eval. */
export function packContent(record: FactPackRecord | null): FactPack | null {
  return record?.content ?? null
}

export type { SupabaseClient }
