// Bakes the ground under the roads: each v19 tile a road, house path or plaza crosses, its own triangles split only where the stones need it, without moving the surface, and each vertex given its place on the stones. src/content/road-ground.js reads it. Design: design/pocket/27-placing-content.md "The roads".
import { HALF_WIDTH } from '../../src/content/road-lines.js'
import { LEVELS, NONE, ON, REPEAT, UNIT } from '../../src/content/road-ground.js'

export const PAINTED = 1.9 // how far from a road's middle its stones may reach, in RoadLines' own measure
const OFF = [0.08, 0.12, 0.25, 0.5, 1] // m a point's place on the stones may be out, on each level
const LEAST = [0.6, 0.8, 1.2, 2.4, 4.8] // m: an edge this short is not split
export const SMEAR = 1.5 // the most the stones are stretched or squeezed along a road; where its bend or the ground would have it more, a patch of them is laid flat instead
const PATCH = 4 // m from where such a patch begins to its furthest triangle
const CLIMB = 1.4 // the most a metre of road counts for, however steep: past it is a ladder
const CAP = 0.35 // how far past HALF_WIDTH's own limit a road's end lies, which rounds it off where roads meet

/** Each road as a curve, `{ at, long, turn }` by point: metres along it, its slope counted, and which way it runs there, `[x, z]`. */
function curves(roads) {
  return roads.map(({ pts, half = HALF_WIDTH }) => {
    const n = pts.length / 3, at = [0], way = []
    for (let i = 1; i < n; i++) { const [x, y, z] = [0, 1, 2].map((k) => pts[i * 3 + k] - pts[i * 3 - 3 + k]), l = Math.hypot(x, z) || 1; at.push(at[i - 1] + Math.min(Math.hypot(x, y, z), l * CLIMB)); way.push([x / l, z / l]) }
    const turn = Array.from({ length: n }, (_, i) => { const a = way[Math.max(0, i - 1)], b = way[Math.min(n - 2, i)], x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z); return l < 0.1 ? b : [x / l, z / l] })
    return { pts, n, at, turn, finer: HALF_WIDTH / half }
  })
}

/** `lines` RoadLines of every road and path, and `plazas` its plazas. Returns `pave(t, land)`: null for a tile without stones, or `{ more, extra, drops, bytes }`: triangles gained, vertices added, triangles of the tile's own ground taken out, and the bytes road-ground.js lays it from. */
export function paver(lines, plazas) {
  const roads = curves(lines.roads)
  /** The place of (x, z) on road `r`'s stones, near its segment `i`: metres along and across it, how far off its middle in RoadLines' measure, and how far past its nearer end. The curve's sides turn smoothly from point to point, so nothing jumps at a bend. */
  const onRoad = (r, i, x, z, reach) => {
    const c = roads[r], { pts, at, turn } = c, near = (k) => { const ax = pts[k * 3], az = pts[k * 3 + 2], bx = pts[k * 3 + 3] - ax, bz = pts[k * 3 + 5] - az, f = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))); return Math.hypot(x - ax - f * bx, z - az - f * bz) }
    let k = i, best = near(i)
    for (const step of [-1, 1]) for (let q = i + step; q >= 0 && q < c.n - 1 && Math.abs(at[q] - at[i]) < reach; q += step) { const d = near(q); if (d < best - 1e-9) { best = d; k = q } }
    const before = (q) => (x - pts[q * 3]) * turn[q][0] + (z - pts[q * 3 + 2]) * turn[q][1] // m past point q's own cross line
    for (let tries = 0; tries < 3; tries++) { if (k > 0 && before(k) < 0) k--; else if (k < c.n - 2 && before(k + 1) > 0) k++; else break }
    const g0 = before(k), g1 = before(k + 1)
    let f, over = 0
    if (k === 0 && g0 < 0) { f = 0; over = g0 } else if (k === c.n - 2 && g1 > 0) { f = 1; over = g1 }
    else {
      let lo = 0, hi = 1
      for (let q = 0; q < 14; q++) { f = (lo + hi) / 2; const X = pts[k * 3] + (pts[k * 3 + 3] - pts[k * 3]) * f, Z = pts[k * 3 + 2] + (pts[k * 3 + 5] - pts[k * 3 + 2]) * f, u = turn[k][0] + (turn[k + 1][0] - turn[k][0]) * f, v = turn[k][1] + (turn[k + 1][1] - turn[k][1]) * f; if ((x - X) * u + (z - Z) * v > 0) lo = f; else hi = f }
    }
    let u = turn[k][0] + (turn[k + 1][0] - turn[k][0]) * f, v = turn[k][1] + (turn[k + 1][1] - turn[k][1]) * f; const l = Math.hypot(u, v) || 1
    u /= l; v /= l
    const X = pts[k * 3] + (pts[k * 3 + 3] - pts[k * 3]) * f, Z = pts[k * 3 + 2] + (pts[k * 3 + 5] - pts[k * 3 + 2]) * f, along = at[k] + (at[k + 1] - at[k]) * f + over, across = (x - X) * v - (z - Z) * u
    return { to: [along, across, across * c.finer, Math.max(-along, along - at[c.n - 1]) * c.finer + CAP], way: [u, v] }
  }
  /** The same of a plaza, whose stones lie square to the world. */
  const onPlaza = (i, x, z) => { const c = plazas[i]; return { to: [z - c.z, x - c.x, 0, Math.hypot(x - c.x, z - c.z) - c.r + HALF_WIDTH], way: [0, 1] } }
  const place = (o, x, z, reach) => (o.road < 0 ? onPlaza(o.i, x, z) : onRoad(o.road, o.i, x, z, reach))

  return (t, land) => {
    if (!(t.l < LEVELS)) return null
    const w = t.s * 1.25, tall = Math.max(t.y1 - t.y0, 1e-3), x0 = t.x - t.s / 8, z0 = t.z - t.s / 8
    if (!lines.touches(x0 - PAINTED, z0 - PAINTED, x0 + w + PAINTED, z0 + w + PAINTED)) return null
    const n = t.nv, raw = new Uint16Array(land, t.at, n * 4), rn = new Int8Array(land, t.at + n * 8, n * 4), rc = new Uint8Array(land, t.at + n * 12, n * 4), ra = new Uint8Array(land, t.at + n * 16, n * 4), ri = new Uint16Array(land, t.at + n * 20, t.ni)
    const V = [], W = [] // sixteen packed numbers a vertex, and where it is in the world
    const add = (v) => { V.push(v); W.push([x0 + (v[0] / 65535) * w, t.y0 + (v[1] / 65535) * tall, z0 + (v[2] / 65535) * w]); return V.length - 1 }
    for (let i = 0; i < n; i++) add([...raw.subarray(i * 4, i * 4 + 4), ...rn.subarray(i * 4, i * 4 + 4), ...rc.subarray(i * 4, i * 4 + 4), ...ra.subarray(i * 4, i * 4 + 4)])
    // Edges are cut by place, not by vertex: the terrain has several vertices in one place where its sides differ, and an edge cut on one side alone would leave a crack.
    const spots = new Map(), spot = [], spotOf = (i) => (spot[i] ??= (() => { const key = V[i][0] * 4294967296 + V[i][1] * 65536 + V[i][2]; if (!spots.has(key)) spots.set(key, spots.size); return spots.get(key) })())
    const pair = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a), cut = new Set(), middles = new Map(), apart = (a, b) => Math.hypot(W[a][0] - W[b][0], W[a][1] - W[b][1], W[a][2] - W[b][2])

    /** What triangle `v` wears: null for no stones, else `{ to }`, its corners' places on one road's, and `split` if they do not serve all of it. */
    const judge = (v) => {
      const [A, B, C] = v.map((i) => W[i]), xs = [A[0], B[0], C[0]], zs = [A[2], B[2], C[2]]
      if (!lines.touches(Math.min(...xs) - PAINTED, Math.min(...zs) - PAINTED, Math.max(...xs) + PAINTED, Math.max(...zs) + PAINTED)) return null
      const longest = Math.max(apart(v[0], v[1]), apart(v[1], v[2]), apart(v[2], v[0])), m = Math.max(2, Math.min(40, Math.ceil(longest / 0.6))), seen = [], votes = new Map()
      for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) {
        const a = i / m, b = j / m, c = 1 - a - b, x = A[0] * a + B[0] * b + C[0] * c, y = A[1] * a + B[1] * b + C[1] * c, z = A[2] * a + B[2] * b + C[2] * c, o = lines.nearest(x, y, z, PAINTED)
        if (!o) continue
        const key = o.road < 0 ? -1 - o.i : o.road, mid = (a - 1 / 3) ** 2 + (b - 1 / 3) ** 2
        seen.push({ a, b, c, x, z, o, key })
        const at = votes.get(key); if (!at) votes.set(key, { n: 1, mid, o }); else { at.n++; if (mid < at.mid) { at.mid = mid; at.o = o } }
      }
      if (!seen.length) return null
      const [key, { o }] = [...votes].sort((p, q) => q[1].n - p[1].n)[0], reach = longest * 1.6 + 3, corners = [A, B, C].map((p) => place(o, p[0], p[2], reach)), to = corners.map((c) => c.to)
      let split = votes.size > 1
      const off = OFF[t.l], finer = o.finer
      for (const s of seen) {
        if (split) break
        if (s.key !== key) continue
        const is = place(o, s.x, s.z, reach).to, got = is.map((_, k) => to[0][k] * s.a + to[1][k] * s.b + to[2][k] * s.c)
        split = Math.abs(is[0] - got[0]) > off || Math.abs(is[1] - got[1]) > off || Math.abs(is[2] - got[2]) > off * finer || (Math.max(is[3], got[3]) > 0 && Math.abs(is[3] - got[3]) > off * finer)
      }
      return { o, to, split: split && longest > LEAST[t.l] / finer, reach }
    }
    let todo = []
    const done = []
    for (let i = t.is[1]; i < t.is[2]; i += 3) { const v = [ri[i], ri[i + 1], ri[i + 2]]; todo.push({ v, wears: judge(v), was: (i - t.is[1]) / 3 }) }
    while (todo.length) {
      // The longest edge of a triangle that needs it is cut at its middle, and whatever shares that edge with it, so no gap opens.
      for (const { v, wears } of todo) if (wears?.split) {
        const e = [0, 1, 2].map((q) => [v[q], v[(q + 1) % 3]]).sort((p, q) => apart(...q) - apart(...p))[0]
        cut.add(pair(spotOf(e[0]), spotOf(e[1])))
      }
      const middle = (a, b) => {
        if (!cut.has(pair(spotOf(a), spotOf(b)))) return -1
        const key = pair(a, b)
        if (!middles.has(key)) middles.set(key, add(V[a].map((c, k) => (k === 15 ? c : Math.round((c + V[b][k]) / 2)))))
        return middles.get(key)
      }
      const next = []
      let any = false
      for (const T of todo) {
        const { v } = T, m = [0, 1, 2].map((q) => middle(v[q], v[(q + 1) % 3])), cuts = m.filter((c) => c >= 0).length
        if (!cuts) { next.push(T); continue }
        any = true
        const put = (...u) => next.push({ v: u, wears: judge(u) })
        if (cuts === 3) { put(v[0], m[0], m[2]); put(m[0], v[1], m[1]); put(m[2], m[1], v[2]); put(m[0], m[1], m[2]); continue }
        // Turned so that with one cut it is the first edge's, and with two the last edge is whole.
        const r = cuts === 1 ? m.findIndex((c) => c >= 0) : (m.findIndex((c) => c < 0) + 1) % 3, [a, b, c] = [v[r], v[(r + 1) % 3], v[(r + 2) % 3]], p = m[r], q = m[(r + 1) % 3]
        if (cuts === 1) { put(a, p, c); put(p, b, c) } else { put(p, b, q); put(a, p, q); put(a, q, c) }
      }
      todo = next
      if (!any) { done.push(...todo); break }
    }
    if (!done.some((T) => T.wears)) return null

    // Each vertex once for each place it has on the stones; a tile's own vertices, which have none, are kept as they are.
    const out = [], ids = new Map(), ground = [], drops = new Set(Array.from({ length: (t.is[2] - t.is[1]) / 3 }, (_, i) => i))
    const vertex = (v, on) => { if (v < n && on === NONE) return v; const key = `${v},${on}`; if (!ids.has(key)) { ids.set(key, n + out.length); out.push([v, on]) } return ids.get(key) }
    let laid = 0
    const flat = done.filter((T) => T.wears && stretch(T.v.map((i) => W[i]), T.wears.to) > SMEAR), square = flat.length
    patches(flat, W, place)
    for (const { v, wears, was } of done) {
      if (!wears) { if (was === undefined) for (const i of v) ground.push(vertex(i, NONE)); else drops.delete(was); continue }
      laid++
      // Whole repeats are taken off, to keep the numbers small.
      const less = [0, 1].map((k) => Math.round((wears.to[0][k] + wears.to[1][k] + wears.to[2][k]) / 3 / REPEAT) * REPEAT)
      v.forEach((i, q) => ground.push(vertex(i, wears.to[q].map((c, k) => { const whole = Math.round((c - (less[k] ?? 0)) * UNIT[k]); if (k < 2 && Math.abs(whole) > 32767) throw new Error('roads: a place on the stones is too far along'); return Math.max(-32768, Math.min(32767, whole)) }))))
    }
    const extra = out.length
    if (n + extra > 65535) throw new Error(`roads: a tile of ${n + extra} vertices`)
    const bytes = new Uint8Array(Math.ceil((extra * (20 + ON * 2) + (drops.size + ground.length) * 2) / 4) * 4), b = bytes.buffer, pos = new Uint16Array(b, 0, extra * 4), nor = new Int8Array(b, extra * 8, extra * 4), col = new Uint8Array(b, extra * 12, extra * 4), aux = new Uint8Array(b, extra * 16, extra * 4), on = new Int16Array(b, extra * 20, extra * ON)
    out.forEach(([v, place], i) => { const p = V[v]; pos.set(p.slice(0, 4), i * 4); nor.set(p.slice(4, 8), i * 4); col.set(p.slice(8, 12), i * 4); aux.set(p.slice(12, 16), i * 4); on.set(place, i * ON) })
    new Uint16Array(b, extra * (20 + ON * 2)).set([...drops, ...ground])
    return { more: ground.length / 3 - drops.size, extra, drops: drops.size, bytes, laid, square }
  }
}

/** How far the stones at corners `to` of the triangle P are stretched or squeezed, whichever is more: 1 is not at all. */
export function stretch(P, to) {
  const e = P[1].map((v, k) => v - P[0][k]), f = P[2].map((v, k) => v - P[0][k]), long = Math.hypot(...e), x = e.reduce((s, v, k) => s + v * f[k], 0) / long, y = Math.sqrt(Math.max(0, f.reduce((s, v) => s + v * v, 0) - x * x))
  if (long < 1e-4 || y < 1e-4) return 1
  const [a, c] = [0, 1].map((k) => (to[1][k] - to[0][k]) / long), [b, d] = [0, 1].map((k, i) => (to[2][k] - to[0][k] - [a, c][i] * x) / y)
  const s = a * a + b * b + c * c + d * d, det = Math.abs(a * d - b * c), most = Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2)
  return Math.max(most, most / Math.max(det, 1e-9))
}

/** Lays the stones of `flat`'s triangles as seen from above, turned as their road runs: one piece for those that touch, so no stone is cut within it. `W` is every vertex's place. */
function patches(flat, W, place) {
  const by = new Map(), left = new Set(flat), middle = (T) => [0, 2].map((k) => (W[T.v[0]][k] + W[T.v[1]][k] + W[T.v[2]][k]) / 3), key = (T, i) => `${W[i]},${T.wears.o.road},${T.wears.o.road < 0 ? T.wears.o.i : 0}`
  for (const T of flat) for (const i of T.v) { const k = key(T, i); if (by.has(k)) by.get(k).push(T); else by.set(k, [T]) }
  for (const seed of flat) {
    if (!left.delete(seed)) continue
    const [x, z] = middle(seed), { to: at, way: [u, v] } = place(seed.wears.o, x, z, seed.wears.reach), piece = [seed]
    for (const T of piece) for (const i of T.v) for (const O of by.get(key(T, i))) if (left.has(O) && Math.hypot(middle(O)[0] - x, middle(O)[1] - z) < PATCH) { left.delete(O); piece.push(O) }
    for (const T of piece) T.wears.to = T.wears.to.map((c, q) => { const a = W[T.v[q]][0] - x, b = W[T.v[q]][2] - z; return [at[0] + a * u + b * v, at[1] + a * v - b * u, c[2], c[3]] })
  }
}
