import {
  FACT_PACK_MAX_FACTS,
  FACT_PACK_MIN_FACTS,
  FACT_PACK_TOKEN_LIMIT,
  FactPack,
  FactPackReview,
  type Confidence,
} from '@/lib/schemas'
import { estimateTokens } from '@/lib/prompts'
import { callModel, type GenerationLogSink } from '@/lib/ai'
import { parseJsonLoose } from '@/lib/ai/callModel'
import { loadPrompt } from '@/lib/prompts'
import { dataBlock } from '@/lib/datablock'

/**
 * Fact-pack review (F5). Two passes, cheap one first:
 *
 *  1. `reviewFactPackDeterministic` - free. Fact count, cited sources, confidence, size, and the
 *     kid_safe/sensitive_notes pairing. Runs on the raw parsed object, before zod, so an
 *     11-fact pack produces the reason code rather than an opaque schema error.
 *  2. `reviewFactPackWithModel` - one Haiku call for the judgement code cannot make:
 *     contradictions, wrong dates, un-hedged legends, vague filler.
 *
 * A deterministic rejection skips the model call entirely, the same economy as F7's gate.
 */

/** Stable reason prefixes. Tests assert on these, not on prose. */
export type FactPackRejectReason =
  | `too_few_facts:${number}`
  | `too_many_facts:${number}`
  | `fact_unknown_source:${string}`
  | `fact_without_confidence:${string}`
  | `duplicate_fact_id:${string}`
  | `pack_too_large:${number}`
  | 'missing_sensitive_notes'
  | 'bad_topic_key'
  | 'no_summary'
  | 'unparseable'

export interface DeterministicReview {
  accept: boolean
  reasons: FactPackRejectReason[]
  /** Set when the object validated against the FactPack schema. */
  pack: FactPack | null
  tokenEstimate: number
}

const CONFIDENCES: readonly string[] = ['high', 'medium', 'legend'] satisfies Confidence[]

/** Works on an unvalidated object: the point is to name what is wrong, not to throw. */
export function reviewFactPackDeterministic(candidate: unknown): DeterministicReview {
  const reasons: FactPackRejectReason[] = []
  const tokenEstimate = estimateTokens(JSON.stringify(candidate ?? null))

  if (!candidate || typeof candidate !== 'object') {
    return { accept: false, reasons: ['unparseable'], pack: null, tokenEstimate }
  }
  const obj = candidate as Record<string, unknown>

  if (typeof obj.topic_key !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(obj.topic_key)) {
    reasons.push('bad_topic_key')
  }
  if (typeof obj.summary !== 'string' || obj.summary.trim() === '') reasons.push('no_summary')

  // Sources are optional (DECISIONS #139); a cited id must still exist.
  const sources = Array.isArray(obj.sources) ? obj.sources : []
  const sourceIds = new Set(
    sources
      .map((s) => (s as Record<string, unknown>)?.id)
      .filter((id): id is string => typeof id === 'string'),
  )

  const facts = Array.isArray(obj.facts) ? obj.facts : []
  if (facts.length < FACT_PACK_MIN_FACTS) reasons.push(`too_few_facts:${facts.length}`)
  if (facts.length > FACT_PACK_MAX_FACTS) reasons.push(`too_many_facts:${facts.length}`)

  const seenIds = new Set<string>()
  let hasUnsafeFact = false
  for (const [index, raw] of facts.entries()) {
    const fact = (raw ?? {}) as Record<string, unknown>
    const id = typeof fact.id === 'string' && fact.id !== '' ? fact.id : `#${index + 1}`
    if (seenIds.has(id)) reasons.push(`duplicate_fact_id:${id}`)
    seenIds.add(id)

    const cited = Array.isArray(fact.source_ids)
      ? fact.source_ids.filter((s): s is string => typeof s === 'string' && s.trim() !== '')
      : []
    for (const sid of cited) {
      if (!sourceIds.has(sid)) reasons.push(`fact_unknown_source:${id}`)
    }

    if (typeof fact.confidence !== 'string' || !CONFIDENCES.includes(fact.confidence)) {
      reasons.push(`fact_without_confidence:${id}`)
    }
    if (fact.kid_safe === false) hasUnsafeFact = true
  }

  const sensitive = typeof obj.sensitive_notes === 'string' ? obj.sensitive_notes.trim() : ''
  if (hasUnsafeFact && sensitive === '') reasons.push('missing_sensitive_notes')

  if (tokenEstimate > FACT_PACK_TOKEN_LIMIT) reasons.push(`pack_too_large:${tokenEstimate}`)

  const parsed = FactPack.safeParse(candidate)
  if (!parsed.success && reasons.length === 0) reasons.push('unparseable')

  return {
    accept: reasons.length === 0,
    reasons,
    pack: parsed.success ? parsed.data : null,
    tokenEstimate,
  }
}

/**
 * Bring an over-budget candidate under FACT_PACK_TOKEN_LIMIT by dropping facts from the END
 * (the prompt asks for most-important-first), never below FACT_PACK_MIN_FACTS, then pruning
 * sources nothing cites any more. Free, and it runs before review.
 *
 * Why salvage rather than reject: a build is ~$0.80 of web-search input, and the model cannot
 * count its own tokens — the first live build landed at 2,092 against 2,000, and rejection
 * threw all of that research away to fix a 5% overshoot. The cap itself is unchanged: a pack
 * that is still over budget at the fact floor is rejected by review exactly as before.
 *
 * Returns the input untouched when it is not a shape this can safely edit.
 */
export function trimFactPackToBudget(candidate: unknown): { candidate: unknown; dropped: number } {
  const size = (c: unknown) => estimateTokens(JSON.stringify(c ?? null))
  if (!candidate || typeof candidate !== 'object' || size(candidate) <= FACT_PACK_TOKEN_LIMIT) {
    return { candidate, dropped: 0 }
  }
  const obj = candidate as Record<string, unknown>
  if (!Array.isArray(obj.facts) || !Array.isArray(obj.sources)) return { candidate, dropped: 0 }

  const facts = [...obj.facts]
  const withFacts = (kept: unknown[]) => {
    const cited = new Set(
      kept.flatMap((f) => {
        const ids = (f as Record<string, unknown>)?.source_ids
        return Array.isArray(ids) ? ids : []
      }),
    )
    const sources = (obj.sources as unknown[]).filter((s) =>
      cited.has((s as Record<string, unknown>)?.id),
    )
    return { ...obj, facts: kept, sources }
  }

  let trimmed = withFacts(facts)
  while (facts.length > FACT_PACK_MIN_FACTS && size(trimmed) > FACT_PACK_TOKEN_LIMIT) {
    facts.pop()
    trimmed = withFacts(facts)
  }
  return { candidate: trimmed, dropped: (obj.facts as unknown[]).length - facts.length }
}

export interface ModelReviewOptions {
  sink?: GenerationLogSink
  factPackId?: string | null
  signal?: AbortSignal
  /** Today, for the review's date line. Defaults to now; tests pass a fixed day. */
  today?: Date
}

/**
 * What the review model is sent (issue #176). The date line is there because the helper model
 * otherwise takes its training date for today: a researched pack about a living person was
 * rejected 4 times out of 4 for "future events presented as fact" - events of 2025 and 2026.
 */
export function factPackReviewMessage(pack: FactPack, today: Date = new Date()): string {
  return `Today's date: ${today.toISOString().slice(0, 10)}\n\n${dataBlock('fact_pack', JSON.stringify(pack))}\n\nReturn the review JSON.`
}

/** The Haiku judgement pass. Only called when the deterministic review accepted. */
export async function reviewFactPackWithModel(
  pack: FactPack,
  opts: ModelReviewOptions = {},
): Promise<FactPackReview> {
  const prompt = loadPrompt('factpack-review')
  const result = await callModel({
    purpose: 'factpack_review',
    role: 'helper',
    system: [{ text: prompt.body }],
    messages: [
      {
        role: 'user',
        content: factPackReviewMessage(pack, opts.today),
      },
    ],
    maxTokens: 1_500,
    schema: FactPackReview,
    factPackId: opts.factPackId ?? null,
    ...(opts.sink ? { sink: opts.sink } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  })

  if (!result.data) {
    // A reason over the schema's 300 characters used to throw the whole review away and
    // reject the pack, whatever the verdict was (issue #176). Trim the reasons and read it
    // again; the verdict and score are never touched.
    const trimmed = withTrimmedReasons(parseJsonLoose(result.text))
    if (trimmed) return trimmed
    // Fail closed: an unreadable review is not an endorsement.
    return {
      accept: false,
      quality_score: 0,
      reasons: ['review output did not validate'],
    }
  }
  return result.data
}

const REVIEW_REASON_MAX = 300

/**
 * A review whose only fault is a reason longer than the schema allows, with those reasons cut
 * to fit. Null for anything else wrong (no verdict, a score out of range, reasons that are
 * not text): that still fails closed.
 */
export function withTrimmedReasons(raw: unknown): FactPackReview | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.reasons) || !obj.reasons.every((r) => typeof r === 'string')) return null
  const reasons = (obj.reasons as string[]).map((r) =>
    // By code point, so a cut never leaves half an emoji (a lone surrogate is not valid jsonb).
    r.length > REVIEW_REASON_MAX ? `${Array.from(r).slice(0, REVIEW_REASON_MAX - 1).join('').slice(0, REVIEW_REASON_MAX - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : r,
  )
  const parsed = FactPackReview.safeParse({ ...obj, reasons })
  return parsed.success ? parsed.data : null
}

/** Both passes. Deterministic first and free; a deterministic failure skips the model. */
export async function reviewFactPack(
  candidate: unknown,
  opts: ModelReviewOptions = {},
): Promise<{ deterministic: DeterministicReview; model: FactPackReview }> {
  const deterministic = reviewFactPackDeterministic(candidate)
  if (!deterministic.accept || !deterministic.pack) {
    return {
      deterministic,
      model: { accept: false, quality_score: 0, reasons: deterministic.reasons },
    }
  }
  const model = await reviewFactPackWithModel(deterministic.pack, opts)
  return { deterministic, model }
}
