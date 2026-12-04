#!/usr/bin/env tsx
import { join } from 'node:path'
import { MeteredLogSink, masterPromptIdFor, modelForRole } from '@/lib/ai'
import { installCliCostLogging } from '@/lib/costs/cli'
import { estimateEvalCost, formatEstimate } from '@/lib/eval/estimate'
import { loadPipeline, type PipelineStoryResult } from '@/lib/eval/pipeline'
import { nextResultPath, RESULTS_DIR, writeResultFile } from '@/lib/eval/results'
import { evalScenarios, scenarioBand, selectScenarios } from '@/lib/eval/scenarios'
import { failingDraftSet, formatSwaps, overBudget, summarizeSwaps, type SwapRecord } from '@/lib/eval/swaps'
import { loadPrompt } from '@/lib/prompts'
import type { FactPack } from '@/lib/schemas'
import { readyFactPackTopics } from '@/lib/topics/factpack'

/**
 * `pnpm eval:swaps` - issue #149. The golden scenarios through the live pipeline, exactly as
 * `pnpm eval` makes them, but never scored: it counts how many stories the parent would have
 * seen replaced after streaming began, and records why each step that tried to save a failing
 * first draft ended as it did. About $2 for 32 stories instead of ~$7.60; LIVE.
 *
 *   --scenarios=a,b      subset by id, or split:train / split:test
 *   --budget=N           approve up to $N (default ceiling $20, CLAUDE.md)
 *   --concurrency=N      stories made at once (default 4)
 *   --label=NAME         a short name for the result and set files
 *   --dry-run            print the plan and the estimate, make no calls
 *
 * Writes eval/results/swaps-[label-]<date>.json, and the first drafts the gate sent back as a
 * review-bench set (eval/review-bench/set-swaps-[label-]<date>.json) for run-revise-bench.ts.
 */

function value(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit?.slice(name.length + 3)
}

async function main(): Promise<void> {
  const costLogging = installCliCostLogging()
  if (!costLogging.persisting) console.warn(`[costs] ${costLogging.reason}`)
  const live = process.env.LIVE_API === '1' || process.env.LIVE_API === 'true'
  const scenarios = selectScenarios(evalScenarios(), value('scenarios') ?? process.env.EVAL_SCENARIOS)
  const writer = modelForRole('writer')
  const estimate = estimateEvalCost({ scenarios, builtTopics: await readyFactPackTopics(), includeCalibration: false, includeJudge: false })
  console.log(formatEstimate(`pnpm eval:swaps (${scenarios.length} scenarios, ${writer}, no judge)`, estimate))
  if (process.argv.includes('--dry-run')) return
  const refusal = live ? overBudget(estimate.total_usd, Number(value('budget') ?? process.env.EVAL_BUDGET_APPROVED_USD ?? '0')) : null
  if (refusal) {
    console.error(refusal)
    process.exitCode = 1
    return
  }

  const pipeline = await loadPipeline()
  const sink = new MeteredLogSink()
  const records: SwapRecord[] = new Array(scenarios.length)
  const drafts: { scenario_id: string; firstDraft: PipelineStoryResult['firstDraft']; factPack: FactPack | null }[] = []
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < scenarios.length) {
      const i = next++
      const scenario = scenarios[i]!
      console.log(`  … generate ${scenario.id}`)
      const base = { scenario_id: scenario.id, band: scenarioBand(scenario) }
      try {
        const g = await pipeline.generate({ scenario, writingModel: writer, sample: 1, sink, storyId: `swaps:${scenario.id}` })
        const f = g.firstDraft ?? null
        records[i] = {
          ...base,
          after_streaming: f?.after_streaming ?? null,
          first_draft_passed: f?.passed ?? null,
          failures: f?.failures ?? [],
          reasons: f?.reasons ?? [],
          rescue: f?.rescue ?? [],
          generation_cost_usd: g.costUsd,
          latency_to_first_chapter_ms: g.latency.toFirstChapterMs,
          latency_total_ms: g.latency.totalMs,
          error: null,
        }
        drafts.push({ scenario_id: scenario.id, firstDraft: f, factPack: (g.factPack as FactPack | null) ?? null })
        console.log(`  … ${scenario.id}: ${f?.after_streaming ?? 'unknown'}`)
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        console.warn(`  … no story for ${scenario.id}: ${reason}`)
        records[i] = {
          ...base,
          after_streaming: null,
          first_draft_passed: null,
          failures: [],
          reasons: [],
          rescue: [],
          generation_cost_usd: 0,
          latency_to_first_chapter_ms: null,
          latency_total_ms: null,
          error: reason.slice(0, 500),
        }
      }
    }
  }
  const concurrency = Math.max(1, Number(value('concurrency') ?? '4'))
  await Promise.all(Array.from({ length: concurrency }, worker))

  const summary = summarizeSwaps(records)
  const label = value('label')
  const prefix = label ? `${label}-` : ''
  const master = loadPrompt(masterPromptIdFor(writer))
  const ranAt = new Date().toISOString()
  const path = writeResultFile(nextResultPath(`swaps-${prefix}`, 'json'), {
    kind: 'swap-bench-run',
    ran_at: ranAt,
    writer_model: writer,
    writer_prompt: { id: master.id, version: master.version },
    estimate_usd: estimate.total_usd,
    summary,
    records,
  })
  const set = failingDraftSet(drafts, {
    created_at: ranAt,
    writer_model: writer,
    writer_prompt: { id: master.id, version: master.version },
    build_cost_usd: summary.generation_cost_usd,
    tag: `swaps-${prefix}${ranAt.slice(0, 10)}`,
  })
  const setPath = writeResultFile(nextResultPath(`set-swaps-${prefix}`, 'json', { dir: join(RESULTS_DIR, '..', 'review-bench') }), set)
  console.log('')
  console.log(formatSwaps(summary))
  console.log(`\nWrote ${path}\nWrote ${setPath} (${set.items.length} failing first drafts)`)
}

main().catch((err: unknown) => {
  console.error(err)
  process.exitCode = 1
})
