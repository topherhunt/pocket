// The five nonhuman languages, design/pocket/systems/languages.md, as data and pure functions. scripts/check-pocket-language.mjs
// holds them to the doc.

import { mulberry32 } from '../sim/mathx.js'
import { BANDS, PEOPLES } from './trust.js'

export const TIERS = ['basic', 'advanced', 'fluent']

/** Each script is GLYPHS marks in its own Private Use Area block of the dialogue font, at the Latin advance width. */
export const GLYPHS = 36
export const SCRIPTS = {
  leafkin: { base: 0xe000, hue: '#7fae4a' },
  windsworn: { base: 0xe040, hue: '#c0633a' },
  mirefolk: { base: 0xe080, hue: '#2f9e93' },
  bonewardens: { base: 0xe0c0, hue: '#8fc6ec' },
  rememberers: { base: 0xe100, hue: '#c7b3ff' },
}

/** Phrasebooks you can find, by people; Fluent is only ever taught, and nobody sells the Rememberers'. */
export const PHRASEBOOKS = { leafkin: ['basic', 'advanced'], windsworn: ['basic', 'advanced'], mirefolk: ['basic', 'advanced'], bonewardens: ['basic', 'advanced'], rememberers: [] }

/** A word seen translated this many times is known for good. */
export const EXPOSURES = 5

// One lexicon for every language: a word's tier is how hard the idea is, not whose word it is.
const WORDS = {
  basic: `i you me we they he she it my your our their this that here there what who where when why how yes no not
    and or but a an the of to for in on at with from by up down out over under into is are was be do go come stay stop look see give take want need have know can will
    good bad big small more food water fire stone tree leaf river sky sun night day home friend trade
    creature creatures egg eggs shiny hello goodbye thanks please danger safe follow wait help
    don't can't i'm it's`,
  advanced: `pocket sealed seal free chain sing song glade aerie paddock hall halls deep elder sponsor promise
    secret steal stolen gift sick sickness seep corruption guardian ring mushroom feather bones flower flowers
    old young far near before after always never long ago carry word news heard saw`,
  fluent: `fold vault keystone builders tearing wardens warden mend broken grief remember remembered kin lineage
    truth lie bled first made`,
}

/** Bible §5's Names: what each people calls itself, by context. */
export const SELF = {
  humans: { nation: 'Islanders', household: 'Islanders', lineage: 'Wreckborn' },
  leafkin: { nation: 'Leafkin', household: 'the Song', lineage: 'the Hidden' },
  windsworn: { nation: 'Windsworn', household: 'the Aerie', lineage: 'Kestrel-kin' },
  mirefolk: { nation: 'Mirefolk', household: 'Baskers', lineage: 'the Patient' },
  bonewardens: { nation: 'Bonewardens', household: 'Snowkeepers', lineage: 'the Hush' },
  rememberers: { nation: 'Rememberers', household: 'the Kept', lineage: 'the Deep' },
}
/** And what each calls the others, speaker -> named -> names used interchangeably. '*' is everyone. */
export const CALLS = {
  humans: { leafkin: ['the Fae', 'sprites'], windsworn: ['birds', 'beaks'], mirefolk: ['lizardfolk', 'scales'], bonewardens: ['yetis', 'snowbacks'] },
  leafkin: { humans: ['Stompers', 'Tallfolk'], windsworn: ['shriekers'], mirefolk: ['the Cold-eyed'], bonewardens: ['big-feet'] },
  windsworn: { humans: ['Sealers'], leafkin: ['the Chatter'], mirefolk: ['mudbellies'], bonewardens: ['the Slow'] },
  mirefolk: { humans: ['softskins'], leafkin: ['twig-brats'] },
  bonewardens: { humans: ['the Brief'], windsworn: ['the Proud'] },
  rememberers: { humans: ['the Burners'] },
  '*': { rememberers: ['the Unlit'] },
}
export const CONTEXTS = ['nation', 'household', 'lineage']

const WORD = /[A-Za-z]+(?:'[A-Za-z]+)?/g
const nameWords = [...Object.values(SELF).flatMap(Object.values), ...Object.values(CALLS).flatMap((c) => Object.values(c).flat())]
  .flatMap((n) => n.match(WORD)).map((w) => w.toLowerCase())

/** Every word anyone may say, by tier. Names are Basic: you learn what you're called first. */
export const LEXICON = Object.fromEntries([
  ...TIERS.flatMap((t) => WORDS[t].split(/\s+/).filter(Boolean).map((w) => [w, t])),
  ...nameWords.map((w) => [w, 'basic']),
])

const rank = (tier) => {
  const i = TIERS.indexOf(tier)
  if (i < 0) throw new Error(`language: unknown tier ${tier}`)
  return i
}

function strHash(s) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

const tables = new Map()

/**
 * A language's spelling of every lexicon word: GLYPHS-mark glyph strings as long as the English word, seeded per
 * language and word, so the same on every client, and re-rolled on a clash so no two words spell alike.
 */
export function spellings(people) {
  if (tables.has(people)) return tables.get(people)
  const script = SCRIPTS[people]
  if (!script) throw new Error(`language: ${people} have no script`)
  const out = new Map()
  const taken = new Set()
  for (const word of Object.keys(LEXICON).sort()) {
    for (let salt = 0; ; salt++) {
      const rnd = mulberry32(strHash(`${people} ${word} ${salt}`))
      let s = ''
      for (let i = 0; i < word.length; i++) s += String.fromCharCode(script.base + Math.floor(rnd() * GLYPHS))
      if (!taken.has(s)) { taken.add(s); out.set(word, s); break }
    }
  }
  tables.set(people, out)
  return out
}

/** What one player knows of one language: words learned for good, exposures so far, and the tier a person taught. */
export const createKnowledge = () => ({ known: new Set(), seen: new Map(), taught: -1 })

/** The best phrasebook tier among `books` ([{ people, tier }]) for `people`, or null. */
export function heldTier(books, people) {
  let best = -1
  for (const b of books) {
    if (!(b.people in PHRASEBOOKS) || !PHRASEBOOKS[b.people].includes(b.tier)) throw new Error(`language: no ${b.tier} phrasebook of ${b.people}`)
    if (b.people === people) best = Math.max(best, rank(b.tier))
  }
  return best < 0 ? null : TIERS[best]
}

/** A person teaches you their language up to `tier`, for good: the only way to Fluent. */
export function teach(k, tier) {
  k.taught = Math.max(k.taught, rank(tier))
}

/**
 * A line said in `people`'s tongue, as heard by a player with knowledge `k` holding a phrasebook of tier `held` (or
 * null). Returns `text`, every word either revealed or in glyphs, always the same length as the line so a revealed word
 * replaces its glyphs in place, and `words`, each { word, start, end, known }. Each word the phrasebook reveals counts
 * once per line towards learning it for good. A word not in the lexicon throws: every word said must be tagged.
 */
export function hear(k, line, people, held = null) {
  const spell = spellings(people)
  const book = held === null ? -1 : rank(held)
  const words = []
  let text = ''
  let last = 0
  const counted = new Set()
  for (const m of line.matchAll(WORD)) {
    const word = m[0].toLowerCase()
    const tier = LEXICON[word]
    if (tier === undefined) throw new Error(`language: "${word}" is not in the lexicon (line: ${line})`)
    const r = rank(tier)
    const learned = k.known.has(word) || r <= k.taught
    const known = learned || r <= book
    if (known && !learned && !counted.has(word)) {
      counted.add(word)
      const n = (k.seen.get(word) ?? 0) + 1
      if (n >= EXPOSURES) { k.known.add(word); k.seen.delete(word) } else k.seen.set(word, n)
    }
    text += line.slice(last, m.index) + (known ? m[0] : spell.get(word))
    last = m.index + m[0].length
    words.push({ word, start: m.index, end: last, known })
  }
  return { text: text + line.slice(last), words }
}

/**
 * What `speaker` calls `people`. Of itself, by `context` (CONTEXTS). Of anyone else, by `regard`, a trust band: from
 * warm up, by their own name, unless it's a name only they know (the Rememberers); below that, by one of the speaker's
 * names for them, `variant` choosing among the interchangeable ones. Between two peoples neither of which is you, the
 * caller passes the speaker's regard for that people; it defaults to cold, the bible's everyday slurs.
 */
export function nameFor(speaker, people, { context = 'nation', regard = 'cold', variant = 0 } = {}) {
  if (!(speaker in SELF) || !(people in SELF)) throw new Error(`language: unknown people ${speaker} or ${people}`)
  if (speaker === people) {
    if (!CONTEXTS.includes(context)) throw new Error(`language: unknown context ${context}`)
    return SELF[people][context]
  }
  const r = BANDS.findIndex((b) => b.name === regard)
  if (r < 0) throw new Error(`language: unknown regard ${regard}`)
  const own = CALLS[speaker][people] || CALLS['*'][people]
  if (r >= BANDS.findIndex((b) => b.name === 'warm') && !CALLS['*'][people]) return SELF[people].nation
  return own ? own[variant % own.length] : SELF[people].nation
}

for (const p of PEOPLES) if (!(p in SELF) || !(p in CALLS)) throw new Error(`language: ${p} has no names`)
