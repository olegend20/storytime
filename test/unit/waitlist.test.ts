import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseEnv, resetEnvCache } from '@/lib/env'
import { drawsOwnChrome } from '@/components/SiteHeader'
import { allLandingCopy, COMING_SOON } from '@/lib/landing/copy'
import { CONFIRM_TTL_MS, confirmMail, hashConfirmToken, isConfirmToken, newConfirmToken } from '@/lib/waitlist/confirm'
import { MAX_EMAIL_LENGTH, normalizeEmail } from '@/lib/waitlist/email'
import { handlePrepareSignIn, type PrepareDeps } from '@/lib/waitlist/handlers'
import { inviteMail } from '@/lib/waitlist/invite'
import { waitlistEnabled } from '@/lib/waitlist/mode'

/**
 * Issue #92, the parts with no database: VT-W1 (addresses and the switch), VT-W2 (the
 * coming-soon copy), the invite email's content, and the prepare route's refusal of bad input.
 * The database paths are test/int/waitlist.test.ts.
 */

describe('normalizeEmail (VT-W1)', () => {
  it('trims and lowercases, so one inbox is one row', () => {
    expect(normalizeEmail('  Ana.Lee@Example.COM ')).toBe('ana.lee@example.com')
  })

  it.each([
    ['not an address', 'ana'],
    ['no domain dot', 'ana@example'],
    ['a space inside', 'ana lee@example.com'],
    ['empty', '   '],
    ['not a string', 42],
    ['missing', undefined],
  ])('refuses %s', (_why, raw) => {
    expect(normalizeEmail(raw)).toBeNull()
  })

  it('refuses an address longer than 254 characters', () => {
    const local = 'a'.repeat(MAX_EMAIL_LENGTH)
    expect(normalizeEmail(`${local}@example.com`)).toBeNull()
    expect(normalizeEmail(`${'a'.repeat(MAX_EMAIL_LENGTH - 12)}@example.com`)).not.toBeNull()
  })
})

describe('WAITLIST_ENABLED (VT-W1)', () => {
  const base = {
    ANTHROPIC_API_KEY: 'test-key',
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_ANON_KEY: 'test-anon',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service',
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    resetEnvCache()
  })

  it('is on when unset: a deployment that forgets it stays closed', () => {
    expect(parseEnv(base).data?.WAITLIST_ENABLED).toBe(true)
  })

  it('is off only when set to false', () => {
    expect(parseEnv({ ...base, WAITLIST_ENABLED: 'false' }).data?.WAITLIST_ENABLED).toBe(false)
    expect(parseEnv({ ...base, WAITLIST_ENABLED: '0' }).data?.WAITLIST_ENABLED).toBe(false)
    expect(parseEnv({ ...base, WAITLIST_ENABLED: 'true' }).data?.WAITLIST_ENABLED).toBe(true)
  })

  it('still answers when the rest of the env is broken, and fails closed', () => {
    vi.stubEnv('SUPABASE_URL', 'not a url')
    resetEnvCache()
    vi.stubEnv('WAITLIST_ENABLED', 'false')
    expect(waitlistEnabled()).toBe(false)
    vi.stubEnv('WAITLIST_ENABLED', 'nonsense')
    expect(waitlistEnabled()).toBe(true)
    vi.stubEnv('WAITLIST_ENABLED', '')
    expect(waitlistEnabled()).toBe(true)
  })
})

describe('the coming-soon page copy (VT-W2)', () => {
  it('is held to the landing copy rules, by being in allLandingCopy()', () => {
    const copy = allLandingCopy()
    for (const line of [
      COMING_SOON.headline.join(''),
      COMING_SOON.lead,
      ...COMING_SOON.fine,
      ...COMING_SOON.next.stops.flatMap((s) => [s.title, s.body]),
    ]) {
      expect(copy).toContain(line)
    }
  })

  // Issue #160: the page says what it is before asking for an address, and what the address is for.
  it('says what the product is, that places open a few at a time, and what the email is for', () => {
    expect(COMING_SOON.headline.join('')).toMatch(/bedtime stor(y|ies)/i)
    expect(COMING_SOON.headline.join('')).toMatch(/starring your child/)
    expect(COMING_SOON.lead).toMatch(/curious/)
    expect(COMING_SOON.soon).toMatch(/a few families at a time/)
    expect(COMING_SOON.fine.join(' ')).toMatch(/only use it to tell you when your place is ready/)
  })

  it('explains the confirm step, with the confirm link’s real lifetime', () => {
    const link = COMING_SOON.next.stops.find((s) => /link/i.test(s.title))!
    expect(link.body).toContain(`${CONFIRM_TTL_MS / (24 * 60 * 60 * 1000)} days`)
  })

  it('the homepage at /about draws its own header, so the app header steps aside (issue #160)', () => {
    expect(drawsOwnChrome('/about')).toBe(true)
  })

  it('promises no order of invitation, because places are approved by hand', () => {
    expect(allLandingCopy().filter((line) => /order (they|you) joined|first come/i.test(line))).toEqual([])
  })
})

describe('the invite email', () => {
  it('links to sign-in with the address filled in, from the project', () => {
    const mail = inviteMail('ana@example.com', 'hello@lastten.org', 'https://lastten.org')
    expect(mail.to).toBe('ana@example.com')
    expect(mail.from).toBe('The Last Ten <hello@lastten.org>')
    expect(mail.subject).toMatch(/ready/)
    expect(mail.text).toContain('https://lastten.org/login?email=ana%40example.com')
    expect(mail.text).not.toMatch(/password:/i)
  })
})

describe('POST /api/auth/prepare - before any database', () => {
  it('400s an address it cannot use, without touching the database', async () => {
    const deps: PrepareDeps = {
      service: new Proxy({}, { get: () => { throw new Error('database touched') } }) as PrepareDeps['service'],
      waitlistOn: true,
    }
    for (const body of [{ email: 'nope' }, {}, null]) {
      expect((await handlePrepareSignIn(deps, body)).status).toBe(400)
    }
  })
})

describe('the confirmation token and email (VT-W9, issue #95)', () => {
  it('a token is 43 URL-safe characters, never the same twice, and stored only as its hash', () => {
    const a = newConfirmToken()
    const b = newConfirmToken()
    expect(isConfirmToken(a)).toBe(true)
    expect(a).not.toBe(b)
    expect(hashConfirmToken(a)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashConfirmToken(a)).toBe(hashConfirmToken(a))
    expect(hashConfirmToken(a)).not.toContain(a)
  })

  it.each(['', 'short', 'x'.repeat(44), `${'a'.repeat(42)}=`, `${'a'.repeat(42)} `, 42, null, undefined])(
    'refuses %j as a token',
    (value) => expect(isConfirmToken(value)).toBe(false),
  )

  it('links to the confirm page on the site, and says what to do if it was not you', () => {
    const token = newConfirmToken()
    const mail = confirmMail('ana@example.com', 'hello@lastten.org', 'https://lastten.org', token)
    expect(mail.to).toBe('ana@example.com')
    expect(mail.from).toBe('The Last Ten <hello@lastten.org>')
    expect(mail.subject).toBe('Confirm your place on the waitlist for The Last Ten')
    expect(mail.text).not.toMatch(/the The/)
    expect(mail.text).toContain(`https://lastten.org/waitlist/confirm?token=${token}`)
    expect(mail.text).toMatch(/7 days/)
    expect(mail.text).toMatch(/If this was not you/)
  })

  it('the confirm page copy is held to the landing copy rules', () => {
    const copy = allLandingCopy()
    for (const line of Object.values(COMING_SOON.confirm)) expect(copy).toContain(line)
    expect(COMING_SOON.joinedTitle).toMatch(/Check your email/)
  })
})
