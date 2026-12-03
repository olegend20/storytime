import type Stripe from 'stripe'
import { grantCredits } from '@/lib/limits/credits'
import { supabaseService } from '@/lib/supabase/service'
import { billingAccountByCustomer, hasLivePlan, syncSubscription } from './accounts'
import { addMonths, planByLookupKey, ROLLOVER_MONTHS, TOP_UP } from './config'
import { releaseUnusedSeat } from './founder'
import { idOf, stripe } from './stripe'

/**
 * Issue #135: what each Stripe event does. Every handler is safe to run twice: a grant names
 * its payment (`invoice:<id>`) and is added once; a subscription is re-read from Stripe; a
 * take-back zeroes what is left, which is 0 the second time.
 *
 * Events are mapped to a family through Stripe's own objects (customer → billing_accounts),
 * never through metadata.
 */

export type WebhookOutcome =
  | { handled: true; what: string }
  | { handled: false; why: 'unknown_customer' | 'not_ours' | 'ignored_event' }

/** The invoices that buy a month: the first one and each renewal. Not prorations (none are made). */
const MONTH_REASONS = new Set(['subscription_create', 'subscription_cycle'])

export const INVOICE_REF = (invoiceId: string) => `invoice:${invoiceId}`
export const CHECKOUT_REF = (sessionId: string) => `checkout:${sessionId}`

/**
 * Issue #136: a paid top-up pack. Granted once per Checkout Session, never expiring. Called for
 * `checkout.session.completed` (card: already paid) and `checkout.session.async_payment_succeeded`
 * (a bank debit that cleared later); an unpaid session grants nothing.
 */
async function onPackPaid(session: Stripe.Checkout.Session): Promise<WebhookOutcome> {
  if (session.mode !== 'payment') return { handled: true, what: 'not a one-off payment' }
  if (session.payment_status !== 'paid') return { handled: true, what: 'not paid yet' }
  const customerId = idOf(session.customer)
  const account = customerId ? await billingAccountByCustomer(customerId) : null
  if (!account) return { handled: false, why: 'unknown_customer' }

  // What was bought, from Stripe's own line items, not from metadata.
  const items = await stripe().checkout.sessions.listLineItems(session.id, { limit: 10 })
  const packs = items.data
    .filter((i) => i.price?.lookup_key === TOP_UP.lookupKey)
    .reduce((n, i) => n + (i.quantity ?? 1), 0)
  if (packs === 0) return { handled: false, why: 'not_ours' }

  const result = await grantCredits({
    familyId: account.family_id,
    amount: TOP_UP.stories * packs,
    reason: 'top_up',
    sourceRef: CHECKOUT_REF(session.id),
    expiresAt: null,
  })
  return { handled: true, what: result.granted ? `granted ${TOP_UP.stories * packs}` : 'already granted' }
}

/**
 * Issue #136: a subscription checkout that expired unpaid gives back the founder seat it took,
 * if the family has never subscribed.
 */
async function onCheckoutExpired(session: Stripe.Checkout.Session): Promise<WebhookOutcome> {
  if (session.mode !== 'subscription') return { handled: true, what: 'expired one-off checkout' }
  const customerId = idOf(session.customer)
  const account = customerId ? await billingAccountByCustomer(customerId) : null
  if (!account) return { handled: false, why: 'unknown_customer' }
  if (account.subscription_id) return { handled: true, what: 'family has subscribed before: seat kept' }
  // Another tab may still be open on a founder price: the seat stays until the last one goes.
  const open = await stripe().checkout.sessions.list({ customer: customerId!, status: 'open', limit: 10 })
  if (open.data.some((s) => s.mode === 'subscription' && s.id !== session.id)) {
    return { handled: true, what: 'another checkout still open: seat kept' }
  }
  await releaseUnusedSeat(account.family_id)
  return { handled: true, what: 'unused founder seat released' }
}

async function onInvoicePaid(invoice: Stripe.Invoice): Promise<WebhookOutcome> {
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription)
  if (!subscriptionId) return { handled: false, why: 'not_ours' }
  const customerId = idOf(invoice.customer)
  const account = customerId ? await billingAccountByCustomer(customerId) : null
  if (!account) return { handled: false, why: 'unknown_customer' }

  // The status and period first, so the plans page is right even if the grant is skipped.
  await syncSubscription(subscriptionId)

  // A family has one plan. Two checkouts paid at once (two tabs) make two subscriptions; the
  // one the family's row does not hold is cancelled and this payment refunded, not granted.
  const after = await billingAccountByCustomer(customerId!)
  if (after?.subscription_id && after.subscription_id !== subscriptionId && hasLivePlan(after)) {
    // Safe to run again, step by step: the refund first (its idempotency key makes a repeat a
    // no-op), then the cancel only if Stripe does not already show it cancelled. A failure
    // anywhere throws, so Stripe delivers the event again and the rest is finished then.
    const payments = await stripe().invoicePayments.list({ invoice: invoice.id!, limit: 1 })
    const pi = idOf(payments.data[0]?.payment?.payment_intent as string | { id: string } | undefined)
    if (!pi) throw new Error(`[billing] second subscription ${subscriptionId}: no payment found for ${invoice.id} to refund`)
    await stripe().refunds.create({ payment_intent: pi }, { idempotencyKey: `dup-refund:${invoice.id}` })
    const current = await stripe().subscriptions.retrieve(subscriptionId)
    if (current.status !== 'canceled') {
      await stripe().subscriptions.cancel(subscriptionId, { prorate: false, invoice_now: false })
    }
    return { handled: true, what: 'second subscription: refunded and cancelled' }
  }

  if (!invoice.billing_reason || !MONTH_REASONS.has(invoice.billing_reason)) {
    return { handled: true, what: `invoice ${invoice.billing_reason ?? 'unknown'}: no grant` }
  }

  // The plan this invoice paid for, from its own line: the subscription may already have been
  // switched to another plan for next month.
  // Not a proration line: a plan change can put a credit for the OLD plan first.
  const line = invoice.lines.data.find(
    (l) => l.pricing?.price_details?.price && !l.parent?.subscription_item_details?.proration,
  )
  const priceRef = line?.pricing?.price_details?.price
  if (!line || !priceRef) return { handled: true, what: 'invoice with no price line: no grant' }
  const price = typeof priceRef === 'string' ? await stripe().prices.retrieve(priceRef) : priceRef
  const plan = planByLookupKey(price.lookup_key)
  if (!plan) return { handled: false, why: 'not_ours' }

  // A month's stories last that month and roll over one more (#128, decision 4).
  const expiresAt = addMonths(new Date(line.period.end * 1000), ROLLOVER_MONTHS)
  const result = await grantCredits({
    familyId: account.family_id,
    amount: plan.stories,
    reason: 'subscription',
    sourceRef: INVOICE_REF(invoice.id!),
    expiresAt,
  })
  return { handled: true, what: result.granted ? `granted ${plan.stories}` : 'already granted' }
}

/**
 * A refund or a dispute takes back what is left of the stories that payment bought. Which
 * payment: the charge's PaymentIntent, then the invoice paid by it.
 */
async function takeBack(paymentIntentId: string | null): Promise<WebhookOutcome> {
  if (!paymentIntentId) return { handled: false, why: 'not_ours' }
  const payments = await stripe().invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: paymentIntentId },
    limit: 1,
  })
  const invoiceId = idOf(payments.data[0]?.invoice as string | { id: string } | undefined)
  let ref: string | null = invoiceId ? INVOICE_REF(invoiceId) : null
  if (!ref) {
    // Issue #136: not a month, so perhaps a pack, paid through a Checkout Session.
    const sessions = await stripe().checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 })
    const sessionId = sessions.data[0]?.id
    if (sessionId) ref = CHECKOUT_REF(sessionId)
  }
  if (!ref) return { handled: false, why: 'not_ours' }
  const { data, error } = await supabaseService().rpc('revoke_story_credits', { p_source_ref: ref })
  if (error) throw new Error(`[billing] revoke failed: ${error.message}`)
  return { handled: true, what: `took back ${Number(data ?? 0)}` }
}

export async function handleStripeEvent(event: Stripe.Event): Promise<WebhookOutcome> {
  switch (event.type) {
    case 'invoice.paid':
      return onInvoicePaid(event.data.object)

    case 'invoice.payment_failed': {
      // Nothing is granted for an unpaid month; the status (past_due) comes from Stripe.
      const subscriptionId = idOf(event.data.object.parent?.subscription_details?.subscription)
      if (!subscriptionId) return { handled: false, why: 'not_ours' }
      const known = await syncSubscription(subscriptionId)
      return known ? { handled: true, what: 'payment failed: status synced' } : { handled: false, why: 'unknown_customer' }
    }

    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed': {
      const known = await syncSubscription(event.data.object.id)
      return known ? { handled: true, what: `${event.type}: synced` } : { handled: false, why: 'unknown_customer' }
    }

    case 'charge.refunded': {
      const charge = event.data.object
      // Only a full refund takes stories back; a partial one is a goodwill gesture.
      if (!charge.refunded) return { handled: true, what: 'partial refund: nothing taken back' }
      return takeBack(idOf(charge.payment_intent))
    }

    case 'charge.dispute.created': {
      const dispute = event.data.object
      // An inquiry or early warning may never become a chargeback; only a real one takes back.
      if (dispute.status.startsWith('warning_')) return { handled: true, what: 'inquiry: nothing taken back' }
      return takeBack(idOf(dispute.payment_intent))
    }

    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return onPackPaid(event.data.object)

    case 'checkout.session.async_payment_failed':
      return { handled: true, what: 'async payment failed: nothing granted' }

    case 'checkout.session.expired':
      return onCheckoutExpired(event.data.object)

    default:
      return { handled: false, why: 'ignored_event' }
  }
}
