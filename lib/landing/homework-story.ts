/**
 * The homework example on /sample (owner's request, 2026-12-07): a real story from the owner's
 * own library, made from his son's 5th grade science review sheet ("Matter and Energy in
 * Plants"). Shown so a parent sees a second use: homework turned into tonight's story.
 *
 * Like the sample story, it is shown as the app wrote it, with one kind of change: the child's
 * name is an example name (`name`), never the real child's. The excerpt is chapter 3, word for
 * word apart from the name. The sheet itself is not shown, only its ideas, in our own words.
 *
 * Mock-up for the owner's approval: nothing here is on the live site until he says so.
 */
export const HOMEWORK_STORY = {
  /** Example name on the page, as Milo and Juno are on the sample story. */
  name: 'Theo',
  age: 10,
  title: 'Theo and the Sunshine Relay',
  subtitle: 'Following one sunbeam from a meadow to a bedroom rug',
  /** What the parent typed into the topic box. */
  asked: 'Matter and Energy in Plants and Animals',
  minutes: 10,
  trueFactCount: 14,
  excerpt: {
    heading: 'From chapter 3: The Man Who Weighed Dirt (1648)',
    paragraphs: [
      'Van Helmont looked up — the look of a man who had waited years for somebody to say exactly that. "The pot began with dried soil. I weighed it before I planted the willow shoot." He pointed at the sky. "After that, the tree got nothing but **rainwater**."',
      'The balance tipped. Barely. The needle eased over a whisker and stopped. The soil had hardly changed at all.',
      'Theo stared at the scale, then the tree, then the scale again, doing the math twice. "Then the weight didn\'t come from the soil. It came from the water you kept pouring in. The tree is mostly rain?"',
    ],
  },
  /** Each idea on the sheet, in our words, and the scene that taught it. */
  scenes: [
    {
      idea: 'A plant’s growth comes mostly from air and water, not soil.',
      scene: 'Chapter 3: weighing a willow’s soil with Jan Baptist van Helmont, 1648.',
    },
    {
      idea: 'Plants and animals both need air.',
      scene: 'Chapter 4: a green sprig brings used-up air back to life in Joseph Priestley’s jar, 1771.',
    },
    {
      idea: 'Plants need light to make their food.',
      scene: 'Chapter 5: Jan Ingenhousz’s sunny shelf against his dark cupboard, 1779.',
    },
    {
      idea: 'Food gives animals what they need to grow and heal, and energy to move and stay warm.',
      scene: 'Chapter 7: passing a packet of sunshine up the food chain, from grass to rabbit to hawk.',
    },
  ],
} as const
