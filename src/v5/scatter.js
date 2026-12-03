// Placeholder scatter for the landform lab: a walkable forest at the biome's density on the floor (glades left round the nodes), on wall tops and a single fringe on the neighbours' ground within 6 m of a territory's edge (the island keeps only a room's own trees), bushes packed into thickets so they read as walls. Real flora comes from the flora pipeline. Three-free.
import { KIND, dist2 } from './sculpt.js'
import { hash32 } from '../sim/score.js'
import { styleOf } from './style.js'
import { MANGROVE, swampFields } from './swamp-water.js'

const u01 = (...v) => (hash32(...v) >>> 0) / 4294967296

// The topmost rock surface in the lattice column nearest (x, z).
function topAt(field, grid, x, z) {
  const { n, ny, yMin } = field
  const b = (Math.round(z) * n + Math.round(x)) * ny
  for (let y = ny - 2; y >= 0; y--) {
    const v0 = grid[b + y], v1 = grid[b + y + 1]
    if (v0 >= 0 && v1 < 0) return yMin + y + v0 / (v0 - v1)
  }
  throw new Error(`no ground at ${x}, ${z}`)
}

/** { trees, bushes, mangroves }: Float32Arrays of [x, y, z, scale], [x, y, z, radius] and [x, y, z, scale]; a swamp's mangroves stand in its trees too. */
export function scatter(field, grid) {
  const { n, D, F, trail, kind, lab } = field
  const trees = [], bushes = [], mangroves = [], wet = field.swamp ? swampFields(field) : null
  const s = lab.seed, odds = styleOf(lab.biome).trees
  const G = 5.5, out2 = dist2(Array.from(kind, (k) => (k === KIND.BEYOND ? 0 : 1)), n)
  for (let gz = 0; gz < n / G; gz++) {
    for (let gx = 0; gx < n / G; gx++) {
      const x = Math.min(n - 1, (gx + 0.15 + 0.7 * u01(s, gx, gz, 1)) * G), z = Math.min(n - 1, (gz + 0.15 + 0.7 * u01(s, gx, gz, 2)) * G)
      const k = Math.round(z) * n + Math.round(x)
      const floor = D[k] < -1.5 && trail[k] > 2.5 && kind[k] === KIND.FLOOR && !lab.nodes.some((d) => Math.hypot(x - d.at[0], z - d.at[1]) < (d.place ? d.r + 2 : 9))
      const top = (kind[k] === KIND.WALL && D[k] > 3) || (kind[k] === KIND.BEYOND && out2[k] < 36)
      if (!(floor ? u01(s, gx, gz, 3) < odds.floor : top && u01(s, gx, gz, 3) < odds.top)) continue
      const y = topAt(field, grid, x, z)
      if (floor && Math.abs(y - F[k]) > 0.5) continue // under an overhang
      if (!floor && [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dz]) => Math.abs(topAt(field, grid, Math.min(n - 1, Math.max(0, x + dx)), Math.min(n - 1, Math.max(0, z + dz))) - y) > 1.2)) continue // a rock face, not a top or a shelf
      if (wet && wet.depth[k] > MANGROVE.drown) continue
      trees.push(x, y, z, 0.8 + 0.5 * u01(s, gx, gz, 4))
    }
  }
  for (let gz = 0; gz < n / 2.4; gz++) {
    for (let gx = 0; gx < n / 2.4; gx++) {
      const x = Math.min(n - 1, (gx + 0.5 * u01(s, gx, gz, 5)) * 2.4), z = Math.min(n - 1, (gz + 0.5 * u01(s, gx, gz, 6)) * 2.4)
      const k = Math.round(z) * n + Math.round(x)
      if (kind[k] !== KIND.THICKET) continue
      bushes.push(x, F[k], z, 1.5 + 0.7 * u01(s, gx, gz, 7))
    }
  }
  if (wet) {
    // Mangroves hold the water's edge and shallows, off the path line, thinned to MANGROVE.cap.
    for (let gz = 0; gz < n / MANGROVE.grid; gz++) for (let gx = 0; gx < n / MANGROVE.grid; gx++) {
      const x = Math.min(n - 1, (gx + 0.15 + 0.7 * u01(s, gx, gz, 11)) * MANGROVE.grid), z = Math.min(n - 1, (gz + 0.15 + 0.7 * u01(s, gx, gz, 12)) * MANGROVE.grid)
      const k = Math.round(z) * n + Math.round(x)
      if (kind[k] !== KIND.FLOOR || trail[k] <= 2.5 || D[k] >= -1.5 || wet.depth[k] > MANGROVE.max || wet.dist[k] > MANGROVE.edge || u01(s, gx, gz, 13) >= MANGROVE.odds) continue
      if (lab.nodes.some((d) => Math.hypot(x - d.at[0], z - d.at[1]) < (d.place ? d.r + 2 : 6))) continue
      const y = topAt(field, grid, x, z)
      if (Math.abs(y - F[k]) > 0.5) continue
      mangroves.push([x, y, z, 1 + 0.6 * u01(s, gx, gz, 14)])
    }
    mangroves.sort((a, b) => u01(s, a[0] * 7, a[2] * 7, 15) - u01(s, b[0] * 7, b[2] * 7, 15)).splice(MANGROVE.cap)
    for (const m of mangroves) trees.push(...m)
  }
  return { trees: new Float32Array(trees), bushes: new Float32Array(bushes), mangroves: new Float32Array(mangroves.flat()) }
}
