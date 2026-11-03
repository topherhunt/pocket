// The main-line bot (design/pocket/systems/v5-client.md §C): plays a headless PocketGame from the wreck to the Vault through its public actions (apply and the methods over it), planning rooms as the sim's room-world does. Reads state freely; changes it only by events. No Math.random, no wall clock.
//
// `steps()` yields at each beat, so a browser driver can photograph them; `run()` drains it. Two stand-ins, reported as design gaps: the Vault key is the constructor's `vaultKey` (M2 cannot earn it), and the tame comes after the enchanter, since the starter fills the Pocket's one slot.

import { picks } from '../../pocket/sim/policy.js'
import { menu } from '../../pocket/field.js'
import { FORMS } from '../../pocket/stats.js'
import { HUNTER_LEASH_M } from '../../pocket/encounter.js'
import { bedAt } from '../play/rest.js'
import { elderOf, innBed, townOffers, townStations, TOWN_REACH_M } from '../play/town.js'
import { swimQuestOf, swimRefusal } from '../play/swim.js'
import { REARM_S } from '../play/guardians.js'
import { townBedAt, firstTownOf } from '../world/buildings.js'
import { Gates, nearestNode, pathCost, route, walkGraph } from './route.js'

const DT = 0.1
const STEP_M = 1.4 * DT
const STAND_M = 1.7
const KNEEL_DROP_M = 0.6
const FIGHT_PRESSES = 2000
/** Past every chaser's leash from the fight (encounter.js HUNTER_LEASH_M), metres. */
const ESCAPE_M = HUNTER_LEASH_M + 5
/** The Pocket she fills: the starter, one creature of any kind, one Water creature for the swim. */
const PARTY = 3
/** A rest is due when her creatures' mean HP share falls below this, or her own HP below REST_HP. */
const REST_PARTY = 0.6
const REST_HP = 40
/** A grind room may run this many levels over her best creature. */
const GRIND_OVER = 2

const isWater = (form) => FORMS[form].elements.includes('Water')

export class Bot {
  /** `game` a PocketGame over the baked package, `ground` its ground; `maxTicks` the play budget before it reports itself stuck. */
  constructor(game, ground, { maxTicks = 4_000_000 } = {}) {
    Object.assign(this, { game, ground, maxTicks })
    this.world = game.world
    this.walk = walkGraph(this.world)
    this.gates = new Gates(this.world, (id) => game.guardians.beaten(id))
    this.ticks = 0
    this.fights = { all: 0, won: 0, lost: 0, fled: 0, tamed: 0, guardian: 0 }
    this.beats = []
    this.fails = new Map()
    this.turned = new Map()
    this.patrolK = 0
    this.swum = false
    const wholly = this.gates.wholly
    this.required = this.world.places.guardians.filter((g) => !g.corrupt && !wholly.has(g.room) && !wholly.has(g.beyond))
  }

  /** Played minutes: ticks of play, not hours slept. */
  get minutes() { return (this.ticks * DT) / 60 }

  run() {
    for (const _ of this.steps());
    return { beats: this.beats, fights: this.fights, minutes: this.minutes }
  }

  #beat(name, detail = '') {
    const b = { name, minute: +this.minutes.toFixed(2), detail }
    this.beats.push(b)
    return b
  }

  *steps() {
    const { game, world } = this
    yield this.#beat('wreck')
    this.#meetSurvivor()
    yield this.#beat('survivor')
    game.choose('survivor', 'open')
    yield this.#beat('pocket')

    this.#goTo(bedAt(world, { place: 'hut', bed: 0 }))
    game.sleep(0)
    yield this.#beat('hut-bed')

    while (this.fights.won === 0) this.#grind()
    yield this.#beat('first-win', `${this.fights.all} fights`)

    const town = firstTownOf(world), stations = new Map(townStations(game).map((s) => [s.id, s]))
    this.#goToStation(stations.get('elder'))
    const talk = game.apply({ type: 'town-talk', id: elderOf(game).id })
    yield this.#beat('town', `${town.id}: ${talk.name}`)
    this.#goTo(townBedAt(world, { place: town.id, bed: 0 }))
    game.sleep(innBed(game))
    yield this.#beat('inn')
    while (!this.#buySlots()) this.#grind()
    yield this.#beat('enchanter', `${game.party.pocket.slots} slots`)

    while (game.party.creatures.size < 2) this.#grind()
    yield this.#beat('first-tame', [...game.party.creatures.values()].map((c) => `${c.form} L${c.level}`).join(', '))

    while (!this.required.every((g) => game.guardians.beaten(g.id)) || !this.swum) {
      if (this.#restDue() && this.#rest()) continue
      if (game.party.pocket.slots < PARTY && game.purse.coins >= townOffers(game).slot.fee) { this.#buySlots(); continue }
      if (!this.swum && this.#swimOpen()) { yield this.#swim(); continue }
      if (!this.swum && this.#seeksWater() && this.#swamps().length > 0) { this.#grind(); continue }
      const g = this.#nextGuardian()
      if (g !== null) {
        const out = this.#meet(g)
        if (out === 'beaten') { this.gates.refresh(); yield this.#beat('guardian', `${g.id} L${g.level} room ${g.room}->${g.beyond}`) }
        else if (out === 'lost') this.fails.set(g.id, (this.fails.get(g.id) ?? 0) + 1)
        else this.turned.set(g.id, (this.turned.get(g.id) ?? 0) + 1)
        continue
      }
      this.#grind()
    }

    const vault = world.places.vault
    this.#goTo(vault)
    game.apply({ type: 'vault-open' })
    yield this.#beat('vault')
    const portal = this.#nearestBy(world.places.portals)
    this.#goTo(portal)
    const warn = console.warn
    console.warn = () => {}
    try { game.apply({ type: 'portal-enter', id: portal.id }) } finally { console.warn = warn }
    yield this.#beat('portal', portal.id)
  }

  #meetSurvivor() {
    const { game } = this
    const sv = game.host.survivorPlace()
    this.#walkLine([{ x: sv.x + 2, z: sv.z }])
    const hail = game.speak('survivor')
    if (!hail.options.some((o) => o.id === 'answer:come')) throw new Error(`Bot: the survivor does not offer to be walked up: ${hail.options.map((o) => o.id).join()}`)
    game.choose('survivor', 'answer:come')
  }

  #budget() {
    if (this.ticks > this.maxTicks) throw new Error(`Bot: stuck after ${this.minutes.toFixed(0)} played minutes: ${this.#status()}`)
  }

  #status() {
    const { game } = this
    const top = this.#top()
    return `room ${this.ground.roomAt(game.player.x, game.player.z)}, top L${top}, party ${[...game.party.creatures.values()].map((c) => `${c.form} L${c.level}`).join(', ')}, beaten ${[...game.progress.guardians].join(',') || 'none'}, known rooms ${[...this.gates.known].sort((a, b) => a - b).join(',')}, swum ${this.swum}, coins ${game.purse.coins}, fights ${JSON.stringify(this.fights)}`
  }

  #top() {
    return Math.max(...[...this.game.party.creatures.values()].map((c) => c.level))
  }

  // ---- Places

  #here() {
    const { game } = this
    const room = this.ground.roomAt(game.player.x, game.player.z)
    return nearestNode(this.world, game.player.x, game.player.z, room)
  }

  // A route from where she stands to `to` (a node id or predicate): from the nearest node of her room that has one, since a room's walk can fall in pieces joined only by rope (not walked). Null when none does.
  #routeFrom(to, through = null) {
    const { x, z } = this.game.player, room = this.ground.roomAt(x, z)
    const near = this.world.walk.nodes.filter((n) => n.room === room).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || (a.id < b.id ? -1 : 1))
    for (const n of near) {
      const ids = route(this.walk, this.gates, n.id, to, through)
      if (ids !== null) return ids
    }
    return null
  }

  /** Walks to (x, z) by the walk graph, then straight to the point; a blackout restarts the walk from the bed. Throws when it is out of reach. */
  #goTo(p) {
    for (let tries = 0; tries < 50; tries++) if (this.#leg(p) === 'ok') return
    throw new Error(`Bot: fifty blackouts on the way to ${p.x.toFixed(0)}, ${p.z.toFixed(0)}: ${this.#status()}`)
  }

  // One try at the walk to `p`, routed afresh after each run from a fight; `through` the guardian she is going to meet at its door; `stop()`, when given, ends it after a fight that leaves it true.
  #leg(p, through = null, stop = null) {
    const to = nearestNode(this.world, p.x, p.z, this.ground.roomAt(p.x, p.z))
    for (;;) {
      const ids = this.#routeFrom(to, through)
      if (ids === null) throw new Error(`Bot: no way from ${this.#here()} to ${to}: ${this.#status()}`)
      const out = this.#walkLine([...ids.map((id) => this.walk.nodes.get(id)), p], stop)
      if (out !== 'ran') return out
    }
  }

  #goToStation(s) {
    this.#goTo(s)
    if (Math.hypot(s.x - this.game.player.x, s.z - this.game.player.z) > TOWN_REACH_M) throw new Error(`Bot: did not reach the town's ${s.id}`)
  }

  #nearestBy(list) {
    const { x, z } = this.game.player
    return list.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b))
  }

  /** Steps along the points at walking speed. Returns 'ok'; 'blackout' when a fight on the way ended in one (she wakes at her bed, so the walk is void); 'rest' when a fight left `stop()` true; 'ran' when she fled a fight (off the line). */
  #walkLine(pts, stop = null) {
    const { game, ground } = this
    for (const p of pts) {
      for (;;) {
        const dx = p.x - game.player.x, dz = p.z - game.player.z, d = Math.hypot(dx, dz)
        if (d < 0.01) break
        const k = Math.min(1, STEP_M / d), x = game.player.x + dx * k, z = game.player.z + dz * k
        this.#step(x, z, Math.atan2(dx, dz))
        if (!game.fight.on) continue
        const r = this.#fight()
        if (r === 'blackout') return 'blackout'
        if (stop !== null && stop()) return 'rest'
        if (r === 'fled') return 'ran'
      }
    }
    return 'ok'
  }

  #step(x, z, yaw) {
    this.game.teleport(x, this.ground.surface(x, z), z, yaw)
    this.#tick()
  }

  // A frame as the client's: the game's tick, then any guardian's challenge (mount.js update).
  #tick() {
    const { game } = this
    game.update(DT)
    if (++this.ticks > this.maxTicks) this.#budget()
    const due = game.guardians.due()
    if (due !== null) game.challenge(due)
  }

  // ---- Growing

  /** One patrol leg in the room she should grind in: the hardest clean room she can walk to (and back to a bed from) no more than GRIND_OVER levels over her best creature. A `hard` room rolls every tier (v5/wild.js WILD.hardDanger), so it is never ground in. While she lacks a Water creature and has a slot for one, a known swamp is preferred (the swim needs one). */
  #grind() {
    if (this.#restDue() && this.#rest()) return
    const top = this.#top(), rooms = this.world.content.rooms
    const clean = this.#clean(), swamps = this.#swamps()
    const open = swamps.length > 0 && this.#seeksWater() ? swamps : clean
    const fit = open.filter((id) => rooms[id].level.hi <= top + GRIND_OVER)
    const key = fit.length > 0 ? (id) => -rooms[id].level.hi : (id) => rooms[id].level.lo
    const room = (fit.length > 0 ? fit : open).reduce((b, id) => (key(id) < key(b) ? id : b))
    const nodes = this.world.walk.nodes.filter((n) => n.room === room && n.kind === 'glade')
    if (nodes.length === 0) throw new Error(`Bot: room ${room} has no glade nodes to patrol`)
    this.#leg(nodes[(this.patrolK++ * 7919) % nodes.length], null, () => this.#restDue())
  }

  // The clean rooms she can walk to and back to a bed from (or the one she is in), ascending.
  #clean() {
    const rooms = this.world.content.rooms, { gates, game } = this
    const here = this.ground.roomAt(game.player.x, game.player.z)
    const clean = [...gates.reach(here)].filter((id) => !gates.wholly.has(id) && !rooms[id].hard && (gates.back.has(id) || id === here)).sort((a, b) => a - b)
    return clean.length === 0 ? [here] : clean
  }

  #swamps() {
    return this.#clean().filter((id) => this.world.content.rooms[id].biome === 'swamp')
  }

  #restDue() {
    const { game } = this
    const all = [...game.party.creatures.values()]
    const share = all.reduce((s, c) => s + c.hp / c.maxHp, 0) / all.length
    return game.health.hp < REST_HP || share < REST_PARTY
  }

  /** Sleeps in the bed she can walk to soonest: the hut's, or an inn's in a town she knows. False, without a step, when none is within reach (a one-way drop left her where only a guardian's door leads on). */
  #rest() {
    const { game, world } = this
    const towns = world.places.towns.filter((t) => this.gates.known.has(t.room) && !this.gates.wholly.has(t.room))
    const beds = [{ bed: { place: 'hut', bed: 0 }, at: bedAt(world, { place: 'hut', bed: 0 }) }, ...towns.map((t) => ({ bed: { place: t.id, bed: 0 }, at: townBedAt(world, { place: t.id, bed: 0 }) }))]
    const byNode = new Map(beds.map((q) => [nearestNode(world, q.at.x, q.at.z, this.ground.roomAt(q.at.x, q.at.z)), q]))
    const ids = this.#routeFrom((n) => byNode.has(n.id))
    if (ids === null) return false
    const b = byNode.get(ids.at(-1))
    // A blackout on the way wakes her healed in her last bed, which is rest enough: retrying the far bed can loop on one hunter (a hard room's leak) forever.
    if (this.#leg(b.at) === 'ok') game.sleep(b.bed)
    return true
  }

  /** Buys slots at the first town's enchanter up to PARTY while coins allow; true when the Pocket has a free slot. */
  #buySlots() {
    const { game } = this
    const offer = () => townOffers(game).slot
    if (game.party.free === 0 && game.party.pocket.slots < PARTY && game.purse.coins >= offer().fee && offer().left) {
      this.#goToStation(townStations(game).find((s) => s.id === 'enchanter'))
      while (game.party.pocket.slots < PARTY && game.purse.coins >= offer().fee && offer().left) game.apply({ type: 'buy-slot' })
    }
    return game.party.free > 0
  }

  // ---- The swim

  #swimOpen() {
    const { game } = this
    const { room, after } = swimQuestOf(this.world)
    const hasWater = [...game.party.creatures.values()].some((c) => isWater(c.form))
    return game.progress.guardians.size >= after && hasWater && this.gates.known.has(room)
  }

  // Her Water creature must be fit beside her in the room (swim.js waterCreatureOut), so a fight on the way that hurts it sends her back to bed first.
  #swim() {
    const { game, world } = this
    const { room } = swimQuestOf(world)
    const at = world.walk.nodes.find((n) => n.room === room && n.kind === 'feature')
    for (let tries = 0; tries < 20; tries++) {
      this.#rest()
      this.#goTo(at)
      const why = swimRefusal(game)
      if (why === 'creature') continue
      if (why !== null) throw new Error(`Bot: in room ${room} the swim quest refuses (${why}): ${this.#status()}`)
      game.apply({ type: 'swimquest' })
      this.swum = true
      return this.#beat('swim', `room ${room}, ${game.progress.guardians.size} guardians beaten`)
    }
    throw new Error(`Bot: twenty walks to room ${room} without a fit Water creature beside her: ${this.#status()}`)
  }

  // ---- Guardians

  /** The required guardian she is ready for (her best creature at its level plus one per earlier loss, room-world's `ready`) that is cheapest to walk up to, each walk the wild turned back doubling its cost (a hard room's leak can hold a road shut for hours). */
  #nextGuardian() {
    const { game } = this
    const top = this.#top()
    let best = null
    for (const g of this.required) {
      if (game.guardians.beaten(g.id) || g.level + (this.fails.get(g.id) ?? 0) > top) continue
      const ids = this.#routeFrom(nearestNode(this.world, g.x, g.z, g.room), g.id)
      if (ids === null) continue
      const cost = pathCost(this.walk, this.gates, ids)
      const tried = cost * 2 ** (this.turned.get(g.id) ?? 0)
      if (best === null || tried < best.cost) best = { g, cost: tried }
    }
    return best === null ? null : best.g
  }

  /** Walks up to guardian `g` until it challenges her and fights it. Returns 'beaten', 'lost', or 'rest' when the wild on the way blacked her out or left her or every walker spent first (where a bed is within reach). */
  #meet(g) {
    const { game } = this
    if (this.#restDue()) this.#rest()
    const before = this.fights.guardian
    const spent = () => (game.health.hp < REST_HP || game.party.out(PARTY).length === 0) && this.gates.back.has(this.ground.roomAt(game.player.x, game.player.z))
    const out = this.#leg({ x: g.x, z: g.z }, g.id, spent)
    if (out !== 'ok' && this.fights.guardian === before) return 'rest'
    // Back within REARM_S of a lost fight with it, she waits for its challenge.
    for (let t = 0; out === 'ok' && !game.fight.on && !game.guardians.beaten(g.id) && t * DT <= REARM_S; t++) this.#tick()
    if (game.fight.on) this.#fight()
    if (game.guardians.beaten(g.id)) return 'beaten'
    if (this.fights.guardian === before) throw new Error(`Bot: reached guardian ${g.id} without its challenge`)
    return 'lost'
  }

  // ---- Fights

  /** Plays the fight on through the panel's buttons. Returns 'won', 'fled', 'lost' or 'blackout'. */
  #fight() {
    const { game } = this
    const enc = game.fight.enc
    const guardian = enc.guardian !== undefined
    this.fights.all++
    if (guardian) this.fights.guardian++
    const intent = guardian ? 'ruthless' : this.#wantsTame(enc) ? 'tame' : 'noble'
    let plan = null, planned = -1
    this.escape = null
    for (let n = 0; n < FIGHT_PRESSES && game.fight.on; n++) {
      const s = game.fight.session
      if (s.mode === 'over') {
        const r = s.result
        game.press('done')
        if (r.tamed !== null) this.fights.tamed++
        if (r.blackout) { this.fights.lost++; return 'blackout' }
        if (r.fled) { this.fights.fled++; return 'fled' }
        if (r.winner === 'players') { this.fights.won++; return 'won' }
        this.fights.lost++
        return 'lost'
      }
      if (s.mode === 'kneel') { this.#kneel(s); continue }
      if (s.mode === 'chase') { this.#run(s); continue }
      if (s.mode === 'wait') { this.#tick(); continue }
      if (planned !== s.fight.round) {
        // picks draws on the fight's seeded counter: plan on a copy so nothing changes outside an event.
        plan = picks(structuredClone(s.fight), s.pid, intent, null)
        planned = s.fight.round
      }
      game.press(nextPress(s, plan))
    }
    throw new Error(`Bot: a fight ran ${FIGHT_PRESSES} presses without ending`)
  }

  #seeksWater() {
    const { party } = this.game
    return party.free > 0 && ![...party.creatures.values()].some((c) => isWater(c.form))
  }

  // A clean creature of a form she lacks, into a free slot: a lone one, or a pack of one Water form (the policy tames the last left standing). The last slot waits for a Water creature (the swim).
  #wantsTame(enc) {
    const { party } = this.game
    const form = enc.pack[0].form
    if (party.free === 0 || enc.corrupt || enc.pack.some((p) => p.form !== form)) return false
    if ([...party.creatures.values()].some((c) => c.form === form)) return false
    if (isWater(form)) return true
    return enc.pack.length === 1 && (party.free > 1 || !this.#seeksWater())
  }

  // Walks up to the creature she tames and kneels by it until the round resolves.
  #kneel(s) {
    const { game } = this
    const w = game.fight.wild.byId.get(s.ff.target)
    const dx = w.x - game.player.x, dz = w.z - game.player.z, d = Math.hypot(dx, dz)
    if (d > 1) {
      const k = Math.min(1, STEP_M / d)
      this.#step(game.player.x + dx * k, game.player.z + dz * k, Math.atan2(dx, dz))
      return
    }
    game.apply({ type: 'pose', headY: STAND_M - KNEEL_DROP_M, standY: STAND_M })
    this.#tick()
    if (!game.fight.on || game.fight.session.mode !== 'kneel') game.apply({ type: 'pose', headY: STAND_M, standY: STAND_M })
  }

  // Runs by the walk graph to the nearest node past every chaser's leash from the fight, until they give up.
  #run(s) {
    const { game } = this
    if (this.escape === null || this.escape.length === 0) {
      const at = s.ff.at
      const ids = this.#routeFrom((n) => Math.hypot(n.x - at.x, n.z - at.z) > ESCAPE_M)
      if (ids === null) throw new Error(`Bot: chased with nowhere past ${ESCAPE_M} m to run: ${this.#status()}`)
      this.escape = ids.map((id) => this.walk.nodes.get(id))
    }
    const p = this.escape[0]
    const dx = p.x - game.player.x, dz = p.z - game.player.z, d = Math.hypot(dx, dz)
    if (d < 0.01) { this.escape.shift(); return }
    const k = Math.min(1, STEP_M / d)
    this.#step(game.player.x + dx * k, game.player.z + dz * k, Math.atan2(dx, dz))
  }
}

/** The next panel button for `plan` (policy.js picks): stance first, then a filled gap, then each creature's order in cursor turn. */
export function nextPress(s, plan) {
  const offered = new Set(s.view().buttons.filter((b) => b.enabled).map((b) => b.id))
  const pick = (id, or) => (offered.has(id) ? id : or)
  if (plan.flee) return pick('flee', s.mode === 'root' ? fallback(s, offered) : 'back')
  const stance = plan.tame !== undefined ? 'noble' : plan.stance
  if (s.mode === 'root' && s.stance !== stance && offered.has('stance')) return 'stance'
  if (plan.tame !== undefined) return pick('tame', fallback(s, offered))
  const m = menu(s.fight, s.pid)
  const cur = m.creatures[s.cursor]
  if (s.mode === 'swap') {
    const a = plan.actions[s.pending.swap]
    return a !== undefined && a.kind === 'swap' && offered.has(`in:${a.in}`) ? `in:${a.in}` : [...offered].find((id) => id.startsWith('in:')) ?? 'back'
  }
  if (s.mode === 'target') {
    const a = plan.actions[cur.id]
    return a !== undefined && offered.has(`tgt:${a.target}`) ? `tgt:${a.target}` : [...offered].find((id) => id.startsWith('tgt:'))
  }
  if (s.mode !== 'root') return 'back'
  const gap = m.refill[0]
  if (gap !== undefined && offered.has('fill') && plan.actions[gap] !== undefined && plan.actions[gap].kind === 'swap') return 'fill'
  if (cur === undefined) return 'brace'
  const a = plan.actions[cur.id]
  if (a !== undefined && a.kind === 'move') return pick(`move:${a.move}`, 'hold')
  if (a !== undefined && a.kind === 'swap') return pick('swap', 'hold')
  return 'hold'
}

// Nothing the plan asked for is on offer: give the creature in turn its first legal move, else Hold.
function fallback(s, offered) {
  return [...offered].find((id) => id.startsWith('move:')) ?? (offered.has('hold') ? 'hold' : 'brace')
}
