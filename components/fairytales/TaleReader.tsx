'use client'

import Link from 'next/link'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ChevronLeft } from '@/components/Icons'
import { useWakeLock } from '@/components/reader/useWakeLock'
import { usePrefs } from '@/components/usePrefs'
import { readJson, saveTaleProgress, taleKey, TaleProgress, TEXT_SCALES, type Theme } from '@/lib/client/storage'
import { swipeDirection, type Point } from '@/lib/client/swipe'
import { srcSet, type Illustration, type SceneId, type Tale } from '@/lib/fairytales'
import { bookLayout, viewAt, viewCount, viewFraction, type BookLayout } from '@/lib/fairytales/layout'

/** One button that steps through the themes: the four-way toggle does not fit a phone's book bar. */
const THEME_CYCLE: readonly Theme[] = ['system', 'light', 'dark', 'night']
const THEME_LABEL: Record<Theme, string> = { system: 'Auto', light: 'Light', dark: 'Dark', night: 'Night' }

interface Props {
  tale: Tale
  plates: Partial<Record<SceneId, Illustration>>
  credits: string[]
}

/**
 * The old-book reader: real pages rather than a scroll. The text is laid out once in CSS
 * columns (one column = one page) and a page turn slides them along, so the browser does the
 * pagination and a text-size change simply re-flows the same book.
 */
export function TaleReader({ tale, plates, credits }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const flowRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLSpanElement>(null)
  const [layout, setLayout] = useState<BookLayout | null>(null)
  const [pages, setPages] = useState(0)
  const [view, setView] = useState(0)
  // Where the reader is, as a fraction of the book; survives re-pagination and reloads.
  const fraction = useRef<number | null>(null)
  const { prefs, setTextScaleIndex, setTheme } = usePrefs()
  useWakeLock(true)

  // The stage is whatever the bars leave; the book is sized from it.
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const rect = stage.getBoundingClientRect()
      const next = bookLayout(Math.floor(rect.width) - 16, Math.floor(rect.height) - 16)
      // A phone's address bar fires resizes that change nothing; keep the same object so the book does not re-count.
      setLayout((prev) => (prev && sameLayout(prev, next) ? prev : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(stage)
    return () => ro.disconnect()
  }, [])

  // Count pages: where the end marker lands, in page widths. Re-counted whenever the flow can
  // have changed - layout, text size, a font arriving, a picture loading.
  const count = useCallback(() => {
    const flow = flowRef.current
    const end = endRef.current
    if (!flow || !end || !layout) return
    const offset = end.getBoundingClientRect().left - flow.getBoundingClientRect().left
    setPages(Math.max(1, Math.floor(offset / layout.pageW) + 1))
  }, [layout])

  useLayoutEffect(count, [count, prefs.textScaleIndex])
  useEffect(() => {
    void document.fonts?.ready.then(count)
  }, [count])

  const perView = layout?.perView ?? 1
  const views = viewCount(pages, perView)

  // Re-pagination: stay at the same place in the story. The first time, that is the place
  // this device remembers.
  useLayoutEffect(() => {
    if (!pages) return
    if (fraction.current === null) {
      const saved = readJson(taleKey(tale.slug), TaleProgress, null)
      fraction.current = saved && saved.at < 1 ? saved.at : 0
    }
    setView(viewAt(fraction.current, views))
  }, [pages, views, tale.slug])

  const turn = useCallback(
    (to: number) => {
      const next = Math.min(Math.max(to, 0), views - 1)
      setView(next)
      fraction.current = viewFraction(next, views)
      saveTaleProgress(tale.slug, fraction.current)
    },
    [views, tale.slug],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      // Space on a focused button or link presses it; it must not turn the page as well.
      if (e.key === ' ' && target?.closest('button, a, [role=button]')) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) turn(view + 1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) turn(view - 1)
      else if (e.key === 'Home') turn(0)
      else if (e.key === 'End') turn(views - 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [turn, view, views])

  const swipeStart = useRef<Point | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    swipeStart.current = { x: e.clientX, y: e.clientY, t: e.timeStamp }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start) return
    const dir = swipeDirection(start, { x: e.clientX, y: e.clientY, t: e.timeStamp })
    if (dir) {
      turn(dir === 'next' ? view + 1 : view - 1)
      return
    }
    // A tap on the outer third of the book turns the page, as on an e-reader.
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if ((e.target as HTMLElement).closest('a, button')) return
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width
    if (x > 0.7) turn(view + 1)
    else if (x < 0.3) turn(view - 1)
  }

  const first = view * perView
  const visible = Array.from({ length: perView }, (_, i) => first + i).filter((p) => p < Math.max(pages, 1))
  const pageLabel =
    pages === 0
      ? 'Opening the book…'
      : visible.length > 1
        ? `Pages ${visible[0]! + 1}–${visible[visible.length - 1]! + 1} of ${pages}`
        : `Page ${first + 1} of ${pages}`
  const scaleIndex = prefs.textScaleIndex

  const geometry = layout
    ? ({
        '--ft-page-w': `${layout.pageW}px`,
        '--ft-page-h': `${layout.pageH}px`,
        '--ft-margin': `${layout.margin}px`,
        '--ft-margin-top': `${layout.marginTop}px`,
        '--ft-margin-bottom': `${layout.marginBottom}px`,
        '--ft-text-w': `${layout.textW}px`,
        '--ft-text-h': `${layout.textH}px`,
        '--ft-per-view': perView,
      } as React.CSSProperties)
    : undefined

  return (
    <main id="main" className="ft-reader" data-ready={pages > 0 ? 'yes' : 'no'}>
      <header className="ft-bar">
        <Link href="/fairytales" className="ft-bar-back">
          <ChevronLeft width={18} height={18} />
          <span>Fairy tales</span>
        </Link>
        <h1 className="ft-bar-title">{tale.title}</h1>
        <div className="ft-bar-tools">
          <div role="group" aria-label="Text size" className="ft-size">
            <button
              type="button"
              className="ft-tool"
              aria-label="Smaller text"
              disabled={scaleIndex <= 0}
              onClick={() => setTextScaleIndex(scaleIndex - 1)}
            >
              <span aria-hidden="true" className="ft-a-sm">A</span>
            </button>
            <button
              type="button"
              className="ft-tool"
              aria-label="Larger text"
              disabled={scaleIndex >= TEXT_SCALES.length - 1}
              onClick={() => setTextScaleIndex(scaleIndex + 1)}
            >
              <span aria-hidden="true" className="ft-a-lg">A</span>
            </button>
          </div>
          <button
            type="button"
            className="ft-tool ft-theme"
            onClick={() => setTheme(THEME_CYCLE[(THEME_CYCLE.indexOf(prefs.theme) + 1) % THEME_CYCLE.length]!)}
            aria-label={`Theme: ${THEME_LABEL[prefs.theme]}. Change theme`}
          >
            {THEME_LABEL[prefs.theme]}
          </button>
        </div>
      </header>

      <div className="ft-stage" ref={stageRef}>
        {layout && (
          <div
            className="ft-book"
            data-spread={perView === 2 ? 'yes' : 'no'}
            style={geometry}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (swipeStart.current = null)}
          >
            <div className="ft-paper" aria-hidden="true">
              {Array.from({ length: perView }, (_, i) => (
                <span key={i} className="ft-sheet" data-side={perView === 2 ? (i === 0 ? 'left' : 'right') : 'single'} />
              ))}
            </div>
            <div className="ft-viewport">
              <div
                ref={flowRef}
                className="ft-flow"
                style={{ transform: `translateX(${-view * perView * layout.pageW}px)` }}
              >
                <TitlePage tale={tale} />
                <TaleBody tale={tale} plates={plates} onPlateLoad={count} />
                <div className="ft-end">
                  <p className="ft-the-end">The End</p>
                  <p className="ft-ornament" aria-hidden="true">❦</p>
                  {credits.length > 0 && (
                    <div className="ft-colophon">
                      {credits.map((c) => (
                        <p key={c}>{c}</p>
                      ))}
                    </div>
                  )}
                  <p className="ft-end-links">
                    {/* Off-page until the last view; tabbing to it early would scroll the clipped book. */}
                    <Link href="/fairytales" tabIndex={view === views - 1 ? undefined : -1}>
                      Back to the shelf
                    </Link>
                  </p>
                  <span ref={endRef} className="ft-end-marker" />
                </div>
              </div>
            </div>
            {visible.map((p, i) =>
              p === 0 ? null : (
                <span key={p} aria-hidden="true">
                  <span className="ft-head" data-slot={i}>{tale.title}</span>
                  <span className="ft-folio" data-slot={i}>{p + 1}</span>
                </span>
              ),
            )}
          </div>
        )}
      </div>

      <nav className="ft-controls" aria-label="Pages">
        <button type="button" className="ft-turn" onClick={() => turn(view - 1)} disabled={view <= 0} aria-label="Previous page">
          <ArrowLeft width={20} height={20} />
        </button>
        <div className="ft-where">
          <span aria-live="polite" className="ft-where-label">{pageLabel}</span>
          <span className="ft-where-bar" aria-hidden="true">
            <span style={{ width: `${pages ? viewFraction(view, views) * 100 : 0}%` }} />
          </span>
        </div>
        <button
          type="button"
          className="ft-turn"
          onClick={() => turn(view + 1)}
          disabled={pages === 0 || view >= views - 1}
          aria-label="Next page"
        >
          <ArrowRight width={20} height={20} />
        </button>
      </nav>
    </main>
  )
}

function TitlePage({ tale }: { tale: Tale }) {
  return (
    <section className="ft-titlepage" aria-label="Title page">
      <p className="ft-ornament" aria-hidden="true">❧</p>
      <h2 className="ft-title">{tale.title}</h2>
      <p className="ft-rule" aria-hidden="true" />
      <p className="ft-origin">{tale.origin}</p>
      <p className="ft-imprint">The Last Ten · Fairy Tales</p>
    </section>
  )
}

function TaleBody({ tale, plates, onPlateLoad }: Omit<Props, 'credits'> & { onPlateLoad: () => void }) {
  const leadIndex = tale.body.findIndex((b) => b.kind === 'p')
  return (
    <>
      {tale.body.map((block, i) => {
        switch (block.kind) {
          case 'p': {
            const lead = i === leadIndex
            return (
              <p key={i} className={lead ? 'ft-p ft-lead' : 'ft-p'}>
                {inline(block.text)}
              </p>
            )
          }
          case 'verse':
            return (
              <p key={i} className="ft-verse">
                {block.lines.map((line, j) => (
                  <span key={j}>{inline(line)}</span>
                ))}
              </p>
            )
          case 'break':
            return (
              <p key={i} className="ft-break" aria-hidden="true">
                ⁂
              </p>
            )
          case 'art': {
            const plate = plates[block.scene]
            if (!plate) return null
            return (
              <figure key={i} className="ft-plate">
                {/* eslint-disable-next-line @next/next/no-img-element -- static files; the page height caps the size */}
                <img
                  src={plate.src}
                  srcSet={srcSet(plate)}
                  sizes="(max-width: 700px) 90vw, 420px"
                  alt={tale.scenes[block.scene]}
                  width={plate.width}
                  height={plate.height}
                  onLoad={onPlateLoad}
                />
              </figure>
            )
          }
        }
      })}
    </>
  )
}

/** `*word*` is the only markup a tale uses. */
function inline(text: string): ReactNode {
  const parts = text.split(/\*([^*]+)\*/)
  return parts.length === 1 ? text : parts.map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part))
}

function sameLayout(a: BookLayout, b: BookLayout): boolean {
  return (Object.keys(a) as (keyof BookLayout)[]).every((k) => a[k] === b[k])
}
