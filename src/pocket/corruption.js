// The corruption zones (design/pocket/systems/corruption.md): each surface biome's zones, each a seed with its Guardian and the ground the goo holds round it, sited from SEED on the island's queries, and the corrupted cave systems. Three-free; held to the doc by scripts/check-pocket-corruption.mjs.

import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { Noise } from '../sim/noise.js'
import { boxBlur } from '../v3/generate.js'
import { HABITATS, SURFACE, TIER_ORDER, UNSEEN, WATER } from './habitat.js'

export const CORRUPTION = {
  cell: 16, // metres per zone-grid cell
  share: 0.15, // of each biome's land the goo holds (bible §4)
  zones: [4, 6], perKm2: 1.2, // zones per biome: one per perKm2 of its land, clamped
  lloyd: 8, // relaxation rounds that spread a biome's seeds and centre each in its zone
  seed: { coast: 150, slope: 0.3, flat: 8, interior: 0.9 }, // where a seed may sit: metres inland, rise per metre across ±flat m, its biome's least share within border.blur m
  clear: { town: 150, opening: 600 }, // metres past a town's radius, and round the opening, the goo never reaches
  warp: { amp: 1.6, scale: 300 }, // the flood's cost per metre is exp(amp * noise) at this wavelength, so edges wander
  border: { blur: 96, cost: 2.0 }, // across a border, cost per metre climbs by exp(cost * other biomes' share within blur m)
  size: [0.4, 2.0], // each zone's reach and share of its biome's goo, relative to its biome's others
  guardian: ['F', 'S', 'C'], // the tiers a Guardian's base is drawn from, best first; never an apex (the wardens' kin)
  caverns: { perSystems: 15, spacing: 900, jitter: 0.1 }, // one corrupted system per perSystems open ones, the deepest first, spacing m apart
}

const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]

/**
 * The island's zones. `biome(x, z)` is the biome id, `coast(x, z)` signed metres inland, `surface(x, z)` the height, `wet(x, z)` whether it is under fresh water, `towns` the plan's `{ x, z, radius }`, `opening` the spawn `{ x, z }`, `half` the box's half-width. Returns `{ zones, grid, used }`, `used` the Guardian families taken: each zone `{ id, index, biome, seed: { x, z, y }, guardian: { family, form }, cells, km2 }`; `grid` is `{ n, cell, half, zone, depth }`, `zone` a Uint8Array of index + 1 (0 clean) and `depth` 0 at a zone's edge to 255 at its seed.
 */
export function planCorruption({ seed, biome, coast, surface, wet, towns, opening, half }) {
  const C = CORRUPTION
  const n = Math.floor((2 * half) / C.cell)
  const at = (i) => -half + (i + 0.5) * C.cell
  const cls = new Int8Array(n * n).fill(-1)
  const open = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = at(i), z = at(j)
    if (coast(x, z) < 0) continue
    const k = j * n + i
    cls[k] = SURFACE.indexOf(biome(x, z))
    if (Math.hypot(x - opening.x, z - opening.z) < C.clear.opening) continue
    if (towns.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius + C.clear.town)) continue
    open[k] = 1
  }
  const flat = (x, z) => Math.hypot(surface(x + C.seed.flat, z) - surface(x - C.seed.flat, z), surface(x, z + C.seed.flat) - surface(x, z - C.seed.flat)) / (2 * C.seed.flat) <= C.seed.slope
  const seats = (k) => open[k] && coast(at(k % n), at((k / n) | 0)) >= C.seed.coast && !wet(at(k % n), at((k / n) | 0)) && flat(at(k % n), at((k / n) | 0))

  // Each biome's soft share of the land round every cell, so a zone's flood climbs in cost across a border rather than stopping at it.
  const own = SURFACE.map((_, b) => boxBlur(Float32Array.from(cls, (c) => (c === b ? 1 : 0)), n, Math.round(C.border.blur / C.cell)))
  for (let k = 0; k < n * n; k++) {
    let sum = 0
    for (const w of own) sum += w[k]
    if (sum > 0) for (const w of own) w[k] /= sum
  }
  const noise = new Noise(hash32(seed, 4409))
  const warp = new Float32Array(n * n)
  for (let k = 0; k < n * n; k++) if (open[k]) warp[k] = C.cell * Math.exp(C.warp.amp * noise.fbm(at(k % n) / C.warp.scale, at((k / n) | 0) / C.warp.scale, 3))

  const zones = [], seeds = [], size = [], land = SURFACE.map(() => 0)
  const used = new Set()
  for (let k = 0; k < n * n; k++) if (cls[k] >= 0) land[cls[k]]++
  for (let b = 0; b < SURFACE.length; b++) {
    const cells = []
    for (let k = 0; k < n * n; k++) if (cls[k] === b && open[k]) cells.push(k)
    const count = Math.max(C.zones[0], Math.min(C.zones[1], Math.round((land[b] * C.cell * C.cell) / 1e6 / C.perKm2)))
    const rand = mulberry32(hash32(seed, 6151, b))
    const guardians = pickGuardians(count, rand, used, (H) => H.biomes.includes(SURFACE[b]) && H.biomes.length < SURFACE.length && !H.ground.every((g) => WATER.includes(g)), SURFACE[b])
    relax(cells, count, n, rand, C.lloyd).forEach((k0, s) => {
      const k = nearestSeat(k0, cells, n, (q) => own[b][q] >= C.seed.interior && seats(q), SURFACE[b]), x = at(k % n), z = at((k / n) | 0)
      zones.push({ id: `${SURFACE[b]}${s}`, index: zones.length, biome: SURFACE[b], seed: { x, z, y: surface(x, z) }, guardian: guardians[s], cells: 0, km2: 0 })
      seeds.push(k)
      size.push(C.size[0] + rand() * (C.size[1] - C.size[0]))
    })
  }
  const home = zones.map((z) => SURFACE.indexOf(z.biome))
  const cost = flood(seeds, size, (k) => open[k] === 1, n, (k, s) => warp[k] * Math.exp(C.border.cost * (1 - own[home[s]][k])))
  // Each zone takes its quota of its biome's share, weighted by size, as the cheapest cells it reached, wherever they lie; a cell's flood predecessor is cheaper and its own, so each zone is one piece. A biome-wide cost cut instead starves a zone seeded on dear ground to a sliver.
  const zone = new Uint8Array(n * n), depth = new Uint8Array(n * n)
  const reached = zones.map(() => [])
  for (let k = 0; k < n * n; k++) if (cost.owner[k] >= 0) reached[cost.owner[k]].push(k)
  for (const r of reached) r.sort((p, q) => cost.d[p] - cost.d[q])
  for (let b = 0; b < SURFACE.length; b++) {
    // A zone hemmed in below its quota takes all it reached, and the rest of the share goes to its biome's others.
    const mine = zones.filter((z) => home[z.index] === b).sort((p, q) => reached[p.index].length / size[p.index] - reached[q.index].length / size[q.index])
    let left = Math.round(land[b] * C.share), weight = mine.reduce((a, z) => a + size[z.index], 0)
    for (const z of mine) {
      const r = reached[z.index], take = Math.min(r.length, Math.round((left * size[z.index]) / weight))
      const limit = cost.d[r[take - 1]]
      for (let t = 0; t < take; t++) {
        zone[r[t]] = z.index + 1
        depth[r[t]] = Math.round(255 * (1 - cost.d[r[t]] / limit))
      }
      z.cells = take
      left -= take; weight -= size[z.index]
    }
  }
  for (const z of zones) z.km2 = (z.cells * C.cell * C.cell) / 1e6
  if (zones.length > 255) throw new Error(`planCorruption: ${zones.length} zones overflow the Uint8 grid`)
  return { zones, grid: { n, cell: C.cell, half, zone, depth }, used }
}

/** planCorruption on the island as the game and the gate hold it: `biome(x, z)` the biome id, `coast` a CoastDistance, `field` the V2Height, `layers` its Layers with the world plan applied. */
export function planIslandCorruption({ seed, biome, coast, field, layers, towns, opening, half }) {
  const surface = (x, z) => field.heightAt(x, z)
  const wet = (x, z) => { const level = layers.waterLevelAt(x, z); return level !== null && surface(x, z) < level + 0.3 }
  return planCorruption({ seed, biome, coast: (x, z) => coast.at(x, z), surface, wet, towns, opening, half })
}

/**
 * The corrupted cave systems: the deepest of `systems` (main.js siteCaves', each with its CavernQuery `ground`), none with a town cellar, a hermit's door (siteCaveHermits) or a mouth near the `opening`, spread CORRUPTION.caverns.spacing apart. `used` is the surface plan's set of Guardian families, which these extend. Each zone is `{ id, biome: 'caverns', system, guardian }`; where in the system its seed lies is caveGoo's.
 */
export function planCavernZones({ seed, systems, mouths, opening, used }) {
  const C = CORRUPTION.caverns
  const rand = mulberry32(hash32(seed, 6151, 0xcafe))
  const open = systems.filter((s) => s.mouths.length > 0 && s.cellars.length === 0 && s.hermits.length === 0 && s.mouths.every((k) => Math.hypot(mouths[k].x - opening.x, mouths[k].z - opening.z) >= CORRUPTION.clear.opening))
  const count = Math.max(CORRUPTION.zones[0], Math.min(CORRUPTION.zones[1], Math.round(open.length / C.perSystems)))
  const ranked = open.map((s) => ({ s, key: s.ground.deep + C.jitter * rand() })).sort((p, q) => q.key - p.key)
  const picked = []
  for (const { s } of ranked) if (picked.length < count && picked.every((p) => Math.hypot(p.cx - s.cx, p.cz - s.cz) >= C.spacing)) picked.push(s)
  if (picked.length < count) throw new Error(`planCavernZones: ${picked.length} of ${count} systems clear of each other`)
  const guardians = pickGuardians(count, rand, used, (H) => H.ground.every((g) => g === 'cave' || g === 'depths'), 'caverns')
  return picked.map((s, i) => ({ id: `caverns${i}`, biome: 'caverns', system: s.id, guardian: guardians[i] }))
}

/** Where the goo lies in a corrupted cave's `graph` (planCave's): its seed is the node farthest along the passages from every mouth, and each node's depth runs 1 there to 0 at the mouths. Returns `{ seed, depth }`, depth a Float32Array per node. */
export function caveGoo(graph) {
  const { nodes, edges } = graph
  const adj = nodes.map(() => [])
  for (const e of edges) {
    const len = Math.hypot(nodes[e.a].x - nodes[e.b].x, nodes[e.a].y - nodes[e.b].y, nodes[e.a].z - nodes[e.b].z)
    adj[e.a].push([e.b, len]); adj[e.b].push([e.a, len])
  }
  const d = new Float64Array(nodes.length).fill(Infinity), heap = new Heap()
  for (const m of nodes) if (m.kind === 'mouth') { d[m.i] = 0; heap.push(0, m.i) }
  while (heap.size) {
    const [dk, k] = heap.pop()
    if (dk > d[k]) continue
    for (const [q, len] of adj[k]) if (dk + len < d[q]) { d[q] = dk + len; heap.push(d[q], q) }
  }
  let seed = -1
  for (let i = 0; i < nodes.length; i++) if (d[i] < Infinity && (seed < 0 || d[i] > d[seed])) seed = i
  return { seed, depth: Float32Array.from(d, (v) => (v === Infinity ? 0 : v / d[seed])) }
}

/** The zone index at (x, z) and its depth 0..1 (1 at the seed), or null where the ground is clean. */
export function corruptionAt({ n, cell, half, zone, depth }, x, z) {
  const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell)
  if (i < 0 || j < 0 || i >= n || j >= n) throw new Error(`corruptionAt: (${x}, ${z}) is outside the grid`)
  const k = j * n + i
  return zone[k] === 0 ? null : { zone: zone[k] - 1, depth: depth[k] / 255 }
}

/** Whether any zone cell lies within `r` metres of (x, z); a point off the grid counts as clean. */
export function corruptionNear({ n, cell, half, zone }, x, z, r) {
  const i0 = Math.max(0, Math.floor((x - r + half) / cell)), i1 = Math.min(n - 1, Math.floor((x + r + half) / cell))
  const j0 = Math.max(0, Math.floor((z - r + half) / cell)), j1 = Math.min(n - 1, Math.floor((z + r + half) / cell))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (zone[j * n + i] !== 0) return true
  return false
}

// `count` cells of `cells` spread by Lloyd relaxation: each round every cell joins its nearest seed and each seed moves to the cell nearest its members' centroid.
function relax(cells, count, n, rand, rounds) {
  if (cells.length < count) throw new Error(`planCorruption: ${cells.length} open cells for ${count} zones`)
  let seeds = []
  while (seeds.length < count) {
    const k = cells[(rand() * cells.length) | 0]
    if (!seeds.includes(k)) seeds.push(k)
  }
  for (let r = 0; r < rounds; r++) {
    const sx = new Float64Array(count), sz = new Float64Array(count), m = new Float64Array(count)
    for (const k of cells) {
      const i = k % n, j = (k / n) | 0
      let best = 0, bd = Infinity
      for (let s = 0; s < count; s++) {
        const d = (i - (seeds[s] % n)) ** 2 + (j - ((seeds[s] / n) | 0)) ** 2
        if (d < bd) { bd = d; best = s }
      }
      sx[best] += i; sz[best] += j; m[best]++
    }
    seeds = seeds.map((k, s) => (m[s] === 0 ? k : nearest(cells, n, sx[s] / m[s], sz[s] / m[s], () => true)))
  }
  return seeds
}

function nearest(cells, n, ci, cj, ok) {
  let best = -1, bd = Infinity
  for (const k of cells) {
    const d = (k % n - ci) ** 2 + (((k / n) | 0) - cj) ** 2
    if (d < bd && ok(k)) { bd = d; best = k }
  }
  return best
}

function nearestSeat(k, cells, n, seats, biome) {
  const s = nearest(cells, n, k % n, (k / n) | 0, seats)
  if (s < 0) throw new Error(`planCorruption: the ${biome} has no ground a seed can sit on`)
  return s
}

// Multi-source Dijkstra over the cells `inside` admits, `step(k, s)` source s's cost per metre at cell k, divided by its `size`. Returns per cell the cost `d` and the source `owner` (-1 unreached).
function flood(sources, size, inside, n, step) {
  const d = new Float64Array(n * n).fill(Infinity), owner = new Int16Array(n * n).fill(-1)
  const heap = new Heap()
  sources.forEach((k, s) => { d[k] = 0; owner[k] = s; heap.push(0, k) })
  while (heap.size) {
    const [dk, k] = heap.pop()
    if (dk > d[k]) continue
    const i = k % n, j = (k / n) | 0, s = owner[k], w = step(k, s) / size[s]
    for (const [di, dj, len] of STEPS) {
      const ii = i + di, jj = j + dj
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
      const q = jj * n + ii
      if (!inside(q)) continue
      const nd = dk + w * len
      if (nd < d[q]) { d[q] = nd; owner[q] = s; heap.push(nd, q) }
    }
  }
  return { d, owner }
}

// `count` distinct Guardian bases for `where`: the top form of a family `fits` admits, never an apex, from the best tier with enough families first, none reused across the island.
function pickGuardians(count, rand, used, fits, where) {
  const top = (f) => Object.entries(HABITATS[f].forms).reduce((a, e) => (TIER_ORDER.indexOf(e[1]) > TIER_ORDER.indexOf(a[1]) ? e : a))
  const pool = Object.keys(HABITATS).filter((f) => {
    const H = HABITATS[f]
    return fits(H) && !used.has(f) && !UNSEEN.includes(f) && !Object.values(H.forms).includes('A')
  })
  const out = []
  for (const tier of CORRUPTION.guardian) {
    const tierPool = pool.filter((f) => top(f)[1] === tier)
    while (tierPool.length && out.length < count) {
      const f = tierPool.splice((rand() * tierPool.length) | 0, 1)[0]
      out.push({ family: f, form: top(f)[0] })
      used.add(f)
    }
  }
  if (out.length < count) throw new Error(`planCorruption: the ${where} has ${out.length} Guardian bases for ${count} zones`)
  return out
}

class Heap {
  constructor() { this.k = []; this.v = [] }
  get size() { return this.k.length }
  push(key, val) {
    const { k, v } = this
    let i = k.length
    k.push(key); v.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= key) break
      k[i] = k[p]; v[i] = v[p]; i = p
    }
    k[i] = key; v[i] = val
  }
  pop() {
    const { k, v } = this
    const top = [k[0], v[0]], lk = k.pop(), lv = v.pop()
    if (k.length) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= k.length) break
        if (c + 1 < k.length && k[c + 1] < k[c]) c++
        if (k[c] >= lk) break
        k[i] = k[c]; v[i] = v[c]; i = c
      }
      k[i] = lk; v[i] = lv
    }
    return top
  }
}
