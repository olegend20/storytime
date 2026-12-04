import type { Metadata } from 'next'
import Link from 'next/link'
import { PrivacyPromises } from '@/components/PrivacyCopy'
import { childAidsEnabled } from '@/lib/children/aids'

export const metadata: Metadata = {
  title: 'Privacy — StoryTime',
  description: 'What StoryTime stores about your children, and how to delete all of it.',
}

/**
 * F11: the privacy page. The claims here are enforced elsewhere and each one is testable:
 *
 *  - "first names only"      -> `children` has no last_name/birthdate column (F11 VT,
 *                              test/int/schema.test.ts) and the field list is closed.
 *  - "behind your account"   -> every page showing child data is behind `proxy.ts`.
 *  - "one click to delete"   -> DELETE /api/account, verified by the F2 deletion VT.
 *  - "no third-party         -> there is no analytics script in `app/layout.tsx`.
 *     analytics"
 *  - "outside AI service    -> production sets ANTHROPIC_BASE_URL to the Understudy gateway
 *     keeps a copy"            with prompt capture on (issue #41, DECISIONS #182). The page
 *                              names no service or model provider: either can change.
 *
 * If any of those change, this page is wrong and must change with it.
 *
 * The "short version" renders `PrivacyPromises` from `components/PrivacyCopy.tsx` rather
 * than restating the promises, because the same list appears as a note on the home page and
 * two hand-written copies of a privacy promise will eventually disagree.
 */
export default function PrivacyPage() {
  // Issue #155: the things a child uses appear here only while the feature is switched on.
  // The wording is pending the owner's lawyer (see DEPLOY.md).
  const aids = childAidsEnabled()
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-12">
      <p className="m-0 text-sm">
        <Link href="/" className="underline underline-offset-2 opacity-70 hover:opacity-100">
          StoryTime
        </Link>
      </p>
      <h1 className="mt-3 mb-1 text-3xl font-semibold tracking-tight">Privacy</h1>
      {/* --fg-muted, not opacity: 60% opacity failed the WCAG contrast check (axe, F10 VT). */}
      <p className="mt-0 mb-8 text-sm" style={{ color: 'var(--fg-muted)' }}>
        Last updated 22 November 2026
      </p>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">Our privacy promise</h2>
        <PrivacyPromises />
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">If we can&apos;t make a story</h2>
        <p className="mt-0 mb-0 text-[0.95rem] leading-relaxed">
          If we turn a topic down, or a story fails partway through, it does not use one of your
          three stories for the day. The words that were turned down are kept for at most 24 hours,
          only to improve our safety checks, and then deleted.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">What we store about a child</h2>
        <p className="mt-0 text-[0.95rem] leading-relaxed">
          Exactly {aids ? 'six' : 'five'} things, and there is no database column for anything else:
        </p>
        <ul className="m-0 list-disc space-y-1.5 pl-5 text-[0.95rem] leading-relaxed">
          <li>
            <strong>First name</strong> — so the story can be about them by name. Optional:
            leave it blank and we&apos;ll choose a name for the stories instead.
          </li>
          <li>
            <strong>Age</strong> — a whole number, to pitch the vocabulary and how much peril
            the story is allowed. Not a birthday.
          </li>
          <li>
            <strong>Up to ten likes</strong> — short tags such as “football”, “dinosaurs”.
          </li>
          <li>
            <strong>An optional note</strong> — up to 300 characters, whatever you think helps.
          </li>
          <li>
            <strong>An optional reading level</strong> — younger, typical or older than their age.
          </li>
          {aids ? (
            <li data-testid="privacy-aids">
              <strong>Optionally, things they use</strong> — such as a wheelchair, glasses or
              hearing aids, ticked from a list, and one short thing you type. Only if you tick a box
              to agree. We use it only so their stories fit them, never store a diagnosis or the
              reason, and you can remove it at any time.
            </li>
          ) : null}
        </ul>
        <p className="mb-0 text-[0.95rem] leading-relaxed">
          Please keep the note about the story, not about the child&apos;s life: it is the one
          free-text field, and we would rather it never held anything you would mind us having.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">What we store about you</h2>
        <p className="mt-0 mb-0 text-[0.95rem] leading-relaxed">
          Your email address, so you can sign in — there is no password to lose. A family name
          and a timezone, both of which you choose. If you add one, your Kindle&rsquo;s
          Send-to-Kindle address, used only to email you a story you ask for. And the stories we made for you, with what
          each one cost us to generate.
        </p>
        <p className="mt-3 mb-0 text-[0.95rem] leading-relaxed">
          If you join the waitlist, we keep the email address you give us, when you joined, when
          you confirmed it and when your place opened - nothing else - so we can tell you when your
          place is ready. We email that address to check it is yours - at most once a day, and only
          when you ask to join. If nobody confirms it, we delete it after 7 days, or after 30 if our
          email to it could not be sent. Ask us and we will delete it sooner.
        </p>
        <p className="mt-3 mb-0 text-[0.95rem] leading-relaxed">
          If you send us feedback, we keep your answers, and your name and email only if you add
          them, so we can improve StoryTime and reply to you. We delete your name and email 90 days
          after you send it, and keep the answers without them. The form asks nothing about your
          child. Ask us and we will delete your feedback sooner.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">Who can see it</h2>
        <p className="mt-0 mb-0 text-[0.95rem] leading-relaxed">
          You. Every page and every API route that touches a child&apos;s details requires your
          session, and the database enforces the same rule a second time with row-level
          security, so one family&apos;s rows are not reachable from another family&apos;s
          account even if the application has a bug.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">Your children and AI</h2>
        <p className="mt-0 text-[0.95rem] leading-relaxed">
          We know many parents think carefully about AI, and especially about sharing anything
          about their children with it. We do too. So here is plainly how a story is made, and
          what leaves LastTen.org when it is.
        </p>
        <p className="text-[0.95rem] leading-relaxed">
          Our stories are written by AI models. When you ask for one, we send a short request to
          the outside AI services that run those models: one that compares models on quality and
          cost, and the company whose model writes the story. So the model that writes a story
          can change over time. The request holds only what the
          story needs to feel like it was written for your child:
        </p>
        <ul className="m-0 list-disc space-y-1.5 pl-5 text-[0.95rem] leading-relaxed">
          <li>the first name you gave each child, so they can be the hero;</li>
          <li>their age, so the words and the adventure suit them;</li>
          <li>their likes, any note you added, and their reading level;</li>
          {aids ? <li>if you added them, the things they use, such as a wheelchair;</li> : null}
          <li>the topic you typed.</li>
        </ul>
        <p className="text-[0.95rem] leading-relaxed">
          That is all. We collect as little about your children as we can, to protect who they
          are: there is no surname, birthday, school, photo or address to send, because we never
          ask for them. Your email address is never sent.
        </p>
        <p className="mb-0 text-[0.95rem] leading-relaxed">
          The service that compares models keeps a copy of each request and the story it wrote.
          Its published terms say it does not use them to train models for anyone else, and we
          can ask it to delete them. We never use
          your stories or your children&apos;s details to train any model ourselves.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">Analytics</h2>
        <p className="mt-0 mb-0 text-[0.95rem] leading-relaxed">
          None of the usual kind. No Google Analytics, no advertising pixels, no session
          recording, no third-party script that could follow a child around the web. We count
          page views in aggregate and nothing else.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-lg font-semibold">Deleting everything</h2>
        <p className="mt-0 text-[0.95rem] leading-relaxed">
          Settings → <strong>Delete account</strong>. It is immediate and it is a real delete,
          not a flag: your children&apos;s profiles, your series, your story bibles and every
          story go in one transaction, and your sign-in is removed with them. There is no
          restore, so we ask you to type the word first.
        </p>
        <p className="mb-0 text-[0.95rem] leading-relaxed">
          We keep one thing: the accounting rows that record what each generation cost, with the
          family reference stripped to null. They carry no name, no topic and no story text —
          just a model, a token count and a price — and we need them to know what the service
          costs to run.
        </p>
        <p className="mb-0 text-[0.95rem] leading-relaxed">
          The copies that service keeps of past requests are separate from your account, so
          deleting your account does not remove them. We can ask the service to delete them.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Children&apos;s privacy</h2>
        <p className="mt-0 mb-0 text-[0.95rem] leading-relaxed">
          StoryTime is for a parent to use with their children. The account belongs to the
          parent, children never sign in themselves, and we do not knowingly collect anything
          from a child directly.
        </p>
      </section>
    </main>
  )
}
