// What covers the ground between the trees -- grass, ferns, bushes and pebbles -- worked out from the place alone, a square of ground at a time as she nears it (cover-view.js), never stored. Three-free. Design: design/pocket/27-placing-content.md "Where to look at it".
import { noise2, rand2, smoothstep } from '../v16/noise.js'
import { BIOMES } from '../v19/world.js'

const NAMES = BIOMES.map((b) => b.name), EVEN = new Set(['forest', 'jungle', 'swamp'])
/** Per kind: `step` metres between the places one may stand, `side` metres of the squares it is worked out in, `full` metres within which all are drawn, past which their share falls as 1/distance, or that to the power `thin`, and `reach` past which none is. `mesh` is where one turns into its far card, and `fades` whether it dissolves in, out and from one to the other. */
export const COVER = {
  grass: { step: 0.42, side: 8, full: 9, thin: 1.5, reach: 32, fades: true }, // thinned until it draws about the triangles Aurora's does, which are what grass costs
  pebble: { step: 0.55, side: 8, full: 8, reach: 28 },
  fern: { step: 1.6, side: 16, full: 26, reach: 65, mesh: 24, fades: true },
  bush: { step: 4.5, side: 32, full: 170, reach: 170, mesh: 34, fades: true },
}
/** Numbers a thing takes in a square's list: its 3 x 3 turn and scale by columns, its place, its colour, how far off it is last drawn and how much lighter or darker than its foot a grass blade's tip is (1 for the rest). */
export const STRIDE = 17
const PEBBLE_M = [0.06, 0.3], PEBBLE_SEEN = 90 // metres across, and how many of its own widths off one still shows
const PEBBLES = { canyon: 0.8, forest: 0.8, jungle: 0.8, desert: 0.12, snow: 0.09, swamp: 0.13 } // the share of places that hold one where they gather
const GRASS = { forest: 0.85, jungle: 0.9, swamp: 0.75 }, FERNS = { forest: 0.4, jungle: 0.65, swamp: 0.4 }, BUSHES = { desert: 0.4, canyon: 0.45 }
const DRY = 0.5 // metres over a waterline and the sea's

const between = ([a, b], t) => a + (b - a) * t
const patch = (x, z, m, salt, lo, hi) => smoothstep(lo, hi, noise2(x / m, z / m, salt))

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
/** A stone's colour gone `by` of the way to the ground's hue, as light as it was. */
const cued = (stone, by, ground) => { const k = luma(stone) / Math.max(1e-3, luma(ground)); return stone.map((c, i) => c + (ground[i] * k - c) * by) }

/** Whether any `kind` grows in the biome of index `b`. */
export const grows = (kind, b) => kind === 'fern' ? NAMES[b] in FERNS : kind === 'bush' ? NAMES[b] in BUSHES : true

/** The share of places at (x, z) that hold a `kind`: `g` is CoverGround.at there, `verge` how far off a road's stones, Infinity with none near, `shade` how near a tree's trunk it is, 1 at it to 0 at its crown's edge. */
export function share(kind, x, z, g, shade, verge = Infinity) {
  const biome = NAMES[g.biome], off = (a, b) => smoothstep(a, b, g.way)
  if (kind === 'pebble') return PEBBLES[biome] * (0.25 + 0.75 * patch(x, z, 12, 501, -0.3, 0.3)) * (0.5 + 0.5 * patch(x, z, 3, 502, -0.4, 0.4)) * (0.5 + 0.5 * off(0.3, 1.5))
  if (kind === 'fern') return (FERNS[biome] ?? 0) * (0.2 + 0.8 * patch(x, z, 11, 503, -0.3, 0.25)) * off(1.2, 2.2)
  const wall = 1 - smoothstep(0.5, kind === 'bush' ? 4 : 2, g.wall)
  if (kind === 'bush') return (BUSHES[biome] ?? 0) * Math.max(patch(x, z, 26, 504, 0.1, 0.35), wall * patch(x, z, 9, 505, -0.2, 0.1), 0.5 * smoothstep(0, 0.3, shade)) * off(2.4, 3.4)
  const open = verge < Infinity ? smoothstep(0, 0.3, verge) : off(0.7, 1.6) // up to a road's stones, but clear of a bare trodden way
  if (EVEN.has(biome)) return GRASS[biome] * (0.65 + 0.35 * patch(x, z, 5, 506, -0.4, 0.3)) * open
  // Elsewhere it lines the foot of a wall and the shade of a tree, with a patch here and there.
  return open * Math.max(0.85 * wall * patch(x, z, 7, 507, -0.25, 0.1), 0.8 * smoothstep(0.25, 0.6, shade) * patch(x, z, 4, 508, -0.5, 0), 0.8 * patch(x, z, biome === 'snow' ? 7 : 5, 509, 0.34, 0.5))
}

/** The square (i, j) of `kind`: a Float32Array of STRIDE numbers for each thing on it. `ground` is a CoverGround, `stands` a Stands, `scales` a bush's [least, most] size and `tones` `{ grass, pebble }`, biome name to the colours one may be; grass with none there takes the ground's, and everything the ground's light with it; `tips` the [gain, spread] of a tuft's (BLADE_DEFAULTS, props/grass-blades.js). */
export function coverSquare(kind, i, j, { ground, stands, scales, tones, tips: [gain, spread] }) {
  const { step, side, full, thin = 1, reach } = COVER[kind], salt = 600 + 20 * Object.keys(COVER).indexOf(kind), out = [], s = []
  const first = (v) => Math.ceil((v * side) / step - 1), last = (v) => Math.floor(((v + 1) * side) / step)
  for (let b = first(j); b <= last(j); b++) for (let a = first(i); a <= last(i); a++) {
    const x = (a + rand2(a, b, salt)) * step, z = (b + rand2(a, b, salt + 1)) * step, roll = (k) => rand2(a, b, salt + 2 + k)
    if (Math.floor(x / side) !== i || Math.floor(z / side) !== j) continue
    const g = ground.at(x, z)
    if (!g) continue
    const { shade, blocked } = stands.at(x, z, kind === 'bush' ? 1.2 : 0)
    if (blocked || roll(0) >= share(kind, x, z, g, shade, kind === 'grass' ? ground.verge(x, null, z) : undefined)) continue
    if (!ground.surface(g.pack, x, z, s) || s[2] < (kind === 'bush' ? 0.86 : 0.8) || (kind !== 'pebble' && (s[0] < 1.6 || g.pool < DRY)) || s[0] < 0.2 || (kind === 'pebble' && ground.verge(x, s[0], z) < 0)) continue
    const name = NAMES[g.biome], yaw = roll(1) * Math.PI * 2, tone = (list, k) => (list ? list[Math.floor(roll(k) * list.length)] : ground.colour(g.pack, x, z, s))
    let size = [1, 1, 1], sunk = 0, colour = [1, 1, 1], lean = 1, tips = 1, seen = Math.min(reach, full / (1e-6 + roll(2)) ** (1 / thin))
    if (kind === 'grass') {
      const k = 0.8 + 0.55 * roll(3), vary = 0.85 + 0.3 * roll(4), light = ground.light(g.pack, x, z, s, name === 'snow')
      size = [k, k, k]; sunk = 0.03; lean = 0.6; colour = (EVEN.has(name) ? ground.turf(g.pack, x, z) : tone(tones.grass[name], 5)).map((c, i) => c * vary * light[i])
      const by = gain + spread * roll(7)
      tips = roll(6) < 0.5 ? by : 1 / by
    } else if (kind === 'fern') { const k = 0.9 + 0.9 * roll(3); size = [k, k, k]; sunk = 0.02; lean = 0.4 }
    else if (kind === 'bush') { const k = between(scales, roll(3)); size = [k, k, k]; lean = 0.8 }
    else {
      const m = between(PEBBLE_M, roll(3) ** 2), long = 0.75 + 0.5 * roll(4), light = 0.8 + 0.4 * roll(6)
      size = [m * long, m * (0.55 + 0.55 * roll(5)), m / long]; sunk = 0.06 * size[1]; colour = cued(tone(tones.pebble[name], 7), roll(8) < 0.5 ? 0.6 + 0.4 * roll(8) : 0, ground.colour(g.pack, x, z, s)).map((c) => c * light); seen = Math.min(seen, m * PEBBLE_SEEN)
    }
    if (kind !== 'grass') { const shade = ground.shade(g.pack, x, z, s, name === 'snow'); colour = colour.map((c, k) => c * shade[k]) }
    // Its up leans from upright toward the ground's normal by `lean`; then it is turned about that.
    let [ux, uy, uz] = [s[1] * lean, 1 + (s[2] - 1) * lean, s[3] * lean]
    const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l
    const c = Math.cos(yaw), q = Math.sin(yaw), t = -(c * ux + q * uz) / uy, m = Math.hypot(c, t, q), xx = c / m, xy = t / m, xz = q / m
    out.push(xx * size[0], xy * size[0], xz * size[0], ux * size[1], uy * size[1], uz * size[1], (xy * uz - xz * uy) * size[2], (xz * ux - xx * uz) * size[2], (xx * uy - xy * ux) * size[2], x, s[0] - sunk, z, ...colour, seen, tips)
  }
  return new Float32Array(out)
}

/** The Stands of planted `trees` and `boulders`, `sizes` as treeSizes (tree-sizes.js) has them. */
export const standsOf = (trees, boulders, sizes) => new Stands([...trees.map((t) => ({ x: t.x, z: t.z, r: sizes[t.id].foot * t.scale, crown: (sizes[t.id].crown * t.scale) / 2 })), ...boulders.map((b) => ({ x: b.x, z: b.z, r: b.size * 0.45, crown: 0 }))])

const CELL = 8
/** What stands already, for cover to keep off and gather round: `list` each `{ x, z, r, crown }`, the radii (m) of what it stands on and of its shade, 0 for none. */
export class Stands {
  constructor(list) {
    this.cells = new Map()
    for (const o of list) { const m = Math.max(o.r + 2, o.crown); for (let a = Math.floor((o.x - m) / CELL); a <= Math.floor((o.x + m) / CELL); a++) for (let b = Math.floor((o.z - m) / CELL); b <= Math.floor((o.z + m) / CELL); b++) { const k = `${a},${b}`; this.cells.has(k) ? this.cells.get(k).push(o) : this.cells.set(k, [o]) } }
  }

  /** Those that matter to the square of `side` metres at (x, z). */
  about(x, z, side) {
    const out = new Set()
    for (let a = Math.floor(x / CELL); a * CELL < x + side; a++) for (let b = Math.floor(z / CELL); b * CELL < z + side; b++) for (const o of this.cells.get(`${a},${b}`) ?? []) out.add(o)
    return [...out]
  }

  /** `{ shade, blocked }` at (x, z), blocked within `room` of what something stands on. */
  at(x, z, room) {
    let shade = 0, blocked = false
    for (const o of this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const d = Math.hypot(o.x - x, o.z - z)
      if (d < o.r + room) blocked = true
      if (o.crown > 0) shade = Math.max(shade, 1 - d / o.crown)
    }
    return { shade, blocked }
  }
}
