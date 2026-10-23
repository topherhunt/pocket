// The quests a town holds (_notes/conversation-and-quests.md), rolled from the seed, the town and the epoch, so every client in a room meets the same distressed parent and the same child is truly in the same place. Three-free.

import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'
import { available, composeQuest, createMain, goals, leadOpen, load, newRun, placeIndex, record, remindersFor, save, step, validateFacts } from '../../pocket/quests/index.js'

export const QUESTS = {
  // A quest's life: long enough to ask round a town and walk out to a neighbour.
  epochS: 1800,
  // A town's odds of a missing child in an epoch.
  odds: 0.5,
  // Where a child gone missing may be: [hiding with a friend, gone up a road, lost in the wild], cumulative.
  where: [0.35, 0.7, 1],
  // A child lost in the wild is this far from the fire, metres.
  wild: [120, 350],
  // Witnesses asked round town who saw something.
  witnesses: [2, 4],
  // The parent gives only the child's name with this chance; otherwise a direction too.
  nameOnly: 0.5,
  // A town's odds of someone with word to send to the next town over, per epoch.
  message: 0.6,
}

// Each message with its near-misses: the first is what was said, the rest what a careless memory makes of it.
export const MESSAGES = [
  ['The debt is forgiven.', 'The debt is forgotten.', 'The debt is due.', 'The debt is doubled.'],
  ['The wedding is on for midsummer.', 'The wedding is off.', 'The wedding is on for midwinter.', 'The wedding is moved to spring.'],
  ['The boat is sold.', 'The boat is sunk.', 'The boat is yours.', 'The goat is sold.'],
  ['Come home before the snow.', 'Come home after the snow.', 'Stay put until the snow.', 'Come home before the thaw.'],
  ['The north field is yours.', 'The north field is ours.', 'The south field is yours.', 'The north field is sold.'],
  ['The quarrel is over.', 'The quarrel is not over.', 'The quarrel is yours to end.', 'The quarrel has just begun.'],
  ['The mare has foaled.', 'The mare has bolted.', 'The mare has died.', 'The cow has calved.'],
  ['Bring the axe back by the full moon.', 'Keep the axe till the full moon.', 'Bring the axe back by the new moon.', 'Bring the saw back by the full moon.'],
]
const BONDS = ['an old friend', 'my cousin', 'my old partner', 'someone I owe']

const SALT = 7201
const SALT_MESSAGE = 7202

export const epochOf = (seconds) => Math.floor(seconds / QUESTS.epochS)

const pick = (rand, list) => list[(rand() * list.length) | 0]

/** Town `townIndex`'s missing child in `epoch`, or null: `{ id, kind, town, parent, child, where, witnesses, covers, opening }`. `where` is `{ variant, x, z, label, host?, toward? }`; each witness `{ who, clue }` with `clue` `{ kind, conf, x, z, label, with? }`; `covers` the ids who will lie to hide the child. */
export function missingChild(world, townIndex, epoch) {
  const t = world.towns[townIndex]
  const rand = mulberry32(hash32(world.seed, SALT, townIndex, epoch))
  if (rand() >= QUESTS.odds) return null
  const families = t.minds.filter((m) => m.cls === 'child' && m.household.some((i) => t.minds[i].cls !== 'child'))
  if (families.length === 0) return null
  const child = pick(rand, families)
  const parent = t.minds[child.household.find((i) => t.minds[i].cls !== 'child')]
  const inn = t.town.buildings.findIndex((b) => b.trade === 'inn')
  const fire = { x: t.town.x, z: t.town.z }

  let roll = rand()
  let where = null
  let covers = []
  if (roll < QUESTS.where[0]) {
    const hosts = child.friends.map((i) => t.minds[i]).filter((m) => m.home !== child.home && m.home !== inn && m.cls !== 'child')
    if (hosts.length > 0) {
      const host = pick(rand, hosts)
      where = { variant: 'hiding', ...world.buildingPlace(t, host.home), host: host.id }
      covers = t.minds.filter((m) => m.home === host.home && m !== child).map((m) => m.id)
    } else roll = QUESTS.where[0]
  }
  if (where === null && roll < QUESTS.where[1] && t.town.roads.length > 0) {
    const toward = world.nearestTown(fire.x, fire.z, townIndex)
    // The road whose far end points most nearly at that town.
    const aim = Math.atan2(toward.town.x - fire.x, toward.town.z - fire.z)
    const off = (pts) => {
      const [x, , z] = pts[pts.length - 1]
      return Math.abs(Math.atan2(Math.sin(Math.atan2(x - fire.x, z - fire.z) - aim), Math.cos(Math.atan2(x - fire.x, z - fire.z) - aim)))
    }
    const road = [...t.town.roads].sort((p, q) => off(p) - off(q))[0]
    const [x, , z] = road[road.length - 1]
    where = { variant: 'road', x, z, label: `the road to ${toward.name}`, toward: toward.index }
  }
  if (where === null) {
    const a = rand() * Math.PI * 2
    const d = QUESTS.wild[0] + rand() * (QUESTS.wild[1] - QUESTS.wild[0])
    where = { variant: 'wild', x: fire.x + Math.sin(a) * d, z: fire.z - Math.cos(a) * d, label: 'out in the wild' }
  }

  const seen = { x: where.x, z: where.z, label: where.label }
  const pool = t.minds.filter((m) => m.cls !== 'child' && m !== parent && !child.household.includes(m.index) && !covers.includes(m.id))
  const n = Math.min(pool.length, QUESTS.witnesses[0] + ((rand() * (QUESTS.witnesses[1] - QUESTS.witnesses[0] + 1)) | 0))
  const witnesses = []
  for (let k = 0; k < n; k++) {
    const who = pool.splice((rand() * pool.length) | 0, 1)[0]
    const conf = 0.55 + rand() * 0.4
    // The first saw where the child went; later ones saw whom the child was with or only heard talk.
    let clue
    if (k === 0) clue = { kind: 'saw', conf, ...seen }
    else if (where.variant === 'hiding' && rand() < 0.6) clue = { kind: 'with', conf, ...seen, with: where.host }
    else clue = { kind: 'heard', conf: conf * 0.7, ...seen }
    witnesses.push({ who: who.id, clue })
  }
  return {
    id: `child:${t.town.id}:${epoch}`,
    kind: 'missing-child',
    town: townIndex,
    giver: parent.id,
    parent: parent.id,
    child: child.id,
    where,
    witnesses,
    covers,
    opening: rand() < QUESTS.nameOnly ? 'name' : 'direction',
  }
}

/** Town `townIndex`'s word to carry in `epoch`, or null: `{ id, kind, town, giver, to, bond, message, choices }`. `to` is a grown-up in the nearest town, `message` an index into MESSAGES, `choices` its four phrasings in the order the recipient offers them. */
export function message(world, townIndex, epoch) {
  const t = world.towns[townIndex]
  const rand = mulberry32(hash32(world.seed, SALT_MESSAGE, townIndex, epoch))
  if (rand() >= QUESTS.message) return null
  const givers = t.minds.filter((m) => m.cls !== 'child')
  const near = world.nearestTown(t.town.x, t.town.z, townIndex)
  const takers = near.minds.filter((m) => m.cls !== 'child')
  if (givers.length === 0 || takers.length === 0) return null
  const choices = [0, 1, 2, 3]
  for (let i = choices.length - 1; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0
    ;[choices[i], choices[j]] = [choices[j], choices[i]]
  }
  return {
    id: `msg:${t.town.id}:${epoch}`,
    kind: 'message',
    town: townIndex,
    giver: pick(rand, givers).id,
    to: pick(rand, takers).id,
    bond: pick(rand, BONDS),
    message: (rand() * MESSAGES.length) | 0,
    choices,
  }
}

/** Every quest live in `epoch`, keyed by id. */
export function questsFor(world, epoch) {
  const out = new Map()
  for (const t of world.towns) {
    for (const q of [missingChild(world, t.index, epoch), message(world, t.index, epoch)]) if (q !== null) out.set(q.id, q)
  }
  return out
}

/** Her quests: who asked what, and how far along each is (accepted, then found or delivered or garbled, then done). No hints beyond that. */
export class QuestLog {
  constructor() {
    this.of = new Map()
  }

  accept(q) {
    if (!this.of.has(q.id)) this.of.set(q.id, { quest: q, state: 'accepted' })
  }

  state(id) {
    return this.of.get(id)?.state ?? null
  }

  /** Moves quest `id` to `state`: found, delivered, garbled or done. */
  set(id, state) {
    const e = this.of.get(id)
    if (e === undefined) throw new Error(`QuestLog: ${id} was never accepted`)
    e.state = state
  }

  /** Whether `by` asked her anything still open. */
  askedBy(by) {
    for (const { quest, state } of this.of.values()) if (quest.giver === by && state !== 'done') return true
    return false
  }
}

// ---- Pocket quests: the composer, main line and flare path (src/pocket/quests, design/pocket/quests/engine.md) behind the conversation engine. ----

const SALT_POCKET = 7311
/** Side quests a player may hold open at once; a town offers nothing more until one closes. */
export const MAX_OPEN = 3
/** A town holds this many givers at once, 1 to GIVERS inclusive, each with a quest of their own. */
export const GIVERS = 3
// What a talk-world body does in a quest's cast.
const ROLE_OF_BODY = {
  blacksmith: 'smith', alchemist: 'alchemist', innkeeper: 'inn', farmer: 'farmer', shepherd: 'farmer', woodcutter: 'hunter', hunter: 'hunter', miner: 'trader', fisherman: 'fisher', herbalist: 'healer',
  thief: 'grump', trapper: 'hunter', healer: 'healer', skald: 'skald', guard: 'grump', shieldmaiden: 'grump', jarlsthane: 'elder', battlemage: 'enchanter', 'child-villager-2': 'child',
}

/**
 * Quest facts for `world` (a TalkWorld): its towns as human settlements, plus the places and peoples `extra` supplies: `{ biomeOf(town), settlements (the nonhuman peoples'), caves, sites, creatures }`. Throws if the result is inconsistent.
 */
export function factsFromTalkWorld(world, extra) {
  const settlements = world.towns.map((t) => ({
    id: t.town.id, name: t.name, people: 'humans', biome: extra.biomeOf(t.town), x: t.town.x, z: t.town.z,
    npcs: t.minds.map((m) => {
      if (!(m.body in ROLE_OF_BODY)) throw new Error(`factsFromTalkWorld: body ${m.body} has no quest role`)
      return { id: m.id, name: m.name, role: ROLE_OF_BODY[m.body], pronoun: m.voice.he ? 'he' : 'she' }
    }),
  }))
  const facts = { seed: world.seed, settlements: [...settlements, ...extra.settlements], caves: extra.caves, sites: extra.sites, creatures: extra.creatures }
  validateFacts(facts)
  return facts
}

/** A conversation line in the engine's shape. */
const pline = (text, quest, { gesture = 'talk-gesture', mood = 'neutral', moment, toward = null } = {}) => ({ text, gesture, toward, claim: null, mood, moment, unlocks: null, about: null, quest })

/**
 * The Pocket quest layer a conversation consults. `facts` as `factsFromTalkWorld` builds them; `player()` returns the live `{ standing, languages, items, flags }`. Side quests are composed per (town, epoch), kept once composed, and played through `step`; `main` is the main line's state. Effects (trust events, rewards, flag changes) queue in `effects` for the host to drain.
 */
export class PocketQuests {
  constructor(facts, player, client) {
    this.facts = facts
    this.player = player
    this.client = client
    this.places = placeIndex(facts)
    this.npcs = new Map(facts.settlements.flatMap((s) => s.npcs.map((n) => [n.id, { ...n, town: s.id }])))
    this.quests = new Map()
    this.runs = new Map()
    this.byTown = new Map()
    this.main = createMain()
    this.effects = []
  }

  /** The quests town `townId` offers in `epoch`, composed on first ask and then kept: one to `GIVERS`, each from a different giver. */
  questsFor(townId, epoch) {
    const key = `${townId}:${epoch}`
    if (!this.byTown.has(key)) {
      const index = this.facts.settlements.findIndex((s) => s.id === townId)
      if (index < 0) throw new Error(`PocketQuests: no town ${townId}`)
      const n = 1 + (hash32(index, epoch, SALT_POCKET) % GIVERS)
      const skip = new Set()
      const ids = []
      for (let k = 0; k < n; k++) {
        const q = composeQuest(this.facts, this.player(), hash32(index, epoch, k), { town: townId, skip, client: this.client })
        if (q === null) continue
        skip.add(q.giver.id)
        this.quests.set(q.id, q)
        ids.push(q.id)
      }
      this.byTown.set(key, ids)
    }
    return this.byTown.get(key).map((id) => this.quests.get(id))
  }

  open() {
    return [...this.runs.values()].filter((r) => r.stage !== 'done').length
  }

  _play(q, ev) {
    const res = step(q, this.runs.get(q.id), ev, this.player())
    this.runs.set(q.id, res.run)
    this.effects.push(...res.effects.map((e) => ({ ...e, quest: q.id })))
    return res
  }

  _toward(placeId) {
    const p = this.places.get(placeId)
    return { x: p.x, z: p.z, label: p.name }
  }

  /** What `npcId` says now, as `[line]`, or `[]` when nothing of theirs is in play: a giver's plea, reminder or reply, a witness's lead, and the main line's and flare path's reminders. */
  linesFor(npcId, epoch, minute, coins) {
    const npc = this.npcs.get(npcId)
    if (npc === undefined) throw new Error(`PocketQuests: no npc ${npcId}`)
    const out = []
    for (const q of this.quests.values()) {
      let run = this.runs.get(q.id)
      if (run === undefined) continue
      let handed = q.deliver === null
      if (!handed && q.giver.id === npcId && ['accepted', 'found', 'resolved'].includes(run.stage) && (this.client.held()[q.deliver.item] ?? 0) >= q.deliver.n) {
        for (let i = 0; i < q.deliver.n; i++) this.client.take(q.deliver.item)
        if (run.stage !== 'resolved') this.resolve(q.id, q.resolutions.find((r) => r.needs === null && !r.fight).id)
        run = this.runs.get(q.id)
        handed = true
      }
      if (q.giver.id === npcId && run.stage === 'resolved' && !handed) {
        out.push(pline(q.remind, q.id, { mood: 'distress', moment: 'missing.worry' }))
      } else if (q.giver.id === npcId && (run.stage === 'resolved' || run.stage === 'lapsed')) {
        const r = this._play(q, { type: 'return' })
        out.push(...r.say.map((l) => pline(l.text, q.id, { gesture: 'talk-nod', mood: l.mood, moment: l.moment })))
      } else if (run.stage === 'accepted' || run.stage === 'found') {
        let said = false
        for (const lead of q.leads) {
          if (lead.holder !== npcId || run.heard.includes(lead.id) || !leadOpen(lead, this.player())) continue
          const r = this._play(q, { type: 'hear', lead: lead.id })
          out.push(pline(r.say[0].text, q.id, { gesture: lead.place === null ? 'talk-shrug' : 'talk-point', moment: lead.moment, toward: lead.place === null ? null : this._toward(lead.place) }))
          said = true
        }
        if (!said && q.giver.id === npcId) out.push(pline(q.remind, q.id, { mood: 'distress', moment: 'missing.worry' }))
      }
    }
    if (out.length > 0) return out
    const q = this.questsFor(npc.town, epoch).find((x) => x.giver.id === npcId && !this.runs.has(x.id))
    if (q !== undefined && this.open() < MAX_OPEN) {
      this.runs.set(q.id, newRun(q, minute))
      this._play(q, { type: 'accept' })
      return q.offer.map((l) => pline(l.text, q.id, { gesture: 'beckon', mood: l.mood, moment: l.moment }))
    }
    const [first] = remindersFor(this.main, npc.role, coins)
    if (first === undefined) return []
    if (first.teaches !== undefined) this.event({ type: first.teaches, minute })
    return [pline(first.text, null, { moment: first.moment })]
  }

  /** The player reached `placeId`: the lines that tell her what she found, for every open quest it concerns. */
  visit(placeId, minute) {
    const out = []
    for (const q of this.quests.values()) {
      const run = this.runs.get(q.id)
      if (run === undefined || (run.stage !== 'accepted' && run.stage !== 'found')) continue
      const r = this._play(q, { type: 'visit', place: placeId })
      out.push(...r.say.map((l) => pline(l.text, q.id, { moment: l.moment })))
    }
    return out
  }

  /** Resolutions she may take at quest `id` now. */
  options(id) {
    return available(this.quests.get(id), this.player())
  }

  resolve(id, resolution) {
    this._play(this.quests.get(id), { type: 'resolve', id: resolution })
  }

  /** The clock ran to `minute`: quests whose world moved first lapse. */
  tick(minute) {
    for (const q of this.quests.values()) if (this.runs.has(q.id)) this._play(q, { type: 'tick', minute })
  }

  /** A world event for the main line (src/pocket/quests/main.js lists them). Returns the beats it completed. */
  event(ev) {
    const { main, newly } = record(this.main, ev)
    this.main = main
    return newly
  }

  /** The Quests tab: each open quest with the leads she has heard (who pointed where) and, once found, where it waits; then the open main-line beats. */
  tab() {
    const side = []
    for (const [id, run] of this.runs) {
      if (run.stage === 'done') continue
      const q = this.quests.get(id)
      side.push(q.title)
      for (const lid of run.heard) {
        const lead = q.leads.find((l) => l.id === lid)
        if (lead.place !== null) side.push(`   ${lead.holderName} pointed to ${this.places.get(lead.place).name}`)
      }
      if (q.deliver !== null && run.stage !== 'lapsed') side.push(`   Bring ${q.thing} to ${q.giver.name}`)
      if (run.stage === 'found') side.push(`   Found at ${this.places.get(q.target).name}: decide what to do there`)
      else if (run.stage === 'resolved' && q.deliver === null) side.push(`   Done: tell ${q.giver.name}`)
      else if (run.stage === 'lapsed') side.push(`   Too late: tell ${q.giver.name}`)
    }
    return [...side, ...goals(this.main).map((g) => g.text)]
  }

  /** The open quests whose target she has found: `[{ id, x, z, name }]`, where she chooses how it ends. */
  scenes() {
    return [...this.runs.values()].filter((r) => r.stage === 'found').map((r) => ({ id: r.id, ...this._toward(this.quests.get(r.id).target) }))
  }

  /** Effects queued since the last drain, then cleared. */
  drain() {
    return this.effects.splice(0)
  }

  save() {
    return JSON.stringify({ main: save(this.main), quests: [...this.quests.values()], runs: [...this.runs.values()], byTown: [...this.byTown.entries()] })
  }

  restore(text) {
    const s = JSON.parse(text)
    this.main = load(s.main)
    this.quests = new Map(s.quests.map((q) => [q.id, q]))
    this.runs = new Map(s.runs.map((r) => [r.id, r]))
    this.byTown = new Map(s.byTown)
    this.effects = []
  }
}
