// A river's surface as the pack holds it: a ribbon down its line, and its falls, each a sheet bowed out downstream with its sides turned back into the rock (design/pocket/26-terrain-v19.md, "Rivers").
const ACROSS = [-1, -0.66, -0.25, 0.25, 0.66, 1] // the columns, in half widths
const PAST = 1.2 // the ribbon runs this far (m) into each bank
const STEEP = 2 // a step down the line taller than this (m) is a fall
const BOW = { out: 1.1, in: 1.2, by: 2.2 } // a fall's lip: how far (m) its middle stands out and its edges back, and how round the curve is
const DROP = [[0, 0], [0.12, 0.3], [0.5, 0.55], [1, 0.8]] // a fall's rows: the share of its height fallen, and how far (m) out it has come
const CLEAR = 1.7 // no other row of the ribbon lies this near (m) a fall's lip or foot

const bow = (s) => BOW.out - (BOW.out + BOW.in) * Math.abs(s) ** BOW.by

/** pts: x, z, level, half width by point, spring first. Returns { river, fall }, each { pos: x, y, z by vertex, flow: metres across and along, and the unit way downstream (x, z), by vertex }, six vertices a quad. */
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
  const out = { river: { pos: [], flow: [] }, fall: { pos: [], flow: [] } }
  /** A row's vertices, each moved `on(s)` metres downstream. */
  const row = (p, y, on, along) => ACROSS.map((s) => { const o = on(s); return { pos: [p.x - p.d[1] * p.r * s + p.d[0] * o, y, p.z + p.d[0] * p.r * s + p.d[1] * o], flow: [p.r * s, along + o, ...p.d] } })
  const sew = (to, up, down) => { for (let s = 0; s + 1 < ACROSS.length; s++) for (const v of [up[s], up[s + 1], down[s], down[s], up[s + 1], down[s + 1]]) { to.pos.push(...v.pos); to.flow.push(...v.flow) } }
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i], b = rows[i + 1]
    if (!a.fall) { sew(out.river, row(a, a.y, i && rows[i - 1].fall ? () => -BOW.in : () => 0, a.run), row(b, b.y, b.fall ? bow : () => 0, b.run)); continue }
    // Its foot stands a little under the water it falls to.
    const tall = a.y - b.y + 0.15, lines = DROP.map(([t, o]) => row({ ...a, r: a.r + (b.r - a.r) * t }, a.y - tall * t, (s) => bow(s) + o, a.run + tall * t))
    lines.forEach((l, q) => l.forEach((v, s) => { v.flow[1] = a.run + tall * DROP[q][0] }))
    for (let q = 0; q + 1 < lines.length; q++) sew(out.fall, lines[q], lines[q + 1])
  }
  return out
}
