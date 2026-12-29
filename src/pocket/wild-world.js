// The wild roster on the ground (design/pocket/wildlife/renderer.md): streams spawn.js's groups around a player, walks
// each creature on a schedule that is a pure function of the shared clock, and runs the awareness that turns a stalker
// into an encounter. Headless; src/v2/render/wild-creatures.js only draws what this holds.
//
// Netplay: ids, species, levels and the whole schedule (place, clip, perch height, drink trip, herd drift) are functions of
// (seed, ids, the room's `seconds`), never of local time or Math.random. Reactions (`off`, `mode`) are local to the client
// that provoked them; a fight, own or a peer's, is read off the engaged creatures (`fx`).

import { LIE_S, easeAir, pickClip } from './posture.js'
import { mulberry32 } from '../sim/mathx.js'
import { cellGroup, SPAWN } from './spawn.js'
import { HABITATS, TIER_ORDER, WATER, reactionOf, swimShareOf } from './habitat.js'
import { STANDS_ABOVE } from './gather.js'
import { CLEARING } from './clearing.js'
import { levelScale } from './stats.js'
import { STARTLE_M, notices, packFor, senseM } from './encounter.js'

export const WILD = {
  radius: 170, // groups live this far round the player
  perFrame: 4, // cells asked per update, past the first warm()
  epoch: 28, // wander epoch, seconds
  walkShare: 0.85, // longest walk, of an epoch
  fade: 1.2, // seconds to scale in or out
  boltS: 3.5, // a beaten or fleeing creature runs this long before it fades
  boltX: 1.6, // at this multiple of its run speed
  alert: [0.7, 1.4], // seconds from noticing to acting; a display holds `displayS`, a stalker `holdS`
  displayS: 1.8,
  holdS: [1, 2],
  holdAt: { defend: 0.55, display: 0.6 }, // of its sense, how close you must come before a holder charges
  shoreReach: 8, // metres a swimmer strikes past its attack range, so it can bring on a fight with you on the bank
  giveUp: 2, // a hunter quits past this many senses
  huntMaxS: 25,
  stalkV: 2, // stalk speed, of walkV
  stalkMaxS: 45,
  backV: 0.5, // prey backs away at this share of walkV, facing you
  backCalm: 1.3, // and calms once you are this many senses off
  backMaxS: 30,
  callGapS: 40, // one call per creature per this long
  snapM: 40, // a creature this far from its schedule when released is put back at once
  fightM: 15, // creatures not in a fight keep this far from one, plus their own size, and do not notice anyone in it
  restSense: 0.3, // a resting creature still notices within this share of its sense
  driftM: 6, // a herd's centre moves this far a wander epoch
  herdReach: 6, // and a member roams this far round the centre
  drinkR: [8, 14, 20, 26], // shore searched at these ranges from the group's centre
  dipR: [3, 6, 10, 14, 18, 22, 26, 30], // and water to swim in, or a bank to come out on, at these from an amphibious creature's own
  frolicP: 0.7, // of an amphibious creature's waypoints in the water, the share spent swimming figures of eight rather than floating
  frolicR: [4, 3, 2, 1.2], // half-length of the eight, the first with water all round
  calmS: 25, // after release, no notice for this long
  rustleM: 40,
  seenM: 50,
  seenCone: 0.96, // cos of the half angle you look within to have seen it
  forget: 300, // an engaged creature this far off resets to its schedule
  hunger: 1.5, // reward multiplier per unit of danger
}

// Perch height ranges (m); a flyer that can walk also lands (HOP_M of ground wander, in 4 s beats).
const AIR = { flyer: [0.6, 3.9], floater: [0.6, 2.4] }
const HOP_M = 2.5
const DRAFT = 0.4 // the deepest water (m) any amphibious creature needs to float
const BOLT_VEER = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]
const BLOCKER_SCALE = 1.3 // with its gold breathing tint, what sets a path blocker apart from a high roll
const REACTING = new Set(['alert', 'hold', 'stalk', 'hunt', 'back'])
const CALLS = new Set(['stalk', 'flee', 'display'])
// Cumulative shares of the beats at a waypoint [graze, look, rest]; the rest is a stand.
const BEATS = { herb: [0.35, 0.5, 0.65], pred: [0.1, 0.35, 0.55] }
// Families whose every ground is water stay in it (spawn.js `swims`).
const SWIMS = new Set(Object.entries(HABITATS).filter(([, H]) => H.ground.every((g) => WATER.includes(g))).map(([f]) => f))

const hash = (...k) => {
  let h = 0x811c9dc5
  for (const v of k) h = Math.imul(h ^ (v | 0), 0x01000193) ^ (h >>> 13)
  return mulberry32(h >>> 0)
}
// Allocation-free hash to [0, 1) for per-frame draws; `hash` (a mulberry32 stream) is for once-per-epoch ones.
const hf = (a, b, c, d) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b | 0, 0xc2b2ae35) ^ Math.imul(c | 0, 0x27d4eb2f) ^ Math.imul(d | 0, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))

/** How far a creature of `size` metres (roster sizeM times its level and corruption scale) wanders from its home. */
export const leashOf = (size) => clamp(3 + 2.2 * Math.sqrt(size), 4, 12)

/** `{ day, hour, seconds }` from a WorldClock reading. */
export const timeOf = (clock) => {
  const day = Math.floor(clock.elapsed / 24)
  return { day, hour: clock.elapsed - day * 24, seconds: clock.seconds }
}

/**
 * `bodies` is roster.json's `forms`, keyed by lowercase form: { plan, sizeM, speeds, clips }; a form with a `fly` clip flies, and one whose walk is that clip never lands. `site`, `roadM`, `coastM`,
 * `height` and `waterLevel` are the island's queries (see siteQuery); `waterLevel` is null off the lakes.
 * `groups(i, j, time)` is the group source: the groups (spawn.js's shape, each with a `danger`) whose cell is (i, j) of `cell` metres at `time` { day, hour }. Default: spawn.js's one cellGroup of `site`.
 */
export class WildWorld {
  constructor({ seed, site, roadM, coastM, height, waterLevel, bodies, radius = WILD.radius, groups = null, cell = SPAWN.cell }) {
    if (groups === null && site === undefined) throw new Error('WildWorld: pass a group source or a site')
    Object.assign(this, { seed, site, roadM, coastM, height, waterLevel, bodies, radius, cell })
    this.groups = groups === null ? (i, j, time) => { const g = cellGroup(seed, site, i, j, time); return g === null ? [] : [g] } : groups
    this.cells = new Map()
    this.list = []
    this.byId = new Map()
    this.encounterCbs = []
    this.senseCbs = []
    this.day = null
    this.hour = null
    this.now = 0
    this.gone = new Map() // id -> the hour it was taken out; the cell refill must not remake it for a day. A roll is shorter than that, so only what stands every roll (a lair, a blocker) comes back
    this.onBeaten = null // (creature) -> void, once for each creature taken out of the world: the room's stock counts them
    this.pins = new Map() // id -> { x, z, heading } held there instead of the schedule
    this.fx = [] // x, z of every engaged creature: the fights this client knows of, its own and a peer's
    this.youFight = false // she is within fightM of one
    this.roomAt = null // (x, z) -> room id, or null off every room: a creature takes no notice of anyone outside its own, or a corrupted room would hunt through its walls into the shallows
    this.corruptAt = null // (x, z) -> { id } inside an uncleared corruption zone, else null: its creatures are hostile, untameable and CORRUPT_STATS strong
  }

  onEncounter(cb) { this.encounterCbs.push(cb) }
  onSense(cb) { this.senseCbs.push(cb) }

  /** Every creature the world holds, in no order. */
  get creatures() { return this.list }

  nearby(x, z, r) { return this.list.filter((c) => !c.dying && Math.hypot(c.x - x, c.z - z) <= r) }

  /** Forget every creature, cell and removal, and the clock they were made against: the next update streams the roster afresh from the new time. */
  reset() {
    this.cells.clear()
    this.list.length = 0
    this.byId.clear()
    this.gone.clear()
    this.pins.clear()
    this.day = null
    this.hour = null
  }

  /** Every settled creature as { id, species, tier, level, x, z, state }, sorted by id. */
  dump() {
    return this.list.filter((c) => !c.dying).map((c) => ({ id: c.id, species: c.form, tier: c.tier, level: c.level, x: c.x, z: c.z, state: c.mode }))
      .sort((a, b) => (a.id < b.id ? -1 : 1))
  }

  /** The free creatures within `m` of (x, z) who could come to a fight there, nearest first: no guard leaves its post, no apex answers a skirmish, only an amphibious swimmer comes ashore. */
  strangers(x, z, m) {
    const dry = this.#ok(false, x, z)
    return this.list.filter((c) => c.mode !== 'engaged' && c.mode !== 'gone' && c.dying === null && !c.guard && c.corrupt === null && c.tier !== 'A' && (c.amphibious || c.swims !== dry) && Math.hypot(c.x - x, c.z - z) <= m)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || (a.id < b.id ? -1 : 1))
  }

  /** Hold a creature (or every id in the list) still and facing you: a fight has it. */
  freeze(ids) { for (const c of this.#some(ids)) { c.mode = 'engaged'; c.anim = 'alert'; c.animAt = this.now } }

  /** Hold a creature at a spot and heading (a fight's staging) until unpinned; its schedule resumes from where the day has it. `air` eases it to that height (null: the schedule's). */
  pin(id, x, z, heading, air = null) { this.#some(id); this.pins.set(id, { x, z, heading, air }) }

  /** Let go of a pin; the creature eases from its pinned height to its schedule's rather than jumping. */
  unpin(id) {
    this.pins.delete(id)
    const c = this.byId.get(id)
    if (c) c.settle = true
  }

  /** Let a held creature go back to its day, deaf to you for WILD.calmS. */
  release(ids) {
    for (const c of this.#some(ids)) if (c.mode === 'engaged') this.#calm(c)
  }

  #beat(c) {
    if (this.gone.has(c.id)) return
    this.gone.set(c.id, this.day * 24 + this.hour)
    if (this.onBeaten !== null) this.onBeaten(c)
  }

  /** Take a tamed or caught creature out for a day. */
  remove(ids) {
    for (const c of this.#some(ids)) {
      this.#beat(c)
      // Held where it is until culled: without a pin it would snap back to its schedule's spot to fade.
      this.pins.set(c.id, { x: c.x, z: c.z, heading: c.heading, air: null })
      c.mode = 'gone'
      c.anim = 'idle'
      c.animAt = this.now
      c.dying = this.now
    }
  }

  /** A fleeing creature scrambles off away from `from` ({x, z}), fast, and fades out WILD.boltS later. */
  bolt(ids, from) {
    for (const c of this.#some(ids)) {
      this.#beat(c)
      c.boltFrom = { x: from.x, z: from.z }
      this.#run(c)
    }
  }

  /** A beaten creature is knocked down where it stands, lies LIE_S, turns away from `from` as it gets up, and bolts. */
  fall(ids, from) {
    for (const c of this.#some(ids)) {
      const body = this.bodies[c.key]
      this.#beat(c)
      this.pins.set(c.id, { x: c.x, z: c.z, heading: c.heading, air: null })
      c.mode = 'down'
      c.boltFrom = { x: from.x, z: from.z }
      c.fellFacing = c.heading
      c.anim = pickClip(body, 'knockdown', hash(...c.seedKey, 0xd0)())
      c.animAt = this.now
      c.lieS = LIE_S
      c.oneShot = null
      c.dying = this.now + body.clips[c.anim].dur + LIE_S + WILD.boltS
    }
  }

  #run(c) {
    const s = this.#sched(c, this.now)
    this.pins.delete(c.id)
    c.off.x = c.x - s.x
    c.off.z = c.z - s.z
    c.mode = 'bolt'
    c.runV *= WILD.boltX
    c.anim = 'run'
    c.animAt = this.now
    c.oneShot = null
    c.dying = this.now + WILD.boltS
  }

  /** The looping clip a held creature is in (a fight's run, alert); a change restarts it. */
  pose(id, anim) {
    const c = this.byId.get(id)
    if (!c) throw new Error(`pose: no creature ${id}`)
    if (c.anim !== anim) { c.anim = anim; c.animAt = this.now }
  }

  /** One-shot clip on a creature (hit, attack), then back to what it was doing. */
  play(id, anim) {
    const c = this.byId.get(id)
    if (!c) throw new Error(`play: no creature ${id}`)
    c.oneShot = pickClip(this.bodies[c.key], anim, hash(...c.seedKey, Math.floor(this.now * 10))())
    c.oneShotAt = this.now
  }

  #some(ids) {
    return (Array.isArray(ids) ? ids : [ids]).map((id) => {
      const c = typeof id === 'string' ? this.byId.get(id) : id
      if (!c) throw new Error(`no creature ${id}`)
      return c
    })
  }

  /** Fill every cell round `you` at once: boot and gates, not frames. */
  warm(you, time) {
    this.update(you, time, 0, Infinity)
  }

  /** One step. `you` is { x, z, yaw, aloft? } (yaw the look direction as an x-z angle; `aloft` while she surveys from the air or stands in a safe disc: the wild streams and lives round her but nothing notices or engages her), `time` from timeOf(). */
  update(you, time, dt, budget = WILD.perFrame) {
    dt = Math.min(dt, 0.25)
    this.now = time.seconds
    const hourI = Math.floor(time.hour)
    for (const [id, at] of this.gone) if (time.day * 24 + hourI >= at + 24) this.gone.delete(id)
    const stale = time.day !== this.day || hourI !== this.hour
    this.day = time.day
    this.hour = hourI
    this.#stream(you, { day: time.day, hour: hourI }, stale, budget)
    this.#fights(you)
    for (const c of this.list) this.#step(c, you, dt)
    this.#cull(you)
    this.#senses(you)
  }

  // --- streaming -------------------------------------------------------------------------------------------------

  #stream(you, time, stale, budget) {
    const C = this.cell, R = this.radius
    const need = []
    for (let j = Math.floor((you.z - R) / C); j <= Math.floor((you.z + R) / C); j++) for (let i = Math.floor((you.x - R) / C); i <= Math.floor((you.x + R) / C); i++) {
      const dx = Math.max(i * C - you.x, 0, you.x - (i + 1) * C), dz = Math.max(j * C - you.z, 0, you.z - (j + 1) * C)
      if (Math.hypot(dx, dz) <= R) need.push({ i, j, d: Math.hypot(dx, dz) })
    }
    need.sort((a, b) => a.d - b.d)
    const keep = new Set(need.map((n) => `${n.i},${n.j}`))
    for (const [k, cell] of this.cells) if (!keep.has(k)) { for (const c of cell.members) if (c.mode !== 'engaged') c.dying = this.now; this.cells.delete(k) }
    let spent = 0
    for (const { i, j } of need) {
      const k = `${i},${j}`
      const cell = this.cells.get(k)
      if (cell && cell.day === time.day && cell.hour === time.hour) continue
      if (spent >= budget) continue
      spent++
      this.#fill(k, i, j, time, cell)
    }
  }

  #fill(k, i, j, time, cell) {
    const fresh = new Map()
    for (const g of this.groups(i, j, time)) for (const m of g.members) fresh.set(`${i},${j},${g.roll},${m.slot}`, { g, m })
    const members = []
    for (const old of cell?.members ?? []) {
      if (fresh.has(old.id)) {
        // Whether a guard beds down follows the hour for every client alike, whenever the creature was made.
        const { g, m } = fresh.get(old.id)
        old.rests = !!m.guard && !g.active
        if (old.mode === 'wander') old.resting = old.rests
        members.push(old)
        fresh.delete(old.id)
      } else if (old.mode !== 'engaged') old.dying = this.now
    }
    for (const [id, { g, m }] of fresh) {
      if (this.byId.has(id) || this.gone.has(id)) continue
      const c = this.#make(id, g, m, `${i},${j},${g.day},${g.regime}`)
      if (c) { members.push(c); this.list.push(c); this.byId.set(id, c) }
    }
    this.cells.set(k, { day: time.day, hour: time.hour, members })
  }

  #ok(swims, x, z) {
    const wl = this.waterLevel(x, z)
    const wet = wl !== null && wl > this.height(x, z)
    return swims ? wet : !wet && this.coastM(x, z) >= 0
  }

  /** Whether `c` can be at (x, z): an amphibious creature goes wherever a swimmer or a walker can. */
  #goes(c, x, z) { return c.amphibious ? this.#ok(true, x, z) || this.#ok(false, x, z) : this.#ok(c.swims, x, z) }

  /** Whether the water at (x, z) floats a body with `draft` m of it under the surface. */
  #afloat(draft, x, z) {
    const wl = this.waterLevel(x, z)
    return wl !== null && wl - this.height(x, z) > draft
  }

  /** The first point `fits(x, z)` holds of on rings out to the last dipR round (cx, cz), searched from the angle `a0`: { x, z } or null. */
  #ring(cx, cz, a0, fits, most = Infinity) {
    for (const r of WILD.dipR) {
      if (r > most) break
      for (let n = 0; n < 8; n++) {
        const x = cx + r * Math.cos(a0 + (n * Math.PI) / 4), z = cz + r * Math.sin(a0 + (n * Math.PI) / 4)
        if (fits(x, z)) return { x, z }
      }
    }
    return null
  }

  #make(id, g, m, group) {
    const key = m.form.toLowerCase()
    const body = this.bodies[key]
    if (!body) throw new Error(`wild-world: no roster body for ${m.form}`)
    const swims = SWIMS.has(g.family) || g.pool === true
    let hx = m.x, hz = m.z
    if (!this.#ok(swims, hx, hz)) { hx = g.x; hz = g.z }
    const banked = HABITATS[g.family].amphibious !== undefined, amphibious = swimShareOf(g.family, m.form) > 0
    // A group with amphibious forms lives together on the bank of its nearest water deep enough to swim in; a guard or blocker keeps its post.
    const pool = banked && !m.guard && !m.blocks ? this.#ring(g.x, g.z, 0, (x, z) => this.#afloat(DRAFT, x, z)) : null
    const den = (pool && this.#ring(pool.x, pool.z, 0, (x, z) => this.#ok(false, x, z))) ?? { x: g.x, z: g.z }
    hx += den.x - g.x; hz += den.z - g.z
    if (banked && !this.#ok(false, hx, hz)) {
      const bank = this.#ring(hx, hz, 0, (x, z) => this.#ok(false, x, z))
      if (bank) { hx = bank.x; hz = bank.z }
    }
    if (!this.#ok(swims, hx, hz)) return null
    const zone = this.corruptAt === null ? null : this.corruptAt(hx, hz)
    const reaction = zone === null && !m.blocks ? reactionOf(g.family, m.form) : 'stalk'
    const level = m.level
    const tierIndex = TIER_ORDER.indexOf(m.tier)
    const seedKey = [this.seed, ...id.split(',').map(Number)]
    const scale = levelScale(level) * (zone === null ? 1 : CLEARING.size) * (m.blocks ? BLOCKER_SCALE : 1)
    const size = body.sizeM * scale
    const H = HABITATS[g.family]
    const [gi, gj, gday] = group.split(',').map(Number), night = group.endsWith(',night')
    // Slow and steady when big, quick and restless when small, flighty when prey, deliberate when a hunter.
    const tempo = clamp(1.25 - 0.18 * Math.sqrt(size) - 0.05 * tierIndex + (reaction === 'flee' ? 0.15 : reaction === 'stalk' ? -0.1 : 0), 0.65, 1.4)
    // A family out of its tag's hour (a nocturnal one by day) is awake and watchful rather than grazing or dozing.
    const offTag = H.active !== (night ? 'night' : 'day')
    const beats = BEATS[H.diet].slice()
    if (offTag) { beats[1] += 0.2; beats[2] = beats[1] }
    else { beats[2] = beats[1] + (beats[2] - beats[1]) * clamp(1.6 - tempo, 0, 1.5) }
    const guard = !!m.guard
    return {
      id, key, group, room: g.room, roll: g.roll, share: g.share, family: g.family, form: m.form, tier: m.tier, level, danger: g.danger, reaction, swims, amphibious, draft: Math.min(DRAFT, 0.25 * size), corrupt: zone === null ? null : zone.id, scale, size,
      roadM: this.roadM(g.x, g.z), rewardMul: 1 + WILD.hunger * g.danger,
      resting: guard && !g.active, rests: guard && !g.active, guard, marked: !!m.blocks, home: { x: hx, z: hz }, seedKey, hid: hash(...seedKey, 0x11)() * 4294967296 | 0,
      herd: g.members.length > 1 && !guard, gseed: [this.seed, gi, gj, gday, night ? 1 : 0], anchor: den, beats, tempo,
      drinkP: H.diet === 'herb' ? 0.14 : 0.07, flies: 'fly' in body.clips, lands: 'fly' in body.clips && body.clips.walk.src !== 'fly', floats: body.plan === 'floater',
      leash: leashOf(size), restless: clamp((reaction === 'ignore' ? 0.35 : 0.7) * tempo, 0.1, 0.95),
      walkV: clamp((0.7 + 0.35 * Math.sqrt(size)) * (0.75 + 0.25 * tempo), 0.5, 1.7), runV: clamp(2.6 + 0.5 * tierIndex + 0.4 * Math.sqrt(size), 2.5, 6),
      sense: senseM(reaction, tierIndex), attackM: clamp(1.4 + 0.35 * size, 1.4, 4),
      threatM: clamp(1.4 + 0.35 * size, 1.4, 4) + clamp(16 + 2 * size, 17, 30), rushM: clamp(1.4 + 0.35 * size, 1.4, 4) + clamp(6 + 1.5 * size, 7, 14), phase: hash(...seedKey, 0x7a1c)() * 100, air: 0, calledAt: -1e9, from: null, settle: false, boltFrom: null,
      mode: 'wander', off: { x: 0, z: 0 }, x: hx, z: hz, y: 0, heading: hash(...seedKey, 0x4d)() * 2 * Math.PI, anim: 'idle', animAt: this.now,
      born: this.now, dying: null, oneShot: null, oneShotAt: 0, t: 0, sensed: false, seen: false, calmUntil: 0, epochK: null, wps: null, rejoin: null, px: hx, pz: hz,
      sch: { x: hx, z: hz, heading: 0, anim: 'idle', air: 0, rest: false },
    }
  }

  #cull(you) {
    for (let n = this.list.length - 1; n >= 0; n--) {
      const c = this.list[n]
      if (c.dying !== null && this.now - c.dying >= WILD.fade) {
        this.list.splice(n, 1)
        this.byId.delete(c.id)
        this.pins.delete(c.id)
        for (const cell of this.cells.values()) { const at = cell.members.indexOf(c); if (at >= 0) cell.members.splice(at, 1) }
      } else if (c.mode === 'engaged' && Math.hypot(c.x - you.x, c.z - you.z) > WILD.forget) this.#calm(c)
    }
  }

  // --- the wander schedule ------------------------------------------------------------------------------------------

  #wet(x, z) {
    const wl = this.waterLevel(x, z)
    return (wl !== null && wl > this.height(x, z)) || this.coastM(x, z) < 0
  }

  /** The dry ground beside the nearest water within drinkR of (hx, hz), found from the angle `a0`: { x, z, face } or null. */
  #shore(hx, hz, a0) {
    for (let n = 0; n < 8; n++) {
      const ang = a0 + (n * Math.PI) / 4, ca = Math.cos(ang), sa = Math.sin(ang)
      for (const r of WILD.drinkR) {
        if (!this.#wet(hx + r * ca, hz + r * sa)) continue
        for (let q = r - 2; q >= 0; q -= 2) if (this.#ok(false, hx + q * ca, hz + q * sa)) return { x: hx + q * ca, z: hz + q * sa, face: ang }
        return null
      }
    }
    return null
  }

  /** Epoch `k`'s waypoint: where, what it does on arrival (graze, look, rest, drink, stand, frolic in the water, or ground for a landing flyer) and the flyer's height. Pure in (c, k). */
  #waypoint(c, k) {
    const rand = hash(...c.seedKey, k, 0x3b)
    const roam = rand() < c.restless
    const dry = c.amphibious || !c.swims
    const roll = rand()
    const dir = rand() * 2 * Math.PI
    const [lo, hi] = c.flies ? AIR.flyer : c.floats ? AIR.floater : [0, 0]
    const wp = { x: c.home.x, z: c.home.z, kind: 'stand', graze: false, dir, h: lo + (hi - lo) * rand(), land: c.lands && rand() < 0.3, rs: 10 + 20 * rand(), lp: rand() * 2 * Math.PI, face: dir }
    wp.kind = c.flies ? (wp.land ? 'ground' : roll < 0.35 ? 'look' : 'stand') : roll < c.beats[0] ? 'graze' : roll < c.beats[1] ? 'look' : roll < c.beats[2] ? 'rest' : 'stand'
    // A herd moves as one: a drifting centre, each member roaming a few metres round it (or the group drinks).
    let cx = c.home.x, cz = c.home.z, reach = c.leash * (roam && wp.kind !== 'rest' ? 1 : 0.15)
    if (c.herd) {
      const r = hash(...c.gseed, k, 0xd1)
      const a = r() * 2 * Math.PI, d = WILD.driftM * Math.sqrt(r())
      cx = c.anchor.x + d * Math.cos(a)
      cz = c.anchor.z + d * Math.sin(a)
      reach = Math.min(reach, WILD.herdReach)
      if (dry && r() < c.drinkP) {
        const shore = this.#shore(cx, cz, r() * 2 * Math.PI)
        if (shore) { cx = shore.x; cz = shore.z; reach = Math.min(reach, 3); wp.kind = 'drink'; wp.face = shore.face }
      }
    } else if (dry && !c.flies && wp.kind !== 'rest' && hash(...c.seedKey, k, 0xd2)() < c.drinkP) {
      const shore = this.#shore(cx, cz, rand() * 2 * Math.PI)
      if (shore) { cx = shore.x; cz = shore.z; reach = Math.min(reach, 3); wp.kind = 'drink'; wp.face = shore.face }
    }
    if (c.amphibious && wp.kind !== 'drink' && wp.kind !== 'rest' && hash(...(c.herd ? c.gseed : c.seedKey), k, 0xd3)() < swimShareOf(c.family, c.form)) {
      const a0 = rand() * 2 * Math.PI, near = (WILD.walkShare * WILD.epoch * c.walkV) / 2, afloat = (x, z) => this.#afloat(c.draft, x, z)
      const dip = this.#ring(cx, cz, a0, afloat, near) ?? this.#ring(c.anchor.x, c.anchor.z, a0, afloat, near)
      if (dip) {
        wp.x = dip.x; wp.z = dip.z; wp.kind = 'stand'
        const all = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => (n * Math.PI) / 4)
        const eight = WILD.frolicR.find((q) => all.every((a) => this.#afloat(c.draft, dip.x + q * Math.cos(a), dip.z + q * Math.sin(a))))
        if (eight !== undefined && rand() < WILD.frolicP) { wp.kind = 'frolic'; wp.eight = eight }
        return wp
      }
    }
    for (let n = 0; n < 6; n++) {
      const a = rand() * 2 * Math.PI, r = reach * Math.sqrt(rand())
      const x = cx + r * Math.cos(a), z = cz + r * Math.sin(a)
      if (this.#ok(!dry, x, z)) { wp.x = x; wp.z = z; return wp }
    }
    wp.kind = wp.kind === 'drink' || wp.kind === 'rest' ? 'stand' : wp.kind
    return wp
  }

  /** Where the schedule has `c` at `t`, in `c.sch`: { x, z, heading, anim, air, rest }. Pure in (c, t). */
  #sched(c, t) {
    const s = c.sch
    if (c.resting) {
      s.x = c.home.x; s.z = c.home.z; s.heading = c.heading; s.anim = 'sleep'; s.air = 0; s.rest = true
      return s
    }
    const E = WILD.epoch, k = Math.floor((t + c.phase) / E)
    if (c.epochK !== k) {
      c.wps = { a: c.epochK === k - 1 ? c.wps.b : this.#waypoint(c, k - 1), b: this.#waypoint(c, k) }
      c.epochK = k
    }
    const { a, b } = c.wps
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz)
    const aloft = c.flies || c.floats
    // A flyer's trip is also its climb or descent: a metre takes about a second.
    const dh = aloft ? Math.abs((b.land ? 0 : b.h) - (a.land ? 0 : a.h)) : 0
    const walkS = Math.min(WILD.walkShare * E, Math.max(d / c.walkV, dh))
    const into = t + c.phase - k * E
    const u = walkS > 0 ? Math.min(1, into / walkS) : 1
    const heading = d > 0.3 ? Math.atan2(dz, dx) : b.dir
    const bob = aloft ? 0.1 * Math.sin(t * 2 + c.phase) : 0
    s.x = a.x + dx * u; s.z = a.z + dz * u; s.heading = heading; s.rest = false
    if ((d > 0.3 || dh > 0.05) && u < 1) {
      s.anim = 'walk'
      s.air = 0
      if (aloft) {
        // Cruise height eases between the two perches; a landing flyer comes down over the last seconds, a taking-off one climbs over the first.
        let h = a.h + (b.h - a.h) * smooth(u) + bob
        if (a.land) h *= smooth(into / Math.min(2.2, walkS * 0.5))
        if (b.land) h *= smooth((walkS - into) / Math.min(2.5, walkS * 0.5))
        s.air = h
      }
      return s
    }
    const at = into - walkS, len = E - walkS
    s.anim = 'idle'
    s.air = b.land ? 0 : b.h + bob
    if (c.flies && b.land) {
      // On the ground: 4 s beats of a hop (a flap-hop to a spot within HOP_M), a peck, or a stand; eased in from the landing and out to the takeoff.
      const J = Math.min(Math.floor(at / 4), 6)
      let px = 0, pz = 0
      for (let j = 0; j < J; j++) if (hf(c.hid, k, j, 3) < 0.5) { const r = HOP_M * hf(c.hid, k, j, 2), g = hf(c.hid, k, j, 1) * 2 * Math.PI; px = r * Math.cos(g); pz = r * Math.sin(g) }
      const f = at - J * 4, env = smooth(at / 3) * smooth((len - at) / 3)
      s.air = 0
      if (hf(c.hid, k, J, 3) < 0.5) {
        const r = HOP_M * hf(c.hid, k, J, 2), g = hf(c.hid, k, J, 1) * 2 * Math.PI
        const qx = r * Math.cos(g), qz = r * Math.sin(g), v = Math.min(1, f / 0.9)
        if (v < 1) { s.anim = 'walk'; s.air = 0.25 * Math.sin(Math.PI * v); s.heading = Math.atan2(qz - pz, qx - px) }
        else s.anim = hf(c.hid, k, J, 4) < 0.5 ? 'graze' : 'idle'
        px += (qx - px) * v; pz += (qz - pz) * v
      } else s.anim = hf(c.hid, k, J, 4) < 0.5 ? 'graze' : 'idle'
      s.x += px * env; s.z += pz * env; s.air *= env
      return s
    }
    switch (b.kind) {
      case 'graze': s.anim = 'graze'; break
      case 'frolic': {
        // Whole figures of eight, setting off the way it arrived and ending where it began; it floats if it has no time for one.
        const laps = Math.floor((len * c.walkV) / (6.1 * b.eight))
        if (laps === 0) break
        const w = (2 * Math.PI * laps) / len, q = w * at
        const turn = heading - Math.PI / 4, ex = b.eight * Math.sin(q), ez = ex * Math.cos(q)
        s.x += ex * Math.cos(turn) - ez * Math.sin(turn)
        s.z += ex * Math.sin(turn) + ez * Math.cos(turn)
        s.heading = turn + Math.atan2(Math.cos(2 * q), Math.cos(q))
        s.anim = 'walk'
        break
      }
      case 'drink': s.anim = 'graze'; s.heading = b.face; break
      case 'look': s.anim = 'alert'; s.heading = heading + 1.4 * Math.sin((2 * Math.PI * at) / 7 + b.lp); break
      case 'rest':
        s.rest = at < Math.min(b.rs, len - 1)
        s.anim = s.rest ? 'sleep' : 'idle'
        break
    }
    return s
  }

  // --- interrupts: leaving the schedule and rejoining it ---------------------------------------------------------------

  /**
   * The creatures this client has pulled off the schedule, as records another client can adopt with applyInterrupt:
   * { id, x, z, heading, mode, ox, oz, dur, releasedAt }. (ox, oz) is the offset from where the schedule has it at
   * `releasedAt`, easing to zero over `dur` s along the schedule; `releasedAt` is null while it is still held off it
   * (the receiver starts the ease on arrival).
   */
  interrupts() {
    const out = []
    for (const c of this.list) {
      if (c.dying !== null || c.mode === 'gone' || c.id.startsWith('lp:')) continue
      if (c.rejoin !== null) out.push({ id: c.id, x: c.x, z: c.z, heading: c.heading, mode: 'wander', ox: c.rejoin.ox, oz: c.rejoin.oz, dur: c.rejoin.dur, releasedAt: c.rejoin.at })
      else if (c.mode !== 'wander' || Math.hypot(c.off.x, c.off.z) > 0.05) out.push({ id: c.id, x: c.x, z: c.z, heading: c.heading, mode: c.mode, ox: c.off.x, oz: c.off.z, dur: this.#easeS(Math.hypot(c.off.x, c.off.z), c), releasedAt: null })
    }
    return out
  }

  /** Adopt another client's record of `rec.id`: it eases back to the schedule exactly as it does there. Throws on a creature this client does not hold. */
  applyInterrupt(rec) {
    const c = this.byId.get(rec.id)
    if (!c) throw new Error(`applyInterrupt: no creature ${rec.id}`)
    if (c.mode !== 'wander') return
    c.rejoin = { ox: rec.ox, oz: rec.oz, at: rec.releasedAt === null ? this.now : rec.releasedAt, dur: rec.dur }
    c.calmUntil = Math.max(c.calmUntil, c.rejoin.at + WILD.calmS)
  }

  #easeS(len, c) { return clamp(len / (0.5 * c.walkV), 10, 30) }

  /** Start the ease from the creature's present offset (a creature further than WILD.snapM from its schedule is simply put back). */
  #rejoin(c) {
    const len = Math.hypot(c.off.x, c.off.z)
    if (len > 0.05 && len < WILD.snapM) c.rejoin = { ox: c.off.x, oz: c.off.z, at: this.now, dur: this.#easeS(len, c) }
    else { c.rejoin = null; c.off.x = c.off.z = 0 }
  }

  // --- behaviour ----------------------------------------------------------------------------------------------------

  /** Refresh `fx` from the engaged creatures: the fights this client holds, its own and a peer's (net.js freezes and pins a watched fight's foes). */
  #fights(you) {
    const fx = this.fx
    fx.length = 0
    for (const c of this.list) if (c.mode === 'engaged' && c.dying === null) fx.push(c.x, c.z)
    this.youFight = false
    for (let i = 0; i < fx.length; i += 2) if (Math.hypot(you.x - fx[i], you.z - fx[i + 1]) < WILD.fightM) this.youFight = true
  }

  /** Index into `fx` of the nearest fight whose circle (fightM plus `size`) holds (x, z), else -1. */
  #circle(x, z, size) {
    const fx = this.fx
    let at = -1, best = WILD.fightM + size
    for (let i = 0; i < fx.length; i += 2) {
      const d = Math.hypot(x - fx[i], z - fx[i + 1])
      if (d < best) { best = d; at = i }
    }
    return at
  }

  #step(c, you, dt) {
    const s = this.#sched(c, this.now)
    const reaction = c.reaction === 'flee' && you.top - c.level > STANDS_ABOVE ? 'stalk' : c.reaction
    const face = (x, z) => { c.heading = Math.atan2(z - c.z, x - c.x) }
    // Moves c by v*dt toward (tx, tz) in the world, however far the schedule has drifted from it meanwhile.
    const move = (tx, tz, v) => {
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz)
      if (d < 1e-6) return
      const step = Math.min(d, v * dt)
      const nx = c.x + (dx / d) * step, nz = c.z + (dz / d) * step
      if (this.#goes(c, nx, nz)) { c.off.x = nx - s.x; c.off.z = nz - s.z }
    }
    const anim = (name) => { if (c.anim !== name) { c.anim = name; c.animAt = this.now } }
    c.t += dt
    const d = Math.hypot(you.x - c.x, you.z - c.z)
    const fights = this.fx.length > 0
    // Nobody outside a fight notices anyone in it, and whatever was stalking, fleeing or charging stands down.
    const abroad = this.roomAt !== null && this.roomAt(you.x, you.z) !== c.room
    const hushed = you.aloft === true || abroad || (fights && (this.youFight || this.#circle(c.x, c.z, c.size) >= 0))
    if (hushed && REACTING.has(c.mode)) this.#calm(c)

    if (c.mode === 'gone' || c.mode === 'engaged') {
      if (c.mode === 'engaged' && !this.pins.has(c.id)) face(you.x, you.z)
    } else if (c.mode === 'down') {
      const { dur, lies } = this.bodies[c.key].clips[c.anim], up = (this.now - c.animAt - lies - LIE_S) / (dur - lies)
      if (up >= 1) this.#run(c)
      else if (up > 0) {
        const turn = Math.atan2(c.z - c.boltFrom.z, c.x - c.boltFrom.x) - c.fellFacing
        this.pins.get(c.id).heading = c.fellFacing + Math.atan2(Math.sin(turn), Math.cos(turn)) * up
      }
    } else if (c.mode === 'bolt') {
      // Straight away from her, veering round water or the coast while that still takes it further off.
      const away = Math.atan2(c.z - c.boltFrom.z, c.x - c.boltFrom.x), r = c.runV * dt
      const veer = BOLT_VEER.find((v) => this.#goes(c, c.x + r * Math.cos(away + v), c.z + r * Math.sin(away + v)))
      if (veer !== undefined) {
        c.heading = away + veer
        move(c.x + 10 * Math.cos(c.heading), c.z + 10 * Math.sin(c.heading), c.runV)
      }
      anim('run')
    } else if (c.mode === 'wander') {
      const out = fights ? this.#circle(c.x, c.z, c.size) : -1
      if (out >= 0) {
        // Inside a fight's circle: walk out, calmly.
        const ax = c.x - this.fx[out], az = c.z - this.fx[out + 1]
        c.heading = Math.atan2(az, ax)
        c.rejoin = null
        move(c.x + ax, c.z + az, c.walkV)
        anim('walk')
      } else {
        if (c.rejoin === null && Math.hypot(c.off.x, c.off.z) > 0.05) this.#rejoin(c)
        let held = false
        if (c.rejoin !== null) {
          const r = c.rejoin, e = 1 - smooth((this.now - r.at) / r.dur)
          if (fights && this.#circle(s.x + r.ox * e, s.z + r.oz * e, c.size) >= 0) {
            // Easing back would take it into a fight's circle: it stands where it is.
            c.off.x = c.x - s.x
            c.off.z = c.z - s.z
            c.rejoin = null
            held = true
            anim('idle')
          } else {
            c.off.x = r.ox * e
            c.off.z = r.oz * e
            if (e === 0) c.rejoin = null
          }
        }
        if (!held) {
          // Eased back along its schedule: it walks whenever the catch-up or the schedule moves it.
          const vx = (s.x + c.off.x - c.px) / dt, vz = (s.z + c.off.z - c.pz) / dt
          if (c.rejoin !== null && vx * vx + vz * vz > 0.04) { c.heading = Math.atan2(vz, vx); anim('walk') }
          else { c.heading = s.heading; anim(s.anim) }
        }
      }
      if (this.now >= c.calmUntil && !hushed) {
        const sense = c.resting || reaction === 'ignore' ? STARTLE_M : s.rest ? Math.max(STARTLE_M, c.sense * WILD.restSense) : c.sense
        if (notices({ x: c.x, z: c.z, heading: c.heading }, you, sense, reaction === 'flee')) this.#alarm(c, d)
      }
    } else if (c.mode === 'alert') {
      face(you.x, you.z)
      anim('alert')
      if (c.t >= c.alertFor) this.#to(c, reaction === 'flee' ? 'back' : reaction === 'stalk' ? 'stalk' : reaction === 'ignore' ? 'hunt' : 'hold')
    } else if (c.mode === 'hold') {
      face(you.x, you.z)
      anim('alert')
      if (d < c.sense * WILD.holdAt[reaction]) this.#to(c, 'hunt')
      else if (d > c.sense * WILD.giveUp || c.t > 20) this.#calm(c)
    } else if (c.mode === 'stalk') {
      face(you.x, you.z)
      anim('walk')
      if (d <= c.rushM) this.#to(c, 'hunt')
      else {
        move(you.x, you.z, c.walkV * WILD.stalkV)
        if (d > c.sense * WILD.giveUp || c.t > WILD.stalkMaxS) this.#calm(c)
      }
    } else if (c.mode === 'hunt') {
      face(you.x, you.z)
      anim('run')
      if (d <= (c.swims && !c.amphibious ? c.attackM + WILD.shoreReach : c.attackM) && c.dying === null) this.#strike(c, you)
      else if (c.from === 'back' && d > c.threatM * 2) this.#to(c, 'back')
      else {
        move(you.x, you.z, c.runV)
        if (d > c.sense * WILD.giveUp || c.t > WILD.huntMaxS) this.#calm(c)
      }
    } else if (c.mode === 'back') {
      // Prey backs away slowly, facing you, and charges only once you are inside its threat radius.
      face(you.x, you.z)
      anim('walk')
      if (d <= c.threatM) this.#to(c, 'hunt')
      else {
        move(2 * c.x - you.x, 2 * c.z - you.z, c.walkV * WILD.backV)
        if (d > c.sense * WILD.backCalm || c.t > WILD.backMaxS) this.#calm(c)
      }
    }

    const pin = this.pins.get(c.id)
    if (pin) {
      c.x = pin.x
      c.z = pin.z
      c.heading = pin.heading
    } else {
      c.x = s.x + c.off.x
      c.z = s.z + c.off.z
    }
    c.px = c.x
    c.pz = c.z
    const ground = this.height(c.x, c.z)
    if (c.amphibious) c.swims = this.#afloat(c.draft, c.x, c.z)
    if (c.swims) {
      const wl = this.waterLevel(c.x, c.z)
      c.y = Math.max(ground + 0.05, (wl ?? ground) - c.draft)
    } else {
      // A pinned height, a fall, a bolt or the first beats after a pin is let go are eased toward, so a flyer rises, lands
      // or falls rather than jumping. A bolting flyer takes off; one that cannot fly runs on the ground.
      const pinned = pin && pin.air !== null
      const eased = c.mode === 'gone' || c.mode === 'down' || c.mode === 'bolt' || pinned || c.settle
      const want = c.resting || c.mode === 'gone' || c.mode === 'down' ? 0 : c.mode === 'bolt' ? (c.flies ? Math.max(s.air, 2.5) : 0) : pinned ? pin.air : s.air
      if (eased) easeAir(c, want, dt)
      else c.air = want
      if (c.settle && !pin && Math.abs(c.air - want) < 0.02) c.settle = false
      c.y = ground + c.air
    }
    if (c.oneShot && this.now - c.oneShotAt >= this.bodies[c.key].clips[c.oneShot].dur) c.oneShot = null
  }

  /** A stolen egg's Hunt: the nearest awake creature of `family` within `reachM` of (x, z), and its group within 30 m, set on her at once. Returns how many turned. */
  provoke(x, z, family, reachM) {
    let lead = null, best = reachM
    for (const c of this.list) {
      const d = Math.hypot(c.x - x, c.z - z)
      if (c.family === family && c.mode === 'wander' && !c.dying && d < best) { best = d; lead = c }
    }
    if (lead === null) return 0
    let n = 0
    for (const o of this.list) {
      if (o.mode !== 'wander' || o.dying || o.group !== lead.group || Math.hypot(o.x - lead.x, o.z - lead.z) > 30) continue
      o.resting = false
      this.#to(o, 'hunt')
      n++
    }
    return n
  }

  #to(c, mode) { c.from = c.mode; c.mode = mode; c.t = 0; c.rejoin = null }

  #calm(c) {
    this.pins.delete(c.id)
    const s = this.#sched(c, this.now)
    c.off.x = c.x - s.x
    c.off.z = c.z - s.z
    this.#rejoin(c)
    c.mode = 'wander'
    c.resting = c.rests
    c.t = 0
    c.calmUntil = this.now + WILD.calmS
  }

  /** Noticed at `dist`: this one calls (if its kind does) and its group (within 30 m) turns, each after its own beat. */
  #alarm(c, dist) {
    for (const o of this.list) {
      if (o.mode !== 'wander' || o.group !== c.group || (o !== c && Math.hypot(o.x - c.x, o.z - c.z) > 30)) continue
      this.#to(o, 'alert')
      const r = hash(...o.seedKey, 0xa1)()
      const [lo, hi] = o.reaction === 'stalk' ? WILD.holdS : WILD.alert
      o.alertFor = (o.reaction === 'display' ? WILD.displayS : lo + (hi - lo) * r) * (o === c ? 1 : 1.2)
      o.resting = false
    }
    if (CALLS.has(c.reaction) && this.now - c.calledAt >= WILD.callGapS) {
      c.calledAt = this.now
      for (const cb of this.senseCbs) cb({ kind: 'call', id: c.id, reaction: c.reaction, dist })
    }
  }

  #strike(c, you) {
    const lead = { id: c.id, family: c.family, x: c.x, z: c.z, corrupt: c.corrupt !== null }
    // Its own group only: a dense room puts other groups of the family in earshot, and a lone hatchling would arrive with strangers.
    const near = this.list.filter((o) => o.group === c.group && o.mode !== 'engaged' && o.mode !== 'gone' && !o.dying)
    const pack = packFor(lead, near, you).map((p) => this.byId.get(p.id))
    for (const p of pack) { p.mode = 'engaged'; p.anim = p === c ? pickClip(this.bodies[p.key], 'attack', hash(...p.seedKey, 0xa7)()) : 'alert'; p.animAt = this.now; this.fx.push(p.x, p.z) }
    this.youFight = true
    const event = {
      id: c.id, family: c.family, form: c.form, tier: c.tier, level: c.level, danger: c.danger, roadM: c.roadM,
      rewardMul: c.rewardMul, reaction: c.reaction, x: c.x, z: c.z, corrupt: c.corrupt,
      pack: pack.map((p) => ({ id: p.id, form: p.form, tier: p.tier, level: p.level, corrupt: p.corrupt !== null })),
    }
    for (const cb of this.encounterCbs) cb(event)
  }

  // --- what she can sense without having met it -------------------------------------------------------------------------

  #senses(you) {
    if (!this.senseCbs.length) return
    const fx = Math.cos(you.yaw), fz = Math.sin(you.yaw)
    for (const c of this.list) {
      if (c.dying !== null || c.mode === 'gone') continue
      const dx = c.x - you.x, dz = c.z - you.z, d = Math.hypot(dx, dz)
      if (!c.sensed && d <= WILD.rustleM) {
        c.sensed = true
        const bearing = Math.atan2(dz, dx) - you.yaw
        for (const cb of this.senseCbs) cb({ kind: 'rustle', id: c.id, dist: d, bearing: Math.atan2(Math.sin(bearing), Math.cos(bearing)) })
      }
      if (!c.seen && d <= WILD.seenM && d > 0 && (fx * dx + fz * dz) / d >= WILD.seenCone) {
        c.seen = true
        for (const cb of this.senseCbs) cb({ kind: 'seen', id: c.id, form: c.form, tier: c.tier, level: c.level, dist: d })
      }
    }
  }
}
