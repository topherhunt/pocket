// Rounds the sharp corners of a road's or path's line before it is baked, for road-plan.mjs and house-paths.mjs.

/** How tightly `line` turns at its point i, in radians a metre. */
export function bend(line, i) {
  const [a, b, c] = [line[i - 1], line[i], line[i + 1]], u = [b[0] - a[0], b.at(-1) - a.at(-1)], v = [c[0] - b[0], c.at(-1) - b.at(-1)], l = Math.hypot(...u), m = Math.hypot(...v)
  return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) / Math.max(1e-3, (l + m) / 2)
}

const STEEP = 0.7 // a step rising more than this a metre is never made steeper
const rise = (a, b) => Math.abs(a[1] - b[1]) / Math.max(0.5, Math.hypot(a[0] - b[0], a[2] - b[2]))

/** `line` of points `[x, y, z]` with each corner tighter than `radius(home)` metres drawn in until it is not, or until `may(x, z, home, y)`, the height it would have there or null, or a steep step stops it; `home` is where that point began. Its first `keep` points and its last stay, and the rest end `step` metres apart. */
export function rounded(line, { radius, step, may, keep = 1 }) {
  const now = line.map((p) => ({ p: [...p], home: p }))
  for (let r = 0; r < 400; r++) {
    let moved = false
    for (let i = keep; i < now.length - 1; i++) {
      if (bend(now.map((o) => o.p), i) * radius(now[i].home) <= 1) continue
      for (const j of [i - 1, i, i + 1]) {
        if (j < keep || j >= now.length - 1) continue
        const [a, o, c] = [now[j - 1].p, now[j], now[j + 1].p], x = (a[0] + 2 * o.p[0] + c[0]) / 4, z = (a[2] + 2 * o.p[2] + c[2]) / 4, y = may(x, z, o.home, o.p[1])
        if (y === null || Math.hypot(x - o.p[0], z - o.p[2]) < 1e-3) continue
        if ([a, c].some((n) => rise(n, [x, y, z]) > Math.max(STEEP, rise(n, o.p)))) continue
        o.p = [x, y, z]; moved = true
      }
    }
    // Points a corner has drawn together would turn it as sharply again.
    for (let i = now.length - 2; i >= keep; i--) if (now.length > keep + 2 && Math.hypot(now[i].p[0] - now[i - 1].p[0], now[i].p[2] - now[i - 1].p[2]) < step * 0.5) now.splice(i, 1)
    if (!moved) break
  }
  return now.map((o) => o.p)
}
