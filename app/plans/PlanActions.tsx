'use client'

import { useState } from 'react'
import type { PlanKey } from '@/lib/billing/config'

/**
 * Issue #135: the two buttons that leave for Stripe. Subscribe opens Checkout; manage opens
 * the customer portal. Either way the server answers with a URL and the browser goes there.
 */
export default function PlanActions(
  props: { mode: 'subscribe'; plan: PlanKey } | { mode: 'manage'; label?: string },
) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function go() {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(props.mode === 'subscribe' ? '/api/billing/checkout' : '/api/billing/portal', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: props.mode === 'subscribe' ? JSON.stringify({ plan: props.plan }) : '{}',
      })
      const body = (await response.json().catch(() => null)) as { url?: string; message?: string } | null
      if (response.ok && body?.url) {
        window.location.assign(body.url)
        return
      }
      setError(body?.message ?? 'Something went wrong. Please try again.')
    } catch {
      setError('We could not reach StoryTime. Check the connection and try again.')
    }
    setBusy(false)
  }

  const label = props.mode === 'subscribe' ? 'Choose this plan' : (props.label ?? 'Manage plan')
  return (
    <>
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20"
      >
        {busy ? 'Opening…' : label}
      </button>
      {error && (
        <span role="alert" className="mt-2 block text-sm" style={{ color: 'var(--danger)' }}>
          {error}
        </span>
      )}
    </>
  )
}
