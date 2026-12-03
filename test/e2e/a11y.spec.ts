import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import {
  chooseTheme,
  creatorReady,
  MAKE_BOOK,
  openHeroes,
  openOptions,
  openStoryActions,
  resetMock,
  startStory,
} from './helpers'

/**
 * F10 VT: "axe-core scan of the form and reader pages reports no serious violations."
 *
 * The bar in the VT is "no serious", and the assertion below is on `serious` and `critical`.
 * Moderate and minor findings are printed so a regression is visible without failing the build on
 * something axe itself describes as advisory.
 */

async function scan(page: Page, context?: string) {
  const builder = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
  ])
  if (context) builder.include(context)
  return builder.analyze()
}

function report(name: string, violations: Awaited<ReturnType<typeof scan>>['violations']) {
  const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const advisory = violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical')
  if (advisory.length > 0) {
    console.log(
      `[a11y] ${name} — advisory: ` +
        advisory.map((v) => `${v.id}(${v.impact}, ${v.nodes.length})`).join(', '),
    )
  }
  return blocking.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((n) => n.target.join(' ')).slice(0, 4),
  }))
}

test.describe('accessibility', () => {
  test('the fairy-tale shelf has no serious violations', async ({ page }) => {
    await page.goto('/fairytales')
    await expect(page.getByRole('list', { name: 'Fairy tale books' })).toBeVisible()
    const results = await scan(page)
    expect(report('fairy-tale shelf', results.violations)).toEqual([])
  })

  for (const theme of ['Light', 'Night'] as const) {
    test(`an open fairy tale in ${theme} has no serious violations`, async ({ page }) => {
      await page.goto('/fairytales/three-little-pigs')
      await expect(page.locator('.ft-where-label')).toHaveText(/of \d+$/)
      // The book's own theme button steps Auto → Light → Dark → Night.
      const themeButton = page.getByRole('button', { name: /Change theme/ })
      while (!((await themeButton.getAttribute('aria-label')) ?? '').startsWith(`Theme: ${theme}`)) {
        await themeButton.click()
      }
      await page.getByRole('button', { name: 'Next page' }).click()
      // Let the page turn and the theme's colour fades settle before scanning.
      await page.waitForTimeout(500)
      const results = await scan(page)
      expect(report(`fairy-tale reader (${theme})`, results.violations)).toEqual([])
    })
  }

  test('the new-story form has no serious violations', async ({ page }) => {
    await page.goto('/new')
    await resetMock(page)
    await page.reload()
    await creatorReady(page)
    const results = await scan(page)
    expect(report('form', results.violations)).toEqual([])
  })

  test('the form with an error showing has no serious violations', async ({ page }) => {
    test.slow()
    await page.goto('/new')
    await resetMock(page)
    await page.reload()
    await creatorReady(page)
    await startStory(page, '!refuse a topic')
    // Next injects its own empty role="alert" route announcer, so match on our copy.
    await expect(
      page.getByRole('alert').filter({ hasText: /can.t make a story about that/i }),
    ).toBeVisible()
    const results = await scan(page)
    expect(report('form+error', results.violations)).toEqual([])
  })

  test('the form at the quota limit has no serious violations', async ({ page }) => {
    await page.goto('/new')
    await resetMock(page)
    await page.request.post('/api/mock/debug', { data: { quota_used: 3 } })
    await page.reload()
    await expect(page.getByRole('button', { name: MAKE_BOOK })).toBeDisabled()
    const results = await scan(page)
    expect(report('form+quota', results.violations)).toEqual([])
  })

  test('the reader has no serious violations', async ({ page }) => {
    await page.goto('/library')
    await resetMock(page)
    await page.reload()
    await page.getByRole('link', { name: /read/i }).first().click()
    await expect(page.getByRole('heading', { name: 'True facts from the story' })).toBeVisible()
    const results = await scan(page)
    expect(report('reader', results.violations)).toEqual([])
  })

  test('the reader in dark reading mode has no serious violations', async ({ page }) => {
    // The night-time configuration is the one this app is actually used in, so it gets its own
    // scan: dimmed backgrounds are exactly where contrast regressions hide.
    await page.goto('/library')
    await resetMock(page)
    await page.reload()
    await page.getByRole('link', { name: /read/i }).first().click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await chooseTheme(page, 'Dark')
    await page.getByRole('button', { name: 'Read together' }).click()
    await expect(page.getByRole('button', { name: 'Done reading' })).toBeVisible()
    const results = await scan(page)
    expect(report('reader+dark+reading', results.violations)).toEqual([])
  })

  test('the reader with the chapter picker open has no serious violations', async ({ page }) => {
    await page.goto('/library')
    await resetMock(page)
    await page.reload()
    await page.getByRole('link', { name: /read/i }).first().click()
    await page.getByRole('button', { name: /^Chapter \d+ of \d+$/ }).click()
    await expect(page.getByRole('dialog', { name: 'Chapters' })).toBeVisible()
    const results = await scan(page)
    expect(report('reader+chapters', results.violations)).toEqual([])
  })

  test('the creator with the heroes selector and Story options open has no serious violations', async ({ page }) => {
    await page.goto('/new')
    await resetMock(page)
    await page.reload()
    await creatorReady(page)
    await openOptions(page)
    expect(report('creator+options', (await scan(page)).violations)).toEqual([])
    await openHeroes(page)
    expect(report('creator+heroes', (await scan(page)).violations)).toEqual([])
    // Escape closes the selector and focus goes back to the control that opened it.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByRole('button', { name: /^Change/ })).toBeFocused()
  })

  test('every control on the creator is at least 44 by 44, the action at least 52 high', async ({ page }) => {
    await page.goto('/new')
    await resetMock(page)
    await page.reload()
    await creatorReady(page)
    await openOptions(page)
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main a, main button, main summary, main input')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width < 44 || r.height < 44)
        .map(({ el, r }) => `${el.textContent?.trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`),
    )
    expect(small).toEqual([])
    expect((await page.getByRole('button', { name: MAKE_BOOK }).boundingBox())!.height).toBeGreaterThanOrEqual(52)
  })

  test('the calm waiting screen has no serious violations', async ({ page }) => {

    await page.goto('/new')
    await resetMock(page)
    await page.reload()
    await creatorReady(page)
    await startStory(page, '!thinking the history of soccer')
    await expect(page.getByTestId('waiting')).toBeVisible()
    const results = await scan(page)
    expect(report('waiting', results.violations)).toEqual([])
  })

  test('the streaming reader has no serious violations', async ({ page }) => {
    test.slow()
    await page.goto('/new')
    await resetMock(page)
    await page.reload()
    await creatorReady(page)
    await startStory(page, 'the history of soccer')
    await expect(page.getByRole('progressbar', { name: 'Writing the story' })).toBeVisible()
    const results = await scan(page)
    expect(report('streaming', results.violations)).toEqual([])
  })

  /** VT-C4 (issue #27): the borrowed-character notice, in the day and the night theme. */
  test('the reader with the borrowed-character notice has no serious violations, day or night', async ({ page }) => {
    test.slow()
    await page.goto('/new')
    await resetMock(page)
    await page.reload()
    await creatorReady(page)
    await startStory(page, '!character Elsa explains how snow forms')
    await expect(page.getByTestId('content-notice')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('heading', { name: 'Saved to your library' })).toBeVisible({ timeout: 30_000 })
    expect(report('notice', (await scan(page)).violations)).toEqual([])
    await chooseTheme(page, 'Night')
    expect(report('notice at night', (await scan(page)).violations)).toEqual([])
  })

  /** VT-R9 (issue #17): the reader in the night theme, with each of its menus open. */
  test('the reader at night, with the theme and story-actions menus open, has no serious violations', async ({
    page,
  }) => {
    await page.goto('/library')
    await resetMock(page)
    await page.reload()
    await page.getByRole('link', { name: /read/i }).first().click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await chooseTheme(page, 'Night')
    expect(report('reader+night', (await scan(page)).violations)).toEqual([])
    await page.getByTestId('theme-menu').locator('summary').click()
    expect(report('reader+theme-menu', (await scan(page)).violations)).toEqual([])
    await page.keyboard.press('Escape')
    // Escape closes the menu and gives focus back to its button.
    await expect(page.getByTestId('theme-menu').locator('summary')).toBeFocused()
    await openStoryActions(page)
    expect(report('reader+story-actions', (await scan(page)).violations)).toEqual([])
  })

  test('every control in the library and the reader is at least 44 by 44', async ({ page }) => {
    const small = () =>
      page.evaluate(() =>
        // A fact's checkbox is ticked by tapping anywhere on its labelled row, so the row is
        // the target that has to be big enough, not the 22px box inside it.
        [...document.querySelectorAll<HTMLElement>('main a, main button, main summary, main label.st-fact')]
          .filter((el) => el.offsetParent !== null)
          .map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width < 44 || r.height < 44)
          .map(({ el, r }) => `${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`),
      )
    await page.goto('/library')
    await resetMock(page)
    await page.reload()
    await expect(page.getByRole('link', { name: /read/i }).first()).toBeVisible()
    expect(await small()).toEqual([])
    await page.getByRole('link', { name: /read/i }).first().click()
    await expect(page.getByRole('heading', { name: 'True facts from the story' })).toBeVisible()
    await openStoryActions(page)
    expect(await small()).toEqual([])
  })

  test('the library has no serious violations', async ({ page }) => {
    await page.goto('/library')
    await resetMock(page)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Story library' })).toBeVisible()
    const results = await scan(page)
    expect(report('library', results.violations)).toEqual([])
  })

  test('the home and privacy pages have no serious violations', async ({ page }) => {
    await page.goto('/')
    expect(report('home', (await scan(page)).violations)).toEqual([])
    await page.goto('/privacy')
    expect(report('privacy', (await scan(page)).violations)).toEqual([])
  })

  /** Tester feedback (issue #114): a public form of radios, checkboxes and text, light and dark. */
  for (const scheme of ['light', 'dark'] as const) {
    test(`the feedback page has no serious violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto('/feedback')
      await page.getByRole('radio', { name: 'We love it' }).check()
      expect(report(`feedback-${scheme}`, (await scan(page)).violations)).toEqual([])
    })
  }

  /** The Send to Kindle instructions (issue #117): public, light and dark. */
  for (const scheme of ['light', 'dark'] as const) {
    test(`the Kindle instructions have no serious violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto('/kindle')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(report(`kindle-${scheme}`, (await scan(page)).violations)).toEqual([])
    })
  }

  /** VT-R2 (issue #17): the landing page, in the light and the dark it will be seen in. */
  for (const scheme of ['light', 'dark'] as const) {
    test(`the landing page has no serious violations (${scheme})`, async ({ page }) => {
      // The moons fade in one after another. Reduced motion shows them at once (globals.css),
      // so the scan sees the settled page without waiting on a timer.
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto('/')
      await expect(page.locator('.lt-moons-row span').last()).toHaveCSS('opacity', '1')
      expect(report(`landing-${scheme}`, (await scan(page)).violations)).toEqual([])
    })
  }

  test('the landing page fits every width without sideways scrolling', async ({ page }) => {
    for (const width of [320, 375, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `at ${width}px`).toBeLessThanOrEqual(1)
    }
  })

  test('every control on the landing page is at least 44 by 44, the action at least 52 high', async ({ page }) => {
    await page.goto('/')
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('a, button, summary')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width < 44 || r.height < 44)
        .map(({ el, r }) => `${el.textContent?.trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`),
    )
    expect(small).toEqual([])
    for (const action of await page.locator('a.st-primary').all()) {
      expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(52)
    }
  })

  test('the reader is navigable by keyboard alone', async ({ page }) => {
    await page.goto('/library')
    await resetMock(page)
    await page.reload()
    await page.getByRole('link', { name: /read/i }).first().click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // The skip link is the first focusable element in the document, and using it lands on the
    // story. Focused directly rather than via Tab: a headless page that has never been clicked
    // has focus on the document, and the first Tab then goes nowhere.
    const firstFocusableIsSkipLink = await page.evaluate(() => {
      const focusable = document.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      return focusable[0]?.textContent?.trim() ?? null
    })
    expect(firstFocusableIsSkipLink).toBe('Skip to content')

    const skip = page.getByRole('link', { name: 'Skip to content' })
    await skip.focus()
    await expect(page.locator(':focus')).toHaveText('Skip to content')
    // Off-screen until focused, then a real visible target rather than a 1px trap. Polled because
    // it slides in over 120ms, so the box is still mid-transition on the first read.
    await expect.poll(async () => (await skip.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0)
    expect((await skip.boundingBox())?.height ?? 0).toBeGreaterThan(20)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#main$/)

    // Arrow keys move between chapters when focus is not in a control.
    await page.locator('h1').click()
    const picker = page.getByRole('button', { name: /^Chapter \d+ of \d+$/ })
    await page.keyboard.press('ArrowRight')
    await expect(picker).toHaveText(/Chapter 2 of \d+/)
    await page.keyboard.press('ArrowLeft')
    await expect(picker).toHaveText(/Chapter 1 of \d+/)
  })
})
