// A river's surface as the pack holds it: a ribbon down its line, and its falls, each a sheet bowed out downstream with its sides turned back into the rock (design/pocket/26-terrain-v19.md, "Rivers").
import { pieces } from '../src/v19/grid.js'
import { levels, RES } from './v19-mesh.mjs'
const ACROSS = [-1, -0.66, -0.25, 0.25, 0.66, 1], EDGES = [-1, 1] // the columns, in half widths: of a fall and its lip, and of the river elsewhere
const FIT = { step: 0.25, look: 7, into: 2.5, over: 0.25, open: 1.2 } // each bank is looked for every `step` metres, up to `look` past the half width; the ribbon runs to its middle, `into` metres at most, for as long as the ground stands `over` its water, and `open` metres past the half width where there is none
const STEEP = 2 // a step down the line taller than this (m) is a fall
const BOW = { out: 1.1, in: 1.2, by: 2.2 } // a fall's lip: how far (m) its middle stands out and its edges back, and how round the curve is
const LIP = { long: 0.85, share: 0.35 } // the water goes over at 30 degrees and then at 60, for this many metres each, or down this share of a low fall
const drop = (tall) => { const [c, s] = [Math.cos(Math.PI / 6), 0.5], l = Math.min(LIP.long, (LIP.share * tall) / (s + c)), o = l * (c + s); return [[0, 0], [(l * s) / tall, l * c], [o / tall, o], [0.5, o + 0.12], [1, o + 0.25]] } // a fall's rows: the share of its height fallen, and how far (m) out it has come
const CLEAR = 1.7 // no other row of the ribbon lies this near (m) a fall's lip or foot
const THIN = { long: 12, off: 0.15, up: 0.03, turn: 0.2 } // rows are left out while those kept are within `long` metres of each other, and the ribbon's edges within `off` metres to the side and `up` in height of where they were, and its way within `turn` radians

/** How far (m) along the way `d` from q water at height y meets its bank, and how far that bank runs on, up to 2 * FIT.into; null where it meets none within FIT.look of `half`. */
function bank(ground, q, d, half, y) {
  const at = (t) => ground(q.x + d[0] * t, q.z + d[1] * t)
  for (let t = 0.5 * half; t <= half + FIT.look; t += FIT.step) if (at(t) >= y) { let e = t; while (e < t + 2 * FIT.into && at(e + FIT.step) > y + FIT.over * Math.min(1, e - t)) e += FIT.step; return [t, e] }
  return null
}
/** How far water goes toward banks met at [near, far]: past them all, and on to the middle of the thinnest, so that no crack in its far side shows it. */
const into = (banks) => { const near = Math.max(...banks.map((b) => b[0])), far = Math.min(...banks.map((b) => b[1])); return Math.max(near, (near + far) / 2) }
const bow = (s) => BOW.out - (BOW.out + BOW.in) * Math.abs(s) ** BOW.by

/** pts: x, z, level, half width by point, spring first. ground(x, z): the land's height. Returns { river, lip, fall }: a fall's top row is its lip, whose water turns from the river's to the fall's (src/v19/water.js). Each is { pos: x, y, z by vertex, flow: metres across and along, and the unit way downstream (x, z), by vertex }, three vertices a triangle. */
export function ribbon(pts, ground) {
  const all = []
  for (let i = 0; i < pts.length; i += 4) all.push({ x: pts[i], z: pts[i + 1], y: pts[i + 2], half: pts[i + 3] })
  // Upstream of its first point the water is cut into the rock it springs from.
  { const [p, q] = all, l = Math.hypot(q.x - p.x, q.z - p.z), back = [(p.x - q.x) / l, (p.z - q.z) / l], t = bank(ground, p, back, 0, p.y); if (t) all.unshift({ ...p, x: p.x + back[0] * into([t]), z: p.z + back[1] * into([t]) }) }
  const falls = all.map((p, i) => i + 1 < all.length && p.y - all[i + 1].y > STEEP), ends = all.map((_, i) => falls[i] || (i > 0 && falls[i - 1]))
  // w: how far the water reaches to either side, the furthest found about the row on its own side of any fall.
  all.forEach((p, i) => {
    const up = i && !falls[i - 1] ? all[i - 1] : p, down = i + 1 < all.length && !falls[i] ? all[i + 1] : p, l = Math.hypot(down.x - up.x, down.z - up.z) || 1, d = [(down.x - up.x) / l, (down.z - up.z) / l]
    const about = [up, down].flatMap((o) => [0, 0.25, 0.5].map((t) => ({ x: p.x + (o.x - p.x) * t, z: p.z + (o.z - p.z) * t, y: p.y + (o.y - p.y) * t })))
    p.w = EDGES.map((s) => { const met = about.map((q) => bank(ground, q, [-d[1] * s, d[0] * s], p.half, q.y)), open = met.includes(null) ? p.half + FIT.open : 0, banks = met.filter(Boolean); return banks.length ? Math.max(open, into(banks)) : open })
  })
  const rows = all.map((p, i) => ({ ...p, fall: falls[i], end: ends[i] })).filter((p, i) => p.end || !all.some((o, j) => ends[j] && Math.hypot(o.x - p.x, o.z - p.z) < CLEAR && Math.abs(i - j) < 5))
  let run = 0
  rows.forEach((p, i) => {
    const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    p.d = [(b.x - a.x) / l, (b.z - a.z) / l]
    if (i) run += Math.hypot(p.x - a.x, p.z - a.z) + (a.fall ? a.y - p.y : 0)
    p.run = run
  })
  rows.forEach((p, i) => { if (p.fall) rows[i + 1].d = p.d }) // a fall drops straight
  const wide = (p, s) => s * p.w[s < 0 ? 0 : 1], edges = (p) => EDGES.map((s) => [p.x - p.d[1] * wide(p, s), p.z + p.d[0] * wide(p, s)])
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
  // Inside a sharp bend rows cross before they reach the bank: those that do end at one point, or the water would lie folded over itself. A fall's rows stay as they are.
  for (const p of kept) p.off = [[0, 0], [0, 0]]
  for (const q of [0, 1]) for (let pass = 0; pass < 4; pass++) for (let i = 0; i + 1 < kept.length; i++) {
    const a = kept[i], b = kept[i + 1], [A, B] = [a, b].map((p) => edges(p)[q].map((v, c) => v + p.off[q][c]))
    if (a.fall || (a.end && b.end) || (B[0] - A[0]) * (a.d[0] + b.d[0]) + (B[1] - A[1]) * (a.d[1] + b.d[1]) >= 0) continue
    const to = a.end ? A : b.end ? B : [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
    for (const [p, P] of [[a, A], [b, B]]) p.off[q] = p.off[q].map((v, c) => v + to[c] - P[c])
  }
  const out = { river: { pos: [], flow: [] }, lip: { pos: [], flow: [] }, fall: { pos: [], flow: [] } }
  /** A row's vertices, each moved `on(s)` metres downstream. */
  const row = (p, y, on, along, cols = ACROSS) => cols.map((s) => { const o = on(s), c = wide(p, s), e = p.off[s < 0 ? 0 : 1]; return { pos: [p.x - p.d[1] * c + p.d[0] * o + e[0] * Math.abs(s), y, p.z + p.d[0] * c + p.d[1] * o + e[1] * Math.abs(s)], flow: [c, along + o, ...p.d] } })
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
    const tall = a.y - b.y + 0.15, DROP = drop(tall), lines = DROP.map(([t, o]) => row({ ...a, w: a.w.map((v, s) => v + (b.w[s] - v) * t) }, a.y - tall * t, (s) => bow(s) + o, a.run + tall * t))
    lines.forEach((l, q) => l.forEach((v, s) => { v.flow[1] = a.run + tall * DROP[q][0] + DROP[q][1] }))
    for (let q = 0; q + 1 < lines.length; q++) sew(q ? out.fall : out.lip, lines[q], lines[q + 1])
  }
  return out
}

const DROWNED = { under: 0.3, most: 6 } // ground this far (m) under the river's drawn water that the plan calls dry, and the most of it (m2) one place may have: a few metres lie behind any fall
const DAMMED = { over: 0.5, most: 1.5 } // riverbed this far (m) over its own water, and the most of it (m2) one place may have
/** Where a riverbed stands over the water it is to hold, as a dam at a fall's lip: [{ m2, deep, x, y, z }], the worst first. */
export const dammed = ({ w, h, n, x0, z0, y, wl, stream }) => clumps({ w, h, n, x0, z0, y }, (k) => stream[k] && y[k] > wl[k] + DAMMED.over, (k) => y[k] - wl[k], DAMMED.most)
/** The ground where on(k) holds, by the piece: how much of it, and where by(k) is most. */
function clumps({ w, h, n, x0, z0, y }, on, by, most) {
  const P = pieces(w, h, on, () => true), out = P.size.map((size) => ({ m2: size * RES * RES, deep: 0, x: 0, y: 0, z: 0 }))
  for (let k = 0; k < n; k++) { const o = out[P.of[k]]; if (o && by(k) > o.deep) Object.assign(o, { deep: by(k), x: x0 + (k % w) * RES, y: y[k], z: z0 + Math.floor(k / w) * RES }) }
  return out.filter((o) => o.m2 > most).sort((a, b) => b.m2 - a.m2)
}
/** Where the river as drawn, its triangles `pos`, stands over ground the plan calls dry: [{ m2, deep, x, y, z }], the worst first. No mend of the mesh cures it. */
export function drowned(G, pos, most = DROWNED.most) {
  const { w, h, x0, z0, room, y, wl } = G, level = levels(pos, { x0, z0, w, h })
  return clumps(G, (k) => room[k] >= 0 && level[k] > 0.1 && y[k] < level[k] - DROWNED.under && !(y[k] < wl[k]), (k) => level[k] - y[k], most)
}
