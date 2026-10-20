import { Noise } from '../sim/noise.js'
import { smoothstep, mulberry32 } from '../sim/mathx.js'
import { CoastDistance } from './coast.js'
import { BIOMES } from './biomes.js'
import { boxBlur } from './generate.js'
import { shares, scatter } from './landforms.js'
import { seaMask } from './hydrology.js'

// Step C4 -- the rocky coast (§31), after the landforms and before the trunks. The sea cuts the coast back by a retreat that varies with the biome and two noises, and the ground it leaves standing is the cliff, so a cliff is as tall as its biome's own slope makes it. It only lowers land (the swamp's mud flats raise only the sea floor), so it makes no hollow for the drain.
//
// In metres of the cliff foot's distance `s` (positive inland): seaward of the foot, a wave-cut shelf strewn with boulders falling from `shelf.top` to `shelf.edge` over `shelf.width`, then the floor falling `shelf.drop` per metre, so a deep retreat is a bay of open water; landward, a face rising `face` per metre. In a cove the face is preceded by a sand ramp. A stack is a disc of the retreat the sea did not cut.
export const SHORE = {
  // Retreat by class, metres; a class not named takes `rest`. The swamp is not cut but grows mud flats.
  retreat: { canyon: 34, jungle: 28, snow: 28, swamp: 0, rest: 22 },
  blend: 300,             // metres: the handover between one class's retreat and the next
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
    return base * Math.max(0.1, v)
  }

  const out = new Float32Array(H)
  let cut = 0
  let flat = 0
  for (let j = 0; j < n; j++) {
    const z = j * cell - half
    for (let i = 0; i < n; i++) {
      const c = j * n + i
      const x = i * cell - half
      const h = H[c]
      // The distance is read off an 8 m grid, so a land texel can read as sea by a few metres; it is the texel's own height that says which side it is on.
      const d = h > 0 ? Math.max(cell / 2, coast.at(x, z)) : Math.min(0, coast.at(x, z))
      if (d > maxRetreat + C.cove.top / C.cove.slope || d < -C.flats.width) continue
      const swamp = weight.at(swampK, i, j)
      if (d <= 0) {
        // The flats rise to the swamp's shore; off it they ease out over the class's blend.
        if (swamp > 0 && h < 0) {
          const f = C.flats.top + (C.flats.bottom - C.flats.top) * (-d / C.flats.width)
          const v = h + swamp * Math.max(0, f - h)
          if (v > h) flat++
          out[c] = v
        }
        continue
      }
      const R = retreatAt(x, z, i, j)
      if (R < 1) continue
      // The blur is a tent of half-width `reach`, under which a straight shore leaves (1 - d/reach)^2 / 2 of sea at d inland.
      const straight = 0.5 * (1 - Math.min(1, d / C.cove.reach)) ** 2
      const cove = straight > 0.05 ? smoothstep(C.cove.on[0], C.cove.on[1], 0.5 + 0.5 * coveNoise.fbm(x / C.cove.scale, z / C.cove.scale, 2)) * smoothstep(C.cove.open[0], C.cove.open[1], open.at(i, j) / straight) : 0
      const s = d - R
      let p
      if (s < 0) {
        const w = Math.min(R, C.shelf.width)
        p = -s < w ? C.shelf.top + (C.shelf.edge - C.shelf.top) * (-s / w) + boulderAt(boulders, x, z, C.boulder) * (1 - cove) : C.shelf.edge - (-s - w) * C.shelf.drop
      } else {
        const ramp = cove * C.cove.top / C.cove.slope
        p = C.shelf.top + (s < ramp ? s * C.cove.slope : cove * C.cove.top + (s - ramp) * C.face)
      }
      if (p < h) {
        out[c] = p
        cut++
      }
    }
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
  return { height: out, stats: { cutKm2: (cut * cell * cell) / 1e6, flatsKm2: (flat * cell * cell) / 1e6, stacks } }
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
