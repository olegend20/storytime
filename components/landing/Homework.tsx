import { ArrowRight, Check } from '@/components/Icons'
import { Prose } from '@/components/reader/Prose'
import { HOMEWORK } from '@/lib/landing/copy'
import { HOMEWORK_STORY } from '@/lib/landing/homework-story'

/**
 * The homework example on /sample: the review sheet's ideas (re-set in our own words, never a
 * photo of the sheet), the story it became, and which scene taught which idea. A server
 * component with no client JavaScript, like the rest of the page.
 */
export function HomeworkStory() {
  const story = HOMEWORK_STORY
  return (
    <section className="ln-band ln-raised ln-hw" id="homework" aria-labelledby="homework-h">
      <div className="ln-in">
        <p className="ln-story-label">
          <Check width={14} height={14} /> {HOMEWORK.label}
        </p>
        <h2 className="ln-h2 ln-hw-h" id="homework-h">
          {HOMEWORK.headline}
        </h2>
        <p className="ln-sub">{HOMEWORK.lead}</p>

        <div className="ln-hw-pair">
          <div className="ln-hw-sheet">
            <p className="ln-hw-eyebrow">{HOMEWORK.sheetEyebrow}</p>
            <h3>{HOMEWORK.sheetTitle}</h3>
            <p className="ln-hw-know">{HOMEWORK.sheetLead}</p>
            <ul>
              {story.scenes.map((s) => (
                <li key={s.idea}>{s.idea}</li>
              ))}
            </ul>
          </div>

          <p className="ln-hw-arrow">
            <span>{HOMEWORK.becomes}</span>
            <ArrowRight width={18} height={18} />
          </p>

          <article className="ln-hw-story" aria-label={story.title}>
            <h3>{story.title}</h3>
            <p className="ln-hw-sub">{story.subtitle}</p>
            <p className="ln-hw-meta">{HOMEWORK.storyMeta(story.age, story.minutes, story.trueFactCount)}</p>
            <p className="ln-hw-ch">{story.excerpt.heading}</p>
            <div className="ln-hw-excerpt">
              <Prose text={story.excerpt.paragraphs.join('\n\n')} />
            </div>
          </article>
        </div>

        <h3 className="ln-hw-scenes-h">{HOMEWORK.scenesHeadline}</h3>
        <ol className="ln-hw-scenes">
          {story.scenes.map((s, i) => (
            <li key={s.idea}>
              <span className="ln-step-n" aria-hidden>
                {i + 1}
              </span>
              <div>
                <p className="ln-hw-idea">{s.idea}</p>
                <p className="ln-hw-scene">{s.scene}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className="ln-hw-try">{HOMEWORK.try}</p>
        <p className="ln-story-note">{HOMEWORK.note}</p>
      </div>
    </section>
  )
}
