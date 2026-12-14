// The v11 island's first layers. Macro: a mild cone under octaves of jitter inside a ragged coast, so the island is a range of mountains. Sectors: about ten, each a mountain and its skirts, ordered from the start cove to the summit. Biomes: every sector holds a patch of each, placed by affinity. Land: each biome's landform deformed out of the macro. T is the elevation the plan cuts its rooms from. Metres, origin at the island's centre, x east, z south. Design: design/pocket/14-terrain-v9.md. Three-free.
import { noise2, fbm2, ridged2, cell2, clamp, lerp, smoothstep } from './noise.js'

export const HALF = 1700 // the world square is [-HALF, HALF] on x and z
export const FOREST = 0, CANYON = 1, JUNGLE = 2, DESERT = 3, SWAMP = 4, SNOW = 5
export const SECTORS = 10
export const LAYERS = ['macro', 'land', 'sculpt', 'rooms', 'joined'] // what makePlan can stop at; each is baked under its own name

// keep: share of the site lattice kept (fewer sites, larger cells). cells: room size in cells [min, max], most near min. tol: how far (m) a cell may sit off its room's plane. shelf: random offset of a room's plane (m). tj: random tilt added to it. gmax: steepest plane (rise over run), well under the 25 degrees a floor may stand at (16-terrain-v11.md, The slope band). coast: how much of the shore is beach (0..1).
export const BIOMES = [
  { name: 'forest', keep: 0.85, cells: [2, 34], tol: 1.7, shelf: 1.7, tj: 0.15, gmax: 0.24, coast: 0.6 },
  { name: 'canyon', keep: 0.62, cells: [3, 70], tol: 1.3, shelf: 1.3, tj: 0.05, gmax: 0.22, coast: 0.1 },
  { name: 'jungle', keep: 1, cells: [1, 16], tol: 1.5, shelf: 1.5, tj: 0.13, gmax: 0.24, coast: 0.35 },
  { name: 'desert', keep: 0.5, cells: [4, 160], tol: 2.4, shelf: 1.1, tj: 0.05, gmax: 0.16, coast: 0.7 },
  { name: 'swamp', keep: 0.8, cells: [2, 24], tol: 0.6, shelf: 0.1, tj: 0.004, gmax: 0.03, coast: 0.8 },
  { name: 'snow', keep: 0.75, cells: [1, 22], tol: 1.8, shelf: 1.6, tj: 0.15, gmax: 0.24, coast: 0.2 },
]

const R0 = 1150 // the mean distance (m) from the centre to the shore
const OCT = [[820, 210], [410, 120], [205, 55], [102, 20], [51, 7]] // the jitter: [wavelength, amplitude] in metres
const CR = 4, AR = 8 // the coast raster's cell (m) and the atlas's
const LEAD = 0.34 // a sector's lead biome's share of it; the other five split the rest
const SEA_SWAMP = 4.3 // the lowest a swamp's water stands (m above the sea)
const SWAMP_RISE = 16 // how far above its seed a lead swamp's patch may climb (m of smoothed macro)

/** A min-heap of (key, value) pairs. */
function heap() {
  const hk = [], hv = []
  return {
    get size() { return hk.length },
    push(k, v) { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const u = (i - 1) >> 1; if (hk[u] <= k) break; hk[i] = hk[u]; hv[i] = hv[u]; i = u } hk[i] = k; hv[i] = v },
    pop() { const top = hv[0], k = hk.pop(), v = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = k; hv[i] = v } return top },
    top() { return hk[0] },
  }
}

/** Chamfer distances (in cells) over an n x n grid, relaxed in place from whatever finite values d holds. */
function chamfer(d, n) {
  const D = Math.SQRT2
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i
    let v = d[k]
    if (i > 0) v = Math.min(v, d[k - 1] + 1)
    if (j > 0) { v = Math.min(v, d[k - n] + 1); if (i > 0) v = Math.min(v, d[k - n - 1] + D); if (i < n - 1) v = Math.min(v, d[k - n + 1] + D) }
    d[k] = v
  }
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
    const k = j * n + i
    let v = d[k]
    if (i < n - 1) v = Math.min(v, d[k + 1] + 1)
    if (j < n - 1) { v = Math.min(v, d[k + n] + 1); if (i < n - 1) v = Math.min(v, d[k + n + 1] + D); if (i > 0) v = Math.min(v, d[k + n - 1] + D) }
    d[k] = v
  }
  return d
}

export function makeWorld(seed = 1) {
  const S = seed * 1000
  const rot = OCT.map((_, o) => [Math.cos(o * 2.39996), Math.sin(o * 2.39996)])

  /** Landness: about 1 at the centre, 0 on the coast, negative at sea. Two-dimensional noise on a radial fall, so the coast folds into bays, peninsulas and islets. */
  function landC(x, z) {
    const wx = x + 70 * noise2(x / 380, z / 380, S + 4), wz = z + 70 * noise2(x / 380, z / 380, S + 5)
    const r = Math.hypot(wx, wz) + 1e-9, cx = wx / r, cz = wz / r
    const R = R0 * (1 + 0.15 * noise2(cx * 1.1, cz * 1.1, S + 2) + 0.07 * noise2(cx * 2.9, cz * 2.9, S + 3))
    return 1 - r / R + 0.24 * noise2(x / 520, z / 520, S + 6) + 0.13 * noise2(x / 210, z / 210, S + 7) + 0.045 * noise2(x / 80, z / 80, S + 8) - 1.2 * smoothstep(HALF - 200, HALF - 40, Math.max(Math.abs(x), Math.abs(z)))
  }

  const mo = { h: 0, low: 0 }
  /** The macro height at (x, z): h in full, low without the fine jitter. Returns a shared object. */
  function macro(x, z) {
    const c = landC(x, z), cone = 16 + 150 * clamp(c, 0, 1.3) ** 1.2, ease = 0.2 + 0.8 * smoothstep(0, 0.28, c), base = 6 + 30 * Math.max(c, 0)
    let j = 0, jl = 0
    for (let o = 0; o < OCT.length; o++) {
      const [l, a] = OCT[o], [co, si] = rot[o], v = a * noise2((x * co - z * si) / l, (x * si + z * co) / l, S + 20 + o)
      j += v
      if (o < 2) jl += v
    }
    // Hollows bottom out on a floor that rises inland: flats for the swamps and deserts, never an inland sea.
    const soft = (v) => { const d = v - base; return base + 0.5 * (d + Math.sqrt(d * d + 144)) }
    mo.h = soft(cone + ease * j); mo.low = soft(cone + ease * jl)
    return mo
  }

  // The coast raster: signed metres to the shoreline, positive on land.
  const CN = Math.ceil((2 * HALF) / CR), coastD = new Float32Array(CN * CN)
  {
    const c = new Float32Array(CN * CN), a = new Float32Array(CN * CN).fill(1e9), b = new Float32Array(CN * CN).fill(1e9)
    for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) c[j * CN + i] = landC(-HALF + (i + 0.5) * CR, -HALF + (j + 0.5) * CR)
    // Cells beside the shoreline start from their landness over its gradient, so the line is smooth and not a staircase.
    for (let j = 1; j < CN - 1; j++) for (let i = 1; i < CN - 1; i++) {
      const k = j * CN + i, v = c[k]
      if ((v > 0) === (c[k - 1] > 0) && (v > 0) === (c[k + 1] > 0) && (v > 0) === (c[k - CN] > 0) && (v > 0) === (c[k + CN] > 0)) continue
      const g = Math.hypot(c[k + 1] - c[k - 1], c[k + CN] - c[k - CN]) / 2, d = Math.min(Math.abs(v) / Math.max(g, 1e-6), 1.5)
      if (v > 0) a[k] = d; else b[k] = d
    }
    chamfer(a, CN); chamfer(b, CN)
    for (let k = 0; k < CN * CN; k++) coastD[k] = (c[k] > 0 ? a[k] : -b[k]) * CR
  }
  /** Bilinear sample of an n x n raster of cell size res. */
  const sample = (f, n, res, x, z) => {
    const fx = clamp((x + HALF) / res - 0.5, 0, n - 1.001), fz = clamp((z + HALF) / res - 0.5, 0, n - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * n + i
    return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + n] * (1 - u) + f[k + n + 1] * u) * v
  }
  /** Metres to the shoreline: positive on land, negative at sea. */
  const coast = (x, z) => sample(coastD, CN, CR, x, z)

  // The atlas: per 8 m cell its macro height, sector and biome.
  const AN = Math.ceil((2 * HALF) / AR), NA = AN * AN, aH = new Float32Array(NA), aD = new Float32Array(NA), aSec = new Int8Array(NA).fill(-1), aBio = new Int8Array(NA).fill(-1)
  const ax = (k) => -HALF + ((k % AN) + 0.5) * AR, az = (k) => -HALF + (Math.floor(k / AN) + 0.5) * AR
  for (let k = 0; k < NA; k++) { aD[k] = coast(ax(k), az(k)); aH[k] = aD[k] > -130 ? macro(ax(k), az(k)).h : 0 }
  const isLand = (k) => aD[k] > 0
  // Hs: the macro blurred over about 90 m, for finding mountains and judging slope. aSand: blurred over about 300 m, the ground a desert's sand lies on, gentle enough to walk under its dunes.
  const [aHs, aSand] = (() => {
    const blur = (src, R) => { const out = new Float32Array(NA); for (let j = 0; j < AN; j++) { let s = 0; for (let i = -R; i < AN; i++) { if (i + R < AN) s += src[j * AN + i + R]; if (i - R - 1 >= 0) s -= src[j * AN + i - R - 1]; if (i >= 0) out[j * AN + i] = s / (Math.min(AN - 1, i + R) - Math.max(0, i - R) + 1) } } return out }
    const tr = (src) => { const out = new Float32Array(NA); for (let j = 0; j < AN; j++) for (let i = 0; i < AN; i++) out[i * AN + j] = src[j * AN + i]; return out }
    const smear = (src, R) => tr(blur(tr(blur(src, R)), R))
    return [smear(aH, 5), smear(smear(smear(aH, 16), 16), 16)]
  })()
  const NB8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2]]

  // Sectors: seeded on the mountains (the highest blurred tops, kept apart), then grown downhill from all at once, each handicapped until their areas about agree. Climbing costs more than descending, so the borders settle in the valleys.
  const sectors = []
  {
    const tops = []
    for (let j = 8; j < AN - 8; j++) for (let i = 8; i < AN - 8; i++) {
      const k = j * AN + i
      if (aD[k] < 60) continue
      let top = true
      for (let dj = -8; dj <= 8 && top; dj += 2) for (let di = -8; di <= 8; di += 2) if (aHs[k + dj * AN + di] > aHs[k]) { top = false; break }
      if (top) tops.push(k)
    }
    tops.sort((p, q) => aHs[q] - aHs[p])
    const seeds = [], apart = (k, m) => seeds.every((s) => Math.hypot(ax(s) - ax(k), az(s) - az(k)) >= m)
    for (const k of tops) if (seeds.length < SECTORS && apart(k, 520)) seeds.push(k)
    while (seeds.length < SECTORS) {
      // Too few mountains: the land furthest from every seed takes the next.
      let best = -1, bd = 0
      for (let k = 0; k < NA; k += 3) { if (aD[k] < 40) continue; let d = 1e9; for (const s of seeds) d = Math.min(d, Math.hypot(ax(s) - ax(k), az(s) - az(k))); if (d > bd) { bd = d; best = k } }
      seeds.push(best)
    }
    let landCells = 0
    for (let k = 0; k < NA; k++) if (isLand(k)) landCells++
    const w = new Float64Array(SECTORS), dist = new Float64Array(NA), area = new Float64Array(SECTORS), target = landCells / SECTORS
    for (let round = 0; round < 14; round++) {
      dist.fill(Infinity); aSec.fill(-1); area.fill(0)
      const H = heap()
      seeds.forEach((k, s) => { dist[k] = w[s]; aSec[k] = s; H.push(w[s], k) })
      while (H.size) {
        const key = H.top(), k = H.pop()
        if (key > dist[k]) continue
        const i = k % AN, j = (k - i) / AN
        for (const [di, dj, l] of NB8) {
          const ni = i + di, nj = j + dj
          if (ni < 0 || nj < 0 || ni >= AN || nj >= AN) continue
          const q = nj * AN + ni
          if (aD[q] < -120) continue
          const d = key + l * AR * (isLand(q) ? 1 : 3) + 3 * Math.max(0, aHs[q] - aHs[k])
          if (d < dist[q]) { dist[q] = d; aSec[q] = aSec[k]; H.push(d, q) }
        }
      }
      for (let k = 0; k < NA; k++) if (isLand(k) && aSec[k] >= 0) area[aSec[k]]++
      if (round < 13) for (let s = 0; s < SECTORS; s++) w[s] += 110 * clamp(area[s] / target - 1, -1, 1.5)
    }
    // Order: from the lowest coastal mountain outward through neighbours, lowest first, the summit last.
    const peak = new Float64Array(SECTORS), coastal = new Uint8Array(SECTORS), touch = Array.from({ length: SECTORS }, () => new Set())
    for (let k = 0; k < NA; k++) {
      const s = aSec[k]
      if (s < 0 || !isLand(k)) continue
      peak[s] = Math.max(peak[s], aH[k])
      if (aD[k] < 30) coastal[s] = 1
      for (const q of [k + 1, k + AN]) if (q < NA && isLand(q) && aSec[q] >= 0 && aSec[q] !== s) { touch[s].add(aSec[q]); touch[aSec[q]].add(s) }
    }
    const ids = [...Array(SECTORS).keys()], summit = ids.reduce((a, b) => (peak[b] > peak[a] ? b : a))
    const first = ids.filter((s) => coastal[s] && s !== summit).reduce((a, b) => (peak[b] < peak[a] ? b : a))
    const order = [first]
    while (order.length < SECTORS - 1) {
      const open = ids.filter((s) => s !== summit && !order.includes(s)), near = open.filter((s) => order.some((o) => touch[o].has(s)))
      order.push((near.length ? near : open).reduce((a, b) => (peak[b] < peak[a] ? b : a)))
    }
    order.push(summit)
    const rank = new Int8Array(SECTORS)
    order.forEach((s, i) => { rank[s] = i })
    for (let k = 0; k < NA; k++) if (aSec[k] >= 0) aSec[k] = rank[aSec[k]]
    order.forEach((s, i) => sectors.push({ id: i, x: ax(seeds[s]), z: az(seeds[s]), peak: peak[s], cells: area[s], coastal: !!coastal[s], touch: [...touch[s]].map((t) => rank[t]).sort((a, b) => a - b), lead: 0, share: new Array(BIOMES.length).fill(0) }))
  }

  // Biomes: in each sector six patches grow at once from seeds set where each biome fits best, the one furthest behind its quota taking its best frontier cell, so every patch is one piece.
  {
    const slope = new Float32Array(NA), hn = new Float32Array(NA)
    for (let k = AN; k < NA - AN; k++) slope[k] = Math.min(1, Math.hypot(aHs[k + 1] - aHs[k - 1], aHs[k + AN] - aHs[k - AN]) / (2 * AR) / 0.55)
    const cellsOf = sectors.map(() => [])
    for (let k = 0; k < NA; k++) if (isLand(k) && aSec[k] >= 0) cellsOf[aSec[k]].push(k)
    for (const list of cellsOf) { const by = [...list].sort((p, q) => aH[p] - aH[q]); by.forEach((k, i) => { hn[k] = i / by.length }) }
    const AFF = [
      () => 0.5,
      (k) => 0.75 * slope[k] + 0.25 * (1 - Math.abs(hn[k] - 0.6) * 2),
      (k) => 0.6 * slope[k] + 0.4 * (1 - hn[k]),
      (k) => 0.7 * (1 - slope[k]) + 0.3 * (1 - Math.abs(hn[k] - 0.4) * 2),
      (k) => 0.55 * (1 - hn[k]) + 0.45 * (1 - slope[k]),
      (k) => hn[k],
    ]
    // Leads: the start is forest and the summit snow; the rest go to whichever sector suits them most, two sectors each.
    const slots = [0, 2, 2, 2, 2, 0], mean = cellsOf.map((list) => AFF.map((f) => list.reduce((a, k) => a + f(k), 0) / list.length))
    sectors[0].lead = FOREST; sectors[SECTORS - 1].lead = SNOW
    const taken = new Set([0, SECTORS - 1])
    while (taken.size < SECTORS) {
      let bs = -1, bb = -1, bv = -1e9
      for (let s = 0; s < SECTORS; s++) if (!taken.has(s)) for (let b = 0; b < 6; b++) if (slots[b] > 0 && mean[s][b] - mean.reduce((a, m) => a + m[b], 0) / SECTORS > bv) { bv = mean[s][b] - mean.reduce((a, m) => a + m[b], 0) / SECTORS; bs = s; bb = b }
      sectors[bs].lead = bb; slots[bb]--; taken.add(bs)
    }
    const ORDER = [SNOW, SWAMP, CANYON, DESERT, JUNGLE, FOREST]
    cellsOf.forEach((list, s) => {
      const R = Math.sqrt((list.length * AR * AR) / Math.PI), seeds = new Array(6).fill(-1), n = list.length
      for (const b of ORDER) {
        let best = -1, bv = -1e9
        for (const k of list) {
          if (aD[k] < 24) continue
          let v = AFF[b](k)
          for (const q of seeds) if (q >= 0) v -= 1.3 * Math.exp(-Math.hypot(ax(q) - ax(k), az(q) - az(k)) / (0.4 * R))
          if (v > bv) { bv = v; best = k }
        }
        seeds[b] = best
      }
      const quota = BIOMES.map((_, b) => n * (b === sectors[s].lead ? LEAD : (1 - LEAD) / 5)), count = new Array(6).fill(0), H = BIOMES.map(() => heap())
      const pri = (b, k) => -(AFF[b](k) - 0.8 * Math.hypot(ax(seeds[b]) - ax(k), az(seeds[b]) - az(k)) / R + 0.12 * noise2(ax(k) / 90, az(k) / 90, S + 60 + b))
      for (let b = 0; b < 6; b++) H[b].push(-9, seeds[b])
      // A swamp is one level sheet of water: past its even share it stops at ground well above its seed, and the others split what it leaves.
      let full = false
      for (let left = n; left > 0;) {
        let b = -1
        for (let q = 0; q < 6; q++) if (H[q].size && !(q === SWAMP && full) && (b < 0 || count[q] / quota[q] < count[b] / quota[b])) b = q
        if (b < 0) { if (!full) break; full = false; continue }
        const k = H[b].pop()
        if (aBio[k] >= 0) continue
        if (b === SWAMP && count[b] > (n * (1 - LEAD)) / 5 && aHs[k] > aHs[seeds[b]] + SWAMP_RISE) { full = true; continue }
        aBio[k] = b; count[b]++; left--
        for (const q of [k - 1, k + 1, k - AN, k + AN]) if (aBio[q] < 0 && aSec[q] === s && isLand(q)) H[b].push(pri(b, q), q)
      }
      for (let b = 0; b < 6; b++) sectors[s].share[b] = count[b] / n
    })
    // Land the growth never reached (islets, slivers past a neck) and the sea's fringe take the nearest patch's biome.
    const q = []
    for (let k = 0; k < NA; k++) if (aBio[k] >= 0) q.push(k)
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % AN
      for (const p of [i > 0 ? k - 1 : -1, i < AN - 1 ? k + 1 : -1, k - AN, k + AN]) if (p >= 0 && p < NA && aBio[p] < 0 && aD[p] > -130) { aBio[p] = aBio[k]; q.push(p) }
    }
  }

  // Per biome, signed metres to its patches' edge (positive inside). Swamp patches each hold their own water level, spread out past their edges for the blend.
  const sd = BIOMES.map((_, b) => {
    const inn = new Float32Array(NA), out = new Float32Array(NA)
    for (let k = 0; k < NA; k++) { inn[k] = aBio[k] === b ? 1e9 : 0; out[k] = aBio[k] === b ? 0 : 1e9 }
    chamfer(inn, AN); chamfer(out, AN)
    for (let k = 0; k < NA; k++) inn[k] = (aBio[k] === b ? inn[k] - 0.5 : 0.5 - out[k]) * AR
    return inn
  })
  const aLevel = new Float32Array(NA), swamps = []
  {
    const seen = new Uint8Array(NA), queue = []
    for (let k0 = 0; k0 < NA; k0++) {
      if (aBio[k0] !== SWAMP || !isLand(k0) || seen[k0]) continue
      const cells = [k0]
      seen[k0] = 1
      let shore = false
      for (let h = 0; h < cells.length; h++) {
        const k = cells[h]
        if (aD[k] < 40) shore = true
        for (const [di, dj] of NB8) { const q = k + dj * AN + di; if (q >= 0 && q < NA && aBio[q] === SWAMP && isLand(q) && !seen[q]) { seen[q] = 1; cells.push(q) } }
      }
      const hs = cells.map((k) => aH[k]).sort((a, b) => a - b), level = Math.max(SEA_SWAMP, hs[Math.floor(hs.length * 0.12)])
      let cx = 0, cz = 0
      for (const k of cells) { aLevel[k] = level; cx += ax(k); cz += az(k); queue.push(k) }
      swamps.push({ level, cells: cells.length, x: cx / cells.length, z: cz / cells.length, shore })
    }
    for (let h = 0; h < queue.length; h++) {
      const k = queue[h], i = k % AN
      for (const p of [i > 0 ? k - 1 : -1, i < AN - 1 ? k + 1 : -1, k - AN, k + AN]) if (p >= 0 && p < NA && !aLevel[p]) { aLevel[p] = aLevel[k]; queue.push(p) }
    }
  }
  /** The water level (m) of the swamp at or nearest (x, z). */
  const waterAt = (x, z) => sample(aLevel, AN, AR, x, z)

  // Layer 3, one function per biome: the macro M (Ml without its fine jitter) deformed into that biome's landform. e: metres inside the patch (negative outside, where the blend still asks). D: metres from the sea.
  /** How far (m) a desert mesa stands over the sand at (x, z): 0 off one. */
  const mesa = (x, z) => {
    const wx = x + 26 * noise2(x / 110, z / 110, S + 42), wz = z + 26 * noise2(x / 110, z / 110, S + 43)
    const c = cell2(wx / 170, wz / 170, S + 44), id = c[2]
    return ((id >>> 4) & 255) >= 14 ? 0 : (12 + 20 * (((id >>> 13) & 255) / 255)) * smoothstep(-2, 2, (c[1] - c[0]) * 85 - 34 + 9 * noise2(x / 40, z / 40, S + 45))
  }
  const LAND = [
    // Forest: rolling hills; its scarps are the plan's tilted rooms.
    (x, z, M, e, D) => M + 6 * fbm2(x / 80, z / 80, S + 30, 2) * smoothstep(20, 160, D),
    // Canyon: plateaus, each near the macro at its own middle, with slots cut between most of them down to a floor that follows the land. The walls bow out and are bitten into along their length; some stand plumb and some lie back in long slants; rubble banks up against the foot of most.
    (x, z, M) => {
      const wx = x + 20 * noise2(x / 90, z / 90, S + 31) + 8 * noise2(x / 34, z / 34, S + 131), wz = z + 20 * noise2(x / 90, z / 90, S + 32) + 8 * noise2(x / 34, z / 34, S + 132)
      const c = cell2(wx / 150, wz / 150, S + 33), gap = (c[1] - c[0]) * 75, id1 = c[2], id2 = c[3], Mc = macro(c[4] * 150, c[5] * 150).h
      const top = Mc + (((id1 >>> 8) & 255) / 255 - 0.5) * 22 + 0.25 * (M - Mc)
      if ((((id1 ^ id2) >>> 5) & 255) >= 165) return top
      const hw = 9 + 16 * (0.5 + 0.5 * noise2(x / 140, z / 140, S + 34)), slant = 2.5 + 16 * Math.max(0, noise2(x / 170, z / 170, S + 35))
      const floor = Math.max(2.5, M - 30 - 30 * (0.5 + 0.5 * noise2(x / 300, z / 300, S + 36)))
      const low = Math.min(floor, top), bank = 0.32 * (top - low) * smoothstep(-0.25, 0.4, noise2(x / 120, z / 120, S + 133)), run = 2.6 * bank + 1
      const rubble = bank * clamp((gap - (hw - slant - run)) / run, 0, 1) * (1 + 0.2 * noise2(x / 8, z / 8, S + 134))
      return lerp(low + rubble, top, smoothstep(hw - slant, hw + slant, gap))
    },
    // Jungle: a floor sunk below the macro under remnants of a higher surface, standing as pillars of many thicknesses whose tops nearly agree. Both die out at the patch's edge.
    (x, z, M, e) => {
      const deep = smoothstep(0, 45, e), floor = M - 14 * deep, gap = (20 + 26 * (0.5 + 0.5 * noise2(x / 230, z / 230, S + 37))) * deep
      if (gap < 6) return floor
      const wx = x + 7 * noise2(x / 30, z / 30, S + 38), wz = z + 7 * noise2(x / 30, z / 30, S + 39)
      const c = cell2(wx / 46, wz / 46, S + 40), id = c[2]
      if (((id >>> 3) & 255) < 95) return floor
      const rad = 46 * (0.15 + 0.27 * (((id >>> 12) & 255) / 255)) * (1 + 0.22 * noise2(x / 9, z / 9, S + 41))
      return lerp(floor, floor + gap + (((id >>> 20) & 255) / 255) * 8 - 4, smoothstep(rad + 1.5, rad - 1.5, c[0] * 46))
    },
    // Desert: the macro with all but its broadest swells ironed out, and a rare flat mesa; the dunes are the plan's (plan.js, Sand).
    (x, z) => sample(aSand, AN, AR, x, z) + mesa(x, z),
    // Swamp: flat ground about its patch's water, islets standing just clear of it and shallows lying under it to wade, banked up at the patch's edge so the water is held.
    (x, z, M, e) => { const u = noise2(x / 150, z / 150, S + 46) + 0.45 * noise2(x / 47, z / 47, S + 47); return waterAt(x, z) + (u > -0.1 ? 0.3 + 1.5 * smoothstep(-0.1, 0.7, u) : -0.2 - 0.5 * smoothstep(-0.1, -0.6, u)) + 2.4 * smoothstep(28, 4, e) },
    // Snow: the macro under ridged relief that grows inward from the patch's edge, valleys flattened and crests sharpened.
    (x, z, M, e) => {
      const wx = x + 30 * noise2(x / 120, z / 120, S + 48), wz = z + 30 * noise2(x / 120, z / 120, S + 49)
      return M + (16 + 84 * (1 - Math.exp(-Math.max(e, 0) / 60))) * (ridged2(wx / 170, wz / 170, S + 47, 4) ** 2.1 - 0.18)
    },
  ]

  const es = new Float64Array(BIOMES.length)
  /** Fills es with each biome's signed edge distance at (x, z), read through a warp so the patch borders wander. Returns the biome standing here. */
  function patch(x, z) {
    const wx = x + 9 * noise2(x / 55, z / 55, S + 50), wz = z + 9 * noise2(x / 55, z / 55, S + 51)
    let b = 0
    for (let q = 0; q < BIOMES.length; q++) { es[q] = sample(sd[q], AN, AR, wx, wz); if (es[q] > es[b]) b = q }
    return b
  }

  /** Target elevation: each biome's landform, blended across the patch borders. layer 'macro' returns the macro alone. */
  function T(x, z, layer) {
    const m = macro(x, z), M = m.h, Ml = m.low
    if (layer === 'macro') return Math.max(M, 1.5)
    const D = coast(x, z), W = 34 + 26 * (0.5 + 0.5 * noise2(x / 310, z / 310, S + 52))
    patch(x, z)
    let h = 0, tot = 0, wS = 0, bank = 0
    for (let b = 0; b < BIOMES.length; b++) {
      const g = smoothstep(-W, W, es[b])
      if (g < 0.004) continue
      const l = LAND[b](x, z, M, es[b], D, Ml)
      if (b === SWAMP) { wS = g; bank = l }
      h += g * l; tot += g
    }
    if (!tot) return Math.max(M, 1.5)
    h /= tot
    // Nothing inside a swamp lies under its own ground, and the land outside falls away from it no faster than a bank: the water is held wherever the patch sits.
    if (wS) h = Math.max(h, bank - 0.6 * Math.max(0, -es[SWAMP]))
    // A jagged rim cups most of a swamp's seaward side, so the swamp does not open onto a beach.
    // A swamp by the sea stands behind a rim of crags 3 to 12 m over its water, uneven in height and width and never broken, so the water is held and nothing drops from the swamp to the sea.
    if (wS > 0.15 * tot && D < 62) { const wide = 30 + 30 * (0.5 + 0.5 * noise2(x / 90, z / 90, S + 53)); h += smoothstep(0.15, 0.6, wS / tot) * smoothstep(3, 11, D) * smoothstep(wide, wide - 16, D) * (3.5 + 8.5 * ridged2(x / 34, z / 34, S + 54, 2)) }
    return Math.max(h, 1.5)
  }

  /** Biome id at (x, z), given its T: swamp ground standing well clear of the water (the rim, the crags at its edge) is forest. */
  function biomeAt(x, z, t) {
    const b = patch(x, z)
    return b === SWAMP && t > waterAt(x, z) + 2 ? FOREST : b
  }

  /** The sector (0 the start, SECTORS - 1 the summit) at (x, z), or -1 out at sea. */
  const sectorAt = (x, z) => aSec[clamp(Math.floor((z + HALF) / AR), 0, AN - 1) * AN + clamp(Math.floor((x + HALF) / AR), 0, AN - 1)]

  /** The height no ground may pass near the coast: a beach or a sea cliff, and the sea bed beyond; inland it climbs clear of any land. A beach is a strand 3.5 to 10 m wide climbing to 0.9 m, then a gentle slope inland. Beach or cliff is chosen by the biomes about (blended over 70 m, so the cap never steps at a patch border) and by noise along the coast, about half and half (BEACH); only where the macro stands STEEP over the slope is the shore a cliff of about that height whatever they say. A cliff's pitch, height and line all vary along the shore, its line by ribs and bays of a few metres; a swamp and the ground round it always meet the sea at a cliff. A cliff stands with its foot under water. With sea (for the plan's floors), a cliff's own ramp is lifted off the cap, and sea is filled with [metres to the cliff's line, positive on land; the sea bed; how much of a cliff stands here, 0..1], so the plan can make the sea a neighbour and the cliff a face. With guide, the height the plan seats its sites at: a cliff's whole height climbs as a broken slope and not as a wall, so the rooms cut from it stand as ledges up the cliff with a riser between each, the lowest a shelf of rock a few metres over the sea, in places up to 30 m deep. */
  const BEACH = -0.28, STEEP = 34
  let shX = NaN, shZ = NaN, shUp = 0, shP = 3, shW = 0, shG = 1, shH = 0, shK = 1, shF = 0, shB = 6, shS = 0.14
  function shore(x, z, guide, sea) {
    const D = coast(x, z)
    if (D <= -28) { if (sea) sea[2] = 0; return Math.max(-16, D * 0.21) }
    if (x !== shX || z !== shZ) {
      shX = x; shZ = z
      let dry = 1, beachy = 0.5, over = 0
      if (D < 220) {
        const near = smoothstep(220, 150, D)
        let w = 0, c = 0
        patch(x, z)
        dry = smoothstep(-12, -45, es[SWAMP])
        for (let q = 0; q < BIOMES.length; q++) { const g = smoothstep(-70, 70, es[q]); w += g; c += g * BIOMES[q].coast }
        if (w > 0) beachy = lerp(0.5, c / w, near)
        over = 0.8 * Math.max(0, macro(x, z).low - 0.14 * D - STEEP) * near
      }
      shUp = Math.max(83 * Math.max(0, BEACH - (beachy * 2 - 1 + 0.9 * noise2(x / 210, z / 210, S + 55) + 0.25 * noise2(x / 60, z / 60, S + 56))), over) + 200 * (1 - dry)
      shB = 3.5 + 6.5 * (0.5 + 0.5 * noise2(x / 50, z / 50, S + 67)); shS = 0.08 + 0.12 * (0.5 + 0.5 * noise2(x / 140, z / 140, S + 68))
      shP = 3 + 3 * (0.5 + 0.5 * noise2(x / 130, z / 130, S + 57)) ** 2
      shH = 2.2 + 3 * (0.5 + 0.5 * noise2(x / 70, z / 70, S + 61)) ** 2 + 4 * Math.max(0, noise2(x / 33, z / 33, S + 63))
      shK = 0.55 + 0.7 * (0.5 + 0.5 * noise2(x / 110, z / 110, S + 62))
      shF = 30 * smoothstep(-0.1, 0.6, noise2(x / 80, z / 80, S + 66))
      // The cliff's line: bays of up to 9 m and ribs of 2, pushed out to sea and never inland, where the sites stand. The push dies out seaward over 24 m, slowly enough that D + shW stays near a true distance to the line (shG: its gradient).
      const A = smoothstep(0.5, 3, shUp) * (2.2 + 3.5 * (1 + noise2(x / 45, z / 45, S + 58)) + 2 * (1 - 2 * Math.abs(noise2(x / 17, z / 17, S + 59))) + 0.2 * noise2(x / 6, z / 6, S + 60)), t = clamp((D + 28) / 24, 0, 1)
      shW = A * t * t * (3 - 2 * t); shG = 1 + 0.25 * A * t * (1 - t)
    }
    const Dw = D + shW, cliff = smoothstep(0.5, 1, shUp), foot = 1.2 * cliff, bed = Math.min(Dw, 0) * 0.21 - foot * smoothstep(-12, -2, Dw), lift = sea ? 60 * cliff : 0
    if (sea) { sea[0] = Dw / shG; sea[1] = bed; sea[2] = cliff }
    if (Dw <= 0) return bed + lift
    const top = (D < shB ? (0.9 * Math.max(D, 0)) / shB : 0.9 + shS * (D - shB)) + shUp + 0.02 * Math.max(0, D - 150) ** 2
    // Behind a cliff, and inland of the beach ramp, only the sites are held to the cap's top: a floor cut to it would lie at the cap's own pitch, which is no tread's.
    return guide ? Math.min(shP * Dw - foot, top, shH + shK * Math.max(D - shF, 0)) : Math.min(shP * Dw - foot + lift, top + 40 * Math.max(smoothstep(0.3, 1.5, shUp), smoothstep(150, 154, D)))
  }

  // Shares of the land, by sector and over the island.
  const share = new Array(BIOMES.length).fill(0)
  { let n = 0; for (let k = 0; k < NA; k++) if (isLand(k) && aBio[k] >= 0) { share[aBio[k]]++; n++ } for (let b = 0; b < share.length; b++) share[b] /= n }

  return { seed, coast, macro, T, mesa, biomeAt, sectorAt, waterAt, shore, sectors, swamps, share, atlas: { n: AN, res: AR, H: aH, D: aD, sector: aSec, biome: aBio } }
}
