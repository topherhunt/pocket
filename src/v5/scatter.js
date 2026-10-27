// Placeholder scatter for the landform lab: conifers on open floor and on wall tops, bushes packed into thickets so they read as walls. Real flora comes from the flora pipeline. Three-free.
import { KIND } from './sculpt.js'
import { hash32 } from '../sim/score.js'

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

/** { trees, bushes }: Float32Arrays of [x, y, z, scale] and [x, y, z, radius]. */
export function scatter(field, grid) {
  const { n, D, F, trail, kind, lab } = field
  const trees = [], bushes = []
  const s = lab.seed
  for (let gz = 0; gz < n / 8; gz++) {
    for (let gx = 0; gx < n / 8; gx++) {
      const x = Math.min(n - 1, (gx + 0.15 + 0.7 * u01(s, gx, gz, 1)) * 8), z = Math.min(n - 1, (gz + 0.15 + 0.7 * u01(s, gx, gz, 2)) * 8)
      const k = Math.round(z) * n + Math.round(x)
      const floor = D[k] < -2 && trail[k] > 2.5 && kind[k] === KIND.FLOOR
      const top = kind[k] === KIND.WALL && D[k] > 3
      if (!(floor ? u01(s, gx, gz, 3) < 0.45 : top && u01(s, gx, gz, 3) < 0.55)) continue
      const y = topAt(field, grid, x, z)
      if (floor && Math.abs(y - F[k]) > 0.5) continue // under an overhang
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
  return { trees: new Float32Array(trees), bushes: new Float32Array(bushes) }
}
