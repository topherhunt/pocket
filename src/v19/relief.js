// The v19 ground as a grid (design/pocket/23-terrain-v17.md). One cell every RES metres holds the room standing there and its floor; every rule about walking is solved here, on the ground itself, and the field (field.js) only dresses the walls between the floors this makes. Three-free.
import { noise2, hash2, cell2, clamp, lerp, smoothstep } from '../v16/noise.js'
import { makeColumn } from '../v16/column.js'
import { distances, pieces } from './grid.js'
import { swamp } from './swamp.js'
import { inland, hold } from './inland.js'

export const RES = 0.5
export const OUT = -2 // the label of ground past the planned part
const SEA = -1 // the seabed's label, where the plan holds no room
export const RIM = 4 // cells kept about a whole number of 64 m tiles
const PAST = 40, OFF = 15 // the least land (m) kept on every side of the plan, for the sector's mesh to run out over (LAP, scripts/v19-bake.mjs), and how far out its sea bed goes
export const WADE = 1 // the deepest water walked (m)
const BANK = [2, 0.15, 0.4] // a pool's bank: how wide (m), and how far over the water, least and the spread on top of that
const SPILL = 60 // the most ground (m²) a pool runs into where its bank is open
const GRADE = 0.34 // the steepest a floor lies (rise over run): 19 degrees, so the mesh's own error leaves it short of the 25 nobody can read
const STEEP = { fall: 0.45, over: 4, least: 48 } // no floor falls this much, read over this far either way (cells), on this many cells together: near a climb each, that is a stair
const GIVE = { near: 6, gates: 2 } // how near (cells) steep ground a border gives way to it, and after how many rounds its gates do too
// Ledge classes: what a step (m) across a border is held to. 0 climbed, 1 dropped, 2 a wall. Each is a little inside its legal band, so the mesh's own rounding stays legal.
const HOLD = [[-0.8, 0.8], [2.25, 2.4], [4.5, Infinity]]
const HOLD2 = [[-0.95, 0.95], [2.15, 2.5], [4.4, Infinity]], BACK = [1, 2] // the same for the cells this many further back on each side, so that no step is only a lip on sloping floors
export const SPLIT = [1.4, 3.2] // the steps (m) at which a border is read as a drop, and as a wall
const PASS = 0.55 // how fast (m per m along it) a ledge passes from one class to the next
const BLOCK = 16 // the ground is settled in blocks this many cells wide, and only where something moves
const WELD = 0.4 // a step under this is no ledge: the floors run together
const NECK = 1.25 // half the narrowest ground kept (m)
const WILD = 26, LAPS = 38 // how wide (m) a slab of wild rock is, and how far past the plan one is followed
const BEACH = [1.5, 16] // a floor lower than this (m) at the plan's edge runs out to the land past it over this far (m); a higher one ends in a wall
const GATE = [-0.55, 0.55] // the same for the steps of a gate, which must be climbed however the floors either side of it slope
const SUNK = -1.7 // the sea's bed lies at least this deep (m), so that none of it reads as ground to wade
const LAND = [1.5, 0.35] // how far (m) a gate's landing reaches either way, and its share of the steepest floor
export const BAR = [0.8, 1.35], POOL = [0.8, 2.1] // no bed lies between these depths (m), so that what is too deep to wade is so for certain: the sea's, and a swamp's
const HOLE = 40 // the least sea (m2) with land all round it
const SCRAP = 14 // the smallest room (m2)
const BARE = [13, 6, 2.6, 1.6] // within this far (m) of the sea, and wholly within that, ground lower than this and wholly under that is the land's own beach and seabed
const MEET = { step: 1.2, long: 3.5, wide: 2.5 } // two rooms with a step under this (m) meet along at least this much ground, or it is cleared this far round
const ROCK = { size: 9, tall: [0.7, 4], deep: -2.6, out: [-13, 30] } // the land's coast rocks (world.js ROCKS): the cell they stand in (m), their height, the deepest bed one stands on, and between which distances from the sea

/** Lays the plan on the grid: { w, h, x0, z0, room, y, wl }. room: label per cell (OUT past the plan). y: floor (m). wl: the water's level there (m). Room ids past plan.rooms.n are the slabs the wild rock is cut into. */
export function rasterize(plan, { within, box, core }) {
  const { S, rooms, world } = plan, snap = (v) => Math.floor(v / 64) * 64
  const ax = snap(box.x0 - PAST), az = snap(box.z0 - PAST), w = (snap(box.x1 + PAST) + 64 - ax) / RES + 1 + 2 * RIM, h = (snap(box.z1 + PAST) + 64 - az) / RES + 1 + 2 * RIM, x0 = ax - RIM * RES, z0 = az - RIM * RES, n = w * h
  const room = new Int32Array(n).fill(OUT), y = new Float32Array(n), wl = new Float32Array(n), other = new Int32Array(n * 2).fill(-1), otherY = new Float32Array(n * 2)
  const C = makeColumn()
  // The land without its coast rocks: those are slabs here. Grain 3 is too coarse for them, so the finer jitter it leaves out is put back.
  const bare = (x, z) => { world.grain(3); return world.T(x, z, 'coast') + world.jitter(x, z, 1.5, 3) }
  /** What the plan holds at (x, z), left in C: its floor's height there, or the sea bed's where it has none (r[0] < 0). */
  const read = (x, z) => {
    const near = smoothstep(BARE[0], BARE[1], world.coast(x, z)), bed = near ? bare(x, z) : 0
    plan.grain(RES); plan.column(x, z, C)
    if (C.r[0] >= 0 && near === 1 && bed < -WADE - 0.4) C.r[0] = SEA
    return C.r[0] < 0 ? bed : rooms.water[C.r[0]] ? C.f[0] : lerp(C.f[0], bed, near * smoothstep(BARE[2], BARE[3], bed))
  }
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    const x = x0 + i * RES, z = z0 + j * RES
    if (!within(x, z)) continue
    if (world.coast(x, z) < -14 || x < box.x0 - OFF || x > box.x1 + OFF || z < box.z0 - OFF || z > box.z1 + OFF) continue
    y[k] = read(x, z)
    if (C.r[0] < 0) { room[k] = SEA; continue }
    room[k] = C.r[0]; wl[k] = rooms.water[C.r[0]] || 0
    for (let q = 1; q < Math.min(3, C.n); q++) { other[k * 2 + q - 1] = C.r[q]; otherY[k * 2 + q - 1] = C.f[q] }
  }
  // Past the plan stands the land itself, sampled every fourth cell.
  for (let j = 0; j < h; j += 4) for (let i = 0; i < w; i += 4) {
    let v = null
    for (let b = 0; b < 4 && j + b < h; b++) for (let a = 0; a < 4 && i + a < w; a++) {
      const k = (j + b) * w + i + a
      if (room[k] !== OUT) continue
      v ??= [bare(x0 + i * RES, z0 + j * RES), bare(x0 + (i + 4) * RES, z0 + j * RES), bare(x0 + i * RES, z0 + (j + 4) * RES), bare(x0 + (i + 4) * RES, z0 + (j + 4) * RES)]
      y[k] = ((v[0] * (4 - a) + v[1] * a) * (4 - b) + (v[2] * (4 - a) + v[3] * a) * b) / 16
    }
  }
  const G = { w, h, n, x0, z0, room, y, wl, count: rooms.n, biome: Uint8Array.from(rooms.biome), S }
  cutWild(G, rooms, (k) => { const v = read(x0 + (k % w) * RES, z0 + Math.floor(k / w) * RES); return C.r[0] >= 0 && rooms.rock[C.r[0]] === 1 ? v : NaN })
  shoals(G, world)
  setRocks(G, world, plan.seed * 1000 + 207, bare)
  clean(G, other, otherY)
  G.swamp = swamp(G, RES)
  if (G.swamp.islands) clean(G, other.fill(-1), otherY)
  G.inland = inland(G, world, core, RES)
  const was = y.slice()
  clean(G, other.fill(-1), otherY)
  hold(G, was, RES)
  G.scree = new Uint8Array(n) // the floor a cliff's planned contour stands on (profiles.js)
  return G
}

/** The seabed shallow enough to wade, and the dry ground the plan left out beside it, is rooms too, cut to about WILD metres: nobody walks on ground no room holds. */
function shoals(G, world) {
  const { w, h, n, room, y, S } = G, P = pieces(w, h, (k) => room[k] === SEA && y[k] > -WADE - 0.4, (a, b) => cellOf(G, a, S + 81) === cellOf(G, b, S + 81)), bio = []
  for (let k = 0; k < n; k++) { const p = P.of[k]; if (p < 0) continue; room[k] = G.count + p; bio[p] ??= world.biomeAt((k % w) * RES + G.x0, Math.floor(k / w) * RES + G.z0, y[k]) }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
}
/** Which of the warped cells, about WILD metres wide, a point lies in. */
function cellOf(G, k, s) {
  const x = (k % G.w) * RES + G.x0, z = Math.floor(k / G.w) * RES + G.z0, u = (x + 5 * noise2(x / 13, z / 13, s) + 1.6 * noise2(x / 4, z / 4, s + 1)) / WILD, v = (z + 5 * noise2(x / 13, z / 13, s + 2) + 1.6 * noise2(x / 4, z / 4, s + 3)) / WILD
  let bd = 1e9, c = 0
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const i = Math.floor(u) + a, j = Math.floor(v) + b, q = hash2(i, j, s + 4), d = (i + 0.15 + 0.7 * ((q & 1023) / 1023) - u) ** 2 + (j + 0.15 + 0.7 * (((q >>> 10) & 1023) / 1023) - v) ** 2; if (d < bd) { bd = d; c = ((i + 4096) << 13) | (j + 4096) } }
  return c
}

/** The angular rocks that crowd the land's hilly shores and stand in its shallows, each a slab: level or tilted a little, its sides the cracks between it and the next. */
function setRocks(G, world, salt, bare) {
  const { w, h, room, y, x0, z0 } = G, made = new Map(), bio = [], from = G.count
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i, x = x0 + i * RES, z = z0 + j * RES, sea = room[k] === OUT || G.wl[k] ? 99 : world.coast(x, z)
    if (sea < ROCK.out[0] || sea > ROCK.out[1]) continue
    const c = cell2((x + 0.7 * noise2(x / 3.4, z / 3.4, salt + 41)) / ROCK.size, (z + 0.7 * noise2(x / 3.4, z / 3.4, salt + 42)) / ROCK.size, salt), key = `${c[4]},${c[5]}`
    if (c[1] - c[0] < 0.07) continue
    let r = made.get(key)
    if (r === undefined) {
      const cx = c[4] * ROCK.size, cz = c[5] * ROCK.size, id = c[2], bed = bare(cx, cz)
      world.grain(0)
      const tall = world.T(cx, cz, 'coast') - bed, at = Math.round((cz - z0) / RES) * w + Math.round((cx - x0) / RES)
      r = tall < ROCK.tall[0] || bed < ROCK.deep || y[at] > bed + tall - 0.3 ? null : { id: from + bio.length, y: bed + Math.min(tall, ROCK.tall[1]), cx, cz, gx: 0.3 * (((id >>> 26) & 63) / 63 - 0.5), gz: 0.3 * (((id >>> 20) & 63) / 63 - 0.5) }
      if (r) bio.push(world.biomeAt(cx, cz, r.y))
      made.set(key, r)
    }
    if (r) { room[k] = r.id; y[k] = r.y + r.gx * (x - r.cx) + r.gz * (z - r.cz) }
  }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
  G.rocks = [from, G.count] // their room ids
}

/** Runs the low floors at the plan's edge out into the land and seabed past it, so a beach never ends in a drop under the water. A rock at the edge keeps its sides. */
export function runOut(G) {
  const { w, h, n, room, y, rocks } = G, on = new Uint8Array(n), N = new Float32Array(n), M = new Float32Array(n)
  for (let k = w + 1; k < n - w - 1; k++) if (room[k] >= 0 && !(room[k] >= rocks[0] && room[k] < rocks[1])) { const l = [k - 1, k + 1, k - w, k + w].find((l) => room[l] < 0); if (l !== undefined) { on[k] = 1; M[k] = 1; N[k] = y[k] < BEACH[0] || Math.abs(y[k] - y[l]) < WELD ? y[k] - y[l] : 0 } }
  // Each point past the edge takes the mean of the steps along it, the near ones counting most.
  const q = Math.exp(-RES / 2.5), line = new Float64Array(Math.max(w, h))
  for (const F of [N, M]) for (const [s, r, o1, m] of [[1, w, w, h], [w, h, 1, w]]) for (let t = 0; t < m; t++) {
    const o = t * o1
    for (let i = 0, a = 0; i < r; i++) line[i] = a = F[o + i * s] + a * q
    for (let i = r - 1, b = 0; i >= 0; i--) { const v = F[o + i * s]; F[o + i * s] = line[i] + b; b = (b + v) * q }
  }
  const { d } = distances(on, w, h)
  for (let k = 0; k < n; k++) if (room[k] < 0 && M[k] > 0) { const v = y[k] + (N[k] / M[k]) * (1 - smoothstep(0, BEACH[1], Math.sqrt(d[k]) * RES)); y[k] = room[k] === SEA ? Math.min(v, SUNK) : v }
}

/** Wild rock, the land no room took, is slabs too: each piece a plane fitted to it, no steeper than a floor. A wide piece, such as a mesa top, is cut into rooms of about WILD metres first. past(k): its height at a cell past the plan's edge, NaN where there is none: a piece the edge cuts is fitted whole, so that the next sector's bake lays it the same. */
function cutWild(G, rooms, past) {
  const { w, h, n, room, S } = G, y = G.y.slice(), rock = Uint8Array.from(room, (r) => (r >= 0 && rooms.rock[r] === 1 ? 1 : 0)), { d } = distances(Uint8Array.from(room, (r) => (r === OUT ? 0 : 1)), w, h), seen = new Uint8Array(n)
  for (const st = Array.from(rock.keys()).filter((k) => rock[k]); st.length;) {
    const k = st.pop()
    for (const l of [k - 1, k + 1, k - w, k + w]) { if (room[l] !== OUT || seen[l] || d[l] > (LAPS / RES) ** 2) continue; seen[l] = 1; const v = past(l); if (Number.isNaN(v)) continue; y[l] = v; rock[l] = 1; st.push(l) }
  }
  const wild = (k) => rock[k] === 1, whole = pieces(w, h, wild, () => true), cell = new Int32Array(n)
  for (let k = 0; k < n; k++) {
    if (whole.of[k] < 0 || whole.size[whole.of[k]] < (1.2 * WILD * WILD) / RES ** 2) continue
    cell[k] = cellOf(G, k, S + 61)
  }
  const P = pieces(w, h, wild, (a, b) => cell[a] === cell[b]), m = P.size.length
  if (!m) return
  const s = Array.from({ length: m }, () => new Float64Array(9)), bio = new Uint8Array(m)
  for (let k = 0; k < G.n; k++) { const p = P.of[k]; if (p < 0) continue; const i = (k % w) * RES, j = Math.floor(k / w) * RES, a = s[p]; a[0]++; a[1] += i; a[2] += j; a[3] += y[k]; if (room[k] >= 0) bio[p] = rooms.biome[room[k]] }
  for (const a of s) { a[1] /= a[0]; a[2] /= a[0]; a[3] /= a[0] }
  for (let k = 0; k < G.n; k++) { const p = P.of[k]; if (p < 0) continue; const a = s[p], i = (k % w) * RES - a[1], j = Math.floor(k / w) * RES - a[2], v = y[k] - a[3]; a[4] += i * i; a[5] += i * j; a[6] += j * j; a[7] += i * v; a[8] += j * v }
  const plane = s.map((a) => { const d = a[4] * a[6] - a[5] * a[5] || 1; let gx = (a[7] * a[6] - a[8] * a[5]) / d, gz = (a[8] * a[4] - a[7] * a[5]) / d; const l = Math.hypot(gx, gz), c = l > 0.3 ? 0.3 / l : 1; return [gx * c, gz * c] })
  for (let k = 0; k < G.n; k++) { const p = P.of[k]; if (p < 0 || room[k] < 0) continue; const a = s[p]; room[k] = G.count + p; G.y[k] = a[3] + plane[p][0] * ((k % w) * RES - a[1]) + plane[p][1] * (Math.floor(k / w) * RES - a[2]) }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += m
}

/** Ground and sea narrower than twice NECK, and rooms smaller than SCRAP, go to the room beside them, or under the sea. A cell that changes rooms takes its new room's floor. */
export function clean(G, other, otherY) {
  const { w, h, n, room, y } = G, r = NECK / RES, was = room.slice()
  for (let pass = 0; pass < 2; pass++) {
    const edge = borders(G), E = distances(edge, w, h), deep = new Uint8Array(n)
    for (let k = 0; k < n; k++) deep[k] = room[k] === OUT || E.d[k] >= r * r ? 1 : 0
    // A room too small to hold any deep cell, or scraps of deep ground, are given up whole.
    const P = pieces(w, h, (k) => deep[k] === 1 && room[k] !== OUT, (a, b) => room[a] === room[b]), least = (pass ? 4 : 2) / RES ** 2
    for (let k = 0; k < n; k++) if (P.of[k] >= 0 && P.size[P.of[k]] < least) deep[k] = 0
    const D = distances(deep, w, h), next = room.slice()
    for (let k = 0; k < n; k++) { if (deep[k] || D.near[k] < 0) continue; const to = room[D.near[k]]; if (to === room[k] && D.d[k] <= (r + 1.5) ** 2) continue; if (D.d[k] > (r + 1.5) ** 2 || to !== room[k]) { if (D.d[k] <= (r + 1.5) ** 2) { if (beside(G, D.near, k, room[k], deep)) continue } next[k] = to } }
    for (let k = 0; k < n; k++) if (next[k] === SEA && room[k] >= 0) y[k] = Math.min(y[k], SUNK)
    room.set(next)
  }
  // Scraps: pieces under SCRAP go to the neighbour with the longest shared border, smallest first.
  for (let pass = 0; pass < 4; pass++) {
    const P = pieces(w, h, (k) => room[k] >= 0, (a, b) => room[a] === room[b]), small = new Map()
    for (let k = 0; k < n; k++) {
      const p = P.of[k]
      if (p < 0 || P.size[p] >= SCRAP / RES ** 2) continue
      if (!small.has(p)) small.set(p, { cells: [], touch: new Map() })
      const s = small.get(p); s.cells.push(k)
      for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] !== room[k] && room[l] >= 0 && (P.of[l] < 0 || P.size[P.of[l]] >= P.size[p])) s.touch.set(room[l], (s.touch.get(room[l]) ?? 0) + 1)
    }
    if (!small.size) break
    for (const s of small.values()) { let best = -1, bn = 0; for (const [q, c] of s.touch) if (c > bn) { bn = c; best = q } if (best >= 0) for (const k of s.cells) room[k] = best }
  }
  // A hole of sea with land all round it is filled: in the mesh it would be a pit.
  const P = pieces(w, h, (k) => room[k] === SEA, () => true), holes = P.size.map((s) => (s < HOLE / RES ** 2 ? new Map() : null))
  for (let k = 0; k < n; k++) { const p = P.of[k]; if (p < 0 || !holes[p]) continue; for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] === OUT) { holes[p] = null; break } else if (room[l] >= 0) holes[p].set(room[l], (holes[p].get(room[l]) ?? 0) + 1) }
  const into = holes.map((t) => (t ? [...t].sort((a, b) => b[1] - a[1])[0][0] : SEA))
  for (let k = 0; k < n; k++) if (P.of[k] >= 0) room[k] = into[P.of[k]]
  // Floors for the cells that changed hands: what the plan held for that room there, else the nearest floor of the room.
  const own = new Uint8Array(n)
  for (let k = 0; k < n; k++) own[k] = room[k] === was[k] ? 1 : 0
  for (let k = 0; k < n; k++) if (!own[k] && room[k] >= 0) for (let q = 0; q < 2; q++) if (other[k * 2 + q] === room[k]) { y[k] = otherY[k * 2 + q]; own[k] = 1; break }
  spread(G, own)
}
/** Whether deep ground of room r lies within reach of cell k. */
function beside(G, near, k, r, deep) {
  const { w, room } = G, R = Math.ceil(NECK / RES + 1)
  for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const l = k + b * w + a; if (a * a + b * b <= (NECK / RES + 1) ** 2 && deep[l] && room[l] === r) return true }
  return false
}
/** Floors run out from the cells where own is 1 over the rest of the same room, ring by ring. */
function spread(G, own) {
  const { w, n, room, y } = G
  let ring = []
  for (let k = 0; k < n; k++) if (!own[k] && room[k] >= 0) ring.push(k)
  while (ring.length) {
    const left = [], done = []
    for (const k of ring) { let s = 0, c = 0; for (const l of [k - 1, k + 1, k - w, k + w, k - w - 1, k - w + 1, k + w - 1, k + w + 1]) if (own[l] && room[l] === room[k]) { s += y[l]; c++ } if (c) done.push(k, s / c); else left.push(k) }
    if (!done.length) throw new Error(`v19 relief: ${left.length} cells have no floor to run out from`)
    for (let q = 0; q < done.length; q += 2) { y[done[q]] = done[q + 1]; own[done[q]] = 1 }
    ring = left
  }
}
/** Gives the cells of `left` to rooms p and q, ring by ring, each to the one most beside it, its floor run on from there; no riverbed is lifted out of its water, which would dam a fall at its lip. */
export function deal({ w, room, y, wl, stream }, left, p, q) {
  while (left.length) {
    const take = []
    for (const k of left) { let np = 0, nq = 0, sp = 0, sq = 0; for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] === p) { np++; sp += y[l] } else if (room[l] === q) { nq++; sq += y[l] } const v = np >= nq ? sp / np : sq / nq; if (np + nq && !(stream[k] && v > wl[k])) take.push([k, np >= nq ? p : q, v]) }
    if (!take.length) break
    for (const [k, to, v] of take) { room[k] = to; y[k] = v }
    left = left.filter((k) => room[k] !== p && room[k] !== q)
  }
}
/** Clears the places where two rooms, or two parts of one, touch at a corner or along less than 2 m: too little ground to be a way, yet near enough to be stepped over. Returns how many. */
export function unpinch(G) {
  const { w, h, room, y } = G, E = ledges(G), R = 1.5 / RES, at = []
  for (let e = 0; e < E.n; e++) if (E.near.at[e + 1] - E.near.at[e] < 3 && Math.abs(y[E.a[e]] - y[E.b[e]]) < 3.5) at.push([E.a[e], room[E.a[e]], room[E.b[e]]])
  for (let j = 4; j < h - 5; j++) for (let i = 4; i < w - 5; i++) {
    const k = j * w + i, a = room[k], b = room[k + 1], c = room[k + w], d = room[k + w + 1]
    if (a === b || a === c || d === b || d === c || a === OUT || b === OUT || c === OUT || d === OUT) continue
    const ad = a >= 0 && d >= 0, bc = b >= 0 && c >= 0, first = !bc ? true : !ad ? false : b === c ? false : a === d ? true : Math.abs(y[k] - y[k + w + 1]) < Math.abs(y[k + 1] - y[k + w])
    if (ad || bc) at.push(first ? [k, a, d] : [k + 1, b, c])
  }
  for (const [c, p, q] of at) {
    const left = []
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const k = c + j * w + i; if (i * i + j * j <= R * R + 1 && room[k] !== p && room[k] !== q && room[k] !== OUT) left.push(k) }
    deal(G, left, p, q)
  }
  return at.length
}
/** Widens the places where two rooms meet nearly level along too little ground to walk through, pinched between walls or by the sea: the ground there is dealt out to the two. Returns how many. */
export function widen(G, E) {
  const { w, room, y } = G, best = new Map(), low = (e) => Math.abs(y[E.b[e]] - y[E.a[e]]) < MEET.step
  for (let e = 0; e < E.n; e++) {
    if (!low(e)) continue
    let c = 1
    for (let p = E.near.at[e]; p < E.near.at[e + 1]; p++) if (low(E.near.list[p])) c++
    const id = room[E.a[e]] * G.count + room[E.b[e]], was = best.get(id)
    if (!was || c > was.c) best.set(id, { e, c })
  }
  let made = 0
  for (const { e, c } of best.values()) {
    if (c >= MEET.long / RES) continue
    const a = E.a[e], p = room[a], q = room[E.b[e]], R = MEET.wide / RES, disc = [], shut = []
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R) disc.push(a + j * w + i)
    for (const k of disc) if (room[k] !== p && room[k] !== q && (room[k] === SEA || (room[k] >= 0 && Math.abs(y[k] - y[a]) > 2))) shut.push(k)
    if (shut.length < 4) continue
    deal(G, shut, p, q)
    made++
  }
  return made
}
/** 1 where a cell stands beside another room's. */
export function borders({ w, h, room }) {
  const e = new Uint8Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i, r = room[k]; if (r >= 0 && ((i > 0 && room[k - 1] !== r) || (i < w - 1 && room[k + 1] !== r) || (j > 0 && room[k - w] !== r) || (j < h - 1 && room[k + w] !== r))) e[k] = 1 }
  return e
}

/**
 * The ledges: every pair of cells of two rooms side by side, as { n, a, b, q, pin }. The step up from cell a to cell b is held to class q (HOLD), negative where it falls. free: how far (m) past its band a ledge may stand, where it passes from one class to the next. gates: [x, z, ...] points about which a border must be climbed.
 */
export function ledges(G) {
  const { w, h, room } = G, a = [], b = []
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, r = room[k]
    if (r < 0) continue
    if (i < w - 1 && room[k + 1] >= 0 && room[k + 1] !== r) { a.push(k); b.push(k + 1) }
    if (j < h - 1 && room[k + w] >= 0 && room[k + w] !== r) { a.push(k); b.push(k + w) }
  }
  const n = a.length, E = { n, a: Int32Array.from(a), b: Int32Array.from(b), q: new Int8Array(n), free: new Float32Array(n), pin: new Uint8Array(n) }
  // Every ledge reads low room to high by id, so a border's samples agree on which way is up.
  for (let e = 0; e < n; e++) if (room[E.a[e]] > room[E.b[e]]) { const t = E.a[e]; E.a[e] = E.b[e]; E.b[e] = t }
  // How far back of its two cells a ledge still has its own rooms, of BACK.
  E.back = new Uint8Array(n)
  for (let e = 0; e < n; e++) { const u = E.a[e], v = E.b[e], o = v - u; for (const t of BACK) { if (room[u - o * t] !== room[u] || room[v + o * t] !== room[v]) break; E.back[e] = t } }
  E.near = neighbours(G, E, 3); E.slide = new Uint8Array(n)
  if (G.slide) for (let e = 0; e < n; e++) E.slide[e] = G.slide[E.a[e]] | G.slide[E.b[e]]
  return E
}
/** For each ledge, the others of the same border within r metres: CSR { at, list }. */
function neighbours(G, E, r) {
  const { w, room } = G, B = 8, bw = Math.ceil(w / B) + 1, key = (k) => Math.floor(Math.floor(k / w) / B) * bw + Math.floor((k % w) / B), cell = new Map()
  for (let e = 0; e < E.n; e++) { const c = key(E.a[e]); if (!cell.has(c)) cell.set(c, []); cell.get(c).push(e) }
  const at = new Int32Array(E.n + 1), list = [], R = r / RES, reach = Math.ceil(R / B)
  for (let e = 0; e < E.n; e++) {
    const k = E.a[e], l = E.b[e], x = (k % w) + (l % w), z = Math.floor(k / w) + Math.floor(l / w), c = key(k), ra = room[k], rb = room[l]
    for (let v = -reach; v <= reach; v++) for (let u = -reach; u <= reach; u++) for (const f of cell.get(c + v * bw + u) ?? []) {
      if (f === e || room[E.a[f]] !== ra || room[E.b[f]] !== rb) continue
      const dx = (E.a[f] % w) + (E.b[f] % w) - x, dz = Math.floor(E.a[f] / w) + Math.floor(E.b[f] / w) - z
      if (dx * dx + dz * dz <= 4 * R * R) list.push(f)
    }
    at[e + 1] = list.length
  }
  return { at, list: Int32Array.from(list) }
}
/** The steps ledges of class q are held to, least and most, and how far apart (m) two ledges are. */
const band = (H, q) => (q < 0 ? [-H[-q][1], -H[-q][0]] : H[q]), apart = (E, w, e, f) => Math.hypot((E.a[e] % w) + (E.b[e] % w) - (E.a[f] % w) - (E.b[f] % w), Math.floor(E.a[e] / w) + Math.floor(E.b[e] / w) - Math.floor(E.a[f] / w) - Math.floor(E.b[f] / w)) * RES / 2
const classOf = (s) => { const m = Math.abs(s), c = m < SPLIT[0] ? 0 : m < SPLIT[1] ? 1 : 2; return s < 0 ? -c : c }

/** Reads each ledge's class off the floors as they stand: from its border's mean step about it, then by its neighbours' vote, so a class runs some metres. Pinned ledges keep theirs. */
export function classify(G, E, votes = 3) {
  const { y } = G, { n, a, b, q, pin, free, near } = E, s = new Float32Array(n)
  for (let e = 0; e < n; e++) s[e] = y[b[e]] - y[a[e]]
  for (let e = 0; e < n; e++) { if (pin[e]) continue; let v = s[e], c = 1; for (let p = near.at[e]; p < near.at[e + 1]; p++) { v += s[near.list[p]]; c++ } q[e] = classOf(v / c) }
  vote(G, E, votes)
}
export function vote({ w }, E, votes = 3) {
  const { n, q, pin, free, near } = E
  for (let pass = 0; pass < votes; pass++) {
    const was = q.slice()
    for (let e = 0; e < n; e++) {
      if (pin[e]) continue
      const c = [0, 0, 0, 0, 0]
      c[was[e] + 2] = 1.5
      for (let p = near.at[e]; p < near.at[e + 1]; p++) c[was[near.list[p]] + 2] += pin[near.list[p]] ? 2 : 1
      let best = was[e] + 2
      for (let t = 0; t < 5; t++) if (c[t] > c[best]) best = t
      q[e] = best - 2
    }
  }
  // A slide's sides run through every height, from its lip to its foot.
  free.fill(0)
  for (let e = 0; e < n; e++) {
    if (E.slide[e]) { free[e] = Infinity; continue }
    // Where the class changes both sides may stand half way to the other's band, and less by PASS with each metre from there: the forbidden heights are crossed as fast as floors can.
    for (let p = near.at[e]; p < near.at[e + 1]; p++) { const f = near.list[p], u = Math.min(q[e], q[f]), v = Math.max(q[e], q[f]); if (u !== v) free[e] = Math.max(free[e], (band(HOLD, v)[0] - band(HOLD, u)[1]) / 2 - PASS * Math.max(0, apart(E, w, e, f) - RES)) }
  }
}

/** 1 on the ground either side of every gate, which lies near level: the step up is the whole of the climb. */
function landings(G, E) {
  const { w, n } = G, o = new Uint8Array(n), R = LAND[0] / RES
  for (let e = 0; e < E.n; e++) if (E.pin[e] && E.q[e] === 0) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) o[E.a[e] + j * w + i] = 1
  return o
}

/** The banks that hold water in: [cell, the least height (m) it has], for every cell of a swamp's wet room near ground that lies lower than its water, and G.brim (inland.js). */
function banks(G, E, firm) {
  const { w, y, wl, room, S } = G, out = new Map(), R = Math.ceil(BANK[0] / RES)
  for (let e = 0; e < E.n; e++) for (const [k, l] of [[E.a[e], E.b[e]], [E.b[e], E.a[e]]]) {
    if (wl[k] <= wl[l] + BANK[1] || y[l] > wl[k] + BANK[1]) continue
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const c = k + j * w + i; if (i * i + j * j <= R * R && room[c] >= 0 && wl[c] === wl[k] && !firm[c] && !(G.slide && G.slide[c])) out.set(c, wl[k] + BANK[1] + BANK[2] * (0.5 + 0.5 * noise2((G.x0 + (c % w) * RES) / 3, (G.z0 + Math.floor(c / w) * RES) / 3, S + 89))) }
  }
  G.brim.at.forEach((c, q) => { if (room[c] >= 0 && !firm[c] && !(G.slide && G.slide[c])) out.set(c, Math.max(G.brim.least[q], out.get(c) ?? -Infinity)) })
  return [...out]
}

/** The state of the ledges' rules, and, against an earlier one, the blocks of ground (as relax takes them) where they differ. */
export const rules = (E) => ({ q: E.q.slice(), pin: E.pin.slice(), free: E.free.slice() })
export function changed({ w, h }, E, was) {
  const bw = Math.ceil(w / BLOCK), only = new Uint8Array(bw * Math.ceil(h / BLOCK))
  for (let e = 0; e < E.n; e++) if (E.q[e] !== was.q[e] || E.pin[e] !== was.pin[e] || E.free[e] !== was.free[e]) for (const k of [E.a[e], E.b[e]]) only[Math.floor(Math.floor(k / w) / BLOCK) * bw + Math.floor((k % w) / BLOCK)] = 1
  return only
}

/** The block of every cell. */
const BLOCKS = new WeakMap()
function blocks(G) {
  if (!BLOCKS.has(G)) { const bw = Math.ceil(G.w / BLOCK); BLOCKS.set(G, Int32Array.from({ length: G.n }, (_, k) => Math.floor(Math.floor(k / G.w) / BLOCK) * bw + Math.floor((k % G.w) / BLOCK))) }
  return BLOCKS.get(G)
}

/**
 * Moves the floors as little as it takes to hold every rule: no floor steeper than GRADE within a room, every ledge in its class, every pool behind its bank. firm[k] = 1 cells never move. only: the blocks to begin with, all of them if not given; a block is swept again only where something moved, and past some 40 sweeps only rules at odds still move. Returns the sweeps run.
 */
export function relax(G, E, firm, { sweeps = 60, only = null } = {}) {
  const { w, h, n, room, y, wl } = G, B = BLOCK, bw = Math.ceil(w / B), bh = Math.ceil(h / B), live = new Uint8Array(bw * bh).fill(only ? 0 : 1), next = new Uint8Array(bw * bh)
  if (only) live.set(only)
  // Ledges by block.
  const of = blocks(G), at = new Int32Array(bw * bh + 1), list = new Int32Array(E.n)
  for (let e = 0; e < E.n; e++) at[of[E.a[e]] + 1]++
  for (let c = 0; c < bw * bh; c++) at[c + 1] += at[c]
  { const fill = at.slice(); for (let e = 0; e < E.n; e++) list[fill[of[E.a[e]]]++] = e }
  const free = E.free, slide = G.slide, land = landings(G, E), steps = [[1, 0, GRADE * RES], [0, 1, GRADE * RES], [1, 1, GRADE * RES * Math.SQRT2], [-1, 1, GRADE * RES * Math.SQRT2]]
  const EPS = 0.004, dam = banks(G, E, firm)
  const wake = (k, l) => { next[of[k]] = 1; next[of[l]] = 1 }
  const move = (k, l, d) => { // l rises against k by d, between them
    const fk = firm[k], fl = firm[l]
    if (fk && fl) return
    if (fk) y[l] += d; else if (fl) y[k] -= d; else { y[l] += d / 2; y[k] -= d / 2 }
    if (d > EPS || d < -EPS) wake(k, l)
  }
  let s = 0
  for (; s < sweeps; s++) {
    let any = false
    next.fill(0)
    for (let cc = 0; cc < bw * bh; cc++) {
      const c = s & 1 ? bw * bh - 1 - cc : cc
      if (!live[c]) continue
      any = true
      const bi = (c % bw) * B, bj = Math.floor(c / bw) * B, i1 = Math.min(w - 1, bi + B), j1 = Math.min(h - 1, bj + B)
      for (let p = at[c]; p < at[c + 1]; p++) {
        const e = list[p], ka = E.a[e], kb = E.b[e], d = y[kb] - y[ka], q = E.q[e]
        if (y[ka] < wl[ka] - WADE - 0.4 && y[kb] < wl[kb] - WADE - 0.4) continue
        const slack = free[e]
        if (slack === Infinity) continue
        const H = q === 0 && E.pin[e] ? GATE : HOLD[q < 0 ? -q : q], lo = (q < 0 ? -H[1] : H[0]) - slack, hi = (q < 0 ? -H[0] : H[1]) + slack
        if (d < lo) move(ka, kb, lo - d); else if (d > hi) move(ka, kb, hi - d)
        const H2 = HOLD2[q < 0 ? -q : q], lo2 = (q < 0 ? -H2[1] : H2[0]) - slack, hi2 = (q < 0 ? -H2[0] : H2[1]) + slack
        for (let t = 1; t <= E.back[e]; t++) {
          const la = ka - (kb - ka) * t, lb = kb + (kb - ka) * t
          if (slide && (slide[la] || slide[lb])) break
          const d2 = y[lb] - y[la]
          if (d2 < lo2) move(la, lb, lo2 - d2); else if (d2 > hi2) move(la, lb, hi2 - d2)
        }
      }
      for (let jj = bj; jj < j1; jj++) for (let ii = bi; ii < i1; ii++) {
        const i = s & 2 ? bi + i1 - 1 - ii : ii, j = s & 1 ? bj + j1 - 1 - jj : jj, k = j * w + i, r = room[k]
        if (r < 0) continue
        for (let t = 0; t < 4; t++) {
          const st = steps[t]
          if (i + st[0] < 0) continue
          const l = k + st[1] * w + st[0]
          if (room[l] !== r || (slide && slide[k])) continue
          const d = y[l] - y[k], g = land[k] && land[l] ? st[2] * LAND[1] : st[2]
          if (d <= g && d >= -g) continue
          if (y[k] < wl[k] - WADE && y[l] < wl[l] - WADE) continue
          move(k, l, d > g ? g - d : -g - d)
        }
      }
    }
    if (!any) break
    for (const [k, least] of dam) if (y[k] < least) { if (least - y[k] > EPS) wake(k, k); y[k] = least }
    live.set(next)
  }
  for (let k = 0; k < n; k++) if (room[k] >= 0 && !firm[k]) { const d = wl[k] - y[k], bar = wl[k] > 0 ? POOL : BAR; if (d > bar[0] && d < bar[1]) y[k] = wl[k] - (d < WADE ? bar[0] : bar[1]) }
  return s
}

/** The border ledge e lies on, whichever side is asked. */
export const pairOf = ({ room }, E, e) => { const a = room[E.a[e]], b = room[E.b[e]]; return Math.min(a, b) * 2 ** 20 + Math.max(a, b) }

/** Where a room's borders hold it steeper than a floor may lie, they give way rather than the floor: they open until it lies right, and each is read again as the ledge it then makes. Gates give way only once nothing else will, and one border of each steep piece whose gate did is then added to shy, for join() to leave apart. Returns the ground left steep, round by round (cells). */
export function giveWay(G, E, firm, rounds = 5, shy = null) {
  const { w, h, room, y } = G, left = []
  for (let i = 0; i < rounds; i++) {
    const on = steep(G)
    left.push(on.reduce((a, v) => a + v, 0))
    if (!left[i]) break
    const { d, near } = distances(on, w, h), was = rules(E), open = [], P = shy && pieces(w, h, (k) => on[k] === 1, () => true), worst = new Map()
    for (let e = 0; e < E.n; e++) {
      if (E.slide[e] || (E.pin[e] && i < GIVE.gates)) continue
      for (const k of [E.a[e], E.b[e]]) if (d[k] <= GIVE.near ** 2 && room[near[k]] === room[k]) {
        const p = P && E.pin[e] ? P.of[near[k]] : -1, both = pairOf(G, E, e)
        if (p >= 0 && !shy.has(both) && !(worst.get(p)?.d <= d[k])) worst.set(p, { d: d[k], both })
        open.push(e); E.free[e] = Infinity; E.pin[e] = 0; break
      }
    }
    for (const v of worst.values()) shy.add(v.both)
    if (!open.length) continue
    relax(G, E, firm, { only: changed(G, E, was) })
    const opened = rules(E)
    for (const e of open) { let v = y[E.b[e]] - y[E.a[e]], c = 1; for (let p = E.near.at[e]; p < E.near.at[e + 1]; p++) { const f = E.near.list[p]; v += y[E.b[f]] - y[E.a[f]]; c++ } E.q[e] = classOf(v / c) }
    vote(G, E)
    relax(G, E, firm, { only: changed(G, E, opened) })
  }
  return left
}

/** 1 where a floor lies steeper than STEEP over some 4 m, on ground enough to notice. */
function steep({ w, h, n, room, y, wl, slide, still }) {
  const on = new Uint8Array(n), low = (k) => room[k] < 0 || y[k] < wl[k] - WADE, r = STEEP.over
  const fall = (k, o) => { const a = room[k + o] === room[k] ? k + o : k, b = room[k - o] === room[k] ? k - o : k; return a === b ? 0 : (y[a] - y[b]) / ((a === k || b === k ? 1 : 2) * r * RES) }
  for (let j = r; j < h - r; j++) for (let i = r; i < w - r; i++) { const k = j * w + i; if (!low(k) && !still[k] && !(slide && slide[k]) && Math.hypot(fall(k, 1 * r), fall(k, w * r)) > STEEP.fall) on[k] = 1 }
  const P = pieces(w, h, (k) => on[k] === 1, () => true)
  for (let k = 0; k < n; k++) if (on[k] && P.size[P.of[k]] < STEEP.least) on[k] = 0
  return on
}

/** Lets a pool run into the dips beside it that its banks left open, where they hold it and are shallow enough to wade. Returns { cells, open }: the cells it wet, and those still beside lower dry ground. */
export function spill({ w, n, y, wl, room }) {
  const wet = (k) => room[k] >= 0 && wl[k] > 0 && y[k] < wl[k] - 0.1, around = [1, -1, w, -w]
  let cells = 0, open = 0
  for (let k = 0; k < n; k++) if (wet(k)) for (const o of around) {
    const dry = (c) => room[c] >= 0 && !wet(c) && y[c] < wl[k] - 0.1
    if (!dry(k + o)) continue
    const got = new Set([k + o])
    let held = true
    for (const c of got) { if (wl[k] - y[c] > BAR[0] || got.size > 4 * SPILL) { held = false; break } for (const p of around) if (dry(c + p)) got.add(c + p) }
    if (held) { for (const c of got) wl[c] = wl[k]; cells += got.size } else open++
  }
  return { cells, open }
}

/** Ledges whose step stands out of its class by more than `tol`: the share in the forbidden bands, by count. */
export function audit(G, E) {
  const { y, wl } = G
  let n = 0, bad = 0, brief = 0, cls = [0, 0, 0]
  for (let e = 0; e < E.n; e++) {
    const s = Math.abs(y[E.b[e]] - y[E.a[e]]), lo = Math.min(y[E.a[e]] - wl[E.a[e]], y[E.b[e]] - wl[E.b[e]])
    if (lo < -WADE) continue
    n++; cls[Math.abs(E.q[e])]++
    if ((s > 1 && s < 1.8) || (s > 2.5 && s < 4)) { if (E.free[e]) brief++; else bad++ }
  }
  return { n, bad, brief, cls }
}

const SLIDE = { per: 32, gap: 24, drop: [4.3, 13], tilt: [0.73, 0.9] } // slides: how many per half square kilometre, how far apart, the fall (m) each takes, and how steep its slabs lie (36 to 42 degrees)
const AROUND = 7.5 // how near (m) a slide a way round it leaves it idle: the corners of the strip the walk gate looks along
export const SAFE = 2.5 // a drop this high is surely survived (m)
const EASY = 2 // the furthest (m) the plan lets a body fall off a slide, as the rock is roughened after
const ONWARD = 4 // how far (m) a body runs on once off a slide: further than the mesh is held to
const THICK = 1.5 // a wall no thicker than this (m) with a fall behind it stops nobody, as the rock may round it away
export const SCALE = 2.2 // the tallest wall (m) beside a slide that may, once roughened, be climbed out over
const BESIDE = 2 // a step (m) beside a slide that may yet be brought down to be climbed

/** Whether a body may climb from cell a to cell b over ground where near(column, row) holds, by steps of up to `most` metres, a slide not being climbed. */
export function around({ w, room, y, slide }, a, b, most, near) {
  const seen = new Set([a]), list = [a]
  for (const k of list) for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] >= 0 && !slide[l] && !seen.has(l) && y[l] - y[k] < most && near(l % w, Math.floor(l / w))) { if (l === b) return true; seen.add(l); list.push(l) }
  return false
}
/** near(column, row): whether it lies within AROUND of a slide's line. */
const alongside = ({ w }, { top, foot }) => { const x = foot % w, z = Math.floor(foot / w), dx = (top % w) - x, dz = Math.floor(top / w) - z; return (i, j) => { const t = clamp(((i - x) * dx + (j - z) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(i - x - dx * t, j - z - dz * t) * RES < AROUND } }
/** The slides a body may walk back up within AROUND of. */
export const bypassed = (G) => G.slides.filter((s) => around(G, s.foot, s.top, 1.1, alongside(G, s)))
/** Whether nobody leaves a slide for a fall over EASY, by its foot, by its side, over a thin wall, or running on from any. A fall ends only on ground level for a metre about, as a narrower ledge is rounded away in the rock. on: its cells and their heights; (nx, nz): the way down. */
export function lands({ w, room, y }, on, nx, nz) {
  const level = (k) => { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (Math.abs(a) + Math.abs(b) < 4 && !on.has(k + b * w + a) && y[k] - y[k + b * w + a] > 1.1) return false; return true }
  for (const [k, top] of on) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
    if ((!u && !v) || on.has(k + v * w + u)) continue
    let c = k, was = top, fall = 0, end = '' // end: 'wall', 'far' or, on the last step, 'level'
    const thin = () => { for (let q = 2; (q - 1) * Math.hypot(u, v) * RES <= THICK; q++) { const l = k + q * (v * w + u); if (room[l] < 0 || top - y[l] > SAFE) return true } return false }
    const step = (to) => {
      if (on.has(to)) return (end = 'wall')
      if (room[to] >= 0 && y[to] - was > SCALE) return (end = c === k && thin() ? 'far' : 'wall')
      fall += Math.max(0, was - y[to])
      if (room[to] < 0 || fall > EASY) return (end = 'far')
      c = to; was = y[to]
      if (level(to)) { fall = 0; return (end = 'level') }
      return (end = '')
    }
    step(k + v * w + u)
    for (let q = 0; !end && q < 8; q++) step(c + v * w + u)
    for (let q = 1, from = c; end !== 'wall' && end !== 'far' && q <= ONWARD / RES; q++) step(from + Math.round(nx * q) + Math.round(nz * q) * w)
    if (end === 'far') return false
  }
  return true
}
/** Throws where a slide's room holds ground that is no slide: a step that hands cells between rooms has broken one up. */
export function whole({ n, w, x0, z0, room, slide }) {
  const slid = new Set()
  for (let k = 0; k < n; k++) if (slide[k]) slid.add(room[k])
  for (let k = 0; k < n; k++) if (!slide[k] && slid.has(room[k])) throw new Error(`v19 relief: a slide's cells and room ${room[k]}'s are mixed at ${x0 + (k % w) * RES},${z0 + Math.floor(k / w) * RES}`)
}
/** Whether a slide holds a body in a low corner walled in deeper than anyone climbs. on: its cells and their heights. */
export function pits({ w, room, y }, on) {
  const out = new Map(), D = [1, -1, w, -w] // out: how high a body must climb to leave each cell
  for (const [k, v] of on) out.set(k, Math.min(...D.map((d) => (!on.has(k + d) && room[k + d] >= 0 && y[k + d] - v < 1.1 ? Math.max(v, y[k + d]) : Infinity))))
  for (let more = true; more;) { more = false; for (const [k, v] of on) for (const d of D) if (Math.max(v, out.get(k + d) ?? Infinity) < out.get(k)) { out.set(k, Math.max(v, out.get(k + d))); more = true } }
  let deep = 0
  for (const [k, v] of on) if (out.get(k) - v > 1.1) deep++
  return deep * RES * RES > 1
}
/** The slides that spill a body over a drop or hold one in a corner, now that the ground round them has settled. */
export function spilling(G) {
  const { w, room, y } = G, on = new Map(G.slides.map((s) => [s, new Map()])), of = new Map(G.slides.flatMap((s) => Array.from({ length: s.slabs }, (_, i) => [s.first + i, on.get(s)])))
  for (let k = 0; k < G.n; k++) if (G.slide[k]) of.get(room[k])?.set(k, y[k])
  return G.slides.filter((s) => { const x = (s.foot % w) - (s.top % w), z = Math.floor(s.foot / w) - Math.floor(s.top / w), l = Math.hypot(x, z); return pits(G, on.get(s)) || !lands(G, on.get(s), x / l, z / l) })
}
/** The slides nobody gets down: the ground at the top or the foot has come away from the slabs by more than a body falls or climbs. */
export function severed(G) {
  const { w, room, y } = G
  return G.slides.filter((s) => {
    const near = alongside(G, s), down = (list) => { const seen = new Set(list); for (const k of seen) for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] >= 0 && !seen.has(l) && y[l] - y[k] < 1.1 && y[k] - y[l] < SAFE && near(l % w, Math.floor(l / w))) seen.add(l); return seen }
    return !down([...down([s.top])].filter((k) => room[k] >= s.first && room[k] < s.first + s.slabs)).has(s.foot)
  })
}

/** The candidates in turns, so that slides spread over the ground: each 100 m square is tried until it has made one more, then the next. */
function* evenly(cand, made, w) {
  const Q = 100 / RES, by = new Map()
  for (const c of cand) { const id = Math.floor(Math.floor(c.k / w) / Q) * w + Math.floor((c.k % w) / Q); if (!by.has(id)) by.set(id, []); by.get(id).push(c) }
  while (by.size) for (const [id, list] of by) { const had = made.length; while (list.length && made.length === had) yield list.pop(); if (!list.length) by.delete(id) }
}

/**
 * One-way slopes, each a chain of slabs like any other slabs, only tilted too steep to walk back up. Each is a gully cut back into the upper of two rooms, so its sides are walls and it is an edge of the graph, never a place. `fits(k)`: the widest disc of open ground (m) round cell k. joined: the pairs of rooms the plan walks between, where a slide would be idle. E: the ledges as they stand; it adds rooms, so read them afresh after. inner(x, z): whether a slide may stand there; near a sector's border none does, so both neighbours, solved apart, cut the same ground.
 */
export function slides(G, E, area, fits, joined, not = [], inner = () => true) {
  const { w, h, n, room, y, S } = G, cand = [], made = [], of = new Map()
  for (let e = 0; e < E.n; e++) { const id = `${room[E.a[e]]}:${room[E.b[e]]}`; if (!of.has(id)) of.set(id, []); of.get(id).push(e) }
  G.slide = new Uint8Array(n); G.slides = made
  for (let j = 24; j < h - 24; j++) for (let i = 24; i < w - 24; i++) {
    const k = j * w + i
    if (room[k] < 0 || hash2(i + G.x0 * 2, j + G.z0 * 2, S + 71) % 3) continue
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const l = k + dx + dz * w
      if (room[l] < 0 || room[l] === room[k] || joined.has(`${Math.min(room[k], room[l])}:${Math.max(room[k], room[l])}`)) continue
      const drop = y[k] - y[l]
      if (drop < SLIDE.drop[0] || drop > SLIDE.drop[1]) continue
      // The way down: the wall's mean way out over 4 m.
      let nx = 0, nz = 0
      for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) { const r = room[k + b * w + a]; if (r === room[l]) { nx += a; nz += b } else if (r === room[k]) { nx -= a; nz -= b } }
      const L = Math.hypot(nx, nz)
      if (L) cand.push({ k, l, drop, nx: nx / L, nz: nz / L, v: hash2(i, j, S + 72) })
    }
  }
  cand.sort((a, b) => a.v - b.v)
  const most = Math.max(1, Math.round((SLIDE.per * area) / 5e5)), at = (x, z) => Math.round(z) * w + Math.round(x)
  for (const c of evenly(cand, made, w)) {
    if (made.length >= most) break
    const cx = c.k % w, cz = Math.floor(c.k / w), rnd = (q) => (hash2(c.k & 65535, q, S + 73) >>> 8) / 16777216
    if (!inner(cx * RES + G.x0, cz * RES + G.z0) || made.some((m) => Math.hypot(m.cx - cx, m.cz - cz) * RES < SLIDE.gap) || not.some((m) => Math.hypot(m.cx - cx, m.cz - cz) * RES < m.wide)) continue
    const tilt = lerp(SLIDE.tilt[0], SLIDE.tilt[1], rnd(1)), joints = Math.min(3, Math.max(1, Math.round(c.drop / 3.6) - 1)), steps = Array.from({ length: joints }, (_, q) => 0.25 + 0.5 * rnd(10 + q)), run = (c.drop - 0.3 - steps.reduce((a, b) => a + b, 0)) / tilt, half = 2.6 + 1.6 * rnd(2)
    const up = run - (rnd(3) * 1.8) / tilt, // its foot stands out from the wall no higher than is safely stepped off
       top = at(cx - (c.nx * (up + 2.5)) / RES, cz - (c.nz * (up + 2.5)) / RES), foot = at(cx + (c.nx * (run - up + 2.5)) / RES, cz + (c.nz * (run - up + 2.5)) / RES)
    if (room[top] !== room[c.k] || room[foot] !== room[c.l] || fits(top) < 3.5 || fits(foot) < 3.5) continue
    // Nobody steps back up beside it: the two rooms meet only at walls round about, and no third room leads up between them.
    const wide = run + half + 6, ra = Math.min(room[c.k], room[c.l]), rb = Math.max(room[c.k], room[c.l])
    if (of.get(`${ra}:${rb}`).some((e) => Math.abs(y[E.b[e]] - y[E.a[e]]) < 3 && Math.hypot((E.a[e] % w) - cx, Math.floor(E.a[e] / w) - cz) * RES < wide)) continue
    if (around(G, foot, top, BESIDE, (i, j) => Math.hypot(i - cx, j - cz) * RES < wide)) continue
    // Slabs: seeds down the run, jogged aside, their borders the warped lines half way between (as the plan's cells are).
    const N = joints + 1, seeds = Array.from({ length: N }, (_, q) => [((q + 0.5) / N) * run + (rnd(20 + q) - 0.5) * 1.2, (rnd(30 + q) - 0.5) * half * 1.1]), cells = []
    const R = Math.ceil((run + half + 3) / RES), spare = new Map(), cut = new Set()
    let clear = true
    for (let b = -R; b <= R && clear; b++) for (let a = -R; a <= R; a++) {
      const x = (cx + a) * RES, z = (cz + b) * RES, ux = a * RES, uz = b * RES
      const wx = 0.9 * noise2(x / 4.2, z / 4.2, S + 74) + 0.45 * noise2(x / 1.7, z / 1.7, S + 75), wz = 0.9 * noise2(x / 4.2, z / 4.2, S + 76) + 0.45 * noise2(x / 1.7, z / 1.7, S + 77)
      const t = (ux + wx) * c.nx + (uz + wz) * c.nz + up, s = -(ux + wx) * c.nz + (uz + wz) * c.nx
      if (t < 0 || t > run) continue
      let q0 = 0, bd = 1e9
      for (let q = 0; q < N; q++) { const d = (t - seeds[q][0]) ** 2 + 0.35 * (s - seeds[q][1]) ** 2; if (d < bd) { bd = d; q0 = q } }
      const k = (cz + b) * w + cx + a
      if (Math.abs(s - seeds[q0][1]) > half * (0.8 + 0.35 * rnd(40 + q0))) { if (room[k] === room[c.k] || room[k] === room[c.l]) spare.set(k, [k, q0, t, s]); continue }
      if (room[k] !== room[c.k] && room[k] !== room[c.l]) { if (room[k] < 0 || G.slide[k]) clear = false; continue }
      cells.push([k, q0, t, s]); cut.add(k)
    }
    // A tooth of wall one cell thick between its slabs goes too: the mesh would round it into a hump that throws a body off.
    for (let more = true; more;) { more = false; for (const [k, v] of spare) if ((cut.has(k - 1) && cut.has(k + 1)) || (cut.has(k - w) && cut.has(k + w))) { cells.push(v); cut.add(k); spare.delete(k); more = true } }
    if (!clear || cells.length < 60 || pinches(G, cells, cx, cz, R + 10)) continue
    // Each slab lies on its own plane: turned a little about the way down, and a step below the one above.
    const yTop = y[top], on = new Map(cells.map(([k, q, t, s]) => { const turn = (rnd(50 + q) - 0.5) * 0.45, mid = seeds[q]; return [k, yTop - 0.15 - steps.slice(0, q).reduce((a, b) => a + b, 0) - tilt * (mid[0] + (t - mid[0]) * Math.cos(turn) + (s - mid[1]) * Math.sin(turn))] }))
    if (pits(G, on) || !lands(G, on, c.nx, c.nz)) continue
    // Nobody steps off its side into a third room, which might not lead back.
    if (cells.some(([k]) => [k - 1, k + 1, k - w, k + w].some((l) => !on.has(l) && room[l] >= 0 && room[l] !== room[c.k] && room[l] !== room[c.l] && on.get(k) > y[l] && on.get(k) < y[l] + 6))) continue
    const first = G.count; G.count += N
    G.biome = Uint8Array.from([...G.biome, ...Array(N).fill(G.biome[room[c.k]])])
    for (const [k, q] of cells) { room[k] = first + q; G.slide[k] = 1; y[k] = on.get(k) }
    made.push({ cx, cz, x: cx * RES + G.x0, z: cz * RES + G.z0, top, foot, wide, drop: c.drop, run, half, slabs: N, first })
  }
  return { made, seen: cand.length }
}

/** Whether slabs laid on these cells would part, or narrow to under two or four metres, ground about it that was walked through as widely. counts(k): whether cell k is ground that matters. least: the fewest cells a part has to be missed. */
export function pinches({ w, room, y }, cells, cx, cz, R, counts = () => true, least = 12) {
  const s = 2 * R + 1, cut = new Uint8Array(s * s), wall = new Uint8Array(s * s), at = (p) => (cz - R + Math.floor(p / s)) * w + cx - R + (p % s)
  for (const [k] of cells) cut[(Math.floor(k / w) - cz + R) * s + (k % w) - cx + R] = 1
  for (let p = 0; p < s * s; p++) { const k = at(p); wall[p] = room[k] < 0 || !counts(k) || [1, -1, w, -w].some((o) => Math.abs(y[k + o] - y[k]) > 0.95) ? 1 : 0 }
  for (const r of [2, 4]) {
    const parts = [0, 1].map((after) => { const { d } = distances(after ? wall.map((v, p) => v | cut[p]) : wall, s, s); return pieces(s, s, (p) => d[p] >= r * r, () => true) }), held = new Map()
    for (let p = 0; p < s * s; p++) { const a = parts[0].of[p], b = parts[1].of[p]; if (b < 0 || parts[1].size[b] < least) continue; if (held.has(a) && held.get(a) !== b) return true; held.set(a, b) }
  }
  return false
}
/** Holds the borders beside each slide between the rooms it joins to a wall. */
export function wallSlides(G, E) {
  const { w, room, y } = G
  for (const s of G.slides) { const p = room[s.top], q = room[s.foot]; for (let e = 0; e < E.n; e++) { const a = room[E.a[e]], b = room[E.b[e]]; if (((a === p && b === q) || (a === q && b === p)) && Math.hypot((E.a[e] % w) - s.cx, Math.floor(E.a[e] / w) - s.cz) * RES < s.wide) { E.q[e] = y[s.top] > y[s.foot] === (b === p) ? 2 : -2; E.pin[e] = 1 } } }
}

/** The radius (cells) of the widest disc of ground that holds cell k and crosses no wall, up to `most`. wall: 1 on the cells a disc may not hold. */
export function openness(G, wall, sizes = [2, 2.5, 3, 4, 5, 6, 8, 10, 13, 16]) {
  const { w, h, n } = G, D = distances(wall, w, h).d, out = new Float32Array(n), core = new Uint8Array(n)
  for (const r of sizes) {
    let any = false
    for (let k = 0; k < n; k++) { core[k] = D[k] >= r * r ? 1 : 0; if (core[k]) any = true }
    if (!any) break
    const B = distances(core, w, h).d
    for (let k = 0; k < n; k++) if (B[k] < r * r) out[k] = r
  }
  return out
}
/** 1 on the cells beside a step too high to climb, over deep water, or past the plan. */
export function walls(G, high = 0.95) {
  const { w, h, n, y, room, wl } = G, o = new Uint8Array(n)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i
    if (room[k] < 0 || wl[k] - y[k] > WADE) { o[k] = 1; continue }
    if (i < w - 1 && Math.abs(y[k + 1] - y[k]) > high) o[k] = o[k + 1] = 1
    if (j < h - 1 && Math.abs(y[k + w] - y[k]) > high) o[k] = o[k + w] = 1
  }
  return o
}
