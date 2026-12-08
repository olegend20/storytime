/**
 * The blog (owner's request, 2026-12-07): short posts from the founder about how families use
 * The Last Ten. Posts are data here, not a CMS: each is reviewed in a pull request like any copy.
 *
 * Rules a post keeps, as the landing copy does: no claim of research, studies, experts or
 * percentages; no promise about how fast a story is made; nothing said about a child that the
 * parent did not say. Story excerpts are word for word from the app's story, except the child's
 * name, which is an example name unless the owner chooses otherwise.
 */

export type BlogBlock =
  | { kind: 'p'; text: string }
  | { kind: 'h2'; text: string }
  | { kind: 'excerpt'; from: string; text: string }
  | { kind: 'scenes'; items: ReadonlyArray<{ idea: string; scene: string }> }
  | { kind: 'benefits'; items: ReadonlyArray<{ title: string; body: string }> }

export interface BlogPost {
  slug: string
  title: string
  dek: string
  author: string
  /** ISO date, shown in the reader's words. */
  date: string
  minutes: number
  image: { src: string; width: number; height: number; alt: string; caption: string }
  blocks: ReadonlyArray<BlogBlock>
  /** Shown small at the end. */
  note: string
}

/** The example name used in story excerpts (the owner may choose his son's real first name). */
const NAME = 'Theo'

export const POSTS: ReadonlyArray<BlogPost> = [
  {
    slug: 'homework-into-a-bedtime-story',
    title: 'His science homework became his bedtime story',
    dek: 'One dense paragraph on matter and energy in plants. One story later, he could explain it back to me.',
    author: 'Dave, founder of The Last Ten and dad of four',
    date: '2026-12-08',
    minutes: 4,
    image: {
      src: '/blog/homework-sheet.webp',
      width: 1280,
      height: 963,
      alt: 'A 5th grade life science review sheet on matter and energy in plants, with the test date written on it in green pen.',
      caption: 'The homework: a whole science topic in one paragraph.',
    },
    blocks: [
      {
        kind: 'p',
        text:
          'My 10-year-old came home with a 5th grade science review sheet. The whole topic, matter and energy in ' +
          'plants, fit into one paragraph: plants need light and minerals, animals need food, food gives animals ' +
          'what they need for repair and growth, and plants get their material for growth "chiefly from air and ' +
          'water". Every word of it was right. Not much of it was sticking.',
      },
      {
        kind: 'p',
        text:
          'So I typed the topic into The Last Ten, the bedtime story app I have been building for my own children, ' +
          'and he read the story it wrote for him. Afterwards he understood those ideas in a lot more depth. It ' +
          'took the little the sheet had given him and made it stick. The sheet gave him the words. The story ' +
          'gave him the why.',
      },
      { kind: 'h2', text: 'What the story did with one paragraph' },
      {
        kind: 'p',
        text:
          'It started from what he already loves. He plays soccer, so the food chain became a passing drill: the sun ' +
          'takes the first pass, the grass passes to the rabbit, and the hawk finishes the move.',
      },
      {
        kind: 'excerpt',
        from: 'Chapter 2: The Passing Drill',
        text:
          `${NAME} crouched and scratched a diagram into the dirt with a twig. Circle for the sun. Arrow to a grass blade. ` +
          'Then he paused, scanning the field like a midfielder. "The grass passes to the rabbit," he said, drawing. ' +
          '"The rabbit passes to..." He looked up at the hawk.\n\n' +
          '"Talons finish the pass," said Tali. "That\'s a food chain. The sun\'s energy, moving mouth to mouth."',
      },
      {
        kind: 'p',
        text:
          'Then it put him in the room with the people who worked it out, with their real names and the real years. ' +
          'He watched a willow\'s soil being weighed, a candle relit in a jar with a green sprig, and two shelves of ' +
          'plants, one in the sun and one shut in a cupboard. And he was the one making the guesses.',
      },
      {
        kind: 'excerpt',
        from: 'Chapter 3: The Man Who Weighed Dirt (1648)',
        text:
          'The balance tipped. Barely. The needle eased over a whisker and stopped. The soil had hardly changed at all.\n\n' +
          `${NAME} stared at the scale, then the tree, then the scale again, doing the math twice. "Then the weight ` +
          'didn\'t come from the soil. It came from the water you kept pouring in. The tree is mostly rain?"',
      },
      {
        kind: 'scenes',
        items: [
          {
            idea: 'Plants get their material for growth mostly from air and water.',
            scene: 'Jan Baptist van Helmont weighs a willow\'s soil, 1648.',
          },
          {
            idea: 'Plants and animals both need air.',
            scene: 'Joseph Priestley\'s green sprig brings used-up air back to life, 1771.',
          },
          {
            idea: 'Plants need light to make their food.',
            scene: 'Jan Ingenhousz\'s sunny shelf against his dark cupboard, 1779.',
          },
          {
            idea: 'Food gives animals what they need to grow and heal, and energy to move and stay warm.',
            scene: 'A packet of sunshine passed from grass to rabbit to hawk, a little lost as heat at every pass.',
          },
        ],
      },
      {
        kind: 'p',
        text:
          'The story ended the way all of them do, with the true facts from the story listed at the bottom: 14 of ' +
          'them this time, from chlorophyll to food webs, to talk about together.',
      },
      { kind: 'h2', text: 'What it shows about The Last Ten' },
      {
        kind: 'benefits',
        items: [
          {
            title: 'Your child is the hero',
            body: 'They are in the story, doing the thinking, and the story is built from what they already love.',
          },
          {
            title: 'Any topic, including this week\'s homework',
            body: 'The Moon, sharks, a question from dinner, or the topic on a school sheet. Type it in and tonight\'s story is about that.',
          },
          {
            title: 'Real facts, woven in',
            body: 'Every story is written from a set of true facts and checked against them before you see it, then ends with those facts to talk about together.',
          },
          {
            title: 'Pitched at their age',
            body: 'A 10-year-old gets real history and real words like photosynthesis. A 4-year-old gets something gentler.',
          },
          {
            title: 'It remembers',
            body: 'Stories carry on from earlier ones. The leaf from his first plant story was still on his windowsill in this one.',
          },
          {
            title: 'Made for bedtime',
            body: 'Every story is checked to be safe for young children and to end calmly. The last ten minutes of the day, spent together.',
          },
        ],
      },
      {
        kind: 'p',
        text: 'If there is a topic on the fridge this week, try it as tonight\'s story.',
      },
    ],
    note: 'The names in the story excerpts are changed.',
  },
]

export function postBySlug(slug: string): BlogPost | undefined {
  return POSTS.find((p) => p.slug === slug)
}

export function postDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}
