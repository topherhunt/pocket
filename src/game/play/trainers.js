// Trainers in the rooms (design/pocket/systems/trainers.md). A room's cast is fixed by the world; who of it stands, where, and with what party is drawn each roll of the room, its stock saying how many. Three-free; every state change is a PocketGame event or follows from a fight's end.
//
// Events (`TRAINER_EVENTS`): trainer-hail {id} (a challenger calls her out), trainer-talk {id}, trainer-choose {id, option}. `game.trainers.due()` is polled by the frame loop beside the guardians'.

import { ELEMENTS, matchup } from '../../pocket/elements.js'
import { TIERS } from '../../pocket/evolution.js'
import { ITEMS, rollLoot } from '../../pocket/items/index.js'
import { RECIPES } from '../../pocket/items/recipes.js'
import { FORMS } from '../../pocket/stats.js'
import { hash32 } from '../../sim/score.js'
import { apexBiome } from '../../v2/fight/party.js'
import { receive } from '../../v2/shops/economy.js'
import { Stock, rollOf } from '../../pocket/stock.js'
import { timeOf } from '../../pocket/wild-world.js'
import { quietNodes, spread, waysOf, wayField } from './sites.js'

/** How near a challenger must be to call her out, metres. */
export const NOTICE_M = 28
/** Walking this far from a challenge she has not answered refuses it. */
export const WALK_OFF_M = 34
/** How near she must stand to talk, metres. */
export const TALK_M = 6
/** Game seconds before a challenger she refused, fled or lost to calls her out again. */
export const REARM_S = 1800
/** Rooms whose roads are below this level hold no challengers and few trainers: the opening is for learning. */
export const CHALLENGE_FROM = 5
/** A room's cast, and an opening room's. */
export const CAST = [8, 12]
export const CAST_OPENING = [2, 3]
/** How far beyond a win over its wild a win over a trainer's creature pays in XP. */
export const TRAINER_XP = 2
const APART_M = 40
const GATE_M = 12 // how far inside a door a trainer gating it stands
const PRO_ABOVE = 8
const PRO_FROM = 20
const KEPT = -1 // the roll a key holder stays beaten in: all of them
const SEED = 7717
const ID = 'trainer:'
const ROLES = [['challenger', 0.7], ['chatter', 0.15], ['wanderer', 0.08], ['pro', 0.07]]
export const NAMES = ['Ansel', 'Bryn', 'Cato', 'Dara', 'Ezra', 'Fen', 'Greer', 'Hale', 'Isa', 'Joss', 'Kit', 'Lark', 'Marlo', 'Nell', 'Orin', 'Pell', 'Quill', 'Rue', 'Sorrel', 'Tam', 'Una', 'Vesper', 'Wren', 'Yarrow']
const SPOIL_MUL = 4

export const isTrainerFighter = (id) => id.startsWith(ID)

const partySize = (level, role) => {
  if (role === 'pro') return 4
  return level < 10 ? 1 : level < 25 ? 2 : 3
}

/** The forms a trainer of this level and biome keeps: the highest tier whose wild band has begun, as a quest's foe. */
export function poolOf(biome, level) {
  const open = Object.values(FORMS).filter((f) => f.biome === biome && f.tier !== 'A' && apexBiome(f) === null && TIERS[f.tier].wild[0] <= level)
  if (open.length === 0) throw new Error(`trainers: no ${biome} form is wild at level ${level}`)
  const top = Math.max(...open.map((f) => TIERS[f.tier].wild[0]))
  return open.filter((f) => TIERS[f.tier].wild[0] === top).sort((a, b) => (a.form < b.form ? -1 : 1))
}

function partyOf(seed, n, biome, level, role) {
  const pool = poolOf(biome, level), size = partySize(level, role)
  return Array.from({ length: size }, (_, k) => {
    const F = pool[hash32(seed, n, k, SEED) % pool.length]
    return { id: `${ID}${n}:${k}`, form: F.form, tier: F.tier, level: Math.max(1, level - k), ...(k > 0 ? { reserve: true } : {}) }
  })
}

// What she may be asked: how to beat a form of the room, one element that is strong against it and two that are not.
function askOf(seed, n, biome) {
  const pool = Object.values(FORMS).filter((f) => f.biome === biome && apexBiome(f) === null).sort((a, b) => (a.form < b.form ? -1 : 1))
  const F = pool[hash32(seed, n, 11, SEED) % pool.length]
  const pick = (list, k) => list[hash32(seed, n, k, SEED) % list.length]
  const strong = ELEMENTS.filter((e) => matchup(e, F.elements) > 1), weak = ELEMENTS.filter((e) => matchup(e, F.elements) <= 1)
  if (strong.length === 0) return null
  const good = pick(strong, 12), first = pick(weak, 13), second = pick(weak.filter((e) => e !== first), 14)
  const options = [good, first, second].sort((a, b) => hash32(seed, n, a.length, a.charCodeAt(0)) - hash32(seed, n, b.length, b.charCodeAt(0)))
  return { form: F.form, good, options }
}

/** The cast of `world`: { n, id, room, biome, name, role, asks, teaches, holds, seed }, CAST a room outside corrupted ones, the first of a key room challengers who each `holds` one lock's key. A pure function of the world. */
export function trainerRoster(world) {
  const { seed, content, graph } = world
  const taught = RECIPES.filter((r) => r.learn === 'taught').sort((a, b) => (a.id < b.id ? -1 : 1))
  const out = []
  for (const room of content.rooms) {
    if (room.corrupt) continue
    const biome = graph.rooms[room.id].biome
    const [few, many] = room.level.lo < CHALLENGE_FROM ? CAST_OPENING : CAST
    const count = few + hash32(seed, room.id, 1, SEED) % (many - few + 1)
    const held = content.locks.filter((l) => l.key === room.id && l.kind !== 'ability' && l.kind !== 'guardian')
    for (let k = 0; k < count; k++) {
      const n = out.length
      const roll = hash32(seed, n, 3, SEED) / 2 ** 32
      let sum = 0
      let role = ROLES.find(([, w]) => (sum += w) > roll)[0]
      if (role === 'challenger' && room.level.lo < CHALLENGE_FROM) role = 'chatter'
      if (role === 'pro' && room.level.lo < PRO_FROM) role = 'chatter'
      const holds = k < held.length ? held[k].id : null
      if (holds !== null) role = 'challenger'
      const talks = role === 'chatter' || role === 'wanderer'
      out.push({
        n, id: `${ID}${n}`, room: room.id, biome, role, seed: hash32(seed, n, 5, SEED),
        name: `${NAMES[hash32(seed, n, 6, SEED) % NAMES.length]} of the ${biome}`,
        asks: talks ? askOf(seed, n, biome) : null,
        teaches: talks && hash32(seed, n, 7, SEED) % 3 === 0 ? taught[hash32(seed, n, 8, SEED) % taught.length].id : null,
        holds,
      })
    }
  }
  return out
}

// Where trainers may stand in room `room`: its ways first, so they bar the roads, and its glades, each clear of the doors and of calling into a town; `gates` the way points just inside its doors.
function groundOf(world, ground, room) {
  const here = world.walk.nodes.filter((n) => n.room === room)
  const doors = here.filter((n) => n.kind === 'door' || n.kind === 'exit'), safe = world.places.safe[room] ?? []
  const farM = (d, p) => Math.hypot(d.x - p.x, d.z - p.z)
  // A road or door node can stand well over its room's border, and a trainer only calls out from their own room's ground.
  const placeable = (p) => ground.roomAt(p.x, p.z) === room && safe.every((s) => Math.hypot(s.x - p.x, s.z - p.z) >= s.r + NOTICE_M)
  const ways = waysOf(world, room).filter(placeable).map((p, k) => ({ ...p, id: k, glade: false }))
  const inside = ways.filter((p) => doors.every((d) => farM(d, p) >= GATE_M))
  // Way points lie tens of metres apart, so a gate is GATE_M down the line from a door to its nearest one.
  const gates = doors.filter((d) => d.kind === 'door' && inside.length > 0).map((d, k) => {
    const to = inside.reduce((best, p) => (farM(d, p) < farM(d, best) ? p : best)), t = GATE_M / farM(d, to)
    const x = d.x + (to.x - d.x) * t, z = d.z + (to.z - d.z) * t
    return { x, y: ground.surface(x, z), z, id: ways.length + k, glade: false }
  }).filter(placeable)
  return { ways: [...gates, ...inside], gates, glades: quietNodes(world, room).filter(placeable).map((n) => ({ ...n, glade: true })), field: wayField(world, room) }
}

// `count` spots of `ground` for a roll: about half the doors gated, the roads before the glades, drawn anew by `roll`.
function spotsOf(seed, ground, count, roll, taken) {
  const h = (p, k) => hash32(seed, Math.round(p.x), Math.round(p.z), roll, k, SEED)
  const gates = new Set(ground.gates.filter((p) => h(p, 1) % 2 === 0))
  const rank = (p) => (gates.has(p) ? -1 : 0) + (p.glade ? 0.6 : 0) + h(p, 2) / 2 ** 32
  const free = [...ground.ways, ...ground.glades].filter((p) => taken.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= APART_M / 2))
  for (const apart of [APART_M, APART_M / 2]) {
    const out = spread(free, count, apart, rank)
    if (out.length === count) return out
  }
  return spread(free, count, APART_M / 4, rank)
}

const recipeLine = (r) => `Mix ${Object.entries(r.needs).map(([trait, k]) => `${k} of ${trait}`).join(' and ')}${r.with === null ? '' : ` with ${ITEMS[r.with].name}`} and you get ${ITEMS[r.product].name}. It has ${r.hint}.`
const leaderOf = (t) => t.party[0]

export class Trainers {
  constructor(game) {
    this.game = game
    this.cast = trainerRoster(game.world)
    this.grounds = new Map() // room -> groundOf
    this.lines = new Map() // room -> { roll, line: who stands this roll, placed }
    this.stock = new Stock() // of each room's cast that holds no key
    this.placed = new Map() // id -> where each trainer last stood, so an open panel outlives a roll
    this.now = { stamp: null, list: [], where: new Map() }
    this.beaten = new Map() // n -> the roll a trainer was beaten in, KEPT for a key holder; they pay once a roll
    this.asked = new Set() // n of each trainer whose question she answered
    this.told = new Set() // n of each trainer who told her their recipe
    this.rearmAt = new Map()
    this.challenged = null // the trainer whose challenge she has not answered
    this.fights = 0
  }

  // Who of room `room`'s cast stands in `roll`: key holders on their own fixed spots, then the rest the room's stock has left, a fresh draw and fresh ground each roll. Beaten ones stay until the roll turns.
  #lineOf(room, roll) {
    const { seed, content } = this.game.world
    const hit = this.lines.get(room)
    if (hit !== undefined && hit.roll === roll) return hit.line
    if (!this.grounds.has(room)) this.grounds.set(room, groundOf(this.game.world, this.game.ground, room))
    const ground = this.grounds.get(room), cast = this.cast.filter((t) => t.room === room)
    const held = cast.filter((t) => t.holds !== null), free = cast.filter((t) => t.holds === null)
    const up = [...free].sort((a, b) => hash32(seed, a.n, roll, SEED) - hash32(seed, b.n, roll, SEED)).slice(0, this.stock.standing(room, roll, free.length))
    const fixed = spotsOf(seed, ground, held.length, 0, [])
    const spots = [...fixed, ...spotsOf(seed, ground, up.length, roll, fixed)]
    const { lo, hi } = content.rooms[room].level
    const line = [...held, ...up].slice(0, spots.length).map((t, k) => {
      const p = spots[k], r = t.holds === null ? roll : 0
      const level = Math.round(lo + (hi - lo) * ground.field(p.x, p.z)) + 1 + hash32(seed, t.n, r, 4, SEED) % 2 + (t.role === 'pro' ? PRO_ABOVE : 0)
      return { ...t, roll: r, level, x: p.x, y: p.y, z: p.z, party: partyOf(hash32(seed, r), t.n, t.biome, level, t.role) }
    })
    this.lines.set(room, { roll, line })
    for (const t of line) this.placed.set(t.id, t)
    return line
  }

  // Everyone standing now, recounted each quarter of a game hour.
  #standing() {
    const { game, now } = this, { day, hour } = timeOf(game.clock), stamp = day * 96 + Math.floor(hour * 4)
    if (now.stamp === stamp) return now
    now.stamp = stamp
    const list = game.world.content.rooms.filter((r) => !r.corrupt).flatMap((r) => this.#lineOf(r.id, rollOf(game.world.seed, r.id, day, hour)))
    if (list.some((t, k) => t !== now.list[k]) || list.length !== now.list.length) {
      now.list = list
      now.where = new Map(list.map((t) => [t.id, t]))
    }
    return now
  }

  /** Every trainer standing now. */
  get roster() {
    return this.#standing().list
  }

  /** id -> trainer for everyone standing; the same Map until someone moves. */
  whereabouts() {
    return this.#standing().where
  }

  get(id) {
    this.#standing()
    const t = this.placed.get(id)
    if (t === undefined) throw new Error(`trainers: no trainer ${id}`)
    return t
  }

  /** Whether `t` is beaten for as long as they stand there. */
  down(t) {
    const r = this.beaten.get(t.n)
    return r === KEPT || (r !== undefined && r === t.roll)
  }

  #distance(t) {
    return Math.hypot(t.x - this.game.player.x, t.z - this.game.player.z)
  }

  /** The trainer who holds the key of lock `id`, or null. */
  holderOf(id) {
    const t = this.roster.find((q) => q.holds === id)
    return t === undefined ? null : t
  }

  /** Whether `t` will call her out when she comes near. */
  ready(t) {
    return !this.down(t) && this.game.clock.seconds >= (this.rearmAt.get(t.n) ?? -Infinity)
  }

  /** The challenger within NOTICE_M who should call her out now, or null. The caller applies `trainer-hail`. */
  due() {
    const { game } = this
    if (game.fight.busy || game.surveying || this.challenged !== null) return null
    const room = game.ground.roomAt(game.player.x, game.player.z)
    for (const t of this.roster) {
      if (t.room !== room || t.role !== 'challenger' || !this.ready(t)) continue
      if (this.#distance(t) <= NOTICE_M) return t.id
    }
    return null
  }

  // Refusing and fleeing are the one public act (trust.md): known everywhere at once.
  #dishonour(t) {
    this.game.host.publicAct('flee', 'trainer', t.x, t.z)
    this.rearmAt.set(t.n, this.game.clock.seconds + REARM_S)
  }

  /** Each frame: walking off from a challenge refuses it; a fight that took her away from it drops it. */
  update() {
    const t = this.challenged
    if (t === null) return
    if (this.game.fight.busy) {
      this.challenged = null
      this.rearmAt.set(t.n, this.game.clock.seconds + REARM_S)
    } else if (this.#distance(t) > WALK_OFF_M) {
      this.challenged = null
      this.#dishonour(t)
    }
  }

  /** Where a trainer's creature stands, for FightHost. */
  stand(fighterId) {
    const t = this.get(`${ID}${fighterId.slice(ID.length).split(':')[0]}`)
    return { x: t.x, z: t.z, runV: 0 }
  }

  /** The encounter FightHost.begin takes: one creature out, the rest in reserve, none tameable. */
  encounter(t) {
    const lead = leaderOf(t), danger = Math.min(1, t.level / 60)
    return {
      id: `${SEED},${t.n},${this.fights++}`, trainerN: t.n, trainerRoll: t.roll, xpMul: TRAINER_XP, family: FORMS[lead.form].family, form: lead.form, tier: lead.tier, level: lead.level, danger, roadM: 0, rewardMul: 1 + SPOIL_MUL * danger, reaction: 'stalk',
      x: t.x, z: t.z, corrupt: null, trainer: { id: t.id }, local: true, pack: t.party.map((p) => ({ ...p })),
    }
  }

  /** A fight finished: a win pays the spoils once; a flight costs her honour; a loss only rearms them. */
  fightDone(result, enc) {
    if (enc.trainerN === undefined) return
    const { game } = this, t = this.get(this.cast[enc.trainerN].id)
    if (result.winner === 'players' && !result.fled) {
      this.beaten.set(t.n, t.holds === null ? enc.trainerRoll : KEPT)
      if (t.holds === null) this.stock.beaten(t.room, enc.trainerRoll)
      game.purse = receive(game.purse, rollLoot(`chest-${enc.tier}`, game.world.seed, [t.n, enc.trainerRoll], Math.floor(game.clock.elapsed / 24)))
      if (t.holds !== null) game.locks.gain(t.holds)
    } else if (result.fled) this.#dishonour(t)
    else this.rearmAt.set(t.n, game.clock.seconds + REARM_S)
  }

  save() {
    return { beaten: [...this.beaten], stock: this.stock.save(), asked: [...this.asked], told: [...this.told], fights: this.fights }
  }

  restore(doc) {
    this.beaten = new Map(doc.beaten)
    this.stock.restore(doc.stock)
    this.lines.clear()
    this.now.stamp = null
    this.asked = new Set(doc.asked)
    this.told = new Set(doc.told)
    this.fights = doc.fights
  }

  #hint(t) {
    const lead = leaderOf(t)
    return `${t.party.length} of mine have never lost. My ${lead.form} leads them, and it is L${lead.level}. I will not call you out; that would be cruel. But if you ask, I will not refuse.`
  }

  #greeting(t) {
    if (this.down(t)) return t.role === 'wanderer' ? 'Good to see you on the path again.' : 'You fought well. Mind how you go.'
    if (t.role === 'pro') return this.#hint(t)
    if (t.role === 'wanderer') return `I have walked the ${t.biome} for years and I would not trade a day of it.`
    const lead = leaderOf(t)
    return t.role === 'challenger' ? 'Fair fight, fair spoils. Any time.' : `I was just resting my ${lead.form}. It could use the practice, if you are of a mind to try us.`
  }

  /** What trainer `t` says now, as the panel's { name, text, options }. */
  panel(t) {
    if (t.asks !== null && !this.asked.has(t.n)) {
      return {
        name: t.name, text: `You look like you know your creatures. How do I beat a ${t.asks.form}? I keep losing to them.`,
        options: [...t.asks.options.map((e) => ({ id: `answer:${e}`, label: `Use ${e}` })), { id: 'answer:none', label: 'No idea' }],
      }
    }
    const options = []
    if (t.role !== 'wanderer' && !this.down(t)) options.push({ id: 'fight', label: t.role === 'pro' ? 'Ask for a fight' : 'Challenge them' })
    if (t.teaches !== null && !this.told.has(t.n) && !this.game.trade.known.has(t.teaches)) options.push({ id: 'recipe', label: 'Know any brews?' })
    return { name: t.name, text: this.#greeting(t), options }
  }

  hail(t) {
    if (t.role !== 'challenger' || this.down(t)) throw new Error(`trainers: ${t.id} has no challenge for her`)
    if (this.#distance(t) > NOTICE_M) throw new Error(`trainers: ${this.#distance(t).toFixed(1)} m from ${t.id}, notice reach is ${NOTICE_M}`)
    this.challenged = t
    return this.hailPanel(t)
  }

  /** The panel of the challenge she has not answered. */
  hailPanel(t) {
    const line = t.holds === null ? `You there! My ${leaderOf(t).form} wants a fight, and I want your coin.` : `You want ${this.game.locks.list.find((l) => l.id === t.holds).what}? I have it. Beat my ${leaderOf(t).form} and it is yours.`
    return { name: t.name, text: line, forced: true, options: [{ id: 'accept', label: 'Accept' }, { id: 'refuse', label: 'Refuse' }] }
  }

  #begin(t) {
    if (this.game.fight.busy) throw new Error('trainers: a fight is already on')
    this.game.fight.begin(this.encounter(t), this.game.player)
    return { name: t.name, text: '', options: [] }
  }

  choose(t, option) {
    const { game } = this
    if (option === 'accept' || option === 'refuse') {
      if (this.challenged === null || this.challenged.n !== t.n) throw new Error(`trainers: ${t.id} has not challenged her`) // by n: the roll may turn mid-answer and re-place them
      this.challenged = null
      if (option === 'accept') return this.#begin(t)
      this.#dishonour(t)
      return { name: t.name, text: 'So that is the kind of trainer you are. People will hear of this.', options: [] }
    }
    if (this.#distance(t) > TALK_M) throw new Error(`trainers: ${this.#distance(t).toFixed(1)} m from ${t.id}, talk reach is ${TALK_M}`)
    if (option === 'fight') {
      if (t.role === 'wanderer' || this.down(t)) throw new Error(`trainers: ${t.id} will not fight`)
      return this.#begin(t)
    }
    if (option === 'recipe') {
      if (t.teaches === null) throw new Error(`trainers: ${t.id} knows no recipe`)
      const r = RECIPES.find((q) => q.id === t.teaches)
      this.told.add(t.n)
      game.trade.known = new Set([...game.trade.known, r.id])
      return { name: t.name, text: recipeLine(r), options: [] }
    }
    if (option.startsWith('answer:')) {
      if (t.asks === null || this.asked.has(t.n)) throw new Error(`trainers: ${t.id} asked her nothing`)
      const said = option.slice('answer:'.length)
      this.asked.add(t.n)
      if (said !== 'none') game.host.publicAct('advice', said === t.asks.good ? 'good' : 'bad', t.x, t.z)
      return { ...this.panel(t), text: said === 'none' ? 'Fair enough. I will keep at it.' : 'Thanks. I will try that.' }
    }
    throw new Error(`trainers: no option ${option}`)
  }
}

const speakerNear = (game, t) => {
  const d = Math.hypot(t.x - game.player.x, t.z - game.player.z)
  if (d > TALK_M) throw new Error(`trainers: ${d.toFixed(1)} m from ${t.id}, talk reach is ${TALK_M}`)
}

export const TRAINER_EVENTS = {
  'trainer-hail'(game, { id }) {
    return game.trainers.hail(game.trainers.get(id))
  },
  'trainer-talk'(game, { id }) {
    if (game.fight.on) throw new Error('trainers: no talking mid-fight')
    const t = game.trainers.get(id)
    speakerNear(game, t)
    return game.trainers.panel(t)
  },
  'trainer-choose'(game, { id, option }) {
    return game.trainers.choose(game.trainers.get(id), option)
  },
}
