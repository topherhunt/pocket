// PocketGame: all of the v5 game's state, constructible headless (design/pocket/systems/v5-client.md §C). Three-free; a renderer reads `player`, `wild`, `fight.session.view()` and the host's speakers, and calls `update(dt)`.
//
// State changes only through `apply(event)`: local input and a peer's relayed events are the same events, and `log` is the ordered list applied (design/pocket/systems/v5-client.md Principles, built for netplay). Events: tick {dt, now?}, room-clock {anchorMs, skipHours}, skip-clock {hours}, wake {}, warm {}, move {x, y, z, yaw}, pose {headY, standY}, speak {id}, choose {id, option}, press {id}, sleep {bed, room?}, hurt {n}, slots {n}, challenge {id} (guardians.js), join-fight {id} (a room's fight she is invited to, fight-share.js), town-talk {id}, buy-slot {}, tend {} (town.js), shop-buy, shop-sell, brew, use-item, forage (shop.js), open-chest {key}, take-from-chest {key, slot} (chests.js), creature-feed {id, item}, creature-talk {id} (care.js), survey {on}, swimquest {} (swim.js), vault-open {} (vault.js), portal-cast {id, creature, move}, portal-enter {id}, portal-travel {to} (portals.js). A refused event throws and is not logged.
//
// In a room (`room` set by the net layer: { live() -> bool, now() -> ms on the relay's clock }) `tick` carries the room's `now` and the clock reads it instead of summing frames, so peers at any frame rate hold the same seconds; `sleep` carries `room` and leaves the clock to the relay (`sleeping` is set until `wake`).
//
// Injected: `world` world.json (src/world/format.js); `ground` { surface(x, z), roomAt(x, z) -> room id | null, bounds(room) -> [x0, z0, x1, z1], standable(room) -> (x, z) -> y | null, coastM(x, z), waterLevel(x, z) -> y | null };
// `rule` src/v5/move.js; `clock` a WorldClock (advanced by `update`); `save` { read() -> string | null, write(string) }; `bodies` roster.json's `forms`; `cover` (x, z) -> tree cover 0..1 or null; `corrupt` the decoded corrupt.bin or null.

import { START_SLOTS } from '../../pocket/pocket.js'
import { Party, STARTER_LEVEL, STARTER_RESPECT, apexBiome, starterForm } from '../../v2/fight/party.js'
import { FORMS } from '../../pocket/stats.js'
import { WildWorld, timeOf } from '../../pocket/wild-world.js'
import { Health } from '../../v2/vitals.js'
import { createPurse, give } from '../../v2/shops/economy.js'
import { PocketHost } from '../../v2/talk/pocket-host.js'
import { validateWorld } from '../../world/format.js'
import { CARE_EVENTS } from './care.js'
import { CHEST_EVENTS, Chests } from './chests.js'
import { evolveWalkers, waitingKinds } from './evolve.js'
import { FightHost } from './fight-host.js'
import { GateQuests, isGateFight } from './gate-quests.js'
import { MedalSites, MEDAL_SPEAKER, isMedalFight } from './medal-sites.js'
import { installGuardians } from './guardians.js'
import { Locks } from './locks.js'
import { Progress } from './progress.js'
import { questEncounter } from './quest-fight.js'
import { questWorld } from './quest-world.js'
import { bedAt, passNight, sleepAt } from './rest.js'
import { KEEP_RESPECT } from '../../pocket/quests/main.js'
import { SAVE_VERSION, readSave, writeSave } from './save.js'
import { TRADE_EVENTS, Trade } from './shop.js'
import { makeSwimEvents } from './swim.js'
import { TOWN_EVENTS } from './town.js'
import { TRAINER_EVENTS, Trainers } from './trainers.js'
import { Stock } from '../../pocket/stock.js'
import { PORTAL_EVENTS, landing } from './portals.js'
import { VAULT_EVENTS } from './vault.js'
import { wildSource } from './wild-source.js'
import { learnRite } from './rite.js'

/** How near a speaker she must stand to talk, metres. */
export const TALK_M = 6
const WALK_MPS = 1.4
const GATE_SPEAKER = 'gate:'
const STAND_EYE_M = 1.7

export class PocketGame {
  constructor({ world, ground, rule, clock, save, bodies, cover = null, corrupt = null }) {
    validateWorld(world, world.key)
    Object.assign(this, { world, ground, rule, clock, store: save })
    const doc = readSave(save)
    this.mail = []
    this.room = null
    this.sleeping = null
    this.notices = []
    this.progress = new Progress()
    this.health = new Health()
    this.purse = createPurse()
    this.party = new Party()
    this.party.syncSlots(START_SLOTS)
    this.party.add(starterForm(world.seed), STARTER_LEVEL, STARTER_RESPECT, null, true)
    this.bed = null
    this.log = []
    const { spawn } = world.places
    this.player = { x: spawn.x, y: spawn.y, z: spawn.z, yaw: 0 }
    this.pose = { headY: STAND_EYE_M, standY: STAND_EYE_M }

    const quest = questWorld(world, ground)
    this.host = new PocketHost(quest.world, {
      ...quest.hostOpts,
      held: () => this.purse.items, slots: () => this.party.pocket.slots, slotsFree: () => this.party.free,
      take: (item) => { this.purse = give(this.purse, { [item]: -1 }) },
      deliver: (letter) => this.mail.push(letter), night: () => { passNight(this); this.host.questEvent('creature-chose', { respect: this.party.resolveStarter(KEEP_RESPECT).respect }) }, fight: (spec) => this.#questFight(spec),
      tipState: () => this.#tipState(),
      state: doc === null ? null : doc.pocket,
    })

    this.stock = new Stock()
    const source = wildSource({ world, ground, cover, stock: this.stock, woken: () => this.progress.unlocks.rite })
    this.lairs = source.lairs
    this.wild = new WildWorld({
      seed: world.seed, groups: source.groups, cell: source.cell, bodies,
      roadM: roadDistance(world), coastM: ground.coastM, height: ground.surface, waterLevel: ground.waterLevel,
    })
    this.wild.roomAt = ground.roomAt
    this.safeDiscs = Object.values(world.places.safe).flat()
    this.wild.onBeaten = (c) => this.stock.beaten(c.room, c.roll, c.share)
    this.fight = new FightHost({
      party: this.party, health: this.health, wild: this.wild, seed: world.seed, speed: WALK_MPS,
      day: () => Math.floor(clock.elapsed / 24), seconds: () => clock.seconds,
      purse: { get: () => this.purse, take: (id) => { this.purse = give(this.purse, { [id]: -1 }) }, pay: (coins) => { this.purse = give(this.purse, {}, coins) } },
      done: (result, enc) => this.#fightDone(result, enc), company: (enc, you) => this.trainers.company.allies(enc, you),
    })
    // A second group striking mid-fight is calmed; it may strike again once the fight is over.
    this.wild.onEncounter((enc) => (this.fight.busy ? this.wild.release(enc.pack.map((p) => p.id)) : this.fight.begin(enc, this.player)))
    this.guardians = installGuardians(this, { corrupt })
    this.locks = new Locks(this)
    this.questGates = new GateQuests(this)
    this.medals = new MedalSites(this)
    this.trade = new Trade(this)
    this.chests = new Chests(this)
    this.trainers = new Trainers(this)
    this.surveying = false
    this.travel = null // { from: portal id } while she is in the travelspace (portals.js); never saved
    this.rules = { ...TOWN_EVENTS, ...CARE_EVENTS, ...TRADE_EVENTS, ...CHEST_EVENTS, ...TRAINER_EVENTS, ...makeSwimEvents(), ...VAULT_EVENTS, ...PORTAL_EVENTS }

    if (doc !== null) this.#load(doc)
  }

  // What tips.js fires on that the party decides (BASE_STATE names the rest, which the v5 game leaves quiet).
  #tipState() {
    const { party } = this, all = [...party.creatures.values()]
    return {
      held: all.length, slots: party.pocket.slots, free: party.free, walking: party.pocket.walking.size, topLevel: Math.max(0, ...all.map((c) => c.level)),
      hurt: all.filter((c) => c.hp < c.maxHp).length, spent: all.filter((c) => c.hp === 0).length, minRespect: Math.min(100, ...all.map((c) => c.respect)), waiting: waitingKinds(this),
    }
  }

  /** The notices since the last call, oldest first: lines for the HUD ("Greypup has become Duskmane!"). Local to this client, never saved. */
  takeNotices() {
    return this.notices.splice(0)
  }

  #load(doc) {
    this.party = Party.load(doc.party)
    this.fight.party = this.party
    this.progress.restore(doc)
    this.trade.restore(doc.trade)
    this.chests.restore(doc.chests)
    this.trainers.restore(doc.trainers)
    this.stock.restore(doc.wild)
    this.health.hp = doc.vitals.hp
    this.purse = { coins: doc.purse.coins, items: { ...doc.purse.items } }
    const c = doc.clock
    Object.assign(this.clock, { elapsed: c.elapsed, seconds: c.seconds, skips: c.skips, skipHours: c.skipHours })
    this.clock.advance(0)
    this.bed = doc.bed
    if (doc.world !== this.world.key) throw new Error(`PocketGame: the save is of world ${doc.world}, this is ${this.world.key} (save.js openSave archives it first)`)
    this.player = { ...doc.pos }
  }

  #toBed() {
    const b = bedAt(this.world, this.bed)
    this.player = { x: b.x, y: b.floor, z: b.z, yaw: this.player.yaw }
  }

  /** Applies one event (see the header), appends it to `log` once it has applied, and returns its result. */
  apply(ev) {
    const r = this.#run(ev)
    this.log.push(ev)
    return r
  }

  #run(ev) {
    switch (ev.type) {
      case 'tick': return this.#tick(ev.dt, ev.now)
      case 'room-clock': return this.clock.sync({ anchorMs: ev.anchorMs, skipHours: ev.skipHours })
      case 'skip-clock': return this.clock.skip(ev.hours)
      case 'wake': return void (this.sleeping = null)
      case 'warm': return this.wild.warm({ x: this.player.x, z: this.player.z, yaw: this.player.yaw }, timeOf(this.clock))
      case 'move': return void Object.assign(this.player, { x: ev.x, y: ev.y, z: ev.z, yaw: ev.yaw })
      case 'pose': return void Object.assign(this.pose, { headY: ev.headY, standY: ev.standY })
      case 'rite': return learnRite(this)
      case 'speak':
        this.#near(ev.id)
        if (ev.id.startsWith(MEDAL_SPEAKER)) return this.medals.speak(ev.id)
        return ev.id.startsWith(GATE_SPEAKER) ? this.questGates.speak(ev.id) : this.host.speak(ev.id, this.clock.seconds)
      case 'choose':
        this.#near(ev.id)
        if (ev.id.startsWith(MEDAL_SPEAKER)) return this.medals.choose(ev.id, ev.option)
        return ev.id.startsWith(GATE_SPEAKER) ? this.questGates.choose(ev.id, ev.option) : this.host.choose(ev.id, ev.option, this.clock.seconds)
      case 'press': return this.fight.press(ev.id)
      case 'sleep': return this.#sleep(ev.bed, ev.room === true)
      case 'hurt': return void this.health.harm(ev.n)
      case 'slots': return this.party.syncSlots(ev.n)
      case 'challenge': return this.guardians.challenge(ev.id)
      case 'join-fight': return this.fight.share.join(ev.id, this.player)
      case 'survey': return this.#survey(ev.on)
      default:
        if (Object.hasOwn(this.rules, ev.type)) return this.rules[ev.type](this, ev)
        throw new Error(`PocketGame: no event type ${ev.type}`)
    }
  }

  // The clock, her walking creatures' hours, the quest layer (her arrivals), the wild round her and any fight's kneel and chase. A guardian's challenge is the frame loop's `challenge` event (guardians.due), not part of the tick.
  #tick(dt, now) {
    if (now === undefined) this.clock.advance(dt)
    else this.clock.tick(now)
    this.party.tick(this.clock.elapsed)
    const { x, z, yaw } = this.player
    this.host.update(this.clock.seconds, x, z)
    if (this.travel !== null) return // the wild, trainers and locks sit still while she is in the travelspace
    this.wild.update({ x, z, yaw, aloft: this.surveying || this.safeDiscs.some((d) => Math.hypot(d.x - x, d.z - z) <= d.r), top: this.party.top() }, timeOf(this.clock), dt)
    if (this.fight.on) this.fight.update(dt, { x, z, headY: this.pose.headY, standY: this.pose.standY })
    else evolveWalkers(this)
    this.locks.update()
    this.questGates.update()
    this.trainers.update()
  }

  /** What seals the ground at (x, z): a guardian's id, a lock's or quest gate's seal id, or -1. */
  sealedAt(x, z) {
    const g = this.guardians.sealedAt(x, z)
    if (g >= 0) return g
    const l = this.locks.sealedAt(x, z)
    return l >= 0 ? l : this.questGates.sealedAt(x, z)
  }

  /** The biome of the room she stands in, null in open water. */
  roomBiome() {
    const room = this.ground.roomAt(this.player.x, this.player.z)
    return room === null ? null : this.world.graph.rooms[room].biome
  }

  // Survey flight (the desktop fly mode): the wild round her streams but never engages, no guardian challenges, and `player.y` stays on the ground under her. Refused mid-fight.
  #survey(on) {
    if (typeof on !== 'boolean') throw new Error(`PocketGame: survey wants a boolean, got ${on}`)
    if (on && this.fight.busy) throw new Error('PocketGame: no survey flight mid-fight')
    this.surveying = on
  }

  /** One frame of `dt` seconds. */
  update(dt) {
    this.apply(this.room !== null && this.room.live() ? { type: 'tick', dt, now: this.room.now() } : { type: 'tick', dt })
  }

  /** Streams every wild cell round her at once. */
  warm() {
    this.apply({ type: 'warm' })
  }

  /** She stands at (x, y, z) facing `yaw`. */
  teleport(x, y, z, yaw = this.player.yaw) {
    this.apply({ type: 'move', x, y, z, yaw })
  }

  /** One step between spans under the movement rule and what she has unlocked; a hurtful fall costs hit points. */
  hop(from, to) {
    const r = this.rule.hop(from, to, this.progress.ctx)
    if (r.ok && r.hurt !== undefined) this.apply({ type: 'hurt', n: r.hurt })
    return r
  }

  /** The Pocket holds `n` creatures (a bought slot). */
  slots(n) {
    return this.apply({ type: 'slots', n })
  }

  #speakerAt(id) {
    if (id === 'survivor') return this.host.survivorPlace()
    if (id.startsWith(GATE_SPEAKER)) return this.questGates.at(id)
    if (id.startsWith(MEDAL_SPEAKER)) return this.medals.at(id)
    if (id.startsWith('quest:')) {
      const scene = this.host.scenes().find((q) => q.id === id)
      if (scene === undefined) throw new Error(`PocketGame: ${id} is not a scene she can stand in`)
      return scene
    }
    const s = this.host.facts.settlements.find((q) => q.id === id)
    if (s === undefined) throw new Error(`PocketGame: no place known for speaker ${id}`)
    return s
  }

  #near(id) {
    const at = this.#speakerAt(id)
    const d = Math.hypot(at.x - this.player.x, at.z - this.player.z)
    if (d > TALK_M) throw new Error(`PocketGame: ${d.toFixed(1)} m from ${id}, talk reach is ${TALK_M}`)
  }

  /** Speaker `id` hailed: `{ name, text, options }`. */
  speak(id) {
    return this.apply({ type: 'speak', id })
  }

  /** Option `optionId` of speaker `id` chosen. */
  choose(id, optionId) {
    return this.apply({ type: 'choose', id, option: optionId })
  }

  /** A button of the fight's view. */
  press(id) {
    return this.apply({ type: 'press', id })
  }

  /** She lies in `bed` ({place, bed}; hut bed `i` given a number): healed, the night passed to the morning, the game saved; returns the hours slept. */
  sleep(bed = 0) {
    return this.apply({ type: 'sleep', bed: typeof bed === 'number' ? { place: 'hut', bed } : bed, room: this.room !== null && this.room.live() })
  }

  /** Guardian `id` (guardians.due) challenges her: its fight begins. */
  challenge(id) {
    return this.apply({ type: 'challenge', id })
  }

  #sleep(bed, room) {
    const hours = sleepAt({ world: this.world, bed, at: this.player, health: this.health, party: this.party, clock: this.clock, skip: !room })
    this.sleeping = room ? { hours } : null
    this.bed = bed
    this.#toBed()
    if (bed.place !== 'hut') evolveWalkers(this, true)
    this.save()
    return hours
  }

  // The host's `fight` hook: a quest resolution turns on her and the fight begins where she stands.
  #questFight(spec) {
    const { x, z } = this.#speakerAt(spec.id)
    this.stageFight(spec, Math.max(...[...this.party.creatures.values()].map((c) => c.level)), x, z)
  }

  /** A story's fight (`spec` as questEncounter takes it) at `level` begins at (x, z). */
  stageFight(spec, level, x, z) {
    this.guardians.questAt = { x, z }
    this.fight.begin(questEncounter(spec, { seed: this.world.seed, level, x, z }), this.player)
  }

  #fightDone(result, enc) {
    this.guardians.fightDone(result, enc)
    this.trainers.fightDone(result, enc)
    if (enc.quest !== undefined) {
      if (isGateFight(enc)) this.questGates.fightDone(result)
      else if (isMedalFight(enc)) this.medals.fightDone(result)
      else this.host.questFight(result.winner === 'players' && !result.fled)
    }
    if (result.tamed !== null) {
      const biome = apexBiome(FORMS[this.party.get(result.tamed).form])
      if (biome !== null) this.host.questEvent('apex-tamed', { biome })
    }
    if (result.blackout) this.#wake()
  }

  // A lost fight, wild or trainer, costs half her coins and every creature's XP (levels and new tames stay) and wakes her at her last bed, healed; before any bed, at the opening.
  #wake() {
    this.purse = give(this.purse, {}, -Math.floor(this.purse.coins / 2))
    this.health.heal()
    this.party.healAll()
    this.party.forgetXp()
    if (this.bed !== null) this.#toBed()
    else {
      const { spawn } = this.world.places
      Object.assign(this.player, { x: spawn.x, y: spawn.y, z: spawn.z })
    }
  }

  /** The save document of the game now (JSON-able). */
  snapshot() {
    const c = this.clock
    return {
      v: SAVE_VERSION, world: this.world.key, pos: this.travel === null ? { ...this.player } : landing(this, this.travel.from), bed: this.bed,
      clock: { elapsed: c.elapsed, seconds: c.seconds, skips: c.skips, skipHours: c.skipHours },
      vitals: { hp: this.health.hp }, ...this.progress.save(),
      pocket: this.host.save(), party: this.party.save(), purse: { coins: this.purse.coins, items: { ...this.purse.items } }, trade: this.trade.save(), chests: this.chests.save(), trainers: this.trainers.save(), wild: this.stock.save(),
    }
  }

  save() {
    if (this.fight.busy) throw new Error('PocketGame: no saving mid-fight')
    writeSave(this.store, this.snapshot())
  }
}

// Metres from (x, z) to the nearest road point; Infinity with no roads.
function roadDistance(world) {
  const pts = world.roads.flatMap((r) => r.pts)
  return (x, z) => pts.reduce((best, p) => Math.min(best, Math.hypot(p[0] - x, p[2] - z)), Infinity)
}
