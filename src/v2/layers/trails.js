// The trail from each cave mouth (design/39-caves.md §2) and each labyrinth's gate (DESIGN.md §41) to the road network: one Dijkstra over the roads' 8 m grid outward from every road cell at once, then each end follows it back to the nearest road or to a trail already laid by the same `lay`. Half a road wide, and no signpost where it joins. Three-free and a pure function of its inputs, like the roads.
import { smoothstep } from '../../sim/mathx.js'
import { MOUTH } from '../caves/sites.js'
import { Heap } from './route.js'
import { ROAD, buildGrid, GRID_N as N, cellX as cx, cellZ as cz, cellOf } from './roads.js'

export const TRAIL = {
  width: ROAD.width / 2,
  feather: 3,
  // Metres out from the foot it runs straight, square to the arch, before it turns: past the notch's floor and the approach clefts.js keeps clear.
  straight: 10,
  // Costs as the roads' (roads.js search), but a footpath takes a steeper pitch at the same price, and one up to `steep` at all.
  grade: 0.12,
  steep: 0.5,
  // With climbs on (the island), a step past `steep` up to `ties.max` (45°, inside the walker's 50°) climbs on wooden rail ties set into the slope like steps, and one steeper on a ladder, each at its `cost` per metre climbed: under half the road's stair and ladder (town-links.js LINK), as a little-used path is let climb sooner than wind round. Never a stair, which is cut stone.
  ties: { max: 1, cost: 15 },
  ladder: 25,
  spacing: 6,
  ySigma: 6,
  smooth: 8,
  // A trail joins no road this near a signpost, so no sign seems to point down it.
  signClear: 24,
}

const SQRT2 = Math.SQRT2
const CLIMB = { none: 0, ties: 1, ladder: 2 }

// A cave mouth's trail is pinned from half a metre short of the wall, so the dirt runs up to the arch, and straight out across the floor to the approach, level all the way.
export const mouthFoot = (m, out) => ({ pins: [out(0.5 - MOUTH.wall), out(MOUTH.floorOut - MOUTH.wall)], level: MOUTH.floorOut - 0.5 })

/**
 * The cost field from the road network over the whole grid, as `{ start(m), lay(ends, opts) }`. An end `m` is `{ id, x, z, nx, nz, y }`, its foot and the unit out of it. `start` is the cell a trail from `m` sets out from, or -1 where no road reaches it; `lay` returns `{ records, trails, failed }`, a road record per end (`<prefix><k>`), each end's `{ mouth, record, length, onto, ties, ladders }` where `onto` is 'road' or the record it joins and `ties` and `ladders` the [from, to] indices of each rail-tie and ladder run in its record's points, and the ends `start` refused.
 * `opts.foot(m, out)` gives the pinned points the trail leaves from and the metres along them held level at `m.y` (a cave mouth's floor by default). `roadPlan` is planRoads' result, already added to `layers`; no trail crosses a grid cell whose centre `avoid` refuses. `climbs` lets trails climb past TRAIL.steep on rail ties and ladders.
 */
export function routeTrails({ towns, roadPlan, surface, layers, avoid = null, climbs = false }) {
  // On the live surface, not the raw heightmap the roads route on: that misses the relief's cliffs, and a trail has no cut to take them.
  const { H, blocked, mul } = buildGrid(surface, surface, layers, towns)
  if (avoid !== null) for (let c = 0; c < N * N; c++) if (avoid(cx(c), cz(c))) blocked[c] = 1
  // Every laid way's centreline as segments [ax, ay, az, bx, by, bz], and its cells as the search's sources.
  const segs = []
  for (const w of roadPlan.ways) {
    if (w.crossing >= 0) continue
    for (let k = 1; k < w.pts.length; k++) segs.push([...w.pts[k - 1], ...w.pts[k]])
  }
  const g = new Float64Array(N * N).fill(Infinity)
  const came = new Int32Array(N * N).fill(-1)
  // How the step in from came[c] climbs: CLIMB.none, .ties or .ladder.
  const rung = new Uint8Array(N * N)
  const heap = new Heap(1 << 16)
  const nearSign = (x, z) => roadPlan.signs.some((s) => Math.hypot(s.x - x, s.z - z) < TRAIL.signClear)
  for (const [ax, , az, bx, , bz] of segs) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (ROAD.cell / 4))
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n
      const c = cellOf(x, z)
      if (c < 0 || g[c] === 0 || nearSign(x, z)) continue
      g[c] = 0
      heap.push(0, c)
    }
  }
  const done = new Uint8Array(N * N)
  while (heap.n > 0) {
    const c = heap.pop()
    if (done[c]) continue
    done[c] = 1
    const i = c % N
    const j = (c - i) / N
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if ((di === 0 && dj === 0) || i + di < 0 || i + di >= N || j + dj < 0 || j + dj >= N) continue
      const n = c + dj * N + di
      if (blocked[n] || done[n]) continue
      const d = di !== 0 && dj !== 0 ? ROAD.cell * SQRT2 : ROAD.cell
      const grade = Math.abs(H[n] - H[c]) / d
      const kind = grade <= TRAIL.steep ? CLIMB.none : grade <= TRAIL.ties.max ? CLIMB.ties : CLIMB.ladder
      if (kind !== CLIMB.none && !climbs) continue
      const gn = g[c] + (kind === CLIMB.none ? d * 0.5 * (mul[c] + mul[n]) * (1 + (grade / TRAIL.grade) ** 2) : Math.hypot(d, H[n] - H[c]) * (kind === CLIMB.ties ? TRAIL.ties.cost : TRAIL.ladder))
      if (gn >= g[n]) continue
      g[n] = gn
      came[n] = c
      rung[n] = kind
      heap.push(gn, n)
    }
  }

  // The nearest point to (x, z) on a list of segments, with its height.
  const nearestOn = (list, x, z) => {
    let best = null, bd = Infinity
    for (const [ax, ay, az, bx, by, bz] of list) {
      const vx = bx - ax, vz = bz - az
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)))
      const px = ax + vx * t, pz = az + vz * t
      const dd = (px - x) ** 2 + (pz - z) ** 2
      if (dd < bd) { bd = dd; best = [px, ay + (by - ay) * t, pz] }
    }
    return best
  }
  const approach = (m) => [m.x + m.nx * TRAIL.straight, m.z + m.nz * TRAIL.straight]
  // The approach's cell, or the cheapest reached one round it where that is blocked or cut off, and no steeper than TRAIL.steep from the floor.
  const start = (m) => {
    const [ax, az] = approach(m)
    const a0 = cellOf(ax, az)
    let c0 = -1
    for (let r = 0; r <= 3 && c0 < 0 && a0 >= 0; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const c = a0 + dj * N + di
      if (c < 0 || c >= N * N || g[c] === Infinity || Math.abs(H[c] - m.y) > TRAIL.steep * Math.hypot(cx(c) - m.x, cz(c) - m.z)) continue
      if (c0 < 0 || g[c] < g[c0]) c0 = c
    }
    return c0
  }
  const lay = (mouths, { prefix = 'trail', foot = mouthFoot } = {}) => {
    const trailAt = new Int32Array(N * N).fill(-1)
    const records = [], trails = [], failed = [], trailSegs = []
    for (const m of mouths) {
      const [ax, az] = approach(m)
      const c0 = start(m)
      if (c0 < 0) { failed.push(m.id); continue }
      const cells = []
      let c = c0
      while (g[c] > 0 && trailAt[c] < 0) { cells.push(c); c = came[c] }
      const onto = trailAt[c] >= 0 ? trails[trailAt[c]].record : 'road'
      const end = trailAt[c] >= 0 ? nearestOn(trailSegs[trailAt[c]], cx(c), cz(c)) : nearestOn(segs, cx(c), cz(c))
      const { pins, level } = foot(m, (s) => [m.x + m.nx * s, m.z + m.nz * s])
      // Each point is [x, z, pinned, climb]; a point's climb here is how the step into it climbs.
      const pts = [...pins.map((p) => [...p, true, CLIMB.none]), [ax, az, true, CLIMB.none], ...cells.slice(1).map((q, i) => [cx(q), cz(q), false, rung[cells[i]]]), [end[0], end[2], true, cells.length > 0 ? rung[cells.at(-1)] : CLIMB.none]]
      // Densify to half a cell, then relax toward the neighbours' mean with the pins held, and resample to TRAIL.spacing. A climbing step is pinned at both ends and all along, so it stays on the face it climbs.
      const dense = [pts[0]]
      for (let k = 1; k < pts.length; k++) {
        const [px, pz] = pts[k - 1]
        const [qx, qz, pin, kind] = pts[k]
        if (kind !== CLIMB.none) dense.at(-1)[2] = true
        const n = Math.max(1, Math.ceil(Math.hypot(qx - px, qz - pz) / (ROAD.cell / 2)))
        for (let i = 1; i <= n; i++) dense.push([px + ((qx - px) * i) / n, pz + ((qz - pz) * i) / n, kind !== CLIMB.none || (i === n && pin), kind])
      }
      // The grid read its grades 8 m apart, which a cliff between two cells' centres hides: each climbing step takes ties or a ladder by the ground's own grade along it.
      for (let k = 1; k < dense.length; k++) {
        if (dense[k][3] === CLIMB.none) continue
        const [ax, az] = dense[k - 1], [bx, bz] = dense[k]
        dense[k][3] = Math.abs(surface(bx, bz) - surface(ax, az)) / Math.hypot(bx - ax, bz - az) > TRAIL.ties.max ? CLIMB.ladder : CLIMB.ties
      }
      for (let it = 0; it < TRAIL.smooth; it++) {
        for (let k = 1; k < dense.length - 1; k++) {
          if (dense[k][2]) continue
          dense[k][0] = 0.5 * dense[k][0] + 0.25 * (dense[k - 1][0] + dense[k + 1][0])
          dense[k][1] = 0.5 * dense[k][1] + 0.25 * (dense[k - 1][1] + dense[k + 1][1])
        }
      }
      const laid = [dense[0]]
      let acc = 0
      for (let k = 1; k < dense.length; k++) {
        acc += Math.hypot(dense[k][0] - dense[k - 1][0], dense[k][1] - dense[k - 1][1])
        const pin = dense[k][2] || k === dense.length - 1
        if (pin || acc >= TRAIL.spacing) {
          if (pin && acc < TRAIL.spacing / 2 && laid.length > 1 && !laid.at(-1)[2]) laid.pop()
          laid.push(dense[k])
          acc = 0
        }
      }
      // Heights off the ground, Gaussian-averaged along the trail off its climbs, level on the floor and easing into the junction; a climb keeps the ground's.
      const s = [0]
      for (let k = 1; k < laid.length; k++) s.push(s[k - 1] + Math.hypot(laid[k][0] - laid[k - 1][0], laid[k][1] - laid[k - 1][1]))
      const floorEnd = level + 1e-6
      const onClimb = (k) => laid[k][3] !== CLIMB.none || (k + 1 < laid.length && laid[k + 1][3] !== CLIMB.none)
      const raw = laid.map(([x, z], k) => (s[k] <= floorEnd ? m.y : surface(x, z)))
      raw[raw.length - 1] = end[1]
      const ys = raw.map((y, k) => {
        if (s[k] <= floorEnd || k === raw.length - 1 || onClimb(k)) return y
        let sum = 0, wsum = 0
        for (let i = 0; i < raw.length; i++) {
          const d = (s[i] - s[k]) / TRAIL.ySigma
          if (Math.abs(d) > 3 || onClimb(i)) continue
          const wt = Math.exp(-0.5 * d * d)
          sum += raw[i] * wt
          wsum += wt
        }
        const toEnd = s.at(-1) - s[k]
        return toEnd < 2 * TRAIL.ySigma ? end[1] + (sum / wsum - end[1]) * smoothstep(0, 2 * TRAIL.ySigma, toEnd) : sum / wsum
      })
      const id = `${prefix}${records.length}`
      const k = trails.length
      records.push({ id, feather: TRAIL.feather, pts: laid.map(([x, z], i) => [x, ys[i], z, TRAIL.width]) })
      const runs = (kind) => {
        const out = []
        laid.forEach((p, i) => { if (p[3] === kind) { if (laid[i - 1][3] === kind) out.at(-1)[1] = i; else out.push([i - 1, i]) } })
        return out
      }
      trails.push({ mouth: m.id, record: id, length: s.at(-1), onto, ties: runs(CLIMB.ties), ladders: runs(CLIMB.ladder) })
      const mine = []
      for (let i = 1; i < laid.length; i++) mine.push([laid[i - 1][0], ys[i - 1], laid[i - 1][1], laid[i][0], ys[i], laid[i][1]])
      trailSegs.push(mine)
      for (const q of cells) trailAt[q] = k
    }
    return { records, trails, failed }
  }
  return { start, lay }
}
