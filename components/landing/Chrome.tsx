import Link from 'next/link'
import { BRAND } from '@/lib/brand'
import { ThemeToggle } from '@/components/ThemeToggle'

/**
 * The header and footer of lastten.org's public pages - the homepage and, while places open a
 * few at a time, the coming-soon page (issue #92) - so the two can never drift apart.
 */
export function LandingHeader({
  sections,
  action,
}: {
  sections: boolean
  /** Issue #186: the page's one main action, in the top bar too (hidden on a phone, where the opening's own button is on the first screen). */
  action?: { href: string; label: string }
}) {
  return (
    <header className="st-header">
      <div className="st-header-in">
        <Link href="/" className="st-brand" aria-label={`${BRAND.wordmark}, home`}>
          <span className="st-wordmark">{BRAND.wordmark}</span>
          <span className="st-byline">{BRAND.wordmarkByline}</span>
        </Link>
        <nav className="st-nav" aria-label="Main">
          {sections ? (
            <>
              <a href="#how" className="st-navlink st-hide-sm">
                How it works
              </a>
              <a href="#price" className="st-navlink st-hide-sm">
                Price
              </a>
            </>
          ) : null}
          <Link href="/login" className="st-navlink">
            Sign in
          </Link>
          {action ? (
            <Link href={action.href} className="ln-navcta">
              {action.label}
            </Link>
          ) : null}
        </nav>
      </div>
    </header>
  )
}

export function LandingFooter({ missionHref, about }: { missionHref: string; about?: { href: string; label: string } }) {
  return (
    <footer className="st-footer">
      <div className="st-footer-in">
        <span>
          {BRAND.project} · Bedtime stories for curious children.
        </span>
        <span className="st-footer-links">
          <a href={missionHref}>Our mission</a>
          {about ? <Link href={about.href}>{about.label}</Link> : null}
          <Link href="/privacy">Privacy</Link>
          <ThemeToggle compact />
        </span>
      </div>
    </footer>
  )
}
