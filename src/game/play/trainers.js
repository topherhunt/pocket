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
import { Company, stepTo } from './company.js'
import { openingRoad, quietNodes, spread, waysOf, wayField } from './sites.js'
import { PEOPLES, TRAINER_PEOPLES } from './trainer-peoples.js'

/** How near a challenger must be to call her out, metres. */
export const NOTICE_M = 28
/** Walking this far from a challenge she has not answered refuses it. */
export const WALK_OFF_M = 34
/** How near she must stand to talk, metres. */
export const TALK_M = 6
/** Game seconds before a challenger she refused, fled or lost to calls her out again. */
export const REARM_S = 1800
/** A room's cast. */
export const CAST = [8, 12]
/** The lines her honour with a trainer's people crosses (trust.md, Honour): under `watched` a challenger's reach doubles; under `cornered` they force the fight and she cannot flee it. */
export const HONOUR = { watched: 50, cornered: 25 }
/** How far clear of the road from the wreck to the first town the opening pair's trainers stand, beyond notice reach. */
const OPENING_CLEAR_M = 8
/** Of the rooms past the opening, how many hold a planned road gate: one trainer fixed on a way at this share up the room's band (trainers.md, Road gates). */
const GATE_ROOMS = 1 / 3
const GATE_BAND = 0.8
/** How far beyond a win over its wild a win over a trainer's creature pays in XP. */
export const TRAINER_XP = 2
const APART_M = 40
const GATE_M = 12 // how far inside a door a trainer gating it stands
const PRO_ABOVE = 8
const PRO_FROM = 20
const KEPT = -1 // the roll a key holder stays beaten in: all of them
const SEED = 7717
const ID = 'trainer:'
const SETTLED_SHARE = 0.5 // of a settlement room's cast, how many are that people's
const NEIGHBOUR_SHARE = 0.3 // and of a neighbouring room of the same biome
const WANDER = { mps: 0.7, nearM: 150, pauseS: [5, 20], heedM: 8 }
const SCUFFLE = { everyS: 30, odds: 0.01, nearM: [25, 70], forS: 120, madOdds: 0.25 }
const TROUBLES = ['trapped', 'stuck', 'hunting']
const SPOIL_MUL = 4
const TROUBLE_OVER = 2 // levels what has a trainer in trouble stands above them

export const isTrainerFighter = (id) => id.startsWith(ID)

const partySize = (level, role, people) => {
  if (role === 'pro') return 4
  return (level < 10 ? 1 : level < 25 ? 2 : 3) + PEOPLES[people].more
}

/** The forms a trainer of this level and biome keeps: the highest tier whose wild band has begun, as a quest's foe. */
export function poolOf(biome, level) {
  const open = Object.values(FORMS).filter((f) => f.biome === biome && f.tier !== 'A' && apexBiome(f) === null && TIERS[f.tier].wild[0] <= level)
  if (open.length === 0) throw new Error(`trainers: no ${biome} form is wild at level ${level}`)
  const top = Math.max(...open.map((f) => TIERS[f.tier].wild[0]))
  return open.filter((f) => TIERS[f.tier].wild[0] === top).sort((a, b) => (a.form < b.form ? -1 : 1))
}

function partyOf(seed, n, biome, level, role, people) {
  const pool = poolOf(biome, level), size = partySize(level, role, people), sealed = PEOPLES[people].walks !== 'all'
  return Array.from({ length: size }, (_, k) => {
    const F = pool[hash32(seed, n, k, SEED) % pool.length]
    return { id: `${ID}${n}:${k}`, form: F.form, tier: F.tier, level: Math.max(1, level - k), ...(k > 0 && sealed ? { reserve: true } : {}) }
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

// room -> { people, share } for each room a nonhuman people's trainers walk: settlement rooms, then their neighbours of the same biome.
function foreignRooms(world) {
  const { graph, places } = world, out = new Map()
  const homes = places.settlements.filter((s) => s.people in PEOPLES)
  for (const s of homes) out.set(s.room, { people: s.people, share: SETTLED_SHARE })
  for (const s of homes) {
    for (const e of graph.edges) {
      const other = e.a === s.room ? e.b : e.b === s.room ? e.a : null
      if (other !== null && !out.has(other) && graph.rooms[other].biome === graph.rooms[s.room].biome) out.set(other, { people: s.people, share: NEIGHBOUR_SHARE })
    }
  }
  return out
}

/** The cast of `world`: { n, id, room, biome, people, name, role, asks, teaches, travels, holds, gate, trouble, seed }, CAST a room outside corrupted ones, the first of a key room challengers who each `holds` one lock's key, then in some rooms a `gate`. A pure function of the world. */
export function trainerRoster(world) {
  const { seed, content, graph } = world
  const taught = RECIPES.filter((r) => r.learn === 'taught').sort((a, b) => (a.id < b.id ? -1 : 1))
  const opening = [content.opening.wreckRoom, content.opening.townRoom]
  const foreign = foreignRooms(world)
  const out = []
  for (const room of content.rooms) {
    if (room.corrupt) continue
    const biome = graph.rooms[room.id].biome
    const count = CAST[0] + hash32(seed, room.id, 1, SEED) % (CAST[1] - CAST[0] + 1)
    const held = content.locks.filter((l) => l.key === room.id && l.kind !== 'ability' && l.kind !== 'guardian')
    const gated = !opening.includes(room.id) && hash32(seed, room.id, 2, SEED) / 2 ** 32 < GATE_ROOMS
    for (let k = 0; k < count; k++) {
      const n = out.length
      const folk = foreign.get(room.id)
      const people = folk !== undefined && hash32(seed, n, 10, SEED) / 2 ** 32 < folk.share ? folk.people : 'humans'
      const { names, title, roles } = PEOPLES[people]
      const roll = hash32(seed, n, 3, SEED) / 2 ** 32
      let sum = 0
      let role = roles.find(([, w]) => (sum += w) > roll)[0]
      if (role === 'pro' && room.level.lo < PRO_FROM) role = people === 'humans' ? 'chatter' : 'challenger'
      const holds = k < held.length ? held[k].id : null
      const gate = k === held.length && gated
      if (holds !== null || gate) role = 'challenger'
      const talks = role === 'chatter' || role === 'wanderer'
      out.push({
        n, id: `${ID}${n}`, room: room.id, biome, people, role, seed: hash32(seed, n, 5, SEED),
        name: `${names[hash32(seed, n, 6, SEED) % names.length]} of ${title === null ? `the ${biome}` : title}`,
        asks: talks ? askOf(seed, n, biome) : null,
        teaches: talks && hash32(seed, n, 7, SEED) % 3 === 0 ? taught[hash32(seed, n, 8, SEED) % taught.length].id : null,
        travels: holds === null && !gate && role !== 'pro' && hash32(seed, n, 12, SEED) % (talks ? 2 : 5) === 0,
        holds, gate,
        trouble: role === 'needy' ? TROUBLES[hash32(seed, n, 9, SEED) % TROUBLES.length] : null,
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
  const { wreckRoom, townRoom } = world.content.opening
  const road = room === wreckRoom || room === townRoom ? openingRoad(world) : []
  // A road or door node can stand well over its room's border, and a trainer only calls out from their own room's ground.
  const placeable = (p) => ground.owns(room, p.x, p.z) && safe.every((s) => Math.hypot(s.x - p.x, s.z - p.z) >= s.r + NOTICE_M) && road.every((q) => farM(q, p) >= NOTICE_M + OPENING_CLEAR_M)
  const ways = waysOf(world, room).filter(placeable).map((p, k) => ({ ...p, id: k, glade: false }))
  const inside = ways.filter((p) => doors.every((d) => farM(d, p) >= GATE_M))
  // Way points lie tens of metres apart, so a gate is GATE_M down the line from a door to its nearest one.
  const gates = doors.filter((d) => d.kind === 'door' && inside.length > 0).map((d, k) => {
    const to = inside.reduce((best, p) => (farM(d, p) < farM(d, best) ? p : best)), t = GATE_M / farM(d, to)
    const x = d.x + (to.x - d.x) * t, z = d.z + (to.z - d.z) * t
    return { x, z, id: ways.length + k, glade: false }
  }).filter(placeable).map((p) => ({ ...p, y: ground.surface(p.x, p.z) }))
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
const fixedPost = (t) => t.holds !== null || t.gate

export class Trainers {
  constructor(game) {
    this.game = game
    this.cast = trainerRoster(game.world)
    this.grounds = new Map() // room -> groundOf
    this.lines = new Map() // room -> { roll, line: who stands this roll, placed }
    this.stock = new Stock() // of each room's cast that holds no key
    this.placed = new Map() // id -> where each trainer last stood, so an open panel outlives a roll
    this.now = { stamp: null, list: [], where: new Map() }
    this.resident = new Set() // rooms whose tiles are in; tiles never leave
    this.beaten = new Map() // n -> the roll a trainer was beaten in, KEPT for a key holder; they pay once a roll
    this.asked = new Set() // n of each trainer whose question she answered
    this.told = new Set() // n of each trainer who told her their recipe
    this.helped = new Set() // n of each trainer she got out of trouble
    this.rearmAt = new Map()
    this.challenged = null // the trainer whose challenge she has not answered
    this.fights = 0
    this.company = new Company(game, () => { this.now.stamp = null })
    this.paths = new Map() // room -> walk node id -> the nodes a wanderer may step to
    this.scuffle = null // { n, until }: the trainer fighting the wild near her
    this.scuffleStep = 0
    this.seconds = null // the clock at the last update
  }

  // Who of room `room`'s cast stands in `roll`: key holders on their own fixed spots, then the rest the room's stock has left, a fresh draw and fresh ground each roll. Beaten ones stay until the roll turns.
  #lineOf(room, roll) {
    const { seed, content } = this.game.world
    const hit = this.lines.get(room)
    if (hit !== undefined && hit.roll === roll) return hit.line
    if (!this.grounds.has(room)) this.grounds.set(room, groundOf(this.game.world, this.game.ground, room))
    const ground = this.grounds.get(room), cast = this.cast.filter((t) => t.room === room)
    const held = cast.filter(fixedPost), free = cast.filter((t) => !fixedPost(t))
    const up = [...free].sort((a, b) => hash32(seed, a.n, roll, SEED) - hash32(seed, b.n, roll, SEED)).slice(0, this.stock.standing(room, roll, free.length))
    const fixed = spotsOf(seed, ground, held.length, 0, [])
    const spots = [...fixed, ...spotsOf(seed, ground, up.length, roll, fixed)]
    const { lo, hi } = content.rooms[room].level
    const line = [...held, ...up].slice(0, spots.length).map((t, k) => {
      const p = spots[k], r = fixedPost(t) ? 0 : roll
      const level = Math.round(lo + (hi - lo) * (t.gate ? GATE_BAND : ground.field(p.x, p.z))) + 1 + hash32(seed, t.n, r, 4, SEED) % 2 + (t.role === 'pro' ? PRO_ABOVE : 0)
      return { ...t, roll: r, level, x: p.x, y: p.y, z: p.z, party: partyOf(hash32(seed, r), t.n, t.biome, level, t.role, t.people) }
    })
    this.lines.set(room, { roll, line })
    for (const t of line) this.placed.set(t.id, t)
    return line
  }

  // Everyone standing now, recounted each quarter of a game hour and whenever a room's tiles stream in. A room still out stands nobody; its line is a pure function of the world, so that changes nothing but when it is computed.
  #standing() {
    const { game, now } = this, { day, hour } = timeOf(game.clock), stamp = day * 96 + Math.floor(hour * 4)
    const rooms = game.world.content.rooms.filter((r) => !r.corrupt)
    for (const r of rooms) if (!this.resident.has(r.id) && game.ground.roomIn(r.id)) { this.resident.add(r.id); now.stamp = null }
    if (now.stamp === stamp) return now
    const list = rooms.filter((r) => this.resident.has(r.id)).flatMap((r) => this.#lineOf(r.id, rollOf(game.world.seed, r.id, day, hour))).filter((t) => !this.company.has(t))
    if (this.company.c !== null) {
      list.push(this.company.c)
      this.placed.set(this.company.c.id, this.company.c)
    }
    now.stamp = stamp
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

  /** id -> trainer for everyone standing; the same Map until the line changes. */
  whereabouts() {
    return this.#standing().where
  }

  /** Who is walking or fighting on their own feet, their x, y, z, heading and pose read each frame. */
  movers() {
    return this.roster.filter((t) => t.pose !== undefined)
  }

  /** The creatures out of the Pocket beside `t`, by how their people keep them. */
  walkers(t) {
    const going = this.company.has(t)
    if (this.down(t) && !going) return []
    const party = going ? this.company.fit() : t.party, { walks } = PEOPLES[t.people]
    return walks === 'all' ? party : walks === 'lead' ? party.slice(0, 1) : []
  }

  /** What is attacking the trainer in the fight near her, as { t, pack }, or null. */
  scuffling() {
    if (this.scuffle === null) return null
    const t = this.get(this.cast[this.scuffle.n].id)
    return { t, pack: this.#trouble(t) }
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

  /** How near a challenger of `people` must be to call her out: her honour with them sets it. */
  reach(people) {
    return this.honour(people) < HONOUR.watched ? NOTICE_M * 2 : NOTICE_M
  }

  cornered(people) {
    return this.honour(people) < HONOUR.cornered
  }

  honour(people) {
    return this.game.host.honour(people)
  }

  #act(act, subject, t) {
    const was = new Map(TRAINER_PEOPLES.map((p) => [p, this.honour(p)]))
    this.game.host.publicAct(act, subject, t.x, t.z)
    for (const p of TRAINER_PEOPLES) {
      const { plural } = PEOPLES[p]
      for (const [line, text] of [[HONOUR.watched, `Word of you has spread among ${plural}. Their trainers will single you out from further off.`], [HONOUR.cornered, `Your name is mud among ${plural}. Their trainers will force a fight on you now, and you will not get away.`]]) {
        if (was.get(p) >= line && this.honour(p) < line) this.game.notices.push(text)
      }
    }
  }

  /** Whether `t` will call her out when she comes near. */
  ready(t) {
    return !this.down(t) && !this.company.has(t) && this.game.clock.seconds >= (this.rearmAt.get(t.n) ?? -Infinity)
  }

  /** The challenger within `reach` who should call her out now, or null. The caller applies `trainer-hail`. */
  due() {
    const { game } = this
    if (game.fight.busy || game.surveying || this.challenged !== null) return null
    const room = game.ground.roomAt(game.player.x, game.player.z)
    for (const t of this.roster) {
      if (t.room !== room || t.role !== 'challenger' || !this.ready(t)) continue
      if (this.#distance(t) <= this.reach(t.people)) return t.id
    }
    return null
  }

  // Refusing and fleeing are the one public act (trust.md): known everywhere at once.
  #dishonour(t) {
    this.#act('flee', 'trainer', t)
    this.rearmAt.set(t.n, this.game.clock.seconds + REARM_S)
  }

  // Walking off from a challenge refuses it; a fight that took her away from it drops it.
  #answer() {
    const t = this.challenged
    if (t === null) return
    if (this.game.fight.busy) {
      this.challenged = null
      this.rearmAt.set(t.n, this.game.clock.seconds + REARM_S)
    } else if (this.#distance(t) > this.reach(t.people) + WALK_OFF_M - NOTICE_M) {
      this.challenged = null
      this.#dishonour(t)
    }
  }

  // Room `room`'s walk graph without its doors or town ground, so a wanderer stays home.
  #pathsOf(room) {
    if (!this.paths.has(room)) {
      const { walk, places } = this.game.world, safe = places.safe[room] ?? []
      const inside = (n) => n.room === room && n.kind !== 'door' && n.kind !== 'exit' && this.game.ground.owns(room, n.x, n.z) && safe.every((s) => Math.hypot(s.x - n.x, s.z - n.z) >= s.r)
      const nodes = new Map(walk.nodes.filter(inside).map((n) => [n.id, { node: n, next: [] }]))
      for (const e of walk.edges) {
        if (e.kind === 'door' || !nodes.has(e.a) || !nodes.has(e.b)) continue
        nodes.get(e.a).next.push(nodes.get(e.b))
        nodes.get(e.b).next.push(nodes.get(e.a))
      }
      this.paths.set(room, [...nodes.values()].filter((p) => p.next.length > 0))
    }
    return this.paths.get(room)
  }

  // A wanderer near her ambles from node to node of their room, stopping a while at each and for anyone who comes up to them.
  #wander(t, dt, seconds) {
    if (t.walk === undefined) {
      const paths = this.#pathsOf(t.room)
      if (paths.length === 0) { t.walk = null; return }
      t.pose = 'idle'
      t.walk = { to: paths.reduce((a, b) => (Math.hypot(b.node.x - t.x, b.node.z - t.z) < Math.hypot(a.node.x - t.x, a.node.z - t.z) ? b : a)), from: null, until: 0, k: 0 }
    }
    const w = t.walk
    if (w === null) return
    if (this.#distance(t) <= WANDER.heedM) {
      t.pose = 'idle'
      t.heading = Math.atan2(this.game.player.x - t.x, this.game.player.z - t.z)
    } else if (seconds < w.until) t.pose = 'idle'
    else {
      t.pose = 'walk'
      if (!stepTo(t, w.to.node, WANDER.mps * dt, this.game.ground)) return
      const h = hash32(t.seed, w.k++, SEED), { pauseS } = WANDER
      const onward = w.to.next.filter((p) => p !== w.from)
      const next = (onward.length > 0 ? onward : w.to.next)
      w.from = w.to
      w.to = next[h % next.length]
      w.until = seconds + pauseS[0] + hash32(h, 1) % (pauseS[1] - pauseS[0])
    }
  }

  // Now and then a trainer in earshot is set on by the room's wild; one with her can be, however near.
  #scuffles(seconds) {
    const step = Math.floor(seconds / SCUFFLE.everyS)
    if (step === this.scuffleStep) return
    this.scuffleStep = step
    const { game } = this, on = this.scuffle
    if (on !== null) {
      if (seconds >= on.until) this.#scuffleOver()
      return
    }
    const room = game.ground.roomAt(game.player.x, game.player.z)
    const t = this.roster.find((q) => {
      const d = this.#distance(q), { nearM } = SCUFFLE, going = this.company.has(q)
      return (q.room === room || going) && !fixedPost(q) && q.role !== 'needy' && (going || !this.down(q)) && (going || d >= nearM[0]) && d <= nearM[1] && hash32(game.world.seed, q.n, step, 15, SEED) / 2 ** 32 < SCUFFLE.odds
    })
    if (t === undefined) return
    this.scuffle = { n: t.n, until: seconds + SCUFFLE.forS }
    t.pose = 'threaten'
    game.notices.push(`${t.name} is fighting off something nearby.`)
  }

  #scuffleOver() {
    const t = this.get(this.cast[this.scuffle.n].id)
    this.scuffle = null
    t.pose = 'idle'
  }

  /** Each frame: challenges she left unanswered, then whoever walks or fights near her. */
  update() {
    const { game } = this, seconds = game.clock.seconds, dt = this.seconds === null ? 0 : seconds - this.seconds
    this.seconds = seconds
    this.#answer()
    const busy = game.fight.busy
    const fighting = this.scuffle === null ? null : this.scuffle.n
    this.company.update(dt, seconds, this.company.c !== null && (busy || this.company.c.n === fighting))
    if (busy || dt <= 0) return
    this.#scuffles(seconds)
    for (const t of this.roster) {
      if (t.role === 'wanderer' && t.n !== fighting && !this.company.has(t) && this.#distance(t) <= WANDER.nearM) this.#wander(t, dt, seconds)
    }
  }

  /** Where a trainer's creature stands, for FightHost. */
  stand(fighterId) {
    const t = this.get(`${ID}${fighterId.slice(ID.length).split(':')[0]}`)
    return { x: t.x, z: t.z, runV: 0 }
  }

  /** The encounter FightHost.begin takes: one creature out, the rest in reserve, none tameable. Her honour low enough, she cannot flee it. */
  encounter(t) {
    const lead = leaderOf(t), danger = Math.min(1, t.level / 60)
    return {
      id: `${SEED},${t.n},${this.fights++}`, trainerN: t.n, trainerRoll: t.roll, xpMul: TRAINER_XP, family: FORMS[lead.form].family, form: lead.form, tier: lead.tier, level: lead.level, danger, roadM: 0, rewardMul: 1 + SPOIL_MUL * danger, reaction: 'stalk',
      x: t.x, z: t.z, corrupt: null, trainer: { id: t.id }, pack: t.party.map((p) => ({ ...p })), pinned: this.cornered(t.people), ...(this.cornered(t.people) ? { line: `${t.name} has you cornered` } : {}),
    }
  }

  // What has `t` in trouble: one more of the room's creatures than they keep, all out at once, a little above them.
  #trouble(t) {
    const pool = poolOf(t.biome, t.level)
    return Array.from({ length: t.party.length + 1 }, (_, k) => {
      const F = pool[hash32(this.game.world.seed, t.n, t.roll, k, SEED) % pool.length]
      return { id: `${ID}${t.n}:w${k}`, form: F.form, tier: F.tier, level: t.level + TROUBLE_OVER }
    })
  }

  /** The fight `t` needs her in: their creatures stand with hers against what has them in trouble. */
  helpEncounter(t) {
    const pack = this.#trouble(t), party = this.company.has(t) ? this.company.fit() : t.party
    return { ...this.encounter(t), pinned: false, pack, allies: party.map(({ id, form, level }) => ({ id, form, level })), helping: true, scuffle: this.scuffle !== null && this.scuffle.n === t.n, form: pack[0].form, tier: pack[0].tier, level: pack[0].level, family: FORMS[pack[0].form].family }
  }

  /** The encounter of the trainer's fight whose fighter id is `fighterId`, or null for any other id: a friend's fight she joins. */
  encounterOfFighter(fighterId) {
    if (!isTrainerFighter(fighterId)) return null
    const [n, k] = fighterId.slice(ID.length).split(':')
    const t = this.get(`${ID}${n}`)
    return k.startsWith('w') ? this.helpEncounter(t) : this.encounter(t)
  }

  /** The relay would not hold her fight with a trainer: they call again after REARM_S. */
  refused(enc) {
    if (enc.trainerN !== undefined) this.rearmAt.set(enc.trainerN, this.game.clock.seconds + REARM_S)
  }

  /** A fight finished: a win pays the spoils once; a flight costs her honour; a loss only rearms them. */
  fightDone(result, enc) {
    this.company.fought(result.fallen)
    if (enc.trainerN === undefined) return
    const { game } = this, t = this.get(this.cast[enc.trainerN].id)
    if (enc.scuffle) this.#scuffleOver()
    if (result.winner === 'players' && !result.fled) {
      if (enc.scuffle) {
        if (hash32(game.world.seed, t.n, this.fights, SEED) / 2 ** 32 < SCUFFLE.madOdds) {
          game.notices.push(`${t.name}: That was my fight! Keep your creatures out of it next time.`)
          return
        }
        game.notices.push(`${t.name}: Thank you. I will not forget that.`)
        this.#act('aid', null, t)
      } else if (enc.helping === true) {
        this.helped.add(t.n)
        this.#act('aid', null, t)
      } else {
        this.beaten.set(t.n, fixedPost(t) ? KEPT : enc.trainerRoll)
        if (!fixedPost(t)) this.stock.beaten(t.room, enc.trainerRoll)
        this.#act('duel', null, t)
      }
      game.purse = receive(game.purse, rollLoot(`chest-${enc.tier}`, game.world.seed, [t.n, enc.trainerRoll], Math.floor(game.clock.elapsed / 24)))
      if (t.holds !== null) game.locks.gain(t.holds)
    } else if (result.fled) this.#dishonour(t)
    else this.rearmAt.set(t.n, game.clock.seconds + REARM_S)
  }

  save() {
    return { beaten: [...this.beaten], stock: this.stock.save(), asked: [...this.asked], told: [...this.told], helped: [...this.helped], fights: this.fights, company: this.company.save() }
  }

  restore(doc) {
    this.beaten = new Map(doc.beaten)
    this.stock.restore(doc.stock)
    this.lines.clear()
    this.now.stamp = null
    this.asked = new Set(doc.asked)
    this.told = new Set(doc.told)
    this.helped = new Set(doc.helped)
    this.fights = doc.fights
    this.company.restore(doc.company)
  }

  #plea(t) {
    const foe = this.#trouble(t)[0].form, mine = leaderOf(t).form
    if (t.trouble === 'trapped') return `Over here! ${foe}s have me penned in and my ${mine} cannot hold them alone. Will you stand with me?`
    if (t.trouble === 'stuck') return `My ${mine} is caught fast and the ${foe}s are closing on it. I cannot leave it. Please, help me drive them off.`
    return `I have tracked these ${foe}s for days and I will not get another chance. I cannot take them alone, but the two of us could.`
  }

  #hint(t) {
    const lead = leaderOf(t)
    return `${t.party.length} of mine have never lost. My ${lead.form} leads them, and it is L${lead.level}. I will not call you out; that would be cruel. But if you ask, I will not refuse.`
  }

  #greeting(t) {
    if (this.helped.has(t.n)) return 'I would not be standing here but for you. Thank you.'
    if (t.role === 'needy') return this.#plea(t)
    if (this.down(t)) return t.role === 'wanderer' ? 'Good to see you on the path again.' : PEOPLES[t.people].beaten
    if (t.role === 'pro') return this.#hint(t)
    if (t.role === 'wanderer') return PEOPLES[t.people].wander(t.biome)
    const lead = leaderOf(t)
    return t.role === 'challenger' ? 'Fair fight, fair spoils. Any time.' : `I was just resting my ${lead.form}. It could use the practice, if you are of a mind to try us.`
  }

  /** What trainer `t` says now, as the panel's { name, text, options }. */
  panel(t) {
    if (this.scuffle !== null && this.scuffle.n === t.n) return { name: t.name, text: 'They are all over me! Stand with me or stand clear!', options: [{ id: 'join', label: 'Join the fight' }] }
    if (this.company.has(t)) return this.company.panel(t)
    if (t.asks !== null && !this.asked.has(t.n)) {
      return {
        name: t.name, text: `You look like you know your creatures. How do I beat a ${t.asks.form}? I keep losing to them.`,
        options: [...t.asks.options.map((e) => ({ id: `answer:${e}`, label: `Use ${e}` })), { id: 'answer:none', label: 'No idea' }],
      }
    }
    const options = []
    if (t.role === 'needy' && !this.helped.has(t.n)) options.push({ id: 'help', label: 'Help them' })
    else if (t.role !== 'needy' && t.role !== 'wanderer' && !this.down(t)) options.push({ id: 'fight', label: t.role === 'pro' ? 'Ask for a fight' : 'Challenge them' })
    if (t.teaches !== null && !this.told.has(t.n) && !this.game.trade.known.has(t.teaches)) options.push({ id: 'recipe', label: 'Know any brews?' })
    const settled = t.role === 'needy' ? this.helped.has(t.n) : t.role !== 'challenger' || this.down(t)
    if (this.company.offers(t, settled)) options.push({ id: 'travel', label: 'Travel together' })
    return { name: t.name, text: `${this.#greeting(t)}${options.some((o) => o.id === 'travel') ? ' Which way are you headed? I would not mind the company.' : ''}`, options }
  }

  hail(t) {
    if (t.role !== 'challenger' || this.down(t)) throw new Error(`trainers: ${t.id} has no challenge for her`)
    if (this.#distance(t) > this.reach(t.people)) throw new Error(`trainers: ${this.#distance(t).toFixed(1)} m from ${t.id}, notice reach is ${this.reach(t.people)}`)
    if (this.cornered(t.people)) return this.#begin(t, this.encounter(t))
    this.challenged = t
    return this.hailPanel(t)
  }

  /** The panel of the challenge she has not answered. */
  hailPanel(t) {
    const line = t.holds === null ? PEOPLES[t.people].hail(leaderOf(t).form) : `You want ${this.game.locks.list.find((l) => l.id === t.holds).what}? I have it. Beat my ${leaderOf(t).form} and it is yours.`
    return { name: t.name, text: line, forced: true, options: [{ id: 'accept', label: 'Accept' }, { id: 'refuse', label: 'Refuse' }] }
  }

  #begin(t, enc) {
    if (this.game.fight.busy) throw new Error('trainers: a fight is already on')
    this.game.fight.begin(enc, this.game.player)
    return { name: t.name, text: '', options: [] }
  }

  choose(t, option) {
    const { game } = this
    if (option === 'accept' || option === 'refuse') {
      if (this.challenged === null || this.challenged.n !== t.n) throw new Error(`trainers: ${t.id} has not challenged her`) // by n: the roll may turn mid-answer and re-place them
      this.challenged = null
      if (option === 'accept') return this.#begin(t, this.encounter(t))
      this.#dishonour(t)
      return { name: t.name, text: 'So that is the kind of trainer you are. People will hear of this.', options: [] }
    }
    if (this.#distance(t) > TALK_M) throw new Error(`trainers: ${this.#distance(t).toFixed(1)} m from ${t.id}, talk reach is ${TALK_M}`)
    if (option === 'fight') {
      if (t.role === 'wanderer' || t.role === 'needy' || this.down(t)) throw new Error(`trainers: ${t.id} will not fight`)
      return this.#begin(t, this.encounter(t))
    }
    if (option === 'help') {
      if (t.role !== 'needy' || this.helped.has(t.n)) throw new Error(`trainers: ${t.id} needs no help`)
      return this.#begin(t, this.helpEncounter(t))
    }
    if (option === 'join') {
      if (this.scuffle === null || this.scuffle.n !== t.n) throw new Error(`trainers: ${t.id} is in no fight`)
      return this.#begin(t, this.helpEncounter(t))
    }
    if (option === 'travel') {
      if (!this.company.offers(t, true) || !t.travels) throw new Error(`trainers: ${t.id} will not travel with her`)
      this.company.start(t)
      this.now.stamp = null
      return { name: t.name, text: 'Good. Lead on.', options: [] }
    }
    if (option === 'part') {
      if (!this.company.has(t)) throw new Error(`trainers: ${t.id} is not travelling with her`)
      return this.company.part()
    }
    if (option.startsWith('give:')) {
      if (!this.company.has(t)) throw new Error(`trainers: ${t.id} is not travelling with her`)
      return this.company.give(option.slice('give:'.length))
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
