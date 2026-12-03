/**
 * The book's geometry for a given screen. Text flows through CSS columns, one column per page,
 * and turning a page slides the columns along by one view; so every number here is a page
 * size, a margin, or a step. Pure, so the breakpoints are pinned by tests.
 */
export interface BookLayout {
  /** Pages side by side: a spread on a laptop, one page on a phone. */
  perView: 1 | 2
  pageW: number
  pageH: number
  /** Inner margin either side of the text block, so the column gap is twice this. */
  margin: number
  marginTop: number
  marginBottom: number
  textW: number
  textH: number
}

/** Below this, or on a tall screen, two pages would each be too narrow to read comfortably. */
export const SPREAD_MIN_WIDTH = 820
/** A printed page is about 2:3; wider than this on a laptop and lines get long. */
const PAGE_ASPECT = 0.7

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi)

export function bookLayout(availW: number, availH: number): BookLayout {
  const spread = availW >= SPREAD_MIN_WIDTH && availW >= availH * 1.15
  const perView = spread ? 2 : 1
  const pageH = Math.floor(clamp(availH, 320, spread ? 920 : 1100))
  const pageW = Math.floor(Math.min(pageH * PAGE_ASPECT, availW / perView, spread ? 640 : 620))
  const margin = Math.round(clamp(pageW * 0.09, 20, 56))
  const marginTop = Math.round(clamp(pageH * 0.075, 36, 64))
  const marginBottom = Math.round(clamp(pageH * 0.08, 40, 68))
  return {
    perView,
    pageW,
    pageH,
    margin,
    marginTop,
    marginBottom,
    textW: pageW - 2 * margin,
    textH: pageH - marginTop - marginBottom,
  }
}

/** Views (screens) in a book of `pages` pages. */
export function viewCount(pages: number, perView: number): number {
  return Math.max(1, Math.ceil(pages / perView))
}

/** How far through the book a view is, 0 at the title page and 1 at the last view. */
export function viewFraction(view: number, views: number): number {
  return views <= 1 ? 1 : clamp(view / (views - 1), 0, 1)
}

/** The view to open at for a remembered fraction, on this screen's pagination. */
export function viewAt(fraction: number, views: number): number {
  return clamp(Math.round(fraction * (views - 1)), 0, views - 1)
}
