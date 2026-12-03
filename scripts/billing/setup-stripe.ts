/**
 * Issue #137: create or update what Stripe must hold to sell Last Ten's plans, from
 * config/billing.json: one product per plan and the pack (with the tax code), the standard
 * and founder prices (tax-exclusive), and the two customer-portal configurations.
 *
 *   pnpm billing:setup-stripe --dry-run   # what it would change
 *   pnpm billing:setup-stripe             # make it so (test or live, by STRIPE_SECRET_KEY)
 *
 * Safe to run again: a second run changes nothing. It never touches a customer, a
 * subscription or a payment, and never turns tax on or adds a tax registration.
 */
import Stripe from 'stripe'
import { syncCatalog } from '@/lib/billing/catalog'

async function main(): Promise<void> {
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set')
  const mode = key.includes('_live_') ? 'LIVE' : 'test'
  const dryRun = process.argv.includes('--dry-run')
  const stripe = new Stripe(key, { appInfo: { name: 'Last Ten setup' } })

  console.log(`Stripe ${mode} mode${dryRun ? ' (dry run: nothing changes)' : ''}`)
  const report = await syncCatalog(stripe, { dryRun })
  if (report.changes.length === 0) console.log('Nothing to change: Stripe already matches config/billing.json.')
  for (const c of report.changes) console.log(`  - ${c}`)
  if (!dryRun) {
    for (const [k, id] of Object.entries(report.priceIds)) console.log(`  ${k.padEnd(30)} ${id}`)
  }

  const settings = await stripe.tax.settings.retrieve()
  const registrations = await stripe.tax.registrations.list({ status: 'active', limit: 100 })
  console.log(`\nStripe Tax: settings ${settings.status}, ${registrations.data.length} active registration(s).`)
  if (settings.status !== 'active' || registrations.data.length === 0) {
    console.log('  Stripe collects NO tax until a head office address is set and a registration is added')
    console.log('  (Dashboard -> Tax). See DEPLOY.md, "Billing go-live".')
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
