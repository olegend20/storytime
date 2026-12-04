import { describe, expect, it } from 'vitest'
import { findContactInfo } from '@/lib/quality/blocklist'

/** Issue #149 (owner's yes, 2026-12-03): a year range is not a phone number; a phone number still is. */
describe('the phone check and year ranges', () => {
  it('VT-PH1: two years joined by a dash pass, in a heading or in the text', () => {
    for (const text of [
      'Chapter 3: The Long Winter (1977-1978)',
      'From 1914–1918 the ships stayed in port.',
      'Between 1001-2099 a lot happened.',
    ]) {
      expect(findContactInfo(text), text).toBeNull()
    }
  })

  it('VT-PH2: every other phone shape is still caught, including one after a year range', () => {
    for (const text of [
      'Call 555-1234 now.',
      'Ring 0207 946 0958.',
      'Phone (020) 7946-0958.',
      'Dial +44 7946-0958.',
      'Try 2100-2200.', // not a year range: 2100 is past 2099
      'Or 0999-1000.', // nor is 0999
      'The war (1914-1918) ended. Call 555-1234 to hear more.',
      'In 1977 1978 2024', // a space is not a year range
      'Call 441977-1978 tonight.', // a number whose match would start mid-run is not a year range
    ]) {
      expect(findContactInfo(text)?.kind, text).toBe('phone')
    }
  })

  it('urls and emails are unchanged', () => {
    expect(findContactInfo('see www.example.com')?.kind).toBe('url')
    expect(findContactInfo('write to a@b.xyz')?.kind).toBe('email')
  })
})
