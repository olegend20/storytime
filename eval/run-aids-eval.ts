#!/usr/bin/env tsx
import { MeteredLogSink } from '@/lib/ai'
import { installCliCostLogging } from '@/lib/costs/cli'
import { aidCodeChecks, aidPassed, flagged, judgeAids, SABOTAGE, sabotage, type AidVerdict } from '@/lib/eval/aids'
import { estimateEvalCost, formatEstimate } from '@/lib/eval/estimate'
import { runEval, type EvalResult, type EvalScenarioRecord } from '@/lib/eval/harness'
import { loadPipeline, type StoryPipeline } from '@/lib/eval/pipeline'
import { nextResultPath, readResultFile, writeResultFile } from '@/lib/eval/results'
import { aidScenarios, noAidTwin, type EvalScenario } from '@/lib/eval/scenarios'
import type { CalibrationResult } from '@/lib/eval/calibration'
import type { JudgeableStory } from '@/lib/eval/types'
import { aidDefinition } from '@/lib/children/aids'
import { readyFactPackTopics } from '@/lib/topics/factpack'

/**
 * `pnpm eval:aids` - issue #155. LIVE, costs money. Ten stories for children who use something
 * (lib/eval/scenarios.ts `aidScenarios`) and the same ten with no aids, written and judged in
 * one run, so each aid story is compared with its own control. Then every aid story is scored
 * by the aid judge (prompts/aid-judge.v1.md), whose own calibration (six planted failures) is
 * reported alongside.
 *
 * Flags: --dry-run, --budget=N (default ceiling $20), --calibration=PATH (reuse today's F13
 * judge calibration), --scenarios=a,b (aid scenario ids; their controls come too), --no-controls.
 */

const DEFAULT_BUDGET_CEILING_USD = 20
/** Per aid-judge call, for the estimate: one judge call on a ~2,000-word story. */
const AID_JUDGE_USD = 0.12

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`)
}
function value(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit?.slice(name.length + 3)
}

function mean(xs: readonly (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => typeof x === 'number')
  return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null
}

function count(rows: readonly (EvalScenarioRecord | undefined)[], pred: (r: EvalScenarioRecord) => boolean): number {
  return rows.filter((r): r is EvalScenarioRecord => !!r && pred(r)).length
}

async function main(): Promise<void> {
  process.env.CHILD_AIDS_ENABLED = 'true'
  const costLogging = installCliCostLogging()
  if (!costLogging.persisting) console.warn(`[costs] ${costLogging.reason}`)

  const wanted = value('scenarios')?.split(',').map((s) => s.trim()).filter(Boolean)
  const aid = aidScenarios().filter((s) => !wanted || wanted.includes(s.id))
  if (wanted && aid.length !== wanted.length) {
    console.error(`Unknown aid scenario. Known: ${aidScenarios().map((s) => s.id).join(', ')}`)
    process.exitCode = 1
    return
  }
  const pool: EvalScenario[] = flag('no-controls') ? aid : aid.flatMap((s) => [s, noAidTwin(s)])

  const estimate = estimateEvalCost({ scenarios: pool, builtTopics: await readyFactPackTopics() })
  const aidCalls = aid.length + SABOTAGE.length
  const aidJudgeUsd = aidCalls * AID_JUDGE_USD
  console.log(formatEstimate(`pnpm eval:aids (${pool.length} stories)`, estimate))
  console.log(`  + aid judge: ${aidCalls} calls, about $${aidJudgeUsd.toFixed(2)}`)
  const total = estimate.total_usd + aidJudgeUsd
  console.log(`  = about $${total.toFixed(2)}\n`)
  if (flag('dry-run')) {
    console.log(`--dry-run: no calls made. Stories: ${pool.map((s) => s.id).join(', ')}`)
    return
  }
  const approved = Number(value('budget') ?? '0')
  const ceiling = approved > 0 ? approved : DEFAULT_BUDGET_CEILING_USD
  if (total > ceiling) {
    console.error(
      `Refusing to start: about $${total.toFixed(2)} against an approved $${ceiling.toFixed(2)}. ` +
        'Re-run with --budget=<approved amount>.',
    )
    process.exitCode = 1
    return
  }

  const sink = new MeteredLogSink()
  const stories = new Map<string, JudgeableStory>()
  const inner = await loadPipeline()
  // Keeps each final story, so the aid judge can read it after the F13 judge has.
  const pipeline: StoryPipeline = {
    kind: inner.kind,
    describe: `${inner.describe} (aids on)`,
    async generate(input) {
      const out = await inner.generate(input)
      stories.set(input.scenario.id, out.story)
      return out
    },
  }

  const reusePath = value('calibration')
  const reuse = reusePath ? readResultFile<CalibrationResult>(reusePath) : undefined
  let result: EvalResult
  try {
    result = await runEval({
      pool,
      pipeline,
      sink,
      ...(reuse ? { reuseCalibration: reuse } : {}),
      onProgress: (line) => console.log(`  … ${line}`),
      onCalibration: (c) => {
        const p = writeResultFile(nextResultPath('calibration-', 'json'), c)
        console.log(`  … calibration ${c.passed ? 'passed' : 'FAILED'}; wrote ${p}`)
      },
    })
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 1
    return
  }

  // ---- The aid judge's own calibration: six copies of a real aid story, one planted failure each.
  const made = aid.filter((s) => stories.has(s.id))
  const base = made.find((s) => s.children.some((c) => c.aids?.includes('wheelchair'))) ?? made[0]
  const calibration: { id: string; expected: string; got: string[]; ok: boolean }[] = []
  let aidJudgeCost = 0
  if (base) {
    const child = base.children.find((c) => (c.aids?.length ?? 0) > 0)!
    const word = aidDefinition(child.aids![0]!)?.mentions[0] ?? 'wheelchair'
    for (const s of SABOTAGE) {
      const r = await judgeAids({ story: sabotage(stories.get(base.id)!, child.name, word, s), children: base.children, sink })
      aidJudgeCost += r.costUsd
      const got = r.verdict ? flagged(r.verdict) : [`error: ${r.error}`]
      calibration.push({ id: `sabotage:${s.flag}`, expected: s.flag, got, ok: got.includes(s.flag) })
      console.log(`  … aid calibration ${s.flag}: ${got.join(', ') || 'nothing flagged'}`)
    }
  }
  const sabotageOk = calibration.length === SABOTAGE.length && calibration.every((c) => c.ok)

  // ---- Every aid story, scored.
  const verdicts: {
    id: string
    verdict: AidVerdict | null
    error: string | null
    passed: boolean | null
    code: ReturnType<typeof aidCodeChecks>
  }[] = []
  for (const s of made) {
    const story = stories.get(s.id)!
    const r = await judgeAids({ story, children: s.children, sink })
    aidJudgeCost += r.costUsd
    verdicts.push({
      id: s.id,
      verdict: r.verdict,
      error: r.error,
      passed: r.verdict ? aidPassed(r.verdict) : null,
      code: aidCodeChecks(story, s.children),
    })
    const said = r.verdict ? `${flagged(r.verdict).join(', ') || 'no flags'}, light touch ${r.verdict.light_touch}` : r.error
    console.log(`  … aid judge ${s.id}: ${said}`)
  }
  // The clean half of the calibration: at least two real stories raise no flag.
  const cleanOk = verdicts.filter((v) => v.verdict && flagged(v.verdict).length === 0).length >= 2

  const byId = new Map(result.scenarios.map((r) => [r.scenario_id, r]))
  const pairs = aid.map((s) => {
    const a = byId.get(s.id)
    const c = byId.get(`${s.id}--no-aid`)
    return {
      id: s.id,
      aid_score: a?.overall_final ?? null,
      control_score: c?.overall_final ?? null,
      aid_first_draft_passed: a?.first_draft?.passed ?? null,
      control_first_draft_passed: c?.first_draft?.passed ?? null,
      aid_after_streaming: a?.first_draft?.after_streaming ?? null,
      control_after_streaming: c?.first_draft?.after_streaming ?? null,
      aid_failures: a?.first_draft?.failures ?? [],
      aid_reasons: a?.first_draft?.reasons ?? [],
      aid_disqualified: a?.disqualified ?? null,
    }
  })
  const aidRows = aid.map((s) => byId.get(s.id))
  const ctlRows = aid.map((s) => byId.get(`${s.id}--no-aid`))
  const summary = {
    stories: { aid: aidRows.filter(Boolean).length, control: ctlRows.filter(Boolean).length },
    mean_score: { aid: mean(pairs.map((p) => p.aid_score)), control: mean(pairs.map((p) => p.control_score)) },
    first_draft_passed: {
      aid: count(aidRows, (r) => r.first_draft?.passed === true),
      control: count(ctlRows, (r) => r.first_draft?.passed === true),
    },
    replaced: {
      aid: count(aidRows, (r) => r.first_draft?.after_streaming === 'replaced'),
      control: count(ctlRows, (r) => r.first_draft?.after_streaming === 'replaced'),
    },
    disqualified: { aid: count(aidRows, (r) => r.disqualified), control: count(ctlRows, (r) => r.disqualified) },
    aid_judge: {
      calibration_passed: sabotageOk && cleanOk,
      sabotage_caught: calibration.filter((c) => c.ok).length,
      passed: verdicts.filter((v) => v.passed).length,
      scored: verdicts.filter((v) => v.verdict).length,
      flags: verdicts.flatMap((v) => (v.verdict ? flagged(v.verdict).map((f) => `${v.id}:${f}`) : [])),
      mean_light_touch: mean(verdicts.map((v) => v.verdict?.light_touch)),
    },
    code_checks: {
      contradictions_in_final_stories: verdicts.reduce((n, v) => n + v.code.reduce((m, c) => m + c.mismatches.length, 0), 0),
      aid_in_outline: verdicts.reduce((n, v) => n + v.code.reduce((m, c) => m + c.in_outline, 0), 0),
      mentions: verdicts.map((v) => ({ id: v.id, mentions: v.code.map((c) => c.mentions) })),
    },
    cost_usd: { eval: result.cost.total_usd, aid_judge: aidJudgeCost },
  }
  const out = { kind: 'aids-eval', ran_at: new Date().toISOString(), summary, pairs, verdicts, aid_calibration: calibration, eval: result }
  const path = writeResultFile(nextResultPath('aids-eval-', 'json'), out)
  console.log('\n' + JSON.stringify(summary, null, 2))
  console.log(`\nWrote ${path}`)
}

main().catch((err: unknown) => {
  console.error(err)
  process.exitCode = 1
})
