// The v6 island's macro shape: coast, biome sectors round a central crown, and the target elevation T the plan cuts its shelves and rock from. Metres, origin at the island's centre, x east, z south. Three-free.
import { noise2, fbm2, ridged2, clamp, lerp, smoothstep } from './noise.js'

export const HALF = 1450 // the world square is [-HALF, HALF] on x and z
export const DOWNS = 0, CANYON = 1, KARST = 2, EMBER = 3, FEN = 4, CROWN = 5

// spacing: cell site spacing (m). cells: room size in cells [min, max]. range: T spread a room may span. shelf: random offset of a room's level. tilt: steepest floor plane. rock: [cluster threshold, cluster scale, lone-cell chance]. lake: [threshold, scale]. wall: least cliff [base, extra]. coast: how much of the shore is beach (0..1).
export const BIOMES = [
  { name: 'downs', spacing: 62, cells: [5, 10], range: 16, shelf: 5, tilt: 0.1, rock: [0.4, 210, 0.03], lake: [0.6, 200], wall: [6, 12], coast: 0.6, profile: (u) => 4 + 62 * u + 128 * u ** 3, rough: 16 },
  { name: 'canyon', spacing: 78, cells: [9, 20], range: 14, shelf: 10, tilt: 0.035, rock: [0.22, 240, 0.06], lake: [0.7, 200], wall: [9, 22], coast: 0.1, profile: (u) => 26 + 74 * u ** 0.8 + 96 * smoothstep(0.66, 1, u), rough: 9 },
  { name: 'karst', spacing: 46, cells: [3, 7], range: 12, shelf: 7, tilt: 0.07, rock: [0.3, 150, 0.24], lake: [0.34, 170], wall: [10, 20], coast: 0.35, profile: (u) => 5 + 56 * u ** 1.3 + 134 * u ** 4, rough: 12 },
  { name: 'ember', spacing: 56, cells: [4, 9], range: 16, shelf: 7, tilt: 0.11, rock: [0.34, 190, 0.06], lake: [0.55, 200], wall: [7, 16], coast: 0.05, profile: (u) => 40 + 112 * u + 46 * u ** 3, rough: 18 },
  { name: 'fen', spacing: 60, cells: [4, 9], range: 5, shelf: 2, tilt: 0.012, rock: [0.5, 200, 0.07], lake: [0.02, 230], wall: [6, 10], coast: 0.8, profile: (u) => 2 + 15 * u + 180 * smoothstep(0.62, 1, u), rough: 3 },
  { name: 'crown', spacing: 56, cells: [4, 9], range: 14, shelf: 8, tilt: 0.1, rock: [0.1, 210, 0.1], lake: [0.5, 160], wall: [8, 22], coast: 0, profile: (v) => 198 + 100 * v ** 0.8, rough: 14 },
]

// Sector centres in degrees from east turning south, in ring order, and the ridge raised on each sector's boundary with the next.
const RING = [
  { b: DOWNS, at: 90, ridge: 55 },
  { b: FEN, at: 165, ridge: 0 },
  { b: EMBER, at: 235, ridge: 22 },
  { b: KARST, at: 305, ridge: 26 },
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

  /** Biome id at (x, z). */
  function biomeAt(x, z) {
    const q = sector(x, z)
    return q.crown > 0 ? CROWN : q.b
  }

  /** Target elevation: each sector's coast-to-crown profile, blended steeply across sector boundaries (with a ridge along some) and up into the crown. */
  function T(x, z) {
    const q = sector(x, z), u = q.u
    const w = 26 + 28 * (0.5 + 0.5 * noise2(x / 310, z / 310, S + 13))
    const mix = 0.5 * (1 - smoothstep(0, w, q.edge))
    const fa = BIOMES[q.b], fb = BIOMES[q.nb]
    // The relief (spurs and hollows that keep the climb from being concentric) fades out toward the shore.
    const relief = fbm2(x / 300, z / 300, S + 14, 3)
    let flank = lerp(fa.profile(u), fb.profile(u), mix) + lerp(fa.rough, fb.rough, mix) * relief * smoothstep(0, 0.3, u)
    if (q.ridge) {
      const along = 0.45 + 0.55 * smoothstep(-0.5, 0.4, noise2(x / 230, z / 230, S + 15))
      flank += q.ridge * along * Math.exp(-((q.edge / 48) ** 2)) * (0.75 + 0.5 * ridged2(x / 120, z / 120, S + 16, 2))
    }
    const top = BIOMES[CROWN].profile(q.v) + BIOMES[CROWN].rough * relief
    return Math.max(lerp(flank, top, smoothstep(-1, 1, q.crown)), 1.5)
  }

  return { seed, landS, sector, biomeAt, T }
}
