import { expect, test } from '@playwright/test'
import { horizontalOverflow } from './helpers'

/**
 * Fairy tales: the shelf and the old-book reader. Static content, so no mock backend state;
 * each test starts with this device's reading positions cleared.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/fairytales')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
})

const where = (page: import('@playwright/test').Page) => page.locator('.ft-where-label')

test('the Fairy tales tab shows a shelf of eight books', async ({ page }) => {
  await page.goto('/library')
  await page.getByRole('link', { name: 'Fairy tales' }).click()
  await expect(page).toHaveURL(/\/fairytales$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Fairy tales' })).toBeVisible()
  const books = page.getByRole('list', { name: 'Fairy tale books' }).getByRole('link')
  await expect(books).toHaveCount(8)
  for (const title of [
    'The Three Little Pigs',
    'Goldilocks and the Three Bears',
    'Jack and the Beanstalk',
    'The Gingerbread Man',
    'Little Red Riding Hood',
    'Hansel and Gretel',
    'The Ugly Duckling',
    'The Three Billy Goats Gruff',
  ]) {
    await expect(books.filter({ hasText: title })).toHaveCount(1)
  }
  expect((await horizontalOverflow(page)).documentOverflows).toBe(false)
})

test('a book opens at its title page and turns page by page', async ({ page }) => {
  await page.getByRole('link', { name: /The Three Little Pigs/ }).click()
  await expect(page).toHaveURL(/\/fairytales\/three-little-pigs$/)
  await expect(page.getByRole('heading', { level: 1, name: 'The Three Little Pigs' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Title page' })).toBeVisible()
  await expect(where(page)).toHaveText(/^Pages? 1(–2)? of \d+$/)
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled()

  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(where(page)).not.toHaveText(/^Pages? 1(–2)? of/)
  await page.keyboard.press('ArrowLeft')
  await expect(where(page)).toHaveText(/^Pages? 1(–2)? of/)
  await page.keyboard.press('ArrowRight')
  await expect(where(page)).not.toHaveText(/^Pages? 1(–2)? of/)
})

test('the book reaches The End, and the last page cannot turn further', async ({ page }) => {
  await page.goto('/fairytales/the-gingerbread-man')
  await expect(where(page)).toHaveText(/of \d+$/)
  await page.keyboard.press('End')
  await expect(page.getByText('The End', { exact: true })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled()
})

test('Space on a focused control presses it without turning the page; the shelf link waits for the last page', async ({ page }) => {
  await page.goto('/fairytales/the-ugly-duckling')
  await expect(where(page)).toHaveText(/^Pages? 1(–2)? of \d+$/)
  const shelfLink = page.getByRole('link', { name: 'Back to the shelf' })
  await expect(shelfLink).toHaveAttribute('tabindex', '-1')

  await page.getByRole('button', { name: 'Next page' }).focus()
  await page.keyboard.press('Space')
  // One turn from the button's own press, not two.
  await expect(where(page)).toHaveText(/^Pages? (2|3–4) of/)

  await page.keyboard.press('End')
  await expect(shelfLink).not.toHaveAttribute('tabindex', '-1')
})

test('the book fits the screen, with no sideways scroll', async ({ page }) => {
  await page.goto('/fairytales/hansel-and-gretel')
  await expect(where(page)).toHaveText(/of \d+$/)
  const viewport = page.viewportSize()!
  const book = (await page.locator('.ft-book').boundingBox())!
  expect(book.x).toBeGreaterThanOrEqual(0)
  expect(book.x + book.width).toBeLessThanOrEqual(viewport.width)
  expect(book.y + book.height).toBeLessThanOrEqual(viewport.height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
  // The site header steps aside; the book has its own bar.
  await expect(page.locator('.st-header-app')).toHaveCount(0)
})

test('the place is remembered on reload and shown on the shelf', async ({ page }) => {
  await page.goto('/fairytales/the-ugly-duckling')
  await expect(where(page)).toHaveText(/of \d+$/)
  const next = page.getByRole('button', { name: 'Next page' })
  await next.click()
  await next.click()
  const label = await where(page).textContent()
  await page.reload()
  await expect(where(page)).toHaveText(label!)

  await page.getByRole('link', { name: 'Fairy tales' }).click()
  const book = page.getByRole('link', { name: /The Ugly Duckling/ })
  await expect(book).toContainText(/\d+% read/)
})

test('bigger text re-flows into more pages', async ({ page }) => {
  await page.goto('/fairytales/jack-and-the-beanstalk')
  await expect(where(page)).toHaveText(/of \d+$/)
  const pages = async () => Number((await where(page).textContent())!.match(/of (\d+)$/)![1])
  const before = await pages()
  await page.getByRole('button', { name: 'Larger text' }).click()
  await page.getByRole('button', { name: 'Larger text' }).click()
  await expect.poll(pages).toBeGreaterThan(before)
})
