import type { FactPack } from '@/lib/schemas'
import type { AfterStreaming } from '@/lib/generate/after-streaming'
import type { RescueEvent } from '@/lib/generate/rescue'
import type { BenchItem, BenchSet } from './review-bench'
import type { FirstDraft } from './pipeline'

/**
 * The swap bench (issue #149). The owner's goal: fewer stories replaced by a rewrite while
 * the parent is already reading them. A judged eval costs ~$7.60 for 32 stories and most of
 * that is the judge, which a swap count does not need; this records, per story, what happened
 * after streaming began and why every step that tried to save a failing draft ended as it did.
 *
 * The causes are grouped from the gate's rewrite reasons, which are prose (CLAUDE.md: codes are
 * the contract). The grouping is for a person reading the report, never for a decision.
 */

export interface SwapRecord {
  scenario_id: string
  band: string
  /** Null when no story was made (`error` says why). */
  after_streaming: AfterStreaming | null
  first_draft_passed: boolean | null
  /** The gate's checks and reasons that sent the first draft back. */
  failures: string[]
  reasons: string[]
  rescue: RescueEvent[]
  generation_cost_usd: number
  latency_to_first_chapter_ms: number | null
  latency_total_ms: number | null
  error: string | null
}

export type SwapCause =
  | 'unusable_output'
  | 'banned_word'
  | 'scary_level'
  | 'big_words'
  | 'facts'
  | 'safety_unlocated'
  | 'guardrail_rule'
  | 'other'

/** Why a first draft was sent back, as cause groups (a draft can have several). */
export function causesOf(failures: readonly string[], reasons: readonly string[]): SwapCause[] {
  const out = new Set<SwapCause>()
  const all = reasons.join('\n')
  if (failures.includes('schema_valid') || /output unusable/.test(all)) out.add('unusable_output')
  if (failures.includes('banned_word') || /banned_word/.test(all)) out.add('banned_word')
  if (/too scary|scary_level/.test(all)) out.add('scary_level')
  if (/big word|big-word|not explained|technical term|unfamiliar|not age-appropriate/i.test(all)) out.add('big_words')
  if (/fact pack|not in the pack|the pack (says|gives)/i.test(all)) out.add('facts')
  const ruleBreach = /GUARDRAILS rule \d+ breached/.test(all)
  if (ruleBreach) out.add('guardrail_rule')
  if (/safe: false/.test(all) && !ruleBreach && !out.has('scary_level')) out.add('safety_unlocated')
  if (out.size === 0 && (failures.length > 0 || reasons.length > 0)) out.add('other')
  return [...out]
}

/** How the in-place fix ended for a story: the last revision round's stop, or why none ran. */
export function rescueEnd(events: readonly RescueEvent[]): string {
  const rounds = events.filter((e) => e.step === 'revise')
  const last = rounds.at(-1)
  if (last && last.step === 'revise') return `revise:${last.stop}`
  const skipped = events.find((e) => e.step === 'revise_skipped' || e.step === 'revise_error')
  if (skipped?.step === 'revise_skipped') return `revise_skipped:${skipped.why}`
  if (skipped?.step === 'revise_error') return 'revise_error'
  const mend = events.filter((e) => e.step === 'mend').at(-1)
  if (mend && mend.step === 'mend' && mend.fixed) return 'mend:fixed'
  const rename = events.filter((e) => e.step === 'rename').at(-1)
  if (rename && rename.step === 'rename' && rename.fixed) return 'rename:fixed'
  return 'none'
}

export interface SwapSummary {
  of: number
  not_run: number
  unchanged: number
  edited: number
  replaced: number
  first_draft_passed: number
  /** Cause groups over every first draft that was sent back. */
  causes_sent_back: Partial<Record<SwapCause, number>>
  /** Cause groups over the replaced stories only: what the in-place fix could not save. */
  causes_replaced: Partial<Record<SwapCause, number>>
  /** How the in-place fix ended, over the replaced stories. */
  rescue_end_replaced: Record<string, number>
  generation_cost_usd: number
  median_first_chapter_ms: number | null
}

function tally<K extends string>(keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {}
  for (const k of keys) out[k] = (out[k] ?? 0) + 1
  return out
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2)
}

export function summarizeSwaps(records: readonly SwapRecord[]): SwapSummary {
  const run = records.filter((r) => r.after_streaming !== null)
  const sentBack = run.filter((r) => r.failures.length > 0 || r.reasons.length > 0)
  const replaced = run.filter((r) => r.after_streaming === 'replaced')
  return {
    of: records.length,
    not_run: records.length - run.length,
    unchanged: run.filter((r) => r.after_streaming === 'unchanged').length,
    edited: run.filter((r) => r.after_streaming === 'edited').length,
    replaced: replaced.length,
    first_draft_passed: run.filter((r) => r.first_draft_passed === true).length,
    causes_sent_back: tally(sentBack.flatMap((r) => causesOf(r.failures, r.reasons))),
    causes_replaced: tally(replaced.flatMap((r) => causesOf(r.failures, r.reasons))),
    rescue_end_replaced: tally(replaced.map((r) => rescueEnd(r.rescue))) as Record<string, number>,
    generation_cost_usd: Math.round(records.reduce((n, r) => n + r.generation_cost_usd, 0) * 1e6) / 1e6,
    median_first_chapter_ms: median(run.flatMap((r) => (r.latency_to_first_chapter_ms === null ? [] : [r.latency_to_first_chapter_ms]))),
  }
}

/**
 * The first drafts the gate sent back, as a review-bench set: `run-revise-bench.ts` replays the
 * same drafts through the mend and the revision, so a change to either is measured on fixed
 * inputs rather than on a fresh (and noisy) batch of stories.
 */
export function failingDraftSet(
  drafts: readonly { scenario_id: string; firstDraft: FirstDraft | null | undefined; factPack: FactPack | null }[],
  meta: { created_at: string; writer_model: string; writer_prompt?: { id: string; version: number }; build_cost_usd: number; tag: string },
): BenchSet {
  const items: BenchItem[] = []
  for (const d of drafts) {
    const f = d.firstDraft
    if (!f || f.passed || !f.story || !f.request || !d.factPack) continue
    if (f.failures.length === 0 && f.reasons.length === 0) continue
    items.push({ id: `${meta.tag}:${d.scenario_id}`, scenario_id: d.scenario_id, story: f.story, request: f.request, fact_pack: d.factPack })
  }
  return {
    kind: 'review-bench-set',
    created_at: meta.created_at,
    writer_model: meta.writer_model,
    ...(meta.writer_prompt ? { writer_prompt: meta.writer_prompt } : {}),
    build_cost_usd: meta.build_cost_usd,
    items,
  }
}

const DEFAULT_BUDGET_CEILING_USD = 20

/** Refuse a live run whose estimate is over the approved ceiling (CLAUDE.md: ~$20 a run). */
export function overBudget(estimateUsd: number, approved: number | undefined): string | null {
  const ceiling = approved && approved > 0 ? approved : DEFAULT_BUDGET_CEILING_USD
  return estimateUsd > ceiling
    ? `Refusing to start: the estimate is $${estimateUsd.toFixed(2)} and the approved ceiling is $${ceiling.toFixed(2)}. ` +
        `Re-run with --budget=<approved amount> once the owner has approved it.`
    : null
}

export function formatSwaps(summary: SwapSummary): string {
  const pct = (n: number) => `${Math.round((n / Math.max(1, summary.of - summary.not_run)) * 100)}%`
  const lines = [
    `Stories: ${summary.of}${summary.not_run ? ` (${summary.not_run} not made)` : ''}`,
    `  unchanged ${summary.unchanged}  edited ${summary.edited}  REPLACED ${summary.replaced} (${pct(summary.replaced)})`,
    `  first drafts untouched: ${summary.first_draft_passed}`,
    `Why first drafts were sent back: ${JSON.stringify(summary.causes_sent_back)}`,
    `Why the replaced ones failed:   ${JSON.stringify(summary.causes_replaced)}`,
    `How the in-place fix ended for the replaced ones: ${JSON.stringify(summary.rescue_end_replaced)}`,
    `Cost (no judge): $${summary.generation_cost_usd.toFixed(2)}` +
      (summary.median_first_chapter_ms === null ? '' : `   first chapter median ${Math.round(summary.median_first_chapter_ms / 1000)} s`),
  ]
  return lines.join('\n')
}
