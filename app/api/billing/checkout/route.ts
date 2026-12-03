import { handleCheckout } from '@/lib/billing/handlers'

/** Issue #135: start Stripe Checkout for a monthly plan. See lib/billing/handlers.ts. */
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return handleCheckout(request)
}
