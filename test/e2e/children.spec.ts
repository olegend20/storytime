import { expect, test } from '@playwright/test'
import {
  deleteTestUser,
  localAuthStackReachable,
  signInWithMagicLink,
  SKIP_REASON,
  uniqueEmail,
} from './support/login'
import { closeHeroes, openHeroes } from './helpers'

/**
 * F3 e2e VT: "add two children, see both in the picker, edit one, delete one, confirm
 * list."
 *
 * "The picker" is F10's new-story form, which lane 4 owns and which does not exist yet, so
 * the dashboard's child chips stand in for it: they are the same list read back through a
 * different page, which is what the VT is really checking.
 */

test.describe('F3 children profiles', () => {
  test('add two, edit one, delete one', async ({ page }) => {
    test.skip(!(await localAuthStackReachable()), SKIP_REASON)
    const email = uniqueEmail('children')
    try {
      await signInWithMagicLink(page, email)
      await page.goto('/children')
      // VT-AC3: the way back from /children is named like the nav, not "Dashboard".
      await expect(page.locator('main').getByRole('link', { name: 'Tonight’s book' })).toHaveAttribute('href', '/dashboard')

      // ---------------------------------------------------------------- add two
      await page.getByLabel('First name').fill('Milo')
      await page.getByLabel('Age').fill('7')
      await page.getByLabel('Likes', { exact: false }).fill('football')
      await page.getByRole('button', { name: 'Add', exact: true }).click()
      await page.getByLabel('Notes', { exact: false }).fill('Loves goalkeeping')
      await page.getByRole('button', { name: 'Add child' }).click()
      await expect(page.getByTestId('child-row')).toHaveCount(1)
      // VT-AC1: after adding a child there is one clear way on to tonight's story with them.
      await expect(page.getByRole('link', { name: /Make tonight’s story with Milo/ })).toBeVisible()
      // Starting to add another child hides it; cancelling brings it back.
      await page.getByRole('button', { name: 'Add a child' }).click()
      await expect(page.getByTestId('make-story-with-child')).toHaveCount(0)
      await page.getByRole('button', { name: 'Cancel' }).click()
      await expect(page.getByRole('link', { name: /Make tonight’s story with Milo/ })).toBeVisible()

      await page.getByRole('button', { name: 'Add a child' }).click()
      await page.getByLabel('First name').fill('Juno')
      await page.getByLabel('Age').fill('4')
      await page.getByRole('button', { name: 'Add child' }).click()
      await expect(page.getByTestId('child-row')).toHaveCount(2)

      const rows = page.getByTestId('child-row')
      await expect(rows.nth(0)).toContainText('Milo')
      await expect(rows.nth(0)).toContainText('football')
      await expect(rows.nth(1)).toContainText('Juno')

      // ---------------------------------------------------------- both in the picker
      // VT-AC2: the button names the child just added, and the creator opens with just them chosen.
      await page.getByRole('link', { name: /Make tonight’s story with Juno/ }).click()
      await expect(page).toHaveURL(/\/dashboard$/)
      await expect(page.getByTestId('heroes')).toHaveText('Juno')
      // Both are still in the family, even though only Juno is chosen for tonight.
      await expect(page.getByText('2 children')).toBeVisible()
      await expect(page.getByText('2 children')).toContainText('Milo')
      await expect(page.getByText('2 children')).toContainText('Juno')
      // And both can be picked in the creator's own heroes selector, only Juno chosen.
      await openHeroes(page)
      const picker = page.getByRole('dialog', { name: /who.s in tonight.s story/i })
      await expect(picker.getByRole('button', { name: /^Milo/ })).toHaveAttribute('aria-pressed', 'false')
      await expect(picker.getByRole('button', { name: /^Juno/ })).toHaveAttribute('aria-pressed', 'true')
      await closeHeroes(page)

      // ---------------------------------------------------------------- edit one
      await page.goto('/children')
      await page.getByTestId('child-row').nth(0).getByRole('button', { name: 'Edit' }).click()
      await page.getByLabel('Age').fill('8')
      await page.getByRole('button', { name: 'Save changes' }).click()
      await expect(page.getByTestId('child-row').nth(0)).toContainText('8')
      await page.reload()
      await expect(page.getByTestId('child-row').nth(0)).toContainText('8')
      // The edit must not have blanked the fields it did not touch.
      await expect(page.getByTestId('child-row').nth(0)).toContainText('football')
      await expect(page.getByTestId('child-row').nth(0)).toContainText('Loves goalkeeping')

      // ---------------------------------------------------------------- delete one
      page.once('dialog', (dialog) => dialog.accept())
      await page.getByTestId('child-row').nth(1).getByRole('button', { name: 'Remove' }).click()
      await expect(page.getByTestId('child-row')).toHaveCount(1)
      await expect(page.getByText('Juno removed.')).toBeVisible()

      // ---------------------------------------------------------------- confirm list
      await page.reload()
      await expect(page.getByTestId('child-row')).toHaveCount(1)
      await expect(page.getByTestId('child-row').nth(0)).toContainText('Milo')
      await page.goto('/dashboard')
      await expect(page.getByText('1 child')).toBeVisible()
    } finally {
      await deleteTestUser(email)
    }
  })

  test('VT-A5 (#43) a child with no name gets one we choose, shown and used everywhere', async ({ page }) => {
    test.skip(!(await localAuthStackReachable()), SKIP_REASON)
    const email = uniqueEmail('children-gen-name')
    try {
      await signInWithMagicLink(page, email)
      await page.goto('/children')
      await expect(page.getByText('Leave it blank and we', { exact: false })).toBeVisible()

      await page.getByLabel('Age').fill('6')
      await page.getByRole('button', { name: 'Add child' }).click()
      const notice = page.getByRole('status')
      await expect(notice).toContainText('in the stories. Change it any time.')
      const name = (await notice.innerText()).match(/We'll call them (\S+) in the stories/)?.[1]
      expect(name, 'the notice names the chosen name').toBeTruthy()

      // Saved, not invented per page: the list, a reload and the new-story picker agree.
      await expect(page.getByTestId('child-row')).toHaveCount(1)
      await expect(page.getByTestId('child-row').nth(0)).toContainText(name!)
      await page.reload()
      await expect(page.getByTestId('child-row').nth(0)).toContainText(name!)
      await page.goto('/dashboard')
      await expect(page.getByText(name!, { exact: false }).first()).toBeVisible()
    } finally {
      await deleteTestUser(email)
    }
  })

  test('the form refuses an invalid child before it reaches the server', async ({ page }) => {
    test.skip(!(await localAuthStackReachable()), SKIP_REASON)
    const email = uniqueEmail('children-validation')
    try {
      await signInWithMagicLink(page, email)
      await page.goto('/children')

      // Age 18 is out of range (F3 AC: 1-17). The same rule runs on the server.
      await page.getByLabel('First name').fill('Milo')
      await page.getByLabel('Age').fill('18')
      await page.getByRole('button', { name: 'Add child' }).click()
      // Scoped to the form's own <p role="alert">: Next's route announcer is also an alert.
      const formError = page.locator('p[role="alert"]')
      await expect(formError).toContainText('Age must be between 1 and 17.')
      await expect(page.getByTestId('child-row')).toHaveCount(0)

      // A name with digits is rejected too (GUARDRAILS.md s3.2 character rule).
      await page.getByLabel('First name').fill('Milo99')
      await page.getByLabel('Age').fill('7')
      await page.getByRole('button', { name: 'Add child' }).click()
      await expect(formError).toContainText('letters only')
      await expect(page.getByTestId('child-row')).toHaveCount(0)
    } finally {
      await deleteTestUser(email)
    }
  })
})
