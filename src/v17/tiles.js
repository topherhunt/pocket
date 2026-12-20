// Decimation of v17's mesh into tiles, and their packing (design/pocket/23-terrain-v17.md, The pack). Three-free.
import { MeshoptSimplifier as Simplify } from 'meshoptimizer'
import { clamp } from '../v16/noise.js'
import { RES } from './relief.js'

export const LEVELS = [{ size: 32, err: 0.2, near: 0 }, { size: 64, err: 0.4, near: 24, cap: 2400 }, { size: 128, err: 0.8, near: 48, cap: 2400 }, { size: 256, err: 2, near: 128, cap: 2200 }, { size: 512, err: 4, near: 320 }, { size: 1024, err: 7, near: 800 }]
export const ROCK = 0.3 // the error (m) of the nearest level's walls, whose lips and feet stay as its floors have them
export const CAPS = [1.3, 1.6, 2, 2.5] // a coarser tile that holds over its level's `cap` of triangles is let go by this many times its error to get there
export const HEAVY = { size: 64, cap: 4500, errs: [0.4, 0.5, 0.65, 0.8, 1] } // the most triangles a square of `size` metres should hold of the finest level, and the errors (m) its walls are let go by to get there
export const FINE = 0.05 // the error (m) the sector's chunks may lose before they are joined
const SHORE = [0.6, 3] // the waterline is held by the height within this of the sea (m), so many times over
const CREASE = Math.cos((38 * Math.PI) / 180) // faces that meet more sharply than this are shaded apart
const FLAT = 0.8 // a face this level (the normal's y) lying on the plan's floor is a floor
const LIP = 0.3 // a step lower than this (m) between two floors is coloured and lit as floor, where bare rock would be a dark sliver
const CUT = 4 // how deep (m) the skirt hangs where the sector's own mesh ends
export const SUNK = -12 // the seabed below this (m) is the viewer's one plane
export const ready = Simplify.ready

/** The mesh { pos, idx } within `err` metres, with fewer triangles. lock: its outer edge stays as it is, to be joined to its neighbour's. fixed: 1 on each vertex that stays. */
export function decimate(m, err, lock, fixed = null) {
  // Vertices at one point are made one first: meshoptimizer takes them for one, and would drop the face between two of them and leave a hole.
  const n = m.pos.length / 3, P = m.pos, one = same(P), a = new Float32Array(n), I = []
  for (let v = 0; v < n; v++) a[v] = clamp(P[v * 3 + 1], -SHORE[0], SHORE[0])
  for (let t = 0; t < m.idx.length; t += 3) { const [i, j, k] = [one[m.idx[t]], one[m.idx[t + 1]], one[m.idx[t + 2]]]; if (i !== j && j !== k && k !== i) I.push(i, j, k) }
  if (fixed) { fixed = fixed.slice(); for (let v = 0; v < n; v++) if (fixed[v]) fixed[one[v]] = 1 }
  const from = Uint32Array.from(I), [idx] = Simplify.simplifyWithAttributes(from, P, 3, a, 1, [SHORE[1]], fixed, 0, err, lock ? ['ErrorAbsolute', 'LockBorder'] : ['ErrorAbsolute'])
  const rim = ends(from, n), open = ends(idx, n)
  for (let v = 0; v < n; v++) if (open[v] && !rim[v]) throw new Error(`v17 tiles: simplifying tore the mesh at ${P.slice(v * 3, v * 3 + 3)}`)
  return compact(P, idx)
}
/** For each vertex, the first at its very point. */
function same(P) {
  const seen = new Map(), b = new Int32Array(P.buffer, P.byteOffset, P.length), id = new Int32Array(P.length / 3)
  for (let v = 0; v < id.length; v++) { const key = `${b[v * 3]},${b[v * 3 + 1]},${b[v * 3 + 2]}`; let o = seen.get(key); if (o === undefined) { o = v; seen.set(key, v) } id[v] = o }
  return id
}
/** Nonzero on each vertex some edge of which has a face on one side only: a sum over its edges that cancels where every edge runs both ways. */
function ends(idx, n) {
  const sum = new Int32Array(n), mark = (v) => Math.imul(v + 1, 0x9e3779b1) ^ Math.imul(v + 7, 0x85ebca6b) >>> 13
  for (let i = 0; i < idx.length; i++) { const a = idx[i], b = idx[i % 3 === 2 ? i - 2 : i + 1]; sum[a] += mark(b); sum[b] -= mark(a) }
  return sum
}

/** 1 on each vertex of a face a body stands on or may slide down: the normal's y over 0.64. */
export function floors({ pos, idx }) {
  const on = new Uint8Array(pos.length / 3)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], ny = uz * vx - ux * vz
    if (ny > 0.64 * Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx)) on[idx[t]] = on[idx[t + 1]] = on[idx[t + 2]] = 1
  }
  return on
}

/** The mesh { pos, idx } with its heaviest tiles of `size` metres let go by a little more at a time, until none holds over `cap` triangles or the errors (m) are spent. keep: the vertices that stay. */
export function lighten(m, size, cap, errs, keep = (m) => new Uint8Array(m.pos.length / 3)) {
  const at = (P, I, t) => { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]; return Math.floor((P[a] + P[b] + P[c]) / 3 / size) * 65536 + Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / size) }
  for (const err of errs) {
    const { pos, idx } = m, n = new Map()
    for (let t = 0; t < idx.length; t += 3) { const k = at(pos, idx, t); n.set(k, (n.get(k) ?? 0) + 1) }
    if (Math.max(...n.values()) <= cap) break
    const fixed = keep(m)
    for (let t = 0; t < idx.length; t += 3) if (n.get(at(pos, idx, t)) <= cap) fixed[idx[t]] = fixed[idx[t + 1]] = fixed[idx[t + 2]] = 1
    m = decimate(m, err, false, fixed)
  }
  return m
}

function compact(pos, idx) {
  const to = new Int32Array(pos.length / 3).fill(-1), P = [], I = new Uint32Array(idx.length)
  for (let i = 0; i < idx.length; i++) { const v = idx[i]; if (to[v] < 0) { to[v] = P.length / 3; P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]) } I[i] = to[v] }
  return { pos: new Float32Array(P), idx: I }
}

/** Several meshes as one, joined where their vertices are the same. */
export function weld(list) {
  const seen = new Map(), P = [], I = [], f = new Float32Array(3), b = new Int32Array(f.buffer)
  for (const m of list) {
    const to = new Int32Array(m.pos.length / 3)
    for (let v = 0; v < to.length; v++) {
      f[0] = m.pos[v * 3]; f[1] = m.pos[v * 3 + 1]; f[2] = m.pos[v * 3 + 2]
      const key = `${b[0]},${b[1]},${b[2]}`
      let o = seen.get(key)
      if (o === undefined) { o = P.length / 3; seen.set(key, o); P.push(f[0], f[1], f[2]) }
      to[v] = o
    }
    for (const i of m.idx) I.push(to[i])
  }
  return { pos: new Float32Array(P), idx: Uint32Array.from(I) }
}

/** The mesh without the triangles drop(x, y, z) is true of at their middle. */
export function trim(m, drop) {
  const I = []
  for (let t = 0; t < m.idx.length; t += 3) { const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3, P = m.pos; if (!drop((P[a] + P[b] + P[c]) / 3, Math.max(P[a + 1], P[b + 1], P[c + 1]), (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) I.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]) }
  return compact(m.pos, Uint32Array.from(I))
}

/** The mesh without its loose pieces: bodies closed on themselves, which hang in the air or lie buried, and open scraps under `least` m2. */
export function settle(m, least) {
  const T = m.idx.length / 3, root = Int32Array.from({ length: m.pos.length / 3 }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }, P = m.pos, n = root.length
  const edges = new Map()
  for (let i = 0; i < m.idx.length; i++) { const a = m.idx[i], b = m.idx[i % 3 === 2 ? i - 2 : i + 1], k = a < b ? a * n + b : b * n + a; root[find(a)] = find(b); if (edges.has(k)) edges.delete(k); else edges.set(k, a) }
  const open = new Set([...edges.values()].map(find)), area = new Float64Array(n), I = []
  for (let t = 0; t < T; t++) { const [a, b, c] = [m.idx[t * 3] * 3, m.idx[t * 3 + 1] * 3, m.idx[t * 3 + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; area[find(a / 3)] += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2 }
  for (let i = 0; i < m.idx.length; i++) { const r = find(m.idx[i]); if (open.has(r) && area[r] >= least) I.push(m.idx[i]) }
  return compact(P, Uint32Array.from(I))
}

/** Marks as floor (2: a lip, shaded as one with the floors it touches) each face near the plan's ground that climbs under LIP and has floor across two of its sides. area: twice each face's own. */
function lips({ pos, idx }, floor, near, fn, area) {
  const T = floor.length, n = pos.length / 3, half = new Map(), todo = [], side = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2])
  for (let t = 0; t < T; t++) {
    for (let q = 0; q < 3; q++) half.set(idx[t * 3 + q] * n + idx[t * 3 + ((q + 1) % 3)], t)
    const [a, b, c] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
    if (near[t] && !floor[t] && fn[t * 3 + 1] > 0 && (area[t] / Math.max(side(a, b), side(b, c), side(c, a))) * Math.sqrt(1 - fn[t * 3 + 1] ** 2) < LIP) todo.push(t)
  }
  for (let more = true; more; ) {
    more = false
    for (const t of todo) if (!floor[t] && [0, 1, 2].filter((q) => floor[half.get(idx[t * 3 + ((q + 1) % 3)] * n + idx[t * 3 + q])]).length > 1) { floor[t] = 2; more = true }
  }
}

/** The mesh with its normals, creased where faces meet sharply: { pos, nor, geo, fl, idx }. geo: the mesh's own vertex under each; fl: 1 on a floor, which lies level on the plan's ground D. */
export function shade(m, err, D) {
  const T = m.idx.length / 3, pos = m.pos, nv = pos.length / 3, fn = new Float32Array(T * 3), area = new Float32Array(T), floor = new Uint8Array(T), near = new Uint8Array(T), at = new Int32Array(nv + 1), corner = new Int32Array(T * 3)
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [m.idx[t * 3] * 3, m.idx[t * 3 + 1] * 3, m.idx[t * 3 + 2] * 3], ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz) || 1
    fn[t * 3] = nx / len; fn[t * 3 + 1] = ny / len; fn[t * 3 + 2] = nz / len; area[t] = len
    if (D) { const k = Math.round(((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - D.z0) / RES) * D.w + Math.round(((pos[a] + pos[b] + pos[c]) / 3 - D.x0) / RES); near[t] = Math.abs((pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - D.y[k]) < err + 0.45 ? 1 : 0; floor[t] = near[t] && ny / len > FLAT ? 1 : 0 }
    for (let q = 0; q < 3; q++) at[m.idx[t * 3 + q] + 1]++
  }
  if (D) lips(m, floor, near, fn, area)
  for (let v = 0; v < nv; v++) at[v + 1] += at[v]
  const fill = at.slice(), P = [], N = [], geo = [], fl = [], idx = new Uint32Array(T * 3), made = new Map()
  for (let i = 0; i < T * 3; i++) corner[fill[m.idx[i]]++] = Math.floor(i / 3)
  // Each corner takes the mean normal of the faces that meet smoothly there; corners alike share a vertex.
  for (let t = 0; t < T; t++) for (let q = 0; q < 3; q++) {
    const v = m.idx[t * 3 + q], on = floor[t] ? 1 : 0
    let nx = 0, ny = 0, nz = 0
    for (let p = at[v]; p < at[v + 1]; p++) { const f = corner[p]; if (!floor[f] !== !floor[t] || (floor[f] < 2 && floor[t] < 2 && fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2] < CREASE)) continue; nx += fn[f * 3] * area[f]; ny += fn[f * 3 + 1] * area[f]; nz += fn[f * 3 + 2] * area[f] }
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len; ny /= len; nz /= len
    const key = (((v * 64 + Math.round(nx * 31) + 31) * 64 + Math.round(ny * 31) + 31) * 64 + Math.round(nz * 31) + 31) * 2 + on
    let o = made.get(key)
    if (o === undefined) { o = geo.length; made.set(key, o); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N.push(nx, ny, nz); geo.push(v); fl.push(on) }
    idx[t * 3 + q] = o
  }
  return { pos: P, nor: N, geo, fl, idx }
}

/** A shaded mesh cut along the lines of a grid of `s` metres from x0, z0: a list of tiles { x, z, pos, nor, geo, fl, idx }. Neighbours cut a shared edge at the same point, so no crack opens between them. */
export function cut(m, s, x0, z0) {
  const { pos, nor, geo, fl } = m, made = new Map(), points = new Map()
  let next = 0
  for (const g of geo) if (g >= next) next = g + 1
  const mid = (a, b, line, ax) => {
    if (geo[a] > geo[b]) [a, b] = [b, a]
    const key = `${a},${b},${line}`
    let o = made.get(key)
    if (o !== undefined) return o
    const t = (line - pos[a * 3 + ax]) / (pos[b * 3 + ax] - pos[a * 3 + ax]), g = `${geo[a]},${geo[b]},${line}`
    o = geo.length; made.set(key, o)
    for (let q = 0; q < 3; q++) pos.push(q === ax ? line : pos[a * 3 + q] + (pos[b * 3 + q] - pos[a * 3 + q]) * t)
    const n = [0, 1, 2].map((q) => nor[a * 3 + q] + (nor[b * 3 + q] - nor[a * 3 + q]) * t), l = Math.hypot(...n) || 1
    nor.push(n[0] / l, n[1] / l, n[2] / l); fl.push(fl[a])
    if (!points.has(g)) points.set(g, next++)
    geo.push(points.get(g))
    return o
  }
  const halve = (list, ax, o0) => {
    const out = []
    for (const poly of list) {
      let rest = poly
      for (;;) {
        let lo = Infinity, hi = -Infinity
        for (const v of rest) { const c = pos[v * 3 + ax]; if (c < lo) lo = c; if (c > hi) hi = c }
        const line = o0 + (Math.floor((lo - o0) / s + 1e-6) + 1) * s
        if (hi <= line + 1e-4) { out.push(rest); break }
        const near = [], far = []
        rest.forEach((v, i) => { const u = rest[(i + 1) % rest.length], c = pos[v * 3 + ax] - line, d = pos[u * 3 + ax] - line; if (c <= 0) near.push(v); if (c >= 0) far.push(v); if (c * d < 0) { const p = mid(v, u, line, ax); near.push(p); far.push(p) } })
        if (near.length > 2) out.push(near)
        rest = far
      }
    }
    return out
  }
  const whole = []
  for (let t = 0; t < m.idx.length; t += 3) whole.push([m.idx[t], m.idx[t + 1], m.idx[t + 2]])
  const tiles = new Map()
  for (const poly of halve(halve(whole, 0, x0), 2, z0)) {
    let cx = 0, cz = 0
    for (const v of poly) { cx += pos[v * 3] / poly.length; cz += pos[v * 3 + 2] / poly.length }
    const x = x0 + Math.floor((cx - x0) / s) * s, z = z0 + Math.floor((cz - z0) / s) * s, key = `${x},${z}`
    let T = tiles.get(key)
    if (!T) { T = { x, z, pos: [], nor: [], geo: [], fl: [], idx: [], to: new Map() }; tiles.set(key, T) }
    const ids = poly.map((v) => { let o = T.to.get(v); if (o === undefined) { o = T.geo.length; T.to.set(v, o); T.pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); T.nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); T.geo.push(geo[v]); T.fl.push(fl[v]) } return o })
    for (let i = 1; i + 1 < ids.length; i++) T.idx.push(ids[0], ids[i], ids[i + 1])
  }
  return [...tiles.values()].map(({ to, ...t }) => t)
}

/** A tile's sides in the order their skirts are packed: the axis each lies across, and whether at its far end. */
export const SIDES = [[0, 0], [2, 0], [0, 1], [2, 1]]

/** A cut tile skirted, painted and packed: { head, data }. hem, fill: how its side skirts hang, and the quads that fill what they leave open (hems.js); none without them. */
export function pack({ x, z, pos: P, nor: N, geo, fl, idx, hem, fill }, { l, s }, paint) {
  // Skirts: into the rock along the tile's own sides, over the cracks between unlike levels, and straight down where the mesh ends.
  const edges = new Map(), from = geo.map((_, v) => v)
  for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) { const a = idx[t + q], b = idx[t + (q + 1) % 3], g = geo[a], h = geo[b], k = g < h ? `${g},${h}` : `${h},${g}`; if (edges.has(k)) edges.set(k, null); else edges.set(k, [a, b]) }
  const on = (v, ax, c) => Math.abs(P[v * 3 + ax] - c) < 1e-3, low = new Map()
  const drop = (v, i, [dx, dy, dz]) => { const key = v * 5 + i; let o = low.get(key); if (o === undefined) { o = from.length; low.set(key, o); from.push(v); P.push(P[v * 3] + dx, P[v * 3 + 1] + dy, P[v * 3 + 2] + dz) } return o }
  // Two sides' skirts, the ground with those where the mesh ends, and the other two sides'. A side's is drawn only beside an unlike level, and a tile is one run of its indices (pick.js).
  const own = geo.length, hung = [[], [], [], [], []], ground = idx
  for (const e of edges.values()) {
    if (!e) continue
    const [a, b] = e, i = SIDES.findIndex(([ax, far]) => { const c = (ax ? z : x) + far * s; return on(a, ax, c) && on(b, ax, c) })
    const [c, d] = e.map((v) => { if (i < 0) return drop(v, 4, [0, -CUT, 0]); const h = hem?.[i].get(v); return h ? drop(v, i, SIDES[i][0] ? [h[0], h[1], 0] : [0, h[1], h[0]]) : v })
    if (c !== a) hung[i < 0 ? 4 : i].push(b, a, c)
    if (d !== b) hung[i < 0 ? 4 : i].push(b, c, d)
  }
  fill?.forEach((quads, i) => {
    if (!quads.length) return
    // A quad is coloured as the nearest vertex of its side, and faces out of the tile.
    const [ax, far] = SIDES[i], c = (ax ? z : x) + far * s, w = 2 - ax, rim = new Set([...edges.values()].flatMap((e) => (e && on(e[0], ax, c) && on(e[1], ax, c) ? e : [])))
    for (const [u, top, low, v, high, deep] of quads) {
      let f = -1, best = Infinity
      for (const e of rim) { const d = Math.hypot(P[e * 3 + w] - u, P[e * 3 + 1] - top); if (d < best) { best = d; f = e } }
      const n = from.length
      for (const [q, y] of [[u, top], [u, low], [v, high], [v, deep]]) { from.push(f); P.push(ax ? q : c, y, ax ? c : q) }
      if ((ax === 2) === !!far) hung[i].push(n, n + 1, n + 2, n + 2, n + 1, n + 3); else hung[i].push(n, n + 2, n + 1, n + 2, n + 3, n + 1)
    }
  })
  const runs = [hung[0], hung[1], ground, hung[4], hung[2], hung[3]], is = []
  idx = []
  for (const r of runs) { is.push(idx.length); for (const i of r) idx.push(i) }
  const n = from.length
  if (n > 65535) throw new Error(`v17 tile ${l} at ${x},${z}: ${n} vertices, more than 16-bit indices reach`)
  let y0 = Infinity, y1 = -Infinity
  for (let v = 0; v < n; v++) { y0 = Math.min(y0, P[v * 3 + 1]); y1 = Math.max(y1, P[v * 3 + 1]) }
  const ni = idx.length, data = new ArrayBuffer(n * 20 + Math.ceil(ni / 2) * 4), pq = new Uint16Array(data, 0, n * 4), nq = new Int8Array(data, n * 8, n * 4), cq = new Uint8Array(data, n * 12, n * 4), aq = new Uint8Array(data, n * 16, n * 4), out = new Float32Array(8), wide = s * 1.25, tall = Math.max(y1 - y0, 0.01)
  for (let v = 0; v < n; v++) {
    const f = from[v]
    pq[v * 4] = clamp(((P[v * 3] - x + s / 8) / wide) * 65535, 0, 65535); pq[v * 4 + 1] = ((P[v * 3 + 1] - y0) / tall) * 65535; pq[v * 4 + 2] = clamp(((P[v * 3 + 2] - z + s / 8) / wide) * 65535, 0, 65535)
    if (v >= own) { pq[v * 4 + 3] = pq[f * 4 + 3]; for (let q = 0; q < 4; q++) { nq[v * 4 + q] = nq[f * 4 + q]; cq[v * 4 + q] = cq[f * 4 + q]; aq[v * 4 + q] = aq[f * 4 + q] } continue }
    paint(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2], out)
    pq[v * 4 + 3] = out[7] * 65535
    for (let q = 0; q < 3; q++) { nq[v * 4 + q] = N[v * 3 + q] * 127; aq[v * 4 + q] = out[4 + q] * 255 }
    for (let q = 0; q < 4; q++) cq[v * 4 + q] = out[q] * 255
    aq[v * 4 + 3] = fl[v] ? 255 : 0
  }
  new Uint16Array(data, n * 20, ni).set(idx)
  return { head: { l, x, z, s, y0: +y0.toFixed(3), y1: +y1.toFixed(3), nv: n, ni, is: is.slice(1) }, data }
}
