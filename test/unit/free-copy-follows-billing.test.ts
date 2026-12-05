import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { Landing } from '@/components/landing/Landing'
import { inviteText, renderInviteEmail } from '@/lib/email/invite-layout'

/**
 * Issue #135: "Free for families" is true only while nothing is on sale. The landing page and
 * the invite email say it with billing off, and say what it costs with billing on.
 */
const saved = { billing: process.env.BILLING_ENABLED, credits: process.env.STORY_CREDITS_ENABLED }
afterEach(() => {
  for (const [k, v] of Object.entries({ BILLING_ENABLED: saved.billing, STORY_CREDITS_ENABLED: saved.credits })) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

const FREE = /Free for families|Is it really free/

describe('the free-for-families lines follow BILLING_ENABLED', () => {
  it('the landing page says free with billing off, and the price with it on', () => {
    const off = renderToStaticMarkup(createElement(Landing, { justDeleted: false, kindle: false, paid: false }))
    expect(off).toMatch(FREE)
    const on = renderToStaticMarkup(createElement(Landing, { justDeleted: false, kindle: false, paid: true }))
    expect(on).not.toMatch(FREE)
    // VT-FT6 (issue #152), as the price section draws it since issue #160: three free stories
    // every month and the fairy tales, then 15 or 35, each plan named for the nights it covers.
    expect(on).toContain('3 new stories a month')
    expect(on).toContain('Plus a shelf of classic fairy tales, free any time')
    for (const [usd, stories, name] of [[5, 15, 'A few nights a week'], [10, 35, 'Every night']] as const) {
      expect(on).toContain(`$${usd}<small>`)
      expect(on).toContain(`${stories} new stories a month`)
      expect(on).toContain(name)
    }
    expect(off).not.toMatch(/\$[1-9]/)
  })

  it('the invite email does the same', () => {
    delete process.env.BILLING_ENABLED
    expect(renderInviteEmail('https://x.test/i') + inviteText('https://x.test/i')).toMatch(/Free for families/)
    process.env.BILLING_ENABLED = 'true'
    process.env.STORY_CREDITS_ENABLED = 'true'
    const on = renderInviteEmail('https://x.test/i') + inviteText('https://x.test/i')
    expect(on).not.toMatch(/Free for families/)
    expect(on).toContain('Three free stories a month')
  })
})
