import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ChildForm, { AIDS_CONSENT, draftFromChild, EMPTY_DRAFT, type ChildDraft } from '@/app/children/ChildForm'

/** Issue #155, VT-AID4 (switched off) - the switched-on page is test/e2e-real/child-aids.spec.ts. */
function render(draft: ChildDraft, aidsEnabled: boolean): string {
  return renderToStaticMarkup(
    createElement(ChildForm, {
      draft,
      setDraft: () => {},
      onSubmit: () => {},
      submitLabel: 'Add child',
      busy: false,
      serverError: null,
      aidsEnabled,
    }),
  )
}

describe('the profile form and the switch', () => {
  it('switched off, the page shows nothing about aids', () => {
    const html = render({ ...EMPTY_DRAFT, first_name: 'Maya' }, false)
    expect(html).not.toMatch(/aids-section|Wheelchair|uses/i)
  })
  it('switched on, all 13 tick boxes and the something-else box, and no consent box until one is ticked', () => {
    const html = render({ ...EMPTY_DRAFT, first_name: 'Maya' }, true)
    expect(html).toContain('Things Maya uses')
    expect(html.match(/type="checkbox" name="aids"/g)).toHaveLength(13)
    expect(html).toContain('id="aid_other"')
    expect(html).not.toContain(AIDS_CONSENT)
  })
  it('the consent box appears once something is ticked', () => {
    const html = render({ ...EMPTY_DRAFT, first_name: 'Maya', aids: ['glasses'] }, true)
    expect(html).toContain(AIDS_CONSENT)
  })
  it('a stored child opens with their aids ticked and the agreement already given', () => {
    const d = draftFromChild({ first_name: 'Maya', age: 7, likes: [], notes: null, reading_level: null, aids: ['wheelchair'], aid_other: null })
    expect(d).toMatchObject({ aids: ['wheelchair'], aid_other: '', aids_consent: true })
  })
})
