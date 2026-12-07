import Link from 'next/link'
import { ArrowRight, Check, ChevronDown } from '@/components/Icons'
import { BRAND } from '@/lib/brand'
import { LandingFooter, LandingHeader } from './Chrome'
import { Families, HowSteps, Moons, Problem, Promises, SampleBook } from './Parts'
import {
  COMING_SOON,
  HERO,
  heroChips,
  HOW,
  KINDLE,
  PRICE,
  priceCards,
  priceHeadline,
  PROMISES_HEADLINE,
  PROMISES_LEAD,
  questionsFor,
  QUESTIONS_HEADLINE,
  WHY,
} from '@/lib/landing/copy'

/**
 * lastten.org (issue #17, redesigned in issue #160): what it is, what a story looks like, how
 * easy it is, why it is safe, what it costs, and one thing to do about it. Issue #186 put it in
 * a story's order: the bedtime problem comes before the steps, the main action is in the top bar
 * and after the steps as well as at both ends, and a full sample story is the second link.
 *
 * A server component with no client JavaScript of its own: the moons arrive with a CSS stagger,
 * the questions are native <details>, and every link is a real link. The action points at the
 * creator: the proxy sends a signed-out visitor through sign-in and back (`/login?next=/new`), so
 * there is one path and no auth logic here. While the waitlist is on (issue #92) this page is
 * /about and every action is the coming-soon page's waitlist.
 */
export function Landing({
  justDeleted,
  kindle,
  waitlist = false,
  paid = false,
}: {
  justDeleted: boolean
  /** This server can send to a Kindle, so the page may say so. */
  kindle: boolean
  /** Issue #92: places open a few at a time, so every action joins the waitlist instead. */
  waitlist?: boolean
  /** Issue #135: plans are on sale (BILLING_ENABLED), so the page shows them and never says "free for families". */
  paid?: boolean
}) {
  const start = waitlist ? '/#join' : '/new'
  const cta = waitlist ? COMING_SOON.joinButton : HERO.cta
  const price = priceHeadline(paid)

  return (
    <div className="lt">
      <LandingHeader sections action={{ href: start, label: cta }} />

      <main id="main">
        <section className="ln-hero">
          <div className="ln-hero-in">
            <div className="ln-hero-text">
              {justDeleted ? (
                <p role="status" className="lt-notice ln-notice">
                  Your account and everything in it has been deleted. Thank you for trying {BRAND.wordmark}.
                </p>
              ) : null}
              <h1 className="lt-h1 ln-h1">
                {HERO.headline[0]}
                <em>{HERO.headline[1]}</em>
              </h1>
              <p className="lt-lead ln-lead">{HERO.lead}</p>
              <div className="lt-cta ln-cta">
                <Link href={start} className="st-primary lt-primary ln-moon-button">
                  {cta} <ArrowRight />
                </Link>
                <Link href="/sample" className="st-textlink">
                  {HERO.secondary}
                </Link>
              </div>
              <ul className="ln-chips" aria-label="At a glance">
                {heroChips(paid).map((chip) => (
                  <li key={chip}>
                    <Check width={14} height={14} /> {chip}
                  </li>
                ))}
              </ul>
            </div>
            <SampleBook />
          </div>
        </section>

        <Problem />

        <section className="ln-band ln-raised" id="how" aria-labelledby="how-h">
          <div className="ln-in">
            <h2 className="ln-h2" id="how-h">
              {HOW.headline}
            </h2>
            <p className="ln-sub">{HOW.lead}</p>
            <HowSteps />
            <div className="ln-after">
              <Link href={start} className="st-primary lt-primary">
                {cta} <ArrowRight />
              </Link>
              <span>{HOW.aside}</span>
            </div>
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

        <Families raised />

        <section className="ln-band" id="price" aria-labelledby="price-h">
          <div className="ln-in">
            <h2 className="ln-h2" id="price-h">
              {price.headline}
            </h2>
            <p className="ln-sub">{price.lead}</p>
            <ul className={paid ? 'ln-plans' : 'ln-plans ln-plans-one'}>
              {priceCards(paid).map((card) => (
                <li key={card.key} className={card.main ? 'ln-plan ln-plan-main' : 'ln-plan'}>
                  <span className="ln-plan-name">{card.name}</span>
                  <span className="ln-plan-price">
                    {card.price}
                    {card.per ? <small> {card.per}</small> : null}
                  </span>
                  <span className="ln-plan-what">{card.what}</span>
                  <ul className="ln-plan-perks">
                    {card.perks.map((perk) => (
                      <li key={perk}>
                        <Check width={14} height={14} /> {perk}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={waitlist ? '/#join' : card.key === 'free' ? '/new' : '/plans'}
                    className={card.main ? 'ln-plan-button ln-plan-button-main' : 'ln-plan-button'}
                  >
                    {waitlist ? COMING_SOON.joinButton : card.button}
                  </Link>
                </li>
              ))}
            </ul>
            {paid ? <p className="ln-topup">{PRICE.paid.topUp}</p> : null}
          </div>
        </section>

        <section className="ln-band ln-raised" aria-labelledby="faq-h">
          <div className="ln-in ln-faq">
            <h2 className="ln-h2" id="faq-h">
              {QUESTIONS_HEADLINE}
            </h2>
            <div className="lt-qs ln-qs">
              {questionsFor(paid).map((item, i) => (
                <details key={item.q} className="lt-q" open={i === 0}>
                  <summary>
                    <h3>{item.q}</h3>
                    <ChevronDown width={18} height={18} className="st-chev" />
                  </summary>
                  <p className="lt-a">
                    {item.a}
                    {kindle && item.q === KINDLE.question ? KINDLE.answer : ''}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="ln-why" id="mission" aria-labelledby="why-h">
          <Moons />
          <h2 className="ln-h2" id="why-h">
            {WHY.headline}
          </h2>
          <p className="ln-why-body">{WHY.body}</p>
          <p className="ln-stakes">{WHY.stakes}</p>
          <div className="lt-cta">
            <Link href={start} className="st-primary lt-primary ln-moon-button">
              {cta} <ArrowRight />
            </Link>
          </div>
        </section>
      </main>

      <LandingFooter missionHref="#mission" />
    </div>
  )
}
