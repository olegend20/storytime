import Stripe from 'stripe'

/**
 * Issue #135: the one Stripe client. A client instance, never the global key (Stripe's
 * guidance). The key is read on first use, so nothing needs it while billing is off.
 *
 * Tests swap the client with `setStripeForTests` instead of reaching Stripe.
 */
let cached: Stripe | null = null

export function stripe(): Stripe {
  if (cached) return cached
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  if (!key) throw new Error('[billing] STRIPE_SECRET_KEY is not set')
  // test/setup.ts gives every test a placeholder so the env check passes; a test that forgot
  // to install the fake Stripe must fail here, not call api.stripe.com.
  if (key.includes('placeholder_never_used')) {
    throw new Error('[billing] the test placeholder key cannot reach Stripe: install the fake (setStripeForTests)')
  }
  cached = new Stripe(key, { appInfo: { name: 'Last Ten' }, maxNetworkRetries: 2 })
  return cached
}

export function setStripeForTests(client: Stripe | null): void {
  cached = client
}

export function webhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!secret) throw new Error('[billing] STRIPE_WEBHOOK_SECRET is not set')
  return secret
}

/** Stripe ids come as a string or an expanded object; this is the id either way. */
export function idOf(v: string | { id: string } | null | undefined): string | null {
  if (!v) return null
  return typeof v === 'string' ? v : v.id
}
