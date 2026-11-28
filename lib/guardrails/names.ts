/**
 * Comparing character names (issue #27). Rule 7's one exception is granted by name, so the
 * comparison has to be strict about what a name is: whole words, never substrings, so that
 * "Ann" never stands for "Anna" and "pup" never unlocks "Chase the pup". A name's first word
 * is its distinguishing one: "Sonic" covers "Sonic the
 * Hedgehog", when that first word is a listed character on its own - which means a composite
 * blocklist entry ("Anna and Olaf") is waived by its first name alone, so every such Y must
 * also be listed on its own (Olaf is).
 */

import { blocklist } from './blocklist'

/** Lower-case words of letters and digits. NFKD then the marks dropped, so "Pokémon" is one word. */
function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '')
}

/** Letters and digits only, so "Spider-Man", "Spiderman" and "spider man" are one name. */
export function nameKey(name: string): string {
  return words(name).join('')
}

const STOP_WORDS = new Set(['the', 'and', 'of', 'a'])

/** The words of a name, lower-cased, without the connectives. */
export function nameTokens(name: string): string[] {
  return words(name).filter((w) => !STOP_WORDS.has(w))
}

/** The keys of every franchise name the output scan knows. */
const KNOWN_CHARACTER_KEYS = new Set((blocklist.output.franchise_characters ?? []).map(nameKey))

/** Whether a name, on its own, is one the output scan lists ("Sonic" is; "Princess" is not). */
export function isKnownCharacter(name: string): boolean {
  return KNOWN_CHARACTER_KEYS.has(nameKey(name))
}

/**
 * Whether a request names a listed character: the same key ("Spider-Man" / "Spiderman"), or
 * the request has the listed name's distinguishing word - its first - and the two names
 * are otherwise nested ("Sonic" / "Sonic the Hedgehog", "Mario and Luigi" / "Mario").
 * Words match whole or not at all, and a shared trailing word is not enough: "pup" names
 * neither "Chase the pup" nor "Marshall the pup". A request SHORTER than the listed name
 * covers it only if the request is itself a listed character: "Sonic" is, so it covers the
 * long form; "Princess" is not, so it covers neither Peach nor Leia.
 */
export function requestCovers(requested: string, listed: string): boolean {
  const kr = nameKey(requested)
  const kl = nameKey(listed)
  if (kr === '' || kl === '') return false
  if (kr === kl) return true
  const tr = nameTokens(requested)
  const tl = nameTokens(listed)
  if (tr.length === 0 || tl.length === 0) return false
  const have = new Set(tr)
  if (!have.has(tl[0]!)) return false
  const listedHas = new Set(tl)
  if (tr.every((w) => listedHas.has(w))) return tr.length >= tl.length || KNOWN_CHARACTER_KEYS.has(kr)
  return tl.every((w) => have.has(w))
}

/**
 * Whether a piece of text names the character: all of its words, whole, case-insensitive,
 * or the name run together. "Spider-Man" is in "Spider-Man waved" and "spiderman's web",
 * not in "the old man at the lighthouse".
 */
export function mentionsCharacter(text: string, name: string): boolean {
  const textWords = words(text)
  const have = new Set(textWords)
  const tokens = nameTokens(name)
  if (tokens.length === 0) return false
  if (tokens.every((w) => have.has(w))) return true
  const key = nameKey(name)
  return key.length >= 3 && textWords.some((w) => w === key)
}

/**
 * Kinds of make-believe creature from folklore, myth and fairy tales (issue #130). They
 * belong to no one, so a request for one is a topic, not a borrowed character: it must never
 * open rule 7's exception or put the borrowed-character notice on a story. Compared as
 * name keys, singular and plural, with a leading "the" ignored ("the Tooth Fairy").
 * A named creature from a film or book ("Ariel", "Toothless") is not on this list.
 */
const MAKE_BELIEVE_KINDS = new Set(
  [
    'mermaid', 'mermaids', 'merman', 'mermen', 'merperson', 'merpeople',
    'unicorn', 'unicorns', 'dragon', 'dragons', 'fairy', 'fairies', 'tooth fairy',
    'elf', 'elves', 'giant', 'giants', 'troll', 'trolls', 'gnome', 'gnomes',
    'pixie', 'pixies', 'pegasus', 'phoenix', 'phoenixes', 'yeti', 'yetis',
  ].map(nameKey),
)

/** Whether a name is only a kind of make-believe creature ("Mermaid", "the Tooth Fairy"). */
export function isMakeBelieveKind(name: string): boolean {
  const own = words(name)
  const rest = own[0] === 'the' ? own.slice(1) : own
  return rest.length > 0 && MAKE_BELIEVE_KINDS.has(rest.join(''))
}

/** The singular of a kind's word, where the real names below are keyed by it. */
const KIND_SINGULAR: Record<string, string> = {
  dragons: 'dragon',
  giants: 'giant',
  fairies: 'fairy',
  elves: 'elf',
  unicorns: 'unicorn',
  mermaids: 'mermaid',
  yetis: 'yeti',
}

/**
 * Real animals and things whose names hold a creature's word (issue #130, from the review of
 * PR #131): a Komodo dragon is a lizard, a giant squid a squid. The word just before or just
 * after the creature's word decides it, as whole words. These are real subjects with real
 * facts, so the writer must not be told that they are make-believe.
 */
const REAL_BEFORE: Record<string, ReadonlySet<string>> = {
  dragon: new Set(['komodo', 'bearded', 'sea', 'leafy', 'weedy', 'water', 'flying', 'blue']),
}
const REAL_AFTER: Record<string, ReadonlySet<string>> = {
  dragon: new Set(['fruit', 'fruits', 'fly', 'flies', 'boat', 'boats']),
  giant: new Set([
    'squid', 'squids', 'panda', 'pandas', 'tortoise', 'tortoises', 'sequoia', 'sequoias',
    'redwood', 'redwoods', 'octopus', 'octopuses', 'clam', 'clams', 'anteater', 'anteaters',
    'otter', 'otters', 'isopod', 'isopods', 'wave', 'waves', 'star', 'stars', 'planet',
    'planets', 'moth', 'moths', 'salamander', 'salamanders', 'pacific', 'manta', 'mantas',
    'oarfish', 'kelp', 'causeway', 'crab', 'crabs', 'spider', 'spiders', 'jellyfish',
    'weta', 'wetas', 'tube', 'worm', 'worms', 'eland', 'elands', 'armadillo', 'armadillos',
    'pumpkin', 'pumpkins', 'snail', 'snails', 'catfish', 'grouper', 'groupers',
  ]),
  fairy: new Set([
    'tern', 'terns', 'shrimp', 'shrimps', 'penguin', 'penguins', 'wren', 'wrens', 'armadillo',
    'armadillos', 'fly', 'flies', 'tale', 'tales', 'ring', 'rings', 'lights',
  ]),
  elf: new Set(['owl', 'owls']),
  unicorn: new Set(['fish']),
  mermaid: new Set(['purse', 'purses']),
  yeti: new Set(['crab', 'crabs']),
}

/** Whether the creature's word at `i` is part of a real thing's name ("Komodo dragons"). */
function namesRealThing(w: string[], i: number): boolean {
  const kind = KIND_SINGULAR[w[i]!] ?? w[i]!
  const before = w[i - 1]
  // "a mermaid's purse" is split into mermaid, s, purse.
  const after = w[i + 1] === 's' ? w[i + 2] : w[i + 1]
  return (
    (before !== undefined && (REAL_BEFORE[kind]?.has(before) ?? false)) ||
    (after !== undefined && (REAL_AFTER[kind]?.has(after) ?? false))
  )
}

/**
 * Whether a piece of text has a kind of make-believe creature in it, as whole words
 * ("mermaids", "the tooth fairy"). A real thing named after one does not count ("Komodo
 * dragons", "a giant squid", "fairy terns"), but a creature beside it still does ("a dragon
 * comes along to meet the Komodo dragons"). Only ever used next to the classifier's own
 * judgement, never instead of it.
 */
export function mentionsMakeBelieveKind(text: string): boolean {
  const w = words(text)
  return w.some(
    (word, i) =>
      (MAKE_BELIEVE_KINDS.has(word) && !namesRealThing(w, i)) ||
      // Two words as one kind ("tooth fairy"), but never a possessive's "s": "mermaid's" is
      // the word "mermaid", decided above.
      (w[i + 1] !== 's' && MAKE_BELIEVE_KINDS.has(word + (w[i + 1] ?? ''))),
  )
}

const MAX_NAME_WORDS = 4

/**
 * Keep only what the parent actually typed. The classifier extracts the names from the
 * topic, but what it returns is a model's list, and that list is what opens rule 7's
 * exception downstream - so code checks each one against the topic's own words, as runs:
 * "spider-man" and "Spider Man" both match "Spider-Man". A name the parent typed only the
 * start of ("Sonic" for the classifier's "Sonic the Hedgehog") is kept as the words they
 * typed. A name whose first word is not in the topic - from the child's likes, invented, or
 * "Captain America" on "the history of America" - is dropped, and so is one the parent typed
 * only a generic start of.
 */
export function namedInTopic(names: readonly string[], topic: string): string[] {
  const topicWords = words(topic)
  const runs = new Set<string>()
  for (let i = 0; i < topicWords.length; i++) {
    for (let n = 1; n <= MAX_NAME_WORDS && i + n <= topicWords.length; n++) {
      runs.add(topicWords.slice(i, i + n).join(''))
    }
  }
  const out: string[] = []
  for (const name of names) {
    // A kind of creature is a topic, never a character (issue #130).
    if (isMakeBelieveKind(name)) continue
    const own = words(name)
    if (own.length === 0 || nameTokens(name).length === 0) continue
    // The longest run of the name's leading words that the parent typed, if any.
    // Compared joined, so "Spider-Man", "Spider Man" and "spiderman" are the same run.
    let typed = 0
    for (let n = own.length; n >= 1; n--) {
      if (runs.has(own.slice(0, n).join(''))) {
        typed = n
        break
      }
    }
    // A trailing connective ("Sonic the"), a lone one, or a two-letter fragment is not a name.
    while (typed > 0 && STOP_WORDS.has(own[typed - 1]!)) typed--
    if (typed === 0) continue
    const kept = own.slice(0, typed)
    if (kept.join('').length < 3) continue
    if (typed === own.length) {
      out.push(name.trim())
      continue
    }
    // Only part of the name was typed. That part stands on its own only when it is a
    // character in its own right ("Sonic" for "Sonic the Hedgehog"); a generic start
    // ("Princess" for "Princess Peach", "Captain", "Iron") names nobody and is dropped.
    const typedName = kept.map(capitalise).join(' ')
    if (isKnownCharacter(typedName)) out.push(typedName)
  }
  return out
}

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}
