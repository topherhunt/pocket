// The v11 island's first layers. Macro: a mild cone that runs on down under the sea, under octaves of jitter that run under it too, so the island is a range of mountains and its coast is wherever that heightmap crosses sea level (y = 0): bays, spits and islands, never a drawn outline (00-requirements.md, locked in). Sectors: about ten, each a mountain and its skirts, ordered from the start cove to the summit. Biomes: every sector holds a patch of each, placed by affinity. Land: each biome's landform deformed out of the macro. Coast: brushes along the shore, beach on the low half and cliff on the hilly half. T is the elevation the plan cuts its rooms from. Metres, origin at the island's centre, x east, z south. Design: design/pocket/16-terrain-v11.md. Three-free.
import { noise2, fbm2, ridged2, cell2, hash2, clamp, lerp, smoothstep } from './noise.js'

export const HALF = 1700 // the world square is [-HALF, HALF] on x and z
export const FOREST = 0, CANYON = 1, JUNGLE = 2, DESERT = 3, SWAMP = 4, SNOW = 5
export const SECTORS = 10
export const LAYERS = ['macro', 'land', 'coast', 'rooms', 'joined'] // what makePlan can stop at; each is baked under its own name

// keep: share of the site lattice kept (fewer sites, larger cells). cells: room size in cells [min, max], most near min. tol: how far (m) a cell may sit off its room's plane. shelf: random offset of a room's plane (m). tj: random tilt added to it. gmax: steepest plane (rise over run), well under the 25 degrees a floor may stand at (16-terrain-v11.md, The slope band). coast: how much of the shore is beach (0..1).
export const BIOMES = [
  { name: 'forest', keep: 0.85, cells: [2, 34], tol: 1.7, shelf: 1.7, tj: 0.15, gmax: 0.24, coast: 0.6 },
  { name: 'canyon', keep: 0.62, cells: [3, 70], tol: 1.3, shelf: 1.3, tj: 0.05, gmax: 0.22, coast: 0.1 },
  { name: 'jungle', keep: 1, cells: [1, 16], tol: 1.5, shelf: 1.5, tj: 0.13, gmax: 0.24, coast: 0.35 },
  { name: 'desert', keep: 0.5, cells: [4, 160], tol: 2.4, shelf: 1.1, tj: 0.05, gmax: 0.16, coast: 0.7 },
  { name: 'swamp', keep: 0.8, cells: [2, 24], tol: 0.6, shelf: 0.1, tj: 0.004, gmax: 0.03, coast: 0.8 },
  { name: 'snow', keep: 0.75, cells: [1, 22], tol: 1.8, shelf: 1.6, tj: 0.15, gmax: 0.24, coast: 0.2 },
]

const R0 = 1150 // the mean distance (m) from the centre to where the bare cone meets the sea
// The jitter: [distance from one bump to the next, height] in metres. A mesh of res metres draws only the octaves at least GRAIN cells long; finer ones would alias into noise.
const OCT = [[820, 210], [410, 120], [205, 55], [102, 20], [51, 7], [25.6, 3.2], [12.8, 1.6], [6.4, 0.8], [3.2, 0.4], [1.6, 0.2]], GRAIN = 3.2
const APRON = 0.35 // how far up the cone (0 the sea, 1 the centre) its foot is bent down to lowland
const SHELF = [6, 30, 120, 1 / 9], OUT = 400 // the sea bed off the bare cone: [the shelf's depth (m), the run (m) it is reached in, its width (m), the fall beyond]; and how far out to sea (m) the jitter dies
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

  // The mesh resolution (m) the jitter is cut for; 0 is all of it. A tile sets it while it is built (grain), so a coarse tile is smooth and does not alias.
  let res = 0
  const mo = { h: 0, low: 0 }
  /** The macro height at (x, z), negative under the sea: h in full, low without the fine jitter. Returns a shared object. */
  function macro(x, z) {
    const wx = x + 70 * noise2(x / 380, z / 380, S + 4), wz = z + 70 * noise2(x / 380, z / 380, S + 5)
    const r = Math.hypot(wx, wz) + 1e-9, cx = wx / r, cz = wz / r, edge = smoothstep(HALF - 300, HALF - 60, Math.max(Math.abs(x), Math.abs(z)))
    // c: 1 at the centre, 0 where the bare cone meets the sea, negative beyond. The cone's foot is a plain round; all the coast's shape is the jitter's.
    const c = 1 - r / (R0 * (1 + 0.15 * noise2(cx * 1.1, cz * 1.1, S + 2) + 0.07 * noise2(cx * 2.9, cz * 2.9, S + 3))) - 1.2 * edge, d = -c * R0
    // The cone's foot is bent down to lowland, a quarter of its own height at the water, so the jitter and not the cone decides where the sea stands.
    const cone = c > 0 ? 150 * Math.min(c, 1.3) ** 1.2 * (0.25 + 0.75 * smoothstep(0, APRON, c)) : -SHELF[0] * smoothstep(0, SHELF[1], d) - SHELF[3] * Math.max(0, d - SHELF[2])
    // The jitter dies out to sea. Its two broadest octaves, the mountains, are eased to 0.3 where the bare cone meets the sea; the rest stand in full there, and they are what cut the coast into coves, spits and islets.
    const out = (c > 0 ? 1 : smoothstep(OUT, 0, d)) * (1 - edge), ease = out * (0.3 + 0.7 * smoothstep(0, 0.28, c))
    let fine = 0, jl = 0
    for (let o = 0; o < OCT.length && OCT[o][0] >= GRAIN * res; o++) {
      const [l, a] = OCT[o], [co, si] = rot[o], v = a * noise2((x * co - z * si) / l, (x * si + z * co) / l, S + 20 + o)
      if (o < 2) jl += ease * v; else fine += out * v
    }
    // Inland, hollows bottom out on a floor that rises with the cone: flats for the swamps and deserts, never an inland sea. Near the coast there is no floor, so the sea runs into the low ground as bays and lagoons.
    const base = 6 + 30 * Math.max(c, 0), held = smoothstep(0.05, 0.22, c), soft = (v) => { const u = v - base; return lerp(v, base + 0.5 * (u + Math.sqrt(u * u + 144)), held) }
    // The floor keeps a share of the fine jitter, the larger near the coast: without it the shore of a floored hollow is the floor's own smooth edge.
    const v = cone + jl + fine, h = soft(v)
    mo.h = h + fine * (0.5 - 0.25 * smoothstep(0.2, 0.4, c)) * smoothstep(0, 20, h - v); mo.low = soft(cone + jl)
    return mo
  }

  // The coast raster: signed metres to the shoreline, positive on land. The shoreline is read off the macro: where it crosses sea level.
  const CN = Math.ceil((2 * HALF) / CR), coastD = new Float32Array(CN * CN)
  {
    const c = new Float32Array(CN * CN), a = new Float32Array(CN * CN).fill(1e9), b = new Float32Array(CN * CN).fill(1e9)
    res = CR
    for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) c[j * CN + i] = macro(-HALF + (i + 0.5) * CR, -HALF + (j + 0.5) * CR).h
    res = 0
    // Cells beside the shoreline start from their height over its gradient, so the line is smooth and not a staircase.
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
  res = AR
  for (let k = 0; k < NA; k++) { aD[k] = coast(ax(k), az(k)); aH[k] = aD[k] > -130 ? macro(ax(k), az(k)).h : 0 }
  res = 0
  const isLand = (k) => aD[k] > 0
  // Hs: the macro blurred over about 90 m, for finding mountains and judging slope. aSand: blurred over about 300 m, the ground a desert's sand lies on, gentle enough to walk under its dunes. aHill: the land's height within about 100 m, which along the shore says how hilly the coast is (HILL, below).
  const [aHs, aSand, aHill] = (() => {
    const blur = (src, R) => { const out = new Float32Array(NA); for (let j = 0; j < AN; j++) { let s = 0; for (let i = -R; i < AN; i++) { if (i + R < AN) s += src[j * AN + i + R]; if (i - R - 1 >= 0) s -= src[j * AN + i - R - 1]; if (i >= 0) out[j * AN + i] = s / (Math.min(AN - 1, i + R) - Math.max(0, i - R) + 1) } } return out }
    const tr = (src) => { const out = new Float32Array(NA); for (let j = 0; j < AN; j++) for (let i = 0; i < AN; i++) out[i * AN + j] = src[j * AN + i]; return out }
    const smear = (src, R) => tr(blur(tr(blur(src, R)), R))
    return [smear(aH, 5), smear(smear(smear(aH, 16), 16), 16), smear(aH.map((v) => Math.max(v, -2)), 12)]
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
  // HILL: aHill's [beach threshold, quartile spread] along the shore. A swamp's shore is its rim and takes no brush, so the threshold is set among the rest of the shore to leave half of all of it as beach.
  const HILL = (() => {
    const v = []
    let all = 0
    for (let k = 0; k < NA; k++) if (Math.abs(aD[k]) < AR) { all++; if (sd[SWAMP][k] < -28) v.push(aHill[k]) }
    v.sort((a, b) => a - b)
    return [v[Math.min(v.length - 1, all >> 1)], Math.max(1, v[(v.length * 3) >> 2] - v[v.length >> 2])]
  })()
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
      // Octaves of relief break the wall's line and its face, so it stands in buttresses, bites and gullies and not as its cell's border drawn out.
      const c = cell2(wx / 150, wz / 150, S + 33), gap = (c[1] - c[0]) * 75 + 11 * fbm2(x / 52, z / 52, S + 135, 4), id1 = c[2], id2 = c[3], Mc = macro(c[4] * 150, c[5] * 150).h
      const top = Mc + (((id1 >>> 8) & 255) / 255 - 0.5) * 22 + 0.25 * (M - Mc)
      if ((((id1 ^ id2) >>> 5) & 255) >= 165) return top
      const hw = 9 + 16 * (0.5 + 0.5 * noise2(x / 140, z / 140, S + 34)), slant = 2.5 + 16 * Math.max(0, noise2(x / 170, z / 170, S + 35))
      const floor = Math.max(2.5, M - 30 - 30 * (0.5 + 0.5 * noise2(x / 300, z / 300, S + 36)))
      const low = Math.min(floor, top), bank = 0.32 * (top - low) * smoothstep(-0.25, 0.4, noise2(x / 120, z / 120, S + 133)), run = 2.6 * bank + 1
      const rubble = bank * clamp((gap - (hw - slant - run)) / run, 0, 1) * (1 + 0.2 * noise2(x / 8, z / 8, S + 134))
      const t = smoothstep(hw - slant, hw + slant, gap)
      return lerp(low + rubble, top, clamp(t + 2.4 * t * (1 - t) * (ridged2(x / 30, z / 30, S + 136, 3) - 0.62), 0, 1))
    },
    // Jungle: a floor sunk below the macro under flat-topped pillars of many thicknesses and heights. Both die out at the patch's edge.
    (x, z, M, e) => {
      const deep = smoothstep(0, 45, e), floor = M - 14 * deep, gap = (20 + 26 * (0.5 + 0.5 * noise2(x / 230, z / 230, S + 37))) * deep
      if (gap < 6) return floor
      const wx = x + 7 * noise2(x / 30, z / 30, S + 38), wz = z + 7 * noise2(x / 30, z / 30, S + 39)
      const c = cell2(wx / 46, wz / 46, S + 40), id = c[2]
      if (((id >>> 3) & 255) < 95) return floor
      const lump = 1 + 0.22 * noise2(x / 9, z / 9, S + 41), rad = 46 * (0.15 + 0.27 * (((id >>> 12) & 255) / 255)), tall = gap * (0.4 + 0.9 * (((id >>> 20) & 255) / 255))
      let h = tall * smoothstep(rad * lump + 1.5, rad * lump - 1.5, c[0] * 46)
      // About half the pillars have a second, lower one against their side, held inside their cell so no cell border cuts it.
      const id2 = hash2(id & 65535, id >>> 16, S + 141)
      if (id2 & 1) {
        const a = ((id2 >>> 1) & 255) * 0.0246, r2 = rad * (0.5 + 0.3 * (((id2 >>> 9) & 255) / 255)), off = rad + 0.55 * r2, room = (c[1] - c[0]) * 23
        const d2 = Math.hypot(wx - c[4] * 46 - off * Math.cos(a), wz - c[5] * 46 - off * Math.sin(a))
        h = Math.max(h, tall * (0.2 + 0.5 * (((id2 >>> 17) & 255) / 255)) * smoothstep(r2 * lump + 1.5, r2 * lump - 1.5, d2) * smoothstep(0, 2.5, room))
      }
      return floor + h
    },
    // Desert: the macro with all but its broadest swells ironed out, and a rare flat mesa; the dunes are the plan's (plan.js, Sand).
    (x, z) => sample(aSand, AN, AR, x, z) + mesa(x, z),
    // Swamp: flat ground about its patch's water, islets standing just clear of it and shallows lying under it to wade, banked up at the patch's edge so the water is held.
    (x, z, M, e) => { const u = noise2(x / 150, z / 150, S + 46) + 0.45 * noise2(x / 47, z / 47, S + 47); return waterAt(x, z) + (u > -0.1 ? 0.3 + 1.5 * smoothstep(-0.1, 0.7, u) : -0.2 - 0.5 * smoothstep(-0.1, -0.6, u)) + 2.4 * smoothstep(28, 4, e) },
    // Snow: the macro under ridged octaves that grow inward from the patch's edge. The octaves stand as they come: a power on them draws needles over scooped hollows.
    (x, z, M, e) => M + (16 + 124 * (1 - Math.exp(-Math.max(e, 0) / 60))) * (ridged2(x / 170, z / 170, S + 47, 3) - 0.5),
  ]

  const es = new Float64Array(BIOMES.length)
  /** Fills es with each biome's signed edge distance at (x, z), read through a warp so the patch borders wander. Returns the biome standing here. */
  function patch(x, z) {
    const wx = x + 9 * noise2(x / 55, z / 55, S + 50), wz = z + 9 * noise2(x / 55, z / 55, S + 51)
    let b = 0
    for (let q = 0; q < BIOMES.length; q++) { es[q] = sample(sd[q], AN, AR, wx, wz); if (es[q] > es[b]) b = q }
    return b
  }

  // The coast brushes (16-terrain-v11.md, The coast). Along the low, even half of the shore a beach: the land eased to a gentle strand that runs on under the water. Along the hilly half a cliff: the land beside the water lifted past 45 degrees by a height that octaves break up and in places take away, its line ragged, crags along its top and deeper water at its foot. Never at a swamp, which stands behind its own rim. es must hold this point's patch distances.
  function brush(x, z, h, D) {
    const dry = smoothstep(-12, -45, es[SWAMP])
    if (!dry) return h
    const hilly = (sample(aHill, AN, AR, x, z) - HILL[0]) / HILL[1] + 0.6 * noise2(x / 260, z / 260, S + 55), cliffy = smoothstep(-0.2, 0.2, hilly), wb = (1 - cliffy) * dry, wc = cliffy * dry
    let out = h
    if (wb > 0) {
      const wide = 14 + 22 * (0.5 + 0.5 * noise2(x / 150, z / 150, S + 67)), rise = 0.05 + 0.04 * (0.5 + 0.5 * noise2(x / 140, z / 140, S + 68))
      const ramp = D < 0 ? 0.07 * D : D < wide ? rise * D : rise * wide + 0.16 * (D - wide)
      // On the strand the land is the ramp; behind it the ramp only caps the land, so low ground stays low.
      out = lerp(h, D < 0 ? ramp : lerp(ramp, Math.min(h, ramp), smoothstep(0.5 * wide, 1.5 * wide, D)), wb * smoothstep(wide + 90, wide + 20, D) * smoothstep(-90, -35, D))
    }
    if (wc > 0) {
      // The face stands up to 10 m out in the shallows and never inland of the shoreline, where the plan's sites stand.
      const Dj = D + 1 + 5 * (0.5 + 0.5 * noise2(x / 70, z / 70, S + 58)) + 6 * (ridged2(x / 24, z / 24, S + 59, 2) - 0.35)
      const tall = wc * (0.6 + 0.8 * smoothstep(0, 1.5, hilly)) * Math.max(0, 3 + 30 * (ridged2(x / 140, z / 140, S + 61, 3) - 0.45)), run = 1.2 + tall * (0.15 + 0.55 * (0.5 + 0.5 * noise2(x / 90, z / 90, S + 57)))
      const face = smoothstep(0, run, Dj), far = 70 + 90 * (0.5 + 0.5 * noise2(x / 210, z / 210, S + 63))
      out += face * (tall * smoothstep(far, 0.25 * far, D) + wc * 6 * (ridged2(x / 36, z / 36, S + 62, 3) - 0.55) * smoothstep(70, 12, D))
      out -= wc * (1.2 + 2.2 * (0.5 + 0.5 * noise2(x / 45, z / 45, S + 66))) * smoothstep(-60, -14, D) * smoothstep(1, -1.5, Dj)
    }
    return out
  }

  /** Elevation at (x, z), negative under the sea. layer 'macro': the macro alone. 'land': each biome's landform, blended across the patch borders. Any other: that with the coast brushed, the land the plan cuts its rooms from. */
  function T(x, z, layer) {
    const m = macro(x, z), M = m.h, Ml = m.low
    if (layer === 'macro') return M
    const D = coast(x, z)
    patch(x, z)
    let h = 0, tot = 0, wS = 0, bank = 0
    if (D > 0) {
      const W = 34 + 26 * (0.5 + 0.5 * noise2(x / 310, z / 310, S + 52))
      for (let b = 0; b < BIOMES.length; b++) {
        const g = smoothstep(-W, W, es[b])
        if (g < 0.004) continue
        const l = LAND[b](x, z, M, es[b], D, Ml)
        if (b === SWAMP) { wS = g; bank = l }
        h += g * l; tot += g
      }
    }
    if (!tot) h = M
    else {
      h /= tot
      // Nothing inside a swamp lies under its own ground, and the land outside falls away from it no faster than a bank: the water is held wherever the patch sits.
      if (wS) h = Math.max(h, bank - 0.6 * Math.max(0, -es[SWAMP]))
      // A swamp by the sea stands behind a rim of crags 3 to 12 m over its water, uneven in height and width and never broken, so the water is held and nothing drops from the swamp to the sea.
      if (wS > 0.15 * tot && D < 62) { const wide = 30 + 30 * (0.5 + 0.5 * noise2(x / 90, z / 90, S + 53)); h += smoothstep(0.15, 0.6, wS / tot) * smoothstep(3, 11, D) * smoothstep(wide, wide - 16, D) * (3.5 + 8.5 * ridged2(x / 34, z / 34, S + 54, 2)) }
      // No landform sinks dry land under the sea, and each eases back to the macro over the last stretch to the water, so the shoreline stays where the macro crosses sea level.
      if (h < 1.5) h = Math.max(h, Math.min(M, 1.5))
      h = M + (h - M) * smoothstep(0, lerp(Math.max(30, 4 * Math.abs(h - M)), 10, wS / tot), D)
    }
    return layer === 'land' || D > 240 || D < -100 ? h : brush(x, z, h, D)
  }

  /** Biome id at (x, z), given its T: swamp ground standing well clear of the water (the rim, the crags at its edge) is forest. */
  function biomeAt(x, z, t) {
    const b = patch(x, z)
    return b === SWAMP && t > waterAt(x, z) + 2 ? FOREST : b
  }

  /** The sector (0 the start, SECTORS - 1 the summit) at (x, z), or -1 out at sea. */
  const sectorAt = (x, z) => aSec[clamp(Math.floor((z + HALF) / AR), 0, AN - 1) * AN + clamp(Math.floor((x + HALF) / AR), 0, AN - 1)]

  /** The height no floor near the coast may pass: the land itself at the water, lifting clear of any floor by 36 m inland, so the plan's rooms end at the beach or the cliff the land has. */
  const shore = (x, z, layer) => T(x, z, layer) + 60 * smoothstep(8, 36, coast(x, z))

  // Shares of the land, by sector and over the island.
  const share = new Array(BIOMES.length).fill(0)
  { let n = 0; for (let k = 0; k < NA; k++) if (isLand(k) && aBio[k] >= 0) { share[aBio[k]]++; n++ } for (let b = 0; b < share.length; b++) share[b] /= n }

  return { seed, grain: (r) => { res = r }, coast, macro, T, mesa, biomeAt, sectorAt, waterAt, shore, sectors, swamps, share, atlas: { n: AN, res: AR, H: aH, D: aD, sector: aSec, biome: aBio } }
}
