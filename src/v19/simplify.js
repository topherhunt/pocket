// How v19's mesh loses triangles: joined, trimmed and decimated as one (design/pocket/23-terrain-v17.md, Triangles). Three-free.
import { MeshoptSimplifier as Simplify } from 'meshoptimizer'
import { clamp } from '../v16/noise.js'
import { unfold, sharp } from './folds.js'

export const FIRST = 0.2 // the error (m) of the nearest level
export const ROCK = 0.3 // the error (m) of the nearest level's walls, whose lips and feet stay as its floors have them
export const HEAVY = { cap: 4500, errs: [0.4, 0.5, 0.65, 0.8, 1] } // the most triangles 64 metres square should hold of the finest level, and the errors (m) its walls are let go by to get there
export const FINE = 0.05 // the error (m) the sector's chunks may lose before they are joined
const UNFOLD = { err: 2.5, rounds: 3 } // how far a fold's corner may move, in errors of the level, and how often the mesh is simplified again round the folds left
const SHORE = [0.6, 3] // the waterline is held by the height within this of the sea (m), so many times over
export const SUNK = -12 // the seabed below this (m) is the viewer's one plane
export const ready = Simplify.ready

/** The mesh { pos, idx } within `err` metres, with fewer triangles. lock: its outer edge stays as it is, to be joined to its neighbour's. fixed: 1 on each vertex that stays. own: 1 on the ends of the folds it may keep, else those it has. */
export function decimate(m, err, lock, fixed = null, own = null) {
  // Vertices at one point are made one first: meshoptimizer takes them for one, and would drop the face between two of them and leave a hole.
  const n = m.pos.length / 3, P = m.pos, one = same(P), a = new Float32Array(n), I = []
  for (let v = 0; v < n; v++) a[v] = clamp(P[v * 3 + 1], -SHORE[0], SHORE[0])
  for (let t = 0; t < m.idx.length; t += 3) { const [i, j, k] = [one[m.idx[t]], one[m.idx[t + 1]], one[m.idx[t + 2]]]; if (i !== j && j !== k && k !== i) I.push(i, j, k) }
  if (fixed) { fixed = fixed.slice(); for (let v = 0; v < n; v++) if (fixed[v]) fixed[one[v]] = 1 }
  else fixed = new Uint8Array(n)
  return compact(P, lock ? fewer(P, Uint32Array.from(I), a, err, true, fixed) : local(P, I, a, err, fixed, own))
}
/** What fewer() gives, worked out on the faces with a point free to go and those round them alone: each piece of them that hangs together by itself, its points and faces in an order of their own, so that what becomes of one place never turns on another. */
function local(P, I, a, err, fixed, own) {
  const n = fixed.length, near = new Uint8Array(n), root = Int32Array.from({ length: n }, (_, v) => v), find = (v) => { while (root[v] !== v) v = root[v] = root[root[v]]; return v }, pieces = new Map(), rest = [], to = new Int32Array(n)
  for (let t = 0; t < I.length; t += 3) if (!fixed[I[t]] || !fixed[I[t + 1]] || !fixed[I[t + 2]]) near[I[t]] = near[I[t + 1]] = near[I[t + 2]] = 1
  const part = (t) => near[I[t]] || near[I[t + 1]] || near[I[t + 2]]
  for (let t = 0; t < I.length; t += 3) if (part(t)) { root[find(I[t])] = find(I[t + 1]); root[find(I[t + 1])] = find(I[t + 2]) }
  for (let t = 0; t < I.length; t += 3) { if (!part(t)) { rest.push(I[t], I[t + 1], I[t + 2]); continue } const r = find(I[t]); (pieces.get(r) ?? pieces.set(r, []).get(r)).push(I[t], I[t + 1], I[t + 2]) }
  for (const piece of pieces.values()) {
    const of = [...new Set(piece)].sort((v, w) => P[v * 3] - P[w * 3] || P[v * 3 + 2] - P[w * 3 + 2] || P[v * 3 + 1] - P[w * 3 + 1]), faces = []
    of.forEach((v, i) => { to[v] = i })
    for (let t = 0; t < piece.length; t += 3) { const f = [to[piece[t]], to[piece[t + 1]], to[piece[t + 2]]], k = f.indexOf(Math.min(...f)); faces.push([f[k], f[(k + 1) % 3], f[(k + 2) % 3]]) }
    faces.sort((f, g) => f[0] - g[0] || f[1] - g[1] || f[2] - g[2])
    const less = fewer(Float32Array.from({ length: of.length * 3 }, (_, i) => P[of[Math.floor(i / 3)] * 3 + (i % 3)]), Uint32Array.from(faces.flat()), Float32Array.from(of, (v) => a[v]), err, false, Uint8Array.from(of, (v) => fixed[v]), own && Uint8Array.from(of, (v) => own[v]))
    for (const v of less) rest.push(of[v])
  }
  return Uint32Array.from(rest)
}
/** The faces `from` of points P within `err` metres, with fewer of them. a: an attribute held with the shape. */
function fewer(P, from, a, err, lock, fixed, own = null) {
  const n = P.length / 3
  own ??= sharp(P, from)
  let idx
  for (let i = 0; ; i++) {
    const [less] = Simplify.simplifyWithAttributes(from, P, 3, a, 1, [SHORE[1]], fixed, 0, err, lock ? ['ErrorAbsolute', 'LockBorder'] : ['ErrorAbsolute']), flat = unfold(P, less, UNFOLD.err * err, fixed, own), { left } = flat
    idx = flat.idx
    if (!left.length || i === UNFOLD.rounds) break
    // What can't be drawn in is simplified again with the faces at its corners kept.
    const at = new Uint8Array(n)
    for (const v of left) at[v] = 1
    for (let t = 0; t < from.length; t += 3) if (at[from[t]] || at[from[t + 1]] || at[from[t + 2]]) fixed[from[t]] = fixed[from[t + 1]] = fixed[from[t + 2]] = 1
  }
  const rim = ends(from, n), open = ends(idx, n)
  for (let v = 0; v < n; v++) if (open[v] && !rim[v]) throw new Error(`v19 tiles: simplifying tore the mesh at ${P.slice(v * 3, v * 3 + 3)}`)
  return idx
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

/** The mesh { pos, idx } with its heaviest tiles of `size` metres (0: the whole of it is one) let go by a little more at a time, until none holds over `cap` triangles or the errors (m) are spent. keep: the vertices that stay. */
export function lighten(m, size, cap, errs, keep = (m) => new Uint8Array(m.pos.length / 3)) {
  const at = (P, I, t) => { if (!size) return 0; const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]; return Math.floor((P[a] + P[b] + P[c]) / 3 / size) * 65536 + Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / size) }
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

/** The mesh of these faces, without the points none of them has. */
export function compact(pos, idx) {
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
