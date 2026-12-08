import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Check } from '@/components/Icons'
import { LandingFooter, LandingHeader } from '@/components/landing/Chrome'
import { HomeworkStory } from '@/components/landing/Homework'
import { Phase } from '@/components/Phase'
import { Prose } from '@/components/reader/Prose'
import { BRAND } from '@/lib/brand'
import { COMING_SOON, HERO, SAMPLE_PAGE } from '@/lib/landing/copy'
import { SAMPLE_STORY } from '@/lib/landing/sample-story'
import { waitlistEnabled } from '@/lib/waitlist/mode'
import '../landing.css'

export const metadata: Metadata = {
  title: `A sample story — ${BRAND.app}`,
  description: 'Read one whole example bedtime story: two children, one question about gravity, and the true facts at the end.',
}

/**
 * /sample (issue #186): one whole example story, for a parent who wants to read before leaving
 * an email. Public, static, and labelled as an example at the top and the bottom. The words are
 * `lib/landing/sample-story.ts`; this page only sets them like the reader does, with no reader
 * controls, no account data and no client JavaScript. The action is the same one as the page
 * the visitor came from: the waitlist while places open a few at a time, the creator after.
 */
export default function SamplePage() {
  const waitlist = waitlistEnabled()
  const action = waitlist ? { href: '/#join', label: COMING_SOON.joinButton } : { href: '/new', label: HERO.cta }
  const story = SAMPLE_STORY

  return (
    <div className="lt">
      <LandingHeader sections={false} action={action} />

      <main id="main">
        <article className="ln-story" aria-labelledby="sample-h">
          <p className="ln-story-label">
            <Check width={14} height={14} /> {SAMPLE_PAGE.label}
          </p>
          <header className="ln-story-head">
            <h1 id="sample-h">{story.title}</h1>
            <p className="ln-story-sub">{story.subtitle}</p>
            <p className="ln-story-meta">{SAMPLE_PAGE.meta(story.asked, story.minutes)}</p>
            <div className="st-ornament" aria-hidden>
              <i />
              <Phase lit={0.28} size={13} />
              <i />
            </div>
          </header>

          {story.chapters.map((chapter, i) => (
            <section key={chapter.heading} className="st-chapter">
              <h2 className="st-chapter-h">{chapter.heading}</h2>
              <Prose text={chapter.text} dropCap={i === 0} />
            </section>
          ))}

          <p className="ln-story-end">{story.endingLine}</p>

          <section className="ln-story-facts" aria-labelledby="sample-facts-h">
            <h2 id="sample-facts-h">{SAMPLE_PAGE.factsHeadline}</h2>
            <p>{SAMPLE_PAGE.factsLead}</p>
            <ul>
              {story.trueFacts.map((fact) => (
                <li key={fact}>
                  <Check width={16} height={16} />
                  <Prose text={fact} />
                </li>
              ))}
            </ul>
          </section>

          <p className="ln-story-note">{SAMPLE_PAGE.note}</p>
        </article>

        <HomeworkStory />

        <section className="ln-why" aria-labelledby="sample-next-h">
          <h2 className="ln-h2" id="sample-next-h">
            {SAMPLE_PAGE.nextHeadline}
          </h2>
          <p className="ln-why-body">{SAMPLE_PAGE.nextBody}</p>
          <div className="lt-cta">
            <Link href={action.href} className="st-primary lt-primary ln-moon-button">
              {action.label} <ArrowRight />
            </Link>
            <Link href="/" className="st-textlink">
              {SAMPLE_PAGE.back}
            </Link>
          </div>
        </section>
      </main>

      <LandingFooter missionHref="/#mission" />
    </div>
  )
}
