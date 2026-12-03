import { stripe, webhookSecret } from '@/lib/billing/stripe'
import { handleStripeEvent } from '@/lib/billing/webhook'

/**
 * Issue #135: Stripe's events. The signature is checked on the raw body before anything is
 * read from it; an event that fails the check changes nothing.
 *
 * A handler that throws answers 500, so Stripe delivers the event again later. Every handler
 * is safe to repeat (lib/billing/webhook.ts).
 *
 * Not behind BILLING_ENABLED: that switch hides the way to buy, but a family already
 * subscribed keeps being charged, and its paid months must still be granted. The route is
 * live whenever Stripe is configured (STRIPE_WEBHOOK_SECRET set); otherwise 404.
 */
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) return new Response('Not found', { status: 404 })

  let client, secret
  try {
    client = stripe()
    secret = webhookSecret()
  } catch (err) {
    // A missing key is a deployment problem, not a forged request: say so, and let Stripe retry.
    console.error('[billing] webhook is not configured:', err instanceof Error ? err.message : err)
    return new Response('Not configured', { status: 500 })
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) return new Response('Missing signature', { status: 400 })
  const body = await request.text()

  let event
  try {
    event = await client.webhooks.constructEventAsync(body, signature, secret)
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
