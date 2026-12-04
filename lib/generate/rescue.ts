import type { RevisionRound } from './revise'

/**
 * Issue #149: what each step that tries to save a failing first draft did - the hard-rule mend,
 * each in-place revision round, and the rewrite that follows when they could not. Reported
 * through `GenerationDeps.onRescue` so the eval can see *why* a story ended up replaced while
 * the parent was reading. Observation only: nothing in the pipeline reads it back, and
 * production leaves the callback unset.
 *
 * `reasons` are the gate's own rewrite reasons (prose that may quote a sentence of the story):
 * the eval keeps them in its result file; nothing logs them.
 */
export type RescueEvent =
  | { step: 'mend'; attempt: 1 | 2; rules: number[]; edits: number; fixed: boolean }
  | { step: 'mend_skipped'; attempt: 1 | 2; why: 'deadline' }
  | { step: 'rename'; attempt: 1 | 2; words: string[]; replacements: number; fixed: boolean }
  | ({ step: 'revise' } & RevisionRound)
  | { step: 'revise_skipped'; why: 'shorter_retry' }
  | { step: 'revise_error'; message: string }
  | { step: 'rewrite'; reasons: string[] }

export type RescueObserver = (event: RescueEvent) => void

/** Call the observer, never letting it break a story. */
export function report(observer: RescueObserver | undefined, event: RescueEvent): void {
  if (!observer) return
  try {
    observer(event)
  } catch (err) {
    console.warn(`[generate] rescue observer threw: ${err instanceof Error ? err.message : String(err)}`)
  }
}
