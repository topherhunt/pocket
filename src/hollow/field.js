// The hollow's shape: a cave inside a mountain, its rock roughened as v19's walls are (src/v19/faces.js), its dome open to the sky. Three-free. Design: design/pocket/35-hollow.md.
import { cell2, clamp, hash2, lerp, noise2, noise3, smoothstep } from '../v16/noise.js'

export const S = 4100 // the seed
export const BASE = 24 // metres over the sea of its floor
export const START = [12, -40] // x, z: where one first stands, kept clear of trees
const SPRING = 10, DOME = 64, ROUND = 2.3 // the walls stand to SPRING m over the floor, and close over DOME m above that along a superellipse of this power
export const MOUTH = { r: 20, x: -16, z: 19 } // the opening's radius, and how far it lies from the middle: toward the sun, so that the light falls on the floor's middle
const SHELL = 11 // the least rock (m) over the dome, before either side is roughened
const UP = 68, ACROSS = [-0.649, 0.761]
/** Toward the sun: over the same side of the sky as v19's, and higher, or no light would reach the floor. */
export const SUN = [ACROSS[0] * Math.cos((UP * Math.PI) / 180), Math.sin((UP * Math.PI) / 180), ACROSS[1] * Math.cos((UP * Math.PI) / 180)]

/** Noise round a circle, about -1 to 1, that meets itself. */
const round = (a, k, s) => noise2(Math.cos(a) * k + 9, Math.sin(a) * k + 9, S + s)
/** How far the walls stand from the middle along bearing `a`. */
export const reach = (a) => 67 + 13 * round(a, 1.3, 1) + 4 * round(a, 3.5, 2)

/** One octave of upright-jointed blocks, and beds: faces.js's. */
function blocks(x, y, z, size, s) {
  const col = cell2(x / size, z / size, s), id = col[2], lx = x / size - col[4], lz = z / size - col[5], h = 0.75 + (0.7 * ((id >>> 5) & 255)) / 255, v = (y + 0.35 * size * noise2(x / (2.2 * size), z / (2.2 * size), s + 3)) / (size * h) + ((id >>> 13) & 255) / 255, c = Math.floor(v), q = hash2(id & 0xffff, c, s + 1)
  return ((q & 255) / 127.5 - 1) * 0.75 + (((q >>> 8) & 255) / 127.5 - 1) * 0.8 * lx + (((q >>> 16) & 255) / 127.5 - 1) * 0.8 * lz + (((q >>> 24) & 255) / 127.5 - 1) * 0.5 * (v - c - 0.5)
}
function beds(x, y, z, thick, s) {
  const v = (y + 2.2 * noise2(x / 60, z / 60, s) + 0.03 * x) / thick, i = Math.floor(v), f = v - i, top = ((hash2(i, 5, s) & 255) / 255) * 0.5 + 0.25, b = f > top ? i * 2 + 1 : i * 2, q = (hash2(b, 9, s) & 255) / 127.5 - 1
  return q * smoothstep(-0.35, 0.25, noise2(x / 21 + b * 7.3, z / 21, s + 2))
}
const crag = (x, y, z) => clamp(4.8 * blocks(x, y, z, 27, S + 10) + 3.4 * blocks(x, y, z, 13, S + 20) + 1.5 * blocks(x, y, z, 6.5, S + 30) + 0.7 * blocks(x, y, z, 3.1, S + 40) + 0.5 * beds(x, y, z, 2.8, S + 50) + 1.7 * noise3(x / 19, y / 15, z / 19, S + 60), -6.5, 9)

/** The pools: the middle of each and its mean radius, then its waterline `y`, worked out below. */
export const POOLS = [[-9, 6, 8.5], [9, 14, 4.2], [-24, -9, 5], [21, -14, 6.2], [5, -30, 3.4], [-37, 17, 4.4], [34, 22, 5.2], [-6, 38, 3.6], [-33, -33, 3.8], [40, -9, 2.8], [-20, 25, 2.6]].map(([x, z, r]) => ({ x, z, r }))
export const shore = (p, a) => p.r * (1 + 0.2 * round(a, 1.2, 70 + p.x) + 0.1 * round(a, 3, 71 + p.z))

const plain = (x, z) => {
  const a = Math.atan2(z, x), in_ = reach(a) - Math.hypot(x, z)
  return BASE + 2.6 * noise2(x / 38, z / 38, S + 80) + 0.8 * noise2(x / 13, z / 13, S + 81) + 5.5 * smoothstep(24, -4, in_) ** 1.6 * (0.6 + 0.6 * noise2(x / 17, z / 17, S + 82))
}
for (const p of POOLS) {
  p.y = Infinity
  for (let i = 0; i < 24; i++) for (const k of [0.5, 1, 1.3]) p.y = Math.min(p.y, plain(p.x + Math.cos(i * 0.2618) * shore(p, i * 0.2618) * k, p.z + Math.sin(i * 0.2618) * shore(p, i * 0.2618) * k) - 0.12)
}
/** The floor's height, pools dug. */
export function floorY(x, z) {
  let y = plain(x, z)
  for (const p of POOLS) {
    const d = Math.hypot(x - p.x, z - p.z)
    if (d > p.r * 2.6) continue
    const u = d / shore(p, Math.atan2(z - p.z, x - p.x))
    y = u < 1 ? p.y - (0.5 + 0.12 * p.r) * (1 - u * u) : lerp(p.y, y, smoothstep(0.9, 1.7, u)) + 0.3 * smoothstep(1, 1.18, u) * smoothstep(2.4, 1.2, u)
  }
  return y
}
/** Metres to the nearest pool's edge, below 0 in it. */
export const poolOff = (x, z) => Math.min(...POOLS.map((p) => Math.hypot(x - p.x, z - p.z) - shore(p, Math.atan2(z - p.z, x - p.x))))

const mountain = (x, z) => {
  const r = Math.hypot(x - MOUTH.x * 0.6, z - MOUTH.z * 0.6), a = Math.atan2(z, x)
  return 114 + 7 * noise2(x / 30, z / 30, S + 90) - Math.max(0, r - 26) * (0.84 + 0.1 * round(a, 1.6, 91)) + 6 * noise2(x / 52, z / 52, S + 92) * smoothstep(20, 60, r)
}

/** Metres into the rock at a point, below 0 in the air. */
export function field(x, y, z) {
  const h = y - BASE, b = Math.max(0, h - SPRING) / DOME, lean = Math.min(1, b), cx = x - MOUTH.x * lean, cz = z - MOUTH.z * lean, rho = Math.hypot(cx, cz), R = reach(Math.atan2(cz, cx)) * (1 + 0.05 * smoothstep(0, 14, h)), a = rho / R, q = Math.max(1e-3, (a ** ROUND + b ** ROUND) ** (1 / ROUND)), k = q ** (1 - ROUND)
  const dome = (q - 1) / Math.max(1e-3, Math.hypot((a ** (ROUND - 1) * k) / R, (b ** (ROUND - 1) * k) / DOME))
  const ox = x - MOUTH.x, oz = z - MOUTH.z, at = Math.atan2(oz, ox), shaft = h < 45 ? Infinity : Math.hypot(ox, oz) - (MOUTH.r + 5 * round(at, 1.6, 95) + 2.5 * round(at, 4, 96) + 0.25 * Math.max(0, h - 74))
  let wall = Math.min(dome, shaft), out = Math.max((mountain(x, z) - y) * 0.76, Math.min(SHELL - dome, y + 8))
  if (Math.abs(wall) < 12 || Math.abs(out) < 12) {
    const c = crag(x, y, z) * lerp(0.4, 1, smoothstep(2, 16, Math.abs(shaft))) // gentler by the opening, or the rock between them breaks into slivers
    wall += c
    out += 2.6 * noise3(x / 15, y / 12, z / 15, S + 97) + 0.9 * noise3(x / 5, y / 5, z / 5, S + 98)
  }
  // The floor meets the wall in a fillet of scree.
  const f = floorY(x, z) - y, w = clamp(0.5 + (wall - f) / 5, 0, 1)
  const cave = Math.max(wall, f) > 12 ? Math.max(wall, f) : lerp(f, wall, w) + 1.25 * w * (1 - w)
  return Math.min(cave, out)
}
/** Metres from the foot of the walls, roughly, at the floor's height. */
export const inside = (x, z) => -(Math.hypot(x, z) - reach(Math.atan2(z, x)) + crag(x, floorY(x, z) + 1.5, z))
