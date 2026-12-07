import Link from 'next/link'
import { ArrowRight } from '@/components/Icons'
import { BRAND } from '@/lib/brand'
import { COMING_SOON, PROMISES_HEADLINE, PROMISES_LEAD, SAMPLE_LINK, WHY } from '@/lib/landing/copy'
import { LandingFooter, LandingHeader } from './Chrome'
import { Families, HowSteps, LandingIcon, Moons, Problem, Promises, SampleBook } from './Parts'
import { WaitlistForm } from './WaitlistForm'

/**
 * lastten.org while places open a few families at a time (issue #92, redesigned in issue #160):
 * one thing to do - join the waitlist. Issue #186 put the page in a story's order: what it is,
 * the bedtime problem, what a night with it looks like, why to trust us, what happens after you
 * leave an email (then the action again), what families say, and the close. Same header, footer,
 * book page, steps and promises as the homepage, which waits at /about (a footer link) until the
 * public launch.
 */
export function ComingSoon({
  justDeleted,
  kindle,
}: {
  justDeleted: boolean
  /** This server can send to a Kindle, so the shared promise may say so, as on the homepage. */
  kindle: boolean
}) {
  return (
    <div className="lt">
      <LandingHeader sections={false} action={{ href: '#join', label: COMING_SOON.joinButton }} />

      <main id="main">
        <section className="ln-hero" id="join">
          <div className="ln-hero-in">
            <div className="ln-hero-text">
              {justDeleted ? (
                <p role="status" className="lt-notice ln-notice">
                  Your account and everything in it has been deleted. Thank you for trying {BRAND.wordmark}.
                </p>
              ) : null}
              <p className="ln-soon">
                <LandingIcon name="moon" size={14} /> {COMING_SOON.soon}
              </p>
              <h1 className="lt-h1 ln-h1">
                {COMING_SOON.headline[0]}
                <em>{COMING_SOON.headline[1]}</em>
              </h1>
              <p className="lt-lead ln-lead">{COMING_SOON.lead}</p>
              <WaitlistForm />
              <p className="ln-signin">
                <Link href="/login" className="st-textlink">
                  {COMING_SOON.signIn}
                </Link>
              </p>
            </div>
            <SampleBook />
          </div>
        </section>

        <Problem />

        <section className="ln-band ln-raised" aria-labelledby="night-h">
          <div className="ln-in">
            <h2 className="ln-h2" id="night-h">
              {COMING_SOON.nightHeadline}
            </h2>
            <HowSteps />
          </div>
        </section>

        <section className="ln-band" aria-labelledby="promise-h">
          <div className="ln-in">
            <h2 className="ln-h2" id="promise-h">
              {PROMISES_HEADLINE}
            </h2>
            <p className="ln-sub ln-guide">{PROMISES_LEAD}</p>
            <Promises kindle={kindle} />
          </div>
        </section>

        <section className="ln-band ln-raised" aria-labelledby="next-h">
          <div className="ln-in">
            <h2 className="ln-h2" id="next-h">
              {COMING_SOON.next.headline}
            </h2>
            <ol className="ln-road ln-road-3">
              {COMING_SOON.next.stops.map((stop) => (
                <li key={stop.title}>
                  <span className="ln-stop">
                    <LandingIcon name={stop.icon} />
                  </span>
                  <h3>{stop.title}</h3>
                  <p>{stop.body}</p>
                  <span className="ln-who">{stop.who}</span>
                </li>
              ))}
            </ol>
            <div className="ln-after">
              <a href="#join" className="st-primary lt-primary">
                {COMING_SOON.joinAgain} <ArrowRight />
              </a>
              <span>{COMING_SOON.fine[0]}</span>
            </div>
          </div>
        </section>

        <Families />

        <section className="ln-why" id="mission" aria-labelledby="why-h">
          <Moons />
          <h2 className="ln-h2" id="why-h">
            {WHY.headline}
          </h2>
          <p className="ln-why-body">{WHY.body}</p>
          <p className="ln-stakes">{WHY.stakes}</p>
          <div className="lt-cta">
            <a href="#join" className="st-primary lt-primary ln-moon-button">
              {COMING_SOON.joinAgain} <ArrowRight />
            </a>
            <Link href="/sample" className="st-textlink">
              {SAMPLE_LINK}
            </Link>
          </div>
        </section>
      </main>

      <LandingFooter missionHref="#mission" about={{ href: '/about', label: COMING_SOON.more }} />
    </div>
  )
}
