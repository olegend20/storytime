import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

/**
 * VT-R1 (issue #17), VT-L1 and VT-L2 (issue #160): lastten.org's landing page. One headline
 * that says what it is, why the name, one action that leads to the creator, no child data, and
 * questions that work from the keyboard. VT-SB5 and VT-SB6 (issue #186): the page tells the
 * story in order, the action is in four places, and a whole sample story is one link away.
 */

test.describe('landing page', () => {
  test('one headline that says what it is, why the name, and one primary action that leads to the creator', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: /bedtime story, starring your child/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Make the last ten minutes the best ten.' })).toBeVisible()
    await expect(page.getByText(/bedtime-story years go quickly/i)).toBeVisible()
    await expect(page.getByText(/more curious about the world/i)).toBeVisible()
    // Billing is off in this suite: one Free card, and no price but $0.
    const price = page.locator('#price')
    await expect(price.getByRole('heading', { name: 'Free for families.' })).toBeVisible()
    await expect(price.locator('.ln-plan')).toHaveCount(1)
    await expect(price).not.toContainText(/\$[1-9]/)

    // VT-SB5: the same action in the opening, after the steps and at the end, and once more in
    // the top bar; nothing else is styled as primary.
    const actions = page.locator('a.st-primary, a.ln-navcta')
    await expect(actions).toHaveCount(4)
    await expect(page.locator('#how a.st-primary')).toHaveCount(1)
    await expect(page.getByRole('banner').locator('a.ln-navcta')).toHaveCount(1)
    for (const action of await actions.all()) {
      // By its words, not its accessible name: the top bar's copy is hidden on a phone.
      await expect(action).toHaveText(/make tonight.s book/i)
      await expect(action).toHaveAttribute('href', '/new')
    }
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    await expect(page.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
  })

  test('the sample is labelled as a sample and no account data is on the page', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('An example story', { exact: false }).first()).toBeVisible()
    await expect(page.locator('.st-sample')).toHaveCount(1)
    // The mock backend's family is Milo, Juno and Theo; only the labelled sample may name anyone.
    await expect(page.getByText('Theo')).toHaveCount(0)
    // Visible text only: `textContent` would also read Next's inline data scripts.
    const everything = await page.locator('body').innerText()
    const sample = await page.locator('.st-sample').innerText()
    expect(everything.replace(sample, '')).not.toMatch(/Milo|Juno/)
  })

  test('the account-deleted notice is kept', async ({ page }) => {
    await page.goto('/?deleted=1')
    await expect(page.getByRole('status').filter({ hasText: /has been deleted/i })).toBeVisible()
    await page.goto('/')
    await expect(page.getByText(/has been deleted/i)).toHaveCount(0)
  })

  test('the questions open and close from the keyboard', async ({ page }) => {
    await page.goto('/')
    const second = page.locator('details.lt-q').nth(1)
    const answer = second.locator('.lt-a')
    await expect(answer).toBeHidden()
    await second.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(answer).toBeVisible()
    await expect(answer).toContainText(/no surname/i)
    await page.keyboard.press('Enter')
    await expect(answer).toBeHidden()
  })

  test('the in-page links reach the steps and the price', async ({ page }) => {
    // The header's section links show from tablet width up; on a phone the page is one column.
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    await page.getByRole('link', { name: 'How it works', exact: true }).click()
    await expect(page).toHaveURL(/#how$/)
    await expect(page.locator('#how')).toBeInViewport()
    const price = page.getByRole('link', { name: 'Price', exact: true })
    await expect(price).toBeVisible()
    await price.click()
    await expect(page).toHaveURL(/#price$/)
    await expect(page.locator('#price')).toBeInViewport()
  })
})

test.describe('the story order (issue #186)', () => {
  // VT-SB5
  test('the sections come in a story’s order, and the problem is named before the steps', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    const headings = await page.locator('main h2').allInnerTexts()
    expect(headings.map((h) => h.replace(/\s+/g, ' ').trim())).toEqual([
      'By bedtime, you’ve run out of stories. They haven’t run out of questions.',
      'Three steps, then the best part: reading.',
      'Made for bedtime, and for young children.',
      'Free for families.',
      'Questions parents ask first.',
      'Make the last ten minutes the best ten.',
    ])
    await expect(page.locator('#problem li')).toHaveCount(3)
    await expect(page.getByText(/We’re parents too\./)).toBeVisible()
    // No family quotes on file yet: no section and no empty heading.
    await expect(page.locator('#families')).toHaveCount(0)
    // The top bar: the wordmark and at most five links.
    expect(await page.getByRole('banner').getByRole('link').count()).toBeLessThanOrEqual(5)
  })

  // VT-SB6
  test('a whole sample story is one link away, labelled, readable on a phone, and leads back to the action', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Read a sample story' }).click()
    await expect(page).toHaveURL(/\/sample$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: /Invisible Pulling Game/ })).toBeVisible()
    await expect(page.getByText('An example story', { exact: true })).toBeVisible()
    await expect(page.getByText(/names and a few small details are changed/i)).toBeVisible()
    await expect(page.locator('.st-chapter')).toHaveCount(8)
    await expect(page.getByRole('heading', { name: 'True facts from the story' })).toBeVisible()
    await expect(page.locator('.ln-story-facts li')).toHaveCount(8)
    await expect(page.getByText('Goodnight, Milo. Goodnight, Juno. Sleep well.')).toBeVisible()
    // One header and one footer: the app's own step aside.
    await expect(page.getByRole('banner')).toHaveCount(1)
    await expect(page.getByRole('contentinfo')).toHaveCount(1)
    // The mock family's third child is on no public page.
    await expect(page.getByText('Theo')).toHaveCount(0)
    await expect(page.locator('main a.st-primary')).toHaveAttribute('href', '/new')

    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 812 })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `no horizontal scroll at ${width}px`).toBeLessThanOrEqual(0)
    }
    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    const serious = scan.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([])

    await page.getByRole('link', { name: 'Back to the start' }).click()
    await expect(page).toHaveURL(/\/$/)
  })
})

test.describe('the app shell', () => {
  test('the creator is one tap away from every page, on a phone too', async ({ page }) => {
    await page.goto('/privacy')
    const link = page.getByRole('link', { name: 'Tonight’s book' })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', '/new')
    await expect(page.getByRole('link', { name: 'Library' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Account and settings' })).toBeVisible()
  })

  test('in the reader, the footer clears the chapter bar that is fixed to the bottom', async ({ page }) => {
    await page.goto('/library')
    await page.getByRole('link', { name: /read/i }).first().click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('[data-reader]')).toBeVisible()
    // The end of the story is complete once "Did they enjoy it?" (issue #165) has loaded: it
    // arrives after the story, so scrolling earlier measured a page that was still growing.
    await expect(page.getByTestId('story-reaction')).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const bar = (await page.getByTestId('chapters-bar').boundingBox())!
    for (const name of ['Privacy', 'Our mission']) {
      const link = (await page.locator('footer.st-footer').getByRole('link', { name }).boundingBox())!
      expect(link.y + link.height, `${name} sits above the chapter bar`).toBeLessThanOrEqual(bar.y + 1)
    }
    const theme = (await page.locator('footer.st-footer').getByRole('radiogroup', { name: 'Theme' }).boundingBox())!
    expect(theme.y + theme.height).toBeLessThanOrEqual(bar.y + 1)
  })
})
