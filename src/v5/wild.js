// Wild creatures per v5 room (design/pocket/systems/room-content.md, Wild creatures): spawn.js's cell rule with tier and level read off the room's danger gradient (danger.md, The gradient). Each roll of a room lays out a fresh field of groups, ranked, and stock.js says how many of them stand. Pure, three-free, deterministic.

import { mulberry32, smoothstep } from '../sim/mathx.js'
import { START_RING, wildBand } from '../pocket/danger.js'
import { HABITATS, TIER_ORDER, WOODED, inHours } from '../pocket/habitat.js'
import { SPAWN, fitOf, regimeAt } from '../pocket/spawn.js'
import { rollOf } from '../pocket/stock.js'
import { OVERGROWTH } from '../v4/graph.js'
import { waterTerms } from './swamp-water.js'
import { dist2 } from './sculpt.js'

// `cell` metres per square holding at most one group, `fill` the share of fit squares that hold one (spawn.js SPAWN.cell scaled for 1/3 scale rooms). A spot's level is the room's band at the spot's place on the gradient; each creature rolls off it on two dice, `spread` listing the spot level each ±span holds up to; `levelPerDanger` and `biomeTier` turn levels into the danger rewards are priced by. The tiers open at a spot are those whose first wild level is at most `tierSlack` over the spot's level and whose top is at most `tierStale` under it, evenly shared. `slope` and `sea` are what the bake floor counts as standable (rise over run across 2 m, metres over sea level). `high` are the floor-height quantiles bounding upper ground, `farM` the remoteness with no safe disc, `guardStep` how far inside its door a guardian stands. Past `hardFar` of the way out a `hard` room opens formidables at `hardF` times a tier's share and, at `apexShare`, apexes; a hard room's danger is at least `hardDanger`, and a wholly `corrupt` room adds `corruptDanger`. A room draws from `kinds` families. `lairStep` is the grid (m) a room's apex lairs are sited on.
export const WILD = { cell: 20, fill: 0.6, roadQuiet: [0.2, 0.2], levelPerDanger: 60, biomeTier: 0.02, tierSlack: 0, tierStale: 8, spread: [[8, 1], [20, 2], [Infinity, 3]], hardFar: 0.5, hardF: 2, apexShare: 0.02, kinds: [8, 12], waterKinds: 3, slope: 0.75, sea: 0.3, high: [0.5, 0.95], farM: 300, guardStep: 3, hardDanger: 0.9, corruptDanger: 0.2, lairStep: 16, blockerApart: 40, blockerSafe: 100, lair: [38, 46], poolStep: 4 }

const TIER_OF_NAME = { hatchling: 'H', common: 'C', seasoned: 'S', formidable: 'F', apex: 'A' }
const TIER = (t) => TIER_ORDER.indexOf(t)
const FAMILIES = Object.entries(HABITATS).map(([family, H]) => {
  const forms = Object.entries(H.forms).map(([form, tier]) => ({ form, tier })).sort((a, b) => TIER(a.tier) - TIER(b.tier))
  return { family, H, forms }
})

function hash(...k) {
  let h = 0x811c9dc5
  for (const v of k) h = Math.imul(h ^ (v | 0), 0x01000193) ^ (h >>> 13)
  return mulberry32(h >>> 0)
}

/** A decoded bake room's floor sampler: `standable(x, z)` is the surface height where the room owns dry, gentle ground, else null. */
export function bakeFloor(room) {
  const { n, top, own } = room, [ox, oz] = room.origin
  const at = (i, j) => (i < 0 || j < 0 || i >= n || j >= n || !own[j * n + i] ? null : top[j * n + i])
  return (x, z) => {
    const i = Math.round(x - ox), j = Math.round(z - oz), y = at(i, j)
    if (y === null || !(y > WILD.sea)) return null
    const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1)
    if (a === null || b === null || c === null || d === null) return null
    return Math.hypot(b - a, d - c) / 2 <= WILD.slope ? y : null
  }
}

/** The danger a room rolls its tiers at, so a ground's danger orders rooms the way their creatures do. */
export const dangerOf = (room) => {
  const d = Math.min(1, (room.level.lo + room.level.hi) / 2 / WILD.levelPerDanger + WILD.biomeTier * (room.tier - 1) + (room.corrupt ? WILD.corruptDanger : 0))
  return room.hard ? Math.max(d, WILD.hardDanger) : d
}

// Tier shares at a spot of level `level`, `far` out on the gradient of `room`.
function tierMix(room, level, far) {
  const out = []
  let sum = 0
  for (const t of TIER_ORDER) {
    const [a, b] = wildBand(t), hard = room.hard && far >= WILD.hardFar
    const w = t === 'A' ? (hard ? WILD.apexShare : 0) : hard && t === 'F' ? WILD.hardF : a <= level + WILD.tierSlack && b >= level - WILD.tierStale ? 1 : 0
    out.push([t, w])
    sum += w
  }
  if (!(sum > 0)) out[TIER_ORDER.indexOf('F')][1] = sum = 1 // past every tier's top: the strongest wild tier
  return out.map(([t, w]) => [t, w / sum])
}

// A room's families: `kinds` of its biome, the ones fewest rooms have taken yet, so the whole island's wild is spread evenly. Memoised per content.
const rosters = new WeakMap()
// `waterKinds` of them are kept for swimmers, which only spawn in water.
const swimmer = (f) => f.H.ground.every((g) => g === 'still' || g === 'stream')
export function rosterOf(content, seed, roomId) {
  if (!rosters.has(content)) {
    const uses = new Map(FAMILIES.map((f) => [f.family, 0]))
    const by = new Map()
    for (const room of content.rooms) {
      const [a, b] = WILD.kinds, n = a + Math.floor(hash(seed, room.id, 0x4b1d)() * (b - a + 1))
      let take = FAMILIES.filter((f) => f.H.biomes.includes(room.biome) && f.forms.some((m) => m.tier !== 'A')).map((f, k) => ({ f, tie: hash(seed, room.id, k, 0x4b1e)() })).sort((p, q) => uses.get(p.f.family) - uses.get(q.f.family) || p.tie - q.tie).map((c) => c.f)
      const swims = take.filter(swimmer).slice(0, WILD.waterKinds)
      take = [...swims, ...take.filter((f) => !swims.includes(f))].slice(0, n)
      for (const f of take) uses.set(f.family, uses.get(f.family) + 1)
      by.set(room.id, new Set(take.map((f) => f.family)))
    }
    rosters.set(content, by)
  }
  return rosters.get(content).get(roomId)
}

function rollTier(mix, rand) {
  let u = rand()
  for (const [t, w] of mix) if ((u -= w) < 0) return t
  return mix.filter(([, w]) => w > 0).at(-1)[0]
}

/** How far either way a creature's level rolls off its spot's level. */
export const spanAt = (level) => WILD.spread.find(([top]) => level <= top)[1]

// Two dice off `level`, so the middle is likeliest and either extreme is rare, lifted to the tier's first wild level. No room bound: the spread is what keeps a road dangerous (systems/progression.md).
function rollLevel(level, tier, rand) {
  const [a, b] = wildBand(tier), mid = Math.round(level), span = spanAt(mid)
  const die = () => Math.floor(rand() * (span + 1))
  return Math.min(b, Math.max(a, mid + die() - die()))
}

/**
 * The creatures of one room at `day`, `hour`: `{ groups, guardians }`.
 * `content` is planContent's result; `field(x, z)` the spot's place 0..1 on the room's gradient (sites.js wayField); `standable(x, z)` the room's floor height or null; `bounds` `[x0, z0, x1, z1]` the room's
 * extent; `safe` discs `{ x, z, r }` no creature stands in (a room with `safe` true and none is wholly safe); `cover(x, z)`
 * tree cover 0..1 (default: the biome's mean overgrowth); `water(x, z)` (swamp-water.js waterSampler; null: no water) lets water-ground families spawn in pools and channels; `swimOnly(x, z)` the water surface where the room's column is too deep to wade (else null), which a pool lair needs (null: the room's water is unknown and the lair stands on land); `doors` the room's exits `{ to, at: [x, z], y }`, one per guardian; `ways` the room's road points `{ x, z }`, where its path blockers stand (empty: they do not).
 * A group is `{ family, fit, x, y, z, active, regime, day, roll, far, rank, members: [{ form, tier, level, baseLevel, slot, x, y, z }] }`; `rank` orders who stands when the room is short of stock.
 */
export function roomWild({ content, roomId, seed, day, hour, field, standable, bounds, safe = [], cover = null, water = null, swimOnly = null, doors = [], ways = null }) {
  const room = content.rooms.find((r) => r.id === roomId)
  if (!room) throw new Error(`wild: no room ${roomId} in the content`)
  const guardians = content.guardians.filter((g) => g.room === roomId).map((g) => {
    const door = doors.find((d) => d.to === g.beyond)
    if (!door) throw new Error(`wild: room ${roomId} has no door to ${g.beyond} for guardian ${g.id}`)
    return guardianAt(g, { x: door.at[0], z: door.at[1], y: door.y, inside: [bounds[0] / 2 + bounds[2] / 2, bounds[1] / 2 + bounds[3] / 2] }, { seed })
  })
  if (room.safe && !safe.length) return { groups: [], guardians }
  const ring = roomId === content.opening.wreckRoom || roomId === content.opening.townRoom
  const ctx = { room, seed, time: { day, hour }, roll: rollOf(seed, roomId, day, hour), roster: rosterOf(content, seed, roomId), field, standable, safe, ring, cover: cover ?? (() => OVERGROWTH[room.biome][0]), water, swimOnly, high: highWindow(standable, bounds) }
  const groups = []
  const C = WILD.cell
  for (let j = Math.floor(bounds[1] / C); j <= Math.floor(bounds[3] / C); j++) for (let i = Math.floor(bounds[0] / C); i <= Math.floor(bounds[2] / C); i++) {
    const g = cellGroup(ctx, i, j)
    if (g) groups.push(g)
  }
  for (const family of room.apex) groups.push(lairAt(ctx, family, bounds))
  if (ways !== null) groups.push(...blockersOn(ctx, ways)) // a caller with no road network stands no path blockers
  return { groups, guardians }
}

// The column of too-deep water farthest from anything wadeable, so only a swimmer reaches it.
function poolOf({ room, swimOnly }, [x0, z0, x1, z1]) {
  const S = WILD.poolStep, n = Math.ceil(Math.max(x1 - x0, z1 - z0) / S) + 2 // one dry cell of margin all round: dist2 sees nothing past its grid
  const dry = new Uint8Array(n * n).fill(1)
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) if (swimOnly(x0 + (i - 1) * S, z0 + (j - 1) * S) !== null) dry[j * n + i] = 0
  const far = dist2(dry, n)
  let at = 0
  for (let k = 0; k < n * n; k++) if (far[k] > far[at]) at = k
  if (far[at] === 0) throw new Error(`wild: room ${room.id} has no water too deep to wade for a pool lair`)
  const x = x0 + ((at % n) - 1) * S, z = z0 + (Math.floor(at / n) - 1) * S
  return { x, y: swimOnly(x, z), z }
}

// Not to be ported: an apex this low, open to anyone, lets a team skip its quest (design/pocket/00-requirements.md "Apexes also roam the world").
// An apex family's lair: one fixed group the same every day and hour, on the room's remotest standable ground (farthest from any safe disc), or asleep in its deepest water when its habitat lairs in a `pool`.
function lairAt(ctx, family, bounds) {
  const { room, seed, standable, safe } = ctx, H = HABITATS[family], [x0, z0, x1, z1] = bounds
  const form = Object.entries(H.forms).find(([, t]) => t === 'A')[0]
  const pool = H.lair === 'pool' && ctx.swimOnly !== null
  let best = pool ? poolOf(ctx, bounds) : null
  if (!pool) for (let z = z0; z < z1; z += WILD.lairStep) for (let x = x0; x < x1; x += WILD.lairStep) {
    const y = standable(x, z)
    if (y === null) continue
    const far = (safe.length ? Math.min(...safe.map((d) => Math.hypot(x - d.x, z - d.z) - d.r)) : WILD.farM) + hash(seed, x, z, 0x1a1)() * WILD.lairStep
    if (!best || far > best.far) best = { x, y, z, far }
  }
  if (!best) throw new Error(`wild: hard room ${room.id} has no standable ground for the ${family} lair`)
  const [a, b] = WILD.lair, level = Math.round(a + (b - a) * hash(seed, room.id, 0x1a2)())
  const m = { form, tier: 'A', level, baseLevel: level, slot: 200, x: best.x, y: best.y, z: best.z }
  return { family, fit: 1, x: best.x, y: best.y, z: best.z, active: !pool, regime: 'lair', day: 0, roll: 0, far: 1, rank: 0, lair: true, pool, members: [pool ? { ...m, guard: true } : m] }
}

// The room's path blockers on its roads, `blockerApart` m apart and clear of safe discs by `blockerSafe`: one fixed creature each, the same every day and hour, marked so it does not read as a high roll (`blocks`). A `block` stands its ground; a `patrol` walks.
function blockersOn(ctx, ways) {
  const { room, seed, standable, safe } = ctx, spots = [], out = []
  const open = ways.filter((p) => standable(p.x, p.z) !== null && !nearSafe(safe, p.x, p.z, WILD.blockerSafe)).map((p, k) => ({ ...p, tie: hash(seed, room.id, k, 0xb10c)() })).sort((a, b) => a.tie - b.tie)
  room.blockers.filter((b) => b.kind === 'block' || b.kind === 'patrol').forEach((b, k) => {
    const p = open.find((q) => spots.every((s) => Math.hypot(q.x - s.x, q.z - s.z) >= WILD.blockerApart))
    if (!p && k > 0) return // a short road holds one
    if (!p) throw new Error(`wild: room ${room.id} has no road spot for a path blocker in ${ways.length} ways`)
    spots.push(p)
    const y = standable(p.x, p.z), { family, form, tier } = guardFormOf({ tier: b.tier, biome: room.biome, level: b.level }, hash(seed, room.id, k, 0xb10d)())
    const m = { form, tier, level: b.level, baseLevel: b.level, slot: 300 + k, x: p.x, y, z: p.z, blocks: true, guard: b.kind === 'block' }
    out.push({ family, fit: 1, x: p.x, y, z: p.z, active: true, regime: 'lair', day: 0, roll: 0, far: 0, rank: 0, blocker: true, members: [m] })
  })
  return out
}

// The floor heights at the lower and upper `WILD.high` quantiles, sampled every 16 m: `high` ground is the upper floor.
function highWindow(standable, [x0, z0, x1, z1]) {
  const ys = []
  for (let z = z0; z < z1; z += 16) for (let x = x0; x < x1; x += 16) {
    const y = standable(x, z)
    if (y !== null) ys.push(y)
  }
  if (!ys.length) return [0, 1]
  ys.sort((a, b) => a - b)
  return WILD.high.map((q) => ys[Math.min(ys.length - 1, Math.floor(q * ys.length))])
}

const nearSafe = (safe, x, z, pad) => safe.some((d) => Math.hypot(x - d.x, z - d.z) <= d.r + pad)

function siteOf(ctx, x, z, y) {
  const { room, standable, safe } = ctx, D = 8
  const around = [standable(x + D, z), standable(x - D, z), standable(x, z + D), standable(x, z - D)]
  // A missing neighbour is a drop: the rim of a plateau is steep ground.
  const slope = around.includes(null) ? SPAWN.steep[1] : Math.hypot(around[0] - around[1], around[2] - around[3]) / (2 * D)
  const far = safe.length ? Math.min(...safe.map((d) => Math.hypot(x - d.x, z - d.z) - d.r)) : WILD.farM
  return {
    x, z, biome: room.biome, cave: false, ...(ctx.water ? waterTerms(ctx.water(x, z)) : { dry: 1, water: null, waterM: 1e9 }),
    cover: WOODED.includes(room.biome) ? Math.max(ctx.cover(x, z), OVERGROWTH[room.biome][0] / 2) : 0, // the raster marks trunks: under any canopy it reads near 0, which would leave wood families no ground
    steep: smoothstep(...SPAWN.steep, slope),
    high: smoothstep(ctx.high[0], ctx.high[1], y),
    far: smoothstep(...SPAWN.far, far),
  }
}

// The floor at (x, z), or the water surface where it is wet (`water` samples carry `y` in the client): water-ground families stand there, and fitOf keeps the rest out.
function spotOf({ standable, water }, x, z) {
  const y = standable(x, z)
  if (y !== null || water === null) return y
  const w = water(x, z)
  return w.depth > 0 && w.y !== undefined ? w.y : null
}

function cellGroup(ctx, i, j) {
  const { seed, safe, roll } = ctx
  const jitter = hash(seed, i, j, roll, 0x5eed)
  const x = (i + jitter()) * WILD.cell, z = (j + jitter()) * WILD.cell
  const y = spotOf(ctx, x, z)
  if (y === null || nearSafe(safe, x, z, 0)) return null
  return groupAt(ctx, [i, j], siteOf(ctx, x, z, y), y)
}

function groupAt(ctx, key, s, y) {
  const { seed, room, time, ring, safe, roster, roll } = ctx
  const { regime, day: rollDay } = regimeAt(seed, [room.id], time.day, time.hour)
  const rand = hash(seed, ...key, roll)
  // An apex of the biome may come up in any hard room; the rest of its family only where the roster has it.
  const fits = FAMILIES.filter((f) => roster.has(f.family) || (room.hard && f.forms.some((m) => m.tier === 'A'))).map((f) => ({ f, fit: fitOf(f.family, s) })).filter((c) => c.fit > 0)
  const [nearRoad, wide] = WILD.roadQuiet // roads are thin, so you learn the fights lie off them
  const quiet = nearRoad + (1 - nearRoad) * Math.min(1, ctx.field(s.x, s.z) / wide)
  if (!fits.length || rand() >= WILD.fill * quiet) return null

  const far = ctx.field(s.x, s.z), here = room.level.lo + (room.level.hi - room.level.lo) * far, mix = tierMix(room, here, far)
  const rolled = ring ? 'H' : rollTier(mix, rand)
  // A spot no family of the rolled tier fits falls to lower tiers, then to higher ones the room's mix allows: never to a tier the mix cut, or a night-only hunter (Strangler, L45+) stands in an L14 room.
  const inMix = (t) => mix.find(([q]) => q === t)[1] > 0
  const steps = ring ? ['H'] : [...TIER_ORDER.slice(0, TIER(rolled) + 1).reverse(), ...TIER_ORDER.slice(TIER(rolled) + 1).filter(inMix)]
  let tier, pool
  for (tier of steps) if ((pool = fits.filter((c) => (tier === 'A' || roster.has(c.f.family)) && c.f.forms.some((m) => m.tier === tier))).length) break
  if (!pool.length) return null
  const night = regime === 'night'
  const favoured = hash(seed, ...key, roll, 0xd1e7)() < SPAWN.mix ? (night ? 'night' : 'day') : night ? 'day' : 'night'
  const tagged = pool.filter((c) => c.f.H.active === favoured)
  if (tagged.length) pool = tagged
  const pick = pool[Math.floor(rand() * pool.length)]
  const { family, H, forms } = pick.f

  const size = tier === 'A' ? 1 : H.group[0] + Math.floor(rand() * (H.group[1] - H.group[0] + 1))
  const n = ring ? Math.min(size, START_RING.pack) : size
  const spread = 2 + 1.5 * Math.sqrt(n)
  if (nearSafe(safe, s.x, s.z, spread)) return null
  const lead = forms.find((m) => m.tier === tier)
  const members = [{ form: lead.form, tier, level: rollLevel(here, tier, rand) }]
  for (let k = 1; k < n; k++) {
    const r = rollTier(mix, rand)
    const below = forms.filter((m) => TIER(m.tier) <= Math.min(TIER(r), TIER(tier)) && m.form !== H.led)
    const m = below.length ? below[below.length - 1] : forms.find((f) => f.form !== H.led) ?? forms[0]
    members.push({ form: m.form, tier: m.tier, level: rollLevel(here, m.tier, rand) })
  }
  for (const m of members) {
    m.baseLevel = m.level
    if (night && !ring) m.level = Math.min(wildBand(m.tier)[1], m.level + SPAWN.nightLift)
  }
  members.forEach((m, k) => { m.slot = (night ? SPAWN.nightSlot : 0) + k })
  // Everything is drawn before the hour is read, so the hour changes only who shows, never where. A member whose spot is
  // not floor or is in a safe disc stands at the leader's.
  members.forEach((m, k) => {
    const a = rand() * 2 * Math.PI, r = k === 0 ? 0 : spread * Math.sqrt(rand())
    const x = s.x + r * Math.cos(a), z = s.z + r * Math.sin(a), h = spotOf(ctx, x, z)
    const ok = k > 0 && h !== null && !nearSafe(safe, x, z, 0)
    m.x = ok ? x : s.x
    m.z = ok ? z : s.z
    m.y = ok ? h : y
  })
  return { family, fit: pick.fit, x: s.x, y, z: s.z, active: inHours(H.hours, time.hour), regime, day: rollDay, roll, far, rank: hash(seed, ...key, roll, 0x57c)(), members }
}

// A surface form of the planned tier from the biome's families, `u` 0..1 choosing among them.
function guardFormOf({ tier: name, biome }, u) {
  const tier = TIER_OF_NAME[name]
  if (!tier) throw new Error(`wild: a guard has tier ${name}`)
  const fits = FAMILIES.filter((f) => f.H.biomes.includes(biome) && f.forms.some((m) => m.tier === tier) && !f.H.ground.every((g) => ['stream', 'still', 'cave', 'depths'].includes(g)))
  if (!fits.length) throw new Error(`wild: no family of tier ${tier} in ${biome} for a guard`)
  const { family, forms } = fits[Math.floor(u * fits.length)]
  return { family, tier, form: forms.find((f) => f.tier === tier).form }
}

/**
 * The guardian standing at a door: one fixed creature of the guardian's tier (planContent's name: hatchling to apex) and level, from a surface family of
 * its biome with a form of that tier, the same for every seed-day. `door` is `{ x, z, y, inside }`; it stands `WILD.guardStep` m
 * toward `inside` (an `[x, z]` point in the room) and faces it, with `yaw` the heading in radians (atan2(dx, dz)).
 */
export function guardianAt(guardian, door, { seed }) {
  for (const k of ['id', 'tier', 'level', 'biome']) if (guardian[k] === undefined) throw new Error(`wild: guardian lacks ${k}`)
  const { family, form, tier } = guardFormOf(guardian, hash(seed, guardian.id, 0x6a7d)())
  const [ix, iz] = door.inside, dx = ix - door.x, dz = iz - door.z, l = Math.hypot(dx, dz)
  if (!(l > 0)) throw new Error(`wild: guardian ${guardian.id} door is at the room's centre`)
  const m = { form, tier, level: guardian.level, baseLevel: guardian.level, slot: 0 }
  return {
    id: `guardian:${guardian.id}`, guardian: guardian.id, family, fixed: true, corrupt: guardian.corrupt === true, visible: guardian.visible === true, edge: guardian.edge, beyond: guardian.beyond,
    x: door.x + (dx / l) * WILD.guardStep, y: door.y, z: door.z + (dz / l) * WILD.guardStep, yaw: Math.atan2(dx, dz), members: [{ ...m, x: door.x + (dx / l) * WILD.guardStep, y: door.y, z: door.z + (dz / l) * WILD.guardStep }],
  }
}
