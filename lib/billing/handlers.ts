import { z } from 'zod'
import { currentFamily } from '@/lib/auth/session'
import { apiError, apiOk } from '@/lib/http/responses'
import { billingAccountFor, ensureCustomer, hasLivePlan } from './accounts'
import { billingEnabled, isPlanKey, planByKey } from './config'
import { stripe } from './stripe'

/**
 * Issue #135: `POST /api/billing/checkout` and `POST /api/billing/portal`.
 *
 * Both hand the parent to a page Stripe hosts: no card number ever reaches this server.
 * With billing off both are 404, as if they did not exist.
 */

/** Where Stripe sends the parent back: SITE_URL (lastten.org), else the page's own origin. */
function siteOrigin(request: Request): string {
  const site = process.env.SITE_URL?.trim()
  if (site) {
    try {
      return new URL(site).origin
    } catch {
      // fall through to the request's origin
    }
  }
  return new URL(request.url).origin
}

const CheckoutBody = z.object({ plan: z.string() })

export async function handleCheckout(request: Request): Promise<Response> {
  if (!billingEnabled()) return apiError('not_found', 'Not found.')
  const ctx = await currentFamily()
  if (!ctx) return apiError('unauthorized', 'Please sign in.')

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return apiError('invalid_request', 'Choose a plan.', { field: 'plan' })
  }
  const parsed = CheckoutBody.safeParse(raw)
  if (!parsed.success || !isPlanKey(parsed.data.plan)) {
    return apiError('invalid_request', 'Choose a plan.', { field: 'plan' })
  }
  const plan = planByKey(parsed.data.plan)
  const origin = siteOrigin(request)

  try {
    // A family with a plan changes it in the portal; a second subscription would bill twice.
    const account = await billingAccountFor(ctx.family.id)
    if (hasLivePlan(account)) {
      const portal = await stripe().billingPortal.sessions.create({
        customer: account!.stripe_customer_id,
        return_url: `${origin}/plans`,
      })
      return apiOk({ url: portal.url, kind: 'portal' as const })
    }

    const customer = await ensureCustomer({ familyId: ctx.family.id, email: ctx.user.email })
    const prices = await stripe().prices.list({ lookup_keys: [plan.lookupKey], active: true, limit: 1 })
    const price = prices.data[0]
    if (!price) return apiError('server_error', 'That plan is not available just now. Please try again later.')

    const session = await stripe().checkout.sessions.create({
      mode: 'subscription',
      customer,
      client_reference_id: ctx.family.id,
      line_items: [{ price: price.id, quantity: 1 }],
      success_url: `${origin}/plans?welcome=1`,
      cancel_url: `${origin}/plans`,
    })
    if (!session.url) return apiError('server_error', 'Could not start checkout. Please try again.')
    return apiOk({ url: session.url, kind: 'checkout' as const })
  } catch (err) {
    console.error('[billing] checkout failed:', err instanceof Error ? err.message : err)
    return apiError('server_error', 'Could not start checkout. Please try again.')
  }
}

export async function handlePortal(request: Request): Promise<Response> {
  if (!billingEnabled()) return apiError('not_found', 'Not found.')
  const ctx = await currentFamily()
  if (!ctx) return apiError('unauthorized', 'Please sign in.')

  try {
    const account = await billingAccountFor(ctx.family.id)
    if (!account) return apiError('not_found', 'You have no plan yet.')
    const portal = await stripe().billingPortal.sessions.create({
      customer: account.stripe_customer_id,
      return_url: `${siteOrigin(request)}/plans`,
    })
    return apiOk({ url: portal.url })
  } catch (err) {
    console.error('[billing] portal failed:', err instanceof Error ? err.message : err)
    return apiError('server_error', 'Could not open your plan. Please try again.')
  }
}
