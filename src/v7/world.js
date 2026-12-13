// The v7 island's first two layers: the macro shape (coast, biome sectors round a central crown, a coast-to-crown profile per sector) and each biome's landform deformed out of it. T is the elevation the plan cuts its rooms from. Metres, origin at the island's centre, x east, z south. Three-free.
import { noise2, fbm2, ridged2, cell2, clamp, lerp, smoothstep } from './noise.js'

export const HALF = 1450 // the world square is [-HALF, HALF] on x and z
export const FOREST = 0, CANYON = 1, JUNGLE = 2, DESERT = 3, SWAMP = 4, SNOW = 5
export const SWAMP_WATER = 4.3 // the swamp's water level (m above the sea)

// keep: share of the site lattice kept (fewer sites, larger cells). cells: room size in cells [min, max], most near min. tol: how far (m) a cell may sit off its room's plane. shelf: random offset of a room's plane (m). tj: random tilt added to it. gmax: steepest plane (rise over run). coast: how much of the shore is beach (0..1).
export const BIOMES = [
  { name: 'forest', keep: 0.85, cells: [2, 34], tol: 1.7, shelf: 1.7, tj: 0.15, gmax: 0.35, coast: 0.6, profile: (u) => 4 + 62 * u + 128 * u ** 3, rough: 16 },
  { name: 'canyon', keep: 0.62, cells: [3, 70], tol: 1.3, shelf: 1.3, tj: 0.05, gmax: 0.3, coast: 0.1, profile: (u) => 26 + 74 * u ** 0.8 + 96 * smoothstep(0.66, 1, u), rough: 9 },
  { name: 'jungle', keep: 1, cells: [1, 16], tol: 1.5, shelf: 1.5, tj: 0.13, gmax: 0.35, coast: 0.35, profile: (u) => 5 + 56 * u ** 1.3 + 134 * u ** 4, rough: 12 },
  { name: 'desert', keep: 0.5, cells: [4, 160], tol: 2.4, shelf: 1.1, tj: 0.05, gmax: 0.2, coast: 0.7, profile: (u) => 6 + 60 * u + 70 * u ** 3, rough: 10 },
  { name: 'swamp', keep: 0.8, cells: [2, 24], tol: 0.6, shelf: 0.1, tj: 0.004, gmax: 0.03, coast: 0.8, profile: (u) => 4.55 + 1.4 * u + 175 * smoothstep(0.6, 1, u) ** 1.3, rough: 1 },
  { name: 'snow', keep: 0.75, cells: [1, 22], tol: 1.8, shelf: 1.6, tj: 0.15, gmax: 0.36, coast: 0, profile: (v) => 198 + 100 * v ** 0.8, rough: 14 },
]

// Sector centres in degrees from east turning south, in ring order, and the ridge raised on each sector's boundary with the next.
const RING = [
  { b: FOREST, at: 90, ridge: 55 },
  { b: SWAMP, at: 165, ridge: 0 },
  { b: DESERT, at: 235, ridge: 22 },
  { b: JUNGLE, at: 305, ridge: 26 },
  { b: CANYON, at: 375, ridge: 32 },
]

export function makeWorld(seed = 1) {
  const S = seed * 1000
  const TAU = Math.PI * 2
  const jit = (i) => (noise2(i * 7.3, 0.5, S + 1) * 9 * Math.PI) / 180
  // bounds[i] is the angle where RING[i] meets RING[i + 1]; the last wraps to the first.
  const bounds = RING.map((s, i) => (((s.at + (i + 1 < RING.length ? RING[i + 1].at : RING[0].at + 360)) / 2) * Math.PI) / 180 + jit(i))

  const coastR = (th) => 1240 * (1 + 0.1 * noise2(Math.cos(th) * 1.3, Math.sin(th) * 1.3, S + 2) + 0.055 * noise2(Math.cos(th) * 3.4, Math.sin(th) * 3.4, S + 3))

  /** 1 at the centre, 0 on the coast, negative out to sea. */
  function landS(x, z) {
    const wx = x + 60 * noise2(x / 330, z / 330, S + 4), wz = z + 60 * noise2(x / 330, z / 330, S + 5)
    const r = Math.hypot(wx, wz), th = Math.atan2(wz, wx)
    return 1 - r / coastR(th) + 0.035 * noise2(x / 150, z / 150, S + 6) + 0.012 * noise2(x / 55, z / 55, S + 7)
  }

  const out = { b: 0, nb: 0, edge: 0, ridge: 0, crown: 0, s: 0, u: 0, v: 0 }
  /** The sector at (x, z): biome b, the neighbour nb across the nearest sector boundary, edge metres to it, that boundary's ridge height, and crown > 0 inside the crown (in blend widths). Returns a shared object. */
  function sector(x, z) {
    const r = Math.hypot(x, z)
    let th = Math.atan2(z, x) + 0.22 * noise2(r / 420, 3.7, S + 8) + 0.05 * noise2(x / 200, z / 200, S + 9)
    th = ((th % TAU) + TAU) % TAU
    let bestD = 9, bi = 0
    for (let i = 0; i < RING.length; i++) {
      let d = th - (((bounds[i] % TAU) + TAU) % TAU)
      d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI
      if (Math.abs(d) < Math.abs(bestD)) { bestD = d; bi = i }
    }
    // Past boundary i (d > 0) lies RING[i + 1]; before it RING[i].
    const here = bestD > 0 ? RING[(bi + 1) % RING.length] : RING[bi], there = bestD > 0 ? RING[bi] : RING[(bi + 1) % RING.length]
    const s = landS(x, z)
    const s0 = 0.56 + 0.07 * noise2(Math.cos(th) * 2.2, Math.sin(th) * 2.2, S + 10) + 0.03 * noise2(x / 240, z / 240, S + 11)
    const wc = 0.045 + 0.05 * (0.5 + 0.5 * noise2(Math.cos(th) * 1.7 + 9, Math.sin(th) * 1.7, S + 12))
    out.b = here.b; out.nb = there.b; out.edge = Math.abs(bestD) * r; out.ridge = RING[bi].ridge
    out.crown = (s - s0) / wc; out.s = s; out.u = clamp(s / s0, 0, 1)
    out.v = clamp((s - s0) / (1 - s0), 0, 1)
    return out
  }

  // Layer 2, one function per biome: the sector profile M deformed into that biome's landform.
  const B = BIOMES
  const LAND = [
    // Forest: rolling hills; its scarps are the plan's tilted rooms.
    (x, z, u, M) => M + 6 * fbm2(x / 80, z / 80, S + 20, 2) * smoothstep(0.03, 0.2, u),
    // Canyon: flat plateaus, each at its own level, with slots cut between most of them down to a floor that climbs inland.
    (x, z, u, M) => {
      const wx = x + 22 * noise2(x / 90, z / 90, S + 30), wz = z + 22 * noise2(x / 90, z / 90, S + 31)
      const c = cell2(wx / 190, wz / 190, S + 32), e = (c[1] - c[0]) * 95, id1 = c[2], id2 = c[3]
      const us = sector(c[4] * 190, c[5] * 190).u, Ms = B[CANYON].profile(us)
      const top = Ms + (((id1 >>> 8) & 255) / 255 - 0.5) * 26 + 0.25 * (M - Ms)
      if ((((id1 ^ id2) >>> 5) & 255) >= 165) return top
      const hw = 9 + 16 * (0.5 + 0.5 * noise2(x / 140, z / 140, S + 33))
      const floor = Math.max(2.5, M - 34 - 36 * (0.5 + 0.5 * noise2(x / 300, z / 300, S + 34)))
      return lerp(Math.min(floor, top), top, smoothstep(hw - 2.5, hw + 2.5, e))
    },
    // Jungle: a low floor under the remnants of a higher surface, standing as pillars of many thicknesses whose tops nearly agree; inland the floor climbs to meet them.
    (x, z, u, M) => {
      const floor = 0.8 * M, gap = (20 + 26 * (0.5 + 0.5 * noise2(x / 230, z / 230, S + 35))) * (1 - smoothstep(0.72, 0.98, u))
      if (gap < 6) return floor
      const wx = x + 7 * noise2(x / 30, z / 30, S + 36), wz = z + 7 * noise2(x / 30, z / 30, S + 37)
      const c = cell2(wx / 46, wz / 46, S + 38), id = c[2]
      if (((id >>> 3) & 255) < 95) return floor
      const rad = 46 * (0.15 + 0.27 * (((id >>> 12) & 255) / 255)) * (1 + 0.22 * noise2(x / 9, z / 9, S + 39))
      return lerp(floor, floor + gap + (((id >>> 20) & 255) / 255) * 8 - 4, smoothstep(rad + 1.5, rad - 1.5, c[0] * 46))
    },
    // Desert: broad and low, with a few flat mesas; the dunes are the plan's floor detail.
    (x, z, u, M) => {
      const wx = x + 26 * noise2(x / 110, z / 110, S + 40), wz = z + 26 * noise2(x / 110, z / 110, S + 41)
      const c = cell2(wx / 170, wz / 170, S + 42), id = c[2]
      if (((id >>> 4) & 255) >= 70) return M
      return M + (12 + 20 * (((id >>> 13) & 255) / 255)) * smoothstep(-2, 2, (c[1] - c[0]) * 85 - 34 + 9 * noise2(x / 40, z / 40, S + 43))
    },
    // Swamp: the profile alone, flat lowland just above its water.
    (x, z, u, M) => M,
  ]
  // Snow: valleys flattened and crests sharpened.
  const snow = (x, z, v, relief) => B[SNOW].profile(v) + B[SNOW].rough * relief - 22 + (70 + 120 * v) * ridged2(x / 290, z / 290, S + 44, 3) ** 1.25

  /** Target elevation: each sector's landform, blended steeply across sector boundaries (with a ridge along some) and up into the snow. */
  function T(x, z) {
    const q = sector(x, z), u = q.u, v = q.v, b = q.b, nb = q.nb, edge = q.edge, ridge = q.ridge, cw = smoothstep(-1, 1, q.crown)
    const w = 26 + 28 * (0.5 + 0.5 * noise2(x / 310, z / 310, S + 13))
    const mix = 0.5 * (1 - smoothstep(0, w, edge))
    // The relief (spurs and hollows that keep the climb from being concentric) fades out toward the shore.
    const relief = fbm2(x / 300, z / 300, S + 14, 3), rs = relief * smoothstep(0, 0.3, u)
    let h = 0
    if (cw < 1) {
      h = LAND[b](x, z, u, B[b].profile(u) + B[b].rough * rs)
      if (mix > 0.004) h = lerp(h, LAND[nb](x, z, u, B[nb].profile(u) + B[nb].rough * rs), mix)
      if (ridge) {
        const along = 0.45 + 0.55 * smoothstep(-0.5, 0.4, noise2(x / 230, z / 230, S + 15))
        h += ridge * along * Math.exp(-((edge / 48) ** 2)) * (0.75 + 0.5 * ridged2(x / 120, z / 120, S + 16, 2))
      }
    }
    if (cw > 0) h = lerp(h, snow(x, z, v, relief), cw)
    return Math.max(h, 1.5)
  }

  /** Biome id at (x, z), given its T: the swamp sector's inland crags are forest. */
  function biomeAt(x, z, t) {
    const q = sector(x, z), b = q.crown > 0 ? SNOW : q.b
    return b === SWAMP && t > SWAMP_WATER + 5 ? FOREST : b
  }

  /** The height no ground may pass near the coast, by biome: a beach ramp or a sea cliff, and the sea bed beyond. */
  function shore(x, z, b) {
    const s = landS(x, z)
    if (s <= 0) return Math.max(-16, s * 260)
    const beach = smoothstep(-0.15, 0.15, B[b].coast * 2 - 1 + 0.9 * noise2(x / 210, z / 210, S + 50))
    return lerp(2600, 175, beach) * s
  }

  return { seed, landS, sector, biomeAt, T, shore }
}
