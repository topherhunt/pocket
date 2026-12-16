// The v12 island's first layers. Macro: a mild cone that runs on down under the sea, under octaves of jitter that run under it too, so the island is a range of mountains and its coast is wherever that heightmap crosses sea level (y = 0): bays, spits and islands, never a drawn outline (00-requirements.md, locked in). Sectors: about ten, each a mountain and its skirts, ordered from the start cove to the summit. Biomes: every sector holds a patch of each, placed by affinity. Land: each biome's landform deformed out of the macro. Coast: brushes along the shore, beach on the low half, a low step and rocks on the hilly half. T is the elevation the plan cuts its rooms from. Metres, origin at the island's centre, x east, z south. Design: design/pocket/16-terrain-v12.md. Three-free.
import { noise2, fbm2, ridged2, cell2, hash2, clamp, lerp, smoothstep } from './noise.js'

export const HALF = 2300 // the world square is [-HALF, HALF] on x and z
export const FOREST = 0, CANYON = 1, JUNGLE = 2, DESERT = 3, SWAMP = 4, SNOW = 5
export const SECTORS = 10
export const LAYERS = ['macro', 'land', 'coast', 'walk', 'plan', 'paths', 'clean'] // each is baked under its own name; walk and plan draw the coast's ground, paths and clean add the brush's Δ (world.lift)
const LIFTED = new Set(['paths', 'clean'])

// keep: share of the site lattice kept (fewer sites, larger cells). cells: room size in cells [min, max], most near min. tol: how far (m) a cell may sit off its room's plane. shelf: random offset of a room's plane (m). tj: random tilt added to it. gmax: steepest plane (rise over run), well under the 25 degrees a floor may stand at (16-terrain-v12.md, The slope band). coast: how much of the shore is beach (0..1).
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
const SHELF = [6, 30, 120, 1 / 9], DEEP = 40, OUT = [400, 900, 250, 0.8] // the sea bed off the bare cone: a shelf [depth (m), the run (m) it is reached in, its width (m), the slope it leaves by] that falls toward DEEP (m) below it. OUT: the jitter fades over [0] m of sea, or where it stands taller holds at [3] of itself to [2] m out and is gone by [1]
const ISLES = [120, 420, 0.45, 1], SOUND = [1.5, 12] // past the shelf, between ISLES[0] and [1] m out, the two broadest octaves win back [2] of their strength (on the 0.3 they keep at the shore) and the 205 m octave gains [3], so drowned ranges stand up as chains of islands. SOUND: water is deepened by up to [0] of itself, the shallows most, falling off over [1] m of depth, so a sound parts an islet from the shore and no waterline moves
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
    const cone = c > 0 ? 150 * Math.min(c, 1.3) ** 1.2 * (0.25 + 0.75 * smoothstep(0, APRON, c)) : -SHELF[0] * smoothstep(0, SHELF[1], d) - (d > SHELF[2] ? DEEP * (1 - Math.exp((-SHELF[3] * (d - SHELF[2])) / DEEP)) : 0)
    // The jitter dies out to sea. Its two broadest octaves, the mountains, are eased to 0.3 where the bare cone meets the sea and win some back past the shelf (ISLES); the rest stand in full at the shore, and they are what cut the coast into coves, spits and islets.
    const isles = c > 0 ? 0 : smoothstep(ISLES[0], ISLES[1], d), out = (c > 0 ? 1 : Math.max(smoothstep(OUT[0], 0, d), OUT[3] * smoothstep(OUT[1], OUT[2], d))) * (1 - edge), ease = out * (c > 0 ? 0.3 + 0.7 * smoothstep(0, 0.28, c) : 0.3 + ISLES[2] * isles), mid = 1 + ISLES[3] * isles
    let fine = 0, jl = 0
    for (let o = 0; o < OCT.length && OCT[o][0] >= GRAIN * res; o++) {
      const [l, a] = OCT[o], [co, si] = rot[o], v = a * noise2((x * co - z * si) / l, (x * si + z * co) / l, S + 20 + o)
      if (o < 2) jl += ease * v; else fine += out * (o === 2 ? mid : 1) * v
    }
    // Inland, hollows bottom out on a floor that rises with the cone: flats for the swamps and deserts, never an inland sea. Near the coast there is no floor, so the sea runs into the low ground as bays and lagoons.
    const base = 6 + 30 * Math.max(c, 0), held = smoothstep(0.05, 0.22, c), soft = (v) => { const u = v - base; return lerp(v, base + 0.5 * (u + Math.sqrt(u * u + 144)), held) }
    // The floor keeps a share of the fine jitter, the larger near the coast: without it the shore of a floored hollow is the floor's own smooth edge.
    const v = cone + jl + fine, h = soft(v)
    const top = h + fine * (0.5 - 0.25 * smoothstep(0.2, 0.4, c)) * smoothstep(0, 20, h - v)
    mo.h = top < 0 ? top * (1 + SOUND[0] * Math.exp(top / SOUND[1])) : top; mo.low = soft(cone + jl)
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
  // main: the mainland, the largest piece of land. Sectors and biome patches are laid out on it alone; an island takes the sector nearest it and the nearest biome the mainland is short of.
  const main = new Uint8Array(NA)
  {
    const seen = new Uint8Array(NA)
    let best = []
    for (let k0 = 0; k0 < NA; k0++) {
      if (seen[k0] || !isLand(k0)) continue
      const cells = [k0]
      seen[k0] = 1
      for (let h = 0; h < cells.length; h++) { const k = cells[h], i = k % AN; for (const q of [i > 0 ? k - 1 : -1, i < AN - 1 ? k + 1 : -1, k - AN, k + AN]) if (q >= 0 && q < NA && !seen[q] && isLand(q)) { seen[q] = 1; cells.push(q) } }
      if (cells.length > best.length) best = cells
    }
    for (const k of best) main[k] = 1
  }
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
      if (aD[k] < 60 || !main[k]) continue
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
      for (let k = 0; k < NA; k += 3) { if (aD[k] < 40 || !main[k]) continue; let d = 1e9; for (const s of seeds) d = Math.min(d, Math.hypot(ax(s) - ax(k), az(s) - az(k))); if (d > bd) { bd = d; best = k } }
      seeds.push(best)
    }
    let landCells = 0
    for (let k = 0; k < NA; k++) landCells += main[k]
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
          const d = key + l * AR * (isLand(q) ? 1 : 3) + 3 * Math.max(0, aHs[q] - aHs[k])
          if (d < dist[q]) { dist[q] = d; aSec[q] = aSec[k]; H.push(d, q) }
        }
      }
      for (let k = 0; k < NA; k++) if (main[k]) area[aSec[k]]++
      if (round < 13) for (let s = 0; s < SECTORS; s++) w[s] += 110 * clamp(area[s] / target - 1, -1, 1.5)
    }
    // Order: from the lowest coastal mountain outward through neighbours, lowest first, the summit last.
    const peak = new Float64Array(SECTORS), coastal = new Uint8Array(SECTORS), touch = Array.from({ length: SECTORS }, () => new Set())
    for (let k = 0; k < NA; k++) {
      const s = aSec[k]
      if (!main[k]) continue
      peak[s] = Math.max(peak[s], aH[k])
      if (aD[k] < 30) coastal[s] = 1
      for (const q of [k + 1, k + AN]) if (q < NA && main[q] && aSec[q] !== s) { touch[s].add(aSec[q]); touch[aSec[q]].add(s) }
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
    for (let k = 0; k < NA; k++) if (main[k]) cellsOf[aSec[k]].push(k)
    for (const list of cellsOf) { const by = [...list].sort((p, q) => aH[p] - aH[q]); by.forEach((k, i) => { hn[k] = i / by.length }) }
    // sea: the share of sea within about 200 m. A swamp by much sea spends its ground on the rim that holds its water.
    const sea = new Float32Array(NA), row = new Float32Array(NA), SR = 25
    for (let j = 0; j < AN; j++) for (let i = 0, s = 0; i < AN + SR; i++) { if (i < AN) s += aD[j * AN + i] < 0; if (i >= 2 * SR + 1) s -= aD[j * AN + i - 2 * SR - 1] < 0; if (i >= SR) row[j * AN + i - SR] = s }
    for (let i = 0; i < AN; i++) for (let j = 0, s = 0; j < AN + SR; j++) { if (j < AN) s += row[j * AN + i]; if (j >= 2 * SR + 1) s -= row[(j - 2 * SR - 1) * AN + i]; if (j >= SR) sea[(j - SR) * AN + i] = s / (2 * SR + 1) ** 2 }
    const AFF = [
      () => 0.5,
      (k) => 0.75 * slope[k] + 0.25 * (1 - Math.abs(hn[k] - 0.6) * 2),
      (k) => 0.6 * slope[k] + 0.4 * (1 - hn[k]),
      (k) => 0.7 * (1 - slope[k]) + 0.3 * (1 - Math.abs(hn[k] - 0.4) * 2),
      (k) => 0.55 * (1 - hn[k]) + 0.45 * (1 - slope[k]) - 2.5 * sea[k],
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
          // A desert seeds about 0.6 R from its sector's swamp, so the two patches meet and their flat borders join without a climb.
          for (let c = 0; c < 6; c++) {
            const q = seeds[c]
            if (q < 0) continue
            const d = Math.hypot(ax(q) - ax(k), az(q) - az(k)) / R
            v -= 1.3 * Math.exp(-d / 0.4)
            if (b === DESERT && c === SWAMP) v += 0.6 * Math.exp(-(((d - 0.6) / 0.3) ** 2))
          }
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
        for (const q of [k - 1, k + 1, k - AN, k + AN]) if (aBio[q] < 0 && aSec[q] === s && main[q]) H[b].push(pri(b, q), q)
      }
      for (let b = 0; b < 6; b++) sectors[s].share[b] = count[b] / n
    })
    // Slivers the growth never reached and the sea's fringe take the nearest patch's biome; an island takes the nearest that is not swamp, since a swamp is a sheet of water held at its own level, and a swamp reaches only 40 m out to sea so that it does not lap onto an island.
    const spread = (ok, far) => {
      const near = Int8Array.from(aBio), q = []
      for (let k = 0; k < NA; k++) if (aBio[k] >= 0 && ok(aBio[k])) q.push(k); else near[k] = -1
      for (let h = 0; h < q.length; h++) {
        const k = q[h], i = k % AN
        for (const p of [i > 0 ? k - 1 : -1, i < AN - 1 ? k + 1 : -1, k - AN, k + AN]) if (p >= 0 && p < NA && near[p] < 0 && aD[p] > (near[k] === SWAMP ? Math.max(far, -40) : far)) { near[p] = near[k]; q.push(p) }
      }
      return near
    }
    const had = new Array(6).fill(0)
    for (let k = 0; k < NA; k++) if (aBio[k] >= 0) had[aBio[k]]++
    const even = had.reduce((a, v) => a + v, 0) / 6, fringe = spread(() => true, -130), dry = spread((b) => b !== SWAMP, -1e9), short = spread((b) => b !== SWAMP && had[b] < even, -1e9)
    for (let k = 0; k < NA; k++) if (aBio[k] < 0) aBio[k] = isLand(k) && !main[k] ? short[k] : fringe[k] >= 0 ? fringe[k] : isLand(k) ? dry[k] : -1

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
  // Canyon (18-canyon-v12.md). Sources dart-thrown over the patch trace down the guide (the macro blurred over about 90 m), roughened, into a branching network; each channel draining CH[0] sources or more cuts I m under the guide, deepest along it and easing back to nothing across its walls, so the levels of I are sinuous rims, amphitheatre heads and spurs tapering to their confluences. Beds of rock, warped (Q) so their outcrops wander off those levels, are stripped back by the cut: the surface bed's top is the guide, rolling; past where the cut reaches a bed's base it falls in a cliff of its cap, never over 28 m, then talus to the bed below, its fall in the world near 37 degrees however the guide tilts.
  const guide = (x, z) => sample(aHs, AN, AR, x, z)
  const top = (x, z) => { const g = guide(x, z); return g - 0.4 * smoothstep(-20, 80, sample(sd[CANYON], AN, AR, x, z)) * (g - sample(aSand, AN, AR, x, z)) } // the tops: the guide with its hills eased 40% toward the macro blurred over about 400 m inside the patch, so tablelands stand flattish
  const CH = [6, 20, 5, 60], CU = 4 // CH: the sources a channel drains before it cuts, its depth (m) at its head, the depth it gains per root source past CH[0], the deepest it cuts. CU: the cut's raster cell (m)
  const [iR, gR, cR, oR, sR, ux0, uz0, UW, UH] = (() => {
    let i0 = AN, i1 = -1, j0 = AN, j1 = -1
    for (let k = 0; k < NA; k++) if (sd[CANYON][k] > -170) { const i = k % AN, j = (k - i) / AN; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j) }
    if (i1 < 0) throw new Error('no canyon patch')
    const x0 = -HALF + i0 * AR - 40, z0 = -HALF + j0 * AR - 40, W = Math.ceil(((i1 - i0 + 1) * AR + 80) / CU) + 1, H = Math.ceil(((j1 - j0 + 1) * AR + 80) / CU) + 1
    const inside = (x, z) => sample(sd[CANYON], AN, AR, x, z) > -150 && coast(x, z) > 5
    // Water runs down Rt, the guide roughened, with its pits filled (a priority flood on 8 m cells) so every channel reaches the patch's edge or the sea.
    const FR = 8, FW = Math.ceil((W * CU) / FR) + 1, FH = Math.ceil((H * CU) / FR) + 1, F = new Float32Array(FW * FH), done = new Uint8Array(FW * FH), hk = [], hv = []
    const push = (v, c) => {
      let a = hk.length
      hk.push(v); hv.push(c)
      while (a > 0) { const p = (a - 1) >> 1; if (hk[p] <= v) break; hk[a] = hk[p]; hv[a] = hv[p]; a = p }
      hk[a] = v; hv[a] = c
    }
    const pop = () => {
      const c = hv[0], v = hk.pop(), last = hv.pop(), n = hk.length
      if (n) {
        let a = 0
        for (;;) { let b = 2 * a + 1; if (b >= n) break; if (b + 1 < n && hk[b + 1] < hk[b]) b++; if (hk[b] >= v) break; hk[a] = hk[b]; hv[a] = hv[b]; a = b }
        hk[a] = v; hv[a] = last
      }
      return c
    }
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      const x = x0 + i * FR, z = z0 + j * FR, c = j * FW + i
      F[c] = guide(x, z) + 8 * fbm2(x / 140, z / 140, S + 300, 3)
      if (!inside(x, z) || i === 0 || j === 0 || i === FW - 1 || j === FH - 1) { done[c] = 1; push(F[c], c) }
    }
    while (hk.length) {
      const c = pop(), ci = c % FW, cj = (c - ci) / FW
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { // not diagonals: a cell drained only through a corner is a pit of the bilinear surface
        const i = ci + di, j = cj + dj, b = j * FW + i
        if (i < 0 || j < 0 || i >= FW || j >= FH || done[b]) continue
        done[b] = 1; F[b] = Math.max(F[b], F[c] + 0.02); push(F[b], b)
      }
    }
    const Rt = (x, z) => {
      const fx = clamp((x - x0) / FR, 0, FW - 1.001), fz = clamp((z - z0) / FR, 0, FH - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, c = j * FW + i
      return (F[c] * (1 - u) + F[c + 1] * u) * (1 - v) + (F[c + FW] * (1 - u) + F[c + FW + 1] * u) * v
    }
    // The network: nodes 4 m apart, each with the node downstream of it and the sources it drains. A trace joins any other within 6 m.
    const nx = [], nz = [], nnext = [], ncnt = [], npath = [], GB = 16, GW = Math.ceil((W * CU) / GB) + 1, grid = new Map()
    const near = (x, z, path) => {
      const gi = Math.floor((x - x0) / GB), gj = Math.floor((z - z0) / GB)
      let best = -1, bd = 36
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) for (const n of grid.get((gj + dj) * GW + gi + di) ?? []) {
        if (npath[n] === path) continue
        const d = (nx[n] - x) ** 2 + (nz[n] - z) ** 2
        if (d < bd) { bd = d; best = n }
      }
      return best
    }
    const src = []
    for (let z = z0; z < z0 + H * CU; z += 24) for (let x = x0; x < x0 + W * CU; x += 24) {
      const v = hash2(Math.round(x), Math.round(z), S + 301), sx = x + 24 * ((v & 1023) / 1024), sz = z + 24 * (((v >>> 10) & 1023) / 1024)
      if (sample(sd[CANYON], AN, AR, sx, sz) > -100 && coast(sx, sz) > 8) src.push([Rt(sx, sz), sx, sz])
    }
    src.sort((p, q) => q[0] - p[0])
    const sunk = [] // per path: true if it ends in a pit, so cuts nothing
    src.forEach(([, sx, sz], path) => {
      let x = sx, z = sz, dx = 0, dz = 0, prev = -1, bx = x, bz = z, walk = 0, tc = -1, tx = 0, tz = 0
      for (let st = 0; st < 600 && inside(x, z); st++) {
        const j = near(x, z, path)
        if (j >= 0) { if (prev >= 0) nnext[prev] = j; for (let n = j; n >= 0; n = nnext[n]) ncnt[n]++; sunk[path] = sunk[npath[j]]; return }
        const n = nx.length, key = Math.floor((z - z0) / GB) * GW + Math.floor((x - x0) / GB)
        nx.push(x); nz.push(z); nnext.push(-1); ncnt.push(1); npath.push(path)
        if (!grid.has(key)) grid.set(key, [])
        grid.get(key).push(n)
        if (prev >= 0) nnext[prev] = n
        prev = n
        if (walk > 0) { // stalled where the bilinear surface pools: walk the flood's own descent, cell corner to lower cell corner, for a while
          if (tc < 0 || Math.hypot(x - tx, z - tz) < 0.5) {
            let best = tc >= 0 ? tc : clamp(Math.round((z - z0) / FR), 0, FH - 1) * FW + clamp(Math.round((x - x0) / FR), 0, FW - 1)
            if (tc >= 0) { const ci = tc % FW; for (const [o, ok] of [[1, ci < FW - 1], [-1, ci > 0], [FW, tc + FW < F.length], [-FW, tc >= FW]]) if (ok && F[tc + o] < F[best]) best = tc + o }
            tc = best; tx = x0 + (tc % FW) * FR; tz = z0 + Math.floor(tc / FW) * FR; walk--
          }
          const l = Math.hypot(tx - x, tz - z), m = Math.min(4, l) / (l + 1e-9)
          x += (tx - x) * m; z += (tz - z) * m; dx = 0; dz = 0
        } else {
          const gx = Rt(x + 3, z) - Rt(x - 3, z), gz = Rt(x, z + 3) - Rt(x, z - 3), g = Math.hypot(gx, gz) + 1e-9
          dx = 0.5 * dx - (0.5 * gx) / g; dz = 0.5 * dz - (0.5 * gz) / g
          const l = Math.hypot(dx, dz) + 1e-9
          x += (4 * dx) / l; z += (4 * dz) / l
        }
        if (st % 20 === 19) { if (Math.hypot(x - bx, z - bz) < 24) { walk = 8; tc = -1 } bx = x; bz = z }
      }
      sunk[path] = inside(x, z)
    })
    // The channels: their nodes smoothed along the main stem, their depth from the sources they drain, eased in over their first 50 m and deepened so no floor climbs downstream.
    const N = nx.length, up = new Int32Array(N).fill(-1), dep = new Float32Array(N), s = new Float32Array(N).fill(-1), Gn = new Float32Array(N), ch = (n) => n >= 0 && ncnt[n] >= CH[0] && !sunk[npath[n]]
    for (let n = 0; n < N; n++) { const m = nnext[n]; if (m >= 0 && (up[m] < 0 || ncnt[n] > ncnt[up[m]])) up[m] = n }
    for (let pass = 0; pass < 3; pass++) {
      const px = Float32Array.from(nx), pz = Float32Array.from(nz)
      for (let n = 0; n < N; n++) if (up[n] >= 0 && nnext[n] >= 0) { nx[n] = 0.25 * px[up[n]] + 0.5 * px[n] + 0.25 * px[nnext[n]]; nz[n] = 0.25 * pz[up[n]] + 0.5 * pz[n] + 0.25 * pz[nnext[n]] }
    }
    for (let n = 0; n < N; n++) {
      if (!ch(n) || s[n] >= 0) continue
      const chain = []
      let a = n
      while (ch(a) && s[a] < 0) { chain.push(a); a = up[a] }
      let run = ch(a) ? s[a] : 0, last = ch(a) ? a : -1
      for (let i = chain.length - 1; i >= 0; i--) { const b = chain[i]; if (last >= 0) run += Math.hypot(nx[b] - nx[last], nz[b] - nz[last]); s[b] = run; last = b }
    }
    for (let n = 0; n < N; n++) { Gn[n] = top(nx[n], nz[n]); if (ch(n)) dep[n] = Math.min(CH[3], CH[1] + CH[2] * Math.sqrt(ncnt[n] - CH[0])) * (0.55 + 0.45 * smoothstep(0, 50, s[n])) }
    for (let pass = 0, moved = true; pass < 40 && moved; pass++) {
      moved = false
      for (let n = 0; n < N; n++) { const m = nnext[n]; if (ch(n) && ch(m) && Gn[m] - dep[m] > Gn[n] - dep[n]) { dep[m] = Gn[m] - Gn[n] + dep[n]; moved = true } }
    }
    // A channel leaving the patch shallows out by its edge, and no floor upstream of it may lie lower: the exit is its base level, so it never ends in a closed bowl.
    for (let n = 0; n < N; n++) dep[n] *= smoothstep(-40, 20, sample(sd[CANYON], AN, AR, nx[n], nz[n]))
    for (let pass = 0, moved = true; pass < 200 && moved; pass++) {
      moved = false
      for (let n = 0; n < N; n++) { const m = nnext[n]; if (ch(n) && ch(m) && Gn[n] - dep[n] < Gn[m] - dep[m] - 1e-3) { dep[n] = Math.max(0, Gn[n] - Gn[m] + dep[m]); moved = true } }
    }
    // I: how far the ground is cut under the guide, the deepest any channel cuts here; io, that as a share of the channel's own depth. A channel's floor is w0 m either side of it; its walls rise back to the guide at a slope SR, so a bed's outcrop lies (L - its base) / SR m back from where the cut reaches it. A wall whose slope varies across it would put the outcrops in the wrong place and stretch its talus into one long face.
    const I = new Float32Array(W * H), io = new Float32Array(W * H), SR = new Float32Array(W * H), w0 = (c) => Math.min(12, 2.5 + 1.1 * Math.sqrt(c))
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = x0 + i * CU, z = z0 + j * CU; SR[j * W + i] = 0.55 + 0.2 * noise2(x / 150, z / 150, S + 302) + 0.08 * noise2(x / 50, z / 50, S + 303) }
    for (let n = 0; n < N; n++) {
      const m = nnext[n]
      if (!ch(n) || !ch(m)) continue
      const ax = nx[n], az = nz[n], bx = nx[m], bz = nz[m], ex = bx - ax, ez = bz - az, e2 = ex * ex + ez * ez + 1e-9, st = Math.max(0.25, 0.55 + 0.2 * noise2(ax / 150, az / 150, S + 302) - 0.2)
      const reach = Math.max(w0(ncnt[n]) + dep[n] / st, w0(ncnt[m]) + dep[m] / st)
      const ci0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) / CU)), ci1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + reach - x0) / CU))
      const cj0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) / CU)), cj1 = Math.min(H - 1, Math.ceil((Math.max(az, bz) + reach - z0) / CU))
      for (let j = cj0; j <= cj1; j++) for (let i = ci0; i <= ci1; i++) {
        const x = x0 + i * CU, z = z0 + j * CU, t = clamp(((x - ax) * ex + (z - az) * ez) / e2, 0, 1), d = Math.hypot(x - ax - t * ex, z - az - t * ez)
        const dp = lerp(dep[n], dep[m], t), w = lerp(w0(ncnt[n]), w0(ncnt[m]), t), k = j * W + i, cut = clamp(dp - (d - w) * SR[k], 0, dp)
        if (cut > I[k]) { I[k] = cut; io[k] = cut / dp }
      }
    }
    // The sea cuts too: from 90 m inside the patch, the ground may stand no higher than 1 m 10 m from the water and 0.6 m more per metre past that, so the beds step down before the shore. C is the distance to the shore blurred over 20 m: coast() is faceted on its raster, and a bank sloped on it shows every facet.
    const box = (a, r) => {
      const t = new Float32Array(W * H), o = new Float32Array(W * H)
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let v = 0; for (let d = -r; d <= r; d++) v += a[j * W + clamp(i + d, 0, W - 1)]; t[j * W + i] = v / (2 * r + 1) }
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let v = 0; for (let d = -r; d <= r; d++) v += t[clamp(j + d, 0, H - 1) * W + i]; o[j * W + i] = v / (2 * r + 1) }
      return o
    }
    const G = new Float32Array(W * H), E = new Float32Array(W * H)
    let C = new Float32Array(W * H)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = x0 + i * CU, z = z0 + j * CU, k = j * W + i
      G[k] = top(x, z); E[k] = sample(sd[CANYON], AN, AR, x, z); C[k] = coast(x, z)
    }
    C = box(box(C, 2), 2)
    const bySea = new Uint8Array(W * H)
    for (let k = 0; k < W * H; k++) {
      const cut = (G[k] - 1 - 0.6 * Math.max(0, C[k] - 10)) * smoothstep(20, 90, E[k])
      if (cut > I[k]) { I[k] = cut; io[k] = Math.max(io[k], smoothstep(30, 10, C[k])); bySea[k] = 1 }
    }
    // Where the sea cuts, SR is the cut's own slope; blurred so it eases between the two.
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (bySea[k]) SR[k] = Math.max(0.3, Math.hypot(I[k + 1] - I[k - 1], I[k + W] - I[k - W]) / (2 * CU)) }
    return [I, G, C, io, box(SR, 2), x0, z0, W, H]
  })()
  const uv = { i: 0, ix: 0, iz: 0, g: 0, gx: 0, gz: 0, c: 0, io: 0, s: 0 }
  const cr = (t) => [(-t * t * t + 2 * t * t - t) / 2, (3 * t * t * t - 5 * t * t + 2) / 2, (-3 * t * t * t + 4 * t * t + t) / 2, (t * t * t - t * t) / 2]
  const dcr = (t) => [(-3 * t * t + 4 * t - 1) / 2, (9 * t * t - 10 * t) / 2, (-9 * t * t + 8 * t + 1) / 2, (3 * t * t - 2 * t) / 2]
  /** Into uv at (x, z): the cut i and its gradient ix, iz, the guide g and its gradient gx, gz, the blurred shore distance c (Catmull-Rom, so rims and tops stay smooth across cells), io and the wall slope s (bilinear). */
  function sampleCut(x, z) {
    const fx = (x - ux0) / CU, fz = (z - uz0) / CU, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j
    if (i < 1 || j < 1 || i > UW - 3 || j > UH - 3) throw new Error(`canyon asked at ${x}, ${z}, off its raster`)
    const wx = cr(u), wz = cr(w), dx = dcr(u), dz = dcr(w)
    let v = 0, gx = 0, gz = 0, g = 0, ggx = 0, ggz = 0, sh = 0
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const k = (j - 1 + b) * UW + i - 1 + a, f = iR[k]; v += wz[b] * wx[a] * f; gx += wz[b] * dx[a] * f; gz += dz[b] * wx[a] * f; g += wz[b] * wx[a] * gR[k]; ggx += wz[b] * dx[a] * gR[k]; ggz += dz[b] * wx[a] * gR[k]; sh += wz[b] * wx[a] * cR[k] }
    const k = j * UW + i, bl = (a) => (a[k] * (1 - u) + a[k + 1] * u) * (1 - w) + (a[k + UW] * (1 - u) + a[k + UW + 1] * u) * w
    uv.i = v; uv.ix = gx / CU; uv.iz = gz / CU; uv.g = g; uv.gx = ggx / CU; uv.gz = ggz / CU; uv.c = sh; uv.io = bl(oR); uv.s = bl(sR)
  }
  // The beds, top down, by depth L under the guide: the surface bed down to BE[0], then bed j from BE[j - 1] to BE[j]. Each has its cap's cliff BC (m): the surface bed and about two in five below it form cliffs, the rest ledgy slopes, how its walls lean BL (0..1) and its top BT (m under the guide; the surface bed's top is the guide).
  const NBED = 14, BE = new Float32Array(NBED), BC = new Float32Array(NBED), BL = new Float32Array(NBED), BT = new Float32Array(NBED)
  for (let j = 0, e = 0; j < NBED; j++) {
    const v = hash2(j, 0, S + 303), thick = j ? 22 + 12 * ((v & 255) / 255) : 13
    BT[j] = e + (j ? 0.55 * thick : 0); e += thick; BE[j] = e
    BC[j] = j === 0 || v >>> 24 < 100 ? lerp(14, Math.min(28, thick - 6), ((v >>> 8) & 255) / 255) : lerp(2, 5, ((v >>> 8) & 255) / 255); BL[j] = ((v >>> 16) & 255) / 255
  }
  /** How far the beds are warped down at (x, z), so their outcrops wander off the rims' line. */
  const Q = (x, z) => 5 * noise2(x / 240, z / 240, S + 216) + 3 * noise2(x / 100, z / 100, S + 217)
  function canyon(x, z) {
    sampleCut(x, z)
    const q = Q(x, z), qx = (Q(x + 1, z) - Q(x - 1, z)) / 2, qz = (Q(x, z + 1) - Q(x, z - 1)) / 2, L = uv.i + q, lx = uv.ix + qx, lz = uv.iz + qz, g = Math.max(0.3, uv.s), gl = Math.hypot(lx, lz) + 1e-9
    let k = 0
    while (k < NBED - 1 && BE[k] <= L) k++
    let roll = 0, wob = 0
    for (const [l, a, sd] of ROLL) if (l >= GRAIN * res) roll += a * noise2(x / l, z / l, S + sd)
    for (const [l, a, sd] of WOB) if (l >= GRAIN * res) wob += a * noise2(x / l, z / l, S + sd)
    const flat = 1 - 0.7 * uv.io, dome = 7 * smoothstep(0.15, 0.7, noise2(x / 120, z / 120, S + 215)) * flat
    const leanHere = 0.5 + 0.5 * noise2(x / 75, z / 75, S + 35), bank = Math.max(0.25, 0.74 + 0.08 * noise2(x / 40, z / 40, S + 134) + Math.min(0, (uv.gx * lx + uv.gz * lz) / gl)), round = 0.3 + 2.5 * smoothstep(0.1, 0.7, noise2(x / 65, z / 65, S + 208)), capHere = 0.75 + 0.25 * noise2(x / 120, z / 120, S + 133)
    let h = -Infinity
    for (let j = Math.max(0, k - 6); j <= Math.min(k + 1, NBED - 1); j++) {
      const lean = Math.max(res / 8, lerp(0.12, 1, smoothstep(0.15, 0.85, 0.55 * leanHere + 0.45 * BL[j]))), cliff = Math.min(28, BC[j] * capHere)
      const u = (L - BE[j]) / g + wob, a = 2 * round * lean, d = 0.5 * (u + Math.sqrt(u * u + a * a))
      h = Math.max(h, uv.g + (j ? q - BT[j] : 0) + (roll + dome) * flat - (d < cliff * lean ? d / lean : cliff + (d - cliff * lean) * bank))
    }
    // The shore is a talus bank from 1 m 8 m from the water, from 90 m inside the patch, as the sea cut is.
    return h - smoothstep(20, 90, sample(sd[CANYON], AN, AR, x, z)) * Math.max(0, h - 1 - 0.7 * Math.max(0, uv.c - 8))
  }
  const ROLL = [[70, 1.5, 210], [34, 0.8, 211], [15, 0.3, 212], [6.5, 0.1, 213], [2.9, 0.04, 214]], WOB = [[60, 4, 218], [26, 2.5, 219], [11, 1, 220]] // a top's rolling and a rim's wander: [wavelength, height or metres, seed]
  const PEAKS = [[220, 100], [110, 58], [55, 33], [27, 18], [14, 9], [7, 4.2], [3.5, 2.2], [1.8, 1.2]], FILL = [30, 35] // the snow's own octaves: [wavelength, amplitude] (m)
  const LAND = [
    // Forest: rolling hills; its scarps are the plan's tilted rooms.
    (x, z, M, e, D) => M + 6 * fbm2(x / 80, z / 80, S + 30, 2) * smoothstep(20, 160, D),
    // Canyon: stripped beds cut by a drainage network (canyon, above), easing to the macro by the patch's edge so the blend never stacks its cut on a neighbour's slope.
    (x, z, M, e) => lerp(M, canyon(x, z), smoothstep(-70, 0, e)),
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
    // Snow: the macro under plain octaves of its own, down to the mesh's grain, that grow inward from the patch's edge and stand fuller on high ground than in the valleys. No ridged noise and no power: either draws needles over scooped hollows. The valleys are filled: the broad octaves bottom out on a soft floor FILL[0] m under the macro, rounded over FILL[1] m, and the fine ones lie thinner on it.
    (x, z, M, e) => {
      let v = 0, fine = 0, rough = 1
      for (let o = 0; o < PEAKS.length && PEAKS[o][0] >= GRAIN * res; o++) {
        const [l, a] = PEAKS[o], [co, si] = rot[o], n = noise2((x * co - z * si) / l, (x * si + z * co) / l, S + 230 + o)
        if (l >= 27) v += a * rough * n
        else fine += a * rough * n
        if (!o) rough = 0.5 + 0.5 * smoothstep(-0.4, 0.3, n)
      }
      const u = v + FILL[0], r = Math.sqrt(u * u + FILL[1] * FILL[1])
      return M + (0.15 + 0.85 * (1 - Math.exp(-Math.max(e, 0) / 60))) * (0.5 * (u + r) - FILL[0] + fine * (0.35 + 0.65 * smoothstep(0.1, 0.6, 0.5 + (0.5 * u) / r)))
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

  // The coast brushes (16-terrain-v12.md, The coast). Neither raises the land nor deepens the sea. Along the low, even half of the shore a beach: the land squashed under a cap that climbs gently from the water, the sea bed left as it lies. Along the hilly half a rocky shore: the first metres out of the water stand up as a step STEP_C tall at most, which then gives the height back, and angular rocks of three sizes crowd the shore in clusters, some out of the shallows. Those rocks are the one thing that moves the waterline. Never at a swamp, which stands behind its own rim. es must hold this point's patch distances.
  const ROCKS = [[9, 207], [4.2, 208], [2, 209]], STEP_C = 3
  function brush(x, z, h, D) {
    const dry = smoothstep(-12, -45, es[SWAMP])
    if (!dry) return h
    const hilly = (sample(aHill, AN, AR, x, z) - HILL[0]) / HILL[1] + 0.6 * noise2(x / 260, z / 260, S + 55), cliffy = smoothstep(-0.2, 0.2, hilly), wb = (1 - cliffy) * dry, wc = cliffy * dry
    let out = h
    if (wb > 0 && h > 0) {
      const wide = 14 + 22 * (0.5 + 0.5 * noise2(x / 150, z / 150, S + 67)), rise = 0.05 + 0.04 * (0.5 + 0.5 * noise2(x / 140, z / 140, S + 68)), Dp = Math.max(D, 0)
      const cap = 0.5 + (Dp < wide ? rise * Dp : rise * wide + 0.16 * (Dp - wide)), v = 0.6 * h
      out = lerp(h, v / Math.cbrt(1 + (v / cap) ** 3), wb * smoothstep(wide + 90, wide + 20, D))
    }
    if (wc > 0 && h > -3 && D > -24 && D < 40) {
      const A = wc * smoothstep(40, 14, D) * Math.max(0, STEP_C * (0.25 + 0.75 * noise2(x / 60, z / 60, S + 57)))
      if (A > 0 && out > 0) out += A * smoothstep(0, 0.8, out) * smoothstep(3 * A, 1.2 * A, out)
      const crowd = wc * smoothstep(-24, -8, D) * smoothstep(36, 10, D) * smoothstep(-3, -1.2, h) * smoothstep(-0.25, 0.35, noise2(x / 48, z / 48, S + 58))
      if (crowd > 0) for (const [size, sd] of ROCKS) {
        if (size < GRAIN * res) continue
        const c = cell2(x / size, z / size, S + sd), id = c[2]
        if (((id >>> 12) & 255) > 150 * crowd) continue
        const tall = size * (0.12 + 0.3 * (((id >>> 20) & 63) / 63)) * (1 + 0.5 * ((((id >>> 26) & 63) / 63 - 0.5) * (x / size - c[4]) + (((id >>> 22) & 63) / 63 - 0.5) * (z / size - c[5])))
        out += Math.min(1, 3 * crowd) * tall * smoothstep(0, Math.max(0.28, Math.min(0.9, (2 * res) / size)), c[1] - c[0])
      }
    }
    return out
  }

  /** Elevation at (x, z), negative under the sea. layer 'macro': the macro alone. 'land': each biome's landform, blended across the patch borders. Any other: that with the coast brushed, the land the plan cuts its rooms from. */
  function T(x, z, layer) {
    const m = macro(x, z), M = m.h, Ml = m.low
    if (layer === 'macro') return M
    const D = coast(x, z)
    patch(x, z)
    let h = 0, tot = 0, wS = 0, wC = 0, bank = 0
    if (D > 0) {
      const W = 34 + 26 * (0.5 + 0.5 * noise2(x / 310, z / 310, S + 52))
      for (let b = 0; b < BIOMES.length; b++) {
        const g = smoothstep(-W, W, es[b])
        if (g < 0.004) continue
        const l = LAND[b](x, z, M, es[b], D, Ml)
        if (b === SWAMP) { wS = g; bank = l }
        if (b === CANYON) wC = g
        h += g * l; tot += g
      }
    }
    if (!tot) h = M
    else {
      h /= tot
      // Nothing inside a swamp lies under its own ground, and the land outside falls away from it no faster than a bank: the water is held wherever the patch sits.
      if (wS) h = Math.max(h, bank - 0.6 * Math.max(0, -es[SWAMP]))
      // A swamp by the sea stands behind a rim that holds its water: a hummocky core 2.5 to 5.5 m over its ground, never broken, that in some stretches stays a narrow low bank and in others widens under crags of their own size, up to about 25 m tall. big picks the stretch; foot, how far from the sea it starts to rise.
      if (wS > 0.15 * tot && D < 85) {
        const big = smoothstep(-0.5, 0.6, noise2(x / 150, z / 150, S + 53)), foot = 3 + 12 * (0.5 + 0.5 * noise2(x / 70, z / 70, S + 58)), rise = foot + 4 + 12 * big, fall = 10 + 14 * big, wide = Math.max(rise + fall + 4, 22 + 48 * big * big + 10 * noise2(x / 45, z / 45, S + 55))
        const c = cell2(x / 60, z / 60, S + 56), r = 0.3 + 0.4 * (((c[2] >>> 8) & 255) / 255), crag = smoothstep(r, 0.35 * r, c[0]) * (2 + 18 * big) * (0.4 + 0.6 * (((c[2] >>> 16) & 255) / 255)) * (0.7 + 0.6 * ridged2(x / 16, z / 16, S + 57, 2))
        h += smoothstep(0.15, 0.6, wS / tot) * smoothstep(foot, rise, D) * smoothstep(wide, wide - fall, D) * (2.5 + 3 * ridged2(x / 34, z / 34, S + 54, 2) + crag)
      }
      // No landform sinks dry land under the sea or fills a pool of it, and each eases back to the macro over the last stretch to the water and the macro's last 0.8 m above it, so the shoreline stays where the macro crosses sea level. A swamp and a canyon, which never dip under the sea, keep their own ground to within 10 m of it.
      if (h < 1.5) h = Math.max(h, Math.min(M, 1.5))
      h = M + (h - M) * smoothstep(0, lerp(Math.max(30, 4 * Math.abs(h - M)), 10, (wS + wC) / tot), D) * smoothstep(0, 0.8, M)
    }
    if (layer === 'land') return h
    if (D <= 240 && D >= -100) h = brush(x, z, h, D)
    const f = h > 0 && lifted.get(layer)
    return f ? h + f(x, z) : h
  }
  // Each lifted layer's Δ (lift.js), zero under the sea and never taking land under it.
  const lifted = new Map()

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

  return { seed, grain: (r) => { res = r }, lift: (layer, f) => { if (!LIFTED.has(layer)) throw new Error(`layer ${layer} takes no lift`); lifted.set(layer, f) }, coast, macro, T, mesa, biomeAt, sectorAt, waterAt, shore, sectors, swamps, share, atlas: { n: AN, res: AR, H: aH, D: aD, sector: aSec, biome: aBio } }
}
