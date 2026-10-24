// The wild roster on the ground (design/pocket/wildlife/renderer.md): streams spawn.js's groups around a player, walks
// each creature on a schedule that is a pure function of the shared clock, and runs the awareness that turns a stalker
// into an encounter. Headless; src/v2/render/wild-creatures.js only draws what this holds.
//
// Netplay: ids, species, levels and the scheduled position are functions of (seed, day, hour, cell) and the room's
// `seconds`, never of local time or Math.random. Engagement (`off`, `mode`) is local to the client that provoked it.

import { mulberry32 } from '../sim/mathx.js'
import { cellGroup, SPAWN } from './spawn.js'
import { HABITATS, TIER_ORDER, WATER, reactionOf } from './habitat.js'
import { CLEARING, zoneLevel } from './clearing.js'
import { levelScale } from './stats.js'
import { STARTLE_M, notices, packFor, senseM } from './encounter.js'

export const WILD = {
  radius: 220, // groups live this far round the player
  perFrame: 4, // cells asked per update, past the first warm()
  epoch: 28, // wander epoch, seconds
  walkShare: 0.85, // longest walk, of an epoch
  fade: 1.2, // seconds to scale in or out
  alert: [0.7, 1.4], // seconds from noticing to acting; a display holds `displayS`
  displayS: 1.8,
  holdAt: { defend: 0.55, display: 0.6 }, // of its sense, how close you must come before a holder charges
  giveUp: 2, // a hunter quits past this many senses
  huntMaxS: 25,
  fleeMaxS: 14,
  cornerS: 5, // a runner still within `cornerM` after this long turns on you
  cornerM: 4,
  calmS: 25, // after release, no notice for this long
  rustleM: 40,
  seenM: 50,
  seenCone: 0.96, // cos of the half angle you look within to have seen it
  forget: 300, // an engaged creature this far off resets to its schedule
  hunger: 1.5, // reward multiplier per unit of danger
}

const PLAN_LIFT = { flyer: 3.5, floater: 1.6 }
// Families whose every ground is water stay in it (spawn.js `swims`).
const SWIMS = new Set(Object.entries(HABITATS).filter(([, H]) => H.ground.every((g) => WATER.includes(g))).map(([f]) => f))

const hash = (...k) => {
  let h = 0x811c9dc5
  for (const v of k) h = Math.imul(h ^ (v | 0), 0x01000193) ^ (h >>> 13)
  return mulberry32(h >>> 0)
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

/** How far a creature of `size` metres (roster sizeM times its level and corruption scale) wanders from its home. */
export const leashOf = (size) => clamp(3 + 2.2 * Math.sqrt(size), 4, 12)

/** `{ day, hour, seconds }` from a WorldClock reading. */
export const timeOf = (clock) => {
  const day = Math.floor(clock.elapsed / 24)
  return { day, hour: clock.elapsed - day * 24, seconds: clock.seconds }
}

/**
 * `bodies` is roster.json's `forms`, keyed by lowercase form: { plan, sizeM, speeds }. `site`, `roadM`, `coastM`,
 * `height` and `waterLevel` are the island's queries (see siteQuery); `waterLevel` is null off the lakes.
 */
export class WildWorld {
  constructor({ seed, site, roadM, coastM, height, waterLevel, bodies, radius = WILD.radius }) {
    Object.assign(this, { seed, site, roadM, coastM, height, waterLevel, bodies, radius })
    this.cells = new Map()
    this.list = []
    this.byId = new Map()
    this.encounterCbs = []
    this.senseCbs = []
    this.day = null
    this.hour = null
    this.now = 0
    this.gone = new Set() // ids removed this roll day or the last; the cell refill must not remake them
    this.pins = new Map() // id -> { x, z, heading } held there instead of the schedule
    this.corruptAt = null // (x, z) -> { id, step } inside an uncleared corruption zone, else null: its creatures are fiercer, hostile and untameable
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

  /** Hold a creature (or every id in the list) still and facing you: a fight has it. */
  freeze(ids) { for (const c of this.#some(ids)) { c.mode = 'engaged'; c.anim = 'alert'; c.animAt = this.now } }

  /** Hold a creature at a spot and heading (a fight's staging) until unpinned; its schedule resumes from where the day has it. */
  pin(id, x, z, heading) { this.#some(id); this.pins.set(id, { x, z, heading }) }

  unpin(id) { this.pins.delete(id) }

  /** Let a held creature go back to its day, deaf to you for WILD.calmS. */
  release(ids) {
    for (const c of this.#some(ids)) if (c.mode === 'engaged') this.#calm(c)
  }

  /** Take a fainted, tamed or caught creature out for the rest of its day; `faint` plays the clip first. */
  remove(ids, { faint = true } = {}) {
    for (const c of this.#some(ids)) {
      this.gone.add(c.id)
      this.pins.delete(c.id)
      c.mode = 'gone'
      c.anim = faint ? 'faint' : 'idle'
      c.animAt = this.now
      c.dying = this.now + (faint ? this.bodies[c.key].clips.faint.dur : 0)
    }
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
    c.oneShot = anim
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

  /** One step. `you` is { x, z, yaw } (yaw the look direction as an x-z angle), `time` from timeOf(). */
  update(you, time, dt, budget = WILD.perFrame) {
    dt = Math.min(dt, 0.25)
    this.now = time.seconds
    const hourI = Math.floor(time.hour)
    for (const id of this.gone) if (Number(id.split(',')[2]) < time.day - 1) this.gone.delete(id)
    const stale = time.day !== this.day || hourI !== this.hour
    this.day = time.day
    this.hour = hourI
    this.#stream(you, { day: time.day, hour: hourI }, stale, budget)
    for (const c of this.list) this.#step(c, you, dt)
    this.#cull(you)
    this.#senses(you)
  }

  // --- streaming -------------------------------------------------------------------------------------------------

  #stream(you, time, stale, budget) {
    const C = SPAWN.cell, R = this.radius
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
    const g = cellGroup(this.seed, this.site, i, j, time)
    const fresh = new Map()
    if (g) g.members.forEach((m) => fresh.set(`${i},${j},${g.day},${m.slot}`, m))
    const members = []
    for (const old of cell?.members ?? []) {
      if (fresh.has(old.id)) {
        // Whether it beds down follows the hour for every client alike, whenever the creature was made.
        old.rests = !g.active
        if (old.mode === 'wander') old.resting = old.rests
        members.push(old)
        fresh.delete(old.id)
      } else if (old.mode !== 'engaged') old.dying = this.now
    }
    for (const [id, m] of fresh) {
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

  #make(id, g, m, group) {
    const key = m.form.toLowerCase()
    const body = this.bodies[key]
    if (!body) throw new Error(`wild-world: no roster body for ${m.form}`)
    const swims = SWIMS.has(g.family)
    let hx = m.x, hz = m.z
    if (!this.#ok(swims, hx, hz)) { hx = g.x; hz = g.z }
    if (!this.#ok(swims, hx, hz)) return null
    const zone = this.corruptAt === null ? null : this.corruptAt(hx, hz)
    const reaction = zone === null ? reactionOf(g.family, m.form) : 'stalk'
    const level = zone === null ? m.level : zoneLevel(m.baseLevel, zone.step)
    const tierIndex = TIER_ORDER.indexOf(m.tier)
    const seedKey = [this.seed, ...id.split(',').map(Number)]
    const scale = levelScale(level) * (zone === null ? 1 : CLEARING.size)
    const size = body.sizeM * scale
    return {
      id, key, group, family: g.family, form: m.form, tier: m.tier, level, danger: g.danger, reaction, swims, corrupt: zone === null ? null : zone.id, scale,
      roadM: this.roadM(g.x, g.z), rewardMul: 1 + WILD.hunger * g.danger,
      resting: !g.active, rests: !g.active, home: { x: hx, z: hz }, seedKey,
      leash: leashOf(size), restless: reaction === 'ignore' ? 0.35 : 0.7,
      walkV: clamp(0.7 + 0.35 * Math.sqrt(size), 0.5, 1.6), runV: clamp(2.6 + 0.5 * tierIndex + 0.4 * Math.sqrt(size), 2.5, 6),
      sense: senseM(reaction, tierIndex), attackM: clamp(1.4 + 0.35 * size, 1.4, 4),
      lift: PLAN_LIFT[body.plan] ?? 0, phase: hash(...seedKey, 0x7a1c)() * 100,
      mode: 'wander', off: { x: 0, z: 0 }, x: hx, z: hz, y: 0, heading: hash(...seedKey, 0x4d)() * 2 * Math.PI, anim: 'idle', animAt: this.now,
      born: this.now, dying: null, oneShot: null, oneShotAt: 0, t: 0, sensed: false, seen: false, calmUntil: 0, epochK: null, wps: null,
    }
  }

  #cull(you) {
    for (let n = this.list.length - 1; n >= 0; n--) {
      const c = this.list[n]
      if (c.dying !== null && this.now - c.dying >= WILD.fade) {
        this.list.splice(n, 1)
        this.byId.delete(c.id)
        for (const cell of this.cells.values()) { const at = cell.members.indexOf(c); if (at >= 0) cell.members.splice(at, 1) }
      } else if (c.mode === 'engaged' && Math.hypot(c.x - you.x, c.z - you.z) > WILD.forget) this.#calm(c)
    }
  }

  // --- the wander schedule ------------------------------------------------------------------------------------------

  #waypoint(c, k) {
    const rand = hash(...c.seedKey, k, 0x3b)
    const reach = c.leash * (rand() < c.restless ? 1 : 0.15)
    for (let n = 0; n < 6; n++) {
      const a = rand() * 2 * Math.PI, r = reach * Math.sqrt(rand())
      const x = c.home.x + r * Math.cos(a), z = c.home.z + r * Math.sin(a)
      if (this.#ok(c.swims, x, z)) return { x, z, graze: hash(...c.seedKey, k, 0x9e)() < 0.3 }
    }
    return { x: c.home.x, z: c.home.z, graze: false }
  }

  /** Where the schedule has `c` at `t`: { x, z, heading, walking, graze }. Pure in (c, t). */
  #sched(c, t) {
    if (c.resting) return { x: c.home.x, z: c.home.z, heading: c.heading, walking: false, graze: false }
    const E = WILD.epoch, k = Math.floor((t + c.phase) / E)
    if (c.epochK !== k) {
      c.wps = { a: c.epochK === k - 1 ? c.wps.b : this.#waypoint(c, k - 1), b: this.#waypoint(c, k) }
      c.epochK = k
    }
    const { a, b } = c.wps
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz)
    const walkS = Math.min(WILD.walkShare * E, d / c.walkV)
    const into = t + c.phase - k * E
    const u = walkS > 0 ? Math.min(1, into / walkS) : 1
    const heading = d > 0.3 ? Math.atan2(dz, dx) : c.heading
    return { x: a.x + dx * u, z: a.z + dz * u, heading, walking: d > 0.3 && u < 1, graze: u >= 1 && b.graze }
  }

  // --- behaviour ----------------------------------------------------------------------------------------------------

  #step(c, you, dt) {
    const s = this.#sched(c, this.now)
    const reaction = c.reaction
    const toYou = () => Math.hypot(you.x - c.x, you.z - c.z)
    const face = (x, z) => { c.heading = Math.atan2(z - c.z, x - c.x) }
    const move = (tx, tz, v) => {
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz)
      if (d < 1e-6) return
      const step = Math.min(d, v * dt)
      const nx = c.off.x + (dx / d) * step, nz = c.off.z + (dz / d) * step
      if (this.#ok(c.swims, s.x + nx, s.z + nz)) { c.off.x = nx; c.off.z = nz }
    }
    const anim = (name) => { if (c.anim !== name) { c.anim = name; c.animAt = this.now } }
    c.t += dt
    const d = toYou()

    if (c.mode === 'gone' || c.mode === 'engaged') {
      if (c.mode === 'engaged' && !this.pins.has(c.id)) face(you.x, you.z)
    } else if (c.mode === 'wander') {
      const offLen = Math.hypot(c.off.x, c.off.z)
      if (offLen > 0.05) {
        const step = Math.min(offLen, c.walkV * 1.5 * dt)
        c.heading = Math.atan2(-c.off.z, -c.off.x)
        c.off.x -= (c.off.x / offLen) * step
        c.off.z -= (c.off.z / offLen) * step
        anim('walk')
      } else {
        c.off.x = c.off.z = 0
        c.heading = s.heading
        anim(c.resting ? 'sleep' : s.walking ? 'walk' : s.graze ? 'graze' : 'idle')
      }
      if (this.now >= c.calmUntil) {
        const sense = c.resting ? STARTLE_M : reaction === 'ignore' ? STARTLE_M : c.sense
        if (notices({ x: c.x, z: c.z, heading: c.heading }, you, sense)) this.#alarm(c)
      }
    } else if (c.mode === 'alert') {
      face(you.x, you.z)
      anim('alert')
      if (c.t >= c.alertFor) {
        if (reaction === 'flee') this.#to(c, 'flee')
        else if (reaction === 'stalk' || reaction === 'ignore') this.#to(c, 'hunt')
        else this.#to(c, 'hold')
      }
    } else if (c.mode === 'hold') {
      face(you.x, you.z)
      anim('alert')
      if (d < c.sense * WILD.holdAt[reaction]) this.#to(c, 'hunt')
      else if (d > c.sense * WILD.giveUp || c.t > 20) this.#calm(c)
    } else if (c.mode === 'hunt') {
      face(you.x, you.z)
      anim('run')
      if (d <= c.attackM) this.#strike(c, you)
      else {
        move(you.x, you.z, c.runV)
        if (d > c.sense * WILD.giveUp || c.t > WILD.huntMaxS) this.#calm(c)
      }
    } else if (c.mode === 'flee') {
      c.heading = Math.atan2(c.z - you.z, c.x - you.x)
      anim('run')
      move(c.x + Math.cos(c.heading) * 10, c.z + Math.sin(c.heading) * 10, c.runV)
      if (c.t > WILD.cornerS && d < WILD.cornerM) this.#to(c, 'hunt')
      else if (d > c.sense * 1.7 || c.t > WILD.fleeMaxS) this.#calm(c)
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
    const ground = this.height(c.x, c.z)
    if (c.swims) {
      const wl = this.waterLevel(c.x, c.z)
      c.y = Math.max(ground + 0.05, (wl ?? ground) - Math.min(0.4, 0.25 * this.bodies[c.key].sizeM * c.scale))
    } else c.y = ground + c.lift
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

  #to(c, mode) { c.mode = mode; c.t = 0 }

  #calm(c) {
    this.pins.delete(c.id)
    c.mode = 'wander'
    c.resting = c.rests
    c.t = 0
    c.calmUntil = this.now + WILD.calmS
  }

  /** Noticed: this one and its group (within 30 m) turn, each after its own beat. */
  #alarm(c) {
    for (const o of this.list) {
      if (o.mode !== 'wander' || o.group !== c.group || (o !== c && Math.hypot(o.x - c.x, o.z - c.z) > 30)) continue
      this.#to(o, 'alert')
      const r = hash(...o.seedKey, 0xa1)()
      o.alertFor = (o.reaction === 'display' ? WILD.displayS : WILD.alert[0] + (WILD.alert[1] - WILD.alert[0]) * r) * (o === c ? 1 : 1.2)
      o.resting = false
    }
  }

  #strike(c, you) {
    const lead = { id: c.id, family: c.family, x: c.x, z: c.z }
    const near = this.list.filter((o) => o.mode !== 'engaged' && o.mode !== 'gone' && !o.dying)
    const pack = packFor(lead, near, you).map((p) => this.byId.get(p.id))
    for (const p of pack) { p.mode = 'engaged'; p.anim = p === c ? 'attack' : 'alert'; p.animAt = this.now }
    const event = {
      id: c.id, family: c.family, form: c.form, tier: c.tier, level: c.level, danger: c.danger, roadM: c.roadM,
      rewardMul: c.rewardMul, reaction: c.reaction, x: c.x, z: c.z, corrupt: c.corrupt,
      pack: pack.map((p) => ({ id: p.id, form: p.form, tier: p.tier, level: p.level })),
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
