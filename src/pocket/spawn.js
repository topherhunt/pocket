// What stands where and when (design/pocket/wildlife/spawn.md): a pure function of the seed, a point's signals and the
// day and hour, from the habitats (habitat.js) and the danger (danger.js). scripts/check-wild-creatures.mjs walks it
// over the baked island.

import { mulberry32, smoothstep } from '../sim/mathx.js'
import { START_RING, dangerAt, wildBand, wildRoll } from './danger.js'
import { HABITATS, HOURS, TIER_ORDER, WATER, WOODED, inHours } from './habitat.js'

// `cell` metres per square holding at most one group, there at `odds` × the best ground fit. A swimmer within `snap`
// metres of its water is moved into it; WaterIndex looks `reach` metres for water. `steep`, `rough`, `high` and `nook`
// are smoothstep windows: slope as rise over run across 16 m, metres below the snow line, and how far a point sits
// below the ground `nook[2]` metres round it. A laying group has a nest at `nest` odds (the one density knob), on the
// best tucked-in point of `tries` within `brood` metres; `egg` of nests hold one, and a parent sits on `guarded[tier]`
// of them by the family's first form (eggs.md, Finding one). A surface group is of the day or the night regime (spawn.md,
// Day and night): `mix` of groups have the family tag that regime favours, a night group's levels are `nightLevel` times
// the day's (capped at its tier's top), and its members' `slot`s start at `nightSlot` so their ids never meet the day's.
export const SPAWN = { cell: 48, odds: 0.75, roadQuiet: [0.4, 200], snap: 25, reach: 40, bank: 30, steep: [0.8, 1.5], rough: [0.3, 0.8], high: [150, -50], far: [150, 300], nook: [0.2, 1, 4],
  rank: [1, 0.7, 0.5], nest: 0.3, brood: 40, tries: 16, tucked: 0.5, egg: 0.75, guarded: [0.3, 0.45, 0.6, 0.75, 0.9], mix: 0.85, nightLevel: 1.2, nightSlot: 100 }

const TIER = (t) => TIER_ORDER.indexOf(t)
const FAMILIES = Object.entries(HABITATS).map(([family, H]) => {
  const forms = Object.entries(H.forms).map(([form, tier]) => ({ form, tier })).sort((a, b) => TIER(a.tier) - TIER(b.tier))
  return { family, H, forms, swims: H.ground.every((g) => WATER.includes(g)) }
})

// Each ground's fit 0..1 at a site from spawn's `site` query. Water grounds fit a swimmer's snap distance; the rest
// need dry ground.
export const GROUND_FIT = {
  open: (s) => s.dry * (1 - s.cover) * (1 - s.steep),
  edge: (s) => s.dry * (1 - Math.abs(2 * s.cover - 1)) * (s.cover > 0) * (1 - s.steep),
  wood: (s) => s.dry * s.cover,
  bank: (s) => s.dry * smoothstep(SPAWN.bank, 0, s.waterM),
  stream: (s) => (s.water === 'stream' ? smoothstep(SPAWN.snap, 0, s.waterM) : 0),
  still: (s) => (s.water === 'still' ? smoothstep(SPAWN.snap, 0, s.waterM) : 0),
  steep: (s) => s.dry * s.steep,
  high: (s) => s.dry * s.high,
  far: (s) => s.dry * s.far,
  cave: (s) => (s.cave ? 1 - 0.5 * s.deep : 0),
  depths: (s) => (s.cave ? s.deep : 0),
}

/** How well `family`'s ground (or its `nest`) fits a site, 0..1: its best ground, the first counting most. */
export function fitOf(family, s, grounds = HABITATS[family].ground) {
  if (!HABITATS[family].biomes.includes(s.biome)) return 0
  let best = 0
  grounds.forEach((g, i) => (best = Math.max(best, SPAWN.rank[Math.min(i, SPAWN.rank.length - 1)] * GROUND_FIT[g](s))))
  return best
}

/** Distances to fresh water from a bake's layer doc: `{ rivers, lakes }`, the sea left out. */
export class WaterIndex {
  constructor({ rivers, lakes }) {
    this.grid = new Map()
    const add = (kind, ax, az, bx, bz, half, cx, cz) => {
      const R = SPAWN.reach + half
      for (let j = Math.floor((Math.min(az, bz) - R) / 64); j <= Math.floor((Math.max(az, bz) + R) / 64); j++)
        for (let i = Math.floor((Math.min(ax, bx) - R) / 64); i <= Math.floor((Math.max(ax, bx) + R) / 64); i++) {
          const k = `${i},${j}`
          if (!this.grid.has(k)) this.grid.set(k, [])
          this.grid.get(k).push({ kind, ax, az, bx, bz, half, cx, cz })
        }
    }
    for (const r of rivers) for (let n = 1; n < r.pts.length; n++) {
      const [ax, az, wa] = r.pts[n - 1], [bx, bz, wb] = r.pts[n]
      add('stream', ax, az, bx, bz, 0.25 * (wa + wb))
    }
    this.rings = []
    for (const l of lakes) {
      if (!l.ring) continue
      const ring = l.ring[0]
      this.rings.push({ ring, x0: Math.min(...ring.filter((_, i) => !(i & 1))), x1: Math.max(...ring.filter((_, i) => !(i & 1))), z0: Math.min(...ring.filter((_, i) => i & 1)), z1: Math.max(...ring.filter((_, i) => i & 1)) })
      for (let n = 0; n < ring.length; n += 2) add('still', ring[n], ring[n + 1], ring[(n + 2) % ring.length], ring[(n + 3) % ring.length], 0, l.x, l.z)
    }
  }

  /** `{ water, m, x, z }`: the nearer kind of water, metres to its edge (negative inside) and a point in it; `water` is null past `reach`. */
  at(x, z) {
    let best = { water: null, m: Infinity, x, z }
    for (const e of this.grid.get(`${Math.floor(x / 64)},${Math.floor(z / 64)}`) ?? []) {
      const dx = e.bx - e.ax, dz = e.bz - e.az, L = dx * dx + dz * dz
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - e.ax) * dx + (z - e.az) * dz) / L)) : 0
      const px = e.ax + dx * t, pz = e.az + dz * t
      let m = Math.hypot(x - px, z - pz) - e.half
      if (e.kind === 'still' && this._inLake(x, z)) m = -m
      if (m < best.m) {
        // A point in it: the river's centreline, or 3 m in from the lake's shore toward its centre.
        const k = e.kind === 'stream' || m < 0 ? null : 3 / Math.max(3, Math.hypot(e.cx - px, e.cz - pz))
        best = { water: e.kind, m, x: m < 0 ? x : k === null ? px : px + (e.cx - px) * k, z: m < 0 ? z : k === null ? pz : pz + (e.cz - pz) * k }
      }
    }
    return best.m > SPAWN.reach ? { water: null, m: Infinity, x, z } : best
  }

  _inLake(x, z) {
    for (const { ring, x0, x1, z0, z1 } of this.rings) {
      if (x < x0 || x > x1 || z < z0 || z > z1) continue
      let inside = false
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const xi = ring[i], zi = ring[i + 1], xj = ring[j], zj = ring[j + 1]
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
      }
      if (inside) return true
    }
    return false
  }
}

/**
 * The signal query spawn reads, over one island: `biome(x, z)` an id, `tier(x, z)` the blended tier (danger.js
 * TierField), `coastM`, `roadM`, `townM` metres (danger.js), `height`, `snowLine` and `waterLevel` (null for dry land)
 * metres, `cover` 0..1 (BiomeField), `water` a WaterIndex, `opening` the opening cove's `{ x, z }` (a surface point within START_RING.m of it has `ring` true). `site(x, z)` is a surface point; underground, callers make
 * `{ x, z, biome, tier, cave: true, deep }` themselves.
 */
export function siteQuery({ biome, tier, coastM, roadM, townM, height, snowLine, waterLevel, cover, water, opening }) {
  if (!opening || !Number.isFinite(opening.x) || !Number.isFinite(opening.z)) throw new Error('siteQuery: no opening cove')
  return (x, z) => {
    const b = biome(x, z), h = height(x, z), d = 8, lvl = waterLevel(x, z)
    const slope = Math.hypot(height(x + d, z) - height(x - d, z), height(x, z + d) - height(x, z - d)) / (2 * d)
    const w = water.at(x, z)
    const c = coastM(x, z)
    // TierField samples 200 m out, past the field's edge at sea, so sea sites carry no tier.
    const s = { x, z, biome: b, tier: c < 0 ? null : tier(x, z), cave: false, ring: Math.hypot(x - opening.x, z - opening.z) <= START_RING.m, coastM: c, roadM: roadM(x, z), townM: townM(x, z), height: h,
      cover: WOODED.includes(b) ? cover(x, z) : 0, slope, steep: smoothstep(...SPAWN.steep, slope),
      high: smoothstep(SPAWN.high[0], SPAWN.high[1], snowLine(x, z) - h), water: w.water, waterM: lvl !== null && lvl > h ? Math.min(0, w.m) : Math.max(0.1, w.m), wx: w.x, wz: w.z }
    s.dry = s.waterM > 0 ? 1 : 0
    s.far = smoothstep(...SPAWN.far, Math.min(s.coastM, s.roadM, s.townM))
    let ring = 0
    for (let k = 0; k < 8; k++) ring += height(x + SPAWN.nook[2] * Math.cos((k * Math.PI) / 4), z + SPAWN.nook[2] * Math.sin((k * Math.PI) / 4)) / 8
    // Screened by trees, among the rocks of rough ground, or down in a hollow: where a parent would hide a nest.
    s.tuck = Math.max(s.cover, smoothstep(...SPAWN.rough, slope), smoothstep(SPAWN.nook[0], SPAWN.nook[1], ring - h))
    return s
  }
}

function hash(...k) {
  let h = 0x811c9dc5
  for (const v of k) h = Math.imul(h ^ (v | 0), 0x01000193) ^ (h >>> 13)
  return mulberry32(h >>> 0)
}

/**
 * A surface cell's regime at `hour` of calendar `day` and the day its rolls key on: a night runs from its own dusk (somewhere
 * in HOURS.dusk) on day D to its own dawn (in HOURS.dawn) on D+1 and keeps D throughout, so nothing re-rolls at midnight.
 */
export function regimeAt(seed, key, day, hour) {
  const window = (d) => {
    const rand = hash(seed, ...key, d, 0x6c1d)
    return [HOURS.dusk[0] + rand() * (HOURS.dusk[1] - HOURS.dusk[0]), HOURS.dawn[0] + rand() * (HOURS.dawn[1] - HOURS.dawn[0])]
  }
  if (hour >= 12) return hour >= window(day)[0] ? { regime: 'night', day } : { regime: 'day', day }
  return hour < window(day - 1)[1] ? { regime: 'night', day: day - 1 } : { regime: 'day', day }
}

const shift = (level, from, to) => {
  const [a, b] = wildBand(from), [c, d] = wildBand(to)
  return Math.round(c + ((d - c) * (level - a)) / (b - a))
}
// No group within `m` metres of the sea or a village, so its members stand clear of both too.
const nobody = (s, m = 0) => !s || s.coastM < m || (!s.cave && s.townM <= m)

/**
 * The group a key holds on `day` at `hour` at site `s`, or null. `key` is any integers naming the spot (a surface
 * cell, a cave chamber). The family and its members hold for the regime (day or night; a cave has none, so all day);
 * outside its hours it rests, fewer of it.
 * `site` re-asks the signals when a swimmer moves into its water.
 */
export function groupAt(seed, key, s, { day, hour }, site = null) {
  if (nobody(s)) return null
  const { regime, day: rollDay } = s.cave ? { regime: 'day', day } : regimeAt(seed, key, day, hour)
  const rand = hash(seed, ...key, rollDay)
  const fits = FAMILIES.map((f) => ({ f, fit: fitOf(f.family, s) })).filter((c) => c.fit > 0)
  // Thinner by the roads, full a few hundred metres off them (caves have no roads).
  const quiet = s.cave ? 1 : SPAWN.roadQuiet[0] + (1 - SPAWN.roadQuiet[0]) * smoothstep(0, SPAWN.roadQuiet[1], s.roadM)
  if (!fits.length || rand() >= SPAWN.odds * Math.max(...fits.map((c) => c.fit)) * quiet) return null

  const danger = dangerAt(s)
  // Inside the starting ring the roll is a level-1 hatchling and no family without one stands there.
  const ring = s.ring === true
  const roll = ring ? { tier: 'H', level: START_RING.level } : wildRoll(danger, rand)
  // The rolled tier, else the nearest one below, else above, that a family fitting here has.
  const steps = ring ? ['H'] : [...TIER_ORDER.slice(0, TIER(roll.tier) + 1).reverse(), ...TIER_ORDER.slice(TIER(roll.tier) + 1)]
  let tier, pool
  for (tier of steps) if ((pool = fits.filter((c) => c.f.forms.some((m) => m.tier === tier))).length) break
  if (ring && !pool.length) return null
  // The regime picks which tag the family has from its own stream, so the main stream's draws are the same by day and night; a tier with no family of the tag keeps all.
  const night = regime === 'night'
  if (!s.cave) {
    const favoured = hash(seed, ...key, rollDay, 0xd1e7)() < SPAWN.mix ? (night ? 'night' : 'day') : night ? 'day' : 'night'
    const tagged = pool.filter((c) => c.f.H.active === favoured)
    if (tagged.length) pool = tagged
  }
  let u = rand() * pool.reduce((a, c) => a + c.fit, 0), pick = pool[0]
  for (const c of pool) if ((u -= c.fit) < 0) { pick = c; break }
  const { family, H, forms, swims } = pick.f

  const rolled = H.group[0] + Math.floor(rand() * (H.group[1] - H.group[0] + 1))
  const n = ring ? Math.min(rolled, START_RING.pack) : rolled
  const spread = 2 + 1.5 * Math.sqrt(n)
  let at = s
  if (swims) {
    at = site ? site(s.wx, s.wz) : { ...s, x: s.wx, z: s.wz }
    if (!(at.waterM <= 0)) return null
  }
  if (nobody(at, spread)) return null
  const lead = forms.find((m) => m.tier === tier)
  const level = ring ? START_RING.level : shift(roll.level, roll.tier, tier)
  const members = [{ form: lead.form, tier, level }]
  for (let i = 1; i < n; i++) {
    if (ring) {
      const hatch = forms.filter((m) => m.tier === 'H' && m.form !== H.led)
      const m = hatch.length ? hatch[hatch.length - 1] : lead
      members.push({ form: m.form, tier: 'H', level: START_RING.level })
      continue
    }
    const r = wildRoll(danger, rand)
    const below = forms.filter((m) => TIER(m.tier) <= Math.min(TIER(r.tier), TIER(tier)) && m.form !== H.led)
    const m = below.length ? below[below.length - 1] : forms.find((x) => x.form !== H.led) ?? forms[0]
    members.push({ form: m.form, tier: m.tier, level: shift(r.level, r.tier, m.tier) })
  }
  // A night group's levels run higher; `baseLevel` is the roll before it (a corruption zone sets its own levels from that).
  for (const m of members) {
    m.baseLevel = m.level
    if (night && !ring) m.level = Math.min(wildBand(m.tier)[1], Math.round(m.level * SPAWN.nightLevel))
  }
  members.forEach((m, k) => { m.slot = (night ? SPAWN.nightSlot : 0) + k })
  // Everything is drawn before the hour is read, so the hour changes only who shows, never where.
  for (const m of members) {
    const a = rand() * 2 * Math.PI, r = m === members[0] ? 0 : spread * Math.sqrt(rand())
    m.x = at.x + r * Math.cos(a)
    m.z = at.z + r * Math.sin(a)
  }
  const active = inHours(H.hours, hour)
  const nest = H.nest && rand() < SPAWN.nest ? nestNear(rand, family, at, site) : null
  if (nest?.guarded) (members[0].x = nest.x), (members[0].z = nest.z), (members[0].guard = true)
  return { family, x: at.x, z: at.z, danger, active, regime, day: rollDay, members, nest }
}

// The best tucked-in nest ground of SPAWN.tries points round a group, or null; a guarded nest has the leader on it.
// A nest in water (spawn among gravel or reeds) needs no tuck; underground (no `site`) the nest is at the group.
function nestNear(rand, family, at, site) {
  const grounds = HABITATS[family].nest, wet = grounds.every((g) => WATER.includes(g))
  let best = null, score = 0
  for (let k = 0; k < SPAWN.tries; k++) {
    const a = rand() * 2 * Math.PI, r = SPAWN.brood * Math.sqrt(rand())
    const s = site ? site(at.x + r * Math.cos(a), at.z + r * Math.sin(a)) : at
    const v = nobody(s) || !(s.cave || wet || s.tuck >= SPAWN.tucked) ? 0 : fitOf(family, s, grounds)
    if (v > score) (score = v), (best = s)
  }
  const first = FAMILIES.find((f) => f.family === family).forms[0]
  const egg = rand() < SPAWN.egg, guarded = rand() < SPAWN.guarded[TIER(first.tier)]
  return best && { form: first.form, tier: first.tier, x: best.x, z: best.z, egg, guarded }
}

/** Every group on the surface within `r` metres of (x, z) on `day` at `hour`: one chance per SPAWN.cell square. */
export function groupsNear(seed, site, x, z, r, time) {
  const out = []
  const C = SPAWN.cell
  for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) {
    const g = cellGroup(seed, site, i, j, time)
    if (g && Math.hypot(g.x - x, g.z - z) <= r) out.push(g)
  }
  return out
}

/** The group in surface cell (i, j), or null: the cell's point for the day, jittered inside it. */
export function cellGroup(seed, site, i, j, time) {
  const rand = hash(seed, i, j, regimeAt(seed, [i, j], time.day, time.hour).day, 0x5eed)
  return groupAt(seed, [i, j], site((i + rand()) * SPAWN.cell, (j + rand()) * SPAWN.cell), time, site)
}
