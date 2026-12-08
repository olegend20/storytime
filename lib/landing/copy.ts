/**
 * The words on lastten.org (issue #17, rewritten for issue #160).
 *
 * Kept as data so a test can hold them to the design brief's rules: no claim about how fast a
 * story is made (generation time is not ours to promise), and nothing that reads as a research
 * finding, a statistic or an endorsement. Every promise names something the app already does;
 * `feature` says where, for the same test. Sending to a Kindle depends on the server having mail
 * set up, so those sentences are separate and the page only says them when it is true.
 *
 * Issue #160: the page answers a parent's questions in the order they ask them (what is it, what
 * does it look like, is it easy, is it safe, what about my child's details, what does it cost)
 * and says them in a parent's words, not ours. The emails keep their own words (`EMAIL`, below),
 * so a change to the page never silently changes a message already in people's inboxes.
 */
import { BRAND } from '@/lib/brand'
import billing from '@/config/billing.json'
import familyQuotes from '@/config/family-quotes.json'

/**
 * Issue #186: the sentence under both headlines says what gets easier for the parent. It makes
 * no promise of a story every night: the free plan is a few stories a month.
 */
const OPENING_LEAD =
  'A new story about whatever they’re curious about, with real facts woven in. All you do is read it aloud.'

/** Issue #186: the second, low-commitment action on both pages. It opens /sample. */
export const SAMPLE_LINK = 'Read a sample story'

/** /sample (issue #186): the words around the example story. The story itself is lib/landing/sample-story.ts. */
export const SAMPLE_PAGE = {
  label: 'An example story',
  meta: (asked: string, minutes: number) => `A parent asked: “${asked}” · About ${minutes} minutes to read aloud`,
  factsHeadline: 'True facts from the story',
  factsLead: 'A few discoveries to talk about together.',
  note: 'An example from a real family’s library. The names and a few small details are changed.',
  nextHeadline: 'Yours stars your own children.',
  nextBody: 'Tell us what they’re wondering about, and tonight’s story is about that.',
  back: 'Back to the start',
} as const

/**
 * /sample: the homework example under the sample story (owner's request, 2026-12-07; mock-up,
 * not yet approved). The story's words are lib/landing/homework-story.ts. No timing claim (the
 * story was read after the quiz), and the child is the founder's own son, said as "our".
 */
export const HOMEWORK = {
  label: 'Another real story: homework',
  headline: 'It works for homework too.',
  lead:
    'Our own son brought home a 5th grade science review sheet. We typed its topic in, and that night’s ' +
    'story starred him. The sheet gave him the words. The story helped the ideas stick.',
  sheetEyebrow: '5th grade science · Review sheet',
  sheetTitle: 'Matter and energy in plants',
  sheetLead: 'Know and understand:',
  becomes: 'became tonight’s story',
  storyMeta: (age: number, minutes: number, facts: number) =>
    `Age ${age} · About ${minutes} minutes to read aloud · ${facts} true facts`,
  scenesHeadline: 'Every idea on the sheet became a scene',
  note: 'From our own family’s library. His name is changed.',
  try: 'Got a topic from school? Type it in the same way.',
} as const

export const HERO = {
  /** [before, the emphasised words] - a tuple, so an edit cannot silently lose the split. */
  headline: ['Tonight’s bedtime story, ', 'starring your child.'] as const,
  lead: OPENING_LEAD,
  cta: 'Make tonight’s book',
  secondary: SAMPLE_LINK,
} as const

/**
 * Issue #186: the bedtime problem, named before the answer. One problem, said three ways: what
 * happens, what the child still wants, and what is lost. The two questions are ones the page's
 * own pictures answer (`HOW.picture`), and a test keeps them so.
 */
export const PROBLEM = {
  headline: 'By bedtime, you’ve run out of stories. They haven’t run out of questions.',
  points: [
    { icon: 'book', text: 'It’s the same three books again, and you’re too tired to make one up.', note: null },
    { icon: 'bulb', text: 'But their head is still full of questions.', note: 'Why does the Moon glow? How do bees make honey?' },
    { icon: 'clock', text: 'And the last ten minutes of the day, when they’re all ears, go to waste.', note: null },
  ],
  bridge:
    'So we turn whatever they’re wondering about into tonight’s story, with true facts woven in. ' +
    'They fall asleep knowing something new.',
} as const

/** A fictional example, labelled as one on the page. Never a real child's name. */
export const SAMPLE = {
  label: 'An example story',
  caption: 'An example story. Yours stars your own children.',
  tag: 'Your children, by first name',
  byline: 'A story starring Milo & Juno',
  title: 'Milo & Juno and the Moon’s Secret',
  /** The two names in the sample, marked on the page so a parent sees whose story it is. */
  names: ['Milo', 'Juno'] as const,
  paragraphs: [
    'Milo was pulling the blanket up, chin-high, when Juno noticed a little silver light on the windowsill.',
    '“I think the Moon has left us a question,” Juno whispered.',
  ],
  factLabel: 'A true fact from this story',
  fact: 'The Moon makes no light of its own. Moonlight is sunlight, bouncing off the Moon.',
} as const

/**
 * The three steps, each drawn as a small picture of the real story screen. The feelings and
 * lengths are copies of the creator's own (`TONE_LABELS`, `LengthMinutes`), written out here so
 * the waitlist page's browser bundle does not carry the story form's code; a test keeps them
 * equal, so the picture cannot promise a choice the app does not offer.
 */
export const HOW = {
  headline: 'Three steps, then the best part: reading.',
  lead: 'Sign in with your email, no password. Add your children once, and every night after is the same three steps.',
  steps: [
    {
      title: 'Choose who’s the hero',
      body: 'One child or several. You only type their names the first time.',
    },
    {
      title: 'Pick what to wonder about',
      body: 'Anything they’re curious about, or tap an idea. Then choose a feel and a length.',
    },
    {
      title: 'Read it together',
      body: 'You read it aloud. A few true facts at the end give you something to talk about before lights out.',
    },
  ],
  picture: {
    who: 'Who’s in tonight’s story?',
    initials: ['M', 'J'] as const,
    add: 'Add',
    topic: 'Why does the Moon glow?',
    ideas: ['The deep sea', 'Volcanoes', 'How bees make honey'],
    feels: ['Calm & sleepy', 'Funny'],
    lengths: [5, 10, 15] as const,
    lengthUnit: 'min',
    reading: '…and the Moon smiled down, borrowing the Sun’s light for one more night.',
  },
  aside: 'Every story is saved to your library, so you can read the favourites again and again.',
} as const

export type PromiseFeature =
  | 'no-payment'
  | 'text-only'
  | 'child-data-minimal'
  | 'true-facts'
  | 'no-engagement-mechanics'
  | 'library'
  | 'safety-checked'

type LandingPromise = { title: string; body: string; feature: PromiseFeature }

/** Issue #160: the four worries a parent has, each with its own icon on the page. */
export const PROMISES: ReadonlyArray<LandingPromise & { icon: 'shield' | 'bulb' | 'moon' | 'lock' }> = [
  {
    title: 'Gentle and safe',
    body: 'Every story follows rules written for young children, and a separate check reads it for anything too scary or unkind.',
    feature: 'safety-checked',
    icon: 'shield',
  },
  {
    title: 'Real things to learn',
    body: 'True facts are part of the story, then listed at the end so you can talk them over.',
    feature: 'true-facts',
    icon: 'bulb',
  },
  {
    title: 'Calm, not another screen',
    body: 'Just words for you to read aloud. No videos, no games, no streaks or alerts.',
    feature: 'no-engagement-mechanics',
    icon: 'moon',
  },
  {
    title: 'Private by default',
    body: 'First name, age, what they love and how they read. Never a surname, a photo or a location.',
    feature: 'child-data-minimal',
    icon: 'lock',
  },
]

export const PROMISES_HEADLINE = 'Made for bedtime, and for young children.'

/** Issue #186, owner's words confirmed 2026-12-06: who is behind it, before what it promises. */
export const PROMISES_LEAD = `We’re parents too. We built ${BRAND.wordmark} for our own children’s bedtime, and we still read it to them.`

/**
 * What families say (issue #186). Real words from real families only, kept in
 * config/family-quotes.json: a first name and the child's age, never a surname. The section is
 * drawn only when there are exactly three, so the page never shows a half-filled row.
 */
export interface FamilyQuote {
  text: string
  name: string
  child_age: number
}

export const FAMILY_QUOTES_SHOWN = 3
export const FAMILY_QUOTE_MAX_CHARS = 240

/** Why a quote may not go on the page, or null when it may. */
export function familyQuoteProblem(q: FamilyQuote): string | null {
  const text = q.text.trim()
  if (text.length < 20) return 'too short to say anything'
  if (text.length > FAMILY_QUOTE_MAX_CHARS) return `longer than ${FAMILY_QUOTE_MAX_CHARS} characters`
  if (!/^\p{Lu}[\p{L}’'-]{1,19}$/u.test(q.name)) return 'the name must be one first name'
  if (!Number.isInteger(q.child_age) || q.child_age < 2 || q.child_age > 12) return 'the child’s age must be a whole number from 2 to 12'
  return null
}

export function shownFamilyQuotes(list: ReadonlyArray<FamilyQuote> = familyQuotes.quotes): FamilyQuote[] {
  return list.length === FAMILY_QUOTES_SHOWN && list.every((q) => familyQuoteProblem(q) === null) ? [...list] : []
}

export const FAMILIES = {
  headline: 'What families say.',
  by: (q: FamilyQuote) => `${q.name}, parent of a ${q.child_age}-year-old`,
} as const

const SCREEN_QUESTION = 'Do we need a screen at bedtime?'

/** Said only when this server can actually send to a Kindle (`kindleConfigured()`). */
export const KINDLE = {
  promiseTitle: 'Calm, not another screen',
  promise: ' Stories can go to a Kindle, too.',
  question: SCREEN_QUESTION,
  answer: ' Or send the story to a Kindle and leave the phone outside.',
} as const

const FREE_QUESTION = 'Is it really free?'

export const QUESTIONS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: 'Who writes the stories?',
    a:
      'An AI model writes each one, fresh for your children, following rules written for young ' +
      'children: what a story may contain, how gentle it must be, and which facts it may use. ' +
      'You read it aloud, so the storyteller is always you.',
  },
  {
    q: 'What do you keep about my child?',
    a:
      'A first name, an age, the things they like, an optional reading level and any notes you ' +
      'choose to add, so the story can be about them. No surname, no birthday, no photo, no ' +
      'location. You can delete all of it at any time.',
  },
  {
    q: SCREEN_QUESTION,
    a: 'A phone in night mode works well: warm, dim, and it stays awake while you read.',
  },
  {
    q: FREE_QUESTION,
    a: 'Yes. There is a small daily limit on new stories; rereading the ones in your library is unlimited.',
  },
]

export const QUESTIONS_HEADLINE = 'Questions parents ask first.'

/**
 * The end of the page: what the parent gains, what is lost by waiting, and the action once more.
 * Issue #186: the headline was about our name; it is now about their evening. One calm line of
 * stakes, because this is a bedtime product.
 */
export const WHY = {
  headline: 'Make the last ten minutes the best ten.',
  stakes: 'The bedtime-story years go quickly. Don’t spend them on the same book.',
  body:
    'The last ten minutes of the day are the ones children remember: the day is done, and for a ' +
    'little while you have each other’s whole attention. We want those minutes to be easy to ' +
    'keep, even on the tired nights, and to leave your child a little more curious about the world.',
  moons: 'Ten moons, from new to full: one for each of the last ten minutes of the day',
} as const

// ---- Price (issue #160). Every number comes from config/billing.json. ------------------------

const FREE_PER_MONTH = billing.free.stories_per_month
const PLANS = Object.values(billing.plans)
  .map((p) => ({ stories: p.stories, usd: p.usd }))
  .sort((a, b) => a.usd - b.usd)
const ROLLOVER = billing.monthly_rollover_months

/**
 * What a plan covers, in nights rather than numbers. A plan that covers a story every night of
 * the longest month is "Every night"; anything less is "A few nights a week" (15 stories is
 * about 3-4 nights a week). Issue #160: the first draft called 15 stories "Most nights".
 */
export function nightsLabel(storiesPerMonth: number): string {
  return storiesPerMonth >= 31 ? 'Every night' : 'A few nights a week'
}

export interface PriceCard {
  key: string
  name: string
  price: string
  per: string | null
  what: string
  perks: string[]
  button: string
  /** The plan most families should look at first: drawn with a heavier border. */
  main: boolean
}

/** The one card shown while plans are not on sale. */
const FREE_CARD: PriceCard = {
  key: 'free',
  name: 'Free',
  price: '$0',
  per: null,
  what: 'New stories for your children',
  perks: ['A small daily limit on new stories', 'Every story saved to read again', 'A shelf of classic fairy tales', 'No card needed'],
  button: 'Start free',
  main: true,
}

export const PRICE = {
  free: {
    headline: 'Free for families.',
    lead: 'Make new stories, reread old ones, and read the fairy tales any time.',
    card: FREE_CARD,
  },
  paid: {
    headline: 'Start free. Upgrade if bedtime becomes a habit.',
    lead: 'Rereading the stories in your library is always free.',
    topUp: `Need a few more? ${billing.top_up.stories} extra stories for $${billing.top_up.usd}. They never expire.`,
  },
} as const

/** The cards the price section shows: one Free card until plans are on sale, then all of them. */
export function priceCards(paid: boolean): PriceCard[] {
  if (!paid) return [FREE_CARD]
  const free: PriceCard = {
    key: 'free',
    name: 'Free',
    price: '$0',
    per: null,
    what: `${FREE_PER_MONTH} new ${FREE_PER_MONTH === 1 ? 'story' : 'stories'} a month`,
    perks: ['Plus a shelf of classic fairy tales, free any time', 'No card needed to start'],
    button: 'Start free',
    main: false,
  }
  const plans = PLANS.map(
    (p, i): PriceCard => ({
      key: `plan-${p.stories}`,
      name: nightsLabel(p.stories),
      price: `$${p.usd}`,
      per: 'a month',
      what: `${p.stories} new stories a month`,
      perks: [
        ROLLOVER === 1 ? 'Unused stories carry over to the next month' : `Unused stories carry over for ${ROLLOVER} months`,
        'Cancel any time',
      ],
      button: `Choose $${p.usd}`,
      main: i === 0,
    }),
  )
  return [free, ...plans]
}

export function priceHeadline(paid: boolean): { headline: string; lead: string } {
  return paid ? PRICE.paid : PRICE.free
}

/** The three short lines under the hero's button. */
export function heroChips(paid: boolean): string[] {
  const free = `${FREE_PER_MONTH} free ${FREE_PER_MONTH === 1 ? 'story' : 'stories'} a month`
  return [paid ? free : 'Free for families', 'No adverts', 'No surnames or photos']
}

/** Once plans are on sale, "Is it really free?" becomes the question a subscriber asks. */
export const CANCEL_QUESTION = {
  q: 'Can I cancel?',
  a: 'Yes, any time, from Plans in your account. Your library stays, and so do the free stories each month.',
} as const

export function questionsFor(paid: boolean): ReadonlyArray<{ q: string; a: string }> {
  return QUESTIONS.map((x) => (paid && x.q === FREE_QUESTION ? CANCEL_QUESTION : x))
}

/**
 * The waitlist page (issue #92, rewritten for #160): what lastten.org says while places open a
 * few at a time. The same rules as the rest of the page apply, and the same test reads it.
 */
export const COMING_SOON = {
  soon: 'Opening to a few families at a time',
  headline: ['Bedtime stories ', 'starring your child.'] as const,
  // Issue #186: what the address is for is said by `fine`, right under the button.
  lead: OPENING_LEAD,
  joinLabel: 'Email for the waitlist',
  joinButton: 'Join the waitlist',
  joining: 'Adding you…',
  fine: ['We only use it to tell you when your place is ready.', 'No newsletters. We never share it.'],
  // Issue #95: joining sends a link; the address is on the list once it is confirmed.
  joinedTitle: 'Check your email.',
  joinedBody: 'We have sent you a link to confirm your place. If it is not in your inbox, look in spam.',
  joinError: 'We could not add you just now. Please try again in a moment.',
  badEmail: 'Please enter an email address we can write to.',
  signIn: 'Already have a place? Sign in',
  /** Issue #160: joining a waitlist raises its own questions. Issue #186: answered as three stops, not four. */
  next: {
    headline: 'What happens after you join.',
    stops: [
      { icon: 'mail', title: 'Leave your email, press our link', body: 'No password, nothing about your child yet. The link we send keeps your place, and works for 7 days.', who: 'You, now' },
      { icon: 'moon', title: 'We email you when it’s your turn', body: 'We’re letting families in a few at a time. Then it’s one tap to sign in.', who: 'Us, later' },
      { icon: 'book', title: 'Make your first story', body: 'Add your child’s first name and what they love, and read tonight’s story together.', who: 'You, at bedtime' },
    ],
  },
  nightHeadline: 'What a night with it looks like.',
  joinAgain: 'Join the waitlist',
  /** The fuller page stays one link away, in the footer (issue #186 gave its old spot to the sample story). */
  more: 'About the project',
  /** /waitlist/confirm (issue #95): the page the emailed link opens. */
  confirm: {
    eyebrow: 'The waitlist',
    title: 'Confirm your place',
    body: 'One press and you are on the list.',
    button: 'Confirm my place',
    confirming: 'Confirming…',
    doneTitle: 'You’re on the list.',
    doneBody: 'We’ll email you when your place is ready. Sleep well.',
    badTitle: 'That link has expired or was already used.',
    badBody: 'If you pressed Confirm before, you are already on the list. If not, join again and we will send a fresh link.',
    again: 'Join the waitlist',
    error: 'We could not confirm that just now. Please try again in a moment.',
  },
} as const

/**
 * The promises the invite email makes (issue #98). The email keeps its own list, worded as it
 * was before issue #160, so the redesign changed no message in anyone's inbox.
 */
export const INVITE_PROMISES: ReadonlyArray<LandingPromise> = [
  { title: 'Free for families', body: 'Free to make, free to reread.', feature: 'no-payment' },
  { title: 'Words, not screens', body: 'Text only. No videos, nothing to buy, no adverts.', feature: 'text-only' },
  {
    title: 'Only what a story needs',
    body: 'First name, age, what they love and how they read. Never a surname, a photo or a location.',
    feature: 'child-data-minimal',
  },
  {
    title: 'Calm by design',
    body: 'No streaks, no badges, no notifications. It is bedtime.',
    feature: 'no-engagement-mechanics',
  },
]

/**
 * The words in our emails (issue #98), held to the same rules as the pages. Each email is one
 * action with one button, then a little of the project's own words. Sign-in mail is sent by
 * Supabase from supabase/templates/, which are generated from these (lib/email/auth-templates.ts).
 */
export const EMAIL = {
  confirm: {
    subject: `Confirm your place on the waitlist for ${BRAND.wordmark}`,
    preheader: 'One press and you are on the list.',
    eyebrow: 'The waitlist',
    headline: ['One press and you are ', 'on the list.'] as const,
    lead: `Someone, hopefully you, asked to join the waitlist for ${BRAND.wordmark} with this address. Confirm it was you and we will keep your place.`,
    button: 'Confirm my place',
    note: 'The link works for 7 days. We will email you again when your place is ready.',
    reason: 'If this was not you, ignore this email and we will forget the address.',
  },
  invite: {
    subject: `You’re in: your place at ${BRAND.wordmark} is ready`,
    preheader: 'Thank you for waiting. Tonight’s bedtime story can star your child.',
    eyebrow: 'Your place is ready',
    headline: ['Tonight, the last ten minutes ', 'are theirs.'] as const,
    lead: `Thank you for waiting. Your place at ${BRAND.wordmark} is open: a bedtime story where your child is the hero, with something true to wonder about.`,
    button: 'Start tonight’s story',
    chips: 'Free for families · No password · No adverts',
    note: 'Use this email address and we will send you a sign-in link. There is nothing to remember.',
    reason: `You joined the waitlist for ${BRAND.wordmark} with this address.`,
    help: 'Questions? Our answers are at',
    /** The site's own sample, labelled as one. Never a real child's name. */
    sample: {
      eyebrow: 'A peek at tonight',
      title: ['A book with your child ', 'in it.'] as const,
      label: 'A sample of a bedtime book',
      bookTitle: SAMPLE.title,
      byline: SAMPLE.byline,
      paragraphs: SAMPLE.paragraphs,
      factLabel: SAMPLE.factLabel,
      fact: SAMPLE.fact,
      caption: 'Yours will star your own children, by first name, and end with a few true facts to talk about.',
    },
    promisesEyebrow: 'What you can count on',
    promises: INVITE_PROMISES,
    close: ['Tonight, keep the last ', 'ten.'] as const,
  },
  signIn: {
    subject: `Your sign-in link for ${BRAND.wordmark}`,
    preheader: 'Press the button to sign in. No password needed.',
    eyebrow: 'Sign in',
    headline: ['Your sign-in link ', 'is here.'] as const,
    lead: 'Press the button to sign in. There is no password to remember.',
    button: 'Sign in',
    note: 'The link works once and expires after a short while. You can always ask for a new one.',
    reason: 'If you did not ask to sign in, ignore this email. Nothing changes.',
  },
  /** Below the confirm email's button: why the project exists. */
  why: {
    eyebrow: 'Why we are building it',
    title: ['No encyclopedia on the shelf? Tonight’s story ', 'is one.'] as const,
    body:
      'There may be no encyclopedia in the house any more, but there is still bedtime. Let the ' +
      'story be where your child learns about anything their mind can imagine: the deep sea, ' +
      'the Moon, how a bee makes honey, the question they asked at dinner.',
    points: [
      { title: 'For your child', body: 'A story with them at the centre, and something true to wonder about.' },
      { title: 'For you', body: 'An easy, lovely way to end the day, even on the tired nights.' },
      { title: 'For both of you', body: 'Something new to talk about before the light goes out.' },
    ],
  },
  /** Below the invite's button: the first night, step by step. */
  how: {
    eyebrow: 'How it works',
    title: ['A new book, about them, ', 'every night.'] as const,
    body: 'Then it lives in your library, free to read again.',
    points: [
      { title: 'Choose tonight’s heroes', body: 'Your children, by first name. Once they’re saved, it’s a single tap.' },
      {
        title: 'Pick something to wonder about',
        body: 'The Moon, the deep sea, why volcanoes erupt — or the question they asked at dinner.',
      },
      {
        title: 'Read it together',
        body: 'A story written for them, with a few true facts to talk about before lights out.',
      },
    ],
  },
  /** Below the sign-in button: one quiet line, so a link email is still ours. */
  tonight: {
    eyebrow: BRAND.project,
    title: ['Tonight, keep the last ', 'ten.'] as const,
    body: 'A story with them at the centre, and something true to talk about before the light goes out.',
  },
} as const

/**
 * Issue #135: the invite email's lines that say the product is free, as they read once billing
 * is on (`BILLING_ENABLED`), so "Free for families" can never be sent while plans are on sale.
 */
const FREE_WORD =
  (['Zero', 'One', 'Two', 'Three', 'Four', 'Five'] as const)[FREE_PER_MONTH] ?? String(FREE_PER_MONTH)
/** "Three free stories", or "One free story". */
const FREE_STORIES = `${FREE_WORD} free ${FREE_PER_MONTH === 1 ? 'story' : 'stories'}`

export const PAID = {
  promise: {
    title: `${FREE_STORIES} every month`,
    body: `Plus the fairy tales, free any time. More from $${PLANS[0]?.usd ?? 0} a month. Rereading is always free.`,
  },
  chips: `${FREE_STORIES} a month · No password · No adverts`,
  /** Issue #152: "nothing to buy" stops being true once plans are on sale. */
  textOnly: { title: 'Words, not screens', body: 'Text only. No videos, no adverts.' },
} as const

export function promisesFor<T extends { title: string; body: string; feature: PromiseFeature }>(
  paid: boolean,
  list: ReadonlyArray<T>,
): T[] {
  return list.map((p) =>
    !paid ? p : p.feature === 'no-payment' ? { ...p, ...PAID.promise } : p.feature === 'text-only' ? { ...p, ...PAID.textOnly } : p,
  )
}

export function inviteChips(paid: boolean): string {
  return paid ? PAID.chips : EMAIL.invite.chips
}

/** Every sentence a visitor can read, for the copy rules test. */
export function allLandingCopy(): string[] {
  const cards = [...priceCards(false), ...priceCards(true)]
  return [
    ...Object.values(HERO).map(String),
    SAMPLE.label, SAMPLE.caption, SAMPLE.tag, SAMPLE.byline, SAMPLE.title, ...SAMPLE.paragraphs, SAMPLE.factLabel, SAMPLE.fact,
    HOW.headline, HOW.lead, HOW.aside, ...HOW.steps.flatMap((s) => [s.title, s.body]),
    HOW.picture.who, HOW.picture.topic, HOW.picture.reading, ...HOW.picture.ideas,
    PROMISES_HEADLINE, ...PROMISES.flatMap((p) => [p.title, p.body]),
    QUESTIONS_HEADLINE, ...QUESTIONS.flatMap((x) => [x.q, x.a]), CANCEL_QUESTION.q, CANCEL_QUESTION.a,
    KINDLE.promise, KINDLE.answer,
    WHY.headline, WHY.stakes, WHY.body, WHY.moons,
    SAMPLE_PAGE.label, SAMPLE_PAGE.meta('a question', 10), SAMPLE_PAGE.factsHeadline, SAMPLE_PAGE.factsLead, SAMPLE_PAGE.note,
    SAMPLE_PAGE.nextHeadline, SAMPLE_PAGE.nextBody, SAMPLE_PAGE.back,
    HOMEWORK.label, HOMEWORK.headline, HOMEWORK.lead, HOMEWORK.sheetEyebrow, HOMEWORK.sheetTitle, HOMEWORK.sheetLead,
    HOMEWORK.becomes, HOMEWORK.storyMeta(10, 10, 14), HOMEWORK.scenesHeadline, HOMEWORK.note, HOMEWORK.try,
    SAMPLE_LINK, PROBLEM.headline, PROBLEM.bridge, ...PROBLEM.points.flatMap((x) => (x.note ? [x.text, x.note] : [x.text])),
    PROMISES_LEAD, FAMILIES.headline, ...shownFamilyQuotes().flatMap((q) => [q.text, FAMILIES.by(q)]),
    PRICE.free.headline, PRICE.free.lead, PRICE.paid.headline, PRICE.paid.lead, PRICE.paid.topUp,
    ...cards.flatMap((c) => [c.name, c.what, c.button, ...c.perks]),
    ...heroChips(false), ...heroChips(true),
    COMING_SOON.soon, COMING_SOON.headline.join(''), COMING_SOON.lead, COMING_SOON.joinLabel,
    COMING_SOON.joinButton, COMING_SOON.joining, ...COMING_SOON.fine,
    COMING_SOON.joinedTitle, COMING_SOON.joinedBody, COMING_SOON.joinError, COMING_SOON.badEmail,
    COMING_SOON.signIn, COMING_SOON.next.headline,
    ...COMING_SOON.next.stops.flatMap((s) => [s.title, s.body, s.who]),
    COMING_SOON.nightHeadline, COMING_SOON.joinAgain, COMING_SOON.more,
    ...Object.values(COMING_SOON.confirm),
    ...INVITE_PROMISES.flatMap((p) => [p.title, p.body]),
    PAID.promise.title, PAID.promise.body, PAID.chips, PAID.textOnly.title, PAID.textOnly.body,
    ...[EMAIL.confirm, EMAIL.invite, EMAIL.signIn].flatMap((m) => [
      m.subject, m.preheader, m.eyebrow, m.headline.join(''), m.lead, m.button, m.note, m.reason,
    ]),
    EMAIL.why.eyebrow, EMAIL.why.title.join(''), EMAIL.why.body, ...EMAIL.why.points.flatMap((p) => [p.title, p.body]),
    EMAIL.how.title.join(''), EMAIL.how.body, ...EMAIL.how.points.flatMap((p) => [p.title, p.body]),
    EMAIL.tonight.title.join(''), EMAIL.tonight.body,
    EMAIL.invite.chips, EMAIL.invite.help, EMAIL.invite.sample.eyebrow, EMAIL.invite.sample.title.join(''),
    EMAIL.invite.sample.label, EMAIL.invite.sample.caption, EMAIL.invite.promisesEyebrow, EMAIL.invite.close.join(''),
  ]
}
