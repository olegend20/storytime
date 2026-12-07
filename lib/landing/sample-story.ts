/**
 * The whole example story at /sample (issue #186).
 *
 * A real story from the owner's own library, picked by the owner (2026-12-06): the app wrote it
 * for two brothers who asked how gravity works. It is shown as the app wrote it, with three kinds
 * of change, all listed here so nobody has to guess (DECISIONS #305):
 *
 *  1. The children's names are the page's example names (`SAMPLE.names`), never a real child's.
 *  2. One question in chapter 3 is reworded. The story's own fact review had flagged the
 *     original ("what pulls hardest of all?" answered "Earth"): the Sun pulls harder.
 *  3. The family's private sign-off is "Sleep well".
 *
 * Nothing else is edited. The toys and the film hero the children love are named as the story
 * named them (owner's decision, 2026-12-06). It is data, not copy: `allLandingCopy()` does not include it, and its
 * own test (VT-SB3) holds it to the rules that fit a story.
 */
export const SAMPLE_STORY = {
  title: "Milo and Juno and the Invisible Pulling Game",
  subtitle: "A bedtime bounce through gravity, the Moon, and one giant leap in 1969.",
  /** The question the parent asked, shortened. */
  asked: "How gravity works, like when you jump and come back down",
  minutes: 10,
  chapters: [
    {
      heading: "Chapter 1: The Ball That Always Comes Home",
      text: "Milo bounced his soccer ball to a hip-hop beat. BOOM-boom-BOOM, boom-boom. Juno drew a shark with a purple crayon, stomping his feet to match.\n\nOn the carpet sat their Minecraft tower. Next to it glowed a tiny warm rock from last night's rumbly earthquake trip.\n\nMilo tossed the ball way up high. It hung in the air for one second. Then — THUD! — it landed right back in his hands.\n\n\"Why does it always come home?\" Milo asked. \"It never floats away.\"\n\nBZZZT! A tiny glowing robot popped up from behind the tower. It was Sprocket, drumming along to Milo's beat with its tiny metal fingers.\n\n\"That's **gravity**, friends!\" Sprocket said. \"Gravity is an invisible pull. It tugs on everything, even you and me.\"\n\n\"Even Lego bricks?\" Milo asked. He dropped one. Thump. Down it went, not up.\n\n\"Yup!\" said Sprocket. \"Earth's gravity pulls everything toward its middle. That's why things fall down, not float away.\"\n\nJuno giggled and dropped his crayon too. Thump. \"CHOMP CHOMP,\" he said, like a tiny shark eating the floor.\n\nSprocket tapped out a quick rhythm. A green swirly door glowed open behind the toy box. WHOOOOSH!\n\n\"Want to see gravity's whole game?\" Sprocket asked. \"Come on, at your very own regular size.\"\n\nMilo grabbed Juno's hand. Together they stepped through the swirling green door.",
    },
    {
      heading: "Chapter 2: The Apple Story",
      text: "They landed in a sunny apple orchard. Apples hung heavy on every branch.\n\nPLOP! One apple dropped and rolled near Milo's sneaker.\n\n\"People tell a story about a thinker named **Isaac Newton**,\" said Sprocket. \"They say he sat under a tree like this one, a long, long time ago. An apple bonked him on the head, and he started wondering why things always fall down.\"\n\n\"Did that really happen?\" Milo asked.\n\n\"That part might just be a fun tall tale,\" Sprocket said. \"But it's true that Newton figured out gravity pulls everything down, every single time.\"\n\nJuno pointed at the branches. \"One!\" PLOP. \"Two!\" PLOP. \"Three!\" PLOP. He counted every apple that fell.\n\n\"They never go up,\" Juno said proudly.\n\n\"Exactly,\" said Sprocket. \"Gravity's invisible pull always wins.\"\n\nMilo picked up a big apple and a tiny one. Both fell the exact same way when he let go.\n\n\"They're different sizes,\" Milo said, \"but they both still fall.\"\n\n\"Smart noticing,\" said Sprocket. \"So what makes a pull stronger? Let's find out.\"\n\nThe green door shimmered open again, humming like a drumbeat. WHOOOOSH!",
    },
    {
      heading: "Chapter 3: Big Pull, Little Pull",
      text: "They stepped onto a wide sandy beach. Waves rolled in, SPLOOSH, SPLOOSH.\n\nA giant gray boulder, a giant heavy rock, sat near the water. Next to it lay one tiny smooth pebble.\n\n\"Which one pulls harder?\" Sprocket asked.\n\nMilo hummed his beat, thinking hard. \"The big one,\" he guessed, \"because it's way heavier.\"\n\n\"CHALLENGE ACCEPTED, and you got it right!\" Sprocket cheered. \"The bigger and heavier something is, the stronger its invisible pull. That boulder pulls harder than the little pebble.\"\n\nJuno lit up. \"Like a whale shark!\" he said. \"A whale shark is way, way bigger than a tiny minnow fish.\"\n\n\"Exactly like that,\" Sprocket said, tapping a drumbeat of agreement. \"Guess what’s the biggest thing you’ve ever stood on?\"\n\n\"The whole entire Earth!\" Milo shouted, bouncing on his toes.\n\n\"You got it,\" said Sprocket. \"Earth is so big, its pull keeps your feet right on the ground, every single day.\"\n\nJuno stomped his feet to test it. They stayed put. He giggled.\n\n\"What else does Earth's big pull do?\" Milo asked.\n\nSprocket's eyes twinkled. \"Let's go look at the sky and find out.\"\n\nThe green door curled open once more. WHOOOOSH!",
    },
    {
      heading: "Chapter 4: The Moon's Invisible String",
      text: "They floated safely beside Sprocket, high above Earth, holding on tight.\n\nBelow them, a round gray Moon circled slowly around and around.\n\n\"Why doesn't the Moon just float away?\" Milo asked.\n\n\"Gravity again,\" said Sprocket. \"Earth's pull is like an invisible string. It holds the Moon close, so it circles Earth instead of zooming off.\"\n\nJuno gasped. \"It's like Spiderman's web! He swings, and the web pulls him right back toward the building.\"\n\n\"Exactly like that,\" Sprocket said, clapping its tiny metal hands. \"That circling path even has a name. It's called an **orbit**.\"\n\n\"OR-bit,\" Milo repeated, drumming the word like a beat. \"Or-bit, or-bit, or-bit.\"\n\n\"Want to try your own orbit?\" Sprocket asked.\n\nMilo grabbed Juno's hand. They ran in a big circle around Sprocket, around and around, giggling the whole time.\n\n\"See?\" said Sprocket. \"Just like the Moon, you came right back to where you started.\"\n\nJuno plopped down, dizzy and happy. \"Again!\" he shouted.\n\n\"First let's see an even bigger orbit,\" Sprocket said, tapping a new drumbeat.\n\nThe green door swirled open. WHOOOOSH!",
    },
    {
      heading: "Chapter 5: Earth's Big Loop Around the Sun",
      text: "Now they floated further out, past the Moon.\n\nA huge, bright, glowing Sun blazed below them. Tiny Earth looped slowly around it.\n\n\"Earth is doing laps!\" Milo said. \"Like when I run around the cone at soccer practice.\"\n\n\"That's a great way to picture it,\" said Sprocket. \"Gravity's pull between Earth and the Sun keeps Earth looping around it, over and over. That path is an orbit too.\"\n\n\"So Earth orbits the Sun,\" Milo said slowly, \"just like the Moon orbits Earth?\"\n\n\"You got it,\" Sprocket said. \"All the planets loop the Sun that same way.\"\n\n\"How many laps?\" Juno asked, holding up his fingers to count.\n\n\"One whole lap takes a whole year,\" Sprocket said.\n\nJuno counted on his fingers anyway. \"One... two... I don't got enough fingers!\"\n\nEveryone laughed. Sprocket tapped a silly little drum fill. BZZZT-ba-dum!\n\n\"Ready to feel gravity on the Moon itself?\" Sprocket asked.\n\n\"CHALLENGE ACCEPTED!\" Milo yelled.\n\nThe green door curled open below them, glowing bright. WHOOOOSH!",
    },
    {
      heading: "Chapter 6: Moon Bounces",
      text: "Their sneakers touched soft gray Moon dust. Everything felt strange and light.\n\nMilo took one tiny step. He soared up, way higher than he meant to, and floated back down slowly.\n\n\"WHOA!\" he shouted. \"Why am I so bouncy?\"\n\n\"The Moon's pull is much weaker than Earth's,\" Sprocket explained. \"It's only about one-sixth as strong. Like a gentle little nudge instead of a big strong hug.\"\n\nJuno tried a jump too. He soared up high, legs wiggling.\n\n\"SHARK DANCE!\" Juno yelled, giggling in the air.\n\nHe landed softly, slow as a feather falling.\n\n\"People who visit the Moon are called **astronauts**,\" Sprocket said. \"They float and bounce around, just like you two right now.\"\n\nMilo tried giant leaps across the gray dust, laughing every time he floated.\n\n\"This is the best playground ever,\" Milo said.\n\nJuno tried to count the jumps on his fingers but kept losing count, laughing too hard.\n\n\"Some real astronauts bounced on this very Moon,\" Sprocket said. \"Want to hear about them?\"\n\n\"YES!\" both boys shouted together.\n\nSprocket tapped a new rhythm, and the green door shimmered open nearby.",
    },
    {
      heading: "Chapter 7: Giant Leaps in July",
      text: "They peeked through the door at old, grainy pictures of astronauts in big puffy suits.\n\n\"These astronauts came all the way from Earth,\" Sprocket said. \"They walked right here on the Moon, in **July of 1969**.\"\n\n\"Nineteen sixty-nine,\" Milo repeated slowly. \"That's a long time ago.\"\n\nJuno held up his fingers. \"One, nine, six, nine,\" he counted, touching a finger for every number. \"Four numbers!\"\n\n\"Good counting,\" said Sprocket. \"They felt that same gentle Moon pull you two just felt. That's why they could take such giant, bouncy leaps.\"\n\n\"Were they scared?\" Milo asked.\n\n\"They were brave and ready,\" Sprocket said. \"They trained for a very long time before their big trip.\"\n\nMilo took one more giant leap, pretending to wave like an astronaut. Juno waved back, bouncing in place.\n\n\"I want to be an astronaut someday,\" Milo said.\n\n\"With gravity, you already are one, right now,\" Sprocket said, tapping a happy little drumbeat.\n\nJuno yawned a big yawn, his eyelids drooping.\n\n\"Sounds like someone's ready for home,\" Sprocket said gently.\n\nThe green door curled open, glowing soft and warm. WHOOOOSH!",
    },
    {
      heading: "Chapter 8: Back on the Carpet",
      text: "They tumbled back onto their bedroom carpet, right beside the Minecraft tower.\n\nMilo's soccer ball sat exactly where he'd left it. He gave it one little bounce. It came right back down into his hands.\n\n\"Gravity's invisible game is happening right here too,\" Milo said, smiling.\n\nSprocket held out a tiny gray pebble. It glowed faintly, like a little moon.\n\n\"This is a **keepsake**,\" Sprocket said. \"That means something you keep, so you remember a fun time.\"\n\nJuno took the pebble carefully and set it down next to the warm little rock from the night before.\n\n\"Now you have two,\" Sprocket said. \"One for rumbly earthquakes, one for gravity and bouncy Moon jumps.\"\n\nJuno yawned again, bigger this time. His eyes could barely stay open.\n\nMilo pulled his blanket up over both of them. \"Thanks for the trip, Sprocket,\" he whispered.\n\nSprocket's light dimmed low and soft, like a nightlight.\n\n\"Sleep well,\" Sprocket whispered back, tapping one last tiny drumbeat.\n\nThe green door curled shut and faded away.\n\nMilo and Juno snuggled down, safe and warm, dreaming of giant leaps and invisible pulls.",
    },
  ],
  trueFacts: [
    "**Gravity** is an invisible pull that tugs on everything, drawing things toward each other.",
    "**Earth's gravity** pulls everything toward its middle, which is why a dropped ball falls down instead of floating away.",
    "That same invisible pull is why your feet stay on the ground instead of floating off.",
    "The bigger and heavier something is, like a giant **boulder**, the stronger its invisible pull.",
    "Gravity's invisible pull is like a string holding the **Moon** close, so it circles around Earth.",
    "That same pull keeps **Earth** looping around the **Sun**, over and over, all year long.",
    "The **Moon's** pull is only about one-sixth as strong as Earth's, like a gentle nudge instead of a big hug.",
    "In **July of 1969**, astronauts from Apollo 11 walked on the Moon and felt that gentle bouncy pull themselves.",
  ],
  endingLine: "Goodnight, Milo. Goodnight, Juno. Sleep well.",
} as const
