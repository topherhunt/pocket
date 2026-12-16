// v12 layer 4b: the bought network (design/pocket/17-paths-v11.md, stages b to e and g). Places on the walkable pieces, ways between them found by a least-cost search over the 2 m grid, bridges, ladders and tunnels found by geometry, then a purchase that buys what earns more than it costs.
import { N, RES, cx, walkable, BAND, STEEP, SEA, SLIDE } from './v12-walk.mjs'
import { CANYON, JUNGLE, DESERT, SWAMP } from '../src/v12/world.js'
import { hash2 } from '../src/v12/noise.js'

const NN = N * N, TAN = (d) => Math.tan((d * Math.PI) / 180)
const SPACING = [26, 22, 22, 34, 32, 24], LCAP = 120, CUT = 8
export const PRICE = { bridge: (l) => 2 * (10 + l * l), ladder: (h) => 28 * (10 + h * h), tunnel: (l) => 40 + l * l }

/** A way's cells as a line resampled at 1 m after two passes of smoothing: [x, z, ux, uz] per metre. */
export function lineOf(cells) {
  let p = cells.map((k) => [cx(k % N), cx(Math.floor(k / N))])
  for (let pass = 0; pass < 2; pass++) p = p.map((q, i) => (i === 0 || i === p.length - 1 ? q : [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4]))
  const out = []
  let carry = 0
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], [bx, bz] = p[i], l = Math.hypot(bx - ax, bz - az)
    if (l < 1e-6) continue
    const ux = (bx - ax) / l, uz = (bz - az) / l
    for (let d = carry; d < l; d += 1) out.push([ax + ux * d, az + uz * d, ux, uz])
    carry = (Math.ceil(l - carry) + carry) - l
  }
  const [lx, lz] = p[p.length - 1], last = out[out.length - 1] ?? [lx, lz, 1, 0]
  out.push([lx, lz, last[2], last[3]])
  return out
}

/**
 * The target profile of ground heights h sampled every step m: held to 18 degrees by a clamp run forward then back, and another run back then forward, averaged. Each meets the ground at both ends when the ends lie within 18 degrees of each other, so the average does too, and every way into a place arrives at the height the others share; a single run, or one forward averaged with one back, leaves an end metres off its place. Where the ends lie further apart no walk joins them, and off() is how far an end misses.
 */
export function profile(h, step) {
  const n = h.length, g = TAN(18) * step
  const fwd = (src, a) => { const o = Float64Array.from(src); o[0] = a; for (let m = 1; m < n; m++) o[m] = Math.min(o[m - 1] + g, Math.max(o[m - 1] - g, src[m])); return o }
  const bwd = (src, b) => { const o = Float64Array.from(src); o[n - 1] = b; for (let m = n - 2; m >= 0; m--) o[m] = Math.min(o[m + 1] + g, Math.max(o[m + 1] - g, src[m])); return o }
  const A = bwd(fwd(h, h[0]), h[n - 1]), B = fwd(bwd(h, h[n - 1]), h[0])
  const t = Float64Array.from(A, (a, m) => 0.5 * (a + B[m]))
  return { t, off: Math.max(Math.abs(t[0] - h[0]), Math.abs(t[n - 1] - h[n - 1])) }
}

/** A binary min-heap of (key, int) pairs. */
export class Heap {
  constructor() { this.k = new Float64Array(1024); this.v = new Int32Array(1024); this.n = 0 }
  push(key, val) {
    if (this.n === this.k.length) { const k = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2); k.set(this.k); v.set(this.v); this.k = k; this.v = v }
    let i = this.n++
    const K = this.k, V = this.v
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= key) break; K[i] = K[p]; V[i] = V[p]; i = p }
    K[i] = key; V[i] = val
  }
  /** Pops the least; its key is left in this.top. */
  pop() {
    const K = this.k, V = this.v, out = V[0], key = K[--this.n], val = V[this.n]
    this.top = K[0]
    let i = 0
    for (;;) { let c = 2 * i + 1; if (c >= this.n) break; if (c + 1 < this.n && K[c + 1] < K[c]) c++; if (K[c] >= key) break; K[i] = K[c]; V[i] = V[c]; i = c }
    K[i] = key; V[i] = val
    return out
  }
}

const bil = (A, x, z) => {
  const fx = Math.min(N - 1.001, Math.max(0, (x + (N * RES) / 2) / RES - 0.5)), fz = Math.min(N - 1.001, Math.max(0, (z + (N * RES) / 2) / RES - 0.5)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v
}
const cellAt = (x, z) => Math.min(N - 1, Math.max(0, Math.floor(z / RES + N / 2))) * N + Math.min(N - 1, Math.max(0, Math.floor(x / RES + N / 2)))

/** Candidate places and their regions. A place stands on the gentlest cell of an 8 m block, thrown in hashed order at its biome's spacing; every piece of 40 m² or more gets at least one. */
export function placesOf(L, S) {
  const { H, gx, gz, cls, biome, piece, pieces, land, sector, wet } = L, cand = [], best = new Int32Array(pieces.length).fill(-1), steep = (k) => Math.hypot(gx[k], gz[k]) + 0.3 * wet[k]
  for (let bj = 0; bj < N; bj += 4) for (let bi = 0; bi < N; bi += 4) {
    let b = -1
    for (let j = bj; j < Math.min(N, bj + 4); j++) for (let i = bi; i < Math.min(N, bi + 4); i++) {
      const k = j * N + i
      if (!walkable(cls[k]) || pieces[piece[k]] < 10) continue
      if (b < 0 || steep(k) < steep(b)) b = k
      const p = piece[k]
      if (best[p] < 0 || steep(k) < steep(best[p])) best[p] = k
    }
    if (b >= 0) cand.push([hash2(bi, bj, S + 700), b])
  }
  cand.sort((a, b) => a[0] - b[0])
  const B = 40, NB = Math.ceil((N * RES) / B), buckets = new Map(), cell = [], has = new Uint8Array(pieces.length)
  const near = (k, r) => {
    const x = cx(k % N), z = cx(Math.floor(k / N)), bi = Math.floor((x + (N * RES) / 2) / B), bj = Math.floor((z + (N * RES) / 2) / B)
    for (let j = bj - 1; j <= bj + 1; j++) for (let i = bi - 1; i <= bi + 1; i++) for (const q of buckets.get(j * NB + i) ?? []) if (Math.hypot(cx(q % N) - x, cx(Math.floor(q / N)) - z) < r) return true
    return false
  }
  const add = (k) => {
    const x = cx(k % N), z = cx(Math.floor(k / N)), key = Math.floor((z + (N * RES) / 2) / B) * NB + Math.floor((x + (N * RES) / 2) / B)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(k); cell.push(k); has[piece[k]] = 1
  }
  for (const [, k] of cand) if (!near(k, SPACING[biome[k]])) add(k)
  for (let p = 0; p < pieces.length; p++) if (best[p] >= 0 && !has[p]) add(best[p])
  const NP = cell.length, region = new Int32Array(NN).fill(-1), area = new Float64Array(NP), queue = new Int32Array(NN)
  let head = 0, tail = 0
  cell.forEach((k, p) => { region[k] = p; queue[tail++] = k })
  while (head < tail) {
    const k = queue[head++], i = k % N, p = region[k]
    area[p] += RES * RES
    for (const q of [k - 1, k + 1, k - N, k + N]) {
      if (q < 0 || q >= NN || (q === k - 1 && i === 0) || (q === k + 1 && i === N - 1)) continue
      if (region[q] < 0 && walkable(cls[q])) { region[q] = p; queue[tail++] = q }
    }
  }
  // The empty-region earning: steep land nearer to a place than to any other, within 120 m, by a breadth-first search over the land.
  const wild = new Float64Array(NP), owner = new Int32Array(NN).fill(-1), hops = new Uint8Array(NN)
  head = 0; tail = 0
  cell.forEach((k, p) => { owner[k] = p; queue[tail++] = k })
  while (head < tail) {
    const k = queue[head++], i = k % N, p = owner[k]
    if (cls[k] >= BAND && cls[k] < SEA) wild[p] += RES * RES
    if (hops[k] >= LCAP / RES) continue
    for (const q of [k - 1, k + 1, k - N, k + N]) {
      if (q < 0 || q >= NN || (q === k - 1 && i === 0) || (q === k + 1 && i === N - 1)) continue
      if (owner[q] < 0 && H[q] > 0) { owner[q] = p; hops[q] = hops[k] + 1; queue[tail++] = q }
    }
  }
  const places = cell.map((k, p) => ({ id: p, k, x: cx(k % N), z: cx(Math.floor(k / N)), y: H[k], gx: gx[k], gz: gz[k], biome: biome[k], sector: sector[k], land: land[k], piece: piece[k], area: area[p], wild: wild[p], value: 0.5 * area[p] + 0.05 * wild[p] }))
  return { places, region }
}

/** The price of walking line `cells` once brushed: the volume moved to hold it at 18 degrees or less along (cut or fill, falloff included), the bench across ground of 25 degrees or more, and $0.10 a metre; ROCK multiplies the work on ground over 45 degrees. Null if it needs a cut or fill deeper than CUT m. */
export function priceLine(L, cells, ROCK) {
  const { H, gx, gz, cls } = L, xs = [], zs = []
  for (const [x, z] of lineOf(cells)) { xs.push(x); zs.push(z) }
  const s = [0]
  for (let i = 1; i < xs.length; i++) s.push(s[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]))
  const len = s[s.length - 1], n = Math.max(2, Math.ceil(len) + 1), h = new Float64Array(n), px = new Float64Array(n), pz = new Float64Array(n)
  for (let m = 0, seg = 0; m < n; m++) {
    const d = (m / (n - 1)) * len
    while (seg < xs.length - 2 && s[seg + 1] < d) seg++
    const f = s[seg + 1] > s[seg] ? (d - s[seg]) / (s[seg + 1] - s[seg]) : 0
    px[m] = xs[seg] + (xs[seg + 1] - xs[seg]) * f; pz[m] = zs[seg] + (zs[seg + 1] - zs[seg]) * f; h[m] = bil(H, px[m], pz[m])
  }
  const step = len / (n - 1), { t: tt, off } = profile(h, step)
  if (off > 0.5) return null
  let price = 0.1 * len, worst = 0
  for (let m = 0; m < n; m++) {
    const t = tt[m], k = cellAt(px[m], pz[m]), rock = cls[k] === STEEP ? ROCK : 1
    worst = Math.max(worst, Math.abs(t - h[m]))
    let bench = 0
    if (cls[k] >= BAND && m > 0) { const ux = (px[m] - px[m - 1]) / step, uz = (pz[m] - pz[m - 1]) / step; bench = 2 * Math.abs(gx[k] * uz - gz[k] * ux) }
    price += step * rock * (bench + 3 * Math.abs(t - h[m]))
  }
  return worst > CUT ? null : { price, len }
}

/** Walk ways: from each place a least-cost search over the grid (sea and water over 1 m barred) that ends at the places whose regions it reaches, never passing through a third place's region, out to 120 m of way. */
export function waysOf(L, P, ROCK) {
  const { H, gx, gz, cls } = L, { places, region } = P, NP = places.length
  const dist = new Float64Array(NN), len = new Float32Array(NN), via = new Int32Array(NN), prev = new Int32Array(NN), stamp = new Int32Array(NN), heap = new Heap(), found = new Map(), G = TAN(18)
  const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1]
  for (let p = 0; p < NP; p++) {
    const sid = p + 1, s0 = places[p].k
    stamp[s0] = sid; dist[s0] = 0; len[s0] = 0; via[s0] = -1; prev[s0] = -1; heap.n = 0; heap.push(0, s0)
    while (heap.n) {
      const c = heap.pop(), d = heap.top
      if (d > dist[c]) continue
      const v = via[c]
      if (v >= 0 && c === places[v].k) {
        if (v > p || !found.has(v * NP + p)) {
          const cells = []
          for (let q = c; q >= 0; q = prev[q]) cells.push(q)
          const key = Math.min(p, v) * NP + Math.max(p, v), old = found.get(key)
          if (!old || d < old.d) found.set(key, { a: Math.min(p, v), b: Math.max(p, v), d, cells: p < v ? cells.reverse() : cells })
        }
        continue
      }
      const i = c % N, j = (c - i) / N
      for (let m = 0; m < 8; m++) {
        const a = i + DI[m], b = j + DJ[m]
        if (a < 0 || b < 0 || a >= N || b >= N) continue
        const n = b * N + a
        if (cls[n] >= SEA) continue
        const rn = region[n]
        let vn = v
        if (rn >= 0 && rn !== p) { if (v < 0) vn = rn; else if (rn !== v) continue } else if (rn === p && v >= 0) continue
        const l = m < 4 ? RES : RES * Math.SQRT2, ln = len[c] + l
        if (ln > LCAP) continue
        const ux = DI[m] * RES / l, uz = DJ[m] * RES / l, along = Math.abs(H[n] - H[c]) / l
        const bench = cls[n] >= BAND ? 2 * Math.abs(gx[n] * uz - gz[n] * ux) : 0, work = bench + 30 * Math.max(0, along - G)
        const nd = d + l * (0.1 + (cls[n] === STEEP ? ROCK : 1) * work)
        if (stamp[n] !== sid || nd < dist[n]) { stamp[n] = sid; dist[n] = nd; len[n] = ln; via[n] = vn; prev[n] = c; heap.push(nd, n) }
      }
    }
  }
  const ways = []
  for (const w of found.values()) {
    const got = priceLine(L, w.cells, ROCK)
    if (got) ways.push({ kind: 'walk', a: w.a, b: w.b, price: got.price, len: got.len, cells: w.cells })
  }
  return ways
}

/** Bridges, ladders and tunnels, by geometry: from each lip cell rays in 16 directions to the first cell of another place's region, judged by the profile between. */
export function worksOf(L, P, S) {
  const { H, cls, wet } = L, { places, region } = P, out = { bridge: [], ladder: [], tunnel: [] }
  const hs = new Float64Array(40), deep = new Uint8Array(40), dirs = []
  for (let d = 0; d < 16; d++) dirs.push([Math.cos((d * Math.PI) / 8), Math.sin((d * Math.PI) / 8)])
  const T10 = TAN(10), T8 = TAN(8), T60 = TAN(60)
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i, r0 = region[k]
    if (r0 < 0 || (i + j) & 1) continue
    if (walkable(cls[k - 1]) && walkable(cls[k + 1]) && walkable(cls[k - N]) && walkable(cls[k + N])) continue
    const x0 = cx(i), z0 = cx(j), h0 = H[k]
    for (const [dx, dz] of dirs) {
      if (walkable(cls[cellAt(x0 + dx * RES, z0 + dz * RES)])) continue
      let s = 1
      for (; s < 31; s++) {
        const x = x0 + dx * RES * s, z = z0 + dz * RES * s, q = cellAt(x, z)
        hs[s] = bil(H, x, z); deep[s] = cls[q] === SEA ? 2 : wet[q] >= 0.7 ? 1 : 0
        if (deep[s] === 2 || region[q] === r0) { s = 99; break }
        if (region[q] >= 0) break
      }
      if (s > 30) continue
      const q = cellAt(x0 + dx * RES * s, z0 + dz * RES * s), r1 = region[q], Lh = RES * s, h1 = H[q], rise = h1 - h0
      let below = 0, above = -1e9, water = 0
      for (let m = 1; m < s; m++) { const line = h0 + (rise * m) / s; below = Math.min(below, hs[m] - line); above = Math.max(above, hs[m] - line); water = Math.max(water, deep[m]) }
      const a = [x0, h0, z0], b = [x0 + dx * Lh, h1, z0 + dz * Lh]
      if (Lh >= 4 && Lh <= 40 && Math.abs(rise) <= T10 * Lh && above <= 0.5 && (below <= -3 || water === 1)) out.bridge.push({ kind: 'bridge', a: r0, b: r1, A: a, B: b, l: Lh, clear: -below, water: water === 1 })
      else if (rise >= 2.5 && rise <= 8 && Lh <= rise / T60 + 3 && above <= 0.3 && !wet[k] && cls[k] < SEA) out.ladder.push({ kind: 'ladder', a: r0, b: r1, A: a, B: b, l: rise })
      else if (Lh >= 10 && Lh <= 60 && Math.abs(rise) <= T8 * Lh) {
        let low = 1e9, top = -1e9
        for (let m = 2; m < s - 1; m++) { const e = hs[m] - (h0 + (rise * m) / s); low = Math.min(low, e); top = Math.max(top, e) }
        if (low >= 4.5 && top >= 8) out.tunnel.push({ kind: 'tunnel', a: r0, b: r1, A: a, B: b, l: Lh })
      }
    }
  }
  // One of each kind per pair of regions and per stretch of rim: duplicates whose ends lie within R m of each other give way to the shortest.
  const dedupe = (list, R) => {
    list.sort((u, v) => u.l - v.l)
    const kept = [], grid = new Map(), key = (x, z) => Math.floor(x / R) * 100000 + Math.floor(z / R)
    for (const w of list) {
      let dup = false
      for (let dj = -1; dj <= 1 && !dup; dj++) for (let di = -1; di <= 1 && !dup; di++) for (const o of grid.get(key(w.A[0] + di * R, w.A[2] + dj * R)) ?? []) {
        const same = Math.hypot(o.A[0] - w.A[0], o.A[2] - w.A[2]) < R && Math.hypot(o.B[0] - w.B[0], o.B[2] - w.B[2]) < R, swap = Math.hypot(o.A[0] - w.B[0], o.A[2] - w.B[2]) < R && Math.hypot(o.B[0] - w.A[0], o.B[2] - w.A[2]) < R
        if (same || swap) { dup = true; break }
      }
      if (dup) continue
      const kk = key(w.A[0], w.A[2])
      if (!grid.has(kk)) grid.set(kk, [])
      grid.get(kk).push(w); kept.push(w)
    }
    return kept
  }
  const works = [...dedupe(out.bridge, 8), ...dedupe(out.ladder, 10), ...dedupe(out.tunnel, 15)]
  for (const w of works) {
    w.price = PRICE[w.kind](w.l)
    w.len = w.kind === 'ladder' ? 2 * w.l : w.l
    w.work = w.kind !== 'tunnel'
  }
  return works
}

/**
 * The purchase (17-paths-v11.md "Buying the network"), on every landmass at once: no way crosses the sea, so each grows its own grid. opts: { noise (0: none; else the seed of a ±1% jitter on every price), deadEnd (the five-place rule on chains through a bridge or ladder), floor (m a loop must save to earn), dial (what a saved metre earns, times Topher's (saved)^1.1) }.
 * Returns { bought: Uint8Array per place, edges: the bought ways and works, each with its role ('join', 'chain', 'loop'), money }.
 */
export function purchase(P, cands, opts) {
  const { places } = P, NP = places.length, V = places.map((p) => p.value), adj = Array.from({ length: NP }, () => [])
  const price = cands.map((e, i) => e.price * (opts.noise ? 1 + 0.02 * ((hash2(i, opts.noise, 911) & 1023) / 1023 - 0.5) : 1))
  cands.forEach((e, i) => { adj[e.a].push(i); adj[e.b].push(i) })
  const bought = new Uint8Array(NP), took = new Uint8Array(cands.length), edges = []
  // No two ladders within 60 m (Topher, 2026-12-16: "limited and not close together").
  const ladders = [], crowded = (e) => e.kind === 'ladder' && ladders.some((o) => Math.hypot(o.A[0] - e.A[0], o.A[2] - e.A[2]) < 60)
  let gained = 0, spent = 0, earned = 0
  const buyPlace = (p) => { if (!bought[p]) { bought[p] = 1; gained += V[p] } }
  const buyEdge = (i, role) => { if (!took[i]) { took[i] = 1; spent += price[i]; edges.push({ ...cands[i], i, role }) } }

  // Round A: grow from each bought place over walks whose newly reached place earns more than the walk costs.
  const heapA = new Heap()
  const offer = (p) => { for (const i of adj[p]) { const e = cands[i]; if (e.kind !== 'walk') continue; const q = e.a === p ? e.b : e.a; if (!bought[q]) heapA.push(price[i] - V[q], i) } }
  const roundA = () => {
    while (heapA.n) {
      const i = heapA.pop(), net = -heapA.top, e = cands[i]
      if (net <= 0) { heapA.n = 0; break }
      const q = bought[e.a] ? e.b : e.a
      if (bought[q]) continue
      buyEdge(i, 'join'); buyPlace(q); offer(q)
    }
  }
  // Seeds: the most valuable place of the largest piece on each landmass.
  const seed = new Map()
  for (const p of places) { const s = seed.get(p.land); if (s === undefined || p.area > places[s].area || (p.area === places[s].area && p.id < s)) seed.set(p.land, p.id) }
  const pieceArea = new Map()
  for (const p of places) pieceArea.set(p.piece, (pieceArea.get(p.piece) ?? 0) + p.area)
  for (const p of places) { const s = seed.get(p.land); if (pieceArea.get(p.piece) > pieceArea.get(places[s].piece)) seed.set(p.land, p.id) }
  for (const s of seed.values()) { buyPlace(s); offer(s) }
  roundA()

  // Round B: join clusters of unbought places (joined among themselves by walks that pay) by the cheapest chain from the grid; buy the best net, grow from it, again.
  const parent = new Int32Array(NP).map((_, i) => i), find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }
  cands.forEach((e) => { if (e.kind === 'walk' && e.price < Math.min(V[e.a], V[e.b])) parent[find(e.a)] = find(e.b) })
  const dist = new Float64Array(NP), pe = new Int32Array(NP), heap = new Heap()
  for (let round = 0; round < 5000; round++) {
    dist.fill(Infinity); pe.fill(-1); heap.n = 0
    for (let p = 0; p < NP; p++) if (bought[p]) { dist[p] = 0; heap.push(0, p) }
    while (heap.n) {
      const p = heap.pop(), d = heap.top
      if (d > dist[p]) continue
      for (const i of adj[p]) { const e = cands[i], q = e.a === p ? e.b : e.a, nd = d + price[i]; if (!bought[q] && nd < dist[q]) { dist[q] = nd; pe[q] = i; heap.push(nd, q) } }
    }
    const value = new Map(), size = new Map()
    for (let p = 0; p < NP; p++) if (!bought[p]) { const r = find(p); value.set(r, (value.get(r) ?? 0) + V[p]); size.set(r, (size.get(r) ?? 0) + 1) }
    let best = null
    for (let p = 0; p < NP; p++) {
      if (bought[p] || !(dist[p] < Infinity)) continue
      const r = find(p), chain = [], via = new Set()
      let work = false, extra = 0
      for (let q = p; !bought[q]; ) { const i = pe[q], e = cands[i]; chain.push(i); if (e.work) work = true; q = e.a === q ? e.b : e.a; if (!bought[q] && find(q) !== r && !via.has(q)) { via.add(q); extra += V[q] } }
      const net = value.get(r) + extra - dist[p]
      if (opts.deadEnd && work && size.get(r) + via.size < 5) continue
      if (chain.some((i) => crowded(cands[i]))) continue
      if (net > 0 && (!best || net > best.net)) best = { net, p, chain }
    }
    if (!best) break
    for (const i of best.chain) { const e = cands[i]; buyEdge(i, 'chain'); if (e.kind === 'ladder') ladders.push(e); for (const q of [e.a, e.b]) if (!bought[q]) { buyPlace(q); offer(q) } }
    roundA()
  }

  // Round 3: loops. A way between two bought places earns (metres saved)^1.1 once it saves over 100 m on the grid as it stands.
  const gadj = Array.from({ length: NP }, () => [])
  const link = (i) => { const e = cands[i]; gadj[e.a].push(i); gadj[e.b].push(i) }
  for (const e of edges) link(e.i)
  const gd = new Float64Array(NP).fill(Infinity), seen = []
  /** Grid distance from a to b over the bought ways, or Infinity past `cap` m; `skip`, a way to leave out. */
  const span = (a, b, cap, skip = -1) => {
    for (const p of seen) gd[p] = Infinity
    seen.length = 0; heap.n = 0; gd[a] = 0; seen.push(a); heap.push(0, a)
    while (heap.n) {
      const p = heap.pop(), d = heap.top
      if (d > gd[p]) continue
      if (p === b) return d
      for (const i of gadj[p]) { if (i === skip || !took[i]) continue; const e = cands[i], q = e.a === p ? e.b : e.a, nd = d + e.len; if (nd <= cap && nd < gd[q]) { if (gd[q] === Infinity) seen.push(q); gd[q] = nd; heap.push(nd, q) } }
    }
    return Infinity
  }
  const earn = (saved) => (saved > opts.floor ? opts.dial * saved ** 1.1 : 0), FAR = 1e5
  const loops = new Heap()
  cands.forEach((e, i) => {
    if (took[i] || !bought[e.a] || !bought[e.b]) return
    const d = span(e.a, e.b, e.len + opts.floor)
    if (d < Infinity) return
    const net = earn(Math.min(FAR, span(e.a, e.b, FAR)) - e.len) - price[i]
    if (net > 0) loops.push(-net, i)
  })
  while (loops.n) {
    const i = loops.pop(), was = -loops.top, e = cands[i], net = earn(Math.min(FAR, span(e.a, e.b, FAR)) - e.len) - price[i]
    if (net <= 0 || crowded(e)) continue
    if (loops.n && net < -loops.k[0] && net < was) { loops.push(-net, i); continue }
    buyEdge(i, 'loop'); link(i)
    if (e.kind === 'ladder') ladders.push(e)
  }
  // Audit: a loop that no longer pays against the finished grid without it is sold, until none is.
  for (let again = true; again; ) {
    again = false
    for (const e of edges) {
      if (e.role !== 'loop' || !took[e.i]) continue
      if (earn(Math.min(FAR, span(e.a, e.b, FAR, e.i)) - e.len) - price[e.i] <= 0) { took[e.i] = 0; spent -= price[e.i]; again = true }
    }
  }
  const kept = edges.filter((e) => took[e.i])
  for (const e of kept) if (e.role === 'loop') earned += earn(Math.min(FAR, span(e.a, e.b, FAR, e.i)) - e.len)
  return { bought, edges: kept, money: { gained, earned, spent, net: gained + earned - spent }, length: kept.reduce((m, e) => m + e.len, 0) }
}

/** How much each bought way carries: the share of shortest routes, from 200 hashed places of the grid to all of it, that use it. */
export function traffic(P, bought, edges, S) {
  const NP = P.places.length, adj = Array.from({ length: NP }, () => []), use = new Float64Array(edges.length), dist = new Float64Array(NP), pe = new Int32Array(NP), heap = new Heap()
  edges.forEach((e, n) => { adj[e.a].push(n); adj[e.b].push(n) })
  const on = [...bought.keys()].filter((p) => bought[p]).sort((a, b) => hash2(a, 0, S + 950) - hash2(b, 0, S + 950)).slice(0, 200)
  for (const s of on) {
    dist.fill(Infinity); pe.fill(-1); heap.n = 0; dist[s] = 0; heap.push(0, s)
    const order = []
    while (heap.n) {
      const p = heap.pop(), d = heap.top
      if (d > dist[p]) continue
      order.push(p)
      for (const n of adj[p]) { const e = edges[n], q = e.a === p ? e.b : e.a, nd = d + e.len; if (nd < dist[q]) { dist[q] = nd; pe[q] = n; heap.push(nd, q) } }
    }
    const below = new Float64Array(NP).fill(1)
    for (let o = order.length - 1; o > 0; o--) { const p = order[o], n = pe[p], e = edges[n], q = e.a === p ? e.b : e.a; use[n] += below[p]; below[q] += below[p] }
  }
  return use
}

/** Slides: 30 to 45 degree chutes 8 to 40 m long from a bought region down to another, by steepest descent; those that save the most walking first, no two within 150 m, about six per sector. */
export function slidesOf(L, P, bought, edges, S) {
  const { H, gx, gz, cls, sector } = L, { places, region } = P, NP = places.length, cand = []
  for (let j = 2; j < N - 2; j += 2) for (let i = 2; i < N - 2; i += 2) {
    const k = j * N + i, r0 = region[k]
    if (r0 < 0 || !bought[r0]) continue
    let x = cx(i), z = cx(j), q = k, run = 0, ok = true
    const line = [[x, H[k], z]]
    for (let s = 0; s < 30; s++) {
      const n = cellAt(x, z), g = Math.hypot(gx[n], gz[n])
      if (s > 0 && region[n] >= 0) { q = n; break }
      if (s > 0 && (cls[n] !== SLIDE || g < TAN(30))) { ok = false; break }
      const ux = -(s ? gx[n] : 0) / (g || 1), uz = -(s ? gz[n] : 0) / (g || 1)
      if (s === 0) { let lo = n; for (const m of [n - 1, n + 1, n - N, n + N]) if (H[m] < H[lo]) lo = m; if (cls[lo] !== SLIDE) { ok = false; break }; x = cx(lo % N); z = cx(Math.floor(lo / N)) } else { x += ux * RES; z += uz * RES }
      run += RES; line.push([x, bil(H, x, z), z])
    }
    const r1 = region[q]
    if (!ok || r1 < 0 || r1 === r0 || !bought[r1] || run < 8 || run > 40 || H[k] - H[q] < 3) continue
    cand.push({ a: r0, b: r1, run, line, sector: sector[k] })
  }
  const adj = Array.from({ length: NP }, () => [])
  for (const e of edges) { adj[e.a].push(e); adj[e.b].push(e) }
  const dist = new Float64Array(NP), heap = new Heap(), seen = []
  dist.fill(Infinity)
  const span = (a, b) => {
    for (const p of seen) dist[p] = Infinity
    seen.length = 0; heap.n = 0; dist[a] = 0; seen.push(a); heap.push(0, a)
    while (heap.n) { const p = heap.pop(), d = heap.top; if (d > dist[p]) continue; if (p === b) return d; for (const e of adj[p]) { const q = e.a === p ? e.b : e.a, nd = d + e.len; if (nd < dist[q] && nd < 3000) { if (dist[q] === Infinity) seen.push(q); dist[q] = nd; heap.push(nd, q) } } }
    return 3000
  }
  for (const c of cand) c.saved = span(c.a, c.b) - c.run
  cand.sort((u, v) => v.saved - u.saved)
  const took = [], per = new Map()
  for (const c of cand) {
    if (c.saved < 50 || (per.get(c.sector) ?? 0) >= 6) continue
    if (took.some((t) => Math.hypot(t.line[0][0] - c.line[0][0], t.line[0][2] - c.line[0][2]) < 150)) continue
    took.push(c); per.set(c.sector, (per.get(c.sector) ?? 0) + 1)
  }
  return took
}

/** The form of each bought bridge: planks over swamp water; a fallen log where short and little used; a rock arch on a main route between canyon, desert or jungle ends up to 30 m; a rope bridge otherwise. */
export function formOf(w, use, busy, L) {
  if (w.water) return 'plank'
  if (w.l <= 13 && use < busy) return 'log'
  const rock = (p) => [CANYON, DESERT, JUNGLE].includes(L.biome[cellAt(p[0], p[2])])
  return rock(w.A) && rock(w.B) && w.l <= 30 && w.clear >= 5 ? 'arch' : 'rope'
}

export { cellAt, bil }
