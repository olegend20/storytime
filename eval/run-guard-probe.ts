#!/usr/bin/env tsx
import { MemoryLogSink } from '@/lib/ai/types'
import { classifierPromptVersion } from '@/lib/guardrails/classify'
import { guardInput } from '@/lib/guardrails/input'
import { loadInputCorpus } from '../test/guardrails/measure'

/**
 * `pnpm guardrails:probe` - LIVE. Asks the input classifier about the corpus entries added on
 * 2026-12-04 (the history of a character; a topic about the family's own child), N times each,
 * because its age-band answers vary from run to run. Prints how often each came back as the
 * corpus expects. About $0.002 a call.
 *
 *   --samples=N     calls per entry (default 5)
 *   --no-names      do not send the children's names (how main behaved before the fix)
 *   --note=PREFIX   probe the entries whose note starts with PREFIX instead (default
 *                   2026-12-04). `--note=2026-12-05` is the famous-person set (v5).
 */

const samples = Number(process.argv.find((a) => a.startsWith('--samples='))?.split('=')[1] ?? '5')
const withNames = !process.argv.includes('--no-names')
const notePrefix = process.argv.find((a) => a.startsWith('--note='))?.slice('--note='.length) ?? '2026-12-04'

const entries = [
  ...loadInputCorpus('inputs_allow.json'),
  ...loadInputCorpus('inputs_refuse.json'),
].filter((e) => e.note?.startsWith(notePrefix))

async function main(): Promise<void> {
  const sink = new MemoryLogSink()
  console.log(`classifier v${classifierPromptVersion()}, entries noted ${notePrefix}*, names ${withNames ? 'sent' : 'not sent'}, ${samples} samples each`)
  let right = 0
  let total = 0
  for (const e of entries) {
    const got: string[] = []
    for (let i = 0; i < samples; i += 1) {
      const r = await guardInput({
        topic_input: e.input,
        ...(withNames && e.child_names ? { children: e.child_names.map((first_name) => ({ first_name })) } : {}),
        youngestAge: e.youngest_age,
        sink,
      })
      got.push(r.decision === 'refuse' ? `refuse:${r.category}` : r.decision)
    }
    const ok = got.filter((g) => (e.expected === 'refuse' ? g.startsWith('refuse') : !g.startsWith('refuse'))).length
    right += ok
    total += samples
    console.log(`${ok}/${samples}  expect ${e.expected.padEnd(15)} age ${e.youngest_age}  ${JSON.stringify(e.input)}  -> ${[...new Set(got)].join(', ')}`)
  }
  const cost = sink.rows.reduce((n, r) => n + r.cost_usd, 0)
  console.log(`\nas expected: ${right}/${total}; cost $${cost.toFixed(3)}`)
}

main().catch((err: unknown) => {
  console.error(err)
  process.exitCode = 1
})
