import { handlePortal } from '@/lib/billing/handlers'

/** Issue #135: open Stripe's customer portal (card, plan, cancel, invoices). */
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return handlePortal(request)
}
