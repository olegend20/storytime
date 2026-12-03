import { billingEnabled } from '@/lib/billing/config'
import { stripe, webhookSecret } from '@/lib/billing/stripe'
import { handleStripeEvent } from '@/lib/billing/webhook'

/**
 * Issue #135: Stripe's events. The signature is checked on the raw body before anything is
 * read from it; an event that fails the check changes nothing.
 *
 * A handler that throws answers 500, so Stripe delivers the event again later. Every handler
 * is safe to repeat (lib/billing/webhook.ts).
 */
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  if (!billingEnabled()) return new Response('Not found', { status: 404 })

  const signature = request.headers.get('stripe-signature')
  if (!signature) return new Response('Missing signature', { status: 400 })
  const body = await request.text()

  let event
  try {
    event = await stripe().webhooks.constructEventAsync(body, signature, webhookSecret())
  } catch {
    return new Response('Bad signature', { status: 400 })
  }

  try {
    const outcome = await handleStripeEvent(event)
    console.info(`[billing] ${event.type} ${event.id}:`, outcome.handled ? outcome.what : outcome.why)
    return Response.json({ received: true })
  } catch (err) {
    console.error(`[billing] ${event.type} ${event.id} failed:`, err instanceof Error ? err.message : err)
    return new Response('Handler failed', { status: 500 })
  }
}
