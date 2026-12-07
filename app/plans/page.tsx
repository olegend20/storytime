import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { currentFamily } from '@/lib/auth/session'
import { BRAND } from '@/lib/brand'
import { billingEnabled, FREE, PLANS, TOP_UP } from '@/lib/billing/config'
import { wouldGetFounderPrice } from '@/lib/billing/founder'
import { isOwner } from '@/lib/owner'
import type { BillingAccount } from '@/lib/billing/accounts'
import { hasLivePlan } from '@/lib/billing/accounts'
import { creditBalance } from '@/lib/limits/credits'
import { balanceWithFreeMonthly } from '@/lib/limits/free-monthly'
import PlanActions from './PlanActions'

/**
 * Issue #135: the plans page. Which plan the family is on, what it has left, and the plans to
 * choose from: Free (issue #152) and the two paid ones. Paying happens on Stripe's own page;
 * this page only links there.
 *
 * Not there at all while billing is off.
 */
export const metadata: Metadata = { title: `Plans — ${BRAND.app}` }
export const dynamic = 'force-dynamic'

const STATUS_WORDS: Record<string, string> = {
  active: 'Active',
  trialing: 'Active',
  past_due: 'Payment failed — Stripe will try your card again',
  unpaid: 'Payment failed',
  paused: 'Paused',
  canceled: 'Cancelled',
  incomplete_expired: 'Not started',
}

function dateLabel(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

export default async function PlansPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  if (!billingEnabled()) notFound()
  const ctx = await currentFamily()
  if (!ctx) redirect('/login?next=/plans')
  const { welcome } = await searchParams

  // RLS: the family's own row only.
  const { data } = await ctx.db
    .from('billing_accounts')
    .select('family_id, stripe_customer_id, subscription_id, subscription_status, plan, current_period_end, cancel_at_period_end')
    .eq('family_id', ctx.family.id)
    .maybeSingle()
  const account = (data as BillingAccount | null) ?? null
  const live = hasLivePlan(account)
  const current = live ? PLANS.find((p) => p.key === account?.plan) ?? null : null
  // Issue #152: this month's free stories are there before the balance is shown. Not for the
  // owner's family, which has no limit.
  const balance = isOwner(ctx.user.id)
    ? await creditBalance(ctx.family.id)
    : await balanceWithFreeMonthly({ familyId: ctx.family.id, timezone: ctx.family.timezone })
  const renews = dateLabel(account?.current_period_end ?? null)
  // Issue #136: the price this family would pay. The owner's family is never a founder.
  const founder = !isOwner(ctx.user.id) && (await wouldGetFounderPrice(ctx.family.id))

  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-5 py-10">
      <p className="m-0 text-sm">
        <Link href="/dashboard" className="underline underline-offset-2 opacity-70 hover:opacity-100">
          Dashboard
        </Link>
      </p>
      <h1 className="mt-3 mb-2 text-2xl font-semibold tracking-tight">Plans</h1>
      <p className="mt-0 mb-7 text-[0.95rem]" data-testid="plans-balance">
        You have <strong>{balance}</strong> {balance === 1 ? 'story' : 'stories'} left.
      </p>

      {welcome && (
        <p role="status" className="card mb-7 p-4" data-testid="plans-welcome">
          Thank you. Your stories will be on your balance in a moment.
        </p>
      )}

      {!live && account?.subscription_status === 'incomplete' && (
        <p role="status" className="card mb-7 p-4" data-testid="plans-unfinished">
          A payment was started but not finished, so nothing has been charged. If you have just
          paid, wait a minute and reload this page before choosing a plan again.
        </p>
      )}

      {live && account ? (
        <section className="mb-10" data-testid="plans-current">
          <h2 className="mb-2 text-base font-semibold">Your plan</h2>
          <p className="mt-0 mb-1">{current ? current.name : 'Monthly plan'}</p>
          <p className="mt-0 mb-1 text-sm" style={{ color: 'var(--fg-muted)' }}>
            {STATUS_WORDS[account.subscription_status ?? ''] ?? account.subscription_status}
            {renews ? (account.cancel_at_period_end ? ` · ends ${renews}` : ` · renews ${renews}`) : ''}
          </p>
          <p className="mt-0 mb-4 text-sm" style={{ color: 'var(--fg-muted)' }}>
            Unused stories carry over to the next month.
          </p>
          <PlanActions mode="manage" />
        </section>
      ) : (
        <section className="mb-10" data-testid="plans-choose">
          <h2 className="mb-4 text-base font-semibold">Choose a plan</h2>
          <div className="card mb-4 p-5" data-testid="plan-free">
            <p className="mt-0 mb-1 text-lg font-semibold">Free <span className="text-sm font-normal" style={{ color: 'var(--fg-muted)' }}>· your plan now</span></p>
            <p className="mt-0 mb-0">
              {FREE.storiesPerMonth} new stories every month, and the{' '}
              <Link href="/fairytales" className="underline underline-offset-2">fairy tales</Link> any time.
              <span className="block text-sm" style={{ color: 'var(--fg-muted)' }}>
                Free stories are for the month they arrive in and don&rsquo;t carry over.
              </span>
            </p>
          </div>
          <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2">
            {PLANS.map((plan) => (
              <li key={plan.key} className="card p-5" data-testid={`plan-${plan.key}`}>
                <p className="mt-0 mb-1 text-lg font-semibold">{plan.name}</p>
                <p className="mt-0 mb-4">
                  {founder ? (
                    <>
                      <strong>${plan.founderUsd}</strong> a month{' '}
                      <span className="text-sm" style={{ color: 'var(--fg-muted)' }} data-testid="founder-price">
                        (founder price, usually ${plan.usd})
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>${plan.usd}</strong> a month
                    </>
                  )}
                </p>
                <PlanActions mode="subscribe" plan={plan.key} />
              </li>
            ))}
          </ul>
          <p className="mt-4 mb-0 text-sm" style={{ color: 'var(--fg-muted)' }}>
            Cancel any time. Unused stories carry over to the next month. Payment is handled by Stripe.
            {founder ? ' As one of our first families, you keep the founder price for as long as you stay subscribed.' : ''}
          </p>
        </section>
      )}

      {/* Issue #136: the pack, for anyone on a plan or not; not the owner, who has no limit. */}
      {!isOwner(ctx.user.id) && (
      <section className="mb-10" data-testid="plans-topup">
        <h2 className="mb-2 text-base font-semibold">Need a few more?</h2>
        <p className="mt-0 mb-3 text-[0.95rem]">
          {TOP_UP.name} for <strong>${TOP_UP.usd}</strong>, once. They never expire.
        </p>
        <PlanActions mode="top_up" />
      </section>
      )}

      {account && !live && (
        <p className="text-sm">
          <PlanActions mode="manage" label="See past invoices" />
        </p>
      )}
    </main>
  )
}
