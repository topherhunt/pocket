// Draws a sector's mesh onto its neighbours' where they meet, so that both packs show one skin at their border (design/pocket/24-terrain-v18.md, Sector borders). Three-free; simplify.js must be ready().
import { decimate } from './simplify.js'
const FULL = 1.5, FADE = 6 // within FULL metres of the border a point lies on the neighbour's skin; past FADE it stays where it was made
const SEEN = 3, C = 2 // how far (m) a skin is looked for, and the cube it is kept by
const ALIKE = 0.3 // the least cosine between a point's normal and a face it may be drawn onto
const FINE = 0.8 // the longest edge (m) a face by the border keeps, as a large one cannot follow the neighbour's skin
const THIN = [0.15, 0.04] // how far (m) the faces split for it may leave their shape again, to be fewer: past FULL, and within it, where the two skins lie on each other
const DRAWS = 6, EVEN = 12 // rounds of drawing, and how often a point's move is evened out with its neighbours' in the first; none in the last
const TURN = 0.2 // the least cosine between a face as made and as drawn
const STEP = 0.2 // how much more of its move a point may make than one beside it that is held back
const TRIES = 8 // how often a point whose faces turn over is moved half as far, before it is left

const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
/** The point of triangle a, b, c nearest p (Ericson). */
function closest(p, [a, b, c]) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap), at = (v, w) => [0, 1, 2].map((i) => a[i] + ab[i] * v + ac[i] * w)
  if (d1 <= 0 && d2 <= 0) return at(0, 0)
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return at(1, 0)
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0)
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return at(0, 1)
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6))
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 >= d3 && d5 >= d6) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return at(1 - w, w) }
  const n = 1 / (va + vb + vc); return at(vb * n, vc * n)
}
/** A triangle's normal, and its area last. */
const normal = (q) => { const u = sub(q[1], q[0]), v = sub(q[2], q[0]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n); return [n[0] / (l || 1), n[1] / (l || 1), n[2] / (l || 1), l / 2] }
const at = (P, v) => `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`
const corners = (P, I, i) => [0, 1, 2].map((c) => [0, 1, 2].map((d) => P[I[i + c] * 3 + d]))

/** The mesh with every edge over FINE split in half, round after round, in the faces near(x, z) holds for; faces beside them are split along, so that none opens. */
function refine(mesh, near) {
  let { pos, idx } = mesh
  for (let r = 0; r < 6; r++) {
    const P = Array.from(pos), I = [], n = P.length / 3, mid = new Map(), long = new Set(), key = (a, b) => (a < b ? a * n + b : b * n + a)
    for (let i = 0; i < idx.length; i += 3) {
      const q = corners(pos, idx, i)
      if (q.some((p) => near(p[0], p[2]))) for (let c = 0; c < 3; c++) if (Math.hypot(...sub(q[c], q[(c + 1) % 3])) > FINE) long.add(key(idx[i + c], idx[i + (c + 1) % 3]))
    }
    if (!long.size) break
    const half = (a, b) => { const k = key(a, b); if (!long.has(k)) return -1; let m = mid.get(k); if (m === undefined) { m = P.length / 3; for (let d = 0; d < 3; d++) P.push((pos[a * 3 + d] + pos[b * 3 + d]) / 2); mid.set(k, m) } return m }
    for (let i = 0; i < idx.length; i += 3) {
      let [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]], x = half(a, b), y = half(b, c), z = half(c, a)
      const k = (x >= 0) + (y >= 0) + (z >= 0)
      if (!k) { I.push(a, b, c); continue }
      if (k === 3) { I.push(a, x, z, x, b, y, z, y, c, x, y, z); continue }
      while (k === 1 ? x < 0 : z >= 0) [a, b, c, x, y, z] = [b, c, a, y, z, x]
      if (k === 1) I.push(a, x, c, x, b, c); else I.push(x, b, y, a, x, y, a, y, c)
    }
    pos = Float32Array.from(P); idx = Uint32Array.from(I)
  }
  mesh.pos = pos; mesh.idx = idx
}
/** meshes: { pos, idx } each, which are given finer faces by the border and have their points moved; s: their sector; others: [[t, mesh]] the finished finest meshes of the neighbours it gives way to; spare: [x, z, r] places within r metres of which nothing is moved, and all of it again 4 m past that. Returns { moved, far: the farthest (m), held: the points kept back as a face would turn over }. */
export function zip(meshes, s, others, world, spare = []) {
  const free = (x, z) => spare.reduce((m, [a, b, r]) => Math.min(m, Math.max(0, (Math.hypot(x - a, z - b) - r) / 4)), 1)
  const drawn = meshes.map(() => new Set()), laid = meshes.map(() => new Set()) // the points within FADE of a border, and within FULL
  const memo = new Map(), sec = (i, j) => { const k = i * 100003 + j; let v = memo.get(k); if (v === undefined) memo.set(k, v = world.sectorAt(i / 2, j / 2)); return v }, tally = { moved: 0, far: 0, held: 0 }
  for (const [t, skin] of others) {
    const near = new Map(), by = (x, z) => { const i = Math.floor(x / 8), j = Math.floor(z / 8), k = i * 100003 + j; let v = near.get(k); if (v === undefined) { const on = new Set(); for (let q = -2; q <= 3; q++) for (let p = -2; p <= 3; p++) on.add(sec((i + p) * 16, (j + q) * 16)); near.set(k, v = on.has(s) && on.has(t)) } return v }
    /** How far x, z is from the border of s and t, Infinity past FADE. */
    const edge = (x, z) => { const i = Math.round(x * 2), j = Math.round(z * 2), at = sec(i, j), r = FADE * 2; let best = Infinity; if (at !== s && at !== t) return best; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const d = Math.hypot(u, v) / 2; if (d < best && d < FADE && sec(i + u, j + v) === (at === s ? t : s)) best = d } return best }
    const T = [], N = [], H = new Map(), key = (i, j, k) => (i + 4096) * 67108864 + (j + 512) * 8192 + k + 4096
    for (let i = 0; i < skin.idx.length; i += 3) {
      const q = corners(skin.pos, skin.idx, i)
      if (!by((q[0][0] + q[1][0] + q[2][0]) / 3, (q[0][2] + q[1][2] + q[2][2]) / 3)) continue
      const lo = [0, 1, 2].map((d) => Math.floor(Math.min(q[0][d], q[1][d], q[2][d]) / C)), hi = [0, 1, 2].map((d) => Math.floor(Math.max(q[0][d], q[1][d], q[2][d]) / C))
      for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let c = lo[2]; c <= hi[2]; c++) { const k = key(a, b, c), l = H.get(k); if (l) l.push(T.length); else H.set(k, [T.length]) }
      T.push(q); N.push(normal(q))
    }
    const onto = (p, n) => {
      const c = p.map((v) => Math.floor(v / C)); let best = null, m = SEEN
      for (let r = 0; r <= Math.ceil(SEEN / C); r++) { for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) === r) for (const f of H.get(key(c[0] + i, c[1] + j, c[2] + k)) ?? []) { if (dot(n, N[f]) < ALIKE) continue; const q = closest(p, T[f]), d = Math.hypot(...sub(p, q)); if (d < m) { m = d; best = q } } if (m <= r * C) break }
      return best
    }
    for (const [m, mesh] of meshes.entries()) {
      refine(mesh, (x, z) => by(x, z) && edge(x, z) < FADE)
      const { pos: P, idx: I } = mesh, was = P.slice(), share = new Map(), to = new Map(), beside = new Map(), full = new Set()
      const lay = () => { const turn = new Float32Array(P.length); for (let i = 0; i < I.length; i += 3) if (share.has(I[i]) || share.has(I[i + 1]) || share.has(I[i + 2])) { const n = normal(corners(P, I, i)); for (let c = 0; c < 3; c++) for (let d = 0; d < 3; d++) turn[I[i + c] * 3 + d] += n[d] * n[3] } return turn }
      for (let v = 0; v * 3 < P.length; v++) if (by(was[v * 3], was[v * 3 + 2])) { const d = edge(was[v * 3], was[v * 3 + 2]); if (d < FADE) { if (d <= FULL) full.add(v); share.set(v, (d <= FULL ? 1 : (FADE - d) / (FADE - FULL)) * free(was[v * 3], was[v * 3 + 2])); to.set(v, [0, 0, 0]); beside.set(v, new Set()) } }
      for (let i = 0; i < I.length; i++) { const v = I[i], u = I[i % 3 === 2 ? i - 2 : i + 1]; if (beside.has(v) && beside.has(u)) { beside.get(v).add(u); beside.get(u).add(v) } }
      const put = (v, w = share.get(v)) => { const m = to.get(v); for (let d = 0; d < 3; d++) P[v * 3 + d] = was[v * 3 + d] + w * m[d] }
      // Each point goes toward the skin with those beside it: left to itself, one would land on another fold than the next, and the wall would crumple.
      for (let r = 0; r < DRAWS; r++) {
        const turn = lay(), sure = new Set()
        for (const v of to.keys()) {
          const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], n = [turn[v * 3], turn[v * 3 + 1], turn[v * 3 + 2]], l = Math.hypot(...n), q = l ? onto(p, n.map((c) => c / l)) : null
          if (q) { to.set(v, [0, 1, 2].map((d) => q[d] - was[v * 3 + d])); sure.add(v) }
        }
        for (let e = Math.round(EVEN * (1 - r / (DRAWS - 1))); e > 0; e--) {
          const next = new Map()
          for (const [v, near] of beside) { const m = sure.has(v) ? to.get(v).slice() : [0, 0, 0]; let k = sure.has(v) ? 1 : 0; for (const u of near) { const o = to.get(u); for (let d = 0; d < 3; d++) m[d] += o[d]; k++ } next.set(v, k ? m.map((c) => c / k) : m) }
          for (const [v, m] of next) to.set(v, m)
          for (const v of to.keys()) sure.add(v)
        }
        for (const v of to.keys()) put(v, r + 1 < DRAWS ? 1 : share.get(v))
      }
      const back = new Set()
      for (let r = 0; r <= TRIES; r++) {
        const bad = new Set()
        for (let i = 0; i < I.length; i += 3) if (share.has(I[i]) || share.has(I[i + 1]) || share.has(I[i + 2])) { const o = normal(corners(was, I, i)), n = normal(corners(P, I, i)); if (dot(o, n) < TURN || n[3] < o[3] * 0.02) for (let c = 0; c < 3; c++) if (share.get(I[i + c]) > 0) bad.add(I[i + c]) }
        if (!bad.size) break
        for (const v of bad) { share.set(v, r + 1 < TRIES ? share.get(v) / 2 : 0); back.add(v) }
        // Those round a point held back are held back in part, so that it leaves no spike.
        for (let e = 0; e < 3; e++) for (const v of [...back]) for (const u of beside.get(v)) if (share.get(u) > share.get(v) + STEP) { share.set(u, share.get(v) + STEP); back.add(u) }
        for (const v of back) put(v)
      }
      for (const [v, m] of to) tally.far = Math.max(tally.far, share.get(v) * Math.hypot(...m))
      for (const v of to.keys()) (full.has(v) ? laid : drawn)[m].add(v)
      tally.moved += to.size; tally.held += back.size
    }
  }
  for (const [m, mesh] of meshes.entries()) {
    // Simplifying numbers the points anew but moves none, so each is known by its place.
    const by = (set) => new Set([...set].map((v) => at(mesh.pos, v))), strip = by(laid[m]), rest = by([...drawn[m]].filter((v) => !laid[m].has(v)))
    for (const [i, on] of [rest, strip].entries()) if (on.size) Object.assign(mesh, decimate(mesh, THIN[i], false, Uint8Array.from({ length: mesh.pos.length / 3 }, (_, v) => (on.has(at(mesh.pos, v)) ? 0 : 1))))
  }
  return tally
}
