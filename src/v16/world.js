// The v16 island's first layers. Macro: a mild cone that runs on down under the sea, under octaves of jitter that run under it too, so the island is a range of mountains and its coast is wherever that heightmap crosses sea level (y = 0): bays, spits and islands, never a drawn outline (00-requirements.md, locked in). Sectors: about ten, each a mountain and its skirts, ordered from the start cove to the summit. Biomes: every sector holds a patch of each, placed by affinity. Land: each biome's landform deformed out of the macro. Coast: brushes along the shore, beach on the low half, a low step and rocks on the hilly half. T is the elevation the plan cuts its rooms from. Metres, origin at the island's centre, x east, z south. Design: design/pocket/16-terrain-v11.md. Three-free.
import { noise2, fbm2, ridged2, cell2, hash2, clamp, lerp, smoothstep } from './noise.js'

export const HALF = 2300 // the world square is [-HALF, HALF] on x and z
export const FOREST = 0, CANYON = 1, JUNGLE = 2, DESERT = 3, SWAMP = 4, SNOW = 5
export const SECTORS = 10
export const LAYERS = ['macro', 'land', 'coast', 'slabs', 'joined'] // what makePlan can stop at; each is baked under its own name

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
const SHELF = [6, 30, 120, 1 / 9], DEEP = 40, OUT = [400, 900, 250, 0.8] // the sea bed off the bare cone: a shelf [depth (m), the run (m) it is reached in, its width (m), the slope it leaves by] that falls toward DEEP (m) below it. OUT: the jitter fades over [0] m of sea, or where it stands taller holds at [3] of itself to [2] m out and is gone by [1]
const ISLES = [120, 420, 0.45, 1], SOUND = [1.5, 12] // past the shelf, between ISLES[0] and [1] m out, the two broadest octaves win back [2] of their strength (on the 0.3 they keep at the shore) and the 205 m octave gains [3], so drowned ranges stand up as chains of islands. SOUND: water is deepened by up to [0] of itself, the shallows most, falling off over [1] m of depth, so a sound parts an islet from the shore and no waterline moves
const CR = 4, AR = 8 // the coast raster's cell (m) and the atlas's
const LEAD = 0.34 // a sector's lead biome's share of it; the other five split the rest
const SEA_SWAMP = 4.3 // the lowest a swamp's water stands (m above the sea)
const DESERT_INNER = 2 // a desert seed's pull toward its sector's interior, against its fit to the land
const SWAMP_RISE = 30 // how far above its seed a lead swamp's patch may climb (m of smoothed macro)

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

  /** The macro's jitter octaves of wavelength GRAIN * r0 up to (not including) GRAIN * r1 at (x, z), as they stand inland. */
  function jitter(x, z, r0, r1) {
    let v = 0
    for (let o = 2; o < OCT.length; o++) { const [l, a] = OCT[o], [co, si] = rot[o]; if (l >= GRAIN * r0 && l < GRAIN * r1) v += a * noise2((x * co - z * si) / l, (x * si + z * co) / l, S + 20 + o) }
    return v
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
    // inner: how far (cells) each mainland cell stands from its sector's edge or the sea. A desert seeds deep inside, where it has room to grow round.
    const inner = new Float32Array(NA)
    for (let k = 0; k < NA; k++) { const i = k % AN; inner[k] = main[k] && i > 0 && i < AN - 1 && [k - 1, k + 1, k - AN, k + AN].every((q) => main[q] && aSec[q] === aSec[k]) ? Infinity : 0 }
    chamfer(inner, AN)
    cellsOf.forEach((list, s) => {
      const R = Math.sqrt((list.length * AR * AR) / Math.PI), seeds = new Array(6).fill(-1), n = list.length
      for (const b of ORDER) {
        let best = -1, bv = -1e9
        for (const k of list) {
          if (aD[k] < 24) continue
          let v = AFF[b](k) + (b === DESERT ? DESERT_INNER * Math.min(1, (inner[k] * AR) / (0.5 * R)) : 0)
          for (let c = 0; c < 6; c++) {
            const q = seeds[c]
            if (q < 0) continue
            v -= 1.3 * Math.exp(-Math.hypot(ax(q) - ax(k), az(q) - az(k)) / R / 0.4)
          }
          if (v > bv) { bv = v; best = k }
        }
        seeds[b] = best
      }
      const quota = BIOMES.map((_, b) => n * (b === sectors[s].lead ? LEAD : (1 - LEAD) / 5)), count = new Array(6).fill(0), H = BIOMES.map(() => heap())
      // Desert (7.5x) and swamp (3x) weigh distance from their seed more than the rest, so they grow as compact blobs rather than following contour bands.
      const pri = (b, k) => -(AFF[b](k) - (b === DESERT ? 6 : b === SWAMP ? 2.4 : 0.8) * Math.hypot(ax(seeds[b]) - ax(k), az(seeds[b]) - az(k)) / R + 0.12 * noise2(ax(k) / 90, az(k) / 90, S + 60 + b))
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
  // Canyon tablelands (16-terrain-v11.md, Canyon). Each site is one tableland: a flattish top near the guide (the macro blurred over about 90 m) under its site, tilted, rolling and sometimes domed, standing out to its border with the sites round it. Across four borders in five a slot parts the two tops, down to a floor that follows the guide and runs 2 * FLOOR[0] to 2 * (FLOOR[0] + FLOOR[1]) m wide between the walls' feet, less up to about 7 m a side where a wall wanders out (bow), so never under 10 m (00-requirements.md "v14 reviewed"); across the rest the tops meet in a step. A wall is a cliff of CLIFF metres at most over a bank of rubble. Sites stand closer on steep ground, so the step from one top to the next stays near STEP.
  const STEP = 34, FOLLOW = 0.1, REACH = 150, CLIFF = [20, 60], BUTTE = 100, STRATA = 10, WARP = 18, ROUND = 9, FLOOR = [11, 8], LIP = 0.35, BK = 128, BN = Math.ceil((2 * HALF) / BK)
  const guide = (x, z) => sample(aHs, AN, AR, x, z)
  const slotFloor = (x, z, G) => Math.max(2.5, G - (12 + 12 * (0.5 + 0.5 * noise2(x / 300, z / 300, S + 36))))
  const slotted = (a, b) => (hash2(Math.min(a, b), Math.max(a, b), S + 38) & 255) < 210
  // mX, mZ: a site. mT: its top's height less the share of the guide it follows. mSx, mSz: the top's tilt. mD, mI: a domed top's height and 1 / its radius squared. mL: how its walls lean, 0..1. bkt, at: the sites of each BK m bucket.
  const [mX, mZ, mT, mSx, mSz, mD, mI, mL, bkt, at] = (() => {
    const P = 14, n = Math.ceil((2 * HALF) / P), cand = []
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = hash2(i, j, S + 33), x = -HALF + (i + (u & 1023) / 1024) * P, z = -HALF + (j + ((u >>> 10) & 1023) / 1024) * P
      if (sample(sd[CANYON], AN, AR, x, z) > -150 && coast(x, z) > -10) cand.push([u >>> 20, x, z, hash2(i, j, S + 34), hash2(i, j, S + 39)])
    }
    cand.sort((p, q) => p[0] - q[0] || p[1] - q[1])
    const X = [], Z = [], R = [], T = [], Sx = [], Sz = [], D = [], I = [], Ln = [], grid = Array.from({ length: BN * BN }, () => [])
    for (const [, x, z, v, v2] of cand) {
      // r: how near another site may stand, from the guide's fall here and then from its whole fall across that reach. 0.6 * twice the largest r stays under BK.
      const g = Math.hypot(guide(x + 10, z) - guide(x - 10, z), guide(x, z + 10) - guide(x, z - 10)) / 20, r1 = clamp((0.55 * STEP) / Math.max(g, 0.01), 26, 80), at0 = guide(x, z)
      let lo = at0, hi = at0
      for (const [dx, dz] of NB8) { const q = guide(x + dx * r1, z + dz * r1); if (q < lo) lo = q; if (q > hi) hi = q }
      const r = clamp(r1 * Math.min(1, (1.1 * STEP) / (hi - lo + 1e-6)) * (0.6 + 0.8 * ((v & 255) / 255)), 20, 100)
      const bi = Math.floor((x + HALF) / BK), bj = Math.floor((z + HALF) / BK)
      let free = true
      for (let dj = -1; dj <= 1 && free; dj++) for (let di = -1; di <= 1 && free; di++) {
        const cell = grid[clamp(bj + dj, 0, BN - 1) * BN + clamp(bi + di, 0, BN - 1)]
        for (const k of cell) if (Math.hypot(X[k] - x, Z[k] - z) < 0.6 * (r + R[k])) { free = false; break }
      }
      if (!free) continue
      // Three tops in ten are domed; each tilts its own way by up to 3.5 degrees.
      const dome = ((v >>> 20) & 15) < 5 ? 2 + 0.07 * r * (((v >>> 24) & 15) / 15) : 0, a = ((v2 & 1023) / 1024) * 6.2832, tilt = 0.06 * (((v2 >>> 10) & 255) / 255)
      grid[bj * BN + bi].push(X.length)
      X.push(x); Z.push(z); R.push(r); T.push(at0 * (1 - FOLLOW) + 14 * (((v >>> 8) & 255) / 255 - 0.5)); Sx.push(tilt * Math.cos(a)); Sz.push(tilt * Math.sin(a)); D.push(dome); I.push(1 / (1.3 * r) ** 2); Ln.push(((v >>> 28) & 15) / 15)
    }
    const at = new Uint32Array(BN * BN + 1), flat = []
    grid.forEach((cell, q) => { flat.push(...cell); at[q + 1] = flat.length })
    return [Float32Array.from(X), Float32Array.from(Z), Float32Array.from(T), Float32Array.from(Sx), Float32Array.from(Sz), Float32Array.from(D), Float32Array.from(I), Float32Array.from(Ln), Uint32Array.from(flat), at]
  })()
  const cy = { h: 0, k: -1, top: 0, G: 0, F: 0, roll: 0, lip: 0, foot: 0 }, near = new Int32Array(1024), nearD = new Float32Array(1024), nearV = new Float32Array(1024), eK = new Int32Array(1024), eJ = new Int32Array(1024), eU = new Float32Array(1024), eT = new Float32Array(1024), eL = new Float32Array(1024)
  /** Site k's top at (x, z), d2 metres squared from the site, given the guide and the rolling there. */
  const topOf = (k, x, z, d2, G, roll) => mT[k] + FOLLOW * G + roll + mSx[k] * (x - mX[k]) + mSz[k] * (z - mZ[k]) + mD[k] * Math.max(0, 1 - d2 * mI[k])
  /** The canyon before its blocks are broken, into cy: h the ground; k the site whose top or wall it is (-1 on a slot's floor) and top that top's height here; lip, 0..1, on a top within 6 m of an edge that stands over a slot or a lower top; foot, 0..1, within 6 m of the foot of a wall that climbs from here. The ground is the highest of the slot floor and every site's solid: its top out to its border (drawn in by half a slot where one runs, and wandering), then a cliff at its own lean, then rubble. */
  function canyon0(x, z) {
    const bi = clamp(Math.floor((x + HALF) / BK), 2, BN - 3), bj = clamp(Math.floor((z + HALF) / BK), 2, BN - 3)
    // Sites are measured from a warped point, so the borders between tops bend instead of running straight.
    const px = x + WARP * noise2(x / 120, z / 120, S + 160), pz = z + WARP * noise2(x / 120, z / 120, S + 161)
    let m = 0, f2 = Infinity
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const q = (bj + dj) * BN + bi + di
      for (let e = at[q]; e < at[q + 1]; e++) { const k = bkt[e], dx = mX[k] - px, dz = mZ[k] - pz, d = dx * dx + dz * dz; near[m] = k; nearD[m++] = d; if (d < f2) f2 = d }
    }
    if (m > near.length) throw new Error(`${m} canyon sites around ${x}, ${z}: more than canyon0 holds`)
    const G = cy.G = guide(x, z), F = cy.F = slotFloor(x, z, G)
    let roll = 0
    for (const [l, a, sd] of ROLL) if (l >= GRAIN * res) roll += a * noise2(x / l, z / l, S + sd)
    cy.roll = roll; cy.h = cy.top = F; cy.k = -1; cy.lip = cy.foot = 0
    if (!m) return
    // No wall or bank reaches further than REACH m past the nearest site's own distance.
    const f1 = Math.sqrt(f2), far = (f1 + REACH) ** 2
    const Dc = coast(x, z), bow = 7 * fbm2(x / 60, z / 60, S + 136, 4) + rimCut(x, z), half = FLOOR[0] + FLOOR[1] * (0.5 + 0.5 * noise2(x / 140, z / 140, S + 34)), leanHere = 0.5 + 0.5 * noise2(x / 75, z / 75, S + 35)
    const cliff = lerp(CLIFF[0], CLIFF[1], smoothstep(-0.5, 0.4, noise2(x / 120, z / 120, S + 133))), bank = 0.74 + 0.08 * noise2(x / 40, z / 40, S + 134), round = 0.3 + 2.5 * smoothstep(0.1, 0.7, noise2(x / 65, z / 65, S + 208))
    let h = F, kt = -1, ne = 0
    for (let e = 0; e < m; e++) {
      const k = near[e], dk2 = nearD[e]
      if (dk2 > far) continue
      const tk = topOf(k, x, z, dk2, G, roll)
      // A site this far past its border cannot reach the ground here, nor stand a foot within 9 m.
      if (tk - 0.65 * Math.max(0, 0.5 * (Math.sqrt(dk2) - f1) - 18) < h) continue
      // run: how far the wall reaches out from its lip to its foot. Across a slot the lip stands back of the border by that and half the floor, so a slot keeps a floor of 2 * half between its feet.
      const lean = Math.max(res / 8, lerp(0.12, 0.7, smoothstep(0.15, 0.85, 0.55 * leanHere + 0.45 * mL[k]))), run = (y) => (y < cliff ? y * lean : cliff * lean + (y - cliff) / bank), slot = half + run(Math.max(0, tk - F))
      // s: how far past its border the point lies, as a soft max over the borders with every neighbour, which rounds a top's corners over about ROUND m.
      let mx = -1e9, jb = -1, sum = 0
      for (let i = 0; i < m; i++) {
        if (i === e || nearD[i] > far) { nearV[i] = -1e9; continue }
        const j = near[i], v = nearV[i] = (dk2 - nearD[i]) / (2 * Math.hypot(mX[k] - mX[j], mZ[k] - mZ[j])) + (slotted(k, j) ? slot : 0)
        if (v > mx) { mx = v; jb = i }
      }
      for (let i = 0; i < m; i++) if (nearV[i] > mx - 6 * ROUND) sum += Math.exp((nearV[i] - mx) / ROUND)
      let s = jb < 0 ? -99 : mx + ROUND * Math.log(sum)
      // The sea is a border too, set back so the wall's own cliff and rubble come down to 1 m 5 to 19 m from the water as it wanders: T's last 10 m to the shore then has little left to squeeze into a sheer drop.
      const sea = run(tk - 1) + 12 - Dc
      if (sea > s) { s = sea; jb = -1 }
      const u = s + bow, a = 2 * round * lean, d = 0.5 * (u + Math.sqrt(u * u + a * a))
      const v = tk - (d < cliff * lean ? d / lean : cliff + (d - cliff * lean) * bank)
      eK[ne] = k; eJ[ne] = jb; eU[ne] = u; eT[ne] = tk; eL[ne] = lean
      if (v > h) { h = v; kt = ne }
      ne++
    }
    cy.h = h
    for (let i = 0; i < ne; i++) {
      const H = eT[i] - h
      if (i === kt || H < 2) continue
      const run = H < cliff ? H * eL[i] : cliff * eL[i] + (H - cliff) / bank
      cy.foot = Math.max(cy.foot, smoothstep(run + 6, run + 1.5, eU[i]) * smoothstep(2, 6, H))
    }
    if (kt < 0) return
    cy.k = eK[kt]; cy.top = eT[kt]
    if (eU[kt] < 0) {
      const i = eJ[kt], below = i < 0 || slotted(eK[kt], near[i]) ? F : Math.max(F, topOf(near[i], x, z, nearD[i], G, roll))
      cy.lip = smoothstep(-6, -1, eU[kt]) * smoothstep(2, 6, eT[kt] - below)
    }
  }
  /** How far (m) the walls at (x, z) stand back of their line: clefts, ridged notches cut into the rims along some stretches, and a jag that crinkles every wall to its own degree. */
  function rimCut(x, z) {
    let v = 0
    const g = smoothstep(-0.15, 0.35, noise2(x / 260, z / 260, S + 141))
    if (g > 0) for (const [l, a, sd] of CLEFT) if (l >= 4 * GRAIN * res) v += g * a * (1 - smoothstep(0, 0.11, Math.abs(noise2(x / l, z / l, S + sd))))
    const jag = 0.3 + 0.8 * smoothstep(-0.4, 0.4, noise2(x / 130, z / 130, S + 146))
    for (const [l, a, sd] of JAG) if (l >= GRAIN * res) v += jag * a * (0.4 - Math.abs(noise2(x / l, z / l, S + sd)))
    return v
  }
  /** The canyon at (x, z). Its tops and floors stand as canyon0 makes them. Along its walls, lips and feet the ground is broken, to a degree that wanders from none (an intact rim) to all, into angular blocks of four sizes, big ones or fine crumble as a second field decides, a block taking the height the unbroken ground has at its own site, so a wall becomes a tumble of them. A point is drawn toward its block's site by less the nearer it lies to the block's edge, which leaves every block a steep side and no step the mesh cannot follow. Along a lip some blocks have dropped, at a wall's foot some lie fallen, and each on a wall leans its own way. */
  function canyon(x, z) {
    canyon0(x, z)
    const w = smoothstep(-0.3, 0.3, noise2(x / 190, z / 190, S + 144) + 0.35 * noise2(x / 70, z / 70, S + 201)) * Math.min(1, (cy.top - cy.h) / 1.5 + LIP * cy.lip + 0.6 * cy.foot)
    if (!w) return cy.h
    const crumb = smoothstep(-0.3, 0.3, noise2(x / 150, z / 150, S + 145))
    let qx = x, qz = z, tilt = 0, off = 0
    for (const [size, keep, sd] of BLOCKS) {
      if (size < GRAIN * res) continue
      const c = cell2(qx / size, qz / size, S + sd), id = c[2]
      if (((id >>> 12) & 255) >= keep) continue
      const s = Math.min(1, 4 * w) * (size >= 6 ? 1 - 0.75 * crumb : 0.45 + 0.55 * crumb) * smoothstep(0, Math.max(0.3, Math.min(0.9, (2 * res) / size)), c[1] - c[0]), nx = lerp(qx, c[4] * size, s), nz = lerp(qz, c[5] * size, s)
      tilt += (((id >>> 20) & 63) / 63 - 0.5) * (qx - nx) + (((id >>> 26) & 63) / 63 - 0.5) * (qz - nz)
      off += s * Math.max(0, ((id >>> 22) & 255) / 255 - 0.55 + 0.25 * crumb) * Math.min(size, 5)
      qx = nx; qz = nz
    }
    if (qx === x && qz === z) return cy.h
    canyon0(qx, qz)
    // A top's or a floor's own shape is carried from the block's site back to the point, so it stays seamless across its blocks.
    const G = guide(x, z), k = cy.k, wall = cy.top - cy.h, level = smoothstep(1.5, 0.2, wall)
    let carry = slotFloor(x, z, G) - cy.F
    if (k >= 0) {
      let roll = 0
      for (const [l, a, sd] of ROLL) if (l >= GRAIN * res) roll += a * noise2(x / l, z / l, S + sd)
      carry = level * (topOf(k, x, z, (mX[k] - x) ** 2 + (mZ[k] - z) ** 2, G, roll) - topOf(k, qx, qz, (mX[k] - qx) ** 2 + (mZ[k] - qz) ** 2, cy.G, cy.roll))
    }
    return cy.h + carry + 0.7 * tilt * Math.min(1, wall / 1.5 + LIP * cy.lip + 0.6 * cy.foot) + off * level * (cy.foot - LIP * cy.lip)
  }
  /** A butte's ground at (x, z), or -Infinity off one: mesas grown out of the canyon like the jungle's pillars but larger, each a flat top over the guide at its cell's site and a cliff of about 76 degrees to a steep talus. Tops stand on caprock strata STRATA m apart, at a level a slow field draws, so neighbours mostly share one and the plan's spans join them; some carry a narrower tier a stratum up, some a lobe a stratum or two down. e: metres inside the canyon patch, D: metres from the sea. */
  function butte(x, z, e, D) {
    const fade = smoothstep(5, 45, e) * smoothstep(20, 80, D)
    if (fade <= 0) return -Infinity
    const wx = x + 20 * noise2(x / 70, z / 70, S + 150), wz = z + 20 * noise2(x / 70, z / 70, S + 151)
    const c = cell2(wx / BUTTE, wz / BUTTE, S + 152), id = c[2]
    if (((id >>> 22) & 255) < 30) return -Infinity
    const u = hash2(id & 65535, id >>> 16, S + 153), v = hash2(id & 65535, id >>> 16, S + 154), sx = c[4] * BUTTE, sz = c[5] * BUTTE
    // room: metres to the cell's border, where every butte must have come down, so no border cuts one off in a straight wall.
    const room = 0.5 * (c[1] - c[0]) * BUTTE, lump = 1 + 0.2 * noise2(x / 26, z / 26, S + 155) + 0.08 * noise2(x / 9, z / 9, S + 156)
    const G = guide(sx, sz), lift = 26 + 36 * smoothstep(-0.5, 0.5, noise2(sx / 350, sz / 350, S + 157)) + STRATA * ((((u >>> 8) & 7) === 0) - (((u >>> 8) & 7) === 1))
    const rad = BUTTE * (0.13 + 0.17 * ((u & 255) / 255)), tall = Math.max(22, STRATA * Math.round((G + lift) / STRATA) - G) * fade, top = G + tall
    // No one drop stands taller than CLIFF[1] (00-requirements.md, the canyon cliff limit): past it the wall becomes talus, and a butte gains height in tiers.
    const drop = Math.min(CLIFF[1], 0.85 * tall), wall = (t, r, d) => { const q = d - r * lump, s = 0.5 * (q + Math.sqrt(q * q + 1.5)); return t - Math.min(4 * s, drop) - 1.3 * Math.max(0, s - drop / 4) }
    let h = wall(top + 0.01 * ((u >>> 16) & 127) - 0.6, rad, c[0] * BUTTE)
    const a = ((v & 1023) / 1023) * 6.2832, ca = Math.cos(a), sa = Math.sin(a)
    if ((v >>> 10) & 1 && rad >= 18) {
      const r2 = Math.max(10, rad * (0.38 + 0.27 * (((v >>> 11) & 255) / 255))), o = (rad - r2) * 0.7 * (((v >>> 19) & 31) / 31)
      h = Math.max(h, wall(top + STRATA * fade, r2, Math.hypot(wx - sx - o * ca, wz - sz - o * sa)))
    }
    if ((v >>> 24) & 1) {
      const r3 = Math.max(12, rad * (0.45 + 0.3 * (((v >>> 25) & 127) / 127))), o = rad + 0.35 * r3
      h = Math.max(h, wall(top - STRATA * (1 + ((u >>> 4) & 1)) * fade, r3, Math.hypot(wx - sx + o * ca, wz - sz + o * sa)))
    }
    return h - 6 * Math.max(0, 6 - room)
  }
  const ROLL = [[70, 1.5, 210], [34, 0.8, 211], [15, 0.3, 212], [6.5, 0.1, 213], [2.9, 0.04, 214]], BLOCKS = [[1.7, 128, 205], [3.3, 153, 204], [6.5, 128, 203], [13, 77, 202]], CLEFT = [[46, 11, 142], [19, 5, 143]], JAG = [[23, 2.2, 147], [9, 1.2, 148]] // a top's rolling: [wavelength, height (m), seed]. The blocks, finest first: [size (m), how many of 255 stand as one block, seed]. Clefts and jag: [wavelength, m, seed]
  const PEAKS = [[220, 100], [110, 58], [55, 33], [27, 18], [14, 9], [7, 4.2], [3.5, 2.2], [1.8, 1.2]], FILL = [30, 35] // the snow's own octaves: [wavelength, amplitude] (m)
  const LAND = [
    // Forest: rolling hills; its scarps are the plan's tilted rooms.
    (x, z, M, e, D) => M + 6 * fbm2(x / 80, z / 80, S + 30, 2) * smoothstep(20, 160, D),
    // Canyon: tablelands parted by slots, and buttes grown out of them (canyon, butte, above).
    (x, z, M, e, D) => Math.max(canyon(x, z), butte(x, z, e, D)),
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

  // The coast brushes (16-terrain-v11.md, The coast). Neither raises the land nor deepens the sea. Along the low, even half of the shore a beach: the land squashed under a cap that climbs gently from the water, the sea bed left as it lies. Along the hilly half a rocky shore: the first metres out of the water stand up as a step STEP_C tall at most, which then gives the height back, and angular rocks of three sizes crowd the shore in clusters, some out of the shallows. Those rocks are the one thing that moves the waterline. Never at a swamp, which stands behind its own rim. es must hold this point's patch distances.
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
      for (const c of chasms) h = chasm(c, x, z, h)
    }
    return layer === 'land' || D > 240 || D < -100 ? h : brush(x, z, h, D)
  }

  // Frozen chasms (16-terrain-v11.md, Snow; 00-requirements.md "Snow chasms are made in layer 2"): one across the broadest stretch of each of the CHASM.most largest snow patches, the short way. The land within CHASM.ease of it eases onto one even grade, so its lips stand level, and its floor lies CHASM.deep under them, rising to them over CHASM.ramp at each end so both ends open onto the snow.
  const CHASM = { most: 2, least: 2000, deep: 28, half: 13, wall: 0.15, ease: 40, lip: 8, ramp: 90, long: 400, wander: 24, grade: 0.08 }
  const chasms = [], cut = { f: 0 }
  /** The chasm c's cut of h at (x, z); cut.f is how far down its walls the point lies, 0..1. */
  function chasm(c, x, z, h) {
    const dx = x - c.x, dz = z - c.z, along = dx * c.ux + dz * c.uz
    if (along < c.lo - CHASM.ease || along > c.hi + CHASM.ease) return h
    const off = Math.abs(dz * c.ux - dx * c.uz + CHASM.wander * (noise2(along / 110, c.n * 7.3, S + 97) + 0.3 * noise2(along / 35, c.n * 3.7, S + 99))), half = CHASM.half * (0.9 + 0.2 * noise2(along / 45, c.n * 5.1, S + 98))
    const out = Math.hypot(Math.max(0, off - half), Math.max(0, c.lo - along, along - c.hi))
    if (out > CHASM.ease) return h
    // The eased land keeps a little of its own roughness, and the ease's reach wanders, so the lips are no level band.
    const lip = c.a + c.g * along, depth = CHASM.deep * clamp(Math.min(along - c.lo, c.hi - along) / CHASM.ramp, 0, 1), run = CHASM.wall * CHASM.deep
    const reach = CHASM.ease * (0.7 + 0.3 * noise2(x / 50, z / 50, S + 96)), eased = lerp(lip + 0.6 * clamp(h - lip, -1.5, 1.5), h, smoothstep(CHASM.lip, reach, out)), inside = half - off
    if (inside <= 0 || depth <= 0) return eased
    const f = cut.f = clamp(inside / run, 0, 1)
    return eased - depth * f
  }
  {
    const seen = new Uint8Array(NA), patches = []
    for (let k0 = 0; k0 < NA; k0++) {
      if (aBio[k0] !== SNOW || !isLand(k0) || seen[k0]) continue
      const cells = [k0]
      seen[k0] = 1
      for (let h = 0; h < cells.length; h++) for (const [di, dj] of NB8) { const q = cells[h] + dj * AN + di; if (q >= 0 && q < NA && aBio[q] === SNOW && isLand(q) && !seen[q]) { seen[q] = 1; cells.push(q) } }
      if (cells.length >= CHASM.least) patches.push(cells)
    }
    patches.sort((p, q) => q.length - p.length)
    for (const cells of patches.slice(0, CHASM.most)) {
      let best = cells[0]
      for (const k of cells) if (sd[SNOW][k] > sd[SNOW][best]) best = k
      const cx = ax(best), cz = az(best)
      let xx = 0, xz = 0, zz = 0
      for (const k of cells) { const dx = ax(k) - cx, dz = az(k) - cz; if (dx * dx + dz * dz < 250 * 250) { xx += dx * dx; xz += dx * dz; zz += dz * dz } }
      const th = 0.5 * Math.atan2(2 * xz, xx - zz) + Math.PI / 2, ux = Math.cos(th), uz = Math.sin(th)
      const inSnow = (t) => sample(sd[SNOW], AN, AR, cx + t * ux, cz + t * uz) > 30
      let lo = 0, hi = 0
      while (lo > -CHASM.long / 2 && inSnow(lo - 8)) lo -= 8
      while (hi < CHASM.long / 2 && inSnow(hi + 8)) hi += 8
      if (hi - lo < 2 * CHASM.ramp + 40) continue
      let n = 0, ma = 0, mt = 0, aa = 0, ta = 0
      const pts = []
      for (let t = lo; t <= hi; t += 8) pts.push([t, T(cx + t * ux, cz + t * uz, 'land')])
      for (const [t, h] of pts) { ma += t; mt += h; n++ }
      ma /= n; mt /= n
      for (const [t, h] of pts) { aa += (t - ma) ** 2; ta += (t - ma) * (h - mt) }
      const g = clamp(ta / aa, -CHASM.grade, CHASM.grade)
      chasms.push({ n: chasms.length, x: cx, z: cz, ux, uz, lo, hi, a: mt - g * ma, g })
    }
  }
  /** How far down a chasm's walls (x, z) lies, 0 off one to 1 on its floor. */
  const chasmAt = (x, z) => { cut.f = 0; let h = 0; for (const c of chasms) h = chasm(c, x, z, h); return cut.f }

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

  return { seed, grain: (r) => { res = r }, coast, macro, jitter, T, mesa, chasms, chasmAt, biomeAt, sectorAt, waterAt, shore, sectors, swamps, share, atlas: { n: AN, res: AR, H: aH, D: aD, sector: aSec, biome: aBio } }
}
