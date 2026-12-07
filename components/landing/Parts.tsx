import { Check } from '@/components/Icons'
import { Phase } from '@/components/Phase'
import { FAMILIES, HOW, KINDLE, PROBLEM, PROMISES, SAMPLE, shownFamilyQuotes, WHY } from '@/lib/landing/copy'

/**
 * The pieces the homepage and the waitlist page share (issue #160), so the two can never tell a
 * parent different things: the example book page, the three steps drawn as small pictures of the
 * real story screen, the four promises, and the ten moons.
 */

type IconName = 'shield' | 'bulb' | 'moon' | 'lock' | 'mail' | 'link' | 'book' | 'clock'

const PATHS: Record<IconName, React.ReactNode> = {
  shield: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  bulb: <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  book: (
    <>
      <path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z" />
      <path d="M12 6v13.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
}

export function LandingIcon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  )
}

/** Marks the children's names in a paragraph of the example, so a parent sees whose story it is. */
function withNames(text: string) {
  const parts = text.split(new RegExp(`(${SAMPLE.names.join('|')})`))
  return parts.map((part, i) =>
    (SAMPLE.names as readonly string[]).includes(part) ? (
      <mark key={i} className="ln-name">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

/** The example book page, labelled as an example. The only place on either page with a name. */
export function SampleBook() {
  return (
    <figure className="st-sample ln-sample" aria-label={SAMPLE.label}>
      <div className="ln-book-wrap">
        <div className="st-book ln-book">
          <p className="st-book-by">{SAMPLE.byline}</p>
          <p className="st-book-title">{SAMPLE.title}</p>
          <div className="st-ornament" aria-hidden>
            <i />
            <Phase lit={0.28} size={13} />
            <i />
          </div>
          <div className="st-book-prose">
            <p className="st-dropcap">{withNames(SAMPLE.paragraphs[0])}</p>
            <p>{withNames(SAMPLE.paragraphs[1])}</p>
          </div>
        </div>
        <span className="ln-tag">
          <Check width={14} height={14} /> {SAMPLE.tag}
        </span>
        <div className="ln-fact">
          <span className="ln-fact-label">
            <Check width={14} height={14} /> {SAMPLE.factLabel}
          </span>
          <p>{SAMPLE.fact}</p>
        </div>
      </div>
      <figcaption className="ln-caption">{SAMPLE.caption}</figcaption>
    </figure>
  )
}

/** The three steps, each over a small drawing of that step in the real story screen. */
export function HowSteps() {
  const p = HOW.picture
  const moons = [1, 1, 0.6, 0, 0]
  return (
    <ol className="ln-steps">
      <li className="ln-step">
        <div className="ln-shot" aria-hidden>
          <span className="ln-mini">{p.who}</span>
          <div className="ln-row">
            {p.initials.map((initial) => (
              <span key={initial} className="ln-pill ln-on">
                <span className="ln-avatar">{initial}</span>
              </span>
            ))}
            <span className="ln-pill">
              <span className="ln-avatar">+</span>
              {p.add}
            </span>
          </div>
        </div>
        <StepText n={1} />
      </li>
      <li className="ln-step">
        <div className="ln-shot" aria-hidden>
          <div className="ln-field">{p.topic}</div>
          <div className="ln-row">
            {p.ideas.map((idea) => (
              <span key={idea} className="ln-pill">
                {idea}
              </span>
            ))}
          </div>
        </div>
        <StepText n={2} />
      </li>
      <li className="ln-step">
        <div className="ln-shot" aria-hidden>
          <div className="ln-row">
            {p.feels.map((feel, i) => (
              <span key={feel} className={i === 0 ? 'ln-pill ln-on' : 'ln-pill'}>
                {feel}
              </span>
            ))}
            <span className="ln-seg">
              {p.lengths.map((m, i) => (
                <span key={m} className={i === 1 ? 'ln-on' : undefined}>
                  {i === p.lengths.length - 1 ? `${m} ${p.lengthUnit}` : m}
                </span>
              ))}
            </span>
          </div>
          <div className="ln-reading">{p.reading}</div>
          <div className="ln-moonbar">
            {moons.map((lit, i) => (
              <Phase key={i} lit={lit} size={16} />
            ))}
          </div>
        </div>
        <StepText n={3} />
      </li>
    </ol>
  )
}

function StepText({ n }: { n: 1 | 2 | 3 }) {
  const step = HOW.steps[n - 1]!
  return (
    <div className="ln-step-text">
      <h3>
        <span className="ln-step-n" aria-hidden>
          {n}
        </span>
        {step.title}
      </h3>
      <p>{step.body}</p>
    </div>
  )
}

const TINTS = ['var(--tint-sage)', 'var(--tint-sand)', 'var(--tint-mist)', 'var(--tint-sage)']

/**
 * The bedtime problem (issue #186), right under the opening on both pages: the parent's evening
 * as it is, then one sentence that turns it into what the product does.
 */
export function Problem() {
  const tints = ['var(--tint-sand)', 'var(--tint-mist)', 'var(--tint-sage)']
  return (
    <section className="ln-band" id="problem" aria-labelledby="problem-h">
      <div className="ln-in">
        <h2 className="ln-h2" id="problem-h">
          {PROBLEM.headline}
        </h2>
        <ul className="ln-problem">
          {PROBLEM.points.map((point, i) => (
            <li key={point.text}>
              <span className="ln-icon" style={{ background: tints[i] }}>
                <LandingIcon name={point.icon} />
              </span>
              <p className="ln-problem-text">{point.text}</p>
              {point.note ? <p className="ln-problem-note">{point.note}</p> : null}
            </li>
          ))}
        </ul>
        <p className="ln-bridge">{PROBLEM.bridge}</p>
      </div>
    </section>
  )
}

/**
 * What families say (issue #186). Drawn only when config/family-quotes.json holds three real
 * quotes; with none, the page has no such section and no empty heading.
 */
export function Families({ raised = false }: { raised?: boolean }) {
  const quotes = shownFamilyQuotes()
  if (quotes.length === 0) return null
  return (
    <section className={raised ? 'ln-band ln-raised' : 'ln-band'} id="families" aria-labelledby="families-h">
      <div className="ln-in">
        <h2 className="ln-h2" id="families-h">
          {FAMILIES.headline}
        </h2>
        <ul className="ln-quotes">
          {quotes.map((q) => (
            <li key={q.text}>
              <figure>
                <blockquote>“{q.text}”</blockquote>
                <figcaption>{FAMILIES.by(q)}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** The four promises. The Kindle sentence is added only when this server can send to one. */
export function Promises({ kindle }: { kindle: boolean }) {
  return (
    <ul className="ln-promises">
      {PROMISES.map((p, i) => (
        <li key={p.title}>
          <span className="ln-icon" style={{ background: TINTS[i] }}>
            <LandingIcon name={p.icon} />
          </span>
          <h3>{p.title}</h3>
          <p>
            {p.body}
            {kindle && p.title === KINDLE.promiseTitle ? KINDLE.promise : ''}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** Ten moons, waxing from new to full: one for each of the last ten minutes of the day. */
export function Moons() {
  return (
    <figure className="lt-moons ln-moons">
      <div className="lt-moons-row" role="img" aria-label={WHY.moons}>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} style={{ animationDelay: `${300 + i * 140}ms` }}>
            <Phase lit={(i + 1) / 10} size={36} />
          </span>
        ))}
      </div>
    </figure>
  )
}
