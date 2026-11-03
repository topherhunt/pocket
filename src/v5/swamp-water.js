// Swamp water (design/pocket/09-terrain-v5.md "Swamp water"): flat-level pools, divots and 2 m channels cut into a swamp room's walked ground, every cell holding its water surface in `swamp.W`. Three-free; terra.js calls carveSwamp behind SWAMP_WATER.on, and with it off no swamp field exists.
import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { KIND, dist2 } from './sculpt.js'

export const SWAMP_WATER = { on: true }

// landMin: ground lower than this (a beach) stays dry. reach: the farthest a walkable cell may stand from water (m). cut/bedMin: deepest cut into the ground, lowest bed above the sea. grade: steepest bed slope per pixel (under MOVE.step). ford: deepest water within `fordR` of a path, so every route stays wadeable. film: a pool's wet margin as a multiple of its radius.
export const SW = {
  reach: 9, landMin: 1.5, cut: 2.8, bedMin: 0.5, grade: 0.6, ford: 0.7, fordR: 3.2, film: 1.3, spare: 7,
  pool: { r: [4, 6.5], depth: [0.55, 0.85] },
  chan: { count: [2, 4], len: [26, 48], hw: [1.7, 2.6], depth: [1.5, 2.1], seg: 4 },
  film_depth: 0.03, hatch: [0.3, 0.8], wide: 0.2,
}

// Mangroves: drown the ordinary trees past `drown` m of water; stand on a `grid` m lottery at `odds` where the water is under `max` deep and within `edge` m, at most `cap` a room.
export const MANGROVE = { drown: 0.25, grid: 3.5, odds: 0.9, max: 0.5, edge: 5, cap: 400 }

const med = (a) => a.sort((x, y) => x - y)[a.length >> 1]

/**
 * Cuts the swamp's water into `c.H` in place and returns { W, K, bodies }: W the water surface per pixel (NaN dry), K 0 dry / 1 pool / 2 channel.
 * `c`: { n, id, seed, H, ok(k) (open walked ground), lines (path pts), nodes, cross (crossing points) }.
 */
export function carveSwamp(c) {
  const { n, H } = c, N = n * n, rand = mulberry32(hash32(c.seed, 0x5a7))
  const U = (a, b) => a + (b - a) * rand()
  const ok = new Uint8Array(N)
  const steep = new Uint8Array(N)
  for (let k = 0; k < N - n; k++) if ((k % n < n - 1 && Math.abs(H[k] - H[k + 1]) > 0.8) || Math.abs(H[k] - H[k + n]) > 0.8) steep[k] = steep[k + 1] = steep[k + n] = 1
  const away = dist2(steep, n)
  const keep = new Uint8Array(N)
  const disc = (x, z, r) => { for (let j = Math.max(0, Math.floor(z - r)); j <= Math.min(n - 1, z + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(n - 1, x + r); i++) if (Math.hypot(i - x, j - z) <= r) keep[j * n + i] = 1 }
  for (const d of c.nodes) disc(d.at[0], d.at[1], d.kind === 'exit' ? SW.spare : d.place ? d.r + 3 : 0)
  for (const [x, z] of c.cross) disc(x, z, 8)
  for (let k = 0; k < N; k++) ok[k] = c.ok(k) && H[k] >= SW.landMin && !keep[k] && away[k] >= 9 ? 1 : 0

  const way = new Uint8Array(N)
  for (const pts of c.lines) for (let t = 1; t < pts.length; t++) {
    const [ax, az] = pts[t - 1], [bx, bz] = pts[t], L = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)))
    for (let s = 0; s <= L; s++) way[Math.round(az + ((bz - az) * s) / L) * n + Math.round(ax + ((bx - ax) * s) / L)] = 1
  }
  for (const d of c.nodes) way[Math.round(d.at[1]) * n + Math.round(d.at[0])] = 1
  const nearWay = dist2(way, n)

  const bed = Float32Array.from(H), W = new Float32Array(N).fill(NaN), K = new Uint8Array(N), top = new Float32Array(N), bodies = []
  const level = (cells) => med(cells.map((k) => H[k]))
  // One capsule-or-ellipse piece: cells with their depth profile 0..1 (1 at the axis), cut to `level - depth * profile` where open.
  const stamp = (cells, lv, depth, kind) => {
    for (const [k, p] of cells) {
      if (!ok[k] || p <= 0) continue
      let b = Math.max(lv - depth * p, H[k] - SW.cut, SW.bedMin)
      if (nearWay[k] <= SW.fordR * SW.fordR) b = Math.max(b, lv - SW.ford)
      b = Math.min(b, H[k])
      const dp = lv - b
      if (dp > top[k]) { top[k] = dp; W[k] = lv; K[k] = kind }
      if (b < bed[k]) bed[k] = b
    }
  }
  const footprint = (cx, cz, a, b, rot, mix) => {
    const cells = [], R = Math.max(a, b) * SW.film, co = Math.cos(rot), si = Math.sin(rot)
    for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(n - 1, cz + R); j++) for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(n - 1, cx + R); i++) {
      const u = (i - cx) * co + (j - cz) * si, v = -(i - cx) * si + (j - cz) * co, d = Math.hypot(u / a, v / b)
      if (d <= SW.film) cells.push([j * n + i, mix(d)])
    }
    return cells
  }

  // Channels: a wandering chain of ellipses from an open start, each stepping its level no higher than the last.
  const nCh = Math.round(U(...SW.chan.count)), starts = []
  const openCells = []
  for (let k = 0; k < N; k++) if (ok[k]) openCells.push(k)
  if (!openCells.length) return { W, K, bodies }
  for (let q = 0, made = 0; q < 4 * nCh && made < nCh; q++) {
    let best = -1, far = -1
    for (let t = 0; t < 40; t++) {
      const k = openCells[Math.floor(rand() * openCells.length)], x = k % n, z = (k / n) | 0
      const f = starts.length ? Math.min(...starts.map(([sx, sz]) => Math.hypot(x - sx, z - sz))) : 0
      if (f > far) { far = f; best = k }
    }
    let x = best % n, z = (best / n) | 0, heading = rand() * 2 * Math.PI, left = U(...SW.chan.len), lv = Infinity
    starts.push([x, z])
    const hw = U(...SW.chan.hw), depth = U(...SW.chan.depth), pieces = []
    while (left > 0) {
      const k = Math.round(z) * n + Math.round(x)
      if (x < 2 || z < 2 || x > n - 3 || z > n - 3 || !ok[k]) break
      const cells = footprint(x, z, SW.chan.seg * 0.75, hw, heading, (d) => 1 - d * d / (SW.film * SW.film))
      lv = Math.min(lv, level(cells.filter(([q2]) => ok[q2]).map(([q2]) => q2)))
      pieces.push({ x, z, cells, lv })
      heading += U(-0.5, 0.5)
      x += Math.cos(heading) * SW.chan.seg; z += Math.sin(heading) * SW.chan.seg; left -= SW.chan.seg
    }
    if (pieces.length < 4) continue
    for (const p of pieces) stamp(p.cells, p.lv, depth, 2)
    made++
    bodies.push({ kind: 2, at: [pieces[0].x, pieces[0].z], len: pieces.length * SW.chan.seg, depth })
  }

  // Pools and divots: wherever an open cell stands farther than `reach` from any water, a pool goes there.
  const wet = () => dist2(Array.from(W, (v) => (v === v ? 1 : 0)), n)
  for (let it = 0; it < 150; it++) {
    const dw = wet(), r2 = SW.reach * SW.reach
    let best = -1, far = r2
    for (const k of openCells) if (dw[k] > far) { far = dw[k]; best = k }
    if (best < 0) break
    const x = best % n, z = (best / n) | 0, r = U(...SW.pool.r), e = U(1, 1.6), depth = U(...SW.pool.depth)
    const cells = footprint(x, z, r * e, r / e, rand() * Math.PI, (d) => 1 - (d * d) / (SW.film * SW.film))
    stamp(cells, level(cells.filter(([q]) => ok[q]).map(([q]) => q)), depth, 1)
    bodies.push({ kind: 1, at: [x, z], r, depth })
  }

  // Grade limiter: a carved bed climbs to a neighbour no faster than SW.grade a pixel (raising it, never cutting the bank).
  for (let pass = 0; pass < 8; pass++) {
    let moved = false
    for (let k = n; k < N - n; k++) {
      if (!(bed[k] < H[k])) continue
      for (const q of [k - 1, k + 1, k - n, k + n]) {
        const floor = bed[q] - SW.grade
        if (bed[k] < floor) { bed[k] = Math.min(floor, H[k]); moved = true }
      }
    }
    if (!moved) break
  }
  for (let k = 0; k < N; k++) {
    H[k] = bed[k]
    const dp = W[k] - bed[k]
    if (!(dp > SW.film_depth)) { W[k] = NaN; K[k] = 0 }
  }
  return { W, K, bodies }
}

/** Water terms per pixel from a built field: depth over the walked floor, kind, whether the pool is wide enough to hold a school, and metres to the nearest wet pixel. */
export function swampFields(field) {
  const { n, N, F, kind, swamp } = field
  const depth = new Float32Array(N), wide = new Uint8Array(N)
  for (let k = 0; k < N; k++) if (kind[k] === KIND.FLOOR && swamp.W[k] === swamp.W[k]) depth[k] = Math.max(0, swamp.W[k] - F[k])
  for (let k = 0; k < N; k++) {
    if (depth[k] <= 0) continue
    const x = k % n, z = (k / n) | 0
    let all = true
    for (let dz = -2; dz <= 2 && all; dz++) for (let dx = -2; dx <= 2; dx++) {
      const i = x + dx, j = z + dz
      if (i < 0 || j < 0 || i >= n || j >= n || depth[j * n + i] < SW.wide) { all = false; break }
    }
    wide[k] = all ? 1 : 0
  }
  const dist = Float32Array.from(dist2(Array.from(depth, (v) => (v >= 0.15 ? 1 : 0)), n), Math.sqrt)
  return { depth, wide, dist }
}

/** wild.js's `water(x, z)` over a room's pixel coordinates: null where dry and clear of water, else { depth, kind: 'still' | 'stream', wide, dist }. */
export function waterSampler(field) {
  const { n, swamp } = field, f = swampFields(field)
  return (x, z) => {
    const k = Math.min(n - 1, Math.max(0, Math.round(z))) * n + Math.min(n - 1, Math.max(0, Math.round(x)))
    return { depth: f.depth[k], kind: swamp.K[k] === 2 ? 'stream' : 'still', wide: f.wide[k] === 1, dist: f.dist[k] }
  }
}

// The spawn terms (spawn.js GROUND_FIT) a swamp site takes from a water sample: ground under water of 0.15 m or more is not dry; a water-ground family takes only water in its depth band that is wide enough for it.
export function waterTerms(w) {
  if (w.depth >= 0.15) {
    const fits = w.depth >= SW.hatch[0] && w.depth <= SW.hatch[1] && w.wide
    return { dry: 0, water: fits ? w.kind : null, waterM: 0 }
  }
  return { dry: 1, water: null, waterM: w.dist }
}
