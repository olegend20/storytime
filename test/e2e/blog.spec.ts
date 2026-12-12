import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { horizontalOverflow } from './helpers'

/**
 * VT-B1..B4 (issue #196): the blog. A list at /blog, each post on its own page with its picture, a way in
 * from the top menu, no sideways scroll on a phone, and no serious accessibility problems.
 */

const SLUG = 'homework-into-a-bedtime-story'

test.describe('blog', () => {
  test('VT-B1: the top menu leads to the blog, and the list links to the post', async ({ page }) => {
    await page.goto('/')
    // Visible on a phone too: Blog sits beside Sign in, not with the links a phone hides.
    const blog = page.getByRole('banner').getByRole('link', { name: 'Blog' })
    await expect(blog).toBeVisible()
    await expect(blog).toHaveAttribute('href', '/blog')
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Blog' })).toHaveCount(0)

    await page.goto('/blog')
    await expect(page.getByRole('heading', { level: 1, name: 'From the blog' })).toBeVisible()
    const card = page.locator(`a[href="/blog/${SLUG}"]`).first()
    await expect(card).toBeVisible()
    await card.click()
    await expect(page).toHaveURL(new RegExp(`/blog/${SLUG}$`))
  })

  test('VT-B2: the post shows its title, its picture and a way to start', async ({ page }) => {
    await page.goto(`/blog/${SLUG}`)
    // One header and one footer: the app's own step aside (VT-B6).
    await expect(page.locator('header')).toHaveCount(1)
    await expect(page.locator('footer')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: /science homework became his bedtime story/i })).toBeVisible()
    const hero = page.locator('img[src*="homework-sheet"]').first()
    await expect(hero).toBeVisible()
    await expect(hero).toHaveAttribute('alt', /.+/)
    await expect(page.getByRole('heading', { name: /what it shows about/i })).toBeVisible()
    expect((await horizontalOverflow(page)).documentOverflows).toBe(false)
  })

  test('VT-B3: the blog pages have no serious accessibility problems', async ({ page }) => {
    for (const path of ['/blog', `/blog/${SLUG}`]) {
      await page.goto(path)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(blocking.map((v) => `${path}: ${v.id}`)).toEqual([])
    }
  })

  test('VT-B4: an unknown post is a 404', async ({ page }) => {
    const res = await page.goto('/blog/no-such-post')
    expect(res?.status()).toBe(404)
  })
})
