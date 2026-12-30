// The hollow's rock: a cave inside a mountain, closing over the lobes of land.js's outline and open to the sky, its faces broken into tilted facets at four scales. Its ground is v19's own field (src/v19/field.js). Three-free. Design: design/pocket/35-hollow.md.
import { clamp, hash2, lerp, noise2, noise3, smoothstep } from '../v16/noise.js'
import { makeField } from '../v19/field.js'
import { BASE, S, TALUS, rim } from './land.js'

const SPRING = 7, DOME = 68, ROUND = 1.6, WIDE = 45 // the walls stand to SPRING m over BASE and close DOME m above that along a superellipse of this power; the most rim() reaches
export const MOUTH = { r: 20, x: -16, z: 19 } // the opening's radius, and how far it lies from the middle: toward the sun, so that the light falls on the floor's middle
const SHELL = 32 // the least rock (m) over the dome, before either side is roughened: more than crag() can carve away, or daylight shows through the walls
const UP = 68, ACROSS = [-0.649, 0.761]
/** Toward the sun: over the same side of the sky as v19's, and higher, or no light would reach the floor. */
export const SUN = [ACROSS[0] * Math.cos((UP * Math.PI) / 180), Math.sin((UP * Math.PI) / 180), ACROSS[1] * Math.cos((UP * Math.PI) / 180)]

/** Noise round a circle, about -1 to 1, that meets itself. */
const round = (a, k, s) => noise2(Math.cos(a) * k + 9, Math.sin(a) * k + 9, S + s)

// Ways a facet's block may be turned: never square to the ground, so none leaves a flat ledge or an upright gouge.
const TURNS = 64, turns = new Float64Array(TURNS * 9)
for (let i = 0; i < TURNS; i++) {
  const r = (s) => hash2(i, s, S + 7) / 4294967296, a = r(1) * 6.283, tip = lerp(0.45, 1.05, r(2)), b = r(3) * 6.283, [ca, sa, ct, st, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(tip), Math.sin(tip), Math.cos(b), Math.sin(b)]
  turns.set([ca * cb - sa * ct * sb, st * sb, -sa * cb - ca * ct * sb, -ca * sb - sa * ct * cb, st * cb, sa * sb - ca * ct * cb, sa * st, ct, ca * st], i * 9)
}
const EDGE = 0.63 // past this (cells) no block is felt, which keeps the sum continuous over the 27 cells read
/** One octave of jagged rock, about -1 to 1: the nearest of tilted, jittered blocks, by the distance across its faces. */
function shards(x, y, z, size, s) {
  const u = x / size, v = y / (size * 1.25), w = z / size, i0 = Math.floor(u), j0 = Math.floor(v), k0 = Math.floor(w)
  let d = EDGE
  for (let k = k0 - 1; k <= k0 + 1; k++) for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
    const q = hash2(i + 57 * j, k - 31 * j, s), a = u - i - 0.1 - ((q & 255) / 255) * 0.8, b = v - j - 0.1 - (((q >>> 8) & 255) / 255) * 0.8, c = w - k - 0.1 - (((q >>> 16) & 255) / 255) * 0.8
    if (a * a + b * b + c * c > d * d * 3) continue
    const t = (q >>> 26) * 9, e = Math.max(Math.abs(a * turns[t] + b * turns[t + 1] + c * turns[t + 2]), Math.abs(a * turns[t + 3] + b * turns[t + 4] + c * turns[t + 5]), Math.abs(a * turns[t + 6] + b * turns[t + 7] + c * turns[t + 8]))
    if (e < d) d = e
  }
  return 1 - d / (EDGE / 2)
}
const OCTAVES = [[30, 10], [13, 5], [6, 1.7], [2.8, 0.45]] // each one's size (m) and how far (m) it stands out
const LEFT = OCTAVES.map((_, i) => OCTAVES.slice(i).reduce((sum, [, by]) => sum + by, 0) + 1)
/** `d` with the rock's relief on it, times `by`; octaves that cannot bring the surface near are left out. */
function crag(d, x, y, z, by) {
  if (Math.abs(d) > 30) return d
  d += by * (7.5 * noise3(x / 41, y / 36, z / 41, S + 60) + 2 * noise3(x / 19, y / 17, z / 19, S + 61))
  const wx = x + 2.5 * noise3(x / 24, y / 24, z / 24, S + 62), wy = y + 2.5 * noise3(x / 24, y / 24, z / 24, S + 63), wz = z + 2.5 * noise3(x / 24, y / 24, z / 24, S + 64)
  for (let i = 0; i < OCTAVES.length; i++) {
    if (Math.abs(d) > LEFT[i] + 1) return d
    d += by * OCTAVES[i][1] * shards(wx, wy, wz, OCTAVES[i][0], S + 10 * i)
  }
  return d
}

const mountain = (x, z) => {
  const r = Math.hypot(x - MOUTH.x * 0.6, z - MOUTH.z * 0.6), a = Math.atan2(z, x)
  return 118 + 7 * noise2(x / 30, z / 30, S + 90) - Math.max(0, r - 26) * (0.55 + 0.06 * round(a, 1.6, 91)) - Math.max(0, r - 105) * 0.8 + 6 * noise2(x / 52, z / 52, S + 92) * smoothstep(20, 60, r)
}

/** Metres into the rock at (x, y, z), below 0 in the air, over ground that lies at `f` m under or over the point there and whose floor is at `floor`. */
function rock(x, y, z, f, floor) {
  const h = y - BASE, b = Math.max(0, h - SPRING) / (DOME * (1 + 0.22 * noise2(x / 33, z / 33, S + 94))), lean = Math.min(1, b), a = Math.max(0, 1 - rim(x - MOUTH.x * lean, z - MOUTH.z * lean) / WIDE), q = Math.max(1e-3, (a ** ROUND + b ** ROUND) ** (1 / ROUND)), k = q ** (1 - ROUND)
  const dome = (q - 1) / Math.max(1e-3, Math.hypot((a ** (ROUND - 1) * k) / WIDE, (b ** (ROUND - 1) * k) / DOME))
  const ox = x - MOUTH.x, oz = z - MOUTH.z, at = Math.atan2(oz, ox), shaft = h < 45 ? Infinity : Math.hypot(ox, oz) - (MOUTH.r + 6 * round(at, 1.6, 95) + 3 * round(at, 4, 96) + 0.25 * Math.max(0, h - 74) + 0.6 * Math.max(0, 74 - h))
  const bare = Math.min(dome, shaft)
  let wall = crag(bare, x, y, z, lerp(0.55, 1, smoothstep(2, 16, Math.abs(shaft)))) // gentler by the opening, or the rock between them breaks into slivers
  // By the floor the rock keeps off the slabs, and further up it leans out over them.
  if (wall > bare) wall = lerp(bare, wall, smoothstep(0, 10, y - floor))
  let out = Math.max((mountain(x, z) - y) * 0.76, Math.min(SHELL - dome, y + 8))
  if (Math.abs(out) < 12) out += 2.6 * noise3(x / 15, y / 12, z / 15, S + 97) + 0.9 * noise3(x / 5, y / 5, z / 5, S + 98)
  // Scree lies in the corner between floor and wall, short of the slabs.
  const w = clamp(0.5 + (wall - f) / (2 * TALUS), 0, 1), cave = lerp(f, wall, w) + TALUS * 0.5 * w * (1 - w)
  return Math.min(cave, out)
}

/** The hollow over dressed ground `D` (src/v19/field.js): (k, x, y, z) -> metres into the rock at a point of cell k's column. */
export function makeHollow(D) {
  const ground = makeField(D)
  return (k, x, y, z) => rock(x, y, z, y > D.top[k] + 1.5 || y < D.bot[k] - 1.5 ? D.y[k] - y : -ground.at(k, x, y, z), D.y[k])
}
