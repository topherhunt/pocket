// A v5 room on the island's one continuous ground (design/pocket/09-terrain-v5.md "One sheet"). The base ground and every border between two rooms come from island coordinates alone, so neighbouring patches agree at their seam; each room draws its walk graph, then terraces its ground into one walkable sheet broken by cliffs, well inside its cell. Returns sculpt()'s shape, so mesh, verify, scatter and the island read it alike. Three-free.
import { mulberry32, smoothstep } from '../sim/mathx.js'
import { Noise } from '../sim/noise.js'
import { hash32 } from '../sim/score.js'
import { KIND, MOVE, dist2 } from './sculpt.js'
import { ROOM5, islandLabel } from './room-lab.js'
import { styleOf } from './style.js'
import { LAYER, biomeLayer, snapGround } from '../world/ground-layers.js'
import { spans } from './verify.js'
import { SWAMP_WATER, carveSwamp } from './swamp-water.js'
import { carveAt, peaksOf } from './peaks.js'

export const TERRA = {
  bench: [0.75, 1.2], // a room's grade times this, varying over 110 m, so it climbs in gentler and steeper stretches
  cliff: 4.2, // a border whose two rooms stand this far apart is an open cliff; under it a ridge, ravine, river or thicket closes the line
  link: 20, spill: 4, // lattice pairs this near a door hold both rooms at one height; a room's field runs on this many lattice cells past its line
  shore: 1.5, seaFloor: -7, // land stands at least this far above the sea
  shelf: 14, // a beach's sand runs this far out under the water before the sea floor drops away
  banks: false, // high banks (style.js shore `high`, cliffs of 4.6 m to `tall` into the sea) stand only with this on. 00-requirements.md allows them (water depth cancels as much fall; the player is held back from deadly edges until swimming), but verify.js still reads the sea floor as rock, so it stays off until verify credits water depth
  door: 7, // half-width of a door's opening through its border
  clear: 13, // rock walls keep this far from every border and shore, outside the seam both rooms must agree on
  fade: [12, 30], // terraces grow in over this distance from every border and shore, so both rooms see the bare base ground at their seam
  neck: 8, spit: 4, // a replanned room joins its glade clusters over the widest ground that links them, a corridor never nearer a border than `neck` (an exit's `spit` on a thin spit)
  inner: 20, // glades keep this far from every border and shore, corridors 4 m less
  spacing: 34, // glades go farthest-first until the next would sit under this from every node
  wide: 4.5, // the widest corridor's half-width
  walled: 0.8, // the share of faces between corridors walled off
  ramp: 0.3, loop: 70, // the steepest a corridor climbs a cliff line; how far apart a bench cliff's ramps stand
  band: 1.8, lean: 0.58, // a rugged face turns every `band` metres of height, leaning back or out by up to `lean` (30 degrees)
}
export const BORDER_KINDS = ['ridge', 'ravine', 'river', 'thicket']
export const DECK_KINDS = ['log', 'planks', 'rope', 'stone']
export const CROSS_LEAST = { desert: 0, swamp: 0, canyon: 3, jungle: 3, forest: 3, snow: 3 } // the fewest crossings a room of each biome holds
const WOOD = [0.45, 0.32, 0.2], WATER = [0.16, 0.3, 0.38]

const swell = new Noise(0x7e40), wobble = new Noise(0x7e41), facet = new Noise(0x7e42), cells = new Noise(0x7e43), coastN = new Noise(0x7e44), benchN = new Noise(0x7e45)
const u01 = (...v) => (hash32(...v) >>> 0) / 4294967296
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const tri = (x) => 4 * Math.abs(x - Math.floor(x) - 0.5) - 1
const smax = (a, b) => 0.5 * (a + b + Math.sqrt((a - b) ** 2 + 1))
const weighted = (keys, w, u) => {
  const total = keys.reduce((t, k) => t + (w[k] ?? 0), 0)
  if (!(total > 0)) throw new Error(`no weight among ${keys.join(' ')}`)
  let acc = 0
  for (const k of keys) { acc += (w[k] ?? 0) / total; if (u < acc) return k }
  return keys.findLast((k) => w[k] > 0)
}

// The coast at island point (gx, gz) under shore dials (style.js `shore`, blended across room borders): w, how rocky (0 beach, 1 rock), and the rock's height over the sea. The coast noise's rank (its CDF) is what crosses the thresholds, so `rocky` is the share of coast that turns rocky and `high` the share of that standing as high banks (only under TERRA.banks); a bank starts at 4.6 m beside its 1.9-2.5 m ledge, never a 3-4 m drop.
let coastCdf = null
export function shoreAt(gx, gz, { rocky, high, tall }) {
  coastCdf ??= Float32Array.from({ length: 4001 }, (_, i) => coastN.simplex2(4000 * u01(0x7e44, i, 0), 4000 * u01(0x7e44, i, 1))).sort()
  const v = coastN.simplex2(gx / 70, gz / 70)
  let a = 0, b = coastCdf.length
  while (a < b) { const m = (a + b) >> 1; if (coastCdf[m] < v) a = m + 1; else b = m }
  const r = a / coastCdf.length, tb = 1 - rocky, th = TERRA.banks ? Math.max(1 - rocky * high, tb + 0.3) : 2
  // The fade on `rocky` keeps a beach biome (rocky 0) all sand; it is slow because a beach room's mix with a rocky neighbour 20 m off climbs about 0.04 per metre, and a faster fade steps the waterline a forbidden metre between pixels.
  const w = clamp((r - tb) / 0.3 + 0.5, 0, 1) * smoothstep(0, 0.4, rocky)
  return { w, top: r >= th ? 4.6 + (tall - 4.6) * smoothstep(th, th + 0.25, r) : 2.2 + 0.25 * wobble.simplex2(gx / 40 - 3, gz / 40 + 8) }
}

const bases = new WeakMap()
// The island's ground before any room shapes it (09-terrain-v5.md "One sheet", Ground): at(gx, gz, l), room l's own field at an island point. The island's mass is the highest ground that starts at the shore and climbs no faster than its biome's `grade` (benched, and up to TERRA.ramp on the apron of a door, style.js `apron`), meets a neighbour's at their door, and elsewhere along a shared line stands at most the gentler biome's `step` over it; the ground is that mass with its valleys cut (peaks.js carveAt), settled again by the same rules. terraOnce turns a line's difference into the border's cliff, so a field runs on past its line for the other side to read. at.h holds the lattice heights, for peaks.js.
export function baseOf(macro, graph) {
  if (bases.has(graph)) return bases.get(graph)
  const m = macro.n, s = ROOM5.scale, cs = macro.cell * s, L = graph.label
  const X = (k) => macro.x(k % m) * s, Z = (k) => macro.z((k / m) | 0) * s, stepOf = (k) => styleOf(graph.rooms[L[k]].biome).step
  const g = Float32Array.from(L, (l, k) => (l < 0 ? 0 : styleOf(graph.rooms[l].biome).grade * (TERRA.bench[0] + (TERRA.bench[1] - TERRA.bench[0]) * (0.5 + 0.5 * benchN.simplex2(X(k) / 110, Z(k) / 110)))))
  const shore = (k) => { const i = k % m, j = (k / m) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (i + di < 0 || j + dj < 0 || i + di >= m || j + dj >= m || L[k + dj * m + di] < 0) return true; return false }
  // Doors on the lattice: the border pair nearest the edge's place, 20 m off any third room where it can (terraOnce's own rule, so the two land together), and every pair within TERRA.link of it.
  const links = new Map(), door = new Map()
  for (const e of graph.edges) {
    const pairs = []
    let best = null
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) for (const d of [1, m]) {
      const a = j * m + i, b = a + d
      if (!((L[a] === e.a && L[b] === e.b) || (L[a] === e.b && L[b] === e.a))) continue
      let third = 3 * cs
      for (let dj = -2; dj <= 3; dj++) for (let di = -2; di <= 3; di++) {
        const q = (j + dj) * m + i + di
        if (i + di >= 0 && j + dj >= 0 && i + di < m && j + dj < m && L[q] !== e.a && L[q] !== e.b) third = Math.min(third, Math.hypot(X(q) - (X(a) + X(b)) / 2, Z(q) - (Z(a) + Z(b)) / 2))
      }
      const x = (X(a) + X(b)) / 2, z = (Z(a) + Z(b)) / 2, c = Math.hypot(x - e.at[0] * s, z - e.at[1] * s) + 6 * Math.max(0, 20 - third)
      pairs.push({ a, b, x, z })
      if (!best || c < best.c) best = { c, x, z }
    }
    if (!best) throw new Error(`base: edge ${e.id} joins rooms ${e.a} and ${e.b} that share no line`)
    door.set(e.id, [best.x, best.z])
    for (const q of pairs) if (Math.hypot(q.x - best.x, q.z - best.z) <= TERRA.link) for (const [u, v] of [[q.a, q.b], [q.b, q.a]]) { if (!links.has(u)) links.set(u, []); links.get(u).push(v) }
    for (let k = 0; k < m * m; k++) {
      if (L[k] !== e.a && L[k] !== e.b) continue
      const reach = styleOf(graph.rooms[L[k]].biome).apron, d = Math.hypot(X(k) - best.x, Z(k) - best.z)
      if (d < reach) g[k] = Math.max(g[k], TERRA.ramp * (1 - d / reach))
    }
  }
  // The highest ground under `over` that keeps the rules above.
  const settle = (over) => {
    const h = Float64Array.from(L, (l, k) => (l < 0 ? Infinity : over(k))), heap = []
    for (let k = 0; k < m * m; k++) if (h[k] < Infinity) hpush(heap, h[k], k)
    while (heap.length) {
      const [c, k] = hpop(heap)
      if (c > h[k]) continue
      const i = k % m, j = (k / m) | 0, relax = (q, v) => { if (v < h[q] - 1e-9) { h[q] = v; hpush(heap, v, q) } }
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const q = (j + dj) * m + i + di
        if (!(di || dj) || i + di < 0 || j + dj < 0 || i + di >= m || j + dj >= m || L[q] < 0) continue
        relax(q, c + (L[q] === L[k] ? (Math.hypot(di, dj) * cs * (g[k] + g[q])) / 2 : Math.min(stepOf(k), stepOf(q))))
      }
      for (const q of links.get(k) ?? []) relax(q, c)
    }
    return h
  }
  const mass = settle((k) => (shore(k) ? TERRA.shore : Infinity))
  const h = settle((k) => Math.max(TERRA.shore, carveAt(X(k), Z(k), mass[k])))
  // A lattice quantity as each room's own field, run on TERRA.spill cells past its line by neighbour means.
  const spread = (v) => graph.rooms.map((r) => {
    const F = new Float32Array(m * m).fill(NaN)
    let i0 = m, i1 = 0, j0 = m, j1 = 0
    for (let k = 0; k < m * m; k++) if (L[k] === r.id) { F[k] = v[k]; i0 = Math.min(i0, k % m); i1 = Math.max(i1, k % m); j0 = Math.min(j0, (k / m) | 0); j1 = Math.max(j1, (k / m) | 0) }
    for (let pass = 1; pass <= TERRA.spill; pass++) {
      const add = []
      for (let j = Math.max(0, j0 - pass); j <= Math.min(m - 1, j1 + pass); j++) for (let i = Math.max(0, i0 - pass); i <= Math.min(m - 1, i1 + pass); i++) {
        const k = j * m + i
        if (F[k] === F[k]) continue
        let sum = 0, cnt = 0
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const v = i + di >= 0 && j + dj >= 0 && i + di < m && j + dj < m ? F[(j + dj) * m + i + di] : NaN; if (v === v) { sum += v; cnt++ } }
        if (cnt) add.push(k, sum / cnt)
      }
      for (let q = 0; q < add.length; q += 2) F[add[q]] = add[q + 1]
    }
    return F
  })
  const lerp = (F, gx, gz, l) => {
    const fx = clamp((gx / s - macro.origin) / macro.cell, 0, m - 1.001), fz = clamp((gz / s - macro.origin) / macro.cell, 0, m - 1.001)
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * m + i
    const v = (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - tz) + (F[k + m] * (1 - tx) + F[k + m + 1] * tx) * tz
    if (v !== v) throw new Error(`base: room ${l} has no ground at ${gx}, ${gz}`)
    return v
  }
  const fields = spread(h), at = (gx, gz, l) => (l < 0 ? -2 : lerp(fields[l], gx, gz, l))
  // Benches (09-terrain-v5.md "One sheet", Benches): how steeply each room's own ground climbs (within the room, eased over its neighbours), and per room the height of one bench, its biome's tread width at the room's upper-quartile slope; a room no steeper than its tread's lie has none.
  const side = (k, q) => (L[q] === L[k] ? q : k)
  const raw = Float32Array.from(L, (l, k) => {
    if (l < 0) return 0
    const i = k % m, j = (k / m) | 0, a = i > 0 ? side(k, k - 1) : k, b = i < m - 1 ? side(k, k + 1) : k, c = j > 0 ? side(k, k - m) : k, d = j < m - 1 ? side(k, k + m) : k
    return Math.hypot(a === b ? 0 : (h[b] - h[a]) / ((b - a) * cs), c === d ? 0 : (h[d] - h[c]) / (((d - c) / m) * cs))
  })
  const slopes = spread(Float32Array.from(L, (l, k) => {
    if (l < 0) return 0
    let sum = 0, cnt = 0
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const q = k + dj * m + di; if (L[q] === l) { sum += raw[q]; cnt++ } }
    return sum / cnt
  }))
  const benches = graph.rooms.map((r) => {
    const [tread, lie] = styleOf(r.biome).tread, own = [...raw.keys()].filter((k) => L[k] === r.id).map((k) => raw[k]).sort((a, b) => a - b), top = own[Math.floor(0.75 * own.length)]
    if (!(top > lie)) return null
    const dl = tread * top, phi = TERRA.shore - dl / 2
    // Every door stands mid-tread, where a bench leaves the ground as it was, so the two rooms meet there on the same ground.
    return { dl, phi, lie, doors: r.exits.map((e) => { const [x, z] = door.get(e), v = (lerp(fields[r.id], x, z, r.id) - phi) / dl; return [x, z, (0.5 - v + Math.floor(v)) * dl] }) }
  })
  // Room l's benched ground at an island point: { y, rise (the cliff's height, on its riser; 0 on a tread), v (the level count: whole numbers at riser centres) }. A bench takes the climb past its tread's lie as a cliff 8 up per metre at the tread's back.
  at.bench = (gx, gz, l) => {
    const b = at(gx, gz, l), p = l < 0 ? null : benches[l]
    if (!p) return { y: b, rise: 0, v: 0 }
    const g = Math.min(4, lerp(slopes[l], gx, gz, l)), gam = clamp(1 - p.lie / g, 0, 1), rho = gam / (gam + 8 / g - 1)
    let sh = 0, ws = 0
    for (const [x, z, d] of p.doors) { const w = 1 - smoothstep(15, 60, Math.hypot(gx - x, gz - z)); sh += w * d; ws += w }
    const v = (b + sh / Math.max(1, ws) - p.phi) / p.dl, f = v - Math.floor(v), up = f >= 1 - rho
    return { y: b + gam * p.dl * (up ? rho - 0.5 + ((f - 1 + rho) / rho) * (1 - rho) : 0.5 - f), rise: up ? gam * p.dl : 0, v: v + rho / 2 }
  }
  at.door = door
  at.h = h
  bases.set(graph, at)
  return at
}

// A rugged face's horizontal offset at height y, for a face from lo to hi: leaning back (negative) or out by a slope that turns every TERRA.band metres, seldom near plumb, bouncing off +-cap rather than standing plumb there (phi, the slopes' phase, drifts slowly enough across the face that neighbouring columns lean together; a faster phase breaks a face into plumb flutes). Its first `footH` metres and everything above `lip` only lean out, held at cap: a lean-back band there exposes a ledge the body steps or drops onto into verify's forbidden bands. So the free bands between lean back more often than not, by `back`, to even out the face.
function off(lo, hi, phi, y, cap, lip, back, footH) {
  const top = Math.min(y, hi), foot = lo + footH
  let o = 0
  for (let a = lo; a < top; ) {
    const b = Math.floor(a / TERRA.band), free = a >= foot && a < lip, w = clamp(tri(phi + u01(0x7e5, b)) - (free ? back : 0), -1, 1), sl = TERRA.lean * Math.sign(w) * Math.sqrt(Math.abs(w))
    const end = Math.min(top, (b + 1) * TERRA.band, a < foot ? foot : Infinity, free ? lip : Infinity)
    if (free) { o += sl * (end - a); o = o < -cap ? -2 * cap - o : o > cap ? 2 * cap - o : o }
    else o = Math.min(cap, o + Math.max(0, a < foot ? sl : Math.abs(sl)) * (end - a))
    a = end
  }
  return o
}

// A cliff's outward lean at height y over its foot: none for its first 3 m (headroom under it), then each TERRA.band of height leaning out by up to 1.7 s per metre, never back (a lean-back band would expose a ledge), held to cap.
function lip(foot, s, cap, y, ph) {
  let o = 0
  for (let a = foot + 3; a < y && o < cap; ) { const b = Math.floor(a / TERRA.band), end = Math.min(y, (b + 1) * TERRA.band); o += s * (0.3 + 1.4 * u01(0x7e9, b, Math.floor(ph * 8))) * (end - a); a = end }
  return Math.min(o, cap)
}

// A biome's cliff lines, as levels of the terrace ground u (terraRoom): level i stands at L[i] and jumps J[i], the style's `terrace.small` share of them 1.9-2.9 m (a survivable drop) and the rest 4.2-10 m, never 3-4 m; the tread above it climbs (J[i] + J[i + 1]) / 2f of u, its two cliffs taking the share f (`terrace.cliff`, +-0.05) of that climb, so the tread itself climbs 1 - f of the ground's grade.
const levels = new Map()
function levelsOf(biome) {
  if (levels.has(biome)) return levels.get(biome)
  const { small, cliff } = styleOf(biome).terrace, LV = { L: [-12], J: [] }
  for (let i = 0; i < 600; i++) { const u = u01(0x7e6, i); LV.J.push(u < small ? 1.9 + u / small : 4.2 + (5.8 * (u - small)) / (1 - small)) }
  for (let i = 0; i + 1 < 600; i++) LV.L.push(LV.L[i] + (LV.J[i] + LV.J[i + 1]) / (2 * clamp(cliff + 0.1 * (u01(0x7e6, i, 1) - 0.5), 0.2, 0.95)))
  LV.of = (y) => { let a = 0, b = LV.L.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (LV.L[m] <= y) a = m; else b = m } return a }
  levels.set(biome, LV)
  return LV
}
const PROFILES = ['back', 'sheer', 'over']

function hpush(h, c, k) {
  h.push([c, k])
  for (let i = h.length - 1; i > 0; ) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p }
}
function hpop(h) {
  const top = h[0], last = h.pop()
  if (h.length) {
    h[0] = last
    for (let i = 0; ; ) {
      const l = 2 * i + 1, r = l + 1
      let m = i
      if (l < h.length && h[l][0] < h[m][0]) m = l
      if (r < h.length && h[r][0] < h[m][0]) m = r
      if (m === i) break
      ;[h[m], h[i]] = [h[i], h[m]]; i = m
    }
  }
  return top
}

/** Room `id` of `graph` on `macro`: { lab, field, dropped }. Patch pixel (i, j) is island point (origin + i, origin + j), in metres, on the same patch roomLab fits. */
export function terraRoom(graph, macro, id) {
  const banned = new Set()
  for (;;) {
    let fail
    for (let variant = 0; variant < SPACING_VARIANTS.length; variant++) {
      try { return terraOnce(graph, macro, id, variant, banned) } catch (e) { if (!e.replan) throw e; fail = e }
    }
    if (fail.exit === undefined || banned.has(fail.exit)) throw fail
    banned.add(fail.exit)
  }
}

// A walk graph or node floor that fails for one glade layout is replanned with the next spacing and sub-seed; variant 0 is the base plan, so rooms that build keep their ground. When every layout strands the same exit (its door stands on a sliver no ground joins to the room), that exit is lost, as one with no room beside its door is.
const SPACING_VARIANTS = [1, 0.92, 1.1, 0.85, 1.2, 0.78, 1.3, 0.7]
const replan = (msg, exit) => Object.assign(new Error(msg), { replan: true, exit })

function terraOnce(graph, macro, id, variant, banned) {
  const room = graph.rooms[id], s = ROOM5.scale, st = styleOf(room.biome), rand = mulberry32(hash32(room.seed, 0x7e5, ...(variant ? [variant] : [])))
  const [cx, cz] = room.centroid
  let ext = 0
  for (let k = 0; k < graph.label.length; k++) {
    if (graph.label[k] !== id) continue
    ext = Math.max(ext, Math.abs(macro.x(k % macro.n) - cx), Math.abs(macro.z((k / macro.n) | 0) - cz))
  }
  const size = 2 * Math.ceil((ext + macro.cell / 2) * s + ROOM5.pad), ox = Math.round(cx * s) - size / 2, oz = Math.round(cz * s) - size / 2
  const n = size + 1, N = n * n, base = baseOf(macro, graph), labelAt = islandLabel(graph, macro)
  const label = Int16Array.from({ length: N }, (_, k) => labelAt((ox + (k % n)) / s, (oz + ((k / n) | 0)) / s)), G0 = new Float32Array(N)
  const ids = [...new Set(label)], dist = new Map(), near = new Float32Array(N).fill(Infinity)
  for (const l of ids) dist.set(l, Float32Array.from(dist2(label.map((v) => (v === l ? 1 : 0)), n), Math.sqrt))
  for (const l of ids) { const d = dist.get(l); for (let k = 0; k < N; k++) if (label[k] !== l && d[k] < near[k]) near[k] = d[k] }
  // Rock massifs (peaks.js) are edges of the room too: `near` runs to their feet, so glades, corridors and walls keep off them as off a border. Terraces and the hump read `terr`: a border's distance, but a massif's foot counts from 4 m off it at 2.25 times the pace, so the steps climb to the rock and leave its sheer foot whole.
  const peaks = peaksOf(macro, graph, base), rockD = Float32Array.from({ length: N }, (_, k) => (label[k] < 0 ? -99 : peaks.depth(ox + (k % n), oz + ((k / n) | 0))))
  const terr = Float32Array.from(near, (v, k) => Math.min(v, TERRA.fade[0] + 2.25 * (-rockD[k] - 4)))
  for (let k = 0; k < N; k++) near[k] = Math.min(near[k], Math.max(0, -rockD[k]))
  // Distances to land and sea, from a window 48 m wider than the patch so a neighbour's patch reads the same coast.
  const M0 = 48, nb = n + 2 * M0, wide = Uint8Array.from({ length: nb * nb }, (_, q) => (labelAt((ox - M0 + (q % nb)) / s, (oz - M0 + ((q / nb) | 0)) / s) >= 0 ? 1 : 0))
  const crop = (A) => Float32Array.from({ length: N }, (_, k) => Math.sqrt(A[(((k / n) | 0) + M0) * nb + (k % n) + M0]))
  const toLand = crop(dist2(wide, nb)), toSea = crop(dist2(wide.map((v) => 1 - v), nb))
  // Per pixel, its land room (the nearest, for the sea) and the nearest other, and how far its dials blend toward that other's: half way where the two stand equally near, so out at sea too.
  const own = new Int16Array(N), other = new Int16Array(N), blend = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    let L = label[k], dL = L < 0 ? Infinity : 0, M = -1, dM = Infinity
    if (L < 0) for (const l of ids) if (l >= 0 && dist.get(l)[k] < dL) { dL = dist.get(l)[k]; L = l }
    for (const l of ids) if (l >= 0 && l !== L && dist.get(l)[k] < dM) { dM = dist.get(l)[k]; M = l }
    own[k] = L; other[k] = M; blend[k] = M >= 0 ? 0.5 * (1 - smoothstep(0, 20, dM - dL)) : 0
  }
  const biomeOf = (l) => graph.rooms[l].biome
  const sample = (A, x, z) => {
    const fx = clamp(x, 0, n - 1.001), fz = clamp(z, 0, n - 1.001), i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * n + i
    return (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + n] * (1 - tx) + A[k + n + 1] * tx) * tz
  }
  const pix = (x, z) => clamp(Math.round(z), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)

  // Doors: per graph edge between two rooms on the patch, the pixel of their shared line nearest where the base ground joins the two (baseOf's door), kept 20 m off any third room where it can (a door on a narrow tongue between two others leaves no way in past their borders), judged in island coordinates so both rooms pick the same one. A pair whose whole line stands within TERRA.door + 2 m of a third room gets no door, so both rooms lose that exit alike: the third border's wall would pinch its way in.
  const doors = [], lost = []
  for (const e of graph.edges) {
    if (!dist.has(e.a) || !dist.has(e.b)) continue
    let best = null
    for (let k = 0; k < N; k++) {
      const l = label[k]
      if (l !== e.a && l !== e.b) continue
      const o = l === e.a ? e.b : e.a, i = k % n, j = (k / n) | 0
      if (!((i > 0 && label[k - 1] === o) || (i < n - 1 && label[k + 1] === o) || (j > 0 && label[k - n] === o) || (j < n - 1 && label[k + n] === o))) continue
      let third = Infinity
      for (const q of ids) if (q !== e.a && q !== e.b) third = Math.min(third, dist.get(q)[k])
      const gx = ox + i, gz = oz + j, c = Math.hypot(gx - base.door.get(e.id)[0], gz - base.door.get(e.id)[1]) + 6 * Math.max(0, 20 - third)
      if (!best || c < best.c || (c === best.c && (gz < best.gz || (gz === best.gz && gx < best.gx)))) best = { c, gx, gz, at: [i, j], third }
    }
    if (!best || best.third < TERRA.door + 2) continue
    // Its axis: from the two rooms' ground within 10 m of the door, b's side toward a's.
    let ux = 0, uz = 0
    for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
      const i = best.at[0] + dx, j = best.at[1] + dz, l = i >= 0 && j >= 0 && i < n && j < n && dx * dx + dz * dz <= 100 ? label[j * n + i] : -1
      if (l === Math.min(e.a, e.b)) { ux += dx; uz += dz } else if (l === Math.max(e.a, e.b)) { ux -= dx; uz -= dz }
    }
    const ul = Math.hypot(ux, uz)
    if (!ul) throw new Error(`room ${id}: door ${e.id} has no side to either room`)
    doors.push({ e: e.id, a: Math.min(e.a, e.b), b: Math.max(e.a, e.b), at: best.at, u: [ux / ul, uz / ul] })
  }
  const dDoor = (a, b, i, j) => {
    let d = Infinity
    for (const q of doors) if (q.a === Math.min(a, b) && q.b === Math.max(a, b)) d = Math.min(d, Math.hypot(i - q.at[0], j - q.at[1]))
    return d
  }
  // A door's opening through a ridge, ravine or river is a slot TERRA.door wide each way of its axis, running straight across the border for 20 m each way: a disc round the door point would leave the wall's 2 m clearance pinching the way in, worst where the door sits in a notch of the border.
  const along = (a, b, i, j) => {
    let d = Infinity
    for (const p of doors) {
      if (p.a !== Math.min(a, b) || p.b !== Math.max(a, b)) continue
      const x = i - p.at[0], z = j - p.at[1]
      if (Math.abs(x * p.u[0] + z * p.u[1]) <= 20) d = Math.min(d, Math.abs(x * p.u[1] - z * p.u[0]))
    }
    return d
  }

  // The base ground and its border cliffs (09-terrain-v5.md "One sheet", Borders). Each room stands on its own field (baseOf), so along a shared line the higher room ends in a face down to the lower's ground: `rise` holds its height, `foot` the lower ground. The face stands inside the higher room from the line back, at most 10 m deep: sheer (8 up per metre), or where both biomes' `cliffs` weights per 45 m cell say `back`, laid back to a jagged 1.2-1.75 grade where its height allows. Within TERRA.door + 2 m of a door both rooms stand on the mean of the two fields, easing out by 12 m more.
  const rise = new Float32Array(N), foot = new Float32Array(N)
  // A face's height x metres in from its foot. Under 10 m it climbs at `slope`; from 14 m it climbs in bands of about 13 m, a riser then a shelf at 1.2 a metre or steeper (no ledge to stand on), the band edges and the face's 4-10 m depth wandering along it so the rim scallops; between, a blend.
  const strata = (d, x, slope, gx, gz) => {
    const plain = slope * x
    if (d < 10) return plain
    const D = clamp(d / 3, 4, 10) * (0.62 + 0.19 * (1 + facet.simplex2(gx / 17 + 9.2, gz / 17 - 4.4))), nb = d / 13, ph = 0.5 + 0.4 * facet.simplex2(gx / 40 - 6.3, gz / 40 + 1.9)
    const g = (u) => { const f = u - Math.floor(u); return Math.floor(u) + (f < 0.3 ? 2.4 * f : 0.72 + 0.4 * (f - 0.3)) }
    const banded = x >= D ? d + (x - D) * 8 : (d * (g((x / D) * nb + ph) - g(ph))) / (g(nb + ph) - g(ph))
    return plain + (banded - plain) * smoothstep(10, 14, d)
  }
  let stepPx = 0
  const bRise = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    const L = label[k], i = k % n, j = (k / n) | 0, gx = ox + i, gz = oz + j, bm = base.bench(gx, gz, L), mine = bm.y
    if (L === id) bRise[k] = bm.rise
    let weld = 0, cap = Infinity, low = Infinity
    if (L >= 0) for (const M of ids) {
      if (M < 0 || M === L || dist.get(M)[k] >= 20) continue
      const q = dist.get(M)[k] - 0.5, theirs = base.bench(gx, gz, M).y, w = 0.5 * (1 - smoothstep(TERRA.door + 2, TERRA.door + 14, dDoor(L, M, i, j))), d = (mine - theirs) * (1 - 2 * w)
      weld += w * (theirs - mine)
      low = Math.min(low, Math.min(mine, theirs) + w * Math.abs(mine - theirs))
      if (d <= 0) { rise[k] = Math.max(rise[k], -d); continue }
      const cxk = Math.floor((gx + 20 * cells.simplex2(gx / 60, gz / 60)) / 45), czk = Math.floor((gz + 20 * cells.simplex2(gx / 60 + 40, gz / 60 - 40)) / 45), csum = {}
      for (const b of [biomeOf(L), biomeOf(M)]) for (const [kk, v] of Object.entries(styleOf(b).cliffs)) csum[kk] = (csum[kk] ?? 0) + v
      const back = weighted(PROFILES, csum, u01(Math.min(L, M), Math.max(L, M), cxk, czk, 0xb3)) === 'back' ? 1.2 + 0.55 * (1 - Math.abs(facet.simplex2(gx / 6 - 21, gz / 6 + 14))) : 8
      cap = Math.min(cap, mine - d + strata(d, q + 0.5, Math.max(back, d / 10), gx, gz))
      rise[k] = Math.max(rise[k], d)
      if (q < 2 && d >= TERRA.cliff) stepPx++
    }
    const lay = 1.5 * swell.simplex2(gx / 70, gz / 70)
    G0[k] = smax(Math.min(mine + weld, cap) + lay, TERRA.shore)
    foot[k] = low < Infinity ? smax(low + lay, TERRA.shore) : G0[k]
  }
  // benchD: a pixel's distance from the nearest cliff in the room's base ground (a step of over 2 m in a metre).
  const benchD = Float32Array.from(dist2(Float32Array.from(G0, (g, k) => (label[k] === id && label[k + 1] === id && label[k + n] === id && (Math.abs(g - G0[k + 1]) > 2 || Math.abs(g - G0[k + n]) > 2) ? 1 : 0)), n), Math.sqrt)
  // The room's hump: ridges of up to 1.6 times the biome's `hump` metres (troughs in 40% of rooms), rising over 5 m per metre of hump from where the terraces reach full strength (a grade the terraces turn into cliffs), so even a level room climbs and falls for its cliff lines to cross; the seam sees only the base ground.
  const hump = st.hump * (u01(room.seed, 0x7e9) < 0.6 ? 1 : -1)
  for (let k = 0; k < N; k++) if (label[k] === id) G0[k] = Math.max(G0[k] + hump * (0.4 + 1.2 * (1 - Math.abs(wobble.simplex2((ox + (k % n)) / 45 - 31, (oz + ((k / n) | 0)) / 45 + 17)))) * smoothstep(TERRA.fade[1], TERRA.fade[1] + 5 * st.hump, terr[k]), TERRA.shore)
  // The coast (09-terrain-v5.md "One sheet", Coast), across signed distance d from the waterline (inland positive): beach sand rising `slope` per metre from 0.3 m, under the water to TERRA.shelf out and deepening past 6 m, easing into the ground 8-30 m inland; rock standing at shoreAt's height to 5 m in, easing in by 30 m, its face at the waterline. The start room is all beach.
  const dials = (l) => (l === graph.start ? { ...styleOf(biomeOf(l)).shore, rocky: 0 } : styleOf(biomeOf(l)).shore)
  const coastW = new Float32Array(N), sandW = new Float32Array(N), signed = Float32Array.from(label, (l, k) => (l < 0 ? 0.5 - toLand[k] : toSea[k] - 0.5))
  for (let k = 0; k < N; k++) {
    const d = signed[k]
    if (d > 30 || own[k] < 0) continue
    // Every land room within 20 m of the nearest weighs in, so the mix runs on where three rooms' seas meet.
    let d0 = Infinity, wsum = 0
    for (const l of ids) if (l >= 0) d0 = Math.min(d0, dist.get(l)[k])
    const acc = { rocky: 0, high: 0, tall: 0, slope: 0 }
    for (const l of ids) {
      if (l < 0) continue
      const wl = 1 - smoothstep(0, 20, dist.get(l)[k] - d0)
      if (!wl) continue
      const dl = dials(l)
      for (const p in acc) acc[p] += wl * dl[p]
      wsum += wl
    }
    const mix = (p) => acc[p] / wsum
    const { w, top } = shoreAt(ox + (k % n), oz + ((k / n) | 0), { rocky: mix('rocky'), high: mix('high'), tall: mix('tall') })
    const hb = 0.3 + mix('slope') * d + 0.08 * Math.min(0, d + 6)
    coastW[k] = w; sandW[k] = (1 - w) * (1 - smoothstep(16, 30, d))
    G0[k] = label[k] < 0 ? w * top + (1 - w) * hb : w * (top + (G0[k] - top) * smoothstep(5, 30, d)) + (1 - w) * (hb + (G0[k] - hb) * smoothstep(8, 30, d))
  }
  // Places (09-terrain-v5.md "One sheet", Places): a town or settlement (graph `place`) takes a disc at the room's deepest point, up to 28 m (20 m) across as its depth allows, its ground levelled to its mean and its terraces held at the centre's (flat); the start room a wreck node on its beach 8-11 m up from the waterline and a hut node 13-17 m in (00-requirements.md allows 10-30), 22-45 m along, levelled and unterraced, as far from other rooms as it can. Each becomes a glade node carrying `place`.
  const sites = [], flatW = new Float32Array(N), flatRim = new Float32Array(N)
  const landOff = (k) => { let d = Infinity; for (const l of ids) if (l >= 0 && l !== id) d = Math.min(d, dist.get(l)[k]); return d }
  const argmax = (score) => { let b = -1, bs = -Infinity; for (let k = 0; k < N; k++) { if (label[k] !== id) continue; const v = score(k); if (v > bs) { bs = v; b = k } } return b }
  const pAt = (k) => [k % n, (k / n) | 0]
  if (room.place?.kind === 'town' || room.place?.kind === 'settlement') {
    const k = argmax((q) => near[q])
    sites.push({ place: room.place.kind, at: pAt(k), r: clamp(near[k] - 22, 10, room.place.kind === 'town' ? 28 : 20), blend: 12, rim: smoothstep(TERRA.fade[0], TERRA.fade[1], near[k]) })
  }
  if (id === graph.start) {
    const w = argmax((q) => (signed[q] >= 8 && signed[q] <= 11 ? Math.min(landOff(q), 80) : -Infinity))
    if (w < 0) throw new Error(`room ${id}: the start room has no beach for its wreck`)
    const wa = pAt(w), h = argmax((q) => { const g = Math.hypot((q % n) - wa[0], ((q / n) | 0) - wa[1]); return signed[q] >= 13 && signed[q] <= 17 && g >= 22 && g <= 45 && near[q] >= 12 ? Math.min(landOff(q), 60) - 0.2 * Math.abs(g - 28) : -Infinity })
    if (h < 0) throw new Error(`room ${id}: the start room has no ground for its hut 13-17 m from the shore`)
    sites.push({ place: 'wreck', at: wa, r: 6, shore: true }, { place: 'hut', at: pAt(h), r: 5, shore: true, blend: 8, rim: 0 })
  }
  for (const p of sites) {
    if (!p.blend) continue
    let sum = 0, cnt = 0
    for (let k = 0; k < N; k++) if (label[k] === id && Math.hypot((k % n) - p.at[0], ((k / n) | 0) - p.at[1]) <= p.r) { sum += G0[k]; cnt++ }
    p.y = sum / cnt
    for (let k = 0; k < N; k++) {
      if (label[k] !== id) continue
      const w = 1 - smoothstep(p.r, p.r + p.blend, Math.hypot((k % n) - p.at[0], ((k / n) | 0) - p.at[1]))
      if (w > flatW[k]) { flatW[k] = w; flatRim[k] = p.rim }
      G0[k] += (p.y - G0[k]) * w
    }
  }

  // Per pixel, combined as solids: the ground H, its cliffs leaning out over their feet to Hr where Er + lip > 0 (see `lip`); less a cut from Hi down to Lo where E < 0 (its rugged offset when rug; rug 2 where the cut's floor is never walked, so its foot may lean back too); plus an obstacle up to Ot where Ow > 0, rising from Ob with its offset held to Oc, or leaning back Og per metre where Og > 0 (a spiky crest), or leaning out over head height where Og < 0 (sheer at Og 0, its offset held to half Oc). Ground and cuts are separate layers because the nearest cut decides a pixel's cut, which must not decide its ground.
  const Lo = Float32Array.from(G0), Hi = Float32Array.from(G0), E = new Float32Array(N).fill(99), rug = new Float32Array(N)
  const Ow = new Float32Array(N).fill(-99), Ot = new Float32Array(N).fill(-99), Ob = new Float32Array(N), Oc = new Float32Array(N), Og = new Float32Array(N), phi = new Float32Array(N)
  const cut = new Uint8Array(N), pre = new Uint8Array(N)
  const face = (k, e, lo, hi, r) => { if (e < E[k]) { E[k] = e; Lo[k] = lo; Hi[k] = hi; rug[k] = r } }
  const obs = (k, w, top, from, cap, og) => { if (w > Ow[k]) { Ow[k] = w; Ot[k] = top; Ob[k] = from; Oc[k] = cap; Og[k] = og } }
  // A face's profile as an obstacle grade: leaning back 30-40 degrees from plumb, jagged; sheer; or overhanging.
  const grade = (p, gx, gz) => (p === 'back' ? 1 / (1.2 + 0.55 * (1 - Math.abs(facet.simplex2(gx / 6 - 21, gz / 6 + 14)))) : p === 'over' ? -1 : 0)
  const used = new Set()
  const cragOf = (a, b, t) => { const p = styleOf(biomeOf(a)).crag, q = styleOf(biomeOf(b)).crag; return (p[0] + q[0] + (p[1] + q[1] - p[0] - q[0]) * t) / 2 }
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0, gx = ox + i, gz = oz + j, L = label[k], g = G0[k]
    phi[k] = facet.simplex2(gx / 120, gz / 120)
    // The sea floor drops away plumb past a beach's shelf (rugged under rock).
    const e = signed[k] + (1 - coastW[k]) * TERRA.shelf
    if (e < 14) face(k, e, TERRA.seaFloor, g, coastW[k] > 0.5 ? 2 : 0)
    if (L < 0) continue
    if (rockD[k] > -4) obs(k, rockD[k], peaks.top(gx, gz, rockD[k], g), g, 1.2, 0)
    for (const M of ids) {
      if (M < 0 || M === L || dist.get(M)[k] >= 14) continue
      // The border between L and M: a signed distance across their shared line, wobbled, and its kind, both from island coordinates alone.
      const sb = (L < M ? 1 : -1) * (dist.get(M)[k] - 0.5) - 1.5 * wobble.simplex2(gx / 20, gz / 20), as = Math.abs(sb), dd = dDoor(L, M, i, j), da = along(L, M, i, j)
      const wa = wobble.simplex2(gx / 30 + 5.3, gz / 30 - 2.1), wb = 0.5 + 0.5 * wobble.simplex2(gx / 9 - 7.7, gz / 9 + 3.9)
      const cxk = Math.floor((gx + 20 * cells.simplex2(gx / 60, gz / 60)) / 45), czk = Math.floor((gz + 20 * cells.simplex2(gx / 60 + 40, gz / 60 - 40)) / 45)
      const wsum = {}, csum = {}
      for (const b of [biomeOf(L), biomeOf(M)]) {
        for (const [key, v] of Object.entries(styleOf(b).border)) wsum[key] = (wsum[key] ?? 0) + v
        for (const [key, v] of Object.entries(styleOf(b).cliffs)) csum[key] = (csum[key] ?? 0) + v
      }
      const kind = rise[k] >= TERRA.cliff ? 'step' : weighted(BORDER_KINDS, wsum, u01(Math.min(L, M), Math.max(L, M), cxk, czk, 0xb0))
      used.add(kind)
      if (kind === 'ridge') { const hw = 3.5 + wa; if (as < hw + 4) obs(k, Math.min(hw - as, da - TERRA.door), g + Math.max(7 + 7 * wb, cragOf(L, M, wb)), g, Math.min(1.2, hw / 2), grade(weighted(PROFILES, csum, u01(Math.min(L, M), Math.max(L, M), cxk, czk, 0xb1)), gx, gz)) }
      else if (kind === 'ravine') { const e = Math.max(as - (4 + wa), TERRA.door - da); face(k, e, foot[k] - 20, g, 2); if (e < 0.5) cut[k] = 1 }
      else if (kind === 'river') { const e = Math.max(as - (5 + wa), TERRA.door - da); face(k, e, foot[k] - 6.5, g, 2); if (e < 0.5) cut[k] = 2 }
      else if (kind === 'thicket' && as < 2.6 && dd > TERRA.door) pre[k] = KIND.THICKET
    }
  }

  // The walk graph comes first (09-terrain-v5.md "One sheet"): exits beside their doors and glades spread evenly; up to 3 paths bridge others (at least the biome's least), and every crossed path is honest (see `honest`). The ground is then terraced around that drawing.
  const nodes = []
  // An exit stands clear of other borders' walls and cuts for 3 m around where it can, not in a pinch where two of them meet.
  const clear3 = (k) => { for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const q = k + dx + dz * n; if (dx * dx + dz * dz <= 9 && (label[q] !== id || E[q] < 2 || Ow[q] > -1.2)) return false } return true }
  for (const [p, eid] of room.exits.entries()) {
    const e = graph.edges[eid], to = e.a === id ? e.b : e.a, door = doors.find((q) => q.e === eid), dt = dist.get(to)
    let best = -1, bd = 16
    if (door) for (const strict of [true, false]) if (best < 0) for (let k = 0; k < N; k++) {
      if (label[k] !== id || dt[k] < 7 || dt[k] > 9 || E[k] < 2 || Ow[k] > -2 || pre[k] === KIND.THICKET) continue
      const d = Math.hypot((k % n) - door.at[0], ((k / n) | 0) - door.at[1])
      if (d < bd && (!strict || clear3(k))) { bd = d; best = k }
    }
    if (best < 0 || banned.has(p)) { lost.push(to); continue }
    nodes.push({ id: `x${p}`, at: [best % n, (best / n) | 0], kind: 'exit', to, via: e.kind, door: { at: door.at, y: +G0[door.at[1] * n + door.at[0]].toFixed(2), match: true }, r: 5 })
  }
  if (!nodes.length) throw new Error(`room ${id}: no exit has room beside its door`)
  for (const p of sites) nodes.push({ at: [...p.at], kind: 'glade', place: p.place, r: p.r, ...(p.shore ? { shore: true } : {}) })
  const gapPast = (d, l) => l - Math.max(0, d.r - 8)
  // Bench ramps (09-terrain-v5.md "One sheet", Benches). Each tall bench cliff is traced along its riser's centre line (2 m steps along the level count's whole-number contour). A ramp runs along such a line from a foot node on the lower tread to a top node on the upper, long enough to climb at TERRA.ramp, TERRA.neck + 2 m off every border and 8 m clear of exits and places.
  const ramps = [], benched = benchD.some((v, k) => v === 0 && bRise[k] >= MOVE.death)
  // Shelves: the pieces of the room's ground a corridor can run through, 4 m clear of its cliffs and TERRA.neck off its borders.
  const shelf = new Int32Array(N).fill(-1), onShelf = (k) => label[k] === id && benchD[k] >= 4 && near[k] >= TERRA.neck
  let toRamp = null, shelves = 0
  for (let k0 = 0; benched && k0 < N; k0++) {
    if (shelf[k0] >= 0 || !onShelf(k0)) continue
    const stack = [k0]
    shelf[k0] = shelves
    while (stack.length) { const k = stack.pop(); for (const q of [k + 1, k - 1, k + n, k - n]) if (q >= 0 && q < N && shelf[q] < 0 && onShelf(q)) { shelf[q] = shelves; stack.push(q) } }
    shelves++
  }
  // On benches each exit takes an anchor: shelf ground a straight spur climbs to, widest and nearest, so the exit's shelf holds a node for a ramp to reach.
  for (const x of benched ? nodes.filter((d) => d.kind === 'exit') : []) {
    const [ex, ez] = x.at.map(Math.round), g = G0[pix(ex, ez)]
    let best = null
    for (let j = Math.max(0, ez - 48); j <= Math.min(n - 1, ez + 48); j += 2) for (let i = Math.max(0, ex - 48); i <= Math.min(n - 1, ex + 48); i += 2) {
      const k = pix(i, j), L = Math.hypot(i - ex, j - ez), s = Math.min(near[k], TERRA.inner) - L / 3
      if (shelf[k] < 0 || benchD[k] < 8 || near[k] < TERRA.neck + 2 || L < 14 || L > 48 || (best && best.s >= s) || Math.abs(G0[k] - g) > TERRA.ramp * L) continue
      if (!nodes.every((o) => o === x || Math.hypot(o.at[0] - i, o.at[1] - j) >= o.r + 16)) continue
      let ok = true, last = g
      for (let t = 0; ok && t <= L; t++) { const q = pix(ex + ((i - ex) * t) / L, ez + ((j - ez) * t) / L); ok = label[q] === id && near[q] >= 1 && Math.abs(G0[q] - last) <= 2.5; last = G0[q] }
      if (ok) best = { s, at: [i, j] }
    }
    if (best) nodes.push({ at: best.at, kind: 'glade', r: 3, ...(near[pix(...best.at)] < TERRA.inner - 4 ? { neck: TERRA.neck } : {}) })
  }
  if (benched) {
    const lv = (x, z) => base.bench(ox + x, oz + z, id), ok = (x, z) => x >= 2 && z >= 2 && x < n - 3 && z < n - 3 && label[pix(x, z)] === id
    const traced = new Uint8Array(N), cliffs = []
    const mark = ([x, z]) => { for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) traced[pix(x + dx, z + dz)] = 1 }
    for (let k0 = 0; k0 < N; k0++) {
      if (traced[k0] || label[k0] !== id || bRise[k0] < MOVE.death) continue
      const level = Math.round(lv(k0 % n, (k0 / n) | 0).v), run = (dir) => {
        const out = []
        let x = k0 % n, z = (k0 / n) | 0
        for (let step = 0; step < 900; step++) {
          let gx = 0, gz = 0, q
          for (let fix = 0; fix < 3; fix++) {
            if (!ok(x, z)) return out
            gx = (lv(x + 1, z).v - lv(x - 1, z).v) / 2; gz = (lv(x, z + 1).v - lv(x, z - 1).v) / 2; q = lv(x, z)
            const g2 = gx * gx + gz * gz
            if (g2 < 1e-8) return out
            const err = clamp(q.v - level, -0.3, 0.3)
            x -= (err * gx) / g2; z -= (err * gz) / g2
          }
          if (!ok(x, z)) return out
          q = lv(x, z)
          const gl = Math.hypot(gx, gz)
          if (Math.abs(q.v - level) > 0.2) return out
          if (step > 12 && out.length && Math.hypot(x - out[0].at[0], z - out[0].at[1]) < 3) { out.closed = true; return out }
          out.push({ at: [x, z], up: [gx / gl, gz / gl], rise: q.rise, fit: q.rise >= MOVE.death && near[pix(x, z)] >= TERRA.neck + 2 })
          x += (dir * 2 * -gz) / gl; z += (dir * 2 * gx) / gl
        }
        return out
      }
      const fwd = run(1), line = fwd.closed ? fwd : [...run(-1).reverse().slice(0, -1), ...fwd]
      mark([k0 % n, (k0 / n) | 0])
      if (line.length <= 8 || traced[pix(...line[line.length >> 1].at)]) continue
      line.forEach((p) => mark(p.at))
      cliffs.push(line)
    }
    // A ramp end: the first ground along the line's normal (5-16 m out) that is 6 m clear of every bench cliff.
    const landing = (p, sgn) => { for (let o = 5; o <= 16; o++) { const x = Math.round(p.at[0] + sgn * o * p.up[0]), z = Math.round(p.at[1] + sgn * o * p.up[1]), k = pix(x, z); if (label[k] === id && near[k] >= TERRA.neck + 2 && benchD[k] >= 6) return [x, z] } return null }
    const cands = cliffs.map(() => [])
    for (const [c, line] of cliffs.entries()) for (let i0 = 0; i0 < line.length; i0 += 5) for (const dir of [1, -1]) {
      const foot = line[i0].fit ? landing(line[i0], -1) : null
      if (!foot) continue
      for (let i1 = i0 + 6 * dir; i1 >= 0 && i1 < line.length && line[i1].fit; i1 += dir) {
        const top = landing(line[i1], 1), run = 2 * Math.abs(i1 - i0)
        if (!top || G0[pix(...top)] - G0[pix(...foot)] > 0.95 * TERRA.ramp * run) continue
        const mid = []
        for (let i = i0 + 4 * dir; (i1 - 3 * dir - i) * dir > 0; i += dir) mid.push(line[i].at)
        cands[c].push({ way: [foot, ...mid, top] })
        break
      }
    }
    const fits = (c, d) => ramps.every((o) => c.way.every((p) => o.way.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= d))) && nodes.every((o) => c.way.every((p) => Math.hypot(p[0] - o.at[0], p[1] - o.at[1]) >= o.r + 8))
    // Ramps first join shelves no ramp joins yet, 16 m from each other, then more stand TERRA.loop m apart.
    const set = Array.from({ length: shelves }, (_, t) => t), head = (t) => (set[t] === t ? t : (set[t] = head(set[t])))
    const all = shuffle(cands.flat(), rand)
    for (const c of all) { const a = head(shelf[pix(...c.way[0])]), b = head(shelf[pix(...c.way.at(-1))]); if (a !== b && fits(c, 16)) { ramps.push(c); set[a] = b } }
    for (const c of all) if (fits(c, TERRA.loop)) ramps.push(c)
    const end = (at) => ({ at, kind: 'glade', r: 3, ramp: true, ...(near[pix(...at)] < TERRA.inner - 4 ? { neck: TERRA.neck } : {}) })
    for (const r of ramps) { r.f = end(r.way[0]); r.t = end(r.way.at(-1)); nodes.push(r.f, r.t) }
    const on = new Uint8Array(N)
    for (const r of ramps) for (let q = 1; q < r.way.length; q++) { const [x0, z0] = r.way[q - 1], [x1, z1] = r.way[q], L = Math.ceil(Math.hypot(x1 - x0, z1 - z0)); for (let t = 0; t <= L; t++) on[pix(x0 + ((x1 - x0) * t) / L, z0 + ((z1 - z0) * t) / L)] = 1 }
    if (ramps.length) toRamp = Float32Array.from(dist2(on, n), Math.sqrt)
  }
  // Glades farthest-first, the spacing (and under 26 m their size with it, leaving room for cliffs between) shrinking until at least 10 fit, then pushed apart until even.
  const inside = (x, z) => { const k = pix(x, z); return label[k] === id && near[k] >= TERRA.inner && benchD[k] >= 7 && (!toRamp || toRamp[k] >= 12) }
  const spots = []
  for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) if (inside(i, j)) spots.push([i, j])
  if (spots.length < 20) throw new Error(`room ${id}: too small for a walk graph`)
  let d0 = TERRA.spacing * SPACING_VARIANTS[variant], glades
  for (;;) {
    glades = []
    const gapTo = spots.map(([i, j]) => Math.min(...nodes.map((d) => gapPast(d, Math.hypot(i - d.at[0], j - d.at[1])))))
    for (;;) {
      let b = 0
      for (let q = 1; q < spots.length; q++) if (gapTo[q] > gapTo[b]) b = q
      if (gapTo[b] < d0) break
      const at = spots[b]
      glades.push({ at: [...at], kind: 'glade', r: (5.5 + 3 * rand()) * Math.min(1, (d0 - 12) / 14) })
      spots.forEach(([i, j], q) => { gapTo[q] = Math.min(gapTo[q], Math.hypot(i - at[0], j - at[1])) })
    }
    if (glades.length >= 10 || d0 < 20) break
    d0 *= 0.9
  }
  nodes.push(...glades)
  for (let it = 0; it < 60; it++) for (const d of glades) {
    let fx = 0, fz = 0
    for (const o of nodes) {
      const dx = d.at[0] - o.at[0], dz = d.at[1] - o.at[1], l = Math.hypot(dx, dz), lg = gapPast(o, l)
      if (o !== d && lg < 1.2 * d0) { const f = (1.2 * d0 - Math.max(lg, 1)) / d0; fx += (dx / (l || 1)) * f; fz += (dz / (l || 1)) * f }
    }
    const m = Math.hypot(fx, fz), s2 = Math.min(1.5, 3 * m) / (m || 1), x = d.at[0] + fx * s2, z = d.at[1] + fz * s2
    if (inside(x, z)) d.at = [x, z]
  }
  for (const d of glades) { d.at = d.at.map(Math.round); d.r = Math.min(d.r, Math.max(4, benchD[pix(...d.at)] - 3), toRamp ? Math.max(4, toRamp[pix(...d.at)] - 7) : Infinity) }
  // A glade no corridor's ground reaches could never join the sheet.
  // A straight corridor climbs no more than TERRA.ramp end to end and over no cliff of the base ground (2.5 m in a metre); and it keeps 8 m off a bench ramp, but for 12 m around its own ends.
  const climbs = (A, B) => {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1])
    let last = G0[pix(...A)]
    if (Math.abs(G0[pix(...B)] - last) > TERRA.ramp * L) return false
    for (let t = 0; t <= L; t++) {
      const k = pix(A[0] + ((B[0] - A[0]) * t) / L, A[1] + ((B[1] - A[1]) * t) / L)
      if (Math.abs(G0[k] - last) > 2.5 || (toRamp && toRamp[k] < 8 && t > 12 && L - t > 12)) return false
      last = G0[k]
    }
    return true
  }
  const open = (A, B, floor = TERRA.inner - 4) => { const L = Math.hypot(B[0] - A[0], B[1] - A[1]); for (let t = 0; t <= L; t += 2) { const k = pix(A[0] + ((B[0] - A[0]) * t) / L, A[1] + ((B[1] - A[1]) * t) / L); if (label[k] !== id || near[k] < floor) return false } return L <= 2 * d0 && climbs(A, B) }
  for (const d of glades) if (!glades.some((o) => o !== d && open(d.at, o.at))) nodes.splice(nodes.indexOf(d), 1)
  let P, V, inner
  const isExit = (v) => nodes[v].kind === 'exit'
  const sync = () => { P = nodes.map((d) => d.at); V = nodes.length; inner = nodes.map((_, v) => v).filter((v) => !isExit(v)) }
  sync()
  const len = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]), pick = (A) => A[Math.floor(rand() * A.length)]
  // A corridor a-b of half-width up to TERRA.wide: on the room's ground, clear of the border band unless it is an exit's spur, and 5 m clear of every other node (1 m of a neck waypoint, 0 of a loose node beside a neck waypoint's corridor; bar exits, for a spur) (3 m of the nodes `by` a crossing, whose paths may run longer).
  const loose = (v) => isExit(v) || nodes[v].shore
  const segOK = (a, b, by = []) => {
    const L = len(a, b)
    if (gapPast(nodes[a], gapPast(nodes[b], L)) > (by.length ? 2.7 : isExit(a) || isExit(b) ? 3 : 2) * d0 || (isExit(a) && isExit(b))) return false
    for (let t = 0; t <= L; t += 2) {
      const k = pix(P[a][0] + ((P[b][0] - P[a][0]) * t) / L, P[a][1] + ((P[b][1] - P[a][1]) * t) / L)
      if (label[k] !== id || near[k] < (loose(a) || loose(b) ? 1 : nodes[a].neck || nodes[b].neck ? Math.min(nodes[a].neck ?? 99, nodes[b].neck ?? 99) : TERRA.inner - 4)) return false
    }
    return climbs(P[a], P[b]) && nodes.every((o, c) => c === a || c === b || (o.kind === 'exit' && (isExit(a) || isExit(b))) || segD(o.at[0], o.at[1], P[a], P[b]) >= o.r + TERRA.wide + (o.neck ? 1 : loose(c) && (nodes[a].neck || nodes[b].neck) ? 0 : by.includes(c) ? 3 : 5))
  }
  // A ramp stays only if a corridor reaches each of its ends from another node (not its own far end).
  const markRamps = () => {
    const on = new Uint8Array(N)
    for (const r of ramps) for (let q = 1; q < r.way.length; q++) { const [x0, z0] = r.way[q - 1], [x1, z1] = r.way[q], L = Math.ceil(Math.hypot(x1 - x0, z1 - z0)); for (let t = 0; t <= L; t++) on[pix(x0 + ((x1 - x0) * t) / L, z0 + ((z1 - z0) * t) / L)] = 1 }
    toRamp = ramps.length ? Float32Array.from(dist2(on, n), Math.sqrt) : null
  }
  // A replanned layout (variant > 0), and any benched one, mends what the base layout leaves apart with waypoint glades (r 3) that `chain` lays along the widest ground linking two nodes; a waypoint below the usual border clearance carries its `neck` floor, which segOK then holds its corridors to.
  const near16 = TERRA.inner - 4
  const nodeAt = (c) => nodes.findIndex((o) => o.at[0] === c[0] && o.at[1] === c[1])
  const chain = (route, floor, from, to) => {
    const base = nodes.length, wp = (c) => ({ at: [...c], kind: 'glade', r: 3, ...(floor < near16 ? { neck: floor } : {}) })
    const step = (i) => (i === 0 ? from : i === route.length - 1 ? to : -1)
    const link = (i, j) => {
      const chord = Math.hypot(route[i][0] - route[j][0], route[i][1] - route[j][1])
      if (chord > 1.7 * d0 || chord < 9) return false
      const a = step(i) >= 0 ? step(i) : (nodes.push(wp(route[i])), nodes.length - 1), b = step(j) >= 0 ? step(j) : (nodes.push(wp(route[j])), nodes.length - 1)
      sync()
      const ok = segOK(a, b)
      nodes.length = base; sync()
      return ok
    }
    const last = route.length - 1, cand = [0]
    for (let i = 2; i < last; i += 2) cand.push(i)
    cand.push(last)
    const hops = new Map([[0, 0]]), prev = new Map()
    for (const j of cand.slice(1)) for (const i of cand) if (i < j && hops.has(i) && hops.get(i) + 1 < (hops.get(j) ?? Infinity) && link(i, j)) { hops.set(j, hops.get(i) + 1); prev.set(j, i) }
    if (!hops.has(last)) return false
    const picks = []
    for (let q = prev.get(last); q > 0; q = prev.get(q)) picks.unshift(q)
    for (const q of picks) nodes.push(wp(route[q]))
    sync()
    const seq = [from, ...picks.map((_, k) => base + k), to]
    if (seq.every((v, k) => k === 0 || segOK(seq[k - 1], v))) return true
    nodes.length = base; sync()
    return false
  }
  // Tries `lay(route, floor)` on the shortest route over ground at least `f` from every border and 4 m clear of bench cliffs (f from 16 down to `lowest`, the widest first) from any of `from` to the first cell `goal` accepts; true once a floor lays.
  const shortest = (from, goal, lowest, lay, avoid = []) => {
    const clear = (k) => avoid.every((o) => Math.hypot(o.at[0] - (k % n), o.at[1] - ((k / n) | 0)) >= o.r + TERRA.wide)
    for (let f = near16; f >= lowest; f--) {
      const prev = new Int32Array(N).fill(-2), queue = []
      for (const at of from) { const k = pix(...at); prev[k] = -1; queue.push(k) }
      for (let h = 0; h < queue.length; h++) {
        const k = queue[h]
        if (goal(k)) { const route = []; for (let q = k; q >= 0; q = prev[q]) route.push([q % n, (q / n) | 0]); if (lay(route.reverse(), f)) return true; break }
        for (const q of [k + 1, k - 1, k + n, k - n]) if (q >= 0 && q < N && prev[q] === -2 && label[q] === id && near[q] >= f && (!benched || benchD[q] >= 4) && clear(q)) { prev[q] = k; queue.push(q) }
      }
    }
    return false
  }
  // The first node's piece links to the nearest other. On benches every piece tries in turn (beach nodes too), to the nodes on its own shelves (ramps join the shelves), and a node no chain reaches is tried no more.
  const unmet = new Set()
  for (let round = 0; (variant || benched) && round < (benched ? 60 : 8); round++) {
    const ng = inner.filter((v) => benched || !nodes[v].shore), comp = new Map(ng.map((v) => [v, v])), root = (v) => (comp.get(v) === v ? v : (comp.set(v, root(comp.get(v))), comp.get(v)))
    for (const a of ng) for (const b of ng) if (a < b && root(a) !== root(b) && segOK(a, b)) comp.set(root(a), root(b))
    for (const r of ramps) comp.set(root(nodes.indexOf(r.f)), root(nodes.indexOf(r.t)))
    const roots = benched ? [...new Set(ng.map(root))] : [root(ng[0])], was = unmet.size
    if (ng.every((v) => root(v) === root(ng[0]))) break
    let linked = false
    for (const r of roots) {
      const mine = ng.filter((v) => root(v) === r), on = new Set(mine.map((v) => shelf[pix(...P[v])]).filter((s) => s >= 0))
      const goals = new Map(ng.filter((v) => root(v) !== r && !unmet.has(nodes[v]) && (!benched || on.has(shelf[pix(...P[v])]))).map((v) => [pix(...P[v]), P[v]]))
      let to = null
      if (goals.size && shortest(mine.map((v) => P[v]), (k) => goals.has(k), TERRA.neck, (route, floor) => { to = nodes[nodeAt(route.at(-1))]; return chain(route, floor, nodeAt(route[0]), nodeAt(route.at(-1))) }, nodes.filter((o) => o.kind === 'exit' || (o.shore && !benched)))) { linked = true; break }
      if (to) unmet.add(to)
    }
    if (!linked && !(benched && unmet.size > was)) break
  }
  const partner = (d, far) => { const v = nodes.indexOf(d); return inner.filter((u) => nodes[u] !== far && segOK(u, v)).sort((p, q) => len(p, v) - len(q, v))[0] }
  for (let again = ramps.length > 0; again; ) {
    again = false
    for (const r of [...ramps]) {
      const lf = partner(r.f, r.t), lt = partner(r.t, r.f)
      if (lf !== undefined && lt !== undefined) { r.links = [[r.f, nodes[lf]], [r.t, nodes[lt]]]; continue }
      ramps.splice(ramps.indexOf(r), 1)
      for (const d of [r.f, r.t]) nodes.splice(nodes.indexOf(d), 1)
      sync(); markRamps(); again = true
    }
  }
  // On benched ground the room keeps the nodes its corridors and ramps join to the most exits and places; a bench no ramp reaches stays unwalked.
  if (benched) {
    const comp = new Map(nodes.map((d) => [d, d])), root = (d) => (comp.get(d) === d ? d : (comp.set(d, root(comp.get(d))), comp.get(d)))
    for (const a of inner) for (const b of inner) if (a < b && segOK(a, b)) comp.set(root(nodes[a]), root(nodes[b]))
    for (const r of ramps) comp.set(root(r.f), root(r.t))
    const score = new Map()
    nodes.forEach((d, v) => { const r = isExit(v) ? inner.filter((u) => segOK(v, u)).map((u) => root(nodes[u]))[0] : root(d); if (r) score.set(r, (score.get(r) ?? 0) + (isExit(v) ? 100 : d.place ? 1000 : 1)) })
    if (!score.size) throw replan(`room ${id}: no bench holds a node`)
    const main = [...score.entries()].sort((p, q) => q[1] - p[1])[0][0]
    for (const d of [...nodes]) {
      if (d.kind === 'exit' || root(d) === main) continue
      if (d.place) throw replan(`room ${id}: its ${d.place} stands on a bench no ramp reaches`)
      nodes.splice(nodes.indexOf(d), 1)
    }
    for (const r of [...ramps]) if (!nodes.includes(r.f)) ramps.splice(ramps.indexOf(r), 1)
    sync(); markRamps()
  }
  // An exit no glade can run a spur to gets glades laid from the nearest ground that a straight spur reaches clear of the other glades (as segOK holds it), else waypoints along the shortest ground from the exit itself to the nearest glade.
  for (const x of variant || benched ? nodes.filter((d) => d.kind === 'exit') : []) {
    const xi = nodes.indexOf(x), avoid = nodes.filter((o) => (o.kind === 'exit' && o !== x) || o.shore)
    if (inner.some((v) => segOK(xi, v))) continue
    const reach = (k) => {
      const c = [k % n, (k / n) | 0], L = Math.hypot(c[0] - x.at[0], c[1] - x.at[1])
      if (L > 2.9 * d0 || !nodes.every((o) => o.kind === 'exit' || (Math.hypot(o.at[0] - c[0], o.at[1] - c[1]) >= 16 && segD(o.at[0], o.at[1], x.at, c) >= o.r + TERRA.wide + 5))) return false
      for (let t = 0; t <= L; t += 2) { const q = pix(x.at[0] + ((c[0] - x.at[0]) * t) / L, x.at[1] + ((c[1] - x.at[1]) * t) / L); if (label[q] !== id || near[q] < 1) return false }
      return true
    }
    const spur = (route, floor) => {
      const g = nodes.length
      nodes.push({ at: route.at(-1), kind: 'glade', r: 3, ...(floor < near16 ? { neck: floor } : {}) }); sync()
      if (chain(route, floor, nodeAt(route[0]), g) && segOK(xi, g)) return true
      nodes.length = g; sync()
      return false
    }
    const ends = new Set(inner.filter((v) => !nodes[v].shore).map((v) => pix(...P[v])))
    shortest(inner.filter((v) => !nodes[v].shore).map((v) => P[v]), reach, TERRA.spit, spur, avoid) || shortest([x.at], (k) => ends.has(k), 2, (route, floor) => chain(route, floor, xi, nodeAt(route.at(-1))), avoid)
  }
  const dmap = new Map()
  for (const t of delaunay(P)) for (const [u, v] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
    const key = Math.min(u, v) * V + Math.max(u, v)
    if (!dmap.has(key)) dmap.set(key, { a: Math.min(u, v), b: Math.max(u, v) })
  }
  const dEdges = [...dmap.values()].filter((e) => !isExit(e.a) && !isExit(e.b))
  for (const e of dEdges) e.ok = segOK(e.a, e.b)
  // The triangulation misses corridors on benches (a node's neighbours lie across a cliff): the shortest others that join what its corridors and the ramps leave apart.
  if (benched) {
    const set = nodes.map((_, v) => v), head = (v) => (set[v] === v ? v : (set[v] = head(set[v]))), join = (a, b) => { set[head(a)] = head(b) }, far = []
    for (const e of dEdges) if (e.ok) join(e.a, e.b)
    for (const r of ramps) for (const [u, v] of [[r.f, r.t], ...r.links]) join(nodes.indexOf(u), nodes.indexOf(v))
    for (const a of inner) for (const b of inner) if (a < b) far.push([a, b])
    for (const [a, b] of far.sort((p, q) => len(...p) - len(...q))) if (head(a) !== head(b) && segOK(a, b)) { dEdges.push({ a, b, ok: true }); join(a, b) }
  }
  const crosses = (e, f) => !e.ramp && !f.ramp && e.a !== f.a && e.a !== f.b && e.b !== f.a && e.b !== f.b && cross(P[e.a], P[e.b], P[f.a], P[f.b])
  // u: the base ground wobbled, which the terraces cut into treads (below); Hr0 the raw terraces, before glades and ramps shape them.
  const LV = levelsOf(room.biome), U = new Float32Array(N), Hr0 = Float32Array.from(G0)
  const gam = (q, gx, gz) => smoothstep(-1.1, -0.7, wobble.simplex2(gx / 90 + 9.1 * q, gz / 90 - 4.3 * q))
  const terrace = (u, gx, gz) => { const a = LV.of(u), t = (u - LV.L[a]) / (LV.L[a + 1] - LV.L[a]); return { a, t, T: (gam(a, gx, gz) * LV.J[a] * (1 - t) - gam(a + 1, gx, gz) * LV.J[a + 1] * t) / 2 } }
  for (let k = 0; k < N; k++) {
    if (label[k] !== id) continue
    const gx = ox + (k % n), gz = oz + ((k / n) | 0)
    U[k] = G0[k] + (1 - flatW[k]) * 1.2 * swell.simplex2(gx / 60 + 13.1, gz / 60 - 7.7)
    if (room.biome === 'snow') U[k] += (1 - flatW[k]) * 0.3 * (1 - 2 * Math.abs(facet.simplex2(gx / 11 + 3.3, gz / 11 - 8.1)))
    Hr0[k] += smoothstep(TERRA.fade[0], TERRA.fade[1], terr[k]) * terrace(U[k], gx, gz).T
  }
  // Crossings: two corridors between glades that cross squarely, clear of their four ends, where one stands level across the other on the raw terraces (its abutments within 3 m on Hr0) and the other's glades stand 20 m off, room for a ravine to run on past the deck; that ravine then sinks the low path (see `ravine`), so every deck spans a gap between cliffs that run on along it. The plan drops the other corridors they cut.
  const SLOT = MOVE.death + 0.5, quads = [], pairs = []
  for (const u of inner) for (const v of inner) if (u < v && len(u, v) <= 2.7 * d0) pairs.push([u, v])
  for (const [x, A] of pairs.entries()) for (const B of pairs.slice(x + 1)) {
    if (B.some((v) => A.includes(v))) continue
    const X = cross(P[A[0]], P[A[1]], P[B[0]], P[B[1]])
    if (!X || Math.abs(Math.asin(clamp(X.sin, -1, 1))) < 0.9 || [...A, ...B].some((v) => Math.hypot(X.p[0] - P[v][0], X.p[1] - P[v][1]) < nodes[v].r + 8) || !segOK(...A, B) || !segOK(...B, A)) continue
    const dir = ([u, v]) => [(P[v][0] - P[u][0]) / len(u, v), (P[v][1] - P[u][1]) / len(u, v)], h = (TERRA.wide + 1.5) / Math.abs(X.sin)
    const tilt = ([u, v]) => { const to = dir([u, v]); return Math.abs(sample(Hr0, X.p[0] - to[0] * h, X.p[1] - to[1] * h) - sample(Hr0, X.p[0] + to[0] * h, X.p[1] + to[1] * h)) }
    const far = (ab) => ab.every((v) => Math.hypot(X.p[0] - P[v][0], X.p[1] - P[v][1]) >= nodes[v].r + 20), ways = [[A, B], [B, A]].filter(([o, u]) => tilt(o) <= 3 && far(u)).sort((p, q) => tilt(p[0]) - tilt(q[0]))
    if (!ways.length) continue
    const [over, under] = ways[0]
    quads.push({ A, B, over, under, X: X.p, sin: Math.abs(X.sin) })
  }
  const exitTo = nodes.map((_, x) => isExit(x) ? inner.filter((v) => segOK(x, v)).sort((u, v) => len(x, u) - len(x, v)) : [])
  let stranded
  const tryPlan = (least) => {
    const chosen = [], most = least > 0 ? least + Math.floor(2 * rand()) : least < 0 ? 0 : 1 + Math.floor(3 * rand())
    for (const c of shuffle(quads, rand)) {
      if (chosen.length === most || !chosen.every((o) => Math.hypot(o.X[0] - c.X[0], o.X[1] - c.X[1]) > 24 && [o.A, o.B].every((ab) => ![c.A, c.B].some((cd) => cd.includes(ab[0]) && cd.includes(ab[1]))))) continue
      chosen.push({ ...c })
    }
    if (chosen.length < least) return null
    // Each exit's spur reaches the nearest glade.
    const spurs = []
    for (const x of nodes.keys()) {
      if (!isExit(x)) continue
      if (!exitTo[x].length) { stranded = +nodes[x].id.slice(1); return null }
      spurs.push({ a: x, b: exitTo[x][0] })
    }
    const edges = dEdges.filter((e) => e.ok).map((e) => ({ a: e.a, b: e.b }))
    const find = (a, b) => edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))
    for (const r of ramps) {
      edges.push({ a: nodes.indexOf(r.f), b: nodes.indexOf(r.t), ramp: r })
      for (const [u, v] of r.links) if (!find(nodes.indexOf(u), nodes.indexOf(v))) edges.push({ a: nodes.indexOf(u), b: nodes.indexOf(v) })
    }
    for (const c of chosen) {
      for (const ab of [c.over, c.under]) if (!find(...ab)) edges.push({ a: ab[0], b: ab[1] })
      c.oe = find(...c.over); c.ue = find(...c.under)
      c.oe.cross = c.ue.cross = c; c.ue.under = true
      if (c.oe.a !== c.over[0]) [c.oe.a, c.oe.b] = [c.oe.b, c.oe.a]
    }
    const joined = (es) => {
      const seen = new Set([inner[0]]), st = [inner[0]]
      while (st.length) { const v = st.pop(); for (const e of es) { const o = e.a === v ? e.b : e.b === v ? e.a : -1; if (o >= 0 && !seen.has(o)) { seen.add(o); st.push(o) } } }
      return inner.every((v) => seen.has(v))
    }
    const drop = (e) => { const rest = edges.filter((f) => f !== e); if (!e.cross && !e.ramp && !isExit(e.a) && joined(rest)) { edges.splice(edges.indexOf(e), 1); return true } return false }
    for (const c of chosen) for (const f of edges.filter((f) => f.cross !== c && (crosses(f, c.oe) || crosses(f, c.ue)))) if (!drop(f)) return null
    // No two corridors leave a node within 40 degrees of each other; then thin to a mean degree of 3.
    for (const v of inner) {
      for (let again = true; again; ) {
        again = false
        const inc = edges.filter((e) => e.a === v || e.b === v)
        for (let x = 0; x < inc.length && !again; x++) for (let y = x + 1; y < inc.length && !again; y++) {
          const o1 = inc[x].a === v ? inc[x].b : inc[x].a, o2 = inc[y].a === v ? inc[y].b : inc[y].a
          const a1 = Math.atan2(P[o1][1] - P[v][1], P[o1][0] - P[v][0]), a2 = Math.atan2(P[o2][1] - P[v][1], P[o2][0] - P[v][0])
          if (Math.abs(Math.atan2(Math.sin(a1 - a2), Math.cos(a1 - a2))) < 0.7) again = drop(len(v, o1) > len(v, o2) ? inc[x] : inc[y]) || drop(len(v, o1) > len(v, o2) ? inc[y] : inc[x])
        }
      }
    }
    const deg = (v) => edges.filter((e) => e.a === v || e.b === v).length
    for (let a = 0; a < 40 && (2 * edges.length) / inner.length > 3; a++) { const e = pick(edges); if (deg(e.a) >= 3 && deg(e.b) >= 3) drop(e) }
    if (!joined(edges)) return null
    for (const e of spurs) {
      for (const f of edges.filter((f) => crosses(e, f))) if (!drop(f)) return null
      edges.push(e)
    }
    for (let x = 0; x < edges.length; x++) for (let y = x + 1; y < edges.length; y++) if (crosses(edges[x], edges[y]) && !(edges[x].cross && edges[x].cross === edges[y].cross)) { if (!drop(edges[x].ramp || edges[x].cross ? edges[y] : edges[x])) return null; x = -1; break }
    const plan = { edges, cross: chosen }
    return chosen.every((c) => honest(plan, c.oe, c.X) && honest(plan, c.ue, c.X)) ? plan : null
  }
  // A crossed path is honest if it lies on a loop, or each side of the crossing leads out of the room or runs on (its farthest walk from the crossing) at least as far as the other side came from its last junction.
  function honest(plan, e, X) {
    const adj = nodes.map(() => [])
    for (const f of plan.edges) if (f !== e) { adj[f.a].push(f.b); adj[f.b].push(f.a) }
    const side = (s) => {
      const D = new Map([[s, Math.hypot(X[0] - P[s][0], X[1] - P[s][1])]]), heap = [[D.get(s), s]]
      while (heap.length) {
        const [c, v] = hpop(heap)
        if (c > D.get(v)) continue
        for (const o of adj[v]) if (!D.has(o) || c + len(v, o) < D.get(o)) { D.set(o, c + len(v, o)); hpush(heap, c + len(v, o), o) }
      }
      return D
    }
    const A = side(e.a)
    if (A.has(e.b)) return true
    const B = side(e.b), out = (S) => [...S.keys()].some(isExit), far = (S) => Math.max(...S.values())
    const came = (s, from) => {
      let c = Math.hypot(X[0] - P[s][0], X[1] - P[s][1]), prev = from
      for (let v = s, seen = new Set([s]); ; ) { const o = adj[v].filter((u) => u !== prev); if (o.length !== 1 || seen.has(o[0])) return c; c += len(v, o[0]); prev = v; v = o[0]; seen.add(v) }
    }
    return (out(A) || far(A) >= came(e.b, e.a)) && (out(B) || far(B) >= came(e.a, e.b))
  }
  // A room too small for its biome's crossings, 24 m apart, settles for fewer, down to none, keeping every other rule; the gate holds each biome to its least.
  let plan = null
  for (let least = CROSS_LEAST[room.biome]; least >= -1 && !plan; least--) for (let a = 0; a < 800 && !plan; a++) plan = tryPlan(least)
  if (!plan) throw replan(`room ${id}: no walk graph with honest crossings fits its ${inner.length} glades`, stranded)
  for (const e of plan.edges) e.w = e.ramp ? 3.5 : 2.5 + 2 * rand()
  const deckKind = () => weighted(DECK_KINDS, st.decks, rand())
  for (const c of plan.cross) {
    c.kind = deckKind()
    c.dhw = c.kind === 'stone' ? 2 + rand() : c.kind === 'log' ? 1.4 : c.kind === 'rope' ? 1.2 : 1.2 + 0.4 * rand()
    c.oe.w = Math.max(c.oe.w, c.dhw + 1.5)
  }

  // Each corridor's centreline, every 3 m: a path bends under noise, then is pushed off other corridors and nodes so walkable space spreads evenly, straight only near its deck (09-terrain-v5.md "One sheet", meander). A path that closes on another corridor or node more than 3 m nearer than it stood straight, and inside their clearance, eases back toward straight.
  const lines = []
  const addLine = (A, B, w, ends, e) => {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), K = Math.max(1, Math.round(L / 3)), nx = -(B[1] - A[1]) / L, nz = (B[0] - A[0]) / L
    let sX = Infinity, q = 0
    if (e?.cross) { const c = e.cross; sX = ((c.X[0] - A[0]) * (B[0] - A[0]) + (c.X[1] - A[1]) * (B[1] - A[1])) / L; q = (Math.max(c.oe.w, c.ue.w) + 2) / c.sin + 6 }
    const amp = e ? Math.min(0.15 * L, 5) * (0.7 + 0.6 * rand()) : 0, f = Math.max(1, (L / 14) * (0.7 + 0.6 * rand())), ph = 2 * Math.PI * rand(), base = [], pin = []
    for (let t = 0; t <= K; t++) {
      base.push([A[0] + ((B[0] - A[0]) * t) / K, A[1] + ((B[1] - A[1]) * t) / K])
      pin.push(e ? Math.sin((Math.PI * t) / K) * smoothstep(q, q + 12, Math.abs((t / K) * L - sX)) : 0)
    }
    const pts = base.map(([x, z], t) => { const o = pin[t] * (amp * Math.sin((Math.PI * f * t) / K + ph) + 1.5 * wobble.simplex2((ox + x) / 9 + 61, (oz + z) / 9 - 13)); return [x + nx * o, z + nz * o] })
    lines.push({ base, pts, pin, w, ends, e, under: e?.under, room: ends.some((v) => v >= 0 && loose(v)) ? 1 : TERRA.inner - 4 })
    if (e) e.line = lines.at(-1)
  }
  const addRamp = (e) => {
    const pts = [e.ramp.way[0]]
    for (const p of e.ramp.way.slice(1)) { const o = pts.at(-1), L = Math.hypot(p[0] - o[0], p[1] - o[1]); if (L >= 3 || p === e.ramp.way.at(-1)) pts.push(p) }
    lines.push({ base: pts, pts, pin: pts.map(() => 0), w: e.w, ends: [e.a, e.b], e, room: 1, ramp: true })
    e.line = lines.at(-1)
  }
  for (const e of plan.edges) if (e.ramp) addRamp(e); else addLine(P[e.a], P[e.b], e.w, [e.a, e.b], e)
  for (const [v, d] of nodes.entries()) if (d.kind === 'exit') addLine(d.at, d.door.at, 4.5, [v, -1])
  const roomFor = (ln, p, from) => { const k = pix(...p); return label[k] === id && (near[k] >= ln.room || near[k] >= near[pix(...from)]) }
  for (const ln of lines) ln.pts = ln.pts.map((p, t) => (roomFor(ln, p, ln.base[t]) ? p : ln.base[t]))
  const R = 0.45 * d0, bend = lines.map((ln) => ln.pts.map((p) => [...p]))
  for (let it = 0; it < 30; it++) for (const ln of lines) {
    if (!ln.e) continue
    for (let t = 1; t < ln.pts.length - 1; t++) {
      const [x, z] = ln.pts[t]
      let fx = 0, fz = 0
      for (const o of lines) if (o !== ln) for (const [px, pz] of o.pts) { const dx = x - px, dz = z - pz, l = Math.hypot(dx, dz); if (l < R && l > 0) { fx += ((R - l) / R) * (dx / l); fz += ((R - l) / R) * (dz / l) } }
      for (const [v, d] of nodes.entries()) if (!ln.ends.includes(v)) { const dx = x - d.at[0], dz = z - d.at[1], l = Math.hypot(dx, dz); if (l < R + d.r && l > 0) { fx += (2 * (R + d.r - l) / R) * (dx / l); fz += (2 * (R + d.r - l) / R) * (dz / l) } }
      const m = Math.hypot(fx, fz), st2 = (ln.pin[t] * Math.min(0.6, 0.3 * m)) / (m || 1)
      const B = bend[lines.indexOf(ln)], sm = (a) => 0.15 * ((ln.pts[t - 1][a] - B[t - 1][a] + ln.pts[t + 1][a] - B[t + 1][a]) / 2 - (ln.pts[t][a] - B[t][a]))
      const p = [x + fx * st2 + sm(0), z + fz * st2 + sm(1)]
      if (roomFor(ln, p, ln.pts[t])) ln.pts[t] = p
    }
  }
  const gapOf = (ln, o, use) => {
    let g = Infinity
    const shared = ln.ends.filter((v) => v >= 0 && o.ends.includes(v)), keep = (p) => shared.every((v) => Math.hypot(p[0] - P[v][0], p[1] - P[v][1]) > nodes[v].r + Math.max(ln.w, o.w) + 3)
    for (const p of use(ln)) if (keep(p)) for (const q of use(o)) if (keep(q)) g = Math.min(g, Math.hypot(p[0] - q[0], p[1] - q[1]))
    return g
  }
  const nodeGap = (ln, v, use) => Math.min(...use(ln).map((p) => Math.hypot(p[0] - P[v][0], p[1] - P[v][1])))
  const bent = lines.map((ln) => ln.pts)
  for (let pass = 0; pass < 6; pass++) {
    const bad = new Set()
    for (const [x, ln] of lines.entries()) {
      for (const o of lines.slice(x + 1)) if ((ln.e || o.e) && !(ln.e?.cross && ln.e.cross === o.e?.cross) && gapOf(ln, o, (l) => l.pts) < Math.min(gapOf(ln, o, (l) => l.base) - 3, ln.w + o.w + 6)) { bad.add(ln); bad.add(o) }
      if (ln.e) for (const v of nodes.keys()) if (!ln.ends.includes(v) && nodeGap(ln, v, (l) => l.pts) < Math.min(nodeGap(ln, v, (l) => l.base) - 3, nodes[v].r + ln.w + 5)) bad.add(ln)
    }
    if (!bad.size) break
    const k = pass < 5 ? 0.5 ** (pass + 1) : 0
    for (const ln of bad) if (ln.e) ln.pts = bent[lines.indexOf(ln)].map((p, t) => [ln.base[t][0] + k * (p[0] - ln.base[t][0]), ln.base[t][1] + k * (p[1] - ln.base[t][1])])
  }

  // The drawing as corridors (a node is a disc, an edge its bent centreline). SD is a pixel's distance from a seam, where the regions nearest two corridors that do not touch meet; walls stand only along seams, so floor fills the rest.
  const segs = [], G = lines.length + V, touch = Array.from({ length: G }, (_, g) => new Set([g]))
  lines.forEach((ln, g) => {
    for (let t = 0; t + 1 < ln.pts.length; t++) segs.push({ A: ln.pts[t], B: ln.pts[t + 1], w: ln.w, g })
    for (const v of ln.ends) if (v >= 0) { touch[g].add(lines.length + v); touch[lines.length + v].add(g) }
  })
  for (const [v, d] of nodes.entries()) segs.push({ A: d.at, B: d.at, w: d.r, g: lines.length + v })
  const quiet = plan.cross.map((c) => [...c.X, (Math.max(c.oe.w, c.ue.w) + 2) / c.sin])
  const dm = new Float32Array(N).fill(-99), calm = new Float32Array(N).fill(1), NG = new Int16Array(N).fill(-1), gmin = new Float64Array(G)
  for (let k = 0; k < N; k++) {
    if (label[k] !== id) continue
    const i = k % n, j = (k / n) | 0
    let lo = Infinity
    gmin.fill(Infinity)
    for (const el of segs) { const d = segD(i, j, el.A, el.B) - el.w; if (d < gmin[el.g]) gmin[el.g] = d; if (d < lo) lo = d }
    let g1 = 0
    for (let g = 1; g < G; g++) if (gmin[g] < gmin[g1]) g1 = g
    NG[k] = g1
    for (const [x, z, r] of quiet) calm[k] = Math.min(calm[k], smoothstep(r, r + 8, Math.hypot(i - x, j - z)))
    dm[k] = lo + 1.5 * calm[k] * wobble.simplex2((ox + i) / 13 + 17, (oz + j) / 13 - 9)
  }
  const seam = new Uint8Array(N)
  for (let k = n; k < N - n; k++) if (label[k] === id) for (const q of [k + 1, k + n]) if (label[q] === id && !touch[NG[k]].has(NG[q])) seam[k] = seam[q] = 1
  const SD = Float32Array.from(dist2(seam, n), Math.sqrt)

  // The terraces (09-terrain-v5.md "One sheet"): u crosses the biome's cliff lines (levelsOf), and each tread climbs only part of the base ground's rise, so cliffs face downhill as the island climbs. Nodes whose discs come within 8 m form a cluster, which takes the tread its mean u stands on: across its discs (and 2 m on) u keeps its own lie, scaled (lam) to stay in the middle 80% of that tread, and blends back to the open terraces over each node's reach, half its gap to the nearest other cluster, so no two reaches meet. Glades are plateaus, cliffs between them. A line comes and goes along its length (gam), and its jump fades out toward every border and shore. T is the terrace offset at full strength, jb0 the jump of the cliff under a pixel's tread and pr that cliff's profile, chosen per 40 m cell.
  // The ravine: the ground sinks SLOT + 3 m along each crossing's low path, from its deck out 24 m each way and fading over 20 m more, clear of the path's glades, its sides steep enough that the terraces stand them as cliffs.
  const sink = new Float32Array(N)
  for (const c of plan.cross) {
    const pts = c.ue.line.pts, half = c.ue.w / c.sin + 4, ends = c.under.map((v) => nodes[v])
    let s = 0
    const sX = pts.reduce((b, p, q) => { if (q) s += Math.hypot(p[0] - pts[q - 1][0], p[1] - pts[q - 1][1]); return Math.hypot(p[0] - c.X[0], p[1] - c.X[1]) < b[1] ? [s, Math.hypot(p[0] - c.X[0], p[1] - c.X[1])] : b }, [0, Infinity])[0]
    for (let q = 0, sq = 0; q < pts.length; sq += q + 1 < pts.length ? Math.hypot(pts[q + 1][0] - pts[q][0], pts[q + 1][1] - pts[q][1]) : 0, q++) {
      const [x, z] = pts[q], along = 1 - smoothstep(half + 20, half + 40, Math.abs(sq - sX)), R = c.ue.w + 2
      if (!along) continue
      for (let jj = Math.max(0, Math.floor(z - R)); jj <= Math.min(n - 1, Math.ceil(z + R)); jj++) for (let ii = Math.max(0, Math.floor(x - R)); ii <= Math.min(n - 1, Math.ceil(x + R)); ii++) {
        const k = jj * n + ii
        if (label[k] !== id) continue
        const w = along * (1 - smoothstep(c.ue.w - 1, c.ue.w, Math.hypot(ii - x, jj - z))) * Math.min(...ends.map((d) => smoothstep(d.r + 2, d.r + 12, Math.hypot(ii - d.at[0], jj - d.at[1]))))
        sink[k] = Math.max(sink[k], w * (SLOT + 3))
      }
    }
  }
  for (let k = 0; k < N; k++) { U[k] -= sink[k]; G0[k] -= sink[k] }
  const club = nodes.map((_, v) => v), head = (v) => (club[v] === v ? v : (club[v] = head(club[v])))
  const gapN = (d, e) => Math.hypot(d.at[0] - e.at[0], d.at[1] - e.at[1]) - d.r - e.r
  nodes.forEach((d, v) => nodes.forEach((e, w) => { if (w < v && gapN(d, e) < 8) club[head(v)] = head(w) }))
  const reach = nodes.map((d, v) => clamp(Math.min(...nodes.map((e, w) => (head(w) === head(v) ? Infinity : gapN(d, e) / 2 - 2))), 1, 14))
  const tread = new Map()
  for (const [v, d] of nodes.entries()) { const t = tread.get(head(v)) ?? { sum: 0, cnt: 0, span: 0, ds: [] }; t.sum += U[pix(...d.at)]; t.cnt++; t.ds.push(d); tread.set(head(v), t) }
  for (const t of tread.values()) {
    t.uc = t.sum / t.cnt
    const a = LV.of(t.uc), dL = LV.L[a + 1] - LV.L[a]
    for (const d of t.ds) for (let jj = Math.max(0, Math.floor(d.at[1] - d.r - 2)); jj <= Math.min(n - 1, d.at[1] + d.r + 2); jj++) for (let ii = Math.max(0, Math.floor(d.at[0] - d.r - 2)); ii <= Math.min(n - 1, d.at[0] + d.r + 2); ii++) if (label[jj * n + ii] === id) t.span = Math.max(t.span, Math.abs(U[jj * n + ii] - t.uc))
    t.lam = Math.min(1, (0.4 * dL) / Math.max(1e-3, t.span))
    // Centred only as far as its span needs: lifted to the tread's middle, a glade on flat ground stands as a mound over the open treads around it.
    t.mid = clamp(t.uc, LV.L[a] + 0.1 * dL + t.lam * t.span, LV.L[a + 1] - 0.1 * dL - t.lam * t.span)
  }
  const T = new Float32Array(N), jb0 = new Float32Array(N), pr = new Uint8Array(N), gB = new Float32Array(N).fill(Infinity)
  for (let k = 0; k < N; k++) {
    if (label[k] !== id) continue
    const i = k % n, j = (k / n) | 0, gx = ox + i, gz = oz + j, r0 = smoothstep(TERRA.fade[0], TERRA.fade[1], terr[k]), rim = r0 + (flatRim[k] - r0) * flatW[k]
    let wn = 0, vn = 0
    nodes.forEach((d, v) => { const w = 1 - smoothstep(d.r + 2, d.r + 2 + reach[v], Math.hypot(i - d.at[0], j - d.at[1])); if (w > wn) { wn = w; vn = v } })
    const tc = tread.get(head(vn)), { a, T: t0 } = terrace(wn ? U[k] + wn * (tc.mid + tc.lam * (U[k] - tc.uc) - U[k]) : U[k], gx, gz)
    const cxk = Math.floor((gx + 15 * cells.simplex2(gx / 50, gz / 50)) / 40), czk = Math.floor((gz + 15 * cells.simplex2(gx / 50 + 40, gz / 50 - 40)) / 40)
    T[k] = rim * t0
    jb0[k] = rim * gam(a, gx, gz) * LV.J[a]
    pr[k] = PROFILES.indexOf(weighted(PROFILES, st.cliffs, u01(0x7e8, a, cxk, czk)))
    if (pr[k] === 0) gB[k] = 1.2 + 0.55 * (1 - Math.abs(facet.simplex2(gx / 6 - 21, gz / 6 + 14)))
  }
  // Ramps: each corridor climbs the cliff lines it crosses. Along its centreline (every metre) the terraced height is eased to the midpoint of its upper and lower envelopes of slope TERRA.ramp, pinned to the heights at its two ends, so treads stay flat and each cliff becomes a ramp centred on it, cut into the upper tread and built out over the lower; across its width the ramp gives way to the terraces within 2.5 m, to a node's plateau inside its disc, and to the bare base ground toward a border as the terraces do, or a neighbour sees a different ground at the seam.
  const rampD = new Float32Array(N).fill(Infinity), rampT = new Float32Array(N), rampW = new Float32Array(N), rampB = new Uint8Array(N)
  for (const ln of lines) {
    const pts = []
    for (let t = 0; t + 1 < ln.pts.length; t++) { const [A, B] = [ln.pts[t], ln.pts[t + 1]], L = Math.hypot(B[0] - A[0], B[1] - A[1]); for (let q = 0; q < L; q++) pts.push([A[0] + ((B[0] - A[0]) * q) / L, A[1] + ((B[1] - A[1]) * q) / L]) }
    pts.push(ln.pts.at(-1))
    const S = pts.length - 1, g = pts.map(([x, z]) => sample(G0, x, z)), h = pts.map(([x, z], q) => g[q] + sample(T, x, z))
    // A high path runs level over its deck's span rather than down into the ravine.
    const c0 = !ln.under && ln.e?.cross, qX = c0 ? pts.reduce((b, p, q) => (Math.hypot(p[0] - c0.X[0], p[1] - c0.X[1]) < Math.hypot(pts[b][0] - c0.X[0], pts[b][1] - c0.X[1]) ? q : b), 0) : -1, sp = c0 ? Math.ceil(c0.ue.w / c0.sin + 1.5) : 0, a0 = Math.max(0, qX - sp), a1 = Math.min(S, qX + sp)
    for (let q = a0 + 1; c0 && q < a1; q++) h[q] = h[a0] + ((h[a1] - h[a0]) * (q - a0)) / (a1 - a0)
    const m = Math.max(TERRA.ramp, (Math.abs(h[S] - h[0]) + 1e-3) / S), c = h.map((_, q) => {
      if (ln.ramp) return h[0] + ((h[S] - h[0]) * q) / S
      let lo = Infinity, hi = -Infinity
      for (let r = 0; r <= S; r++) { lo = Math.min(lo, h[r] + m * Math.abs(q - r)); hi = Math.max(hi, h[r] - m * Math.abs(q - r)) }
      return clamp((lo + hi) / 2, Math.max(h[0] - m * q, h[S] - m * (S - q)), Math.min(h[0] + m * q, h[S] + m * (S - q)))
    })
    pts.forEach(([x, z], q) => {
      if (c0 && q > a0 && q < a1) return
      const R = ln.w + 2.5
      for (let jj = Math.max(0, Math.floor(z - R)); jj <= Math.min(n - 1, Math.ceil(z + R)); jj++) for (let ii = Math.max(0, Math.floor(x - R)); ii <= Math.min(n - 1, Math.ceil(x + R)); ii++) {
        const k = jj * n + ii, d = Math.hypot(ii - x, jj - z)
        if (label[k] === id && d < rampD[k]) { rampD[k] = d; rampT[k] = c[q] - (ln.ramp ? G0[k] : g[q]); rampW[k] = ln.w; rampB[k] = ln.ramp ? 1 : 0 }
      }
    })
  }
  for (let k = 0; k < N; k++) {
    if (rampD[k] === Infinity) continue
    const i = k % n, j = (k / n) | 0
    let w = (1 - smoothstep(rampW[k] - 1, rampW[k] + 2.5, rampD[k])) * smoothstep(TERRA.fade[0], rampB[k] ? TERRA.fade[0] + 4 : TERRA.fade[1], terr[k])
    for (const d of nodes) w *= smoothstep(d.r - 2, d.r + 4, Math.hypot(i - d.at[0], j - d.at[1]))
    T[k] += w * (rampT[k] - T[k]); jb0[k] *= 1 - w
  }
  // Slots: under each deck the low path runs SLOT below the lower abutment, then climbs away at TERRA.ramp until it meets its own ground, never lower than a climb at TERRA.ramp down from either of its glades allows (a tight crossing gives up clearance rather than sink a glade in a pit), cut sheer through anything above that across its width, its walls standing plumb (gB) for 8 m around; the ravine has usually sunk it there already.
  const Xc = new Float32Array(N), slots = new Float32Array(N).fill(Infinity)
  for (const c of plan.cross) {
    const pts = [], [u, v] = c.over, t = [(P[v][0] - P[u][0]) / len(u, v), (P[v][1] - P[u][1]) / len(u, v)], half = c.ue.w / c.sin + 1
    for (let q = 0; q + 1 < c.ue.line.pts.length; q++) { const [A, B] = [c.ue.line.pts[q], c.ue.line.pts[q + 1]], L = Math.hypot(B[0] - A[0], B[1] - A[1]); for (let r = 0; r < L; r++) pts.push([A[0] + ((B[0] - A[0]) * r) / L, A[1] + ((B[1] - A[1]) * r) / L]) }
    pts.push(c.ue.line.pts.at(-1))
    const y = pts.map(([x, z]) => sample(G0, x, z) + sample(T, x, z)), hO = Math.min(...[-half, half].map((s) => sample(G0, c.X[0] + t[0] * s, c.X[1] + t[1] * s) + sample(T, c.X[0] + t[0] * s, c.X[1] + t[1] * s))) - SLOT
    const qX = pts.reduce((b, p, q) => (Math.hypot(p[0] - c.X[0], p[1] - c.X[1]) < Math.hypot(pts[b][0] - c.X[0], pts[b][1] - c.X[1]) ? q : b), 0)
    const ends = c.under.map((v) => nodes[v]), yE = ends.map((d) => sample(G0, ...d.at) + sample(T, ...d.at))
    for (let q = 0; q < pts.length; q++) {
      const [x, z] = pts[q], R = c.ue.w + 8, f = Math.max(hO + TERRA.ramp * Math.max(0, Math.abs(q - qX) - half), ...ends.map((d, e) => yE[e] - TERRA.ramp * Math.max(0, Math.hypot(x - d.at[0], z - d.at[1]) - d.r)))
      if (f >= y[q]) continue
      for (let jj = Math.max(0, Math.floor(z - R)); jj <= Math.min(n - 1, Math.ceil(z + R)); jj++) for (let ii = Math.max(0, Math.floor(x - R)); ii <= Math.min(n - 1, Math.ceil(x + R)); ii++) {
        const k = jj * n + ii, d = Math.hypot(ii - x, jj - z)
        if (label[k] !== id) continue
        gB[k] = Infinity
        if (d < c.ue.w) slots[k] = Math.min(slots[k], f)
      }
    }
  }
  for (let k = 0; k < N; k++) if (slots[k] < Infinity) Xc[k] = Math.min(0, slots[k] - G0[k] - T[k])
  // H, the ground: the terraces (each faded further by keep), never under TERRA.shore (or a beach's own rise, before any ravine sank it), ravines and slots included, so no path runs under the sea, with every back-leaning cliff of 5 m or more laid back to its grade gB by a lower envelope. A face pixel lowered under 1.15 m snaps back to its tread, so a rim and the face below it always differ by a slide.
  const keep = new Float32Array(N).fill(1), H = new Float32Array(N), jb = new Float32Array(N)
  const dry = Float32Array.from(sink, (v, k) => Math.min(TERRA.shore, G0[k] + v))
  const shape = () => {
    for (let k = 0; k < N; k++) { H[k] = Math.max(G0[k] + keep[k] * T[k] + Xc[k], dry[k]); jb[k] = keep[k] * jb0[k] }
    const W = Float32Array.from(H)
    for (let changed = true; changed; ) {
      changed = false
      for (const d of [1, -1]) for (let s = 0; s < N; s++) {
        const k = d > 0 ? s : N - 1 - s, x = k % n
        if (jb[k] < MOVE.death || gB[k] === Infinity) continue
        for (const q of [(d > 0 ? x > 0 : x < n - 1) ? k - d : -1, k - d * n]) if (q >= 0 && q < N && H[q] + gB[k] < H[k] - 1e-4) { H[k] = H[q] + gB[k]; changed = true }
      }
    }
    for (let k = 0; k < N; k++) if (W[k] - H[k] < 1.15) H[k] = W[k]
    // No cliff of 3-4 m: a foot under one of 3-3.5 m rises to leave 2.8 m, under 3.5-4 m falls to leave 4.3 m (rises if that would sink it under dry), the ground around it (its own side, within 6 m) eased along.
    for (let pass = 0; pass < 4; pass++) {
      const up = new Float32Array(N), dn = new Float32Array(N)
      for (let k = n; k < N - n; k++) {
        if (label[k] !== id || terr[k] < TERRA.fade[0]) continue
        let raise = 0, lower = 0
        for (const d of [1, -1, n, -n]) {
          if (!(H[k + d] - H[k] > MOVE.step)) continue
          let c = k + d
          for (let s = 1; s < 25 && c + d >= 0 && c + d < N && H[c + d] - H[c] > MOVE.step; s++) c += d
          const J = H[c] - H[k]
          if ((J >= 3 && J < 3.5) || (J >= 3.5 && J < MOVE.death && H[k] - (4.3 - J) < dry[k])) raise = Math.max(raise, J - 2.8)
          else if (J >= 3.5 && J < MOVE.death) lower = Math.max(lower, 4.3 - J)
        }
        if (!raise && !lower) continue
        const i = k % n, j = (k / n) | 0
        for (let jj = Math.max(0, j - 6); jj <= Math.min(n - 1, j + 6); jj++) for (let ii = Math.max(0, i - 6); ii <= Math.min(n - 1, i + 6); ii++) {
          const q = jj * n + ii, w = 1 - smoothstep(0, 6.5, Math.hypot(ii - i, jj - j))
          if (label[q] !== id || terr[q] < TERRA.fade[0] || Math.abs(H[q] - H[k]) > MOVE.ledge - 0.3) continue
          up[q] = Math.max(up[q], w * raise); dn[q] = Math.max(dn[q], w * lower)
        }
      }
      for (let k = 0; k < N; k++) H[k] = Math.max(H[k] + up[k] - dn[k], dry[k])
    }
  }
  shape()

  // Between corridors lie faces; TERRA.walled of them get a rock or thicket wall along their seam, clear of corridors and 2 m clear of cliffs, each wall running on through the border band as thicket; the largest `barriers`-3 of them rock (the biome's least), the rest thicket where the biome grows it. A thicket wall is about two bushes thick, now and then three.
  const fc = new Int32Array(N).fill(-1), faces = [], inFace = (k) => label[k] === id && near[k] >= TERRA.clear && dm[k] >= 0
  for (let k0 = 0; k0 < N; k0++) {
    if (!inFace(k0) || fc[k0] >= 0) continue
    const st2 = [k0]
    let px = 0
    fc[k0] = faces.length
    while (st2.length) {
      const k = st2.pop(), x = k % n
      px++
      for (const o of [x < n - 1 ? 1 : 0, x > 0 ? -1 : 0, n, -n]) { const q = k + o; if (o && q >= 0 && q < N && fc[q] < 0 && inFace(q)) { fc[q] = faces.length; st2.push(q) } }
    }
    faces.push({ px, wall: null })
  }
  const real = faces.filter((f) => f.px >= 40)
  shuffle(real, rand).forEach((f, q) => { f.wall = q < Math.round((1 - TERRA.walled) * real.length) ? null : st.thicket > 0 ? 'thicket' : null })
  const rocks = st.barriers + Math.floor((4 - st.barriers) * rand())
  for (const f of [...real].sort((a, b) => b.px - a.px).slice(0, rocks)) f.wall = 'rock'
  const band = new Int32Array(N).fill(-1), queue = []
  for (let k = 0; k < N; k++) if (fc[k] >= 0 && faces[fc[k]].wall) { band[k] = fc[k]; queue.push(k) }
  for (let h = 0; h < queue.length; h++) {
    const k = queue[h], x = k % n
    for (const o of [x < n - 1 ? 1 : 0, x > 0 ? -1 : 0, n, -n]) { const q = k + o; if (o && q >= 0 && q < N && band[q] < 0 && label[q] === id && near[q] < TERRA.clear && dm[q] >= 0) { band[q] = band[k]; queue.push(q) } }
  }
  const steep = new Uint8Array(N), rocky = new Float32Array(N).fill(NaN), rockOf = new Int32Array(N).fill(-1)
  for (let k = n; k < N - n; k++) for (const q of [k + 1, k + n]) if (Math.abs(H[k] - H[q]) > MOVE.ledge) steep[k] = steep[q] = 1
  const CD = Float32Array.from(dist2(steep, n), Math.sqrt)
  for (let k = 0; k < N; k++) {
    const f = band[k] >= 0 ? faces[band[k]] : null
    if (!f) continue
    const gx = ox + (k % n), gz = oz + ((k / n) | 0), wb = 0.5 + 0.5 * wobble.simplex2(gx / 9, gz / 9 + 50), wn = 0.5 + 0.5 * wobble.simplex2(gx / 7 + 3, gz / 7 - 8)
    const half = f.wall === 'rock' && fc[k] >= 0 ? 2.2 + 2 * wn : 1.2 + wn + 2.4 * Math.max(0, wobble.simplex2(gx / 11 - 40, gz / 11 + 2) - 0.6)
    const wd = Math.min(half - SD[k], dm[k] - 1.5, CD[k] - 2)
    if (fc[k] >= 0 && f.wall === 'rock') { const w = Math.min(wd, near[k] - TERRA.clear); if (w > Ow[k]) { obs(k, w, 0, 0, 1.2, grade(PROFILES[pr[k]], ox + (k % n), oz + ((k / n) | 0))); rocky[k] = wb; rockOf[k] = band[k] } }
    else if (wd > 0 && E[k] > 0 && Ow[k] < -1) pre[k] = KIND.THICKET
  }

  // The body's rules on H (verify.js): a column is live unless thicket, cut or rock; a slide where its nearest live heights across both axes climb more than 1 m per metre. Legalizing raises the lower of two non-slide neighbours out of a forbidden band (a step too high to walk, a drop too far to survive) to just inside the band below, until nothing moves.
  const live = (k) => pre[k] !== KIND.THICKET && !cut[k] && Ow[k] <= 0
  const slideAt = (k) => {
    const x = k % n
    let ax = Infinity, az = Infinity
    for (const q of [x > 0 ? k - 1 : -1, x < n - 1 ? k + 1 : -1]) if (q >= 0 && live(q)) ax = Math.min(ax, Math.abs(H[q] - H[k]))
    for (const q of [k - n, k + n]) if (q >= 0 && q < N && live(q)) az = Math.min(az, Math.abs(H[q] - H[k]))
    return Math.hypot(ax, az) > 1
  }
  const nb4 = (k) => { const x = k % n; return [x > 0 ? k - 1 : -1, x < n - 1 ? k + 1 : -1, k - n, k + n].filter((q) => q >= 0 && q < N) }
  const legalize = () => {
    const inQ = new Uint8Array(N), Q = []
    const push = (k) => { if (!inQ[k]) { inQ[k] = 1; Q.push(k) } }
    for (let k = 0; k < N; k++) if (label[k] === id) push(k)
    while (Q.length) {
      const k = Q.pop()
      inQ[k] = 0
      if (!live(k) || slideAt(k)) continue
      for (const q of nb4(k)) {
        if (!live(q) || slideAt(q)) continue
        const lo = H[k] < H[q] ? k : q, hi = Math.max(H[k], H[q]), d = hi - H[lo]
        if (label[lo] !== id || near[lo] < TERRA.fade[0]) continue
        const to = d > MOVE.step - 0.01 && d < MOVE.ledge ? hi - MOVE.step + 0.05 : d > MOVE.safe - 0.01 && d < MOVE.death + 0.01 ? hi - MOVE.safe + 0.1 : NaN
        if (to === to) { H[lo] = to; push(lo); for (const o of nb4(lo)) push(o) }
      }
    }
  }

  // One sheet: the room's walkable ground falls into step pieces (|dh| up to MOVE.step), joined both ways by decks and one way by survivable drops. A piece the first exit cannot both reach and return from is a stray: sealed off by bushes alone it gets a path through them (`tunnel`); sealed by no cliff (under 40 px, or a corner of rock walls and river) it turns to thicket; a cliff-ringed one, a wraparound, gets a disc of faded terraces where it comes nearest the rest, so the ground ramps up to it, and the ground is shaped again (on benches it turns to thicket instead: a fade would level the bench ramps).
  const deckEnds = plan.cross.map((c) => { const [u, v] = c.over, l = len(u, v), t = [(P[v][0] - P[u][0]) / l, (P[v][1] - P[u][1]) / l], h = c.ue.w / c.sin + 1.5; return [pix(c.X[0] - t[0] * h, c.X[1] - t[1] * h), pix(c.X[0] + t[0] * h, c.X[1] + t[1] * h)] })
  const walk = (k) => label[k] === id && live(k) && Ow[k] <= -1.2 && E[k] >= 2 && !slideAt(k), mainPx = new Uint8Array(N)
  let wraps = 0
  for (let round = 0; ; round++) {
    legalize()
    const pc = new Int32Array(N).fill(-1), size = []
    for (let k0 = 0; k0 < N; k0++) {
      if (pc[k0] >= 0 || !walk(k0)) continue
      const stk = [k0]
      pc[k0] = size.length
      let cnt = 0
      while (stk.length) { const k = stk.pop(); cnt++; for (const q of nb4(k)) if (pc[q] < 0 && Math.abs(H[q] - H[k]) <= MOVE.step && walk(q)) { pc[q] = size.length; stk.push(q) } }
      size.push(cnt)
    }
    const fwd = size.map(() => new Set()), bwd = size.map(() => new Set())
    const join = (a, b) => { if (a !== b) { fwd[a].add(b); bwd[b].add(a) } }
    for (let k = 0; k < N; k++) if (pc[k] >= 0) for (const q of nb4(k)) if (pc[q] >= 0 && H[k] - H[q] >= MOVE.ledge && H[k] - H[q] <= MOVE.safe) join(pc[k], pc[q])
    for (const [a, b] of deckEnds) if (pc[a] >= 0 && pc[b] >= 0) { join(pc[a], pc[b]); join(pc[b], pc[a]) }
    const m0 = pc[pix(...nodes[0].at)]
    if (m0 < 0) throw new Error(`room ${id}: exit ${nodes[0].id} stands on no walkable ground`)
    const reach = (adj) => { const seen = new Uint8Array(size.length), stk = [m0]; seen[m0] = 1; while (stk.length) for (const b of adj[stk.pop()]) if (!seen[b]) { seen[b] = 1; stk.push(b) } return seen }
    const A = reach(fwd), B = reach(bwd), inMain = (p) => A[p] && B[p]
    for (let k = 0; k < N; k++) mainPx[k] = pc[k] >= 0 && inMain(pc[k]) ? 1 : 0
    const strays = size.map((s, p) => (inMain(p) ? 0 : s))
    if (!strays.some((s) => s)) break
    const src = new Int32Array(N).fill(-1), dq = []
    for (let k = 0; k < N; k++) if (mainPx[k]) { src[k] = k; dq.push(k) }
    for (let h = 0; h < dq.length; h++) for (const q of nb4(dq[h])) if (src[q] < 0 && label[q] === id) { src[q] = src[dq[h]]; dq.push(q) }
    const best = size.map(() => -1), gap = (k) => (src[k] < 0 ? Infinity : Math.hypot((k % n) - (src[k] % n), ((k / n) | 0) - ((src[k] / n) | 0)))
    for (let k = 0; k < N; k++) { const p = pc[k]; if (p >= 0 && strays[p] && (best[p] < 0 || gap(k) < gap(best[p]))) best[p] = k }
    // A stray sealed off only by bushes (a corner between a thicket wall, a river and the sea) gets a path cleared through them: the shortest run of thicket, up to 8 px, whose every step a body can walk.
    const tunnel = (p) => {
      const from = new Int32Array(N).fill(-2), depth = new Uint8Array(N), dq = []
      for (let k = 0; k < N; k++) if (pc[k] === p) { from[k] = -1; dq.push(k) }
      for (let h = 0; h < dq.length; h++) {
        const k = dq[h]
        if (mainPx[k]) { for (let c = from[k]; c >= 0 && pc[c] !== p; c = from[c]) for (const o of [c, ...nb4(c)]) if (pre[o] === KIND.THICKET && label[o] === id) pre[o] = 0; return true }
        for (const q of nb4(k)) if (from[q] === -2 && label[q] === id && !cut[q] && Ow[q] <= 0 && Math.abs(H[q] - H[k]) <= MOVE.step && (mainPx[q] || (pre[q] === KIND.THICKET && depth[k] < 8))) { from[q] = k; depth[q] = depth[k] + 1; dq.push(q) }
      }
      return false
    }
    for (const [p, s] of strays.entries()) {
      if (!s) continue
      if (s >= 40 && tunnel(p)) continue
      let cliffy = false
      if (s >= 40) for (let k = 0; k < N && !cliffy; k++) if (pc[k] === p) cliffy = nb4(k).some((q) => label[q] === id && live(q) && pc[q] !== p && Math.abs(H[q] - H[k]) > MOVE.step)
      if (!cliffy || benched || round === 8 || best[p] < 0 || src[best[p]] < 0) { for (let k = 0; k < N; k++) if (pc[k] === p) pre[k] = KIND.THICKET; if (cliffy) wraps += s; continue }
      const k = best[p], x = ((k % n) + (src[k] % n)) / 2, z = (((k / n) | 0) + ((src[k] / n) | 0)) / 2, R = Math.min(30, 6 + 2.5 * Math.abs(H[k] - H[src[k]]))
      for (let j = Math.max(0, Math.floor(z - R)); j <= Math.min(n - 1, z + R); j++) for (let i = Math.max(0, Math.floor(x - R)); i <= Math.min(n - 1, x + R); i++) keep[j * n + i] = Math.min(keep[j * n + i], smoothstep(3, R, Math.hypot(i - x, j - z)))
    }
    if (round < 8) shape()
  }

  // Overhangs and sheer faces: within 3.5 m out from a cliff of 5 m or more, the foot carries the rim's height Hr and its distance out from the rim's centre as Er, over which `lip` leans out; an overhang only from lines of 8 m or more, a sheer face's lean held under a metre.
  const Hr = Float32Array.from(H), Er = new Float32Array(N).fill(-99), Os = new Float32Array(N), Ocap = new Float32Array(N)
  for (let k = n; k < N - n; k++) {
    if (!walk(k) || pr[k] === 0 || jb[k] < MOVE.death || !nb4(k).some((q) => H[k] - H[q] >= MOVE.death)) continue
    const i = k % n, j = (k / n) | 0, sv = 0.5 + 0.5 * facet.simplex2((ox + i) / 15 + 7, (oz + j) / 15 - 3)
    Er[k] = 0.5; Hr[k] = H[k]
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const d = Math.hypot(dx, dz), p = (j + dz) * n + i + dx
      if (d > 3.5 || d < 0.5 || i + dx < 0 || i + dx >= n || label[p] !== id || H[k] - H[p] < MOVE.death || 0.5 - d <= Er[p]) continue
      const J = H[k] - H[p], ov = pr[k] === 2 && J >= 8
      Er[p] = 0.5 - d; Hr[p] = H[k]
      Os[p] = ov ? 0.4 + 0.35 * sv : 0.3 * sv; Ocap[p] = ov ? Math.min(2.5, TERRA.lean * (J - 5)) : Math.min(1, 0.2 * (J - 5))
    }
  }
  // Swamp water (swamp-water.js) is cut into the walked ground before the columns read H.
  const swamp = SWAMP_WATER.on && room.biome === 'swamp'
    ? carveSwamp({ n, id, seed: room.seed, H, ok: (k) => walk(k) && Er[k] < -90 && pre[k] !== KIND.THICKET, lines: lines.map((l) => l.pts), nodes, cross: plan.cross.map((x) => x.X) })
    : null
  if (swamp) for (let k = 0; k < N; k++) if (Er[k] < -90) Hr[k] = H[k]
  for (let k = 0; k < N; k++) {
    if (E[k] === 99) Lo[k] = Hi[k] = H[k]
    if (rocky[k] !== rocky[k]) continue
    const i = k % n, j = (k / n) | 0
    let m = -Infinity
    for (let b = Math.max(0, j - 3); b <= Math.min(n - 1, j + 3); b++) for (let a = Math.max(0, i - 3); a <= Math.min(n - 1, i + 3); a++) m = Math.max(m, H[b * n + a])
    Ot[k] = m + st.crag[0] + (st.crag[1] - st.crag[0]) * rocky[k]; Ob[k] = H[k]
  }

  // Decks: a log (a 1.4 m trunk planed flat on top), planks, a rope bridge sagging up to 0.8 m (less where it climbs, so its steeper end stays a step), or a stone arch thickening into the high ground, each laid along its high path across the low one and meeting the heaped ground 1.5 m past each rim. A slab must stay over 1 m thick plus its steepest rise per metre, or it falls between lattice levels, vanishing from the mesh or splitting where it climbs.
  const decks = [], deckY = new Float32Array(N).fill(NaN), deckOf = new Int8Array(N).fill(-1), top = (x, z) => sample(H, x, z)
  for (const c of plan.cross) {
    const [u, v] = c.over, l = len(u, v), t = [(P[v][0] - P[u][0]) / l, (P[v][1] - P[u][1]) / l], half = c.ue.w / c.sin, at = (s) => [c.X[0] + t[0] * s, c.X[1] + t[1] * s]
    const P0 = at(-half - 1.5), P1 = at(half + 1.5), R0 = at(-half), R1 = at(half), dl = 2 * half + 3
    const tilt = clamp([P0, P1].reduce((a, [x, z]) => a + (sample(H, x + t[1], z - t[0]) - sample(H, x - t[1], z + t[0])) / 4, 0), -0.35, 0.35)
    const y0 = top(...at(-half - 1)), y1 = top(...at(half + 1)), span = dl - 3
    const sag = c.kind === 'rope' ? clamp(((0.7 - Math.abs(y1 - y0) / span) * span) / Math.PI, 0, 0.8) : 0
    c.deck = { kind: c.kind, P0, P1, y0, y1, e0: top(...P0), e1: top(...P1), tilt, hw: c.dhw, len: dl, rim: 1.5 / dl, sag }
    decks.push(c.deck)
  }
  const frame = (dk, x, z) => {
    const dx = (dk.P1[0] - dk.P0[0]) / dk.len, dz = (dk.P1[1] - dk.P0[1]) / dk.len, rx = x - dk.P0[0], rz = z - dk.P0[1], u = (rx * dx + rz * dz) / dk.len
    const e = rx * dz - rz * dx
    const w = clamp((u - dk.rim) / (1 - 2 * dk.rim), 0, 1)
    const ends = u < dk.rim ? (dk.e0 - dk.y0) * (1 - Math.max(u, 0) / dk.rim) : u > 1 - dk.rim ? (dk.e1 - dk.y1) * (1 - (1 - Math.min(u, 1)) / dk.rim) : 0
    return { u, e, y: dk.y0 + (dk.y1 - dk.y0) * w + ends + dk.tilt * e - dk.sag * Math.sin(Math.PI * w) }
  }
  const deckPoint = (dk, u) => { const f = frame(dk, dk.P0[0] + (dk.P1[0] - dk.P0[0]) * u, dk.P0[1] + (dk.P1[1] - dk.P0[1]) * u); return [dk.P0[0] + (dk.P1[0] - dk.P0[0]) * u, dk.P0[1] + (dk.P1[1] - dk.P0[1]) * u, f.y] }
  for (const dk of decks) { dk.rise = 0; for (let s = 0; s < dk.len; s++) dk.rise = Math.max(dk.rise, Math.abs(deckPoint(dk, Math.min(1, (s + 1) / dk.len))[2] - deckPoint(dk, s / dk.len)[2])) }
  const deckV = (dk, x, y, z) => {
    const f = frame(dk, x, z), ends = Math.min(f.u, 1 - f.u) * dk.len + 0.3
    if (dk.kind === 'log') return Math.min(1.4 - Math.hypot(f.e, y - (f.y - 0.5)), f.y - y, ends)
    if (dk.kind === 'stone') { const q = f.u * 2 - 1; return Math.min(dk.hw - Math.abs(f.e), f.y - y, y - (f.y - 1.6 - 4 * q * q), ((1.04 - Math.abs(q)) * dk.len) / 2) }
    return Math.min(dk.hw - Math.abs(f.e), f.y - y, y - (f.y - 1.1 - dk.rise), ends)
  }
  for (const [d, dk] of decks.entries()) {
    const R = dk.len / 2 + dk.hw + 3, mx = (dk.P0[0] + dk.P1[0]) / 2, mz = (dk.P0[1] + dk.P1[1]) / 2
    for (let j = Math.max(0, Math.floor(mz - R)); j <= Math.min(n - 1, mz + R); j++) for (let i = Math.max(0, Math.floor(mx - R)); i <= Math.min(n - 1, mx + R); i++) {
      const f = frame(dk, i, j)
      if (f.u >= 0 && f.u <= 1 && Math.abs(f.e) < (dk.kind === 'log' ? 1.2 : dk.hw)) { deckY[j * n + i] = f.y; deckOf[j * n + i] = d }
    }
  }

  // The rock field: >= 0 is rock. fillGrid samples the same columns at the lattice, so the lattice and at() agree exactly.
  const ARR = [Lo, Hi, E, Ow, Ot, Ob, Oc, phi, rug, H, Hr, Er, Os, Ocap, Og], c = new Float64Array(ARR.length)
  const colV = (y) => {
    const fr = c[8] > 0 ? Math.min(c[8], 1) * clamp(c[1] - c[0] - 3.3, 0, 1) : 0
    const ground = Math.max(c[9] - y, c[11] > -3 ? Math.min(c[10] - y, c[11] + lip(c[9], c[12], c[13], y, c[7])) : -99)
    const vf = Math.max(c[0] - y, Math.min(ground, c[2] + (fr > 0 ? fr * off(c[0], c[1], c[7], y, 2.4, c[1] - MOVE.death, 0.35, 2.5 * clamp(2 - c[8], 0, 1)) : 0)))
    const vo = Math.min(c[4] - y, c[3] + (c[3] <= -8 || c[3] >= 8 ? 0 : c[14] > 0.05 ? 0.5 * off(c[5], c[4], c[7], y, 0.6, Infinity, 0, 2.5) - c[14] * Math.max(0, y - c[5] - 0.3) : c[14] < -0.05 ? off(c[5], c[4], c[7], y, c[6], Infinity, -0.3, 2.5) + lip(c[5], -0.8 * c[14], 2.5, y, c[7]) : off(c[5], c[4], c[7], y, 0.5 * c[6], Infinity, 0.5, 2.5)))
    return Math.max(vf, vo)
  }
  const extra = (v, x, y, z) => { for (const dk of decks) v = Math.max(v, deckV(dk, x, y, z)); return v }
  function at(x, y, z) {
    const fx = clamp(x, 0, n - 1.001), fz = clamp(z, 0, n - 1.001), i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * n + i
    for (let a = 0; a < ARR.length; a++) { const A = ARR[a]; c[a] = (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + n] * (1 - tx) + A[k + n + 1] * tx) * tz }
    return extra(colV(y), x, y, z)
  }
  let yLo = Infinity, yHi = -Infinity
  for (let k = 0; k < N; k++) { yLo = Math.min(yLo, Lo[k], Hi[k]); yHi = Math.max(yHi, Hi[k], Hr[k], Ow[k] > -3 ? Ot[k] + 3 : -Infinity) }
  for (const dk of decks) yHi = Math.max(yHi, dk.y0, dk.y1)
  const yMin = Math.floor(yLo) - 3, yMax = Math.ceil(yHi) + 8, ny = yMax - yMin + 1
  const grid = new Float32Array(N * ny)
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0, b = k * ny
    for (let a = 0; a < ARR.length; a++) c[a] = ARR[a][k]
    const more = decks.some((dk) => { const f = frame(dk, i, j); return f.u > -0.1 && f.u < 1.1 && Math.abs(f.e) < dk.hw + 2 })
    for (let y = 0; y < ny; y++) { const v = colV(yMin + y); grid[b + y] = more ? extra(v, i, yMin + y, j) : v }
  }
  dropCrumbs(grid, n, ny)

  // What the body walks: the spans verify sees, flooded by its rules (ladders and ropes included) from the first exit; floor is the room's walked ground, D the signed distance to walked ground anywhere on the patch.
  const kind = pre, F = new Float32Array(N), D = new Float32Array(N)
  const field = { lab: null, n, N, ny, yMin, yMax, D, F, kind, trail: null, rav: null, deckY, decks, links: null, cave: null, waterY: 0, byId: null, at, fillGrid: () => grid, inCave: () => false, deckPoint, route: null, lookAt: null, swamp }
  let sp, SN, col
  const readSpans = () => { sp = spans(field, grid); SN = sp.top.length; col = new Int32Array(SN); for (let k = 0; k < N; k++) for (let q = sp.start[k]; q < sp.start[k + 1]; q++) col[q] = k }
  readSpans()
  const spanAt = (x, z, y, why) => {
    const k = pix(x, z)
    let b = -1
    for (let q = sp.start[k]; q < sp.start[k + 1]; q++) if (Math.abs(sp.top[q] - y) < 1 && (b < 0 || Math.abs(sp.top[q] - y) < Math.abs(sp.top[b] - y))) b = q
    if (b < 0) throw new Error(`room ${id}: no standable ground at ${why} (${Math.round(x)}, ${Math.round(z)})`)
    return b
  }
  const hopTo = new Map(), hopBack = new Map(), add = (m, a, b) => { if (!m.has(a)) m.set(a, []); m.get(a).push(b) }
  // Ladders and ropes: on sheer cliffs of MOVE.death or more within the sheet, 25 m from crossings and from each other, a ladder (climbed both ways) and a rope (down only) join the nodes nearest their top and foot; half the rooms try a drop first in place of the rope, a ledge of MOVE.ledge-safe the body jumps down.
  const hops = [], cand = [], stands = (k) => { for (let q = sp.start[k]; q < sp.start[k + 1]; q++) if (Math.abs(sp.top[q] - H[k]) < 1 && !sp.slide[q]) return true; return false }, nearest = (k) => nodes.reduce((b, d, v) => (Math.hypot(d.at[0] - (k % n), d.at[1] - ((k / n) | 0)) < Math.hypot(nodes[b].at[0] - (k % n), nodes[b].at[1] - ((k / n) | 0)) ? v : b), 0)
  const dropping = rand() < 0.5, ledges = []
  for (let k = n; k < N - n; k++) if (mainPx[k]) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const q = k + dx + dz * n, dh = H[k] - H[q]
    if (!mainPx[q]) continue
    if (pr[k] === 1 && jb[k] >= MOVE.death && dh >= MOVE.death) cand.push([k, dx, dz])
    if (dh >= MOVE.ledge && dh <= MOVE.safe) ledges.push([k, dx, dz])
  }
  const tryHop = (list, kind) => {
    for (const [k, nx, nz] of shuffle(list, rand)) {
      const g = { x: (k % n) + nx / 2, z: ((k / n) | 0) + nz / 2, nx, nz }, a = pix(g.x - 3 * nx, g.z - 3 * nz), b = pix(g.x + 3 * nx, g.z + 3 * nz)
      if (!mainPx[a] || !mainPx[b] || Math.abs(H[a] - H[k]) > 1.5 || Math.abs(H[b] - H[k + nx + nz * n]) > 1.5 || !stands(a) || !stands(b)) continue
      if ([...plan.cross.map((c) => c.X), ...hops.map((h) => [h.gap.x, h.gap.z])].some(([x, z]) => Math.hypot(x - g.x, z - g.z) < 25)) continue
      const hi = nearest(a), lo = nearest(b)
      if (hi !== lo) { hops.push({ a: hi, b: lo, kind, gap: g, ends: [a, b] }); return true }
    }
    return false
  }
  tryHop(cand, 'ladder')
  if (!(dropping && tryHop(ledges, 'drop'))) tryHop(cand, 'rope')
  const mapHops = () => {
    hopTo.clear(); hopBack.clear()
    for (const h of hops) {
      const [a, b] = h.ends, hs = spanAt(a % n, (a / n) | 0, H[a], `the top of a ${h.kind}`), ls = spanAt(b % n, (b / n) | 0, H[b], `the foot of a ${h.kind}`)
    add(hopTo, hs, ls); add(hopBack, ls, hs)
    if (h.kind === 'ladder') { add(hopTo, ls, hs); add(hopBack, hs, ls) }
    }
  }
  mapHops()
  const NB = [1, -1, n, -n]
  const flood = (from, back) => {
    const seen = new Uint8Array(SN), queue = [from]
    seen[from] = 1
    while (queue.length) {
      const q0 = queue.pop(), k = col[q0], h = sp.top[q0], cl = sp.ceil[q0], x = k % n
      for (const o of NB) {
        const q = k + o
        if (q < 0 || q >= N || (o === 1 && x === n - 1) || (o === -1 && x === 0)) continue
        for (let t = sp.start[q]; t < sp.start[q + 1]; t++) {
          if (seen[t] || sp.slide[t]) continue
          const dh = back ? h - sp.top[t] : sp.top[t] - h
          if (dh > MOVE.body || dh < -MOVE.safe || Math.min(cl, sp.ceil[t]) - Math.max(h, sp.top[t]) < MOVE.head) continue
          seen[t] = 1; queue.push(t)
        }
      }
      for (const t of (back ? hopBack : hopTo).get(q0) ?? []) if (!seen[t]) { seen[t] = 1; queue.push(t) }
    }
    return seen
  }
  // A step verify forbids beside reached ground that H never showed the legalizer (a lip's shelf, a rock's face, the border band) gets a bush on its column: the one whose top strays from H, else the lower; so does a reached span with no way back (a pocket among leaning rock faces). Nodes, ladder ends and deck tops over a gap keep theirs.
  const keepPx = new Set([...nodes.map((d) => pix(...d.at)), ...hops.flatMap((h) => h.ends)])
  let start, reached, returns
  for (let round = 0; ; round++) {
    start = spanAt(...nodes[0].at, H[pix(...nodes[0].at)], `exit ${nodes[0].id}`); reached = flood(start, false); returns = flood(start, true)
    const bush = new Set(), free = (k, y) => !keepPx.has(k) && !(Math.abs(y - deckY[k]) < 0.3 && y - H[k] > 0.5)
    for (let s = 0; s < SN; s++) {
      if (!reached[s]) continue
      const k = col[s], x = k % n
      if (!returns[s] && free(k, sp.top[s])) bush.add(k)
      for (const o of NB) {
        const q = k + o
        if (q < 0 || q >= N || (o === 1 && x === n - 1) || (o === -1 && x === 0)) continue
        for (let t = sp.start[q]; t < sp.start[q + 1]; t++) {
          const dh = sp.top[t] - sp.top[s]
          if (sp.slide[t] || !((Math.abs(dh) > MOVE.step && Math.abs(dh) < MOVE.ledge) || (dh < -MOVE.safe && dh > -MOVE.death))) continue
          const by = [[k, sp.top[s]], [q, sp.top[t]]].filter(([c, y]) => free(c, y)).sort((u, v) => Math.abs(v[1] - H[v[0]]) - Math.abs(u[1] - H[u[0]]) || u[1] - v[1])
          if (by.length) bush.add(by[0][0])
        }
      }
    }
    if (!bush.size || round === 4) break
    for (const k of bush) pre[k] = KIND.THICKET
    readSpans(); mapHops()
  }
  let traps = 0
  for (let q = 0; q < SN; q++) if (reached[q] && !returns[q]) traps++
  const walked = new Uint8Array(N)
  for (let k = 0; k < N; k++) {
    let lo = Infinity, hi = -Infinity, tp = -Infinity
    for (let q = sp.start[k]; q < sp.start[k + 1]; q++) { tp = Math.max(tp, sp.top[q]); if (reached[q]) { lo = Math.min(lo, sp.top[q]); hi = Math.max(hi, sp.top[q]) } }
    if (hi > -Infinity) walked[k] = 1
    const L = label[k]
    if (L < 0) { kind[k] = KIND.WATER; F[k] = 0 }
    else if (kind[k] === KIND.THICKET) F[k] = H[k]
    else if (hi === -Infinity && cut[k]) { kind[k] = L === id ? KIND.RAVINE : KIND.BEYOND; F[k] = Hi[k] }
    else if (L !== id) { kind[k] = KIND.BEYOND; F[k] = hi > -Infinity ? hi : tp > -Infinity ? tp : Hi[k] }
    else if (hi > -Infinity) { kind[k] = KIND.FLOOR; F[k] = deckY[k] === deckY[k] ? lo : hi }
    else { kind[k] = KIND.WALL; F[k] = tp > -Infinity ? tp : Hi[k] }
  }
  // A barrier: a rock-walled face with 20 px or more of rubble core (1.5 m in from its edge, whose fringe the body may stand on), at most 5% of it walked.
  const core = new Map()
  for (let k = 0; k < N; k++) if (rockOf[k] >= 0 && Ow[k] > 1.5) { const c = core.get(rockOf[k]) ?? [0, 0]; c[0]++; c[1] += walked[k]; core.set(rockOf[k], c) }
  const barriers = [...core.values()].filter(([c, w]) => c >= 20 && w <= 0.05 * c).length
  const din = dist2(walked, n), dout = dist2(walked.map((v) => 1 - v), n)
  for (let k = 0; k < N; k++) D[k] = walked[k] ? 0.5 - Math.sqrt(dout[k]) : Math.sqrt(din[k]) - 0.5
  field.rav = filter(Float32Array.from(cut, (v) => (v ? 1 : NaN)), n, 4)

  // The room's floor in the pieces a body walks without a ladder or rope (8-neighbour, MOVE.step a metre, no cutting corners, a deck joining the ground at its ends): the sheets as built.
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], floor = (k) => kind[k] === KIND.FLOOR && label[k] === id
  const stepTo = (k, di, dj) => {
    const i = k % n + di, j = ((k / n) | 0) + dj, q = j * n + i
    return i < 0 || j < 0 || i >= n || j >= n || !floor(q) || Math.abs(F[q] - F[k]) > MOVE.step || (di && dj && (!floor(k + di) || !floor(k + dj * n))) ? -1 : q
  }
  const piece = new Int32Array(N).fill(-1), sizes = []
  for (let k0 = 0; k0 < N; k0++) {
    if (!floor(k0) || piece[k0] >= 0) continue
    const stack = [k0]
    let cnt = 0
    piece[k0] = sizes.length
    while (stack.length) { const k = stack.pop(); cnt++; for (const [di, dj] of DIRS) { const q = stepTo(k, di, dj); if (q >= 0 && piece[q] < 0) { piece[q] = sizes.length; stack.push(q) } } }
    sizes.push(cnt)
  }
  const root = sizes.map((_, p) => p), up = (p) => (root[p] === p ? p : (root[p] = up(root[p])))
  for (const dk of decks) {
    const a = piece[pix(...dk.P0)], b = piece[pix(...dk.P1)]
    if (a >= 0 && b >= 0) root[up(a)] = up(b)
  }
  const pieces = sizes.map(() => 0)
  let drops = 0
  for (let k = n; k < N - n; k++) if (floor(k)) for (const q of [k + 1, k + n]) if (floor(q) && Math.abs(F[q] - F[k]) >= MOVE.ledge && Math.abs(F[q] - F[k]) <= MOVE.safe) drops++
  sizes.forEach((s, p) => { pieces[up(p)] += s })

  // A node whose centre lands on a slide (a cliff line laid back across its disc) moves to the nearest floor within 3 m.
  for (const d of nodes) {
    let k = pix(...d.at)
    for (let r = 1; r <= 3 && kind[k] !== KIND.FLOOR; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const q = pix(d.at[0] + dx, d.at[1] + dz); if (kind[k] !== KIND.FLOOR && kind[q] === KIND.FLOOR && dx * dx + dz * dz <= r * r) { k = q; d.at = [q % n, (q / n) | 0] } }
    d.y = F[k]
    if (kind[k] !== KIND.FLOOR) throw replan(`room ${id}: node at ${d.at} is not on the floor`, d.kind === 'exit' ? +d.id.slice(1) : undefined)
  }
  const glade = nodes.filter((d) => d.kind === 'glade' && !d.place && !d.ramp)
  if (glade.length < 2) throw replan(`room ${id}: ${glade.length} glades left to walk`)
  pick(glade).kind = 'feature'
  pick(glade.filter((d) => d.kind === 'glade')).kind = 'lair'
  nodes.forEach((d, r) => { if (d.kind !== 'exit') d.id = `${d.kind[0]}${r}` })
  const edges = [], links = []
  const link = (a, b, kind, w, extra) => {
    const e = { a: nodes[a].id, b: nodes[b].id, kind, w }
    edges.push(e)
    links.push({ e, i: edges.length - 1, a, b, gap: null, ...extra })
  }
  for (const e of plan.edges) link(e.a, e.b, e.cross && !e.under ? 'bridge' : 'path', +(2 * e.w).toFixed(1), { line: e.line, ...(e.cross && !e.under ? { deck: e.cross.deck } : {}) })
  for (const h of hops) link(h.a, h.b, h.kind, 2, { gap: h.gap })
  const crossings = plan.cross.map((c) => ({ over: plan.edges.indexOf(c.oe), under: plan.edges.indexOf(c.ue), at: c.X }))

  const floorAt = (x, z) => F[pix(x, z)]
  function route(L) {
    const pts = [], way = L.line ? L.line.pts : [nodes[L.a].at, nodes[L.b].at]
    const leg = (p, q) => { const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; for (let t = 0; t < len; t++) { const x = p[0] + ((q[0] - p[0]) * t) / len, z = p[1] + ((q[1] - p[1]) * t) / len; pts.push([x, floorAt(x, z), z]) } }
    const walk = (W) => { for (let t = 0; t + 1 < W.length; t++) leg(W[t], W[t + 1]) }
    if (L.deck) {
      // The bent line runs straight through its deck, so it splits cleanly at the deck's ends.
      const dk = L.deck, A = way[0], near0 = Math.hypot(A[0] - dk.P0[0], A[1] - dk.P0[1]) < Math.hypot(A[0] - dk.P1[0], A[1] - dk.P1[1]), [Q0, Q1] = near0 ? [dk.P0, dk.P1] : [dk.P1, dk.P0]
      const ax = [Q1[0] - Q0[0], Q1[1] - Q0[1]], u = (p) => (p[0] - Q0[0]) * ax[0] + (p[1] - Q0[1]) * ax[1]
      walk([...way.filter((p) => u(p) < 0), Q0])
      for (let s = 0; s <= 50; s++) { const [x, z, y] = deckPoint(dk, near0 ? s / 50 : 1 - s / 50); pts.push([x, y, z]) }
      walk([Q1, ...way.filter((p) => u(p) > dk.len * dk.len)])
    } else walk(way)
    const end = way.at(-1)
    pts.push([end[0], floorAt(...end), end[1]])
    return pts
  }
  const onTrail = new Uint8Array(N)
  for (const L of links) for (const [x, , z] of route(L)) onTrail[pix(x, z)] = 1
  for (const d of nodes) {
    if (d.kind !== 'exit') continue
    const [dx, dz] = d.door.at, len = Math.hypot(dx - d.at[0], dz - d.at[1]) || 1
    for (let t = 0; t <= len + 4; t++) onTrail[pix(d.at[0] + ((dx - d.at[0]) * t) / len, d.at[1] + ((dz - d.at[1]) * t) / len)] = 1
  }
  const trail = Float32Array.from(dist2(onTrail, n), Math.sqrt)
  // Docks: one per 300 m of the room's waterline, give or take one by the room's seed (many rooms none), each where a path comes within 15 m of the water, clear of other rooms and 60 m from another dock, running 9-13 m straight out to sea from 3 m up the shore, its deck at the shore's floor and at least 0.9 m over the sea. Drawn only (lab-bake.js dockMesh); the walk never steps on it.
  const shoreline = []
  for (let k = n; k < N - n; k++) if (label[k] === id && signed[k] >= 0 && signed[k] < 1 && kind[k] === KIND.FLOOR && trail[k] <= 15 && landOff(k) >= 15) shoreline.push(k)
  let coastLen = 0
  for (let k = 0; k < N; k++) if (label[k] === id && signed[k] >= 0 && signed[k] < 1) coastLen++
  const docks = [], want = Math.floor(coastLen / 300 + u01(room.seed, 0xd0c))
  for (const k of shoreline.sort((a, b) => trail[a] - trail[b] || a - b)) {
    if (docks.length >= want) break
    const i = k % n, j = (k / n) | 0
    if (docks.some((d) => Math.hypot(d.at[0] - i, d.at[1] - j) < 60)) continue
    const gx = sample(signed, i + 5, j) - sample(signed, i - 5, j), gz = sample(signed, i, j + 5) - sample(signed, i, j - 5), g = Math.hypot(gx, gz) || 1
    docks.push({ at: [i + (3 * gx) / g, j + (3 * gz) / g], dir: [-gx / g, -gz / g], len: 9 + 4 * u01(room.seed, k, 0xd0d), y: Math.max(F[k], 0.9) })
  }

  // Each pixel's look: its room's biome, blended half way to the nearest other room's at their shared line, so colour crosses a border without a seam; wood on wooden decks, water in rivers.
  const looks = new Float32Array(N * 15), parts = ['grass', 'rock', 'rock2', 'path', 'sky']
  const shoreRGB = new Float32Array(N * 6)
  for (let k = 0; k < N; k++) {
    const L = own[k], M = other[k], w = blend[k], a = styleOf(biomeOf(L)), b = M >= 0 ? styleOf(biomeOf(M)) : a
    parts.forEach((p, o) => { const pa = a.look[p] ?? a.look.rock, pb = b.look[p] ?? b.look.rock; for (let ch = 0; ch < 3; ch++) looks[k * 15 + o * 3 + ch] = pa[ch] + (pb[ch] - pa[ch]) * w })
    const ra = a.shore.rock ?? a.look.rock, rb = b.shore.rock ?? b.look.rock
    for (let ch = 0; ch < 3; ch++) { shoreRGB[k * 6 + ch] = a.shore.sand[ch] + (b.shore.sand[ch] - a.shore.sand[ch]) * w; shoreRGB[k * 6 + 3 + ch] = ra[ch] + (rb[ch] - ra[ch]) * w }
  }
  const look = Object.fromEntries(parts.map((p) => [p, [0, 0, 0]]))
  field.lookAt = (k, y) => {
    parts.forEach((p, o) => { for (let ch = 0; ch < 3; ch++) look[p][ch] = looks[k * 15 + o * 3 + ch] })
    const dk = deckOf[k] >= 0 ? decks[deckOf[k]] : null, paint = (rgb) => { for (const p of ['grass', 'rock', 'rock2']) for (let ch = 0; ch < 3; ch++) look[p][ch] = rgb[ch] }
    if (dk && dk.kind !== 'stone' && y <= deckY[k] + 0.2 && y >= deckY[k] - 1.6) paint(WOOD)
    else if (cut[k] === 2 && y < Lo[k] + 1.2) paint(WATER)
    // Sand on a beach up to 1.5 m over its own ground's rise; the coast's rock up to 1 m over its rim, faded 6-14 m inland.
    else if (sandW[k] > 0 && y < 0.3 + Math.max(0, signed[k]) * 0.07 + 1.5) for (const p of ['grass', 'rock', 'rock2', 'path']) for (let ch = 0; ch < 3; ch++) look[p][ch] += (shoreRGB[k * 6 + ch] - look[p][ch]) * sandW[k]
    const rw = coastW[k] * (1 - smoothstep(6, 14, signed[k]))
    if (rw > 0 && !dk) for (const p of ['rock', 'rock2']) for (let ch = 0; ch < 3; ch++) look[p][ch] += (shoreRGB[k * 6 + 3 + ch] - look[p][ch]) * rw
    return look
  }
  // The vertex's ground layers [A, B, w of B in 0-255] at pixel k, height y: a deck, a water bed, a beach or the coast's rock is one layer, else the room's biome blended toward the nearest other room's.
  const GL = { wood: LAYER.wood, mud: LAYER.mud, sand: LAYER.sand, rock: LAYER.rock }
  field.groundAt = (k, y) => {
    const dk = deckOf[k] >= 0 ? decks[deckOf[k]] : null
    if (dk && dk.kind !== 'stone' && y <= deckY[k] + 0.2 && y >= deckY[k] - 1.6) return snapGround(GL.wood, GL.wood, 0)
    if (cut[k] === 2 && y < Lo[k] + 1.2) return snapGround(GL.mud, GL.mud, 0)
    if (sandW[k] > 0 && y < 0.3 + Math.max(0, signed[k]) * 0.07 + 1.5 && sandW[k] >= 0.5) return snapGround(GL.sand, GL.sand, 0)
    if (coastW[k] * (1 - smoothstep(6, 14, signed[k])) >= 0.5 && !dk) return snapGround(GL.rock, GL.rock, 0)
    const a = biomeLayer(biomeOf(own[k])), b = other[k] >= 0 ? biomeLayer(biomeOf(other[k])) : a
    if (sandW[k] > 0 && y < 0.3 + Math.max(0, signed[k]) * 0.07 + 1.5) return snapGround(a, GL.sand, sandW[k] * 255 * 2)
    return snapGround(a, b, blend[k] * 255)
  }

  const lab = {
    seed: room.seed, size, biome: room.biome, hills: st.hills, bound: { label }, nodes, edges, strokes: [], cave: null, docks,
    places: nodes.filter((d) => d.place).map((d) => ({ kind: d.place, node: d.id, at: d.at, r: d.r, y: d.y })),
    room: { id, scale: s, origin: [ox, oz], lost, relief: Math.max(...nodes.map((d) => d.y)) - Math.min(...nodes.map((d) => d.y)) },
  }
  Object.assign(field, { lab, trail, links, route, byId: new Map(nodes.map((d) => [d.id, d])), terra: { label, doors, borders: [...used], crossings, drops, wraps, barriers, stepPx, faces: { count: real.length, walled: real.filter((f) => f.wall).length }, traps, near, pieces, G0, H, coast: coastW, signed, rock: rockD } })
  return { lab, field, dropped: [] }
}

// Separable square max over radius r, ignoring NaN; NaN where the window holds none.
function filter(src, n, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length)
  const pass = (from, to, step, across) => {
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      let m = NaN
      for (let d = Math.max(0, b - r); d <= Math.min(n - 1, b + r); d++) { const v = from[a * across + d * step]; if (v === v && (m !== m || v > m)) m = v }
      to[a * across + b * step] = m
    }
  }
  pass(src, tmp, 1, n)
  pass(tmp, out, n, 1)
  return out
}

// Solid clusters of up to 16 cells the bottom layer cannot reach (6-connected) become air, so no crumb meshes floating.
function dropCrumbs(grid, n, ny) {
  const N = n * n, seen = new Uint8Array(grid.length), stack = []
  const flood = (from, mark) => {
    const got = [from]
    seen[from] = mark; stack.push(from)
    while (stack.length) {
      const q = stack.pop(), y = q % ny, k = (q - y) / ny, i = k % n
      for (const d of [y > 0 ? -1 : 0, y < ny - 1 ? 1 : 0, i > 0 ? -ny : 0, i < n - 1 ? ny : 0, k >= n ? -n * ny : 0, k < N - n ? n * ny : 0]) {
        if (d && !seen[q + d] && grid[q + d] >= 0) { seen[q + d] = mark; stack.push(q + d); if (mark === 2) got.push(q + d) }
      }
    }
    return got
  }
  for (let k = 0; k < N; k++) if (grid[k * ny] >= 0 && !seen[k * ny]) flood(k * ny, 1)
  for (let q = 0; q < grid.length; q++) {
    if (grid[q] < 0 || seen[q]) continue
    const got = flood(q, 2)
    if (got.length <= 16) for (const r of got) grid[r] = -0.01
  }
}

// Distance from (x, z) to segment a-b (a point when a is b).
function segD(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz, t = L2 ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1) : 0
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)
}
// Where segments a-b and c-d cross strictly inside both: the point and the sine of their angle; null if they do not.
function cross(a, b, c, d) {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx
  if (Math.abs(den) < 1e-9) return null
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den
  return t > 0 && t < 1 && u > 0 && u < 1 ? { p: [a[0] + t * rx, a[1] + t * rz], sin: den / Math.hypot(rx, rz) / Math.hypot(sx, sz) } : null
}
function shuffle(A, rand) {
  for (let i = A.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [A[i], A[j]] = [A[j], A[i]] }
  return A
}
// Bowyer-Watson: the triangles [i, j, k] of points P.
function delaunay(P) {
  const m = P.length, B = 1e5, V = [...P, [-B, -B], [B, -B], [0, B]]
  const circ = (a, b, c) => {
    const [ax, az] = V[a], [bx, bz] = V[b], [cx, cz] = V[c], d = 2 * (ax * (bz - cz) + bx * (cz - az) + cx * (az - bz)), a2 = ax * ax + az * az, b2 = bx * bx + bz * bz, c2 = cx * cx + cz * cz
    const ux = (a2 * (bz - cz) + b2 * (cz - az) + c2 * (az - bz)) / d, uz = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d
    return [a, b, c, ux, uz, (ax - ux) ** 2 + (az - uz) ** 2]
  }
  let T = [circ(m, m + 1, m + 2)]
  for (let p = 0; p < m; p++) {
    const [x, z] = V[p], rim = new Map(), keep = []
    for (const t of T) {
      if ((x - t[3]) ** 2 + (z - t[4]) ** 2 >= t[5]) { keep.push(t); continue }
      for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const key = Math.min(a, b) * (m + 3) + Math.max(a, b); rim.set(key, rim.has(key) ? null : [a, b]) }
    }
    T = keep
    for (const e of rim.values()) if (e) T.push(circ(e[0], e[1], p))
  }
  return T.filter((t) => t[0] < m && t[1] < m && t[2] < m)
}
