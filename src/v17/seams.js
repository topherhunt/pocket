// The seams between the chunks v17's mesh is made in: each side draws its own in to the same few points, so that a chunk can be reduced alone (design/pocket/23-terrain-v17.md, "The mesh mends itself"). Three-free.
const NEAR = 0.15 // how far (m) a seam may be from the line through the points it keeps
const LEVEL = 0.8 // the steepest run (rise over reach) that is ground

/** How far point v is from the line a-b. */
function off(P, v, a, b) {
  const e = [0, 1, 2].map((q) => P[b * 3 + q] - P[a * 3 + q]), p = [0, 1, 2].map((q) => P[v * 3 + q] - P[a * 3 + q]), l = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, s = l ? Math.max(0, Math.min(1, (e[0] * p[0] + e[1] * p[1] + e[2] * p[2]) / l)) : 0
  return Math.hypot(p[0] - s * e[0], p[1] - s * e[1], p[2] - s * e[2])
}
/** The outer edge of a chunk { pos, idx } as runs between the points kept: lists of vertices, each in its faces' own order. keep(x, y, z): whether a point is always kept. What a run keeps depends on its points alone, not on the side it is seen from. */
export function seams({ pos: P, idx: I }, keep) {
  const n = P.length / 3, to = new Map(), deg = new Map(), all = new Map(), runs = []
  // Three faces may share an edge where a fold is pinched to a line, so they are counted.
  for (let i = 0; i < I.length; i++) { const k = I[i] * n + I[i % 3 === 2 ? i - 2 : i + 1]; all.set(k, (all.get(k) ?? 0) + 1) }
  for (const [k, c] of all) { const a = Math.floor(k / n), b = k % n; for (let i = all.get(b * n + a) ?? 0; i < c; i++) { if (to.has(a)) to.get(a).push(b); else to.set(a, [b]); for (const v of [a, b]) deg.set(v, (deg.get(v) ?? 0) + 1) } }
  const first = (a, b) => { for (let q = 0; q < 3; q++) if (P[a * 3 + q] !== P[b * 3 + q]) return P[a * 3 + q] < P[b * 3 + q]; return false }, node = (v) => deg.get(v) !== 2 || keep(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])
  const thin = (c) => {
    // Always worked from the same end, so that a tie falls the same way on both sides.
    const back = first(c[c.length - 1], c[0]), l = back ? [...c].reverse() : c, cut = (a, b) => { let best = -1, far = NEAR; for (let i = a + 1; i < b; i++) { const d = off(P, l[i], l[a], l[b]); if (d > far) { far = d; best = i } } if (best < 0) runs.push(back ? l.slice(a, b + 1).reverse() : l.slice(a, b + 1)); else { cut(a, best); cut(best, b) } }
    cut(0, l.length - 1)
  }
  const walk = (a, stop) => { const c = [a]; for (let v = a; ;) { const w = to.get(v).pop(); c.push(w); if (stop(w)) return c; v = w } }
  for (const a of to.keys()) if (node(a)) while (to.get(a).length) thin(walk(a, node))
  // A ring with no corner on it starts at its first point, and is cut in two at the farthest from there.
  for (const a of to.keys()) while (to.get(a).length) {
    const c = walk(a, (w) => w === a); c.pop()
    const s = c.reduce((m, v, i) => (first(v, c[m]) ? i : m), 0), l = [...c.slice(s), ...c.slice(0, s)], d = (v) => Math.hypot(...[0, 1, 2].map((q) => P[v * 3 + q] - P[l[0] * 3 + q])), m = l.reduce((m, v, i) => { const e = d(v) - d(l[m]); return e > 0 || (e === 0 && first(v, l[m])) ? i : m }, 0)
    if (l.length < 4) { for (let i = 0; i < l.length; i++) runs.push([l[i], l[(i + 1) % l.length]]) } else { thin(l.slice(0, m + 1)); thin([...l.slice(m), l[0]]) }
  }
  return runs
}
/** The faces that draw each run in to the line between its ends, a run at a time. */
export const fans = (runs) => runs.map((r) => { const f = []; for (let i = 1; i + 1 < r.length; i++) f.push(r[0], r[i + 1], r[i]); return f })
/** Puts the points of a run over level ground onto the line between its ends, so that its faces are no lip there: its own points, or none where the run is steep or turns back. */
export function lay(P, run) {
  const [a, b] = [run[0], run[run.length - 1]], q = Math.abs(P[b * 3] - P[a * 3]) > Math.abs(P[b * 3 + 2] - P[a * 3 + 2]) ? 0 : 2, at = (v) => (P[v * 3 + q] - P[a * 3 + q]) / (P[b * 3 + q] - P[a * 3 + q]), rise = P[b * 3 + 1] - P[a * 3 + 1], own = run.slice(1, -1)
  if (Math.abs(rise) > LEVEL * Math.abs(P[b * 3 + q] - P[a * 3 + q]) || run.some((v, i) => i && at(v) <= at(run[i - 1]))) return []
  for (const v of own) P[v * 3 + 1] = P[a * 3 + 1] + at(v) * rise
  return own
}
