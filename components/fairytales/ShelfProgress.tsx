'use client'

import { taleKey, TaleProgress } from '@/lib/client/storage'
import { useStoredJson } from '@/lib/client/useStored'

/** How far this device has read a tale: nothing until it has been opened, "Finished" at the end. */
export function ShelfProgress({ slug }: { slug: string }) {
  const saved = useStoredJson(taleKey(slug), TaleProgress, null)
  if (saved === null || saved.at === 0) return <span className="ft-book-progress" data-state="new" />
  const pct = Math.round(saved.at * 100)
  return (
    <span className="ft-book-progress" data-state={pct >= 100 ? 'done' : 'reading'}>
      <span className="ft-book-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
      <span className="ft-book-pct">{pct >= 100 ? 'Finished' : `${pct}% read`}</span>
    </span>
  )
}
