// The travelspace's ground (design/pocket/systems/v5-client.md §C Portals): the island as a heightfield on a CELL_M lattice, read off far.mesh's triangles, at 1/SPACE.scale and standing at SPACE.x, SPACE.z. The same lattice is the drawn model (travelspace.js) and the ground she walks (a SpanWalk of columns on the model's own triangles), so her feet and the mesh agree. Three-free, for node and the browser.

import { TILE } from '../../world/format.js'
import { SpanWalk, buildWalkTile } from '../../world/ground.js'
import { SPACE } from '../play/portals.js'

/** Island metres per lattice cell; a cell is CELL_M / SPACE.scale travelspace metres. */
export const CELL_M = 40
/** Metres inside the model's rim she stops, travelspace metres. */
const RIM_M = 1
const SEA_RGB = [0.02, 0.09, 0.22]

const linear = (b) => (b / 255) ** 2.2

/**
 * `mesh` is `{ position: xyz island metres, color: sRGB bytes rgb, index }` (far.mesh decoded and dequantized), `bounds` the manifest's `{ x0, z0, x1, z1 }`. Returns the lattice: `nx` by `nz` cells, `h` (nx + 1) * (nz + 1) heights in travelspace metres (sea 0), `rgb` linear colours per lattice point, and `ox`, `oz` the lattice origin in travelspace metres; a cell is `cell` travelspace metres.
 */
export function buildModel(mesh, bounds) {
  const { position, color, index } = mesh
  const nx = Math.ceil((bounds.x1 - bounds.x0) / CELL_M), nz = Math.ceil((bounds.z1 - bounds.z0) / CELL_M)
  const W = nx + 1, N = W * (nz + 1)
  const h = new Float32Array(N), rgb = new Float32Array(N * 3)
  for (let k = 0; k < N; k++) rgb.set(SEA_RGB, k * 3)
  const fx = (v) => (position[v * 3] - bounds.x0) / CELL_M, fz = (v) => (position[v * 3 + 2] - bounds.z0) / CELL_M
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]]
    const [ax, az, bx, bz, cx, cz] = [fx(a), fz(a), fx(b), fz(b), fx(c), fz(c)]
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
    if (Math.abs(det) < 1e-12) continue
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), i1 = Math.min(nx, Math.floor(Math.max(ax, bx, cx)))
    const j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))), j1 = Math.min(nz, Math.floor(Math.max(az, bz, cz)))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const l0 = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / det
      const l1 = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / det
      const l2 = 1 - l0 - l1
      if (l0 < -1e-9 || l1 < -1e-9 || l2 < -1e-9) continue
      const y = l0 * position[a * 3 + 1] + l1 * position[b * 3 + 1] + l2 * position[c * 3 + 1]
      if (y <= 0) continue
      const k = j * W + i
      h[k] = y / SPACE.scale
      for (let ch = 0; ch < 3; ch++) rgb[k * 3 + ch] = linear(l0 * color[a * 3 + ch] + l1 * color[b * 3 + ch] + l2 * color[c * 3 + ch])
    }
  }
  return { nx, nz, cell: CELL_M / SPACE.scale, h, rgb, ox: SPACE.x + bounds.x0 / SPACE.scale, oz: SPACE.z + bounds.z0 / SPACE.scale }
}

/** Triangle count of the drawn model. */
export const modelTriangles = (m) => m.nx * m.nz * 2

/** The model's height at travelspace (x, z), on the triangles the mesh draws (each cell split along its anti-diagonal), clamped to the rim. */
export function modelHeight(m, x, z) {
  const W = m.nx + 1
  const u0 = Math.min(Math.max((x - m.ox) / m.cell, 0), m.nx - 1e-9), v0 = Math.min(Math.max((z - m.oz) / m.cell, 0), m.nz - 1e-9)
  const i = Math.floor(u0), j = Math.floor(v0), u = u0 - i, v = v0 - j
  const h00 = m.h[j * W + i], h10 = m.h[j * W + i + 1], h01 = m.h[(j + 1) * W + i], h11 = m.h[(j + 1) * W + i + 1]
  return u + v <= 1 ? h00 + u * (h10 - h00) + v * (h01 - h00) : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11)
}

/** `{ walk, bounds }`: a SpanWalk with a column at every metre of the model, topped at its height, and the rectangle she stays in. */
export function modelGround(m) {
  const x0 = m.ox, x1 = m.ox + m.nx * m.cell, z0 = m.oz, z1 = m.oz + m.nz * m.cell
  const walk = new SpanWalk()
  for (let j = Math.floor(z0 / TILE); j <= Math.floor(z1 / TILE); j++) {
    for (let i = Math.floor(x0 / TILE); i <= Math.floor(x1 / TILE); i++) walk.addTile(buildWalkTile(i, j, (X, Z) => ({ spans: [{ top: modelHeight(m, X, Z) }] })))
  }
  return { walk, bounds: { x0: x0 + RIM_M, x1: x1 - RIM_M, z0: z0 + RIM_M, z1: z1 - RIM_M } }
}
