// The main-line bot (design/pocket/systems/v5-client.md §C): plays a headless PocketGame from the wreck to the Vault through its public actions (apply and the methods over it), planning rooms as the sim's room-world does. It plays as a learning player (memory.js): it fights where its best creature stands above the room's creatures, tames to keep a varied roster, talks to and feeds its walkers, and runs only from a fight it is losing. Reads state freely; changes it only by events. No Math.random, no wall clock.
//
// `steps()` yields at each beat, so a browser driver can photograph them; `run()` drains it. `roster: 'single'` tames only the Water creature the swim needs.

import { TAME_ABOVE, picks } from '../../pocket/sim/policy.js'
import { menu } from '../../pocket/field.js'
import { WALKING } from '../../pocket/pocket.js'
import { evolveLevel } from '../../pocket/evolution.js'
import { damage } from '../../pocket/combat.js'
import { FORMS, fighter, formStats, worth } from '../../pocket/stats.js'
import { HUNTER_LEASH_M } from '../../pocket/encounter.js'
import { bedAt } from '../play/rest.js'
import { elderOf, innBed, townOffers, townStations, TOWN_REACH_M } from '../play/town.js'
import { swimQuestOf, swimRefusal } from '../play/swim.js'
import { REARM_S } from '../play/guardians.js'
import { doorTouchers } from '../play/vault.js'
import { townBedAt, firstTownOf } from '../world/buildings.js'
import { careOffers } from '../play/care.js'
import { Memory } from './memory.js'
import { beeline, Gates, nearestNode, pathCost, route, walkGraph } from './route.js'

const DT = 0.1
const STEP_M = 1.4 * DT
const STAND_M = 1.7
const KNEEL_DROP_M = 0.6
const FIGHT_PRESSES = 2000
/** Past every chaser's leash from the fight (encounter.js HUNTER_LEASH_M), metres. */
const ESCAPE_M = HUNTER_LEASH_M + 5
/** The Pocket she fills: every slot the enchanter sells. */
const PARTY = 6
/** Walkers who carry the fights; the third trains. */
const CARRIES = 2
/** A kind must be worth this many times another at an even level to replace it. */
const UPGRADE = 1.15
const EVEN_LEVEL = 50
/** What a kind is worth at an even level: its tier and build, once she has fought it. */
const potential = (form) => worth(formStats(form, EVEN_LEVEL))
/** A rest is due when fewer than REST_FIT of her best levelled creatures hold REST_WALKER of their HP (a fresh bench creature walking out in their place must not read as fit, and one fragile creature must not send a strong party home), or her own HP falls below REST_HP. */
const REST_WALKER = 0.55
const REST_FIT = 2
const REST_HP = 40
/** A guardian off the way back to an open swim quest counts as this much further: one-way drops can cut her off from the swamp until doors reopen it, sometimes two in a row. */
const OFF_THE_QUEST = 256
/** She grinds where the room's typical creature is at least this many levels under her best creature. */
const GRIND_UNDER = 1
/** Levels a room's typical foe counts for per creature in a pack beyond the walkers she fields. */
const PACK_LEVELS = 2
/** She tames only a kind within this many levels under her best creature; a weaker foe cannot be worn down. */
const TAME_REACH = 12
/** She pulls her blows (noble strikes do half damage) only when the pack's summed levels sit this far under her best creature. */
const MERCY_LEVELS = 6
/** She runs from a fight when every creature out is under this share of its HP and none waits on the bench. */
const RUN_BELOW = 0.3
/** Ticks between her checks for a creature to talk to or feed. */
const CARE_EVERY = 600
/** Levels over a guardian that earlier losses can ask of her best creature: past these she only rotates her lead, or a room with no XP left would hold her for ever. */
const FAIL_LEVELS = 3
/** She takes on a lair at this many levels over it: an apex at her own level is a 5% tame (scripts/check-pocket-taming.mjs). */
const APEX_OVER = 4
/** Walks to a lair before she calls it stuck. */
const APEX_TRIES = 200

const isWater = (form) => FORMS[form].elements.includes('Water')
/** Whether `c` has the levels for its next form short of an apex, which comes only by quest. Only a walker evolves, so this one must walk. */
const readyToEvolve = (c) => {
  const { into } = FORMS[c.form]
  return into !== null && FORMS[into].tier !== 'A' && c.level >= evolveLevel(FORMS[into].tier)
}

export class Bot {
  /** `game` a PocketGame over the baked package, `ground` its ground; `maxTicks` the play budget before it reports itself stuck. */
  constructor(game, ground, { maxTicks = 4_000_000, roster = 'varied' } = {}) {
    if (roster !== 'varied' && roster !== 'single') throw new Error(`Bot: roster is varied or single, got ${roster}`)
    Object.assign(this, { game, ground, maxTicks, roster })
    this.memory = new Memory()
    this.seenEvents = null
    this.world = game.world
    this.walk = walkGraph(this.world)
    this.gates = new Gates(this.world, (id) => game.guardians.beaten(id))
    this.ticks = 0
    this.fights = { all: 0, won: 0, lost: 0, fled: 0, spent: 0, tamed: 0, guardian: 0 }
    this.beats = []
    this.fails = new Map()
    this.turned = new Map() // guardian -> walks the wild turned back since her best level last rose
    this.turnedAt = 0
    this.patrolK = 0
    this.swum = false
    this.foe = null // the guardian she is walking up to: her lead is picked against it
    this.apexing = false // past the guardians: she tames only the six
    const { room, after } = swimQuestOf(this.world)
    this.required = beeline(this.world, [room, this.world.places.vault.room, ...this.world.content.rooms.filter((r) => r.apex.length > 0).map((r) => r.id)], after)
  }

  /** Played minutes: ticks of play, not hours slept. */
  get minutes() { return (this.ticks * DT) / 60 }

  run() {
    for (const _ of this.steps());
    return { beats: this.beats, fights: this.fights, minutes: this.minutes }
  }

  #beat(name, detail = '') {
    const b = { name, minute: +this.minutes.toFixed(2), detail, top: this.#top() }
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
      if (this.#wantsSlot()) { this.#buySlots(); continue }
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

    this.apexing = true
    for (const lair of game.lairs().sort((a, b) => a.level - b.level || a.room - b.room)) {
      const tries = this.#tameApex(lair)
      yield this.#beat('apex', `${lair.form} L${lair.level} room ${lair.room}, ${tries} walks`)
    }

    const vault = world.places.vault
    this.#goTo(vault)
    for (const id of doorTouchers(game)) game.apply({ type: 'door-touch', id })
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
    if (this.ticks % CARE_EVERY === 0 && !game.fight.on) {
      this.#care()
      if (this.roster === 'varied') this.#team()
    }
  }

  // Tier beats level (00-requirements, "Tier beats level"): her two strongest carry the fights and the highest-tier creature behind them walks beside them to train up, and a full Pocket drops its weakest kind once she has fought a better one.
  #team() {
    const { party } = this.game
    const all = [...party.creatures.values()]
    const strength = (c) => worth(formStats(c.form, c.level))
    const carries = [...all].sort((a, b) => strength(b) - strength(a) || (a.id < b.id ? -1 : 1)).slice(0, CARRIES)
    const rest = all.filter((c) => !carries.includes(c)).sort((a, b) => readyToEvolve(b) - readyToEvolve(a) || potential(b.form) - potential(a.form) || b.level - a.level || (a.id < b.id ? -1 : 1))
    const water = all.filter((c) => isWater(c.form))
    const swimmer = !this.swum && this.#swimOpen() && !carries.some((c) => isWater(c.form)) ? water.sort((a, b) => b.level - a.level).slice(0, 1) : []
    const front = this.foe === null ? [] : this.#leadAgainst(this.foe, all)
    const lead = [...new Set([...front, ...swimmer, ...carries, ...rest.filter((c) => !swimmer.includes(c)).slice(0, 1)])].slice(0, WALKING).map((c) => c.id)
    if (lead.join() !== party.lead.join()) this.game.apply({ type: 'creature-lead', ids: lead })

    if (this.apexing || party.free > 0 || party.pocket.slots < PARTY) return
    const spare = rest.filter((c) => !(water.length === 1 && isWater(c.form)))
    if (spare.length === 0) return
    const weakest = spare.at(-1)
    if (this.memory.fought().some((f) => !all.some((c) => c.form === f) && potential(f) >= UPGRADE * potential(weakest.form))) this.game.apply({ type: 'creature-release', id: weakest.id })
  }

  // One creature meets a lone foe, and the wrong one is spent before it acts: she leads with whichever wins the exchange of best blows, the first blow going to the faster, and each time that loses, the next best.
  #leadAgainst(g, all) {
    const foe = fighter('foe', this.game.guardians.byId.get(g.id).form, g.level, {})
    const best = (x, y) => Math.max(...x.moves.filter((m) => m.power > 0).map((m) => damage(x, y, m, { roll: 1 })))
    const edge = (c) => {
      const mine = fighter(c.id, c.form, c.level, {})
      const hits = (x, y) => Math.ceil(y.maxHp / best(x, y))
      return hits(foe, mine) - hits(mine, foe) + (mine.speed > foe.speed ? 0.5 : 0)
    }
    const ranked = all.filter((c) => this.game.party.fit(c)).sort((a, b) => edge(b) - edge(a) || (a.id < b.id ? -1 : 1))
    return ranked.length === 0 ? [] : [ranked[(this.fails.get(g.id) ?? 0) % ranked.length]] // none fit: a wild fight on the way spent them all
  }

  // Talks to each walking creature that will hear her and feeds it a food it likes when she holds one.
  #care() {
    const { game } = this
    for (const o of careOffers(game)) if (o.enabled && (o.event.type === 'creature-talk' || o.id.startsWith('feed:'))) game.apply(o.event)
  }

  // ---- Growing

  /** One patrol leg in the room she should grind in: the clean room she can walk to (and back to a bed from) whose typical creature (by what she has seen there, else the plan) stands highest while still GRIND_UNDER levels under her best creature, with the better element edge breaking ties; none that low, the weakest room. A room holding a kind she fled from, until she has outgrown it, or a `hard` room (every tier rolls there, v5/wild.js WILD.hardDanger) is passed over. While she lacks a Water creature and has a slot for one, a known swamp is preferred (the swim needs one). */
  #grind() {
    if (this.#restDue() && this.#rest()) return
    const top = this.#top(), rooms = this.world.content.rooms
    const clean = this.#clean(), swamps = this.#swamps()
    const pool = swamps.length > 0 && this.#seeksWater() ? swamps : clean
    const calm = pool.filter((id) => !this.memory.frightening(id, top))
    const open = calm.length > 0 ? calm : pool
    const walking = Math.max(1, this.#walkers().length)
    const typical = (id) => { const b = this.memory.band(id, rooms[id].level); return (b.lo + b.hi) / 2 + PACK_LEVELS * Math.max(0, this.memory.pack(id) - walking) }
    const fit = open.filter((id) => typical(id) <= top - GRIND_UNDER)
    const walkers = this.#walkers()
    const edge = (id) => this.memory.roomEdge(id, walkers)
    const better = fit.length > 0 ? (a, b) => typical(a) > typical(b) || (typical(a) === typical(b) && edge(a) > edge(b)) : (a, b) => typical(a) < typical(b)
    const room = (fit.length > 0 ? fit : open).reduce((b, id) => (better(id, b) ? id : b))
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

  // Her walking creatures as { elements, share } (HP share): the ones that fight beside her.
  #walkers() {
    const { party } = this.game
    return [...party.pocket.walking].map((id) => party.get(id)).map((c) => ({ elements: FORMS[c.form].elements, share: c.hp / c.maxHp }))
  }

  #restDue() {
    const { game } = this
    const walking = this.#walkers(), { party } = game
    const best = [...party.pocket.six].map((id) => party.get(id)).sort((x, y) => y.level - x.level).slice(0, WALKING)
    const fit = best.filter((c) => c.hp / c.maxHp >= REST_WALKER).length
    const unfit = walking.length === 0 || fit < Math.min(REST_FIT, best.length)
    return game.health.hp < REST_HP || (unfit && [...game.party.creatures.values()].some((c) => c.hp < c.maxHp))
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

  // She wants another slot when none is free, the Pocket is not full and a slot is in her means.
  #wantsSlot() {
    const { game } = this
    const offer = townOffers(game).slot
    return game.party.free === 0 && game.party.pocket.slots < PARTY && offer.left && game.purse.coins >= offer.fee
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
    const here = this.ground.roomAt(game.player.x, game.player.z)
    return game.progress.guardians.size >= after && hasWater && this.gates.reach(here).has(room)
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

  /** The required guardian she is ready for (her best creature at its level plus one per earlier loss, room-world's `ready`) that is cheapest to walk up to, each walk the wild turned back doubling its cost until her best level rises (a hard room's leak can hold a road shut for hours). */
  #nextGuardian() {
    const { game } = this
    const top = this.#top()
    if (top !== this.turnedAt) { this.turned.clear(); this.turnedAt = top }
    const { room, after } = swimQuestOf(this.world)
    const here = this.ground.roomAt(game.player.x, game.player.z)
    const open = this.required.filter((g) => !game.guardians.beaten(g.id) && g.level <= top)
    const way = !this.swum && game.progress.guardians.size >= after && !this.gates.reach(here).has(room) ? this.gates.doors(here, room, new Set(open.map((g) => g.id))) : null
    let best = null
    for (const g of this.required) {
      if (game.guardians.beaten(g.id) || g.level + Math.min(FAIL_LEVELS, this.fails.get(g.id) ?? 0) > top) continue
      const ids = this.#routeFrom(nearestNode(this.world, g.x, g.z, g.room), g.id)
      if (ids === null) continue
      const cost = pathCost(this.walk, this.gates, ids)
      const tried = cost * 2 ** (this.turned.get(g.id) ?? 0) * (way !== null && !way.has(g.id) ? OFF_THE_QUEST : 1)
      if (best === null || tried < best.cost) best = { g, cost: tried }
    }
    return best === null ? null : best.g
  }

  /** Walks up to guardian `g` until it challenges her and fights it. Returns 'beaten', 'lost', or 'rest' when the wild on the way blacked her out or left a rest due (#restDue) where a bed is within reach. */
  #meet(g) {
    const { game } = this
    if (this.#restDue()) this.#rest()
    this.foe = g
    this.#team()
    const before = this.fights.guardian
    const spent = () => this.#restDue() && this.gates.back.has(this.ground.roomAt(game.player.x, game.player.z))
    const out = this.#leg({ x: g.x, z: g.z }, g.id, spent)
    if (out !== 'ok' && this.fights.guardian === before) return 'rest'
    // Back within REARM_S of a lost fight with it, she waits for its challenge.
    for (let t = 0; out === 'ok' && !game.fight.on && !game.guardians.beaten(g.id) && t * DT <= REARM_S; t++) this.#tick()
    if (game.fight.on) this.#fight()
    this.foe = null
    if (game.guardians.beaten(g.id)) return 'beaten'
    if (this.fights.guardian === before) throw new Error(`Bot: reached guardian ${g.id} without its challenge`)
    return 'lost'
  }

  // ---- The apexes

  /** Grinds to APEX_OVER over the lair, frees a place in her six, and walks to it until the apex joins her. Returns the walks it took. */
  #tameApex(lair) {
    const { game } = this
    const held = () => [...game.party.creatures.values()].some((c) => c.form === lair.form)
    let tries = 0
    while (!held()) {
      if (this.#restDue() && this.#rest()) continue
      if (this.#top() < lair.level + APEX_OVER) { this.#grind(); continue }
      if (++tries > APEX_TRIES) throw new Error(`Bot: ${APEX_TRIES} walks to the ${lair.form} without taming it: ${this.#status()}`)
      this.#makeRoom()
      const before = this.fights.all
      this.#leg(lair)
      if (this.fights.all === before) this.#rest() // it is gone until the next roll day
    }
    return tries
  }

  // Six places for the six: the slots first, then the weakest creature that is no apex goes home.
  #makeRoom() {
    const { party } = this.game
    if (party.free > 0) return
    if (party.pocket.slots < PARTY && this.#buySlots()) return
    const spare = [...party.creatures.values()].filter((c) => FORMS[c.form].tier !== 'A').sort((a, b) => worth(formStats(a.form, a.level)) - worth(formStats(b.form, b.level)) || (a.id < b.id ? -1 : 1))
    if (spare.length === 0) throw new Error(`Bot: no creature to release for an apex: ${this.#status()}`)
    this.game.apply({ type: 'creature-release', id: spare[0].id })
  }

  // ---- Fights

  /** Plays the fight on through the panel's buttons. Returns 'won', 'fled', 'lost' or 'blackout'. She runs only when it is going badly (#mustRun), and learns each kind she fought (memory.js). */
  #fight() {
    const { game, memory } = this
    const enc = game.fight.enc
    const guardian = enc.guardian !== undefined
    this.fights.all++
    if (guardian) this.fights.guardian++
    const { x, z } = game.player
    const room = this.ground.roomAt(x, z)
    if (!guardian) memory.meet(room, enc.pack) // a guardian stands at its door: losing to it must not mark the room's wild as frightening
    // Walking home with a spent party is no choice to run and teaches nothing about what she passed.
    const sent = game.party.out(1).length > 0
    const outclassed = enc.pack.reduce((n, p) => n + p.level, 0) <= this.#top() - MERCY_LEVELS
    const intent = guardian ? 'ruthless' : this.#wantsTame(enc) ? 'tame' : outclassed ? 'noble' : 'ruthless'
    const moves = new Map()
    let plan = null, planned = -1
    this.escape = null
    this.seenEvents = null
    for (let n = 0; n < FIGHT_PRESSES && game.fight.on; n++) {
      const s = game.fight.session
      this.#watch(s, moves)
      if (s.mode === 'over') {
        const r = s.result
        game.press('done')
        if (r.tamed !== null) this.fights.tamed++
        const outcome = r.blackout ? 'lost' : r.fled ? 'fled' : r.winner === 'players' ? 'won' : 'lost'
        if (sent) for (const form of new Set(enc.pack.map((p) => p.form))) memory.learn(form, moves.get(form) ?? [], outcome, this.#top())
        if (r.blackout && !guardian && Math.max(...enc.pack.map((p) => p.level)) >= this.#top() + MERCY_LEVELS) this.gates.shun(x, z)
        if (r.blackout) { this.fights.lost++; return 'blackout' }
        if (r.fled) { this.fights[sent ? 'fled' : 'spent']++; return 'fled' }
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
        if (plan.flee && !this.#mustRun(s)) plan = picks(structuredClone(s.fight), s.pid, 'reckless', null)
        planned = s.fight.round
      }
      game.press(nextPress(s, plan))
    }
    throw new Error(`Bot: a fight ran ${FIGHT_PRESSES} presses without ending`)
  }

  // The moves the wild creatures have used so far, by form: what she sees them do.
  #watch(s, moves) {
    const events = this.game.fight.events
    if (this.seenEvents === null || this.seenEvents.arr !== events) this.seenEvents = { arr: events, at: 0 }
    for (; this.seenEvents.at < events.length; this.seenEvents.at++) {
      const e = events[this.seenEvents.at], c = e.move ? s.fight.creatures.get(e.id) : undefined
      if (c !== undefined && c.side === 'wild') moves.set(c.form, [...(moves.get(c.form) ?? []), e.move])
    }
  }

  // Whether the fight has gone badly enough to run from: every creature she has out is nearly spent and none waits on the bench, or she has none out to send. A fight she merely out-numbers is fought on.
  #mustRun(s) {
    const mine = [...s.fight.creatures.values()].filter((c) => c.owner === s.pid && c.out)
    const bench = [...s.fight.creatures.values()].some((c) => c.owner === s.pid && !c.out && !c.gone && c.hp >= c.maxHp / 2)
    return !bench && mine.every((c) => c.hp / c.maxHp < RUN_BELOW)
  }

  #seeksWater() {
    const { party } = this.game
    return party.free > 0 && ![...party.creatures.values()].some((c) => isWater(c.form))
  }

  // A clean creature of a form she lacks, into a free slot: a lone one, or a pack of one Water form or of a kind she knows outranks all she holds, at any level (the policy tames the last left standing). The last slot waits for a Water creature (the swim). A varied roster also takes a lone kind she has not fought, or one whose elements she lacks; a single roster takes only the Water creature.
  #wantsTame(enc) {
    const { party } = this.game
    const form = enc.pack[0].form
    if (party.free === 0 || enc.corrupt || enc.pack.some((p) => p.form !== form)) return false
    if ([...party.creatures.values()].some((c) => c.form === form) || enc.pack[0].level > this.#top() + TAME_ABOVE) return false
    if (this.apexing) return FORMS[form].tier === 'A'
    if (isWater(form)) return true
    if (this.roster === 'single') return false
    if (this.memory.knows(form) && [...party.creatures.values()].every((c) => potential(form) >= UPGRADE * potential(c.form))) return true
    if (enc.pack[0].level < this.#top() - TAME_REACH) return false
    if (enc.pack.length !== 1 || (party.free === 1 && this.#seeksWater())) return false
    const held = new Set([...party.creatures.values()].flatMap((c) => FORMS[c.form].elements))
    const known = this.memory.knows(form)
    return !known || FORMS[form].elements.some((e) => !held.has(e)) || party.free > 2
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
