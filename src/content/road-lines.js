// Where the roads run (public/world-v19/roads.json, laid by scripts/lib/road-plan.mjs) as the ground, plants and checks ask it. Three-free.
export const HALF_WIDTH = 1.6 // m: cobbled whole to about this, then stones thinning into the verge to 1.3 times it
const BIN = 8 // m a side of a square of segments
const TALL = 2.5 // a road this far (m) over or under a point is not its road

export class RoadLines {
  #bins = new Map(); #plazas
  /** `roads` each `{ pts: [x, y, z, …] }`, `plazas` each `{ x, y, z, r }`, cobbled whole. */
  constructor({ roads, plazas }) {
    this.roads = roads
    this.#plazas = plazas
    for (const { pts } of roads) {
      let along = 0
      for (let i = 3; i < pts.length; i += 3) {
        const [ax, ay, az, bx, by, bz] = pts.slice(i - 3, i + 3), long = Math.hypot(bx - ax, bz - az), seg = { ax, ay, az, bx, by, bz, long, along }
        if (long < 1e-6) continue
        along += long
        for (let q = Math.floor(Math.min(az, bz) / BIN); q <= Math.floor(Math.max(az, bz) / BIN); q++) for (let p = Math.floor(Math.min(ax, bx) / BIN); p <= Math.floor(Math.max(ax, bx) / BIN); p++) { const key = `${p},${q}`; if (!this.#bins.has(key)) this.#bins.set(key, []); this.#bins.get(key).push(seg) }
      }
    }
  }
  /** What of them touches a square of `side` metres at (x, z), as the constructor takes it, or null. */
  about(x, z, side) {
    const near = (ax, az, bx, bz) => Math.min(ax, bx) < x + side + HALF_WIDTH && Math.max(ax, bx) > x - HALF_WIDTH && Math.min(az, bz) < z + side + HALF_WIDTH && Math.max(az, bz) > z - HALF_WIDTH, roads = new Set()
    for (let q = Math.floor((z - HALF_WIDTH) / BIN); q <= Math.floor((z + side + HALF_WIDTH) / BIN); q++) for (let p = Math.floor((x - HALF_WIDTH) / BIN); p <= Math.floor((x + side + HALF_WIDTH) / BIN); p++) for (const s of this.#bins.get(`${p},${q}`) ?? []) if (near(s.ax, s.az, s.bx, s.bz)) roads.add(s)
    const plazas = this.#plazas.filter((c) => near(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r))
    return roads.size || plazas.length ? { roads: [...roads].map((s) => ({ pts: [s.ax, s.ay, s.az, s.bx, s.by, s.bz] })), plazas } : null
  }
  /** Whether a road or plaza may lie in a box: true for any whose squares it touches. */
  touches(x0, z0, x1, z1) {
    for (let q = Math.floor(z0 / BIN); q <= Math.floor(z1 / BIN); q++) for (let p = Math.floor(x0 / BIN); p <= Math.floor(x1 / BIN); p++) if (this.#bins.has(`${p},${q}`)) return true
    return this.#plazas.some((c) => Math.hypot(Math.max(x0 - c.x, 0, c.x - x1), Math.max(z0 - c.z, 0, c.z - z1)) < c.r)
  }
  /** The nearest road within `reach` m of (x, y, z), or of (x, z) at any height with y null; null where there is none: `{ off, along, across, side }`, metres from its middle, along it, and to its right or left, and `off` with that side's sign. A plaza's `off` is measured so that it is cobbled out to its rim, and is on no side; its other two are the world's own. */
  nearest(x, y, z, reach) {
    let best = null
    for (let q = Math.floor((z - reach) / BIN); q <= Math.floor((z + reach) / BIN); q++) for (let p = Math.floor((x - reach) / BIN); p <= Math.floor((x + reach) / BIN); p++) for (const s of this.#bins.get(`${p},${q}`) ?? []) {
      const dx = (s.bx - s.ax) / s.long, dz = (s.bz - s.az) / s.long, f = Math.max(0, Math.min(s.long, (x - s.ax) * dx + (z - s.az) * dz)), ux = x - s.ax - f * dx, uz = z - s.az - f * dz, off = Math.hypot(ux, uz)
      if (off > reach || (best && off >= best.off) || (y !== null && Math.abs(s.ay + ((s.by - s.ay) * f) / s.long - y) > TALL)) continue
      const across = (ux * dz - uz * dx < 0 ? -1 : 1) * off
      best = { off, along: s.along + f, across, side: across }
    }
    for (const c of this.#plazas) {
      const off = Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r + HALF_WIDTH)
      if (off <= reach && (y === null || Math.abs(c.y - y) <= TALL) && (!best || off <= best.off)) best = { off, along: z - c.z, across: x - c.x, side: off }
    }
    return best
  }
}
