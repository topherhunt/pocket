import { priorityFlood, flowDirections, flowAccumulation } from '../sim/hydrology.js'
import { BIOMES } from './biomes.js'
import { smoothstep } from '../sim/mathx.js'
import { RIVERS } from './hydrology.js'

// Step C3 -- the trunk valleys and the delta, between the landforms and the drain (§31). The jitter drains radially in hundreds of parallel gullies, so no sea basin holds more than a few percent of the land and no river runs from the massif to the sea. A trunk is the stem of one of the largest basins on the shaped field, walked down from the head of its longest flow path and smoothed. Two cuts are laid along it: a broad TROUGH, `depth` at the line easing to nothing at `reach`, which tilts the ground either side toward the trunk so the parallel gullies turn into it; and an incised VALLEY on a floor that never climbs, a flat bed widening downstream between sides that steepen upstream and stand up into a gorge where `gorge` says. Both ease in from nothing at the head and fade out on the high ground, so the massif's crest is not cut, and neither goes deeper than half the ground it cuts, so a trunk does not drown its own coast. A trunk reaching the sea in the swamp splits into a delta (`deltaArms`). It runs after the landforms because they reshape relative to the ground they are given and would raise the floor back over a trunk cut before them. It only lowers.
export const TRUNKS = {
  count: 4,           // trunk valleys at the most: the largest basins whose longest stem is born on the massif's snow ground, which an island may have fewer of
  spacing: 1500,      // metres between two trunks' mouths at the least
  step: 8,            // metres between the profile's nodes
  span: 32,           // metres between the nodes the valley's distance is measured to
  smooth: 40,         // metres of arc the D8 stem is smoothed over, so the valley does not zigzag with it but stays on the channel it came from
  mouth: 0.5,         // metres the floor stands at the waterline, LANDFORMS.floor, so no trunk moves the coast
  depth: 40,          // metres the trough takes off the line
  reach: 450,         // metres off the line the trough reaches
  ease: 0.15,         // share of the trunk's length below its head over which both cuts ease in
  low: 80,            // metres either side of the line the floor is read from: it takes the lowest ground there, at most `depth` under the line's own and easing in with the cuts, so a stem laid across a filled basin, where the flood's path is arbitrary, still cuts below the basin's real floor without a hillside line reaching down into the next valley
  floor: [4, 40],     // metres: the valley's flat bed, half-width at the head and at the mouth
  side: [0.6, 0.25],  // rise per metre of run up the valley's sides at the head and at the mouth
  crest: [0.75, 0.9], // shares of the summit's height over which both cuts fade out, so the massif's crest and its peaks stand
  edge: 0.7,          // share of a cut's reach past which its section eases back to the ground
  blend: 6,           // the power of the inverse distance the segments in reach are weighted by
  soft: 10,           // metres over which the shoulder where a side meets the ground is rounded
  gorge: { jungle: 2.5, canyon: 3 }, // the sides' rise multiplied by the class the line runs through, eased along it over `gorgeEase`: the trunks cut gorges in the jungle and the canyon country (bible §2). Read off the texel instead, a class border across a valley side is a cliff
  gorgeEase: 160,
}

export const DELTA = {
  arms: 2,            // distributaries off a swamp trunk, one each side
  below: 20,          // metres: the trunk splits where its floor first falls under this
  angles: [15, 25, 35, 45, 55, 65, 75], // degrees off the trunk's heading an arm's landfall is looked for at
  max: 1500,          // metres the landfall may lie from the split
  rise: 30,           // metres the ground on the way to a landfall may stand above the split's, so an arm crosses the flats and not a hill
  sill: 0.5,          // metres an arm's floor stands above the trunk's beside it
  mouth: 0.5,         // metres its floor stands at the waterline, as a trunk's does
  floor: 8,           // metres: the arm's flat bed, half-width
  incise: 2.5,        // metres its floor stands at least under the ground, so it runs as a channel across the flats and not on them, where a drain channel crossing it would dip under its water
  side: 0.2,          // rise per metre of run up its banks
  reach: 160,         // metres off its line an arm cuts: its flat bed and a bank that climbs `rise`, so the cut always meets the ground
  width: 0.45,        // an arm's half-width as a share of the trunk's where it leaves
}

/** The shaped field with the trunk valleys and the deltas cut into it. `ground` is the class grid; returns the new field, the trunks' and the arms' lines, and what moved. */
export function carveTrunks(H, n, cell, ground, C = TRUNKS, D = DELTA) {
  const size = n * n
  const half = ((n - 1) * cell) / 2
  const desert = BIOMES.findIndex((b) => b.name === 'desert')
  const swamp = BIOMES.findIndex((b) => b.name === 'swamp')
  const snow = BIOMES.findIndex((b) => b.name === 'snow')
  if (desert < 0 || swamp < 0 || snow < 0) throw new Error('trunks: no biome named desert, swamp or snow')
  const flood = priorityFlood(H, n)
  const recv = flowDirections(flood.filled, flood.tree, n)
  const acc = flowAccumulation(recv, flood.order, size)
  // Every land cell's sea mouth and its flow distance to it, walked in the flood's order so a receiver is always done first.
  const mouth = new Int32Array(size).fill(-1)
  const dist = new Float32Array(size)
  let summit = 0
  for (let k = 0; k < size; k++) {
    const c = flood.order[k]
    if (H[c] <= 0) continue
    summit = Math.max(summit, H[c])
    const r = recv[c]
    if (r < 0 || H[r] <= 0) {
      mouth[c] = c
      continue
    }
    mouth[c] = mouth[r]
    dist[c] = dist[r] + Math.hypot((c % n) - (r % n), ((c / n) | 0) - ((r / n) | 0)) * cell
  }
  const head = new Map()
  for (let c = 0; c < size; c++) if (mouth[c] >= 0 && dist[c] > (head.get(mouth[c]) ?? [0, 0])[1]) head.set(mouth[c], [c, dist[c]])
  const xz = (c) => [(c % n) * cell - half, ((c / n) | 0) * cell - half]
  const swampNear = (x, z, r) => {
    for (let dz = -r; dz <= r; dz += 16) {
      for (let dx = -r; dx <= r; dx += 16) {
        const i = Math.round((x + dx + half) / cell)
        const j = Math.round((z + dz + half) / cell)
        if (dx * dx + dz * dz <= r * r && i >= 0 && j >= 0 && i < n && j < n && ground[j * n + i] === swamp) return true
      }
    }
    return false
  }
  const chosen = []
  for (const m of [...head.keys()].sort((p, q) => acc[q] - acc[p])) {
    if (chosen.length === C.count) break
    const [h] = head.get(m)
    if (ground[m] === desert || ground[h] !== snow) continue
    const [mx, mz] = xz(m)
    if (chosen.some((t) => Math.hypot(t.mouth[0] - mx, t.mouth[1] - mz) < C.spacing)) continue
    chosen.push({ m, mouth: [mx, mz], head: h })
  }

  const read = (F) => (x, z) => {
    const fi = Math.min(n - 2, Math.max(0, (x + half) / cell))
    const fj = Math.min(n - 2, Math.max(0, (z + half) / cell))
    const i = fi | 0
    const j = fj | 0
    const u = fi - i
    const v = fj - j
    const c = j * n + i
    return (F(c) * (1 - u) + F(c + 1) * u) * (1 - v) + (F(c + n) * (1 - u) + F(c + n + 1) * u) * v
  }
  const at = read((c) => H[c])
  // A cell takes its section off each line as a blend of the sections of the segments in reach, weighted by inverse distance to the `blend` power, and the lowest of the lines' targets. The lowest over every segment would be a cone off each node, and where the floor falls faster than a side rises the cone from a node downstream undercuts the valley's own side; the nearest segment alone leaves a seam inside every bend, where the nearest point jumps between two reaches of different floors. The shoulder is rounded once at the end, since a smooth minimum per segment takes its metres off again at each one.
  const target = new Float32Array(size).fill(Infinity)
  const nearT = new Float32Array(size)
  const nearW = new Float32Array(size)
  const lay = (pts, reach, section) => {
    nearT.fill(0)
    nearW.fill(0)
    const every = Math.max(1, Math.round(C.span / C.step))
    for (let k = 0; k < pts.length - 1; k += every) {
      const k2 = Math.min(pts.length - 1, k + every)
      const [ax, az] = pts[k]
      const [bx, bz] = pts[k2]
      const i0 = Math.max(1, Math.floor((Math.min(ax, bx) - reach + half) / cell))
      const i1 = Math.min(n - 2, Math.ceil((Math.max(ax, bx) + reach + half) / cell))
      const j0 = Math.max(1, Math.floor((Math.min(az, bz) - reach + half) / cell))
      const j1 = Math.min(n - 2, Math.ceil((Math.max(az, bz) + reach + half) / cell))
      const dx = bx - ax
      const dz = bz - az
      const len2 = dx * dx + dz * dz
      for (let j = j0; j <= j1; j++) {
        const z = j * cell - half
        for (let i = i0; i <= i1; i++) {
          const c = j * n + i
          if (H[c] <= 0) continue
          const x = i * cell - half
          const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2))
          const d = Math.hypot(x - ax - u * dx, z - az - u * dz)
          if (d > reach) continue
          const q = k + u * (k2 - k)
          const q0 = Math.floor(q)
          const q1 = Math.min(pts.length - 1, q0 + 1)
          const w = Math.max(d, cell) ** -C.blend
          // The section eases back to the ground over the outer part of the reach, or a bank still under the ground there ends in a step.
          const t = section(c, d, (arr) => arr[q0] + (arr[q1] - arr[q0]) * (q - q0))
          nearT[c] += w * (t + (Math.max(t, H[c]) - t) * smoothstep(C.edge * reach, reach, d))
          nearW[c] += w
        }
      }
    }
    for (let c = 0; c < size; c++) if (nearW[c] > 0) target[c] = Math.min(target[c], nearT[c] / nearW[c])
  }
  // The ground with the cuts laid so far, which a delta's arms are routed over: a trunk grazing the swamp opens the way onto its flats with its own trough.
  const cutAt = read((c) => Math.min(H[c], target[c]))
  const steep = new Float32Array(BIOMES.length).fill(1)
  for (const [name, m] of Object.entries(C.gorge)) {
    const k = BIOMES.findIndex((b) => b.name === name)
    if (k < 0) throw new Error(`trunks: no biome named ${name}`)
    steep[k] = m
  }

  const lines = []
  const arms = []
  for (const t of chosen) {
    const stem = []
    for (let c = t.head; c >= 0 && H[c] > 0; c = recv[c]) stem.push(xz(c))
    const pts = smooth(resample(stem, C.step), Math.round(C.smooth / C.step))
    const s = arcs(pts)
    const L = s[s.length - 1]
    // The trough's depth follows the ground's trend along the line, not its ripples; the valley's floor is the lowest ground across the line less that depth, held to its running minimum so the line never climbs.
    const top = at(...pts[0])
    const g = pts.map((p, k) => {
      const a = pts[Math.max(0, k - 1)]
      const b = pts[Math.min(pts.length - 1, k + 1)]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      let lo = at(...p)
      for (let d = C.step; d <= C.low; d += C.step) for (const e of [-d, d]) lo = Math.min(lo, at(p[0] - ((b[1] - a[1]) / l) * e, p[1] + ((b[0] - a[0]) / l) * e))
      return lo
    })
    const trend = smooth(g.map((v) => [v, 0]), Math.round(C.smooth / C.step)).map((p) => p[0])
    const gorge = smooth(pts.map((p) => [steep[ground[Math.round((p[1] + half) / cell) * n + Math.round((p[0] + half) / cell)]], 0]), Math.round(C.gorgeEase / C.step)).map((p) => p[0])
    const cut = new Float64Array(pts.length)
    const floor = new Float64Array(pts.length)
    for (let k = 0; k < pts.length; k++) {
      const ease = smoothstep(0, C.ease * L, s[k])
      const on = at(...pts[k])
      cut[k] = Math.min(C.depth * ease, 0.5 * Math.max(0, trend[k]))
      floor[k] = Math.max(C.mouth, Math.min(on - Math.min(on - g[k], C.depth) * ease - cut[k], k ? floor[k - 1] : Infinity))
    }
    floor[pts.length - 1] = C.mouth
    // How much of the line below where a delta would split has swamp ground within an arm's reach: a trunk may run down the border, and the class of its own texels flips across it from one grid to the next.
    const line = { pts, floor, length: L, top, swamp: false, swampy: pts.filter((p, k) => floor[k] < D.below && swampNear(p[0], p[1], D.reach)).length }
    lines.push(line)
    lay(pts, C.reach, (c, d, lerp) => {
      const r = Math.sqrt(lerp(s) / L)
      const ease = smoothstep(0, C.ease * L, lerp(s))
      const w = C.floor[0] + (C.floor[1] - C.floor[0]) * r
      const side = (C.side[0] + (C.side[1] - C.side[0]) * r) * lerp(gorge)
      const trough = H[c] - Math.min(lerp(cut), 0.5 * H[c]) * (1 - (d / C.reach) ** 2) ** 2
      const valley = d < w ? lerp(floor) : lerp(floor) + (side / Math.max(ease, 1e-3)) * (d - w)
      const keep = 1 - smoothstep(C.crest[0] * summit, C.crest[1] * summit, H[c])
      return H[c] - (H[c] - Math.min(trough, valley)) * keep
    })
  }
  // The delta is the swamp's one: off the trunk with the most swamp beside its low reach.
  const delta = lines.reduce((best, l) => (l.swampy > (best ? best.swampy : 0) ? l : best), null)
  if (delta) {
    delta.swamp = true
    for (const arm of deltaArms(delta, cutAt, D)) {
      arms.push(arm)
      lay(arm.pts, D.reach, (c, d, lerp) => (d < D.floor ? lerp(arm.floor) : lerp(arm.floor) + D.side * (d - D.floor)))
    }
  }
  const out = new Float32Array(H)
  let carved = 0
  let depth = 0
  for (let c = 0; c < size; c++) {
    if (target[c] === Infinity) continue
    const v = Math.max(C.mouth, smin(H[c], target[c], C.soft))
    if (v >= H[c]) continue
    out[c] = v
    carved++
    depth += H[c] - v
  }
  const km2 = (carved * cell * cell) / 1e6
  return {
    height: out,
    lines,
    arms,
    stats: { trunks: lines.map((l) => ({ length: l.length, top: l.top, mouth: l.pts[l.pts.length - 1], swamp: l.swamp, pts: l.pts })), arms: arms.map((a) => ({ length: a.length, split: a.pts[0], mouth: a.pts[a.pts.length - 1], pts: a.pts })), km2, meanCut: carved ? depth / carved : 0 },
  }
}

/**
 * A swamp trunk's delta: DELTA.arms distributaries leaving it where its floor first falls under `below`, one each side, each a curve that leaves along the trunk and bends out to the sea at the angle of `angles` whose curve makes the longest arm, a curve that may not climb `rise` over the split. An arm's floor stands `sill` above the trunk's at the split and falls evenly to the waterline, never less than `incise` under the ground and never below the trunk's floor beside it plus `sill`, so the trunk keeps its own water and the arm carries what the flats drain into it. Returns [] when no side reaches the sea.
 */
function deltaArms(line, at, D) {
  const { pts, floor } = line
  let ks = floor.findIndex((f) => f < D.below)
  if (ks < 0) ks = pts.length - 1
  ks = Math.max(4, Math.min(ks, pts.length - 5))
  const [sx, sz] = pts[ks]
  const dx0 = pts[ks + 4][0] - pts[ks - 4][0]
  const dz0 = pts[ks + 4][1] - pts[ks - 4][1]
  const dl = Math.hypot(dx0, dz0)
  const [ux, uz] = [dx0 / dl, dz0 / dl]
  // The sea straight ahead, which bounds how far an arm may run along the trunk before it bends away.
  let ahead = 8
  while (ahead < D.max && at(sx + ux * ahead, sz + uz * ahead) > 0) ahead += 8
  const out = []
  for (const sign of [-1, 1]) {
    if (out.length === D.arms) break
    const rays = []
    for (const deg of D.angles) {
      const a = (sign * deg * Math.PI) / 180
      const hx = ux * Math.cos(a) - uz * Math.sin(a)
      const hz = ux * Math.sin(a) + uz * Math.cos(a)
      for (let r = 8; r <= D.max; r += 8) {
        const h = at(sx + hx * r, sz + hz * r)
        if (h > at(sx, sz) + D.rise) break
        if (h <= 0) {
          rays.push({ hx, hz, reach: r })
          break
        }
      }
    }
    // Each landfall's arm is a quadratic curve off the trunk's heading toward it, cut at the first sea it meets; the side keeps its longest.
    let apts = null
    for (const { hx, hz, reach } of rays) {
      const [ex, ez] = [sx + hx * reach, sz + hz * reach]
      const lead = Math.min(0.4 * reach, 0.25 * ahead)
      const [cx, cz] = [sx + ux * lead, sz + uz * lead]
      const curve = []
      const m = Math.ceil((reach * 1.2) / 2)
      for (let k = 0; k <= m; k++) {
        const t = k / m
        const p = [(1 - t) ** 2 * sx + 2 * (1 - t) * t * cx + t * t * ex, (1 - t) ** 2 * sz + 2 * (1 - t) * t * cz + t * t * ez]
        curve.push(p)
        if (k > 0 && at(...p) <= 0) break
      }
      const cand = resample(curve, 8)
      if (at(...cand[cand.length - 1]) <= 0 && cand.every((p) => at(...p) <= at(sx, sz) + D.rise) && (!apts || cand.length > apts.length)) apts = cand
    }
    if (apts) {
      const as = arcs(apts)
      const AL = as[as.length - 1]
      const af = new Float64Array(apts.length)
      const f0 = floor[ks] + D.sill
      for (let k = 0; k < apts.length; k++) {
        let beside = Infinity
        for (let q = ks; q < pts.length; q++) if (Math.hypot(pts[q][0] - apts[k][0], pts[q][1] - apts[k][1]) < D.reach) beside = Math.min(beside, floor[q] + D.sill)
        const even = f0 + (D.mouth - f0) * (as[k] / AL)
        af[k] = Math.min(k ? af[k - 1] : Infinity, Math.max(Math.min(even, at(...apts[k]) - D.incise), beside === Infinity ? -Infinity : beside))
      }
      af[apts.length - 1] = Math.min(af[apts.length - 1], D.mouth)
      out.push({ pts: apts, floor: af, length: AL })
    }
  }
  return out
}

/**
 * The delta's river records, with the drain's rivers trimmed to them. Each arm starts on the node of the drain's rivers nearest its split -- the trunk's own water, which v2 pins an arm's level under -- and runs its line to the sea at `width` of that river's half-width there, flaring into the sea as a drain river does (RIVERS.flare). A drain river that comes into an arm's bed ends on the arm's nearest node instead of running down the bed beside the arm's ribbon, and one that starts inside it is dropped. An arm the trunk's own river runs down is `merged` and not written. Returns the rivers to write, arms last, and what was trimmed.
 */
export function deltaRivers(arms, rivers, D = DELTA) {
  const out = rivers.map((r) => ({ pts: r.pts }))
  const recs = []
  const sources = new Set()
  let merged = 0
  const bed = D.floor + 6
  const nearest = (pts, x, z) => pts.reduce((b, p, k) => Math.min(b[0], Math.hypot(p[0] - x, p[1] - z)) < b[0] ? [Math.hypot(p[0] - x, p[1] - z), k] : b, [Infinity, -1])
  const off = (pts, x, z) => {
    let d = Infinity
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1]
      const dx = pts[k][0] - ax
      const dz = pts[k][1] - az
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      d = Math.min(d, Math.hypot(x - ax - u * dx, z - az - u * dz))
    }
    return d
  }
  for (const arm of arms) {
    const [sx, sz] = arm.pts[0]
    let best = [Infinity, -1, -1]
    out.forEach((r, i) => {
      const [d, k] = nearest(r.pts, sx, sz)
      if (d < best[0]) best = [d, i, k]
    })
    if (best[0] > D.reach) throw new Error(`delta: no river within ${D.reach} m of the split at (${sx.toFixed(0)}, ${sz.toFixed(0)}), the nearest ${best[0].toFixed(0)} m`)
    sources.add(best[1])
    // The record leaves the trunk's river from its node beside the last arm point still in that river's bed, so the two ribbons do not run side by side below the split.
    const trunk = out[best[1]].pts
    let k0 = 0
    while (k0 < arm.pts.length - 2 && off(trunk, ...arm.pts[k0 + 1]) < bed) k0++
    const src = trunk[nearest(trunk, ...arm.pts[k0])[1]]
    const w = Math.min(RIVERS.maxHalf, Math.max(RIVERS.minHalf, src[2] * D.width))
    const s = arcs(arm.pts)
    const L = s[s.length - 1]
    const pts = [src.slice()]
    for (let k = k0 + 1; k < arm.pts.length; k++) {
      if (s[k] - s[k0] < 2 * D.floor || (L - s[k] > 0 && L - s[k] < D.floor && k < arm.pts.length - 1) || ((k - k0) % 2 && k < arm.pts.length - 1)) continue
      const flare = RIVERS.flare * Math.max(0, 1 - (L - s[k]) / RIVERS.flareLen) ** 2
      pts.push([round1(arm.pts[k][0]), round1(arm.pts[k][1]), round1(Math.min(RIVERS.maxHalf, w * (1 + flare)))])
    }
    // The drain can route the trunk's own river down an arm's channel to its last few metres, and that arm is already drawn.
    if (pts.length < 2) {
      merged++
      continue
    }
    recs.push({ pts })
  }
  const inBed = (x, z) => {
    for (const r of recs) for (let k = 1; k < r.pts.length; k++) if (Math.hypot(r.pts[k][0] - x, r.pts[k][1] - z) < bed) return r.pts[k]
    return null
  }
  let trimmed = 0
  let dropped = 0
  const kept = []
  out.forEach((r, i) => {
    if (sources.has(i)) return kept.push(r)
    const k = r.pts.findIndex(([x, z]) => inBed(x, z) !== null)
    if (k < 0) return kept.push(r)
    if (k < 2) return dropped++
    trimmed++
    const on = inBed(r.pts[k][0], r.pts[k][1])
    kept.push({ pts: [...r.pts.slice(0, k), [on[0], on[1], r.pts[k - 1][2]]] })
  })
  return { rivers: [...kept, ...recs], arms: recs.length, merged, trimmed, dropped }
}

const round1 = (v) => Math.round(v * 10) / 10

/** Polynomial smooth minimum: never above min(a, b), and equal to it once the two are `k` apart. */
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * k) / 4
}

function arcs(pts) {
  const s = new Float64Array(pts.length)
  for (let k = 1; k < pts.length; k++) s[k] = s[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
  return s
}

function resample(pts, step) {
  const s = arcs(pts)
  const L = s[s.length - 1]
  const out = []
  for (let k = 0, q = 0; q <= L; q += step) {
    while (k < pts.length - 2 && s[k + 1] < q) k++
    const u = (q - s[k]) / (s[k + 1] - s[k] || 1)
    out.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u])
  }
  out.push(pts[pts.length - 1])
  return out
}

/** Three passes of a moving average `r` nodes either side, the two ends held. */
function smooth(pts, r) {
  let a = pts
  for (let pass = 0; pass < 3; pass++) {
    const b = a.map((p) => p.slice())
    for (let k = 1; k < a.length - 1; k++) {
      const lo = Math.max(0, k - r)
      const hi = Math.min(a.length - 1, k + r)
      let x = 0
      let z = 0
      for (let q = lo; q <= hi; q++) {
        x += a[q][0]
        z += a[q][1]
      }
      b[k] = [x / (hi - lo + 1), z / (hi - lo + 1)]
    }
    a = b
  }
  return a
}
