// The main-line bot (design/pocket/systems/v5-client.md §C): plays a headless PocketGame from the wreck to the Vault through its public actions (apply and the methods over it), planning rooms as the sim's room-world does. It plays as a learning player (memory.js): it fights where its best creature stands above the room's creatures, tames to keep a varied roster, talks to and feeds its walkers, and runs only from a fight it is losing. Reads state freely; changes it only by events. No Math.random, no wall clock.
//
// `steps()` yields at each beat, so a browser driver can photograph them; `run()` drains it. `roster: 'single'` tames only the Water creature the swim needs.

import { TAME_ABOVE, callsFor, picks } from '../../pocket/sim/policy.js'
import { menu } from '../../pocket/field.js'
import { WALKING } from '../../pocket/pocket.js'
import { evolveLevel } from '../../pocket/evolution.js'
import { LEVEL_GAP, WILD_HIT, damage } from '../../pocket/combat.js'
import { CORRUPT_STATS, FORMS, fighter, formStats, worth } from '../../pocket/stats.js'
import { HUNTER_LEASH_M } from '../../pocket/encounter.js'
import { bedAt } from '../play/rest.js'
import { TALK_M } from '../play/trainers.js'
import { elderOf, innBed, townOffers, townStations, TOWN_REACH_M } from '../play/town.js'
import { swimQuestOf, swimRefusal } from '../play/swim.js'
import { riteHermit } from '../play/rite.js'
import { REARM_S } from '../play/guardians.js'
import { doorTouchers } from '../play/vault.js'
import { casters } from '../play/portals.js'
import { townBedAt, firstTownOf } from '../world/buildings.js'
import { DEEP_LEVEL, wayField } from '../play/sites.js'
import { careOffers } from '../play/care.js'
import { PICK_REACH_M, remedyFor } from '../play/shop.js'
import { CHEST_REACH_M } from '../play/chests.js'
import { ITEMS, SLOT_RELIC } from '../../pocket/items/index.js'
import { RECIPES, TRAIT_OF, brew } from '../../pocket/items/recipes.js'
import { mixes } from '../../pocket/sim/kit.js'
import { brewables, flaskShort, sellOffers } from '../../v2/shops/economy.js'
import { Memory } from './memory.js'
import { HUMAN, WALK_MPS, roundSeconds } from './human-time.js'
import { beeline, Gates, nearestNode, pathCost, route, walkGraph } from './route.js'

const DT = 0.1
const STEP_M = WALK_MPS * DT
const STAND_M = 1.7
const KNEEL_DROP_M = 0.6
const FIGHT_PRESSES = 2000
/** Past every chaser's leash from the fight (encounter.js HUNTER_LEASH_M), metres. */
const ESCAPE_M = HUNTER_LEASH_M + 5
/** The Pocket she fills: a slot for each of her six. */
const PARTY = 6
/** Walkers who carry the fights; the third trains. */
const CARRIES = 2
/** A kind must be worth this many times another at an even level to replace it. */
const UPGRADE = 1.15
const EVEN_LEVEL = 50
/** What a kind is worth at an even level: its tier and build, once she has fought it. */
const potential = (form) => worth(formStats(form, EVEN_LEVEL))
const REST_WALKER = 0.7 // she doses any of her six under this share of HP
const REST_LOST = 0.4
/** Levels over the lowest ready door she will still take a nearer door at, so she climbs rung by rung. */
const LADDER_NEAR = 6
/** How far she walks to a fight she picks, and the band of a foe's worth over her strongest fit creature's: under PREY_MOST she wins, over PREY_LEAST it still pays. */
const PREY_M = 30
const PREY_NEAR = 4 // this close and no fight: it will not engage, and walking to it would spend no time
const PREY_MOST = 0.85
const PREY_LEAST = 0.6
const REST_HP = 40
/** A guardian off the way back to an open swim quest, or one only a walk through a hard room reaches, counts as this much further: one-way drops can cut her off from the swamp until doors reopen it, sometimes two in a row. */
const OFF_THE_QUEST = 256
/** She patrols ground this many levels against what her carries hold (#hold): close enough to pay (party.js XP falls fast below you), under the coin toss of a pack at her own level. */
const GRIND_OVER = -1
/** She tames only a kind within this many levels under her best creature; a weaker foe cannot be worn down. */
const TAME_REACH = 12
/** A trainer this far over her best she answers; past it she refuses, and a refusal costs less than half her coin. */
const TRAINER_OVER = 3
const TRAINER_STALE = 12 // a trainer this far under her best is not worth a detour
/** She pulls her blows (noble strikes do half damage) only when the pack's summed levels sit this far under her best creature. */
const MERCY_LEVELS = 6
/** A fight's odds (oddsOf): over ROOM_ODDS she wins 90% for about 6% of her party's HP, so that is what a room must offer her. Under FIGHT_ODDS she does not open a wild fight, and in one she runs under RUN_ODDS. A failed run is a free round of hits, so what she can beat she fights. */
const ROOM_ODDS = 5
const FIGHT_ODDS = 2.5
const RUN_ODDS = 1.2
/** Alone with her starter a duel reads lower on these odds than a team's fight does, and running gets her nowhere: she takes on what she can at LONE_ODDS. */
const LONE_ODDS = 1.8
/** Ticks between her checks for a creature to talk to or feed. */
const CARE_EVERY = 600
/** Walks the wild may turn back before she stops trying a door and grinds, until her best level rises or TURNED_MIN played minutes pass: a road her team cannot cross is lost time, however often she tries it. */
const TURNED_MAX = 2
const TURNED_MIN = 40
const DOOR_TRIES = 3
/** This close to a door she presses on however worn: the walk home costs more than the walk in. */
const PUSH_M = 140
/** Levels over a guardian that earlier losses can ask of her best creature: past these she only rotates her lead, or a room with no XP left would hold her for ever. */
const FAIL_LEVELS = 3
/** She takes on a lair at this many levels over it, a tame in a couple of tries (scripts/check-pocket-taming.mjs). */
const APEX_OVER = 4
const APEX_FRONT = 3
/** How many of her best make the team that crosses a hard room, and how far under a lair's level the last of them may stand. */
const APEX_TEAM = 4
const APEX_TEAM_UNDER = 4
/** Levels the team must gain, summed, before she walks again to a lair that beat her. */
const APEX_RETRY = 8
/** A creature this far behind her best trains, if its form's potential is at least this share of her best's. */
const TRAIN_GAP = 6
const LAG_POTENTIAL = 0.7
/** How far under a room's typical foe a lagging creature still leads: it earns its share even if it falls, and the carries finish the fight. */
const TRAIN_UNDER = 4
/** She calls a benched creature this many levels under her best into a fight's last foe, once it is under this share of its HP. */
const TAG_GAP = 3
const TAG_FOE_HP = 0.6
/** A forward bed is worth the detour when it cuts this share off the walk to a target. */
const STAGE_CUT = 0.4
/** A forward town she failed to reach waits for this much more of `#might`. */
const STAGE_RETRY = 2
const KEEPER_OVER = 3
/** How far over a hard room's band her best stands before she walks through it to reach a door: what roams them runs past their band. */
const BOLD_OVER = 4
/** The share of her six's HP she wants before a door fight: a keeper fields five or six, and a bed is worth the walk. */
const DOOR_HEALTH = 0.85
/** She steers clear of a creature she can see within SIGHT_M that stands FEAR_LEVELS over her best, an apex reading APEX_LEVELS over its own level and a corrupted one CORRUPT_LEVELS: its low level hides that it hits about four times as hard (CORRUPT_STATS). She remembers the place until she has outgrown it. */
const SIGHT_M = 40
const FEAR_LEVELS = 3
const APEX_LEVELS = 15
/** A side's strength by Lanchester's square law, each creature `{ form, level, share }` by its worth, its level gap and its share of HP left. A corrupted foe has every stat doubled, so it deals four times as much over twice the HP at half the damage taken, and does not wear down. */
const strength = (side) => side.reduce((n, c) => n + Math.sqrt(worth(formStats(c.form, c.level)) * LEVEL_GAP.per ** c.level * c.share * (c.corrupt ? (CORRUPT_STATS ** 4) / WILD_HIT : 1)), 0) ** 2
const oddsOf = (mine, foes) => strength(mine) / (strength(foes) * WILD_HIT)
const CORRUPT_LEVELS = 10
const threatOf = (c) => c.level + (FORMS[c.form].tier === 'A' ? APEX_LEVELS : 0) + (c.corrupt ? CORRUPT_LEVELS : 0)
/** Ticks between her looks round. */
const LOOK_EVERY = 10
/** Once her best is this high she walks whoever suits the ground, up to this far under her best, over whoever is strongest. Sooner, it spreads her XP too thin to keep up with the doors. */
const MATCH_AT = 95
const MATCH_LEVELS = 6
/** Walks to a lair before she calls it stuck. */
const APEX_TRIES = 200
/** What she keeps in the purse, strongest bought first; what her coin leaves short she brews. */
const POTIONS = { 'potion-greater': 3, 'rouse-tonic': 3, potion: 5, 'potion-lesser': 8, sapsolve: 2 }
/** She packs one more usual stock per PURSE_STEP coin, to PURSE_TIMES: a crossing between far towns outlasts the usual purse. */
const PURSE_STEP = 300
const PURSE_TIMES = 6
/** The trader is worth the walk across town at this much coin. */
const SELL_WORTH = 40
const SPARE_GEAR = 2
/** Ingredients a known healing recipe can use (the start recipes): what she stops to pick and keeps from the keeper. */
const HEALERS = (() => {
  const known = new Set(RECIPES.filter((r) => r.learn === 'start').map((r) => r.id)), ids = Object.keys(TRAIT_OF), out = new Set()
  for (const a of ids) for (const b of ids) if (a <= b) { const r = brew([a, b], known); if (r.ok && r.product in POTIONS) out.add(a).add(b) }
  return out
})()
/** How many of each healer she carries before she stops picking it. */
const HEALER_HELD = 12
/** Ticks a pick takes her. */
const PICK_TICKS = 20
/** Mixes tried per brew. */
const MIX_CAP = 200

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
    this.gates = new Gates(this.world, (id) => game.guardians.beaten(id), (l) => game.locks.open(l), (e) => game.questGates.shut(e.id))
    this.ticks = 0
    this.clippedFrom = null // the room a line bound elsewhere just clipped out of
    this.spent = { fight: 0, menu: 0 } // human seconds beyond walking
    this.fields = new Map() // room -> wayField
    this.fights = { all: 0, won: 0, lost: 0, fled: 0, spent: 0, tamed: 0, guardian: 0, trainer: 0 }
    this.brewed = 0
    this.beats = []
    this.fails = new Map()
    this.turned = new Map() // guardian -> walks the wild turned back since her best level last rose
    this.turnedAt = 0
    this.turnedMin = 0
    this.patrolK = 0
    this.swum = false
    this.bed = 'hut'
    this.swimTried = -Infinity
    this.stageTried = new Map()
    this.heading = null // the walk node of the leg she is on
    this.foe = null // the guardian she is walking up to: her lead is picked against it
    this.quarry = null // the lair she is walking to
    this.lairTried = new Map() // lair room -> her team's might when it last turned her back
    this.dropped = new Set() // forms she released for a better kind, not to be tamed back
    this.apexing = false // past the guardians: she tames only the six
    const { room, after } = swimQuestOf(this.world)
    this.targets = [room, this.world.places.vault.room, ...this.world.content.rooms.filter((r) => r.apex.length > 0).map((r) => r.id)]
    this.required = beeline(this.world, this.targets, after)
  }

  // Puts `seconds` of what a person would be doing on the game clock.
  #spend(kind, seconds) {
    this.game.clock.advance(seconds)
    this.ticks += Math.round(seconds / DT)
    this.spent[kind] += seconds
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

    const town = firstTownOf(world), stations = new Map(townStations(game, town).map((s) => [s.id, s]))
    this.#goToStation(stations.get('elder'))
    const talk = game.apply({ type: 'town-talk', id: elderOf(game).id })
    yield this.#beat('town', `${town.id}: ${talk.name}`)
    this.#goTo(townBedAt(world, { place: town.id, bed: 0 }))
    game.sleep(innBed(game))
    this.bed = town.id
    this.#supply(town)
    yield this.#beat('inn')
    while (!this.#buySlots()) this.#grind()
    yield this.#beat('enchanter', `${game.party.pocket.slots} slots`)

    while (game.party.creatures.size < 2) this.#grind()
    yield this.#beat('first-tame', [...game.party.creatures.values()].map((c) => `${c.form} L${c.level}`).join(', '))

    while (!this.#roomsOpen() || !this.swum) {
      if (this.#restDue() && this.#rest()) continue
      if (this.#wantsSlot()) { this.#buySlots(); continue }
      const relic = this.#relicDue()
      if (relic !== null) { this.#fetch(relic); continue }
      if (this.#swimDue()) {
        if (this.#swim()) yield this.#beat('swim', `room ${swimQuestOf(world).room}, ${game.progress.guardians.size} guardians beaten`)
        continue
      }
      this.gates.refresh()
      const gate = this.#nextGate()
      if (gate !== null) {
        if (this.#takeGate(gate)) { this.gates.refresh(); yield this.#beat('quest-gate', gate.title) }
        continue
      }
      const site = this.#nextMedal()
      if (site !== null) {
        if (this.#takeMedal(site)) yield this.#beat('medal', `${site.name} L${site.level} room ${site.room}, ${game.medals.count} of ${game.medals.total}`)
        continue
      }
      if (!this.swum && this.#seeksWater() && this.#swamps().some((id) => this.#typical(id) <= this.#top() + GRIND_OVER)) { this.#grind(); continue }
      const g = this.#nextGuardian()
      const lair = this.#lairDue()
      if (lair !== null && (g === null || lair.level < g.level)) {
        if (this.#stage(lair)) continue
        this.#walkToLair(lair)
        this.lairTried.set(lair.room, this.#might())
        if (this.#holds(lair.form)) yield this.#beat('apex', `${lair.form} L${lair.level} room ${lair.room}`)
        continue
      }
      if (g !== null) {
        const out = this.#meet(g)
        if (out === 'beaten') { this.gates.refresh(); yield this.#beat('guardian', `${g.id} L${g.level} room ${g.room}->${g.beyond}`) }
        else if (out === 'lost') this.fails.set(g.id, (this.fails.get(g.id) ?? 0) + 1)
        else if (out === 'rest') this.turned.set(g.id, (this.turned.get(g.id) ?? 0) + 1)
        continue
      }
      if (this.swum && game.questGates.allDone) { this.#clearWay(this.#shutTarget()); continue } // a drop can leave a target behind doors the beeline never asked for
      this.#grind()
    }

    for (const g of this.#spareDoors()) {
      for (let tries = 0; !game.guardians.beaten(g.id) && tries < DOOR_TRIES; tries++) {
        if (this.#meet(g) === 'beaten') this.gates.refresh()
      }
    }

    this.apexing = true
    for (const lair of game.lairs().filter((l) => !this.#holds(l.form)).sort((a, b) => a.level - b.level || a.room - b.room)) {
      const tries = this.#tameApex(lair)
      yield this.#beat('apex', `${lair.form} L${lair.level} room ${lair.room}, ${tries} walks`)
    }

    const vault = world.places.vault
    this.#goTo(vault)
    for (const id of doorTouchers(game)) game.apply({ type: 'door-touch', id })
    game.apply({ type: 'vault-open' })
    yield this.#beat('vault')
    const castable = world.places.portals.filter((p) => casters(game, p).length > 0)
    if (castable.length === 0) {
      yield this.#beat('portal', 'no creature held knows a move of any portal rune')
      return
    }
    const portal = this.#nearestBy(castable)
    this.#goTo(portal)
    const { id, move } = casters(game, portal)[0]
    game.apply({ type: 'portal-cast', id: portal.id, creature: id, move })
    game.apply({ type: 'portal-enter', id: portal.id })
    game.apply({ type: 'portal-travel', to: portal.id })
    yield this.#beat('portal', `${portal.id} by ${move}`)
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
    return `room ${this.ground.roomAt(game.player.x, game.player.z)}, top L${top}, party ${[...game.party.creatures.values()].map((c) => `${c.form} L${c.level}`).join(', ')}, beaten ${[...game.progress.guardians].join(',') || 'none'}, known rooms ${[...this.gates.known].sort((a, b) => a - b).join(',')}, swum ${this.swum}, coins ${game.purse.coins}, brewed ${this.brewed}, items ${Object.entries(game.purse.items).map(([k, n]) => `${k} ${n}`).join(' ')}, fights ${JSON.stringify(this.fights)}`
  }

  #top() {
    return Math.max(...[...this.game.party.creatures.values()].map((c) => c.level))
  }

  // The level her team holds a room at: the mean of her CARRIES best. One strong creature over a weak team does not hold it, and a bed in a room that overmatches the team costs more than the room pays.
  #hold() {
    const levels = [...this.game.party.creatures.values()].map((c) => c.level).sort((a, b) => b - a).slice(0, CARRIES)
    return levels.reduce((a, b) => a + b, 0) / levels.length
  }

  // Her six as `strength` reads them; `rested` as a bed would leave them.
  #side(rested = false) {
    const { party } = this.game
    return [...party.pocket.six].map((id) => party.get(id)).filter((c) => rested || c.hp > 0).map((c) => ({ form: c.form, level: c.level, share: rested ? 1 : c.hp / c.maxHp }))
  }

  // Her odds, standing as `mine`, against `room`'s usual pack and `more` creatures besides.
  #roomOdds(room, mine, more = 0) {
    const known = this.memory.formsIn(room)
    const level = Math.round(this.#typical(room)), n = Math.max(1, Math.round(this.memory.pack(room))) + more
    const forms = known.length > 0 ? known : [this.#side(true)[0].form]
    const foe = forms.reduce((sum, form) => sum + strength([{ form, level, share: 1 }]), 0) / forms.length
    return strength(mine) / (foe * n ** 2 * WILD_HIT)
  }

  #holdsRoom(room) {
    return this.#roomOdds(room, this.#side(true)) >= ROOM_ODDS
  }

  // ---- Places

  #here() {
    const { game } = this
    const room = this.ground.roomAt(game.player.x, game.player.z)
    return nearestNode(this.world, game.player.x, game.player.z, room)
  }

  // A route from where she stands to `to` (a node id or predicate): from the nearest node of her room that has one, since a room's walk can fall in pieces joined only by rope (not walked), and round every hard room unless nothing else reaches it. Null when none does.
  #routeFrom(to, through = null) {
    const { x, z } = this.game.player, room = this.ground.roomAt(x, z)
    const near = this.world.walk.nodes.filter((n) => n.room === room).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || (a.id < b.id ? -1 : 1))
    for (const bold of [false, true]) {
      this.gates.bold = bold
      for (const n of near) {
        const ids = route(this.walk, this.gates, n.id, to, through)
        if (ids !== null) return ids
      }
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
    this.heading = to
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
        if (this.#shutAhead(x, z)) { this.gates.refresh(); return 'ran' }
        this.#step(x, z, Math.atan2(dx, dz), ground.roomAt(p.x, p.z))
        if (!game.fight.on && this.ticks % LOOK_EVERY === 0) {
          if (!this.gates.homing && this.#spotsDanger()) return 'ran'
          this.#pick()
        }
        if (!game.fight.on) continue
        const r = this.#fight()
        if (r === 'blackout') { this.#stockUpAtBed(); return 'blackout' }
        if (this.gates.homing) this.#sip()
        if (stop !== null && stop()) return 'rest'
        if (r === 'fled') return 'ran'
      }
    }
    return 'ok'
  }

  // She stops for a shut chest in reach, and empties it; or for a spot that holds a healer she is short of, or a cache.
  #pick() {
    const { game } = this, { x, z } = game.player, { items } = game.purse
    const chest = game.chests.near(x, z, CHEST_REACH_M).find((c) => game.chests.holds(c) === null)
    if (chest !== undefined) {
      for (const { slot } of game.apply({ type: 'open-chest', key: chest.key })) game.apply({ type: 'take-from-chest', key: chest.key, slot })
      for (let t = 0; t < PICK_TICKS && !game.fight.on; t++) this.#tick()
      return
    }
    const wanted = (f) => f.item === 'coin' || (HEALERS.has(f.item) && (items[f.item] ?? 0) < HEALER_HELD)
    const spot = game.trade.spots(x, z, PICK_REACH_M).find((s) => s.items.some(wanted))
    if (spot === undefined) return
    game.apply({ type: 'forage', key: spot.key })
    for (let t = 0; t < PICK_TICKS && !game.fight.on; t++) this.#tick()
  }

  // Whether a look round shows her dangerous ground she had not marked (memory for the routes in `gates`).
  #spotsDanger() {
    const { game, gates } = this, floor = this.#top() + FEAR_LEVELS
    gates.outgrow(floor)
    gates.fearsDeep = this.#top() < DEEP_LEVEL
    let fresh = 0
    // A road's blocker bars the road until she can take it, and it stalks: the way on is round it (progression.md).
    const hold = this.#hold(), barring = (c) => c.marked && c.level > hold
    for (const c of game.wild.byId.values()) if ((threatOf(c) >= floor || barring(c)) && Math.hypot(c.x - game.player.x, c.z - game.player.z) <= SIGHT_M) fresh += gates.shun(c.x, c.z, Math.max(threatOf(c), floor))
    // A door guardian far over her challenges whoever strolls into it: her patrols keep clear.
    for (const g of this.world.places.guardians) if (g.level >= floor && !game.guardians.beaten(g.id) && Math.hypot(g.x - game.player.x, g.z - game.player.z) <= SIGHT_M) fresh += gates.shun(g.x, g.z, g.level)
    return fresh > 0
  }

  // `aim`, the room of the point she walks to: a line bound elsewhere only clips the border beside a door, and comes back over it unchecked.
  #step(x, z, yaw, aim = null) {
    const from = this.ground.roomAt(this.game.player.x, this.game.player.z), to = this.ground.roomAt(x, z)
    if (from !== to && from !== null && to !== null) {
      if (aim !== null && aim !== to) this.clippedFrom = from
      else if (to === this.clippedFrom) this.clippedFrom = null
      else this.#throughLock(from, to)
    }
    this.game.teleport(x, this.ground.surface(x, z), z, yaw)
    this.#tick()
  }

  // A route goes stale when a fight on the way costs her the creature an ability lock wants.
  #shutAhead(x, z) {
    const from = this.ground.roomAt(this.game.player.x, this.game.player.z), to = this.ground.roomAt(x, z)
    if (from === to || from === null || to === null) return false
    const e = this.gates.byPair.get(from < to ? `${from}-${to}` : `${to}-${from}`)
    if (e === undefined || e.lock === null) return false
    const l = this.gates.locks[e.lock]
    return l.kind === 'ability' && !this.game.locks.open(l)
  }

  // The bot teleports, so nothing but this holds her to the seals a player's walk refuses (locks.js).
  #throughLock(from, to) {
    const e = this.gates.byPair.get(from < to ? `${from}-${to}` : `${to}-${from}`)
    if (e === undefined) return
    if (this.game.questGates.shut(e.id)) throw new Error(`Bot: walked through quest gate ${e.id} from room ${from} to ${to}: ${this.#status()}`)
    if (e.lock === null) return
    const l = this.gates.locks[e.lock]
    if (l.kind === 'ability' && !this.game.locks.open(l)) throw new Error(`Bot: walked through shut lock ${l.id} from room ${from} to ${to}: ${this.#status()}`)
  }

  #sealedAt(x, z) {
    const from = this.ground.roomAt(this.game.player.x, this.game.player.z), to = this.ground.roomAt(x, z)
    if (from === to || from === null || to === null) return false
    const e = this.gates.byPair.get(from < to ? `${from}-${to}` : `${to}-${from}`)
    if (e === undefined) return false
    if (this.game.questGates.shut(e.id)) return true
    if (e.lock === null) return false
    const l = this.gates.locks[e.lock]
    return l.kind === 'ability' && !this.game.locks.open(l)
  }

  // The first quest she can take the next step of: one in reach in a room she can hold, and for a fight, one she can stand up to. Null leaves her to the doors and the grind.
  #nextGate() {
    const { game } = this, gates = game.questGates
    const reach = this.gates.reach(this.ground.roomAt(game.player.x, game.player.z))
    for (const g of gates.quests) {
      const s = gates.current(g)
      if (s === null || (s.kind === 'show' && !gates.ready(g, s))) continue
      if (s.kind === 'fight' && s.level + s.pack - 1 > this.#hold() + 1) continue
      if (gates.stepSpeakers(g).some((p) => reach.has(p.room) && this.#holdsRoom(p.room))) return g
    }
    return null
  }

  // The nearest uncleared fort or labyrinth she can reach and hold her own in, each lost attempt asking a level more.
  #nextMedal() {
    const { game } = this, reach = this.gates.reach(this.ground.roomAt(game.player.x, game.player.z)), hold = this.#hold()
    const open = game.medals.speakers().filter((p) => reach.has(p.room) && p.danger + (this.fails.get(p.id) ?? 0) <= hold && this.#holdsRoom(p.room))
    return open.length === 0 ? null : this.#nearestBy(open)
  }

  // One fight of site `p`. True when that cleared it.
  #takeMedal(p) {
    const { game } = this, had = game.medals.count
    if (this.#stage(p)) return false
    if (this.#restDue()) this.#rest()
    this.#team()
    if (this.#leg(p, null, () => this.#restDue()) !== 'ok' || Math.hypot(p.x - game.player.x, p.z - game.player.z) > TALK_M) return false
    game.speak(p.id)
    game.choose(p.id, 'go')
    this.#spend('menu', HUMAN.hail)
    if (game.fight.on && this.#fight() !== 'won') this.fails.set(p.id, (this.fails.get(p.id) ?? 0) + 1)
    return game.medals.count > had
  }

  // One step of quest `g`, a fight on the spot included. True when that finished it. She waits out the day where a step wants the dark.
  #takeGate(g) {
    const { game } = this, gates = game.questGates, s = gates.current(g)
    const p = this.#nearestBy(gates.stepSpeakers(g).filter((q) => this.#holdsRoom(q.room)))
    if (this.#stage(p)) return false
    if (this.#restDue()) this.#rest()
    this.#team()
    if (this.#leg(p, null, () => this.#restDue()) !== 'ok' || Math.hypot(p.x - game.player.x, p.z - game.player.z) > TALK_M) return false
    while (!gates.ready(g, s)) {
      this.#tick()
      if (game.fight.on && this.#fight() === 'blackout') return false
    }
    const { options } = game.speak(p.id)
    game.choose(p.id, options[0].id)
    this.#spend('menu', HUMAN.hail)
    if (game.fight.on) this.#fight()
    return gates.done(g.n)
  }

  /** Whether she needs a creature of an element for a shut ability lock or a quest's show step. */
  #lockWants(form) {
    const { locks, questGates } = this.game
    return questGates.wants(form) || locks.list.some((l) => !locks.open(l) && FORMS[form].elements.includes(l.element))
  }

  // A frame as the client's: the game's tick, then any guardian's challenge (mount.js update).
  #tick() {
    const { game } = this
    game.update(DT)
    if (++this.ticks > this.maxTicks) this.#budget()
    const due = game.guardians.due()
    if (due !== null) game.challenge(due)
    const calling = game.trainers.due()
    if (calling !== null) this.#called(calling)
    else this.#answerPlea()
    if (this.ticks % CARE_EVERY === 0 && !game.fight.on) {
      this.#care()
      if (this.roster === 'varied') this.#team()
    }
  }

  // Tier beats level (00-requirements, "Tier beats level"): her two strongest carry the fights, the highest-tier creature behind them leads where it can hold the room, so it takes the XP (one creature meets a lone foe, and only what fought earns), and a full Pocket drops its weakest kind once she has fought a better one, keeping one of each element an ability lock asks.
  #team() {
    const { party } = this.game
    const all = [...party.creatures.values()]
    const toward = this.foe !== null ? this.foe.room : this.ground.roomAt(this.game.player.x, this.game.player.z)
    const best = Math.max(...all.map((c) => c.level))
    const strength = (c) => worth(formStats(c.form, c.level)) * (best >= MATCH_AT && c.level >= best - MATCH_LEVELS ? this.memory.roomEdge(toward, [{ elements: FORMS[c.form].elements }]) : 1) // of her best, who walks goes by what the ground holds
    const carries = [...all].sort((a, b) => strength(b) - strength(a) || (a.id < b.id ? -1 : 1)).slice(0, CARRIES)
    const rest = all.filter((c) => !carries.includes(c)).sort((a, b) => readyToEvolve(b) - readyToEvolve(a) || potential(b.form) - potential(a.form) || b.level - a.level || (a.id < b.id ? -1 : 1))
    const water = all.filter((c) => isWater(c.form))
    const swimmer = !this.swum && this.#swimOpen() && !carries.some((c) => isWater(c.form)) ? water.sort((a, b) => b.level - a.level).slice(0, 1) : []
    const here = this.ground.roomAt(this.game.player.x, this.game.player.z)
    const atDoor = this.foe !== null && (here === this.foe.room || here === this.foe.beyond) // the wild on the way to it are the carries' to meet
    const front = atDoor && this.game.guardians.byId.get(this.foe.id).keeper === null ? this.#leadAgainst(this.foe, all) : this.quarry !== null ? this.#tamerFor(all) : []
    const lag = this.#lagging(rest).filter((c) => !swimmer.includes(c))
    const trainee = (lag.length > 0 ? lag : rest.filter((c) => !swimmer.includes(c))).slice(0, 1)
    const training = trainee.filter((c) => front.length === 0 && this.foe === null && (lag.includes(c) ? c.level >= this.#typical(here) - TRAIN_UNDER : c.level >= this.#typical(here) && carries.some((k) => potential(c.form) > potential(k.form))))
    const fit = trainee.filter((c) => c.level >= this.#typical(here) - TRAIN_UNDER) // a trainee the room would flatten sits out for her next strongest
    const strongest = [...all].sort((p, q) => strength(q) - strength(p))
    const lead = [...new Set([...front, ...swimmer, ...training, ...carries, ...fit, ...strongest])].slice(0, WALKING).map((c) => c.id)
    if (lead.join() !== party.lead.join()) this.game.apply({ type: 'creature-lead', ids: lead })

    if (this.apexing || party.free > 0 || party.pocket.slots < PARTY) return
    const needed = new Set(this.game.locks.list.filter((l) => l.kind === 'ability').map((l) => l.element))
    const spare = rest.filter((c) => c.level < MATCH_AT && !FORMS[c.form].elements.some((e) => needed.has(e) && all.filter((o) => FORMS[o.form].elements.includes(e)).length === 1)) // what has reached the top stays: nothing tamed now catches it
    if (spare.length === 0) return
    const weakest = spare.at(-1)
    if (this.memory.fought().some((f) => !all.some((c) => c.form === f) && potential(f) >= UPGRADE * potential(weakest.form))) {
      this.dropped.add(weakest.form)
      this.game.apply({ type: 'creature-release', id: weakest.id })
    }
  }

  // Those left TRAIN_GAP behind her best that could yet stand with her two carries, lowest first: levels come cheapest low down, and these are what make a few strong creatures a team.
  #lagging(rest) {
    const all = [...this.game.party.creatures.values()], top = this.#top()
    const least = Math.min(...all.filter((c) => c.level === top).map((c) => potential(c.form)))
    return rest.filter((c) => top - c.level >= TRAIN_GAP && potential(c.form) >= least * LAG_POTENTIAL).sort((a, b) => a.level - b.level || (a.id < b.id ? -1 : 1))
  }

  // Her three strongest fit creatures go in: Holds add up, and a pulled blow never spends the apex.
  #tamerFor(all) {
    return all.filter((c) => this.game.party.fit(c)).sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1)).slice(0, APEX_FRONT)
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

  /** One patrol leg in the room she should grind in: the clean room she can walk to (and back to a bed from) whose creatures (#typical, by what she has seen there, else the plan) stand highest while she still holds it (#holdsRoom), with the better element edge breaking ties; none that low, the weakest room. A room holding a kind she fled from, until she has outgrown it, or a `hard` room (every tier rolls there, v5/wild.js WILD.hardDanger) is passed over. While she lacks a Water creature and has a slot for one, a known swamp is preferred (the swim needs one). */
  #grind() {
    if (this.#restDue() && this.#rest()) return
    const relic = this.#relicDue()
    if (relic !== null) { this.#fetch(relic); return }
    const top = this.#top()
    const clean = this.#clean(), swamps = this.#swamps().filter((id) => this.#typical(id) <= top + GRIND_OVER)
    const pool = swamps.length > 0 && this.#seeksWater() ? swamps : clean
    const calm = pool.filter((id) => !this.memory.frightening(id, top))
    const open = calm.length > 0 ? calm : pool
    const typical = (id) => this.#typical(id)
    const fit = open.filter((id) => this.#holdsRoom(id))
    const walkers = this.#walkers()
    const edge = (id) => this.memory.roomEdge(id, walkers)
    const better = fit.length > 0 ? (a, b) => typical(a) > typical(b) || (typical(a) === typical(b) && edge(a) > edge(b)) : (a, b) => typical(a) < typical(b)
    const room = (fit.length > 0 ? fit : open).reduce((b, id) => (better(id, b) ? id : b))
    const nodes = this.world.walk.nodes.filter((n) => n.room === room && n.kind === 'glade')
    if (nodes.length === 0) throw new Error(`Bot: room ${room} has no glade nodes to patrol`)
    const safe = nodes.filter((n) => !this.gates.shunned.has(n.id) && !(this.gates.fearsDeep && this.gates.deep.has(n.id)))
    const ground = safe.length > 0 ? safe : nodes
    const prey = this.#prey()
    if (prey !== null) { this.#walkLine([{ x: prey.x, z: prey.z }], () => this.#restDue()); return } // where it stands now: it can wander over a border
    const bounty = this.#bounty(room)
    if (bounty !== null) { this.#leg(bounty, null, () => this.#restDue()); return }
    const held = ground.filter((n) => this.#levelAt(room, n) <= this.#hold() + GRIND_OVER)
    const patrol = held.length > 0 ? held : [...ground].sort((a, b) => this.#levelAt(room, a) - this.#levelAt(room, b)).slice(0, 2)
    this.#leg(patrol[(this.patrolK++ * 7919) % patrol.length], null, () => this.#restDue())
  }

  // The level the gradient puts at node `n` of `room`.
  #levelAt(room, n) {
    if (!this.fields.has(room)) this.fields.set(room, wayField(this.world, room))
    const { lo, hi } = this.world.content.rooms[room].level
    return lo + (hi - lo) * this.fields.get(room)(n.x, n.z)
  }

  // The nearest challenger or plea of `room` she can take and who still pays: they pay far better than the wild (trainers.md).
  #bounty(room) {
    const { game } = this, { x, z } = game.player, top = this.#top()
    const near = game.trainers.roster.filter((t) => t.room === room && (this.#pleading(t) || (t.role === 'challenger' && game.trainers.ready(t) && t.level <= top + TRAINER_OVER)) && t.level >= top - TRAINER_STALE)
    return near.length === 0 ? null : near.reduce((b, t) => (Math.hypot(t.x - x, t.z - z) < Math.hypot(b.x - x, b.z - z) ? t : b))
  }

  // The nearest creature in sight she knows she can beat and that still pays: most of the wild ignores her, so a player walks up to the fights she wants rather than waits for the ones that want her.
  #prey() {
    const { game, ground } = this, { x, z } = game.player, top = this.#top()
    const fit = [...game.party.creatures.values()].filter((c) => game.party.fit(c)).map((c) => worth(formStats(c.form, c.level)))
    if (fit.length === 0) return null
    const best = Math.max(...fit)
    const wants = (c) => {
      const w = worth(formStats(c.form, c.level))
      return w <= best * PREY_MOST && w >= best * PREY_LEAST && !c.swims && !this.memory.feared(c.form, top) && ground.waterLevel(c.x, c.z) === null
    }
    const here = ground.roomAt(x, z)
    // A room can bend round another, so one in her own room may still lie across a door.
    const clear = (c) => { for (let k = 1; k < 16; k++) if (ground.roomAt(x + (c.x - x) * k / 16, z + (c.z - z) * k / 16) !== here) return false; return true }
    const near = [...game.wild.byId.values()].filter((c) => { const d = Math.hypot(c.x - x, c.z - z); return d > PREY_NEAR && d <= PREY_M && ground.roomAt(c.x, c.z) === here && clear(c) && wants(c) })
    return near.length === 0 ? null : near.reduce((b, c) => (Math.hypot(c.x - x, c.z - z) < Math.hypot(b.x - x, b.z - z) ? c : b))
  }

  // The level a room's creatures stand at for her, by what she has seen there or the plan.
  #typical(id) {
    return this.memory.usual(id, this.world.content.rooms[id].level)
  }

  // The clean rooms she can walk to and back to a bed from (or the one she is in), ascending.
  #clean() {
    const rooms = this.world.content.rooms, { gates, game } = this
    const here = this.ground.roomAt(game.player.x, game.player.z)
    const clean = [...gates.calmReach(here)].filter((id) => !gates.wholly.has(id) && !rooms[id].hard && (gates.back.has(id) || id === here)).sort((a, b) => a - b)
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

  // Whether she should stop for a bed: her own wounds, nobody walking, or a pack one bigger than the room's usual is now past what she would start a fight on. Where even a rested six falls short of that, a bed is not going to mend it, so she goes on until she has lost REST_LOST of her odds.
  #restDue() {
    const { game } = this, room = this.ground.roomAt(game.player.x, game.player.z)
    const odds = (mine) => this.#roomOdds(room, mine, 1)
    return game.health.hp < REST_HP || this.#walkers().length === 0 || odds(this.#side()) < Math.min(this.#nerve(), odds(this.#side(true)) * (1 - REST_LOST))
  }

  // The odds she starts a fight on.
  #nerve() {
    return this.game.party.creatures.size === 1 ? LONE_ODDS : FIGHT_ODDS
  }

  // She gives her six what she carries, strongest first, so a bed may wait.
  #sip(upTo = REST_WALKER) {
    const { game } = this, { party } = game
    for (const c of [...party.pocket.six].map((id) => party.get(id)).sort((x, y) => y.level - x.level)) {
      while (c.hp / c.maxHp < upTo) {
        const item = remedyFor(game, c)
        if (item === null) break
        game.apply({ type: 'use-item', item, id: c.id })
      }
    }
  }

  /** Back in form on what she carries, or else #toBed. */
  #rest() {
    this.#sip()
    return this.#restDue() ? this.#toBed() : true
  }

  /** Sleeps in the bed she can walk to soonest: the hut's, or one in a town or settlement she knows, and stocks up there. False, without a step, when none is within reach (a one-way drop left her where only a guardian's door leads on). */
  #toBed() {
    const { world } = this
    const open = (p) => this.gates.known.has(p.room) && !this.gates.wholly.has(p.room)
    const towns = world.places.towns.filter(open), sites = world.places.settlements.filter(open)
    const beds = [{ bed: { place: 'hut', bed: 0 }, at: bedAt(world, { place: 'hut', bed: 0 }) }, ...towns.map((t) => ({ bed: { place: t.id, bed: 0 }, at: townBedAt(world, { place: t.id, bed: 0 }) })), ...sites.map((s) => ({ bed: { place: s.id, bed: 0 }, at: bedAt(world, { place: s.id, bed: 0 }) }))]
    const byNode = new Map(beds.map((q) => [nearestNode(world, q.at.x, q.at.z, this.ground.roomAt(q.at.x, q.at.z)), q]))
    this.gates.homing = true
    const ids = this.#routeFrom((n) => byNode.has(n.id))
    if (ids === null) { this.gates.homing = false; return false }
    const b = byNode.get(ids.at(-1))
    // A blackout on the way wakes her healed in her last bed, which is rest enough: retrying the far bed can loop on one hunter (a hard room's leak) forever.
    const out = this.#leg(b.at)
    this.gates.homing = false
    if (out === 'ok') this.#sleepAt(b.bed.place)
    return true
  }

  // A blackout wakes her in her last bed without a sleep: where that bed is a town's, she shops before walking out again.
  #stockUpAtBed() {
    const town = this.world.places.towns.find((t) => t.id === this.game.bed?.place)
    if (town !== undefined) this.#supply(town)
  }

  #sleepAt(place) {
    this.game.sleep({ place, bed: 0 })
    this.#spend('menu', HUMAN.bed)
    this.bed = place
    const town = this.world.places.towns.find((t) => t.id === place)
    if (town !== undefined) this.#supply(town)
  }

  // A morning in town: the enchanter while the Pocket is short, then the alchemist. Slots come first, and until the Pocket is full the next one's fee stays in the purse.
  #supply(town) {
    const { game } = this
    this.#sellValuables(town)
    this.#buySlots(town)
    const reserve = game.party.pocket.slots < PARTY ? townOffers(game, town).slot.fee : 0
    const shop = () => game.trade.stall('alchemist', town)
    const packs = Math.min(PURSE_TIMES, 1 + Math.floor(game.purse.coins / PURSE_STEP))
    const short = (id) => POTIONS[id] * packs - (game.purse.items[id] ?? 0)
    const held = () => brewables(game.purse).filter((id) => HEALERS.has(id))
    if (!Object.keys(POTIONS).some((id) => short(id) > 0)) return
    if (!shop().stock.some((e) => short(e.id) > 0 && game.purse.coins - e.price >= reserve) && held().length === 0) return
    if (this.#goToStationOf(town, 'potions') === null) return
    this.#spend('menu', HUMAN.shop)
    for (const id of Object.keys(POTIONS)) {
      for (;;) {
        const e = shop().stock.find((x) => x.id === id)
        if (short(id) <= 0 || e === undefined || e.n < 1 || game.purse.coins - e.price < reserve) break
        game.apply({ type: 'shop-buy', role: 'alchemist', item: id })
        this.#spend('menu', HUMAN.buy)
      }
    }
    this.#brew(short, shop, reserve)
    this.#sellSpare()
  }

  // The stand: every known mix of what she holds that makes a potion she is short of, the strongest first, a flask bought when one is needed.
  #brew(short, shop, reserve) {
    const { game } = this
    for (;;) {
      const ids = brewables(game.purse), mix = this.#bestMix(ids, short)
      if (mix === null) return
      if (flaskShort(game.purse, mix, game.trade.known)) {
        const e = shop().stock.find((x) => x.id === 'flask')
        if (e === undefined || e.n < 1 || game.purse.coins - e.price < reserve) return
        game.apply({ type: 'shop-buy', role: 'alchemist', item: 'flask' })
      }
      const r = game.apply({ type: 'brew', mix })
      this.#spend('menu', HUMAN.brew)
      if (!r.ok) throw new Error(`Bot: mix ${mix} failed at the stand: ${r.reason}`)
      this.brewed++
    }
  }

  #bestMix(ids, short) {
    const { purse, trade } = this.game, order = Object.keys(POTIONS)
    let best = null, rank = Infinity
    for (const mix of mixes(ids.filter((id) => HEALERS.has(id)), purse.items, MIX_CAP)) {
      const r = brew(mix, trade.known)
      if (r.ok && r.product in POTIONS && short(r.product) > 0 && order.indexOf(r.product) < rank) { best = mix; rank = order.indexOf(r.product) }
    }
    return best
  }

  // At the alchemist's door: ingredients no healing mix wants go for coin.
  // The trader's coin for what she picked up: bright things and all but SPARE_GEAR of each piece of gear.
  #sellValuables(town) {
    const { game } = this
    const offers = () => sellOffers(game.purse, game.trade.stall('trader', town)).map((o) => ({ ...o, n: ITEMS[o.id].kind === 'gear' ? o.n - SPARE_GEAR : o.n })).filter((o) => o.n > 0)
    if (offers().reduce((n, o) => n + o.n * o.price, 0) < SELL_WORTH || this.#goToStationOf(town, 'trader') === null) return
    this.#spend('menu', HUMAN.shop)
    for (const o of offers()) game.apply({ type: 'shop-sell', role: 'trader', item: o.id, n: o.n })
  }

  #sellSpare() {
    const { game } = this
    for (const o of sellOffers(game.purse, game.trade.stall('alchemist'))) if (ITEMS[o.id].kind === 'ingredient' && !HEALERS.has(o.id)) game.apply({ type: 'shop-sell', role: 'alchemist', item: o.id, n: o.n })
  }

  #goToStationOf(town, id) {
    const s = townStations(this.game, town).find((q) => q.id === id)
    return this.#leg(s) === 'ok' ? s : null
  }

  /**
   * Moves her base toward a far target: a blackout wakes her in her last bed, so a party that wears out on the way only gets further by sleeping further on. Walks to the town that cuts most off the walk, if that is over STAGE_CUT of it and she did not last sleep there, and sleeps; a town she failed to reach waits until the team has grown. True when she walked.
   */
  #stage(target, through = null) {
    const { world, walk, gates } = this
    const goal = nearestNode(world, target.x, target.z, target.room)
    const ids = this.#routeFrom(goal, through)
    if (ids === null) return false
    const whole = pathCost(walk, gates, ids)
    let best = null, least = whole * (1 - STAGE_CUT)
    for (const t of world.places.towns) {
      if (t.id === this.bed || gates.wholly.has(t.room) || this.#might() < (this.stageTried.get(t.id) ?? -Infinity) + STAGE_RETRY) continue
      const at = townBedAt(world, { place: t.id, bed: 0 }), node = nearestNode(world, at.x, at.z, t.room)
      const there = route(walk, gates, ids[0], node), on = route(walk, gates, node, goal, through)
      if (there === null || on === null) continue
      const left = pathCost(walk, gates, on)
      if (left < least) { least = left; best = { place: t.id, at } }
    }
    if (best === null) return false
    const out = this.#leg(best.at)
    if (out === 'ok') this.#sleepAt(best.place)
    else this.stageTried.set(best.place, this.#might())
    return true
  }

  // Her base: the town she last slept in, else the first.
  #homeTown() {
    const { world } = this
    return world.places.towns.find((t) => t.id === this.bed) ?? firstTownOf(world)
  }

  // With no slot free, none left to fill her six and no relic in her pack: the nearest chest that still holds one, on ground she can walk to and holds, or null.
  #relicDue() {
    const { game } = this, { party } = game
    if (party.free > 0 || party.pocket.slots >= PARTY || (game.purse.items[SLOT_RELIC] ?? 0) > 0) return null
    const rooms = new Set(this.#clean()), hold = this.#hold()
    const fit = game.chests.list.filter((c) => c.key[2] === 0 && !game.chests.relics.has(c.room) && rooms.has(c.room) && this.#levelAt(c.room, c) <= hold && this.#routeFrom(nearestNode(this.world, c.x, c.z, c.room)) !== null)
    return fit.length === 0 ? null : this.#nearestBy(fit)
  }

  #fetch(chest) {
    if (this.#leg(chest, null, () => this.#restDue()) === 'ok') this.#pick()
  }

  // She wants another slot when none is free, the Pocket is not full, she holds a relic and the fee, and her base's enchanter is within a walk.
  #wantsSlot() {
    const { game } = this, town = this.#homeTown()
    const offer = townOffers(game, town).slot
    return game.party.free === 0 && game.party.pocket.slots < PARTY && offer.relic && game.purse.coins >= offer.fee && this.#routeFrom(nearestNode(this.world, town.x, town.z, town.room)) !== null
  }

  /** Buys slots at `town`'s enchanter up to PARTY while coins allow; true when the Pocket has a free slot. */
  #buySlots(town = this.#homeTown()) {
    const { game } = this
    const offer = () => townOffers(game, town).slot
    if (game.party.free === 0 && game.party.pocket.slots < PARTY && game.purse.coins >= offer().fee && offer().relic) {
      this.#goToStation(townStations(game, town).find((s) => s.id === 'enchanter'))
      while (game.party.pocket.slots < PARTY && game.purse.coins >= offer().fee && offer().relic) game.apply({ type: 'buy-slot' })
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

  // A walk the wild turned back waits until the team has grown.
  #swimDue() {
    return !this.swum && this.#swimOpen() && this.#might() >= this.swimTried + STAGE_RETRY
  }

  // She moves her bed forward first, so one crossing of a hard room is paid once. Her Water creature must be fit beside her in the room (swim.js waterCreatureOut), so a fight on the way that hurts it sends her back to bed first. True once she has learned; false when the walk failed.
  #swim() {
    const { game, world } = this
    const { room } = swimQuestOf(world)
    const at = world.walk.nodes.find((n) => n.room === room && n.kind === 'feature')
    for (let tries = 0; tries < 20; tries++) {
      if (!this.#swimOpen()) return false
      if (this.#stage(at)) continue
      this.#toBed()
      if (!this.#swimOpen() || this.#routeFrom(nearestNode(world, at.x, at.z, room), null) === null || this.#leg(at) !== 'ok') { this.swimTried = this.#might(); return false } // the nearest bed may lie past a one-way drop
      const why = swimRefusal(game)
      if (why === 'creature') continue
      if (why !== null) throw new Error(`Bot: in room ${room} the swim quest refuses (${why}): ${this.#status()}`)
      game.apply({ type: 'swimquest' })
      this.swum = true
      return true
    }
    throw new Error(`Bot: twenty walks to room ${room} without a fit Water creature beside her: ${this.#status()}`)
  }

  // ---- Guardians

  /** Of the guardians she is ready for (her best creature at its level plus one per earlier loss, room-world's `ready`), required or opening a room she cannot reach yet, within LADDER_NEAR of the lowest: the cheapest to walk up to, each walk the wild turned back doubling its cost, up to TURNED_MAX. */
  #nextGuardian() {
    const { game } = this
    const top = this.#top()
    if (top !== this.turnedAt || this.minutes - this.turnedMin > TURNED_MIN) { this.turned.clear(); this.turnedAt = top; this.turnedMin = this.minutes }
    const { room, after } = swimQuestOf(this.world)
    const here = this.ground.roomAt(game.player.x, game.player.z)
    const { known, wholly } = this.gates
    const shut = (g) => !game.guardians.beaten(g.id) && !g.corrupt && !wholly.has(g.room) && !wholly.has(g.beyond) && !(known.has(g.room) && known.has(g.beyond))
    const doors = this.world.places.guardians.filter((g) => this.required.includes(g) || shut(g))
    const ready = (g) => !game.guardians.beaten(g.id) && game.medals.short(g.id) === 0 && g.level + Math.min(FAIL_LEVELS, this.fails.get(g.id) ?? 0) <= top && (this.turned.get(g.id) ?? 0) < TURNED_MAX
    const open = doors.filter((g) => !game.guardians.beaten(g.id) && game.medals.short(g.id) === 0 && g.level <= top)
    const way = !this.swum && game.progress.guardians.size >= after && !this.gates.reach(here).has(room) ? this.gates.doors(here, room, new Set(open.map((g) => g.id))) : null
    const within = []
    for (const g of doors.filter(ready)) {
      const ids = this.#routeFrom(nearestNode(this.world, g.x, g.z, g.room), g.id)
      if (ids === null || (this.gates.bold && !this.#outgrown(ids))) continue
      const cost = pathCost(this.walk, this.gates, ids)
      within.push({ g, cost: cost * 2 ** (this.turned.get(g.id) ?? 0) * (way !== null && !way.has(g.id) ? OFF_THE_QUEST : 1) * (this.gates.bold ? OFF_THE_QUEST : 1) })
    }
    const lowest = Math.min(...within.map((c) => c.g.level))
    const best = within.filter((c) => c.g.level <= lowest + LADDER_NEAR).sort((a, b) => a.cost - b.cost)[0] ?? null
    return best === null ? null : best.g
  }

  /** Walks up to guardian `g` until it challenges her and fights it. Returns 'beaten', 'lost', or 'rest' when the wild on the way blacked her out or left a rest due (#restDue) where a bed is within reach. */
  // A challenge she can stand up to she takes, fit; refusing costs her name, but a lost fight costs half her coin.
  #called(id) {
    const { game } = this, t = game.trainers.get(id)
    game.apply({ type: 'trainer-hail', id })
    this.#spend('menu', HUMAN.hail)
    if (game.fight.busy) return // she is cornered: no answer to give
    game.apply({ type: 'trainer-choose', id, option: t.level <= this.#top() + TRAINER_OVER && !this.#restDue() ? 'accept' : 'refuse' })
  }

  // A trainer in trouble within talking reach she can stand beside, she helps: honour and spoils for one good fight.
  #answerPlea() {
    const { game } = this
    if (game.fight.busy) return
    const t = game.trainers.roster.find((q) => this.#pleading(q) && Math.hypot(q.x - game.player.x, q.z - game.player.z) <= TALK_M)
    if (t === undefined || this.#restDue()) return
    game.apply({ type: 'trainer-talk', id: t.id })
    game.apply({ type: 'trainer-choose', id: t.id, option: 'help' })
    this.#spend('menu', HUMAN.hail) // after the answer: the roll may turn in the spent time and re-place them
  }

  #pleading(t) {
    const { trainers } = this.game
    return t.role === 'needy' && !trainers.helped.has(t.n) && trainers.ready(t) && t.level <= this.#top() + TRAINER_OVER
  }

  // Whether she stands BOLD_OVER past every hard room on a route of walk nodes.
  #outgrown(ids) {
    const { rooms } = this.world.content
    return ids.every((id) => { const r = this.walk.nodes.get(id).room; return !this.gates.hard.has(r) || this.#top() >= rooms[r].level.hi + BOLD_OVER })
  }

  #sixHealth() {
    const six = [...this.game.party.pocket.six].map((id) => this.game.party.get(id))
    return six.reduce((n, c) => n + c.hp, 0) / six.reduce((n, c) => n + c.maxHp, 0)
  }

  #meet(g) {
    const { game } = this
    if (this.#stage({ x: g.x, z: g.z, room: g.room }, g.id)) return 'staged'
    this.#sip(1)
    if (this.#restDue() || this.#sixHealth() < DOOR_HEALTH) this.#toBed()
    this.foe = g
    this.#team()
    const before = this.fights.guardian
    const spent = () => {
      const far = Math.hypot(game.player.x - g.x, game.player.z - g.z) > PUSH_M
      this.#sip(far ? REST_WALKER : 1)
      return far && this.#restDue() && this.gates.back.has(this.ground.roomAt(game.player.x, game.player.z))
    }
    const out = this.#leg({ x: g.x, z: g.z }, g.id, spent)
    if (out !== 'ok' && this.fights.guardian === before) { this.foe = null; return 'rest' }
    // Back within REARM_S of a lost fight with it, she waits for its challenge.
    for (let t = 0; out === 'ok' && !game.fight.on && !game.guardians.beaten(g.id) && t * DT <= REARM_S; t++) this.#tick()
    if (game.fight.on) this.#fight()
    this.foe = null
    if (game.guardians.beaten(g.id)) return 'beaten'
    if (this.fights.guardian === before) throw new Error(`Bot: reached guardian ${g.id} without its challenge`)
    return 'lost'
  }

  // ---- The apexes

  #holds(form) {
    return [...this.game.party.creatures.values()].some((c) => c.form === form)
  }

  #might() {
    return [...this.game.party.creatures.values()].map((c) => c.level).sort((a, b) => b - a).slice(0, APEX_TEAM).reduce((a, b) => a + b, 0)
  }

  // The lowest lair she can walk to now with a team that can cross a hard room: an apex out-tiers all she has, so it comes before the doors still ahead. A failed walk waits until the team has grown.
  // Whether every room the end asks for is open from where she stands: `required` also opens them from rooms she has left behind for good.
  #roomsOpen() {
    this.gates.refresh()
    const out = this.gates.reach(this.ground.roomAt(this.game.player.x, this.game.player.z))
    return this.targets.every((room) => out.has(room))
  }

  #shutTarget() {
    const out = this.gates.reach(this.ground.roomAt(this.game.player.x, this.game.player.z))
    const room = this.targets.find((id) => !out.has(id))
    if (room === undefined) throw new Error(`Bot: no target shut: ${this.#status()}`)
    return room
  }

  // The clean doors the main line left shut that she far outlevels: each is a shorter way home on the long walks to the lairs.
  #spareDoors() {
    this.gates.refresh()
    return this.world.places.guardians.filter((g) => !g.corrupt && !this.game.guardians.beaten(g.id) && this.game.medals.short(g.id) === 0 && g.level + KEEPER_OVER <= this.#top() && this.#routeFrom(nearestNode(this.world, g.x, g.z, g.room), g.id) !== null)
  }

  #lairDue() {
    if (this.swum) return null // past the swim the lairs wait for #spareDoors
    const top = this.#top()
    const levels = [...this.game.party.creatures.values()].map((c) => c.level).sort((a, b) => b - a)
    const team = levels[APEX_TEAM - 1] ?? 0, might = this.#might()
    const ready = (l) => top >= l.level + APEX_OVER && team >= l.level - APEX_TEAM_UNDER && might >= (this.lairTried.get(l.room) ?? -Infinity) + APEX_RETRY
    const due = this.game.lairs().filter((l) => (!l.pool || this.game.progress.unlocks.swim) && !this.#holds(l.form) && ready(l) && this.#routeFrom(nearestNode(this.world, l.x, l.z, l.room)) !== null)
    return due.length === 0 ? null : due.reduce((a, b) => (b.level < a.level ? b : a))
  }

  /** Grinds to APEX_OVER over the lair, and walks to it until the apex joins her. Returns the walks it took. */
  #tameApex(lair) {
    let tries = 0
    while (!this.#holds(lair.form)) {
      if (this.#restDue() && this.#rest()) continue
      if (this.#top() < lair.level + APEX_OVER) { this.#grind(); continue }
      if (this.#stage(lair)) continue
      this.#clearWay(lair.room)
      if (++tries > APEX_TRIES) throw new Error(`Bot: ${APEX_TRIES} walks to the ${lair.form} without taming it: ${this.#status()}`)
      if (this.#walkToLair(lair) === 0) this.#rest() // it is gone until the next roll day
    }
    return tries
  }

  // Meets the doors off the beeline that stand between her and `room`, nearest first: one-way drops can leave a lair behind doors the main line never asked for.
  #clearWay(room) {
    const { game, gates, world } = this, doors = world.places.guardians, all = new Set(doors.map((g) => g.id))
    for (;;) {
      gates.refresh()
      const here = this.ground.roomAt(game.player.x, game.player.z)
      if (gates.reach(here).has(room)) return
      const way = gates.doors(here, room, all)
      if (way === null) throw new Error(`Bot: no doors lead to room ${room}: ${this.#status()}`)
      const id = [...way].at(-1)
      if (game.medals.short(id) > 0) {
        const site = this.#nextMedal()
        if (site === null) this.#grind()
        else this.#takeMedal(site)
      } else if (this.#meet(doors.find((g) => g.id === id)) === 'lost') this.#rest()
    }
  }

  // One walk to the lair, a place freed in her six; the rite first for a pool lair. Returns the fights it took.
  #walkToLair(lair) {
    const { game } = this
    if (lair.pool && !game.progress.unlocks.rite) {
      this.#goTo(riteHermit(this.world))
      game.apply({ type: 'rite' })
    }
    this.#makeRoom(lair.form)
    this.quarry = lair
    this.#team()
    const before = this.fights.all
    this.#leg(lair, null, () => this.#restDue())
    this.quarry = null
    return this.fights.all - before
  }

  // Six places for the six: the slots first, then the weakest creature that is no apex goes home, keeping one of each element an ability lock asks, counting the apex she is walking to.
  #makeRoom(form) {
    const { party } = this.game
    if (party.free > 0) return
    if (party.pocket.slots < PARTY && this.#buySlots()) return
    const needed = this.game.locks.list.filter((l) => l.kind === 'ability').map((l) => l.element)
    const all = [...party.creatures.values()]
    const forms = [...all.map((c) => c.form), form]
    const sole = (c) => FORMS[c.form].elements.some((e) => needed.includes(e) && forms.filter((f) => FORMS[f].elements.includes(e)).length === 1)
    const spare = all.filter((c) => FORMS[c.form].tier !== 'A' && !sole(c)).sort((a, b) => worth(formStats(a.form, a.level)) - worth(formStats(b.form, b.level)) || (a.id < b.id ? -1 : 1))
    if (spare.length === 0) throw new Error(`Bot: no creature to release for an apex: ${this.#status()}`)
    this.game.apply({ type: 'creature-release', id: spare[0].id })
  }

  // ---- Fights

  /** Plays the fight on through the panel's buttons. Returns 'won', 'fled', 'lost' or 'blackout'. She runs only when it is going badly (#mustRun), and learns each kind she fought (memory.js). */
  // The levels her party holds, summed.
  #levels() {
    return [...this.game.party.creatures.values()].reduce((n, c) => n + c.level, 0)
  }

  #fight() {
    const { game, memory } = this
    const enc = game.fight.enc
    const guardian = enc.guardian !== undefined
    this.fights.all++
    if (guardian) this.fights.guardian++
    if (enc.trainerN !== undefined) this.fights.trainer++
    const { x, z } = game.player
    const room = this.ground.roomAt(x, z)
    const staged = enc.trainer !== undefined && enc.quest === undefined
    if (!guardian && enc.trainer === undefined) memory.meet(room, enc.pack) // only the wild: a door or a fort must not price the room
    // With no creature yet she can only run, and learns nothing of what she passed.
    const sent = game.party.out(1).length > 0
    const outclassed = enc.pack.reduce((n, p) => n + p.level, 0) <= this.#top() - MERCY_LEVELS
    const odds = oddsOf(this.#side(), enc.pack.map((p) => ({ ...p, share: 1 })))
    const nerve = this.#nerve()
    let intent = guardian || staged ? 'ruthless' : this.#wantsTame(enc) && (odds >= nerve || this.apexing || this.quarry !== null) ? 'tame' : outclassed ? 'noble' : 'ruthless'
    const moves = new Map()
    let plan = null, planned = -1, roundsS = 0
    const levels = this.#levels()
    const dodge = !guardian && !staged && intent !== 'tame' && !outclassed && odds < nerve
    this.escape = null
    this.seenEvents = null
    for (let n = 0; n < FIGHT_PRESSES && game.fight.on; n++) {
      const s = game.fight.session
      this.#watch(s, moves)
      if (s.mode === 'over') {
        const r = s.result
        game.press('done')
        this.#spend('fight', HUMAN.open + HUMAN.firstLook + HUMAN.close + HUMAN.levelUp * (this.#levels() - levels) + (r.tamed !== null ? HUMAN.tame : 0) + (r.fled ? HUMAN.flee : 0) + roundsS)
        if (r.tamed !== null) this.fights.tamed++
        const outcome = r.blackout ? 'lost' : r.fled ? 'fled' : r.winner === 'players' ? 'won' : 'lost'
        const felled = Math.max(...enc.pack.map(threatOf))
        // A crowd beat her, not each kind in it: the strongest takes the blame.
        const blamed = enc.pack.find((p) => threatOf(p) === felled).form
        if (sent) for (const form of new Set(enc.pack.map((p) => p.form))) memory.learn(form, moves.get(form) ?? [], form === blamed || outcome === 'won' ? outcome : 'crowd', this.#top())
        if (r.blackout && sent && !guardian && !staged && felled >= this.#top() + MERCY_LEVELS) this.gates.shun(x, z, felled)
        if (r.blackout && sent && !guardian && !staged) memory.fell(room, this.#top())
        if (r.blackout) { this.fights.lost++; return 'blackout' }
        if (r.fled) { this.fights[sent ? 'fled' : 'spent']++; return 'fled' }
        if (r.winner === 'players') { this.fights.won++; memory.won(); return 'won' }
        this.fights.lost++
        return 'lost'
      }
      if (s.mode === 'kneel') {
        if (!this.#kneel(s)) { intent = 'ruthless'; planned = null }
        continue
      }
      if (s.mode === 'chase') { this.#run(s); continue }
      if (s.mode === 'wait') { this.#tick(); continue }
      if (planned !== s.fight.round) {
        // picks draws on the fight's seeded counter, and takes from the kit: plan on copies so nothing changes outside an event.
        plan = picks(structuredClone(s.fight), s.pid, intent, this.#kit())
        const leave = !guardian && !staged && menu(s.fight, s.pid).flee.legal && (dodge || this.#mustRun(s))
        if (leave) plan = { flee: true, actions: {} }
        else if (plan.flee) plan = picks(structuredClone(s.fight), s.pid, 'reckless', null)
        plan.calls = intent === 'tame' ? [] : [...callsFor(s.fight, s.pid), ...this.#tagIn(s)]
        planned = s.fight.round
        const out = [...s.fight.creatures.values()].filter((c) => c.out)
        roundsS += roundSeconds(out.filter((c) => c.owner === s.pid).length, out.length)
      }
      game.press(nextPress(s, plan))
    }
    throw new Error(`Bot: a fight ran ${FIGHT_PRESSES} presses without ending`)
  }

  // A won fight's last foe is the cheap moment to call a lagging creature out: having fought, it takes its split of the XP.
  #tagIn(s) {
    const mine = [...s.fight.creatures.values()].filter((c) => c.owner === s.pid)
    const foes = [...s.fight.creatures.values()].filter((c) => c.side === 'wild' && c.out && !c.gone)
    if (foes.length !== 1 || foes[0].hp > foes[0].maxHp * TAG_FOE_HP) return []
    const top = Math.max(...mine.map((c) => c.level))
    const lag = mine.filter((c) => !c.out && !c.gone && !c.fought && c.hp >= 1 && top - c.level >= TAG_GAP).sort((a, b) => a.level - b.level)
    return lag.slice(0, 1).map((c) => c.id)
  }

  // policy.js's kit over a copy of her purse: the Item press spends the real one.
  #kit() {
    const held = { ...this.game.purse.items }
    return { count: (id) => held[id] ?? 0, take: (id) => { held[id]-- } }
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

  // Whether the fight has gone badly enough to run from. A fight she merely out-numbers is fought on.
  #mustRun(s) {
    const left = (list) => list.filter((c) => c.hp > 0).map((c) => ({ form: c.form, level: c.level, share: c.hp / c.maxHp, corrupt: s.fight.corrupt }))
    const all = [...s.fight.creatures.values()]
    return oddsOf(left(all.filter((c) => c.owner === s.pid)), left(all.filter((c) => c.side === 'wild'))) < RUN_ODDS
  }

  #seeksWater() {
    const { party } = this.game
    return party.free > 0 && ![...party.creatures.values()].some((c) => isWater(c.form))
  }

  // Walking to a door she keeps her strength: a tame is a long fight that spends the party. Otherwise a clean creature of a form she lacks and never dropped, into a free slot: a lone one, or a pack of one kind she knows outranks one she holds, at any level, even a kind that beats her (tier beats level, so what she flees is what she needs; TAME_ABOVE keeps the far stronger out). Otherwise a kind she fears is left alone. A Water form or the element a shut lock asks always fits, and the last slot waits for a Water one (the swim). A varied roster also takes a lone kind she has not fought, or one whose elements she lacks; a single roster takes only the Water creature.
  #wantsTame(enc) {
    const { party } = this.game
    const form = enc.pack[0].form
    if (party.free === 0 || this.foe !== null || enc.corrupt || enc.pack.some((p) => p.form !== form)) return false
    if ([...party.creatures.values()].some((c) => c.form === form) || enc.pack[0].level > this.#top() + TAME_ABOVE || this.dropped.has(form)) return false
    if (this.apexing || this.quarry !== null) return FORMS[form].tier === 'A'
    if (this.roster === 'single') return isWater(form)
    if (this.memory.knows(form) && [...party.creatures.values()].some((c) => potential(form) >= UPGRADE * potential(c.form))) return true
    if (this.memory.feared(form, this.#top())) return false
    if (isWater(form) || this.#lockWants(form)) return true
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
      const k = Math.min(1, STEP_M / d), x = game.player.x + dx * k, z = game.player.z + dz * k
      if (this.#sealedAt(x, z)) { game.press('cancel'); return false } // it wandered over a sealed border, where she cannot follow
      this.#step(x, z, Math.atan2(dx, dz))
      return true
    }
    game.apply({ type: 'pose', headY: STAND_M - KNEEL_DROP_M, standY: STAND_M })
    this.#tick()
    if (!game.fight.on || game.fight.session.mode !== 'kneel') game.apply({ type: 'pose', headY: STAND_M, standY: STAND_M })
    return true
  }

  // Runs by the walk graph to the nearest node past every chaser's leash from the fight, until they give up.
  #run(s) {
    const { game } = this
    if (this.escape === null || this.escape.length === 0) {
      const at = s.ff.at
      // On towards where she was going where she can: running back the way she came walks her into the same pack again, for as long as her party is spent.
      const clear = (n) => Math.hypot(n.x - at.x, n.z - at.z) > ESCAPE_M
      const goal = this.heading === null ? undefined : this.walk.nodes.get(this.heading)
      const ids = (goal === undefined ? null : this.#routeFrom((n) => clear(n) && Math.hypot(n.x - goal.x, n.z - goal.z) < Math.hypot(at.x - goal.x, at.z - goal.z))) ?? this.#routeFrom(clear)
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
  if (plan.flee) return pick('flee', s.mode === 'root' ? fallback(s, offered) : s.mode === 'target' ? [...offered].find((id) => id.startsWith('tgt:')) : 'back') // 'back' from a target picked by fallback would pick it again, for ever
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
  if (s.mode === 'call') return pick(`call:${wanted(s, plan, m)}`, 'back')
  if (s.mode === 'item') return pick(`item:${plan.actions[cur.id].item}`, 'back')
  if (s.mode === 'itemTarget') return pick(`tgt:${plan.actions[cur.id].target}`, 'back')
  if (s.mode !== 'root') return 'back'
  const gap = m.refill[0]
  if (gap !== undefined && offered.has('fill') && plan.actions[gap] !== undefined && plan.actions[gap].kind === 'swap') return 'fill'
  if (cur === undefined) return 'brace'
  if (wanted(s, plan, m) !== undefined && offered.has('call')) return 'call'
  const a = plan.actions[cur.id]
  if (a !== undefined && a.kind === 'move') return pick(`move:${a.move}`, 'hold')
  if (a !== undefined && a.kind === 'swap') return pick('swap', 'hold')
  if (a !== undefined && a.kind === 'item') return pick('item', 'hold')
  return 'hold'
}

// The next creature the plan calls out that no swap of it already sends in.
function wanted(s, plan, m) {
  const sent = new Set(Object.values(plan.actions).map((a) => a.in))
  return plan.calls.find((id) => !s.calls.includes(id) && !sent.has(id) && m.call.includes(id))
}

// Nothing the plan asked for is on offer: give the creature in turn its first legal move, else Hold.
function fallback(s, offered) {
  return [...offered].find((id) => id.startsWith('move:')) ?? (offered.has('hold') ? 'hold' : 'brace')
}
