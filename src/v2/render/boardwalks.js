// A swamp town's ways in plank (design/pocket/architecture/styles.md, Swamp): its door paths, its roads inside its radius and its clearing's rings, each a deck of rough boards laid across the way, merged into the town's mesh with its works (trades.js), and the walker's solids on them.
import { LAYER } from '../../textures.js'
import { TOWN } from '../layers/towns.js'

// The deck's top over the way, its depth, the length one piece spans, how far a piece runs past its ends so a bend leaves no gap, and the boards' weathered tint.
const DECK = { lift: 0.18, thick: 0.12, step: 2, overlap: 0.3, tint: [0.78, 0.74, 0.68] }
// A walker solid spans at most this along the way, so on a road's grade its flat top stands under 0.25 m off the boards.
const SOLID_STEP = 1
const PLANKED = new Set(['swamp'])

// The town's deck pieces, [ax, ay, az, bx, by, bz, width, first, last] in world, `first` and `last` marking a way's open ends, each `step` or shorter, the ys the live `ground`'s: a door path's points can sit under it.
function pieces(town, step, ground) {
  if (!PLANKED.has(town.biome)) return []
  const out = []
  const run = (pts, w) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, , az] = pts[i - 1]
      const [bx, , bz] = pts[i]
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step))
      for (let k = 0; k < n; k++) {
        const [x0, z0] = [ax + (bx - ax) * k / n, az + (bz - az) * k / n]
        const [x1, z1] = [ax + (bx - ax) * (k + 1) / n, az + (bz - az) * (k + 1) / n]
        out.push([x0, ground(x0, z0), z0, x1, ground(x1, z1), z1, w, i === 1 && k === 0, i === pts.length - 1 && k === n - 1])
      }
    }
  }
  const C = TOWN.clearing
  for (const r of C.rings) {
    const n = Math.max(6, Math.ceil((2 * Math.PI * r) / 1.5))
    run(Array.from({ length: n + 1 }, (_, i) => [town.x + Math.cos((i / n) * 2 * Math.PI) * r, 0, town.z + Math.sin((i / n) * 2 * Math.PI) * r]), C.width)
  }
  for (const pts of town.roads) run(pts.filter(([x, , z]) => Math.hypot(x - town.x, z - town.z) < town.radius), TOWN.road.width)
  for (const p of town.paths) run(p.pts, TOWN.path.width + 0.2)
  return out
}

// One face, wound to face `n` whichever order its corners came in; `uv` per corner in metres.
function quad(out, ps, n, uv) {
  const [a, b, c] = ps
  const cr = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]
  const order = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? [0, 1, 2, 3] : [0, 3, 2, 1]
  const base = out.position.length / 3
  for (const k of order) {
    out.position.push(...ps[k])
    out.normal.push(...n)
    out.uvProj.push(...uv[k])
    out.texLayer.push(LAYER.TIMBER_HEWN)
    out.color.push(...DECK.tint)
  }
  out.index.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

/** The decks into `out` (signposts.js propArrays), in the frame of `town`'s mesh; the underside is left open, 18 cm over the ground. */
export function boardwalkArrays(out, town, ground) {
  const { lift, thick, overlap } = DECK
  for (const [ax, ay, az, bx, by, bz, w, first, last] of pieces(town, DECK.step, ground)) {
    const len = Math.hypot(bx - ax, bz - az)
    const dx = (bx - ax) / len
    const dz = (bz - az) / len
    const sx = -dz * (w / 2)
    const sz = dx * (w / 2)
    const P = (x, y, z) => [x - town.x, y, z - town.z]
    const [x0, z0, x1, z1] = [ax - dx * overlap, az - dz * overlap, bx + dx * overlap, bz + dz * overlap]
    const [t0, t1] = [ay + lift, by + lift]
    const L = len + 2 * overlap
    // Planks run across the way: U across, V along.
    const top = [P(x0 - sx, t0, z0 - sz), P(x0 + sx, t0, z0 + sz), P(x1 + sx, t1, z1 + sz), P(x1 - sx, t1, z1 - sz)]
    const rise = (t1 - t0) / L
    const nl = Math.hypot(rise, 1)
    quad(out, top, [-dx * rise / nl, 1 / nl, -dz * rise / nl], [[-w / 2, 0], [w / 2, 0], [w / 2, L], [-w / 2, L]])
    for (const s of [-1, 1]) {
      const [ex, ez] = [s * sx, s * sz]
      quad(out, [P(x0 + ex, t0, z0 + ez), P(x1 + ex, t1, z1 + ez), P(x1 + ex, t1 - thick, z1 + ez), P(x0 + ex, t0 - thick, z0 + ez)],
        [s * -dz, 0, s * dx], [[0, t0], [L, t1], [L, t1 - thick], [0, t0 - thick]])
    }
    // Pieces overlap, so only a way's open ends show an end face.
    for (const [ex, ez, t, s] of [first && [x0, z0, t0, -1], last && [x1, z1, t1, 1]].filter(Boolean)) {
      quad(out, [P(ex - sx, t, ez - sz), P(ex + sx, t, ez + sz), P(ex + sx, t - thick, ez + sz), P(ex - sx, t - thick, ez - sz)],
        [s * dx, 0, s * dz], [[-w / 2, t], [w / 2, t], [w / 2, t - thick], [-w / 2, t - thick]])
    }
  }
}

/** The decks as walker solids, trades.js tradeSolids' oriented boxes, each SOLID_STEP long and topped at its higher end. */
export function boardwalkSolids(town, ground) {
  return pieces(town, SOLID_STEP, ground).map(([ax, ay, az, bx, by, bz, w]) => {
    const len = Math.hypot(bx - ax, bz - az)
    const yaw = Math.atan2(bx - ax, bz - az)
    return { x: (ax + bx) / 2, z: (az + bz) / 2, c: Math.cos(yaw), s: Math.sin(yaw), hx: w / 2, hz: len / 2, y0: Math.min(ay, by) - 0.3, y1: Math.max(ay, by) + DECK.lift }
  })
}
