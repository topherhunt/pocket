import { Noise } from '../sim/noise.js'
import { smoothstep, mulberry32 } from '../sim/mathx.js'
import { CoastDistance } from './coast.js'
import { BIOMES } from './biomes.js'
import { boxBlur } from './generate.js'
import { shares, scatter } from './landforms.js'
import { seaMask } from './hydrology.js'

// Step C4 -- the coast (§31), after the landforms and before the trunks. A noise along the coast makes about half of it rock and the rest beach (the swamp keeps its mud). On rock the sea cuts the coast back by a retreat that varies with the biome and two noises, and the ground it leaves standing is the cliff, so a cliff is as tall as its biome's own slope makes it. On rock it only lowers land; a beach raises the sea floor and land under its sand height, which can leave a hollow under 1.5 m behind it for the drain.
//
// In metres of the cliff foot's distance `s` (positive inland): seaward of the foot, a wave-cut shelf strewn with boulders falling from `shelf.top` to `shelf.edge` over `shelf.width`, then the floor falling `shelf.drop` per metre, so a deep retreat is a bay of open water; landward, a face rising `face` per metre, its steepness and height broken by `jag`. A beach is sand built out over the sea floor, backed by a bank cut into the ground. In a cove the face is preceded by a sand ramp. A stack is a disc of the retreat the sea did not cut.
export const SHORE = {
  // Retreat by class, metres; a class not named takes `rest`. The swamp is not cut but grows mud flats.
  retreat: { canyon: 34, jungle: 28, snow: 28, swamp: 0, rest: 22 },
  blend: 300,             // metres: the handover between one class's retreat and the next
  // Rock where a `scale` noise passes `on` (smoothly), beach elsewhere.
  rocky: { scale: 700, on: [0.45, 0.55] },
  // Sand built out over the sea floor, rising `slope` per metre to `top` at the old coastline (the sea floor below `shallow` falls `floor` per metre), and land below `top` raised to it within `top / slope` metres. Behind it the ground is cut to a bank whose rise per metre steepens from `back[0]` to `back[1]` over `ease` metres, out to `reach`. The bank is never faded out short of the ground: a fade leaves a scarp on a high coast.
  beach: { slope: 0.05, top: 1.5, shallow: -1.2, floor: 0.12, back: [0.25, 1], ease: 40, reach: 200, out: 250 },
  // The face broken in height by `octaves` of noise from `scale` metres down, `amp` metres once it stands `full` metres up, and its steepness varied by `vary` over `varyScale`.
  jag: { scale: 24, octaves: 4, amp: 4, full: 6, vary: 0.4, varyScale: 90 },
  waver: [300, 1.6],      // wavelength and amplitude (share of the retreat) of the headlands-and-bays noise
  rag: [36, 0.3],         // the same for the broken cliff line
  face: 2.5,              // rise per metre of a cliff face (68 degrees)
  shelf: { top: -0.4, edge: -1.6, width: 26, drop: 0.12 },
  // Boulders on the shelf: a jittered grid `spacing` apart, radius range, height range over the shelf, and the share of grid points that hold one.
  boulder: { spacing: 12, radius: [1.5, 4], height: [0.6, 2.4], share: 0.55 },
  // Coves: `scale` the noise's wavelength, `on` its threshold, `open` the sea share within `reach` over a straight shore's at the same distance, under which a shore is concave enough to count; the ramp rises `slope` per metre to `top`.
  cove: { scale: 420, on: [0.45, 0.6], reach: 160, open: [0.8, 0.55], slope: 0.09, top: 2.5 },
  // Stacks: a jittered grid `spacing` apart, `share` of its points that stand one, `radius` (share of the local retreat), placed `at` of the retreat inland where the retreat is at least `min` and the old ground at least `tall`.
  stack: { spacing: 110, share: 0.4, radius: 0.22, at: [0.25, 0.55], min: 18, tall: 6 },
  // Mud flats: the swamp's sea floor raised to `top` at the shore and falling to `bottom` `width` metres out.
  flats: { width: 70, top: -0.3, bottom: -1.2 },
}

let named = null
const CLASSES = () =>
  (named ??= Object.keys(SHORE.retreat).filter((k) => k !== 'rest').map((name) => {
    const k = BIOMES.findIndex((b) => b.name === name)
    if (k < 0) throw new Error(`shore: no biome named ${name}`)
    return [name, k]
  }))

/** The field with the rocky coast cut into it. `ground` is the class grid; returns the new field and what it did, the stacks as [x, z, radius]. */
export function shapeShore(H, n, cell, ground, seed, C = SHORE) {
  const half = ((n - 1) * cell) / 2
  const coast = new CoastDistance(H, n, cell)
  const weight = shares(ground, n, cell, C.blend, CLASSES())
  const open = seaShare(H, n, cell, C.cove.reach)
  const waver = new Noise(seed * 13 + 1)
  const rag = new Noise(seed * 13 + 2)
  const coveNoise = new Noise(seed * 13 + 3)
  const rockNoise = new Noise(seed * 13 + 6)
  const jag = new Noise(seed * 13 + 7)
  const vary = new Noise(seed * 13 + 8)
  const rockyAt = (x, z) => smoothstep(C.rocky.on[0], C.rocky.on[1], 0.5 + 0.5 * rockNoise.fbm(x / C.rocky.scale, z / C.rocky.scale, 3))
  const boulders = scatter(seed * 13 + 5, C.boulder.spacing, half)
  const swampK = BIOMES.findIndex((b) => b.name === 'swamp')
  const maxRetreat = Math.max(...Object.values(C.retreat)) * (1 + C.waver[1] + C.rag[1])

  const retreatAt = (x, z, i, j) => {
    let w = 0
    let r = 0
    for (const [name, k] of CLASSES()) {
      const s = weight.at(k, i, j)
      w += s
      r += s * C.retreat[name]
    }
    const base = r + Math.max(0, 1 - w) * C.retreat.rest
    const v = 1 + C.waver[1] * waver.fbm(x / C.waver[0], z / C.waver[0], 3) + C.rag[1] * rag.simplex2(x / C.rag[0], z / C.rag[0])
    return base * Math.max(0.1, v) * rockyAt(x, z)
  }

  const out = new Float32Array(H)
  let cut = 0
  let flat = 0
  let rockyShore = 0
  let shore = 0
  let built = 0
  const sandLen = C.beach.top / C.beach.slope
  const reach = Math.max(maxRetreat + C.cove.top / C.cove.slope, C.beach.reach)
  for (let j = 0; j < n; j++) {
    const z = j * cell - half
    for (let i = 0; i < n; i++) {
      const c = j * n + i
      const x = i * cell - half
      const h = H[c]
      // The distance is read off an 8 m grid, so a land texel can read as sea by a few metres; it is the texel's own height that says which side it is on.
      const d = h > 0 ? Math.max(cell / 2, coast.at(x, z)) : Math.min(0, coast.at(x, z))
      if (d > reach || d < -Math.max(C.flats.width, C.beach.out)) continue
      const swamp = weight.at(swampK, i, j)
      const q = rockyAt(x, z)
      const sand = (1 - swamp) * (1 - q)
      if (d <= 0) {
        // The flats rise to the swamp's shore; off it they ease out over the class's blend.
        let v = h
        if (swamp > 0 && h < 0 && d > -C.flats.width) v = h + swamp * Math.max(0, C.flats.top + (C.flats.bottom - C.flats.top) * (-d / C.flats.width) - h)
        if (v > h) flat++
        const b = h + sand * Math.max(0, beachAt(d) - h)
        if (b > v) {
          v = b
          if (b > 0) built++
        }
        out[c] = v
        continue
      }
      const R = retreatAt(x, z, i, j)
      if (d < 4 && swamp < 0.5) {
        shore++
        if (q > 0.5) rockyShore++
      }
      let p = h + (1 - swamp) * (Math.min(h, beachAt(d)) - h)
      if (h < C.beach.top) p += sand * (1 - smoothstep(sandLen, 2 * sandLen, d)) * (C.beach.top - h)
      if (R >= 1) p += q * (Math.min(h, rockAt(x, z, i, j, d, R)) - p)
      if (p !== h) out[c] = p
      if (p < h) cut++
    }
  }
  // The beach's height at `d` metres inland of the old coastline: the sand and the sea floor seaward of it, the bank landward.
  function beachAt(d) {
    const B = C.beach
    if (d <= 0) {
      const s = B.top + d * B.slope
      return s > B.shallow ? s : B.shallow - ((B.shallow - s) / B.slope) * B.floor
    }
    const t = Math.min(d, B.ease)
    return B.top + B.back[0] * t + ((B.back[1] - B.back[0]) * t * t) / (2 * B.ease) + B.back[1] * (d - t)
  }
  function rockAt(x, z, i, j, d, R) {
    // The blur is a tent of half-width `reach`, under which a straight shore leaves (1 - d/reach)^2 / 2 of sea at d inland.
    const straight = 0.5 * (1 - Math.min(1, d / C.cove.reach)) ** 2
    const cove = straight > 0.05 ? smoothstep(C.cove.on[0], C.cove.on[1], 0.5 + 0.5 * coveNoise.fbm(x / C.cove.scale, z / C.cove.scale, 2)) * smoothstep(C.cove.open[0], C.cove.open[1], open.at(i, j) / straight) : 0
    const s = d - R
    let p
    if (s < 0) {
      const w = Math.min(R, C.shelf.width)
      p = -s < w ? C.shelf.top + (C.shelf.edge - C.shelf.top) * (-s / w) + boulderAt(boulders, x, z, C.boulder) * (1 - cove) : C.shelf.edge - (-s - w) * C.shelf.drop
    } else {
      const ramp = (cove * C.cove.top) / C.cove.slope
      if (s < ramp) p = C.shelf.top + s * C.cove.slope
      else {
        const rise = (s - ramp) * C.face * (1 + C.jag.vary * vary.simplex2(x / C.jag.varyScale, z / C.jag.varyScale))
        p = C.shelf.top + cove * C.cove.top + rise + C.jag.amp * Math.min(1, rise / C.jag.full) * jag.fbm(x / C.jag.scale, z / C.jag.scale, C.jag.octaves)
      }
    }
    return p
  }
  // A stack is a disc the sea did not cut, standing in its own ring of shelf. Each point of a jittered grid near the coast is moved down the distance's gradient to `at` of its retreat inland, so the stacks follow the shore rather than the few points that happen to fall in a band a few metres deep.
  const stacks = []
  const rand = mulberry32(seed * 13 + 4)
  const g = Math.ceil((2 * half) / C.stack.spacing)
  for (let J = 0; J < g; J++) {
    for (let I = 0; I < g; I++) {
      let x = (I + rand()) * C.stack.spacing - half
      let z = (J + rand()) * C.stack.spacing - half
      const keep = rand() < C.stack.share
      const at = C.stack.at[0] + (C.stack.at[1] - C.stack.at[0]) * rand()
      if (!keep || Math.abs(x) > half - 50 || Math.abs(z) > half - 50) continue
      for (let k = 0; k < 3; k++) {
        const d = coast.at(x, z)
        if (Math.abs(d) > C.stack.spacing) break
        const gx = (coast.at(x + 4, z) - coast.at(x - 4, z)) / 8
        const gz = (coast.at(x, z + 4) - coast.at(x, z - 4)) / 8
        const g2 = gx * gx + gz * gz
        if (g2 < 0.25) break
        const R = retreatAt(x, z, Math.round((x + half) / cell), Math.round((z + half) / cell))
        x += ((at * R - d) * gx) / g2
        z += ((at * R - d) * gz) / g2
      }
      const R = retreatAt(x, z, Math.round((x + half) / cell), Math.round((z + half) / cell))
      const d = coast.at(x, z)
      if (R < C.stack.min || Math.abs(d - at * R) > 2 || H[Math.round((z + half) / cell) * n + Math.round((x + half) / cell)] < C.stack.tall) continue
      // Two points projected from either side of a headland can land together.
      if (stacks.some(([sx, sz, sr]) => Math.hypot(sx - x, sz - z) < 3 * Math.max(sr, C.stack.radius * R))) continue
      stacks.push([x, z, C.stack.radius * R])
    }
  }
  for (const [px, pz, rad] of stacks) {
    const r = Math.ceil(rad / cell) + 1
    const pi = Math.round((px + half) / cell)
    const pj = Math.round((pz + half) / cell)
    for (let j = pj - r; j <= pj + r; j++) {
      for (let i = pi - r; i <= pi + r; i++) {
        const c = j * n + i
        const e = Math.hypot(i * cell - half - px, j * cell - half - pz)
        out[c] = Math.max(out[c], Math.min(H[c], C.shelf.top + (rad - e) * C.face * 2))
      }
    }
  }
  return { height: out, stats: { rockyShare: rockyShore / shore, cutKm2: (cut * cell * cell) / 1e6, builtKm2: (built * cell * cell) / 1e6, flatsKm2: (flat * cell * cell) / 1e6, stacks } }
}

/** The top of the boulders over the shelf at (x, z), 0 where none stands: domes on a jittered grid. */
function boulderAt(grid, x, z, B) {
  let top = 0
  grid(x, z, (px, pz, r1, r2) => {
    if (r1 >= B.share) return
    const rad = B.radius[0] + (B.radius[1] - B.radius[0]) * r2
    const e = Math.hypot(x - px, z - pz) / rad
    if (e >= 1) return
    const ht = B.height[0] + (B.height[1] - B.height[0]) * ((r1 / B.share + r2) % 1)
    top = Math.max(top, ht * Math.sqrt(1 - e * e))
  })
  return top
}

/** The sea's share of the ground within `reach` metres, on an 8 m grid read bilinearly at a texel: about a half on a straight shore, less in a bay, more on a headland. */
function seaShare(H, n, cell, reach) {
  const step = Math.max(1, Math.round(8 / cell))
  const m = (n - 1) / step + 1
  const sea = seaMask(H, n)
  const g = new Float32Array(m * m)
  for (let J = 0; J < m; J++) for (let I = 0; I < m; I++) g[J * m + I] = sea[J * step * n + I * step]
  const r = Math.max(1, Math.round(reach / (2 * step * cell)))
  const b = boxBlur(boxBlur(g, m, r), m, r)
  return {
    at(i, j) {
      const u = i / step
      const v = j / step
      const I = Math.min(m - 2, Math.floor(u))
      const J = Math.min(m - 2, Math.floor(v))
      const q = J * m + I
      const fu = u - I
      const a = b[q] + (b[q + 1] - b[q]) * fu
      const c = b[q + m] + (b[q + m + 1] - b[q + m]) * fu
      return a + (c - a) * (v - J)
    },
  }
}
