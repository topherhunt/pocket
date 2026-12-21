// The main questline as a save/load-serializable state machine (design/pocket/quests/engine.md, Main line; spine.md, opening.md, apex.md, ending.md, shipmate.md). The world reports events; `record` folds each into plain facts; a beat is done once its `needs` beats are done and its predicate holds over the facts, so an event that arrives early is kept and counts the moment its beat opens. Nothing here reads the world.

import { PEOPLES, START, TOP, WARM } from '../trust.js'
import { TIERS } from '../language.js'
import { checkFlare, createFlare, flareLines, flareStep } from './flare.js'

export const VERSION = 2
const NONHUMAN = PEOPLES.filter((p) => p !== 'humans')
const BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
/** Standing bands at which a people's folk open up to you. */
/** The tier a people's true piece is told in; windsworn and mirefolk show theirs, so a Basic reader sees it. */
export const PIECE_TIER = { humans: 'basic', leafkin: 'advanced', windsworn: 'basic', mirefolk: 'basic', bonewardens: 'basic', rememberers: 'fluent' }
/** Distinct other pieces the Bonewardens' eldest needs laid beside theirs (spine.md). */
export const PIECES_FOR_CONSENT = 3
/** The starter's Respect (0-100) at which it is waiting at your side after a night with the hermit. */
export const KEEP_RESPECT = 50

const tierAtLeast = (have, want) => have !== null && TIERS.indexOf(have) >= TIERS.indexOf(want)
const byPeople = (v) => Object.fromEntries(PEOPLES.map((p) => [p, v]))

export function createMain() {
  return {
    version: VERSION,
    facts: {
      woke: false, survivor: false, answer: null, opened: false, beast: null, village: false, slot: false,
      chest: false, mark: false, makerVillage: false, hermit: false, kept: null,
      intro: false,
      met: byPeople(false), gap: byPeople(false), books: Object.fromEntries(PEOPLES.map((p) => [p, []])), friend: byPeople(false),
      standing: { ...START }, leader: byPeople(false), crisis: byPeople(false), pieces: [], misheard: byPeople(0), refused: 0, consent: false,
      apexes: [], doorOpened: false, keystone: false, bound: null,
      zoneEntered: false, guardians: [], seeds: [], vaultReached: false, healed: [], left: null,
    },
    flare: createFlare(),
    done: {},
  }
}

const people = (ev) => {
  if (!PEOPLES.includes(ev.people)) throw new Error(`main: event ${ev.type} names unknown people ${ev.people}`)
  return ev.people
}

const zone = (ev) => {
  if (typeof ev.zone !== 'string' || ev.zone === '') throw new Error(`main: event ${ev.type} names no zone`)
  return ev.zone
}

/** How each event type changes the facts; `ev.minute` is stamped on newly done beats by `record`. */
const EVENTS = {
  woke: (f) => { f.woke = true },
  'survivor-met': (f) => { f.survivor = true },
  'pocket-answered': (f, ev) => {
    if (ev.choice !== 'come' && ev.choice !== 'stay') throw new Error(`main: pocket answer ${ev.choice}`)
    f.answer = ev.choice
  },
  'pocket-opened': (f) => { f.opened = true },
  'beast-resolved': (f, ev) => {
    if (!['fight', 'feed', 'retreat'].includes(ev.how)) throw new Error(`main: beast resolution ${ev.how}`)
    f.beast = ev.how
  },
  'village-reached': (f) => { f.village = true },
  'slot-bought': (f) => { f.slot = true },
  'chest-searched': (f) => { f.chest = true },
  'mark-read': (f) => { f.mark = true },
  'maker-village-reached': (f) => { f.makerVillage = true },
  'hermit-met': (f) => { f.hermit = true },
  'creature-chose': (f, ev) => {
    if (!(ev.respect >= 0 && ev.respect <= 100)) throw new Error(`main: starter respect ${ev.respect}`)
    f.kept = ev.respect >= KEEP_RESPECT
  },
  'letter-given': (f) => { f.intro = true },
  'people-met': (f, ev) => { f.met[people(ev)] = true },
  'language-gap': (f, ev) => { f.gap[people(ev)] = true },
  'phrasebook-found': (f, ev) => {
    const p = people(ev)
    if (!TIERS.includes(ev.tier)) throw new Error(`main: phrasebook tier ${ev.tier}`)
    if (!f.books[p].includes(ev.tier)) f.books[p].push(ev.tier)
  },
  befriended: (f, ev) => { f.friend[people(ev)] = true },
  standing: (f, ev) => {
    if (!(ev.value >= 0 && ev.value <= TOP)) throw new Error(`main: standing ${ev.value}`)
    f.standing[people(ev)] = ev.value
  },
  'leader-met': (f, ev) => { f.leader[people(ev)] = true },
  'crisis-solved': (f, ev) => {
    const p = people(ev)
    if (p === 'bonewardens') throw new Error('main: the Bonewardens have no crisis to solve; send a testimony')
    f.crisis[p] = true
  },
  piece: (f, ev) => {
    const p = people(ev)
    if (ev.tier !== null && !TIERS.includes(ev.tier)) throw new Error(`main: piece tier ${ev.tier}`)
    if (!tierAtLeast(ev.tier, PIECE_TIER[p])) f.misheard[p] += 1
    else if (!f.pieces.includes(p)) f.pieces.push(p)
  },
  testimony: (f) => {
    const others = f.pieces.filter((p) => p !== 'bonewardens').length
    if (f.pieces.includes('bonewardens') && others >= PIECES_FOR_CONSENT) f.consent = true
    else f.refused += 1
  },
  'apex-tamed': (f, ev) => {
    if (!BIOMES.includes(ev.biome)) throw new Error(`main: apex of unknown biome ${ev.biome}`)
    if (!f.apexes.includes(ev.biome)) f.apexes.push(ev.biome)
  },
  'zone-entered': (f) => { f.zoneEntered = true },
  'guardian-defeated': (f, ev) => { if (!f.guardians.includes(zone(ev))) f.guardians.push(ev.zone) },
  'seed-taken': (f, ev) => { if (!f.seeds.includes(zone(ev))) f.seeds.push(ev.zone) },
  'vault-reached': (f) => { f.vaultReached = true },
  'zone-healed': (f, ev) => {
    if (!Number.isInteger(ev.left) || ev.left < 0) throw new Error(`main: zones left ${ev.left}`)
    if (!f.healed.includes(zone(ev))) f.healed.push(ev.zone)
    f.left = ev.left
  },
  'door-opened': (f) => { f.doorOpened = true },
  'keystone-found': (f) => { f.keystone = true },
  mended: (f, ev) => {
    if (!f.apexes.includes(ev.apex)) throw new Error(`main: the keystone binds ${ev.apex}, which you never tamed`)
    f.bound = ev.apex
  },
}
const FLARE_EVENTS = { told: 'told', 'flare-ingredient': 'ingredient', 'flare-crafted': 'craft' }
/** Every event type `record` takes. */
export const EVENT_TYPES = [...Object.keys(EVENTS), ...Object.keys(FLARE_EVENTS)]

/**
 * Beats in order. `needs` are beats that must be done first, `when` the predicate over facts and flare state, `goal` the one-line Quests tab reminder shown while the beat is open (never a next step; null hides it), `remind` what NPCs of a role say while it is open.
 */
const BEATS = []
const beat = (id, needs, when, goal = null, remind = null) => BEATS.push({ id, needs, when, goal, remind })
const doneAll = (f) => true

beat('wake', [], (f) => f.woke)
beat('survivor', ['wake'], (f) => f.survivor, 'Shore: someone else is awake.')
beat('pocket', ['survivor'], (f) => f.answer !== null)
beat('starter', ['pocket'], (f) => f.opened)
beat('beast', ['starter'], (f) => f.beast !== null)
beat('village', ['beast'], (f) => f.village, 'A village, somewhere along this coast.')
beat('slot', ['village'], (f) => f.slot, 'Your Pocket has no room to spare.', { roles: ['inn', 'handler', 'enchanter'], lines: ['A new Pocket holds two. Find a builder relic, in a chest out off the roads, and the enchanter here will work it in, cheaply, so you can tame what you meet.'] })
beat('flare', ['village'], (f, m) => m.flare.gun, 'The alchemist makes flare guns.')

beat('ship.chest', ['wake'], (f) => f.chest, 'Shipwreck: whose Pocket was it?')
beat('ship.mark', ['village', 'pocket'], (f) => f.mark, null, { roles: ['enchanter'], lines: ['That Pocket carries a maker\'s mark. Fifteen years old, and made for a boy. Bring it by if you want it read.'] })
beat('ship.village', ['ship.mark'], (f) => f.makerVillage)
beat('ship.hermit', ['ship.village'], (f) => f.hermit)
beat('ship.choice', ['ship.hermit'], (f) => f.kept !== null)

beat('humans.intro', ['village'], (f) => f.intro)
beat('humans.guild', ['humans.intro'], (f) => f.leader.humans, 'The guild of enchanters keeps its own ledgers.')
beat('humans.piece', ['humans.guild'], (f) => f.pieces.includes('humans'))

const LABEL = { leafkin: 'The Leafkin', windsworn: 'The Windsworn', mirefolk: 'The Mirefolk', bonewardens: 'The Bonewardens', rememberers: 'The Rememberers' }
for (const p of NONHUMAN) {
  const first = p === 'rememberers' ? ['door.open'] : ['village']
  beat(`${p}.meet`, first, (f) => f.met[p], p === 'rememberers' ? 'Below: something has been waiting for you.' : null)
  beat(`${p}.gap`, [`${p}.meet`], (f) => f.gap[p], `${LABEL[p]}: they speak, but not to you.`)
  beat(`${p}.book`, [`${p}.gap`], (f) => f.books[p].length > 0, p === 'rememberers' ? null : `${LABEL[p]}: someone must have written their words down.`)
  beat(`${p}.friend`, p === 'rememberers' ? [`${p}.meet`, 'ship.choice'] : [`${p}.meet`], (f) => f.friend[p], `${LABEL[p]}: who vouches for a stranger?`)
  beat(`${p}.warm`, [`${p}.friend`], (f) => f.standing[p] >= WARM, `${LABEL[p]}: they still keep their distance.`)
  beat(`${p}.leader`, [`${p}.warm`], (f) => f.leader[p], `${LABEL[p]}: their leader does not see just anyone.`)
  if (p === 'bonewardens') beat('bonewardens.consent', ['bonewardens.leader'], (f) => f.consent, 'The Bonewardens: you are their trouble.')
  else beat(`${p}.crisis`, [`${p}.leader`], (f) => f.crisis[p], `${LABEL[p]}: their leader is consumed by something.`)
  beat(`${p}.piece`, [p === 'bonewardens' ? 'bonewardens.consent' : `${p}.crisis`], (f) => f.pieces.includes(p), `${LABEL[p]}: the old story is only half told.`)
}

const APEX_NEEDS = { forest: ['village'], swamp: ['village'], jungle: ['mirefolk.meet'], desert: ['humans.guild'], canyon: ['windsworn.crisis'], snow: ['bonewardens.consent'] }
for (const b of BIOMES) beat(`apex.${b}`, APEX_NEEDS[b], (f) => f.apexes.includes(b), `The ${b}'s apex is still out there.`)
beat('corruption.entered', ['village'], (f) => f.zoneEntered, 'The ground is going black in places.')
beat('guardian', ['corruption.entered'], (f) => f.guardians.length > 0, 'Something stands guard over the dark ground.')
beat('seed', ['guardian'], (f) => f.seeds.length > 0, 'A seed, taken from the dark.')
beat('vault.reached', ['village'], (f) => f.vaultReached, 'The legend of the Vault: a door the Builders shut.')
beat('door.ready', BIOMES.map((b) => `apex.${b}`), doneAll, 'Six apexes, one door.')
beat('door.open', ['door.ready'], (f) => f.doorOpened)
beat('keystone', ['door.open'], (f) => f.keystone, 'The hall has something to tell you.')
beat('heal.first', ['seed', 'keystone'], (f) => f.healed.length > 0, 'The hall\'s well takes seeds. Carry them back down.')
beat('clean', ['heal.first'], (f) => f.left === 0, 'Some of the ground is clean again.')
beat('mend', ['keystone', 'rememberers.piece'], (f) => f.bound !== null)
beat('end', ['clean'], doneAll)

const IDS = new Set(BEATS.map((b) => b.id))
for (const b of BEATS) for (const n of b.needs) if (!IDS.has(n)) throw new Error(`main: beat ${b.id} needs unknown beat ${n}`)
export const BEAT_IDS = BEATS.map((b) => b.id)

/** The beats whose needs are done and whose predicate holds, until nothing more opens. */
function settle(m, minute) {
  const newly = []
  for (let changed = true; changed;) {
    changed = false
    for (const b of BEATS) {
      if (b.id in m.done || !b.needs.every((n) => n in m.done) || !b.when(m.facts, m)) continue
      m.done[b.id] = minute
      newly.push(b.id)
      changed = true
    }
  }
  return newly
}

/** Folds one world event `{ type, minute, ... }` into `m`. Returns `{ main, newly }` where `main` is a new state and `newly` the beats it completed. Unknown events and malformed fields throw. */
export function record(m, ev) {
  if (!Number.isInteger(ev.minute) || ev.minute < 0) throw new Error(`main: event ${ev.type} has no whole minute`)
  const next = structuredClone(m)
  if (ev.type in FLARE_EVENTS) next.flare = flareStep(next.flare, { ...ev, type: FLARE_EVENTS[ev.type] }).flare
  else if (ev.type in EVENTS) EVENTS[ev.type](next.facts, ev)
  else throw new Error(`main: unknown event ${ev.type}`)
  return { main: next, newly: settle(next, ev.minute) }
}

const isOpen = (m, b) => !(b.id in m.done) && b.needs.every((n) => n in m.done)

/** Done beats, oldest first: `[{ beat, minute }]`. */
export const journal = (m) => Object.entries(m.done).map(([beat, minute]) => ({ beat, minute })).sort((a, b) => a.minute - b.minute || BEAT_IDS.indexOf(a.beat) - BEAT_IDS.indexOf(b.beat))

/** The Quests tab: one line per open beat that has a goal, in beat order. Never says what to do next. */
export const goals = (m) => BEATS.filter((b) => b.goal !== null && isOpen(m, b)).map((b) => ({ beat: b.id, text: b.goal }))

/** Whether the world may show `people`'s phrasebooks yet: only after the player has found they cannot understand them. */
export const phrasebookVisible = (m, people) => `${people}.gap` in m.done

/** Lines an NPC of `role` has for a player at `m` now, from open beats and the flare path: `[{ text, moment }]`. `coins` is what the player holds. */
export function remindersFor(m, role, coins) {
  const out = []
  for (const b of BEATS) if (b.remind !== null && b.remind.roles.includes(role) && isOpen(m, b)) for (const text of b.remind.lines) out.push({ text, moment: 'errand.recall' })
  if (isOpen(m, BEATS.find((b) => b.id === 'flare'))) out.push(...flareLines(m.flare, role, coins))
  return out
}

/** The six apexes still to tame. */
export const apexesLeft = (m) => BIOMES.filter((b) => !m.facts.apexes.includes(b))

/** The shape `record` and `createMain` keep, as JSON. */
export const save = (m) => JSON.stringify(m)

/** Parses and checks a saved state; throws on any shape or consistency fault. */
export function load(text) {
  const m = JSON.parse(text)
  const bad = (why) => { throw new Error(`main: bad save: ${why}`) }
  if (m.version !== VERSION && m.version !== 1) bad(`version ${m.version}`)
  const fresh = createMain()
  if (m.version === 1) {
    for (const k of ['zoneEntered', 'guardians', 'seeds', 'vaultReached', 'healed', 'left']) m.facts[k] = fresh.facts[k]
    m.version = VERSION
  }
  for (const k of Object.keys(fresh.facts)) if (!(k in m.facts)) bad(`missing fact ${k}`)
  for (const k of Object.keys(m.facts)) if (!(k in fresh.facts)) bad(`unknown fact ${k}`)
  checkFlare(m.flare)
  for (const [id, minute] of Object.entries(m.done)) {
    if (!IDS.has(id) || !Number.isInteger(minute)) bad(`beat ${id}`)
    for (const n of BEATS.find((b) => b.id === id).needs) if (!(n in m.done)) bad(`${id} is done without ${n}`)
  }
  return m
}
