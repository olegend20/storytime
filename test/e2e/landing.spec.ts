import { expect, test } from '@playwright/test'

/**
 * VT-R1 (issue #17), VT-L1 and VT-L2 (issue #160): lastten.org's landing page. One headline
 * that says what it is, why the name, one action that leads to the creator, no child data, and
 * questions that work from the keyboard.
 */

test.describe('landing page', () => {
  test('one headline that says what it is, why the name, and one primary action that leads to the creator', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: /bedtime story, starring your child/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Why “The Last Ten”?' })).toBeVisible()
    await expect(page.getByText(/more curious about the world/i)).toBeVisible()
    // Billing is off in this suite: one Free card, and no price but $0.
    const price = page.locator('#price')
    await expect(price.getByRole('heading', { name: 'Free for families.' })).toBeVisible()
    await expect(price.locator('.ln-plan')).toHaveCount(1)
    await expect(price).not.toContainText(/\$[1-9]/)

    // The same action at the top and at the bottom; nothing else is styled as primary.
    const actions = page.locator('a.st-primary')
    await expect(actions).toHaveCount(2)
    for (const action of await actions.all()) {
      await expect(action).toHaveAccessibleName(/make tonight.s book/i)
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

  test('a parent’s own words sit after the steps, with the name they chose (VT-L10e, issue #198)', async ({ page }) => {
    await page.goto('/')
    const voices = page.getByRole('region', { name: /in (a parent’s|parents’) words/i })
    await expect(voices).toBeVisible()
    await expect(voices.locator('blockquote').first()).toContainText(/education by disguise/)
    await expect(voices.getByText('Robert K.')).toBeVisible()
    // Placed straight after "how it works", before the promises.
    const order = await page.locator('main > section').evaluateAll((s) => s.map((x) => x.getAttribute('aria-labelledby') ?? x.id))
    expect(order.indexOf('voices-h')).toBe(order.indexOf('how-h') + 1)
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
    await page.getByRole('link', { name: 'See how it works' }).click()
    await expect(page).toHaveURL(/#how$/)
    await expect(page.locator('#how')).toBeInViewport()
    const price = page.getByRole('link', { name: 'Price', exact: true })
    await expect(price).toBeVisible()
    await price.click()
    await expect(page).toHaveURL(/#price$/)
    await expect(page.locator('#price')).toBeInViewport()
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
