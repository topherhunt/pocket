// Where the roads and house paths run (public/world-v19/roads.json and towns.json, laid by scripts/lib/road-plan.mjs and house-paths.mjs) as the ground, plants and checks ask it. Three-free.
export const HALF_WIDTH = 1.28 // m: cobbled whole to about this, then stones thinning into the verge to 1.3 times it
export const PATH_HALF = HALF_WIDTH / 2 // the same of the path to a house
export const VERGE = 5 // how far from a road's middle, as `nearest` measures it, a plant asks for it
const BIN = 8 // m a side of a square of segments
const TALL = 2.5 // a road this far (m) over or under a point is not its road

export class RoadLines {
  #bins = new Map(); #plazas
  /** `roads` each `{ pts: [x, y, z, …], half }`, `half` HALF_WIDTH unless given; `plazas` each `{ x, y, z, r }`, cobbled whole. */
  constructor({ roads, plazas }) {
    this.roads = roads
    this.#plazas = plazas
    roads.forEach(({ pts, half = HALF_WIDTH }, road) => { for (let i = 3; i < pts.length; i += 3) {
      const [ax, ay, az, bx, by, bz] = pts.slice(i - 3, i + 3), long = Math.hypot(bx - ax, bz - az), seg = { ax, ay, az, bx, by, bz, long, half, finer: HALF_WIDTH / half, road, i: i / 3 - 1 }
      if (long < 1e-6) continue
      for (let q = Math.floor(Math.min(az, bz) / BIN); q <= Math.floor(Math.max(az, bz) / BIN); q++) for (let p = Math.floor(Math.min(ax, bx) / BIN); p <= Math.floor(Math.max(ax, bx) / BIN); p++) { const key = `${p},${q}`; if (!this.#bins.has(key)) this.#bins.set(key, []); this.#bins.get(key).push(seg) }
    } })
  }
  /** What of them comes within `m` metres of a square of `side` metres at (x, z), as the constructor takes it, or null. */
  about(x, z, side, m) {
    const near = (ax, az, bx, bz) => Math.min(ax, bx) < x + side + m && Math.max(ax, bx) > x - m && Math.min(az, bz) < z + side + m && Math.max(az, bz) > z - m, roads = new Set()
    for (let q = Math.floor((z - m) / BIN); q <= Math.floor((z + side + m) / BIN); q++) for (let p = Math.floor((x - m) / BIN); p <= Math.floor((x + side + m) / BIN); p++) for (const s of this.#bins.get(`${p},${q}`) ?? []) if (near(s.ax, s.az, s.bx, s.bz)) roads.add(s)
    const plazas = this.#plazas.filter((c) => near(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r))
    return roads.size || plazas.length ? { roads: [...roads].map((s) => ({ pts: [s.ax, s.ay, s.az, s.bx, s.by, s.bz], half: s.half })), plazas } : null
  }
  /** Whether a road or plaza may lie in a box: true for any whose squares it touches. */
  touches(x0, z0, x1, z1) {
    for (let q = Math.floor(z0 / BIN); q <= Math.floor(z1 / BIN); q++) for (let p = Math.floor(x0 / BIN); p <= Math.floor(x1 / BIN); p++) if (this.#bins.has(`${p},${q}`)) return true
    return this.#plazas.some((c) => Math.hypot(Math.max(x0 - c.x, 0, c.x - x1), Math.max(z0 - c.z, 0, c.z - z1)) < c.r)
  }
  /** The nearest road within `reach` of (x, y, z), or of (x, z) at any height with y null; null where there is none: `{ off, side, finer, road, i }`, how far from its middle, the same signed by which side, and which segment of which road it is. The first three are a main road's metres: across a line half as wide each counts double (`finer` 2), so every line is cobbled out to HALF_WIDTH. A plaza's `off` is measured so that it is cobbled out to its rim, and is on no side; its `road` is -1 and its `i` its own number. */
  nearest(x, y, z, reach) {
    let best = null
    for (let q = Math.floor((z - reach) / BIN); q <= Math.floor((z + reach) / BIN); q++) for (let p = Math.floor((x - reach) / BIN); p <= Math.floor((x + reach) / BIN); p++) for (const s of this.#bins.get(`${p},${q}`) ?? []) {
      const dx = (s.bx - s.ax) / s.long, dz = (s.bz - s.az) / s.long, f = Math.max(0, Math.min(s.long, (x - s.ax) * dx + (z - s.az) * dz)), ux = x - s.ax - f * dx, uz = z - s.az - f * dz, off = Math.hypot(ux, uz) * s.finer
      if (off > reach || (best && off >= best.off) || (y !== null && Math.abs(s.ay + ((s.by - s.ay) * f) / s.long - y) > TALL)) continue
      best = { off, side: ux * dz - uz * dx < 0 ? -off : off, finer: s.finer, road: s.road, i: s.i }
    }
    for (const [i, c] of this.#plazas.entries()) {
      const off = Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r + HALF_WIDTH)
      if (off <= reach && (y === null || Math.abs(c.y - y) <= TALL) && (!best || off <= best.off)) best = { off, side: off, finer: 1, road: -1, i }
    }
    return best
  }
}
