import type { Metadata } from 'next'
import { ComingSoon } from '@/components/landing/ComingSoon'
import { Landing } from '@/components/landing/Landing'
import { billingEnabled } from '@/lib/billing/config'
import { NewStoryFlow } from '@/components/newstory/NewStoryFlow'
import { AppFooter, AppHeader } from '@/components/SiteHeader'
import { currentFamily } from '@/lib/auth/session'
import { canSendToKindle } from '@/lib/kindle/send'
import { creatorInitial } from '@/lib/newstory/initial'
import { waitlistEnabled } from '@/lib/waitlist/mode'
import TimezoneSync from './dashboard/TimezoneSync'
import './landing.css'

export const metadata: Metadata = {
  title: 'The Last Ten — bedtime stories starring your child',
  description:
    'Tonight’s bedtime story, starring your child: a story about whatever they’re curious about, with real facts woven in, for you to read aloud together.',
}


/**
 * Home (issue #17). A visitor to lastten.org gets the mission and one action; a signed-in
 * parent gets the creator itself, because at 7pm there is only one thing they came to do.
 * Signed in, this is the dashboard's creator in every respect - same family, same timezone
 * sync - so a parent who installs the app at `/` misses nothing.
 *
 * While places open a few at a time (issue #92, `WAITLIST_ENABLED`, on by default) a
 * visitor gets the coming-soon page and its waitlist instead; the homepage moves to /about.
 *
 * `?deleted=1` is where `DELETE /api/account` sends the parent (F2). It has to be
 * acknowledged somewhere, and this is the only page left that they can still see.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  // One read answers both "is anyone signed in" and "which family".
  const ctx = await currentFamily().catch(() => null)
  if (ctx) {
    return (
      <>
        <AppHeader />
        <TimezoneSync current={ctx.family.timezone} />
        <NewStoryFlow initial={await creatorInitial(ctx)} />
        <AppFooter />
      </>
    )
  }
  const justDeleted = params.deleted === '1'
  if (waitlistEnabled()) return <ComingSoon justDeleted={justDeleted} kindle={canSendToKindle()} />
  return <Landing justDeleted={justDeleted} kindle={canSendToKindle()} paid={billingEnabled()} />
}
