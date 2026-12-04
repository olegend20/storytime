import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import {
  deleteTestUser,
  localAuthStackReachable,
  signInWithMagicLink,
  SKIP_REASON,
  uniqueEmail,
} from '../e2e/support/login'

/**
 * VT-AID4 (issue #155): a parent ticks what their child uses, agrees to it being stored, sees
 * it after a reload, and removes it again - against the real app and database, no model call.
 * The server runs with CHILD_AIDS_ENABLED=true (playwright.real.config.ts); the switched-off
 * page is covered by test/unit/child-aids-form.test.ts.
 */

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
/** The standard `supabase start` demo service key; worthless anywhere but 127.0.0.1. */
const LOCAL_SERVICE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU'
const service = () =>
  createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? LOCAL_SERVICE_KEY, {
    auth: { persistSession: false },
  })

async function storedChild(email: string) {
  const db = service()
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 })
  const user = users.users.find((u) => u.email === email)!
  const { data: family } = await db.from('families').select('id').eq('owner_user_id', user.id).single()
  const { data } = await db
    .from('children')
    .select('first_name, aids, aid_other, aids_consent_at')
    .eq('family_id', family!.id)
    .single()
  return data as { first_name: string; aids: string[]; aid_other: string | null; aids_consent_at: string | null }
}

test.describe('VT-AID4: the things a child uses, on the profile', () => {
  // Its own rate-limit bucket (a documentation-range IP): the real-app suite shares one IP
  // and 30 API requests a minute, and this spec's saves pushed the later waitlist spec's
  // admin request into a 429. Same approach as real-mode.spec.ts.
  test.use({ extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.155' } })

  test.beforeEach(async () => {
    test.skip(!(await localAuthStackReachable()), SKIP_REASON)
  })

  test('tick, agree, save, reload, then remove', async ({ page }) => {
    const email = uniqueEmail('child-aids')
    try {
      await signInWithMagicLink(page, email)
      await page.goto('/children')
      await page.getByLabel('First name').fill('Maya')
      await page.getByLabel('Age').fill('7')

      const section = page.getByTestId('aids-section')
      await expect(section).toBeVisible()
      await expect(section).toContainText('Things Maya uses')
      await section.getByLabel('Wheelchair').check()
      await section.getByLabel('Something else').fill('weighted blanket')

      // No agreement, no save.
      await page.getByRole('button', { name: 'Add child' }).click()
      await expect(page.getByRole('alert').filter({ hasText: 'Please tick the box to agree' })).toBeVisible()
      await expect(page.getByTestId('child-row')).toHaveCount(0)

      await section.getByLabel(/I agree to StoryTime storing this/).check()
      await page.getByRole('button', { name: 'Add child' }).click()
      await expect(page.getByTestId('child-row')).toHaveCount(1)
      await expect(page.getByTestId('child-aids')).toHaveText('Uses: Wheelchair · weighted blanket')

      let row = await storedChild(email)
      expect(row.aids).toEqual(['wheelchair'])
      expect(row.aid_other).toBe('weighted blanket')
      expect(row.aids_consent_at).not.toBeNull()

      await page.reload()
      await expect(page.getByTestId('child-aids')).toHaveText('Uses: Wheelchair · weighted blanket')

      // Remove both: the row keeps neither, nor the agreement.
      await page.getByRole('button', { name: 'Edit' }).click()
      const editing = page.getByTestId('aids-section')
      await editing.getByLabel('Wheelchair').uncheck()
      await editing.getByLabel('Something else').fill('')
      await page.getByRole('button', { name: 'Save changes' }).click()
      // The Uses line is gone the moment the form opens, so wait for the save itself.
      await expect(page.getByRole('status')).toHaveText('Maya updated.')
      await expect(page.getByTestId('child-aids')).toHaveCount(0)
      row = await storedChild(email)
      expect(row).toMatchObject({ aids: [], aid_other: null, aids_consent_at: null })
    } finally {
      await deleteTestUser(email)
    }
  })
})
