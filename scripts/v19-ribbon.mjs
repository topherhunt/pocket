// A river's surface as the pack holds it: a ribbon down its line, and its falls, each a sheet bowed out downstream with its sides turned back into the rock (design/pocket/26-terrain-v19.md, "Rivers").
const ACROSS = [-1, -0.66, -0.25, 0.25, 0.66, 1], EDGES = [-1, 1] // the columns, in half widths: of a fall and its lip, and of the river elsewhere
const PAST = 1.2 // the ribbon runs this far (m) into each bank
const STEEP = 2 // a step down the line taller than this (m) is a fall
const BOW = { out: 1.1, in: 1.2, by: 2.2 } // a fall's lip: how far (m) its middle stands out and its edges back, and how round the curve is
const DROP = [[0, 0], [0.12, 0.3], [0.5, 0.55], [1, 0.8]] // a fall's rows: the share of its height fallen, and how far (m) out it has come
const CLEAR = 1.7 // no other row of the ribbon lies this near (m) a fall's lip or foot
const THIN = { long: 12, off: 0.15, up: 0.03, turn: 0.2 } // rows are left out while those kept are within `long` metres of each other, and the ribbon's edges within `off` metres to the side and `up` in height of where they were, and its way within `turn` radians

const bow = (s) => BOW.out - (BOW.out + BOW.in) * Math.abs(s) ** BOW.by

/** pts: x, z, level, half width by point, spring first. Returns { river, fall }, each { pos: x, y, z by vertex, flow: metres across and along, and the unit way downstream (x, z), by vertex }, three vertices a triangle. */
export function ribbon(pts) {
  const all = []
  for (let i = 0; i < pts.length; i += 4) all.push({ x: pts[i], z: pts[i + 1], y: pts[i + 2], r: pts[i + 3] + PAST })
  const falls = all.map((p, i) => i + 1 < all.length && p.y - all[i + 1].y > STEEP), ends = all.map((_, i) => falls[i] || (i > 0 && falls[i - 1]))
  const rows = all.map((p, i) => ({ ...p, fall: falls[i], end: ends[i] })).filter((p, i) => p.end || !all.some((o, j) => ends[j] && Math.hypot(o.x - p.x, o.z - p.z) < CLEAR && Math.abs(i - j) < 5))
  let run = 0
  rows.forEach((p, i) => {
    const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    p.d = [(b.x - a.x) / l, (b.z - a.z) / l]
    if (i) run += Math.hypot(p.x - a.x, p.z - a.z) + (a.fall ? a.y - p.y : 0)
    p.run = run
  })
  rows.forEach((p, i) => { if (p.fall) rows[i + 1].d = p.d }) // a fall drops straight
  const edges = (p) => EDGES.map((s) => [p.x - p.d[1] * p.r * s, p.z + p.d[0] * p.r * s])
  /** Whether the rows between i and j can go. Those next to a fall's lip or foot stay: which ground a body can stand on beside it hangs on the water's height to a few centimetres. */
  const plain = (i, j) => {
    const a = rows[i], b = rows[j], A = edges(a), B = edges(b)
    if (b.run - a.run > THIN.long) return false
    return rows.slice(i + 1, j).every((p) => {
      const t = (p.run - a.run) / (b.run - a.run)
      return !p.end && !b.end && !(i && rows[i].end) && Math.abs(a.y + (b.y - a.y) * t - p.y) < THIN.up && [a, b].every((o) => Math.acos(Math.min(1, o.d[0] * p.d[0] + o.d[1] * p.d[1])) < THIN.turn) && edges(p).every(([x, z], q) => { const dx = B[q][0] - A[q][0], dz = B[q][1] - A[q][1]; return Math.abs((x - A[q][0]) * dz - (z - A[q][1]) * dx) / (Math.hypot(dx, dz) || 1) < THIN.off })
    })
  }
  const kept = rows.length ? [rows[0]] : []
  for (let i = 0; i + 1 < rows.length;) { let j = i + 1; while (j + 1 < rows.length && plain(i, j + 1)) j++; kept.push(rows[j]); i = j }
  const out = { river: { pos: [], flow: [] }, fall: { pos: [], flow: [] } }
  /** A row's vertices, each moved `on(s)` metres downstream. */
  const row = (p, y, on, along, cols = ACROSS) => cols.map((s) => { const o = on(s); return { pos: [p.x - p.d[1] * p.r * s + p.d[0] * o, y, p.z + p.d[0] * p.r * s + p.d[1] * o], flow: [p.r * s, along + o, ...p.d] } })
  const put = (to, ...tri) => { for (const v of tri) { to.pos.push(...v.pos); to.flow.push(...v.flow) } }
  /** Two rows of as many vertices, or either of only its edges. */
  const sew = (to, up, down) => {
    const m = up.length - 1, n = down.length - 1
    if (m === n) for (let s = 0; s < n; s++) put(to, up[s], up[s + 1], down[s], down[s], up[s + 1], down[s + 1])
    else if (m === 1) { for (let s = 0; s < n; s++) put(to, up[0], down[s + 1], down[s]); put(to, up[0], up[1], down[n]) }
    else throw new Error('ribbon: a wide row runs into a narrow one')
  }
  for (let i = 0; i + 1 < kept.length; i++) {
    const a = kept[i], b = kept[i + 1]
    if (!a.fall) { sew(out.river, row(a, a.y, i && kept[i - 1].fall ? () => -BOW.in : () => 0, a.run, EDGES), row(b, b.y, b.fall ? bow : () => 0, b.run, b.fall ? ACROSS : EDGES)); continue }
    // Its foot stands a little under the water it falls to.
    const tall = a.y - b.y + 0.15, lines = DROP.map(([t, o]) => row({ ...a, r: a.r + (b.r - a.r) * t }, a.y - tall * t, (s) => bow(s) + o, a.run + tall * t))
    lines.forEach((l, q) => l.forEach((v, s) => { v.flow[1] = a.run + tall * DROP[q][0] }))
    for (let q = 0; q + 1 < lines.length; q++) sew(out.fall, lines[q], lines[q + 1])
  }
  return out
}
