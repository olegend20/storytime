/**
 * Issue #136: run ONCE when billing is switched on in production (DEPLOY.md, go-live).
 *
 *   pnpm billing:switch-on --dry-run   # what it would do
 *   pnpm billing:switch-on             # gift 10 stories to every family; founder seats to the oldest 50
 *
 * Uses SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY and OWNER_USER_ID from the environment. Safe to
 * run again: nothing is granted twice. No Stripe call.
 */
import { switchOnBilling } from '@/lib/billing/switch-on'

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run')
  const r = await switchOnBilling({ dryRun, allowNoOwner: process.argv.includes('--no-owner') })
  console.log(`${dryRun ? '[dry run] ' : ''}${r.families} families${r.skippedOwner ? ' (owner skipped)' : ''}`)
  console.log(`  thank-you gift: ${r.gifted} granted, ${r.alreadyGifted} already had it`)
  console.log(`  founders: ${r.founders}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
