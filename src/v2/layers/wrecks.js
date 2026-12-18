// The island's wrecks (bible §2, §7; design/pocket/workstreams/shipwrecks.md): the opening wreck laid round the cove planWorld sites, inside the clearing its SiteRegistry entry holds (OPENING.clear); the wrecks planWorld sites along the rocky coast (siteWrecks), each laid by its state; and what their salvage holds. Three-free.

import { smoothstep } from '../../sim/mathx.js'
import { WORLD_HALF } from '../config.js'
import { OPENING } from './opening.js'

// Each piece's longest side in metres. Every piece is laid with its long axis on local +x (render/wrecks.js turns the mast's off z); a hull half's intact end, stem or transom, is its +x end. The props' crates, barrels, sacks and rope coils are town-props.js's TOWN_PROPS.
export const WRECK_KIT = {
  'hull-bow': { size: 12 },
  'hull-stern': { size: 12 },
  'mast-broken': { size: 14 },
  'yard-sail': { size: 9 },
  'sailcloth-heap': { size: 3 },
  'plank-debris': { size: 2.5 },
  'sea-chest': { size: 0.9 },
}

// The hull's two halves lie along the tideline, `out` m seaward of the first wet ground, rolled `roll` radians onto their seaward side so the deck faces the cove, their broken ends `overlap` m into each other, settled `sink` m into the ground. The cargo spills up the shingle `spill` m inland of the tideline where it lands and `fan` m to either side of its middle, never within `keep` m of the spawn.
export const WRECK = { out: 1, roll: 1.2, sink: 0.6, overlap: 0.8, offset: 6, spill: [4, 20], fan: 12, keep: 3 }
// The pieces that lie rolled, and their rolls: each has its own far card.
export const ROLLED = [['hull-bow', -WRECK.roll], ['hull-stern', WRECK.roll]]
// The cargo up the shingle, [id, count]; the ones `LOOT` names are salvage.
const CARGO = [['crate', 4], ['barrel', 3], ['sea-chest', 1], ['rope-coil', 2], ['grain-sack', 2], ['plank-debris', 2]]
export const LOOT = new Set(['crate', 'barrel', 'sea-chest'])

// Where planWorld sites the coast's wrecks: candidates `grid` m apart moved onto the coastline where the shore is at least `rocky` rock (shore.js rockyShore), off the swamp. A wreck sits on the reef `shelf` (ground in `ground`, `reach` m seaward of the coastline) or failing that in a `cove` (dry ground in `ground`, `reach` m inland, under `slope`). Wrecks keep `spacing` m apart, from the lee coast's to the windward's as the coast's inland unit points east across `windward` (the westerly's lee, OPENING.windward), `r` m clear of every sited place and `way` m off every road and trail. One more, on any coast, stands `promise` m from the opening for its beats to walk to (quests/opening.md beats 1 and 3).
export const WRECK_SITE = {
  grid: 40,
  rocky: 0.7,
  shelf: { reach: [4, 30], ground: [-1.6, -0.2] },
  cove: { reach: [0, 20], ground: [0.2, 2.5], slope: 0.25 },
  span: 20,
  spacing: [500, 220],
  windward: [-0.3, 0.7],
  r: 25,
  way: 15,
  promise: [150, 400],
}
// The states a wreck in each setting is rolled from, evenly. `old` (hull-old) and `ribs` (keel-ribs) join these once their meshes ship (shipwrecks.md deliverable 2).
export const WRECK_STATES = { shelf: ['broken'], cove: ['broken'] }

// A broken wreck: the halves `gap` m apart along the shore, each turned up to `skew` rad off it, the rest strewn within `fan` m along and `spill` m inland of the hull, on ground in `ground` whose footprint corners differ by under `rough` m. `cargo` is [id, count, chance each]. An old hull or bare ribs lies along the shore turned up to `skew`, sunk `sink` m.
const BROKEN = { gap: [5, 14], skew: 0.4, fan: 16, spill: [-10, 10], ground: [-2.2, 3], rough: 1.6, cargo: [['mast-broken', 1, 0.8], ['yard-sail', 1, 0.5], ['sailcloth-heap', 1, 0.6], ['plank-debris', 5, 0.8], ['crate', 2, 0.9], ['barrel', 2, 0.8], ['sea-chest', 1, 0.4], ['rope-coil', 1, 0.6]] }
const AGED = {
  old: { hull: 'hull-old', sink: 1.2, skew: 0.5, cargo: [['plank-debris', 2, 0.8], ['barrel', 1, 0.7], ['crate', 1, 0.5]] },
  ribs: { hull: 'keel-ribs', sink: 0.4, skew: 0.5, cargo: [['plank-debris', 3, 0.8], ['sea-chest', 1, 0.5], ['barrel', 1, 0.4]] },
}

function hash(...ns) {
  let h = 2166136261
  for (const n of ns) h = Math.imul(h ^ Math.round(n * 100), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

/**
 * The opening wreck round `spawn` (planWorld's `{ x, z, nx, nz }`, its unit
 * pointing inland) as { pieces, anchors }: each piece `{ id, x, z, yaw, roll,
 * sink, r, loot }` with its long axis (local +x) at `yaw`, rolled `roll` about it
 * and settled `sink` m into the ground, `r` the radius it keeps clear; anchors
 * are the beats' spots `{ x, z }`. `half`
 * is a piece's half extents { hx, hz } as loaded; `wet(x, z)` the plan's own
 * water test. Throws where the cove has no tideline or a piece would leave the
 * opening's clearing.
 */
export function layoutOpeningWreck(spawn, { half, wet }) {
  const { nx, nz } = spawn
  const tx = -nz, tz = nx
  // Inland metres `s` and metres `l` along the shore (towards +t) from the spawn.
  const at = (s, l) => ({ x: spawn.x + nx * s + tx * l, z: spawn.z + nz * s + tz * l })
  // A yaw laying local +x along (ax, az).
  const along = (ax, az) => Math.atan2(-az, ax)
  // The inland metres of the first wet ground seaward of dry, `l` m along the shore; the cove's tideline runs oblique to the spawn's unit.
  const tideAt = (l) => {
    let dry = false
    for (let s = OPENING.clear / 2; s > -OPENING.clear; s--) {
      const p = at(s, l)
      if (!wet(p.x, p.z)) dry = true
      else if (dry) return s
    }
    throw new Error('layoutOpeningWreck: no tideline within the opening\'s clearing')
  }
  const bowHalf = half['hull-bow'].hx, sternHalf = half['hull-stern'].hx
  const bowL = WRECK.offset + bowHalf, sternL = WRECK.offset - sternHalf
  const bowS = tideAt(bowL) - WRECK.out, sternS = tideAt(sternL) - WRECK.out
  const hullS = (bowS + sternS) / 2
  const rand = hash(spawn.x, spawn.z, 7741)
  const pieces = []
  const put = (id, s, l, yaw, roll = 0) => {
    const { hx, hz } = half[id]
    const p = at(s, l)
    pieces.push({ id, x: p.x, z: p.z, yaw, roll, sink: roll === 0 ? 0 : WRECK.sink, r: Math.hypot(hx, hz), loot: LOOT.has(id) })
  }
  // The halves lie on the line through both their tidelines, broken ends meeting at the hull's middle, the bow towards +t. With local +x along the shore a negative roll turns the deck (local +y) inland, so the stern, turned end for end, rolls the other way.
  const lean = Math.atan2(bowS - sternS, bowL - sternL)
  const ax = tx * Math.cos(lean) + nx * Math.sin(lean), az = tz * Math.cos(lean) + nz * Math.sin(lean)
  const mid = at(hullS, WRECK.offset + (bowHalf - sternHalf) / 2)
  const hull = (id, u, yaw, roll) => {
    const { hx, hz } = half[id]
    pieces.push({ id, x: mid.x + ax * u, z: mid.z + az * u, yaw, roll, sink: WRECK.sink, r: Math.hypot(hx, hz), loot: false })
  }
  hull('hull-bow', bowHalf - WRECK.overlap / 2, along(ax, az), -WRECK.roll)
  hull('hull-stern', -sternHalf + WRECK.overlap / 2, along(-ax, -az), WRECK.roll)
  // The mast stood on the deck, so with the deck to the cove it lies up the shingle; the yard beside it.
  const mastLen = half['mast-broken'].hx
  put('mast-broken', hullS + 3 + mastLen, WRECK.offset + 2, along(nx * 0.97 + tx * 0.26, nz * 0.97 + tz * 0.26))
  put('yard-sail', hullS + 4 + half['yard-sail'].hx, WRECK.offset - 4, along(nx * 0.9 - tx * 0.44, nz * 0.9 - tz * 0.44))
  // The sailcloth over the shipmate (beat 4), up the shingle past the stern.
  put('sailcloth-heap', hullS + 8, WRECK.offset - 13, rand() * Math.PI * 2)
  const taken = pieces.map((p) => ({ x: p.x, z: p.z, r: p.r }))
  // The mast and yard are long: their footprints are their own lines, sampled every metre.
  for (const p of pieces.slice(2, 4)) {
    const c = Math.cos(p.yaw), sn = -Math.sin(p.yaw), hx = half[p.id].hx
    for (let u = -hx; u <= hx; u++) taken.push({ x: p.x + c * u, z: p.z + sn * u, r: half[p.id].hz })
  }
  // The hull halves likewise along the tideline.
  for (const p of pieces.slice(0, 2)) {
    const c = Math.cos(p.yaw), sn = -Math.sin(p.yaw), hx = half[p.id].hx
    for (let u = -hx; u <= hx; u += 2) taken.push({ x: p.x + c * u, z: p.z + sn * u, r: 2.5 })
  }
  const clear = (x, z, r) => !wet(x, z) && Math.hypot(x - spawn.x, z - spawn.z) > WRECK.keep + r && taken.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + r + 0.3)
  for (const [id, n] of CARGO) {
    let placed = 0
    for (let tries = 0; tries < 200 && placed < n; tries++) {
      const l = WRECK.offset + (rand() * 2 - 1) * WRECK.fan
      const s = tideAt(l) - WRECK.out + WRECK.spill[0] + rand() * (WRECK.spill[1] - WRECK.spill[0])
      const p = at(s, l)
      const r = Math.hypot(half[id].hx, half[id].hz)
      if (!clear(p.x, p.z, r)) continue
      put(id, s, l, rand() * Math.PI * 2)
      taken.push({ x: p.x, z: p.z, r })
      placed++
    }
    if (placed < n) throw new Error(`layoutOpeningWreck: room for ${placed} of ${n} ${id}`)
  }
  // Beat 2's survivor drags a crate out of the surf past the bow.
  const bowEnd = WRECK.offset + 2 * bowHalf + 3
  const bowTide = tideAt(bowEnd + 1.2)
  put('crate', bowTide + 0.5, bowEnd, rand() * Math.PI * 2)
  const anchors = { hull: mid, survivor: at(bowTide + 1.5, bowEnd + 1.2), sailcloth: at(hullS + 8, WRECK.offset - 13) }
  for (const p of [...pieces, ...Object.values(anchors)]) {
    const d = Math.hypot(p.x - spawn.x, p.z - spawn.z) + (p.r ?? 0)
    if (d > OPENING.clear) throw new Error(`layoutOpeningWreck: ${p.id ?? 'an anchor'} reaches ${d.toFixed(0)} m from the spawn, past the opening's ${OPENING.clear} m clearing`)
  }
  return { pieces, anchors }
}

const lerp = (a, b, t) => a + (b - a) * t
const along = (ax, az) => Math.atan2(-az, ax)

/**
 * The coast's wrecks as `{ id, state, setting, x, z, nx, nz, spacing, rock }`, (x, z) where the hull lies, (nx, nz) the coast's inland unit and `rock` its coastline's rockyShore; WRECK_SITE says where. `coast` is signed metres to the coastline (positive inland), `rocky` shore.js's rockyShore, `biome` the biome id, `surface` the ground, `keepOut(x, z, r)` whether a sited place is within, `nearWay(x, z, r)` whether a road or trail is, and `spawn` the opening cove. Deterministic from `seed`.
 */
export function siteWrecks({ seed, coast, rocky, biome, surface, keepOut, nearWay, spawn }) {
  const S = WRECK_SITE
  const rand = hash(seed, 9127)
  const edge = WORLD_HALF - 150
  const all = []
  for (let gz = -edge; gz < edge; gz += S.grid) for (let gx = -edge; gx < edge; gx += S.grid) {
    let x = gx + rand() * S.grid, z = gz + rand() * S.grid
    const order = rand()
    if (Math.abs(coast(x, z)) > S.grid) continue
    for (let k = 0; k < 3; k++) {
      const d = coast(x, z), ux = (coast(x + 4, z) - coast(x - 4, z)) / 8, uz = (coast(x, z + 4) - coast(x, z - 4)) / 8, g2 = ux * ux + uz * uz
      if (g2 < 0.25) break
      x -= (d * ux) / g2
      z -= (d * uz) / g2
    }
    if (Math.abs(coast(x, z)) > 2 || biome(x, z) === 'swamp') continue
    const ux = coast(x + 20, z) - coast(x - 20, z), uz = coast(x, z + 20) - coast(x, z - 20), g = Math.hypot(ux, uz)
    if (g === 0) continue
    const nx = ux / g, nz = uz / g
    const spot = spotAt(x, z, nx, nz, surface)
    if (spot === null) continue
    all.push({ ...spot, nx, nz, order, rock: rocky(x, z), spacing: lerp(S.spacing[0], S.spacing[1], smoothstep(S.windward[0], S.windward[1], nx)) })
  }
  const wrecks = []
  const free = (c) => !keepOut(c.x, c.z, S.r) && !nearWay(c.x, c.z, S.way) && wrecks.every((w) => Math.hypot(w.x - c.x, w.z - c.z) >= (w.spacing + c.spacing) / 2)
  const mid = (S.promise[0] + S.promise[1]) / 2
  const promise = all
    .filter((c) => { const d = Math.hypot(c.x - spawn.x, c.z - spawn.z); return d >= S.promise[0] && d <= S.promise[1] })
    .sort((a, b) => Math.abs(Math.hypot(a.x - spawn.x, a.z - spawn.z) - mid) - Math.abs(Math.hypot(b.x - spawn.x, b.z - spawn.z) - mid))
    .find(free)
  if (promise === undefined) throw new Error('siteWrecks: no coast for a wreck within sight of the opening')
  wrecks.push(promise)
  for (const c of all.filter((c) => c.rock >= S.rocky).sort((a, b) => a.order - b.order)) if (free(c)) wrecks.push(c)
  return wrecks.map((c) => {
    const states = WRECK_STATES[c.setting]
    const state = states[Math.floor(hash(c.x, c.z, 4421)() * states.length)]
    return { id: `${Math.round(c.x)},${Math.round(c.z)}`, state, setting: c.setting, x: c.x, z: c.z, nx: c.nx, nz: c.nz, spacing: c.spacing, rock: c.rock }
  })
}

// Where on the coast at (x, z) a wreck lies, seaward on the shelf or else inland in a cove, as { x, z, setting }, or null.
function spotAt(x, z, nx, nz, surface) {
  const { shelf, cove } = WRECK_SITE
  const inside = (v, [a, b]) => v >= a && v <= b
  // A broken hull's halves reach WRECK_SITE.span m along the shore either side of the spot.
  const spanned = (px, pz, range) => [-1, -0.5, 0.5, 1].every((f) => inside(surface(px - nz * f * WRECK_SITE.span, pz + nx * f * WRECK_SITE.span), range))
  for (let s = shelf.reach[0]; s <= shelf.reach[1]; s += 2) {
    const px = x - nx * s, pz = z - nz * s
    if (inside(surface(px, pz), shelf.ground) && inside(surface(px - nx * 4, pz - nz * 4), shelf.ground) && spanned(px, pz, shelf.ground)) return { x: px, z: pz, setting: 'shelf' }
  }
  for (let s = cove.reach[0]; s <= cove.reach[1]; s += 2) {
    const px = x + nx * s, pz = z + nz * s
    const h = surface(px, pz)
    const slope = Math.hypot(surface(px + 4, pz) - surface(px - 4, pz), surface(px, pz + 4) - surface(px, pz - 4)) / 8
    if (inside(h, cove.ground) && slope <= cove.slope && spanned(px, pz, [shelf.ground[0], cove.ground[1]])) return { x: px, z: pz, setting: 'cove' }
  }
  return null
}

/**
 * A sited wreck (siteWrecks) laid by its state, as layoutOpeningWreck's pieces.
 * `half` is a piece's half extents as loaded and `surface` the ground, which the
 * strewn pieces keep to where it is level enough to lie on. Throws where a wreck
 * finds room for no salvage.
 */
export function layoutWreck(site, { half, surface }) {
  const { nx, nz } = site
  const tx = -nz, tz = nx
  const at = (s, l) => ({ x: site.x + nx * s + tx * l, z: site.z + nz * s + tz * l })
  const rand = hash(site.x, site.z, 5113)
  const turn = (skew) => (rand() * 2 - 1) * skew
  const pieces = []
  const taken = []
  const put = (id, p, yaw, roll, sink) => {
    const { hx, hz } = half[id]
    pieces.push({ id, x: p.x, z: p.z, yaw, roll, sink, r: Math.hypot(hx, hz), loot: LOOT.has(id) })
    // A long piece's footprint is its own line, sampled every metre.
    const c = Math.cos(yaw), sn = -Math.sin(yaw)
    if (hx > 2 * hz) for (let u = -hx + hz; u <= hx - hz; u++) taken.push({ x: p.x + c * u, z: p.z + sn * u, r: hz })
    else taken.push({ x: p.x, z: p.z, r: Math.hypot(hx, hz) })
  }
  let cargo
  if (site.state === 'broken') {
    const gap = lerp(BROKEN.gap[0], BROKEN.gap[1], rand())
    const yaw = along(tx, tz)
    put('hull-bow', at(0, gap / 2 + half['hull-bow'].hx), yaw + turn(BROKEN.skew), -WRECK.roll, WRECK.sink)
    put('hull-stern', at(0, -gap / 2 - half['hull-stern'].hx), yaw + Math.PI + turn(BROKEN.skew), WRECK.roll, WRECK.sink)
    cargo = BROKEN.cargo
  } else {
    const A = AGED[site.state]
    if (A === undefined) throw new Error(`layoutWreck: no wreck state named ${site.state}`)
    put(A.hull, at(0, 0), along(tx, tz) + (rand() < 0.5 ? 0 : Math.PI) + turn(A.skew), 0, A.sink)
    cargo = A.cargo
  }
  const level = (x, z, hx, hz, yaw) => {
    const c = Math.cos(yaw), sn = -Math.sin(yaw)
    let lo = Infinity, hi = -Infinity
    for (const [u, w] of [[0, 0], [-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
      const h = surface(x + c * u - sn * w, z + sn * u + c * w)
      lo = Math.min(lo, h)
      hi = Math.max(hi, h)
    }
    return lo >= BROKEN.ground[0] && hi <= BROKEN.ground[1] && hi - lo < BROKEN.rough
  }
  for (const [id, n, chance] of cargo) {
    const { hx, hz } = half[id]
    for (let k = 0; k < n; k++) {
      if (rand() >= chance) continue
      for (let tries = 0; tries < 60; tries++) {
        const p = at(lerp(BROKEN.spill[0], BROKEN.spill[1], rand()), (rand() * 2 - 1) * BROKEN.fan)
        const yaw = rand() * Math.PI * 2
        const c = Math.cos(yaw), sn = -Math.sin(yaw)
        const line = hx > 2 * hz ? [-hx + hz, 0, hx - hz] : [0]
        if (!line.every((u) => taken.every((q) => Math.hypot(q.x - p.x - c * u, q.z - p.z - sn * u) > q.r + (line.length > 1 ? hz : Math.hypot(hx, hz)) + 0.3))) continue
        if (!level(p.x, p.z, hx, hz, yaw)) continue
        put(id, p, yaw, 0, 0)
        break
      }
    }
  }
  if (!pieces.some((p) => p.loot)) throw new Error(`layoutWreck: the ${site.state} wreck at ${site.id} has room for no salvage`)
  return { pieces }
}

// Salvage (DESIGN §42, Salvage): a loot piece holds `draws` of the basics, drawn by weight, a coin draw `coin` coins; and at odds `rare` by kind one precious thing, never on the opening wreck. Taken, it fills again with a fresh roll `restock` in-game days later.
export const SALVAGE = {
  restock: 3,
  draws: { crate: [1, 3], barrel: [1, 2], 'sea-chest': [2, 4] },
  basics: [['rope', 3], ['food', 4], ['lantern-oil', 2], ['coin', 3], ['empty-pocket', 0.3]],
  coin: [2, 8],
  rare: { crate: 0.02, barrel: 0.01, 'sea-chest': 0.08 },
  precious: [['sealed-pocket', 2], ['egg', 1], ['builder-relic', 1]],
}

const pick = (table, r) => {
  let w = r * table.reduce((s, [, v]) => s + v, 0)
  for (const [item, v] of table) if ((w -= v) < 0) return item
  return table.at(-1)[0]
}

/** What the `k`th loot piece (a `kind` in LOOT) of wreck `id` holds at its `stocking`th filling, 0 the first, as [{ item, n }]. */
export function salvageRoll(id, k, kind, stocking) {
  const draws = SALVAGE.draws[kind]
  if (draws === undefined) throw new Error(`salvageRoll: a ${kind} holds no salvage`)
  let h = 0
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 2654435761)
  const rand = hash(h >>> 8, k, stocking, 3301)
  const got = new Map()
  const n = draws[0] + Math.floor(rand() * (draws[1] - draws[0] + 1))
  for (let i = 0; i < n; i++) {
    const item = pick(SALVAGE.basics, rand())
    const c = item === 'coin' ? SALVAGE.coin[0] + Math.floor(rand() * (SALVAGE.coin[1] - SALVAGE.coin[0] + 1)) : 1
    got.set(item, (got.get(item) ?? 0) + c)
  }
  if (id !== 'opening' && rand() < SALVAGE.rare[kind]) got.set(pick(SALVAGE.precious, rand()), 1)
  return [...got].map(([item, n]) => ({ item, n }))
}

/** Which loot pieces have been taken and when, so each fills again SALVAGE.restock days later. Session memory for now; DESIGN §42's loot ledger is to save and share it. */
export class SalvageLedger {
  constructor() {
    // `${wreck}#${k}` -> { day, stocking } of its last taking.
    this.taken = new Map()
  }

  /** What the piece holds on `day`, or null while it is still empty. */
  stock(id, k, kind, day) {
    const t = this.taken.get(`${id}#${k}`)
    if (t !== undefined && day < t.day + SALVAGE.restock) return null
    return salvageRoll(id, k, kind, t === undefined ? 0 : t.stocking + 1)
  }

  /** Empties the piece on `day`, returning what it held, or null when it was empty. */
  take(id, k, kind, day) {
    const items = this.stock(id, k, kind, day)
    if (items === null) return null
    const t = this.taken.get(`${id}#${k}`)
    this.taken.set(`${id}#${k}`, { day, stocking: t === undefined ? 0 : t.stocking + 1 })
    return items
  }
}
