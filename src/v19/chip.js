// Breaks the straight runs of wall left in v19's reduced mesh (design/pocket/23-terrain-v17.md, The mesh mends itself). Three-free.
import { hash2 } from '../v16/noise.js'

const FAINT = [0.35, 0.25]
const DEEP = [[[1.3, 1, 0.8, 0.6, 0.45], 0], [FAINT, 0], [FAINT, 0.6], [FAINT, 1.1]] // how deep (m) a crack goes, the deepest that fits, and how far it rises for each metre into the rock; each row only where none before it fits anywhere on the run. Rising, it leaves the face at a wall's foot as steep as it was, where a level one would lay it down as a ledge
const WIDE = [1.6, 3, 4.5] // how far (m) it runs to each side, where the last would not fit
const SHIFT = [0, 1, -1, 2, -2, 3, -3, 0.5, -0.5, 1.5, -1.5, 2.5, -2.5] // how far (m) along the straight run it may lie from the middle
const TILT = [0, 0.6, -0.6, 1.1, -1.1] // how far (radians) it leans from square, where a square one would not fit
const FLARE = 1.8 // how far (m) to either side of its line a crack takes the wall's own points along with it, less and less
const APART = 3 // how far (m) it keeps from the others of its round
const SNAP = 0.5 // an edge's end this near (m) the crack's line serves for a new point
const LITTLE = 0.1, SPECK = 0.06 // a face this small (m²) may lie flatter, and one this small may lie anyhow: a larger one is a ledge, and a trap
const BAD = 1 // how far (m) it keeps from where one did harm
const GAP = 0.6 // the least rock or air (m) left past it
const STEEP = 0.68, TURN = 0.2 // the most its faces may look up (the normal's y), and the least of its old direction each keeps
const S = 4 // the search grid's cell (m)
const REACH = 16 // no crack touches, or looks at, a face farther (m) from its run

/**
 * The mesh { pos, idx } with a crack, or a ridge, across each straight run { at, dir }: a line of points square to the run, moved in or out of the wall together. fixed: 1 on each vertex that stays. bad: where no crack may go. tight(x, y, z): whether a point is in a passage a ridge would block; there it goes into the rock alone. may(p, wide): whether one may be made at p that touches nothing farther (m) from it than `wide` and a metre and a half. No face folds over, lies down or meets other rock; a run where nothing fits is left.
 * Returns { mesh, made: the middle of each crack, faint: those of the faint ones }.
 */
export function chip({ pos, idx }, runs, fixed, bad = [], tight = () => false, may = () => true) {
  const [I, rest] = part(pos, idx, runs), P = Array.from(pos), of = Array.from({ length: pos.length / 3 }, () => []), grid = new Map(), done = [], made = [], faint = []
  const key = (x, y, z) => (x + 1024) * 4194304 + (y + 1024) * 2048 + z + 1024, box = (p) => grid.get(key(Math.floor(p[0] / S), Math.floor(p[1] / S), Math.floor(p[2] / S))) ?? []
  const put = (t) => {
    const c = [0, 1, 2].map((q) => [0, 1, 2].map((r) => P[I[t * 3 + r] * 3 + q])), lo = c.map((v) => Math.floor(Math.min(...v) / S)), hi = c.map((v) => Math.floor(Math.max(...v) / S))
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z), l = grid.get(k); if (l) l.push(t); else grid.set(k, [t]) }
  }
  for (let t = 0; t < I.length / 3; t++) { for (let q = 0; q < 3; q++) of[I[t * 3 + q]].push(t); put(t) }
  const at3 = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], by = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  /** A triangle's normal, and twice its area. */
  const normal = (t) => { const a = at3(I[t * 3]), n = by(less(at3(I[t * 3 + 1]), a), less(at3(I[t * 3 + 2]), a)), l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l, l] }
  /** How far along d from o triangle t is met, or null. */
  const meet = (t, o, d) => {
    const a = at3(I[t * 3]), e = less(at3(I[t * 3 + 1]), a), f = less(at3(I[t * 3 + 2]), a), h = by(d, f), det = dot(e, h)
    if (Math.abs(det) < 1e-9) return null
    const s = less(o, a), u = dot(s, h) / det, g = by(s, e), v = dot(d, g) / det
    return u < -0.01 || v < -0.01 || u + v > 1.01 ? null : dot(f, g) / det
  }
  let log = []
  const put3 = (t, tri) => {
    const old = t * 3 < I.length ? I.slice(t * 3, t * 3 + 3) : null
    log.push([t, old])
    if (old) for (const v of old) of[v].splice(of[v].indexOf(t), 1)
    tri.forEach((v, q) => { I[t * 3 + q] = v; of[v].push(t) })
  }
  const undo = (nv) => {
    for (const [t, old] of log.reverse()) { for (let q = 0; q < 3; q++) { const l = of[I[t * 3 + q]]; l.splice(l.indexOf(t), 1) } if (old) old.forEach((v, q) => { I[t * 3 + q] = v; of[v].push(t) }); else I.length = t * 3 }
    P.length = nv * 3; of.length = nv; log = []
  }
  /** A new point on edge a-b, and the triangles on it split in two. */
  const split = (a, b, p) => {
    const v = of.length
    P.push(...p); of.push([])
    for (const t of of[a].filter((u) => of[b].includes(u))) { const tri = I.slice(t * 3, t * 3 + 3); put3(t, tri.map((u) => (u === b ? v : u))); put3(I.length / 3, tri.map((u) => (u === a ? v : u))) }
    return v
  }
  /** One crack through c, on face t, `wide` to each side, as deep as fits of `deep`, rising `lift` for each metre in. */
  const crack = (c, t0, dir, wide, [deep, lift]) => {
    const nv = of.length, off = (v) => dot(less(at3(v), c), dir), line = new Set(), seen = new Set([t0]), todo = [t0]
    // Out from the face over every face the line crosses.
    while (todo.length) {
      const t = todo.pop()
      for (let q = 0; q < 3; q++) {
        const a = I[t * 3 + q], b = I[t * 3 + ((q + 1) % 3)], u = off(a), w = off(b)
        if (a === undefined || u > 0 === w > 0) continue
        const p = at3(a).map((x, r) => x + (u / (u - w)) * (P[b * 3 + r] - x))
        if (Math.hypot(...less(p, c)) > wide) continue
        const near = Math.abs(u) < Math.abs(w) ? a : b
        for (const o of of[a]) if (of[b].includes(o) && !seen.has(o)) { seen.add(o); todo.push(o) }
        if (Math.hypot(...less(at3(near), p)) < SNAP && near < nv && !fixed[near]) { line.add(near); for (const o of of[near]) if (!seen.has(o)) { seen.add(o); todo.push(o) } } else if (Math.min(Math.abs(u), Math.abs(w)) > 0.05) { const v = split(a, b, p); line.add(v); for (const o of of[v]) { seen.add(o); if (!todo.includes(o)) todo.push(o) } }
      }
    }
    // The points beside the line go with it, so a crack is as wide in a fine mesh as in a coarse one.
    const take = new Map([...line].filter((v) => !(v < nv && fixed[v])).map((v) => [v, 1])), next = [...take.keys()]
    while (next.length) for (const t of of[next.pop()]) for (let q = 0; q < 3; q++) {
      const v = I[t * 3 + q]
      if (take.has(v) || (v < nv && fixed[v]) || Math.abs(off(v)) >= FLARE || Math.hypot(...less(at3(v), c)) > wide) continue
      take.set(v, 1 - Math.abs(off(v)) / FLARE); next.push(v)
    }
    const move = [...take.keys()], from = move.map(at3), ring = [...new Set(move.flatMap((v) => of[v]))], before = ring.map(normal)
    const sum = before.reduce((s, m) => [s[0] + m[0] * m[3], s[1] + m[2] * m[3]], [0, 0]), flat = Math.hypot(...sum) || 1, out = [sum[0] / flat, 0, sum[1] / flat], first = hash2(Math.round(c[0] * 4), Math.round(c[2] * 4), Math.round(c[1] * 4)) & 3 ? -1 : 1
    const share = from.map((p, i) => Math.min(1, 1.6 * (1 - Math.hypot(...less(p, c)) / (wide + 0.4))) * take.get(move[i]))
    const room = (p, side, d) => { const r = [out[0] * side, lift, out[2] * side].map((v) => v / Math.hypot(1, lift)), tried = new Set(ring); for (let s = 0; s <= d + 2; s++) for (const u of box(p.map((v, q) => v + r[q] * s))) if (!tried.has(u)) { tried.add(u); const hit = u * 3 < I.length ? meet(u, p, r) : null; if (hit !== null && hit > 0 && hit < d + GAP) return false } return true }
    if (move.length) for (const side of lift || from.some((p) => tight(...p)) ? [-1] : [first, -first]) for (const d of deep) {
      move.forEach((v, i) => { for (let q = 0; q < 3; q++) P[v * 3 + q] = from[i][q] + d * share[i] * (q === 1 ? lift : side * out[q]) })
      if (ring.every((u, i) => { const m = normal(u), b = before[i]; return m[3] < 2 * SPECK || ((m[1] < Math.max(STEEP, b[1] + 0.02) || m[3] < 2 * LITTLE) && dot(m, b) > TURN) }) && from.every((p, i) => room(p, side, d * share[i] * Math.hypot(1, lift)))) { for (const [t] of log) put(t); for (const u of ring) put(u); log = []; return true }
    }
    move.forEach((v, i) => { for (let q = 0; q < 3; q++) P[v * 3 + q] = from[i][q] })
    undo(nv)
    return false
  }
  for (const { at, dir } of runs) {
    if (done.some((p) => Math.hypot(...less(p, at)) < APART)) continue
    const fits = (wide, deep) => TILT.some((tilt) => SHIFT.some((far) => {
      const o = at.map((v, q) => v + far * dir[q])
      let best = null, bd = 1
      for (const t of new Set(box(o))) { const n = normal(t); if (Math.abs(n[1]) > 0.64) continue; const hit = meet(t, o, n); if (hit !== null && Math.abs(hit) < bd) { bd = Math.abs(hit); best = [o.map((v, q) => v + hit * n[q]), t, n] } }
      if (!best || bad.some((p) => Math.hypot(...less(p, best[0])) < BAD)) return false
      const [c, t, n] = best, side = by(n, dir)
      return may(c, wide) && crack(c, t, dir.map((v, q) => v * Math.cos(tilt) + side[q] * Math.sin(tilt)), wide, deep) && made.push(c)
    }))
    const i = DEEP.findIndex((deep) => WIDE.some((wide) => fits(wide, deep)))
    if (i >= 0) done.push(at)
    if (i > 0) faint.push(made[made.length - 1])
  }
  return { mesh: { pos: new Float32Array(P), idx: Uint32Array.from(rest.concat(I)) }, made, faint }
}
/** The corners of the faces within REACH of a run, and of the others. */
function part(P, idx, runs) {
  const at = new Map(), key = (i, j) => i * 65536 + j, near = [], rest = []
  for (const { at: [x, , z] } of runs) for (let j = Math.floor((z - REACH) / REACH); j <= Math.floor((z + REACH) / REACH); j++) for (let i = Math.floor((x - REACH) / REACH); i <= Math.floor((x + REACH) / REACH); i++) at.set(key(i, j), 1)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], i1 = Math.floor(Math.max(P[a], P[b], P[c]) / REACH), j1 = Math.floor(Math.max(P[a + 2], P[b + 2], P[c + 2]) / REACH)
    let on = false
    for (let j = Math.floor(Math.min(P[a + 2], P[b + 2], P[c + 2]) / REACH); j <= j1 && !on; j++) for (let i = Math.floor(Math.min(P[a], P[b], P[c]) / REACH); i <= i1; i++) if (at.has(key(i, j))) { on = true; break }
    ;(on ? near : rest).push(idx[t], idx[t + 1], idx[t + 2])
  }
  return [near, rest]
}
