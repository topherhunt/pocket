import { Noise } from '../sim/noise.js'
import { smoothstep } from '../sim/mathx.js'
import { priorityFlood, flowDirections, flowAccumulation } from '../sim/hydrology.js'
import { BIOMES } from './biomes.js'
import { boxBlur } from './generate.js'
import { CoastDistance } from './coast.js'

// Step C2 -- each biome's own landform, between the biomes and the drain (§31). Every shaped biome has an operator that maps the raw field to the ground that biome should have, and the field is blended toward it by the class's share of the ground within about `blend` metres, so one landform hands over to the next across a border instead of breaking at it. Forest and desert keep the raw field. Nothing moves within `coast` metres of the sea, nothing that was land goes under `floor`, and the sea floor is untouched.
//
// It runs before the drain so the drain, the lakes and the rivers are solved on the shaped ground: whatever closed hollows an operator leaves, the drain empties like the jitter's own.
export const LANDFORMS = {
  blend: 160,         // metres: the handover between one biome's landform and the next
  coast: 80,          // metres inland over which the landforms fade in from the waterline
  floor: 0.5,         // metres: the lowest a shaped texel that was land may go, so no landform moves the coast
  channelArea: 4e4,   // m2 of catchment that makes a channel for the swamp's braids, the canyon's canyons and the jungle's gorges
  meander: 18,        // metres a channel wanders off its D8 line
  settle: 0.5,        // metres below its spill a hollow the landforms made is filled to
  grain: 16,          // metres: the relief under this scale survives the swamp's and the canyon's flattening
  // Low broad plateaus a few metres proud of a squashed trend, cut by braided channels along the drainage.
  swamp: { trend: 300, squash: 0.3, plateau: 5, plateauScale: 420, plateauEdge: 0.06, channel: 2.5, width: 6, widthGain: 10, braid: 40, braidMax: 60, braidScale: 160 },
  // Tablelands cut by canyons: the floor is the trend dug `dig` metres down, the cap the trend lifted about `rise` metres, and a canyon down every channel, a slot at its head widening `widen` metres per sqrt(km2) of catchment, to `widthMax`, its walls `wall` metres either side of the edge or `batter` of their height if more, ragged by `rag` of the widening so the wide ones leave bays, spurs and pinnacles.
  canyon: { trend: 250, dig: 20, rise: 45, drift: 1500, keep: 0.3, slot: 8, widen: 140, widthMax: 240, rag: 0.8, ragScale: 70, wall: 10, batter: 0.2, pin: 45, pinCut: 0.75, pinReach: 0.5, pinHeight: 45, steep: 5 },
  // Tower hills: haystacks on a jittered grid standing on the trend, cut by a gorge down every channel.
  jungle: { trend: 220, gain: 0.8, hill: 120, hillSpacing: 230, hillRadius: [0.35, 0.65], hillShape: 0.6, hillLump: 0.35, hillLumpScale: 90, gorge: 60, gorgeBase: 0.3, gorgeMax: 120, gorgeFloor: 10, wall: 2.5, rim: 12, steep: 8 },
  // Ridged arêtes rising with altitude, and cirques bitten out of the flanks on a jittered grid: a bowl floored at the height its mouth stands at downhill, so it opens down the slope it sits on.
  snow: { peak: 140, peakScale: 700, ramp: 150, cirque: 520, cirqueRadius: 150, cirqueOpen: 1.8, cirqueTilt: 0.12, cirqueWall: 200, cirqueShare: 0.4 },
}

// Resolved on first use, not at load: biomes.js and this module both reach generate.js, so whichever is imported first finds the other's bindings not yet initialised.
let shaped = null
const SHAPED = () =>
  (shaped ??= ['swamp', 'canyon', 'jungle', 'snow'].map((name) => {
    const k = BIOMES.findIndex((b) => b.name === name)
    if (k < 0) throw new Error(`landforms: no biome named ${name}`)
    return [name, k]
  }))

/** The raw field shaped by each biome's landform. `ground` is the class grid; returns the new field and what moved. */
export function shapeLandforms(H, n, cell, ground, seed, C = LANDFORMS) {
  const half = ((n - 1) * cell) / 2
  const coast = new CoastDistance(H, n, cell)
  const weight = shares(ground, n, cell, C.blend)
  const valley = valleys(H, n, cell, C.channelArea, seed, C.meander)
  // What a blur of `grain` metres removes is the texel-scale relief the flattening operators hand back, or their ground is smoother than the 2 m image says ground is.
  const fine = trendOf(H, n, cell, C.grain)
  const ops = {
    swamp: swampOp(H, n, cell, seed, C.swamp, valley, fine),
    canyon: canyonOp(H, n, cell, seed, C.canyon, valley, fine),
    jungle: jungleOp(H, n, cell, seed, C.jungle, valley, half),
    snow: snowOp(H, n, cell, seed, C.snow, half, fine),
  }
  // A landform with a `steep` is evaluated whole and cut back to it, so no face stands steeper than `steep` rise per run. The canyon's floor is its nearest channel's bed and jumps where the nearest channel changes -- 190 m in a texel where a coastal canyon meets one cut from high ground -- and a tower hill's flank is vertical at its foot; cut back, each is a wall the 8 m base can hold.
  for (const [name, k] of SHAPED()) {
    if (!C[name].steep) continue
    const f = new Float32Array(n * n).fill(Infinity)
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c = j * n + i
        if (H[c] > 0 && weight.at(k, i, j) > 0) f[c] = ops[name](i * cell - half, j * cell - half, H[c], c)
      }
    }
    steepest(f, n, C[name].steep * cell)
    ops[name] = (x, z, h, c) => f[c]
  }
  const out = new Float32Array(H)
  const moved = new Float64Array(BIOMES.length)
  const count = new Float64Array(BIOMES.length)
  for (let j = 0; j < n; j++) {
    const z = j * cell - half
    for (let i = 0; i < n; i++) {
      const c = j * n + i
      const h = H[c]
      if (h <= 0) continue
      const x = i * cell - half
      const fade = smoothstep(0, C.coast, coast.at(x, z))
      if (fade === 0) continue
      let d = 0
      for (const [name, k] of SHAPED()) {
        const w = weight.at(k, i, j)
        if (w > 0) d += w * (ops[name](x, z, h, c, i, j) - h)
      }
      out[c] = Math.max(C.floor, h + fade * d)
    }
  }
  // Every operator multiplies closed hollows -- a flat floor turns the jitter's ripples into puddles, the hills amplify its dips -- and each is a basin the drain would cut a dish for, doubling its work and outrunning its sweeps. So a hollow is filled to `settle` metres below its spill, under the drain's pond, except as deep as the raw field already held water there: the jitter's own basins, the lakes among them, are the drain's to judge.
  const fillRaw = priorityFlood(H, n).filled
  const fillOut = priorityFlood(out, n).filled
  let settled = 0
  for (let c = 0; c < n * n; c++) {
    if (H[c] <= 0) continue
    const v = Math.max(out[c], fillOut[c] - Math.max(C.settle, fillRaw[c] - H[c]))
    if (v > out[c]) settled++
    out[c] = v
    moved[ground[c]] += Math.abs(v - H[c])
    count[ground[c]]++
  }
  return { height: out, stats: { meanMove: Array.from(moved, (m, k) => (count[k] ? m / count[k] : 0)), settledKm2: (settled * cell * cell) / 1e6 } }
}

/** Lowers `f` in place until no texel stands more than `rise` above a side neighbour (`rise` x sqrt 2 diagonally): two chamfer sweeps. */
function steepest(f, n, rise) {
  const diag = rise * Math.SQRT2
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const c = j * n + i
      let v = f[c]
      if (i > 0) v = Math.min(v, f[c - 1] + rise)
      if (j > 0) {
        v = Math.min(v, f[c - n] + rise)
        if (i > 0) v = Math.min(v, f[c - n - 1] + diag)
        if (i < n - 1) v = Math.min(v, f[c - n + 1] + diag)
      }
      f[c] = v
    }
  }
  for (let j = n - 1; j >= 0; j--) {
    for (let i = n - 1; i >= 0; i--) {
      const c = j * n + i
      let v = f[c]
      if (i < n - 1) v = Math.min(v, f[c + 1] + rise)
      if (j < n - 1) {
        v = Math.min(v, f[c + n] + rise)
        if (i < n - 1) v = Math.min(v, f[c + n + 1] + diag)
        if (i > 0) v = Math.min(v, f[c + n - 1] + diag)
      }
      f[c] = v
    }
  }
}

/** Each of `classes`' ([name, k]) share of the ground, tent-blurred over `blend` metres on an 8 m grid and read bilinearly at a texel. */
export function shares(ground, n, cell, blend, classes = SHAPED()) {
  const step = Math.max(1, Math.round(8 / cell))
  if ((n - 1) % step !== 0) throw new Error(`landforms: a ${n}^2 grid does not divide into steps of ${step} texels`)
  const m = (n - 1) / step + 1
  const r = Math.max(1, Math.round(blend / (2 * step * cell)))
  const grids = classes.map(([, k]) => {
    const g = new Float32Array(m * m)
    for (let J = 0; J < m; J++) for (let I = 0; I < m; I++) g[J * m + I] = ground[J * step * n + I * step] === k ? 1 : 0
    return boxBlur(boxBlur(g, m, r), m, r)
  })
  const byClass = new Map(classes.map(([, k], s) => [k, grids[s]]))
  return {
    at(k, i, j) {
      const g = byClass.get(k)
      const u = i / step
      const v = j / step
      const I = Math.min(m - 2, Math.floor(u))
      const J = Math.min(m - 2, Math.floor(v))
      const fu = u - I
      const fv = v - J
      const q = J * m + I
      const a = g[q] + (g[q + 1] - g[q]) * fu
      const b = g[q + m] + (g[q + m + 1] - g[q + m]) * fu
      return a + (b - a) * fv
    },
  }
}

/**
 * The drainage the operators cut along: the trend routed on an 8 m grid (priority flood, D8, accumulation), every node with `minArea` m2 or more draining through it a channel. `at(x, z, out)` fills `out` with the metres from a world point to the nearest channel, the channel's flooded height there (which never rises downstream, so a bed cut from it drains), its catchment in m2 and the foot of that distance on the channel (x, z). Noise that varies a channel's cross-section is read at the foot, so it is constant across the channel and the cross-section stays monotone: read at the point, it walls off pockets of floor that drain nowhere.
 *
 * The distance is to the segment from a channel node to its receiver, not to the node, or a diagonal run of nodes reads as a row of scallops; and the point is warped by `meander` metres first, or a D8 line is a ruler-straight run at one of eight bearings.
 */
function valleys(H, n, cell, minArea, seed, meander) {
  const step = Math.max(1, Math.round(8 / cell))
  const m = (n - 1) / step + 1
  const h = step * cell
  const half = ((n - 1) * cell) / 2
  const smooth = trendOf(H, n, cell, 32)
  const E = new Float32Array(m * m)
  for (let J = 0; J < m; J++) for (let I = 0; I < m; I++) E[J * m + I] = smooth[J * step * n + I * step]
  const flood = priorityFlood(E, m)
  const recv = flowDirections(flood.filled, flood.tree, m)
  const acc = flowAccumulation(recv, flood.order, m * m)
  // Nearest channel node by vector propagation: two raster sweeps, each node taking a neighbour's nearest seed when it is nearer.
  const near = new Int32Array(m * m).fill(-1)
  for (let c = 0; c < m * m; c++) if (flood.filled[c] > 0 && acc[c] * h * h >= minArea) near[c] = c
  const d2 = (c, s) => {
    const di = (c % m) - (s % m)
    const dj = ((c / m) | 0) - ((s / m) | 0)
    return di * di + dj * dj
  }
  const take = (c, o) => {
    const s = near[o]
    if (s >= 0 && (near[c] < 0 || d2(c, s) < d2(c, near[c]))) near[c] = s
  }
  for (let J = 0; J < m; J++) {
    for (let I = 0; I < m; I++) {
      const c = J * m + I
      if (I > 0) take(c, c - 1)
      if (J > 0) {
        take(c, c - m)
        if (I > 0) take(c, c - m - 1)
        if (I < m - 1) take(c, c - m + 1)
      }
    }
    for (let I = m - 2; I >= 0; I--) take(J * m + I, J * m + I + 1)
  }
  for (let J = m - 1; J >= 0; J--) {
    for (let I = m - 1; I >= 0; I--) {
      const c = J * m + I
      if (I < m - 1) take(c, c + 1)
      if (J < m - 1) {
        take(c, c + m)
        if (I < m - 1) take(c, c + m + 1)
        if (I > 0) take(c, c + m - 1)
      }
    }
    for (let I = 1; I < m; I++) take(J * m + I, J * m + I - 1)
  }
  if (near[0] < 0) throw new Error('landforms: the island has no channel at all')
  const wx = new Noise(seed * 7 + 661)
  const wz = new Noise(seed * 7 + 663)
  return (x, z, out) => {
    const px = (x + meander * wx.fbm(x / (4 * meander), z / (4 * meander), 2) + half) / h
    const pz = (z + meander * wz.fbm(x / (4 * meander), z / (4 * meander), 2) + half) / h
    const I = Math.max(0, Math.min(m - 2, Math.floor(px)))
    const J = Math.max(0, Math.min(m - 2, Math.floor(pz)))
    let best = Infinity
    for (let q = 0; q < 4; q++) {
      const s = near[(J + (q >> 1)) * m + I + (q & 1)]
      const r = recv[s] >= 0 ? recv[s] : s
      const ax = s % m
      const az = (s / m) | 0
      const bx = (r % m) - ax
      const bz = ((r / m) | 0) - az
      const len2 = bx * bx + bz * bz
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * bx + (pz - az) * bz) / len2)) : 0
      const d = Math.hypot(px - ax - t * bx, pz - az - t * bz)
      if (d < best) {
        best = d
        out[0] = d * h
        out[1] = flood.filled[s] + (flood.filled[r] - flood.filled[s]) * t
        out[2] = acc[s] * h * h
        out[3] = (ax + t * bx) * h - half
        out[4] = (az + t * bz) * h - half
      }
    }
  }
}

/** Texel radius of a blur of `metres` on this grid. */
const radius = (metres, cell) => Math.max(1, Math.round(metres / (2 * cell)))
const trendOf = (H, n, cell, metres) => {
  const r = radius(metres, cell)
  return boxBlur(boxBlur(H, n, r), n, r)
}

function swampOp(H, n, cell, seed, S, valley, fine) {
  const trend = trendOf(H, n, cell, S.trend)
  const plateau = new Noise(seed * 7 + 601)
  const braid = new Noise(seed * 7 + 607)
  const v = new Float64Array(5)
  return (x, z, h, c, i, j) => {
    const base = Math.max(0, trend[c]) * S.squash
    const lift = S.plateau * smoothstep(-S.plateauEdge, S.plateauEdge, plateau.fbm(x / S.plateauScale, z / S.plateauScale, 3))
    valley(x, z, v)
    // Braids: a channel follows the drainage, and where it is big enough it splits into threads either side of the line, their spread wandering along it so they part round bars and meet again.
    const spread = Math.min(S.braidMax, S.braid * Math.sqrt(v[2] / 1e6)) * (0.5 + 0.5 * braid.fbm(v[3] / S.braidScale, v[4] / S.braidScale, 2))
    const off = Math.min(v[0], Math.abs(v[0] - spread))
    const width = S.width + S.widthGain * Math.sqrt(v[2] / 1e6)
    const ch = 1 - smoothstep(width * 0.5, width, off)
    const bed = Math.max(0, v[1]) * S.squash - S.channel
    const land = base + lift + h - fine[c]
    return ch > 0 && bed < land ? land + (bed - land) * ch : land
  }
}

function canyonOp(H, n, cell, seed, S, valley, fine) {
  const trend = trendOf(H, n, cell, S.trend)
  const drift = new Noise(seed * 7 + 613)
  const mesa = new Noise(seed * 7 + 617)
  const pin = new Noise(seed * 7 + 631)
  const v = new Float64Array(5)
  return (x, z, h, c) => {
    const t0 = trend[c]
    const grain = h - fine[c]
    valley(x, z, v)
    // The floor is cut from the nearest channel's bed, which never rises downstream, so a canyon drains: any more of the field's relief on it is a string of closed pits down the canyon. The cap is the trend lifted, its height drifting so neighbouring mesas do not top out alike. Both keep the texel-scale grain.
    const floor = Math.min(t0, v[1]) - S.dig + grain
    const cap = Math.max(floor + S.rise / 2, t0 + S.rise * (1 + 0.4 * drift.simplex2(x / S.drift, z / S.drift)) + S.keep * (fine[c] - t0) + grain)
    // Floor inside the canyon's ragged half-width, cap outside, the wall `wall` metres either side of the edge. The floor is `slot` metres either side of the channel before any widening, so the river the drain routes down it stays on it; the rag scales the widening alone, so a slot stays a clean crack and a wide canyon's walls are bitten back into bays and spurs.
    // A deep canyon's wall is battered back in proportion to its height: a sheer one a couple of hundred metres tall is a step the 8 m base cannot hold (check-v3's base against fine), and it is the scarp remap's to stand up at read time.
    const wall = Math.max(S.wall, S.batter * (cap - floor))
    const width = S.slot + wall + Math.min(S.widthMax, S.widen * Math.sqrt(v[2] / 1e6)) * (1 + S.rag * mesa.fbm(v[3] / S.ragScale, v[4] / S.ragScale, 4))
    const e = (v[0] - width) / wall
    let m = smoothstep(-1, 1, e)
    // Pinnacles: spots standing out of the floor off a wall, at most `pinHeight` tall, so a deep canyon's are towers and not needles thinner than a texel of the base.
    const near = 1 - smoothstep(0, S.pinReach * width, -e * wall)
    if (near > 0 && e < 0) m = Math.max(m, Math.min(1, S.pinHeight / (cap - floor)) * near * smoothstep(S.pinCut, S.pinCut + 0.12, pin.simplex2(x / S.pin, z / S.pin)))
    return floor + m * (cap - floor)
  }
}

function jungleOp(H, n, cell, seed, S, valley, half) {
  const trend = trendOf(H, n, cell, S.trend)
  const v = new Float64Array(5)
  const hill = scatter(seed * 7 + 641, S.hillSpacing, half)
  const lumpy = new Noise(seed * 7 + 643)
  return (x, z, h, c) => {
    const base = trend[c]
    const lump = 1 + S.hillLump * lumpy.fbm(x / S.hillLumpScale, z / S.hillLumpScale, 3)
    // Tower hills: a haystack on a jittered grid, round-topped and steepening to its foot, the tallest at a point winning.
    let top = 0
    hill(x, z, (px, pz, r1, r2) => {
      const rho = (lump * Math.hypot(x - px, z - pz)) / (S.hillSpacing * (S.hillRadius[0] + (S.hillRadius[1] - S.hillRadius[0]) * r1))
      if (rho < 1) top = Math.max(top, S.hill * (0.5 + 0.5 * r2) * (1 - rho * rho) ** S.hillShape)
    })
    const f = base + S.gain * (h - base) * (1 + top / S.hill) + top
    // A gorge down every channel, deeper as the catchment grows, its floor cut from the channel's own flooded height so it drains, its walls `wall` metres up per metre out.
    valley(x, z, v)
    const depth = Math.min(S.gorgeMax, S.gorge * (S.gorgeBase + Math.sqrt(v[2] / 1e6)))
    const cut = v[1] - depth + S.wall * Math.max(0, v[0] - S.gorgeFloor)
    return smin(f, cut, S.rim)
  }
}

/** A jittered grid of `spacing` metres: `scatter(...)(x, z, each)` calls each(px, pz, r1, r2) for the point in the cell under (x, z) and its eight neighbours, two uniform draws riding with each point. */
export function scatter(salt, spacing, half) {
  const g = Math.ceil((2 * half) / spacing) + 2
  const pts = new Float32Array(g * g * 4)
  for (let k = 0; k < g * g; k++) {
    let a = (Math.imul(k, 374761393) + Math.imul(salt | 0, 1442695041)) | 0
    const rand = () => {
      a = Math.imul(a ^ (a >>> 15), 2246822519)
      a = Math.imul(a ^ (a >>> 13), 3266489917)
      a ^= a >>> 16
      return (a >>> 0) / 4294967296
    }
    pts[k * 4] = ((k % g) + rand()) * spacing - half
    pts[k * 4 + 1] = (((k / g) | 0) + rand()) * spacing - half
    pts[k * 4 + 2] = rand()
    pts[k * 4 + 3] = rand()
  }
  return (x, z, each) => {
    const I = Math.floor((x + half) / spacing)
    const J = Math.floor((z + half) / spacing)
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const i = I + di
        const j = J + dj
        if (i < 0 || j < 0 || i >= g || j >= g) continue
        const k = (j * g + i) * 4
        each(pts[k], pts[k + 1], pts[k + 2], pts[k + 3])
      }
    }
  }
}

function snowOp(H, n, cell, seed, S, half, fine) {
  const ridge = new Noise(seed * 7 + 653)
  const smooth = trendOf(H, n, cell, 400)
  const top = smooth.reduce((a, b) => (b > a ? b : a), 0)
  const ramp = (h) => smoothstep(top - 2 * S.ramp - 200, top - S.ramp, h)
  const peaks = (x, z, h) => h + S.peak * ramp(h) * (ridge.ridged(x / S.peakScale, z / S.peakScale, 5, 2, 0.5, 0.08) - 0.35)
  const g = Math.ceil((2 * half) / S.cirque)
  const cirques = new Map()
  const at = (i, j) => {
    const key = j * g + i
    if (cirques.has(key)) return cirques.get(key)
    let q = null
    let hash = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed | 0, 1442695041)) | 0
    const rand = () => {
      hash = Math.imul(hash ^ (hash >>> 15), 2246822519)
      hash ^= hash >>> 13
      return (hash >>> 0) / 4294967296
    }
    if (rand() < S.cirqueShare) {
      const px = (i + 0.2 + 0.6 * rand()) * S.cirque - half
      const pz = (j + 0.2 + 0.6 * rand()) * S.cirque - half
      const ci = Math.round((px + half) / cell)
      const cj = Math.round((pz + half) / cell)
      if (ci > 1 && cj > 1 && ci < n - 2 && cj < n - 2) {
        const dx = smooth[cj * n + ci + 1] - smooth[cj * n + ci - 1]
        const dz = smooth[(cj + 1) * n + ci] - smooth[(cj - 1) * n + ci]
        const len = Math.hypot(dx, dz)
        if (len > 0 && ramp(smooth[cj * n + ci]) > 0.3) {
          const mx = px - (dx / len) * S.cirqueRadius * 0.7
          const mz = pz - (dz / len) * S.cirqueRadius * 0.7
          const mi = Math.round((mx + half) / cell)
          const mj = Math.round((mz + half) / cell)
          q = { x: px, z: pz, ux: -dx / len, uz: -dz / len, floor: peaks(mx, mz, H[mj * n + mi]) }
        }
      }
    }
    cirques.set(key, q)
    return q
  }
  return (x, z, h, c) => {
    let f = peaks(x, z, h)
    const I = Math.floor((x + half) / S.cirque)
    const J = Math.floor((z + half) / S.cirque)
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const q = at(I + di, J + dj)
        if (!q) continue
        const a = ((x - q.x) * q.ux + (z - q.z) * q.uz) / S.cirqueRadius
        const b = ((z - q.z) * q.ux - (x - q.x) * q.uz) / S.cirqueRadius
        const rho = Math.hypot(a < 0 ? a : a / S.cirqueOpen, b)
        if (rho >= 1.5) continue
        // The bowl keeps the texel-scale grain, or its floor is a smooth pan that reads as a lake bed; any coarser relief on it is a pit the drain has to dig out.
        const wall = q.floor + S.cirqueTilt * S.cirqueRadius * (0.7 - a) + S.cirqueWall * rho ** 3 + h - fine[c]
        f = smin(f, wall, 8)
      }
    }
    return f
  }
}

/** A minimum with its crease rounded over `k` metres. */
function smin(a, b, k) {
  const t = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (t * t * k) / 4
}
