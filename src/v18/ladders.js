// Leans a ladder against the finished ground (design/pocket/24-terrain-v18.md, Ladders): it touches the lip of the upper ground, runs TOP m on above it, and stands on the lower ground, nowhere deeper than DEEP in rock between. Three-free.
export const TOP = 1, DEEP = 0.03
export const RAIL = 0.27, WIDE = 0.32 // half the width (m) between the rails, and over all
const THICK = 0.08 // what a ladder takes up in front of the plane it leans in
const LEAN = [4, 46, 2], TURN = [0, 4, -4, 8, -8, 12, -12, 18, -18, 24, -24, 32, -32], SHIFT = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1, 1.5, -1.5, 2, -2]
const LEVEL = 0.12 // how far (m) the rail further from the lip may stand off it
const STAND = 1.2 // how far (m) the foot's ground may lie over or under where the ladder was planned from

/** Convex polygon p ([a, b, ...] rows) cut to where row[q] * sign >= at * sign. */
function clip(p, q, at, sign) {
  const out = []
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], da = (a[q] - at) * sign, db = (b[q] - at) * sign
    if (da >= 0) out.push(a)
    if (da >= 0 !== db >= 0) { const k = da / (da - db); out.push(a.map((v, j) => v + (b[j] - v) * k)) }
  }
  return out
}

/** l: a crossing's ends, a at the foot and b on top; tris: [[x, y, z] x 3] round it. -> { feet: [2 points], tops: [2 points], lean, gap } (left rail and right, in the plane it leans in), or null where nothing fits. */
export function lean(l, tris) {
  const long = Math.hypot(l.bx - l.ax, l.bz - l.az), way = Math.atan2(l.bz - l.az, l.bx - l.ax)
  let best = null
  for (const turn of TURN) {
    const u = [Math.cos(way + (turn * Math.PI) / 180), Math.sin(way + (turn * Math.PI) / 180)], mx = (l.ax + l.bx) / 2, mz = (l.az + l.bz) / 2
    // [along, up, across] from the middle of the crossing
    const flat = tris.map((t) => t.map(([x, y, z]) => [(x - mx) * u[0] + (z - mz) * u[1], y, (z - mz) * u[0] - (x - mx) * u[1]]))
    for (const shift of SHIFT) {
      const cost0 = Math.abs(shift) * 6 + Math.abs(turn) * 0.3
      if (best && cost0 + LEAN[0] >= best.cost) continue
      const cutTo = (lo, hi) => flat.map((t) => (Math.min(t[0][2], t[1][2], t[2][2]) > hi || Math.max(t[0][2], t[1][2], t[2][2]) < lo ? [] : clip(clip(t, 2, lo, 1), 2, hi, -1))).filter((p) => p.length > 2)
      const band = cutTo(shift - WIDE, shift + WIDE), rails = [-1, 1].map((s) => cutTo(shift + s * RAIL - 0.04, shift + s * RAIL + 0.04))
      const lip = edge(band, long / 2, l.by)
      if (!lip) continue
      const top = lip.up + TOP
      const near = (list) => list.map((p) => clip(clip(clip(p, 1, lip.y - 0.7, 1), 1, top, -1), 0, lip.t - 1.2, 1)).filter((p) => p.length > 2), lips = near(band), sides = rails.map(near), lines = [-0.16, 0, 0.16].map((o) => cutTo(shift + o - 0.02, shift + o + 0.02))
      for (let deg = LEAN[0]; deg <= LEAN[1]; deg += LEAN[2]) {
        const cost = cost0 + deg
        if (best && cost >= best.cost) break
        const k = Math.tan((deg * Math.PI) / 180), off = (p) => p[0] - (p[1] - lip.y) * k, least = (list) => { let m = Infinity, y = 0; for (const p of list) for (const v of p) { const g = off(v); if (g < m) { m = g; y = v[1] } } return [m, y] }
        const [C, at] = least(lips)
        if (at < Math.max(lip.y - 0.35, lip.up - 0.48) || at > lip.y + 0.25) continue // it would lean on the wall, or on a rock over the lip
        const gap = Math.max(...sides.map((s) => least(s)[0])) - C
        if (!(gap <= LEVEL)) continue
        // Down from the lip, the first ground it goes into deeper than DEEP.
        const down = (list, from = DEEP) => { let y = -Infinity; for (const p of list) { const g = p.map((v) => [off(v) - C, v[1]]); for (const v of clip(clip(clip(g, 0, -from, -1), 0, -DEEP - THICK, 1), 1, lip.y - 0.35, -1)) y = Math.max(y, v[1]) } return y }
        const foot = down(band), feet = rails.map((r) => down(r))
        if (Math.abs(foot - l.ay) > STAND || foot - Math.max(...feet) > 0.08 || feet.some((y, i) => foot - y > 0.8 || y - down(rails[i], DEEP + 0.02) > 0.2)) continue // the last: a rail whose foot is on the rim of a ledge
        // The ground just behind its top, on three lines across it: the metre is measured from there.
        const behind = lines.map((p) => high(p, C + (top - lip.y) * k + 0.35, top)).sort((a, b) => a - b)[1]
        if (Math.abs(top - behind - TOP) > 0.25) continue
        const at3 = (y, s) => { const t = C + (y - lip.y) * k, x = shift + s * RAIL; return [mx + t * u[0] - x * u[1], y, mz + t * u[1] + x * u[0]] }
        best = { cost, lean: deg, turn, shift, gap, lip: lip.y, feet: feet.map((y, i) => at3(y, i ? 1 : -1)), tops: [at3(top, -1), at3(top, 1)], first: foot }
        break
      }
    }
  }
  return best
}

/** The highest ground of the polygons `list` at t along the way, no higher than `under`. */
function high(list, t, under) {
  let y = -Infinity
  for (const p of list) {
    const c = clip(clip(p, 0, t - 0.01, 1), 0, t + 0.01, -1)
    if (!c.length) continue
    const v = Math.max(...c.map((q) => q[1]))
    if (v <= under && v > y) y = v
  }
  return y
}

/** Where the upper ground ends: walked back from t0 (over the ladder's head) towards the drop, the last place the band's ground holds (t, y), and how high the ground stands just behind it (up). */
function edge(band, t0, y0) {
  const at = (t, under) => high(band, t, under)
  let y = at(t0, y0 + 1)
  if (Math.abs(y - y0) > 1) return null
  for (let t = t0 - 0.1; t > t0 - 5; t -= 0.1) { const n = at(t, y + 0.6); if (n < y - 0.12) return { t: t + 0.1, y, up: Math.max(y, at(t + 0.35, y + 0.6), at(t + 0.55, y + 0.6)) }; y = n }
  return null
}
