import { EB_Garamond, IM_Fell_English, IM_Fell_English_SC } from 'next/font/google'

/**
 * The old-book faces, self-hosted by next/font like the app's own (no request to Google).
 * EB Garamond is a revival of a 16th-century book type and stays legible at bedside sizes;
 * the IM Fell faces are digitised 17th-century Oxford types, used only for display - titles,
 * drop capitals and ornaments - where their rough charm does not cost readability.
 */
export const garamond = EB_Garamond({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-garamond',
  display: 'swap',
})

export const fell = IM_Fell_English({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-fell',
  display: 'swap',
})

export const fellSc = IM_Fell_English_SC({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-fell-sc',
  display: 'swap',
})

export const bookFonts = `ft-scope ${garamond.variable} ${fell.variable} ${fellSc.variable}`
