// The island's mountains (09-terrain-v5.md "One sheet", Peaks): the valleys that part its ground into massifs (carveAt, read by terra.js baseOf), and the unwalked rock that crowns its high ground. The rock is planned once per graph on the macro lattice and read by every room at island points, so two rooms draw one crag across their line. Three-free.

import { Noise } from '../sim/noise.js'
import { ROOM5 } from './room-lab.js'
import { styleOf } from './style.js'

export const PEAKS = {
  // Valleys part the ground into massifs, and lesser ones part a massif: per scale, a noise this many metres long, whose zero lines (warped by the fourth, m) sink the ground within the second of them by up to the third's share of its height. The cut is a line; baseOf's settle lays its flanks back to each biome's grade.
  vale: [1100, 0.1, 0.65, 140, 480, 0.12, 0.4, 60, 210, 0.15, 0.2, 25], lie: [0, 0], // `lie` slides the valleys across the island (m)
  crown: 0.3, // rock stands at most this share of the ground's own height over it: a crown on a mountain, never a mountain on low ground
  share: 0.08, room: 0.2, // rock's share of the island's land, and the most of any one room
  door: 60, coast: 70, least: 15, // rock keeps this far from a door and from the sea, and stands only where its crown is this tall
  crest: 85, lift: 0.25, // a cell's claim to rock: its ground over the mean within this many metres (a crest), plus this share of its crown
  range: [30, 55], // a border between two rooms adds this much to the claim, fading over this many metres from it: ranges divide rooms, doors their passes
  horn: 45, // the summit's horn reaches this far from the ground's highest point, outside the island's share and its rooms'
  way: 2, // free ground keeps this many lattice cells off rock, so a room's corridors fit between its massifs
  steep: 1.8, // a massif too narrow to reach its crown at its biome's face grade steepens by up to this (the summit's is fitted at the ground's highest point, the rest at their deepest)
  foot: [5, 8], // the sheer rise at a massif's foot (m): past MOVE.death, so no shelf is stepped onto
  skirt: [0.9, 9], // a massif's shoulder, its biome's `skirt` metres deep (x0.5-1.5 along the foot), climbs at this grade in bands this tall before the face begins
  shelf: [0.6, 0.93], // of a band's run, the share that is riser, and the share of its height the riser climbs
}

const swayN = new Noise(0x9ea1), warpN = new Noise(0x9ea2), jagN = new Noise(0x9ea3)
const made = new WeakMap()

/** What the valleys leave of ground `y` high at an island point: `y` on a crest, less down a valley. */
export function carveAt(x, z, y) {
  const V = PEAKS.vale
  let keep = 1
  x += PEAKS.lie[0]; z += PEAKS.lie[1]
  for (let q = 0; q < V.length; q += 4) {
    const l = V[q], w = l * 0.47, wx = x + V[q + 3] * warpN.simplex2(x / w + 7 + q, z / w - 3), wz = z + V[q + 3] * warpN.simplex2(x / w - 11, z / w + 19 + q)
    keep *= 1 - V[q + 2] * Math.min(1, 1.5 * (1 - Math.min(1, Math.abs(swayN.simplex2(wx / l + 9 * q, wz / l - 5 * q)) / V[q + 1])))
  }
  return y * keep
}

/** { depth(gx, gz), top(gx, gz, depth, ground), lattice }: metres into rock at an island point (negative outside), and the rock's top over `ground` there. `base` is terra.js baseOf's. */
export function peaksOf(macro, graph, base) {
  if (made.has(graph)) return made.get(graph)
  const m = macro.n, M = m * m, s = ROOM5.scale, cs = macro.cell * s, L = graph.label, h = base.h
  const X = (k) => macro.x(k % m) * s, Z = (k) => macro.z((k / m) | 0) * s
  const dial = (k) => styleOf(graph.rooms[L[k]].biome).peak
  const nb8 = (k) => { const i = k % m, j = (k / m) | 0, out = []; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && i + di >= 0 && j + dj >= 0 && i + di < m && j + dj < m) out.push(k + dj * m + di); return out }
  // Chamfer distance (m) to the nearest cell `is` holds.
  const spread = (is) => {
    const d = new Float32Array(M).fill(1e9), D = cs * Math.SQRT2
    for (let k = 0; k < M; k++) if (is(k)) d[k] = 0
    for (const dir of [1, -1]) for (let q = 0; q < M; q++) {
      const k = dir > 0 ? q : M - 1 - q, i = k % m, j = (k / m) | 0
      for (const [di, dj, c] of [[-dir, 0, cs], [0, -dir, cs], [-dir, -dir, D], [dir, -dir, D]]) if (i + di >= 0 && i + di < m && j + dj >= 0 && j + dj < m) d[k] = Math.min(d[k], d[k + dj * m + di] + c)
    }
    return d
  }

  // T, what the rock aims at: the ground and its crown. The summit's horn stands on the ground's highest point.
  const T = new Float32Array(M), E = new Float32Array(M)
  let crown = -1
  for (let k = 0; k < M; k++) {
    if (L[k] < 0) continue
    E[k] = Math.min(dial(k).cap, PEAKS.crown * h[k]); T[k] = h[k] + E[k]
    if (crown < 0 || h[k] > h[crown]) crown = k
  }
  const R = Math.round(PEAKS.crest / cs), row = new Float32Array(M), mean = new Float32Array(M)
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let t = 0; for (let a = Math.max(0, i - R); a <= Math.min(m - 1, i + R); a++) t += T[j * m + a]; row[j * m + i] = t / (2 * R + 1) }
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let t = 0; for (let b = Math.max(0, j - R); b <= Math.min(m - 1, j + R); b++) t += row[b * m + i]; mean[j * m + i] = t / (2 * R + 1) }

  // Where rock may stand, and the cells that claim it hardest, up to the island's share and each room's.
  const sea = spread((k) => L[k] < 0), doors = [...base.door.values()], zone = new Uint8Array(M)
  const line = spread((k) => L[k] >= 0 && nb8(k).some((q) => L[q] >= 0 && L[q] !== L[k])), horn = (k) => Math.hypot(X(k) - X(crown), Z(k) - Z(crown)) <= PEAKS.horn
  const score = (k) => (horn(k) ? 1e6 : 0) + T[k] - mean[k] + PEAKS.lift * E[k] + PEAKS.range[0] * Math.max(0, 1 - line[k] / PEAKS.range[1])
  const cells = graph.rooms.map(() => 0), held = graph.rooms.map(() => 0), can = []
  for (let k = 0; k < M; k++) {
    if (L[k] < 0) continue
    cells[L[k]]++
    if (E[k] >= PEAKS.least && sea[k] >= PEAKS.coast && doors.every(([x, z]) => Math.hypot(X(k) - x, Z(k) - z) >= PEAKS.door)) can.push(k)
  }
  can.sort((a, b) => score(b) - score(a) || a - b)
  let left = Math.round(PEAKS.share * cells.reduce((a, b) => a + b, 0))
  for (const k of can) {
    if (left <= 0) break
    if (held[L[k]] >= PEAKS.room * cells[L[k]] && !horn(k)) continue
    zone[k] = 1; held[L[k]]++; left -= !horn(k)
  }
  // Specks go; then each room's free ground (PEAKS.way cells clear of its own rock: a neighbour's stands behind the border) must stay one piece holding its doors, or a pass is cut through the rock until it does. Ground the rock still seals off, more than PEAKS.way cells from the free ground, turns to rock, so a range runs out to the room's border.
  const tidy = (list) => { for (let again = true; again; ) { again = false; for (const k of list) if (zone[k] && nb8(k).filter((q) => zone[q]).length < 3) { zone[k] = 0; again = true } } }
  const land = [], of = graph.rooms.map(() => [])
  for (let k = 0; k < M; k++) if (L[k] >= 0) { land.push(k); of[L[k]].push(k) }
  tidy(land)
  const W = PEAKS.way, clearOf = (k) => { const i = k % m, j = (k / m) | 0; for (let dj = -W; dj <= W; dj++) for (let di = -W; di <= W; di++) if (i + di >= 0 && j + dj >= 0 && i + di < m && j + dj < m && zone[k + dj * m + di] && L[k + dj * m + di] === L[k]) return false; return true }
  for (const r of graph.rooms) {
    const own = of[r.id], doorCells = r.exits.map((e) => { const [x, z] = base.door.get(e); return own.reduce((b, k) => (Math.hypot(X(k) - x, Z(k) - z) < Math.hypot(X(b) - x, Z(b) - z) ? k : b)) })
    const room = new Set(own)
    for (let round = 0; ; round++) {
      if (round > 40) throw new Error(`peaks: room ${r.id}'s rock does not settle`)
      const free = new Set(own.filter(clearOf)), seen = new Set([doorCells[0]]), stack = [doorCells[0]]
      if (!free.has(doorCells[0])) throw new Error(`peaks: rock stands on room ${r.id}'s door`)
      while (stack.length) for (const q of nb8(stack.pop())) if (free.has(q) && !seen.has(q)) { seen.add(q); stack.push(q) }
      const lost = doorCells.filter((k) => !seen.has(k))
      if (!lost.length && seen.size >= 0.92 * free.size) {
        const far = new Map([...seen].map((k) => [k, 0])), ring = [...seen]
        for (let a = 0; a < ring.length; a++) if (far.get(ring[a]) < W) for (const q of nb8(ring[a])) if (room.has(q) && !zone[q] && !far.has(q)) { far.set(q, far.get(ring[a]) + 1); ring.push(q) }
        const sealed = own.filter((k) => !zone[k] && !far.has(k))
        if (!sealed.length) break
        for (const k of sealed) zone[k] = 1
        continue
      }
      // The shortest way through the room from the reached ground to what it misses becomes a pass.
      const goal = new Set(lost.length ? lost : [...free].filter((k) => !seen.has(k))), from = new Map([...seen].map((k) => [k, -1])), queue = [...seen]
      let end = -1
      for (let a = 0; a < queue.length && end < 0; a++) for (const q of nb8(queue[a])) if (room.has(q) && !from.has(q)) { from.set(q, queue[a]); queue.push(q); if (goal.has(q)) { end = q; break } }
      if (end < 0) throw new Error(`peaks: room ${r.id} is not one piece`)
      for (let k = end; k >= 0; k = from.get(k)) { const i = k % m, j = (k / m) | 0; for (let dj = -W; dj <= W; dj++) for (let di = -W; di <= W; di++) if (i + di >= 0 && j + dj >= 0 && i + di < m && j + dj < m && L[k + dj * m + di] === r.id) zone[k + dj * m + di] = 0 }
      tidy(land)
    }
  }

  // Metres into rock (negative outside), each massif's level top where its biome builds mesas, and the dials, per cell.
  const out = spread((k) => !zone[k]), inn = spread((k) => zone[k] === 1)
  const zs = Float32Array.from({ length: M }, (_, k) => (zone[k] ? out[k] - cs / 2 : cs / 2 - inn[k]))
  const flat = new Float32Array(M), face = new Float32Array(M), band = new Float32Array(M), mesa = new Float32Array(M), skirt = new Float32Array(M), comp = new Int32Array(M).fill(-1)
  let comps = 0
  for (let k0 = 0; k0 < M; k0++) {
    if (!zone[k0] || comp[k0] >= 0) continue
    const stack = [k0], all = []
    comp[k0] = comps
    while (stack.length) { const k = stack.pop(); all.push(k); for (const q of nb8(k)) if (zone[q] && comp[q] < 0) { comp[q] = comps; stack.push(q) } }
    const tops = all.map((k) => h[k] + E[k]).sort((a, b) => a - b), level = tops[Math.floor(0.6 * (tops.length - 1))]
    const deep = comp[crown] === comps ? crown : all.reduce((b, k) => (zs[k] > zs[b] ? k : b)), S = dial(deep).skirt, F = dial(deep).face * Math.min(PEAKS.steep, Math.max(1, (E[deep] - PEAKS.skirt[0] * S) / (dial(deep).face * Math.max(cs / 2, zs[deep] - S))))
    for (const k of all) for (const q of [k, ...nb8(k)]) if (q === k || !zone[q]) { flat[q] = level; face[q] = F }
    comps++
  }
  for (const k of land) { const d = dial(k); face[k] ||= d.face; band[k] = d.band; mesa[k] = d.mesa; skirt[k] = d.skirt }
  const lerp = (A, gx, gz) => {
    const fx = Math.min(m - 1.001, Math.max(0, (gx / s - macro.origin) / macro.cell)), fz = Math.min(m - 1.001, Math.max(0, (gz / s - macro.origin) / macro.cell))
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * m + i
    return (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + m] * (1 - tx) + A[k + m + 1] * tx) * tz
  }
  const depth = (gx, gz) => lerp(zs, gx, gz) + 5 * warpN.simplex2(gx / 38, gz / 38) + 2 * warpN.simplex2(gx / 11 + 30, gz / 11 - 12)
  // The top: a sheer foot, a shoulder of low bands, then bands of riser and shelf climbing at the biome's face grade (swelling and thinning by `bulk`, so a massif carries lesser ones) to its crown's height, its crest notched (a mesa's held level). The summit's own point is spared both.
  const step = (u) => { const f = u - Math.floor(u), [run, rise] = PEAKS.shelf; return Math.floor(u) + (f < run ? (f * rise) / run : rise + ((f - run) * (1 - rise)) / (1 - run)) }
  const top = (gx, gz, d, ground) => {
    const w = lerp(mesa, gx, gz), B = lerp(band, gx, gz), F = lerp(face, gx, gz)
    const lone = Math.min(1, Math.hypot(gx - X(crown), gz - Z(crown)) / 45), notch = (0.3 * Math.abs(jagN.simplex2(gx / 64, gz / 64)) + 0.14 * Math.abs(jagN.simplex2(gx / 21 + 9, gz / 21 - 4))) * lone
    const bulk = 1 + (0.35 * jagN.simplex2(gx / 70 + 51, gz / 70 - 33) + 0.15 * jagN.simplex2(gx / 24 - 8, gz / 24 + 61)) * lone
    const crest = lerp(E, gx, gz) * (1 - notch), table = Math.max(0, lerp(flat, gx, gz) - ground) * (1 - 0.03 * notch)
    const cap = crest + (table - crest) * w, ph = 0.5 + 0.5 * jagN.simplex2(gx / 45 - 17, gz / 45 + 23)
    const foot = PEAKS.foot[0] + (PEAKS.foot[1] - PEAKS.foot[0]) * (0.5 + 0.5 * warpN.simplex2(gx / 25 - 3, gz / 25 + 41))
    const [sg, sb] = PEAKS.skirt, low = Math.min(Math.max(0, d), lerp(skirt, gx, gz) * (0.5 + ph))
    return ground + foot + Math.min(Math.max(0, cap - foot), sb * (step((sg * low) / sb + ph) - step(ph)) + B * (step((F * bulk * (Math.max(0, d) - low)) / B + ph) - step(ph)))
  }
  const peaks = { depth, top, lattice: { zone, zs, T, E, comps } }
  made.set(graph, peaks)
  return peaks
}
