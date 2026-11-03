// Which terrain tiles are resident around the head, and at which LOD. Pure and three-free: stream.js draws from it, scripts/check-world-view.mjs proves its budget. Design: design/pocket/systems/v5-client.md §A, §B Budget.
import { TILE } from '../../world/format.js'

export const LOD_COUNT = 4
export const CHUNK_TILES = 4 // a drawn chunk is CHUNK_TILES x CHUNK_TILES tiles: the unit of frustum culling and of rebuilds
export const SELECT = {
  radius: 320, // m from the head to a tile's near edge; beyond it far.mesh alone shows
  lodBelow: [48, 128, 256], // a tile nearer than lodBelow[k] draws at LOD k, else the last LOD
  hysteresis: 16, // m a tile must pass its threshold by before it changes LOD
  budget: 80_000, // triangles over all resident tiles; culling by chunk keeps what is in view under the 120k terrain ceiling with far.mesh
}

/** The manifest's tiles keyed 'i,j'. */
export function indexTiles(manifest) {
  const byKey = new Map()
  for (const t of manifest.tiles) {
    if (t.tris.length !== LOD_COUNT) throw new Error(`tile ${t.i},${t.j}: ${t.tris.length} LODs, want ${LOD_COUNT}`)
    byKey.set(`${t.i},${t.j}`, t)
  }
  return byKey
}

export const chunkOf = (i, j) => ({ ci: Math.floor(i / CHUNK_TILES), cj: Math.floor(j / CHUNK_TILES) })
export const chunkKey = (ci, cj) => `${ci},${cj}`

function nearEdge(t, x, z) {
  const dx = Math.max(t.i * TILE - x, 0, x - (t.i + 1) * TILE), dz = Math.max(t.j * TILE - z, 0, z - (t.j + 1) * TILE)
  return Math.hypot(dx, dz)
}

/**
 * The resident tiles for a head at (x, z): Map 'i,j' -> lod. `prev` is the last selection (or null); a tile moves to another LOD only once it is `hysteresis` past that LOD's threshold. Tiles are taken nearest first; each takes the finest LOD the budget still allows after reserving the coarsest LOD for the tiles behind it, and a tile the budget cannot hold even at the coarsest LOD is left to far.mesh.
 */
export function selectTiles(index, x, z, prev = null, o = SELECT) {
  const near = []
  for (const t of index.values()) {
    const d = nearEdge(t, x, z)
    if (d <= o.radius) near.push({ t, d })
  }
  near.sort((a, b) => a.d - b.d || a.t.i - b.t.i || a.t.j - b.t.j)
  const coarse = LOD_COUNT - 1
  let held = 0
  let kept = 0
  while (kept < near.length && held + near[kept].t.tris[coarse] <= o.budget) held += near[kept++].t.tris[coarse]
  const out = new Map()
  let used = 0
  let reserve = held
  for (let k = 0; k < kept; k++) {
    const { t, d } = near[k]
    reserve -= t.tris[coarse]
    const key = `${t.i},${t.j}`
    let lod = prev !== null && prev.has(key) ? prev.get(key) : coarse
    while (lod > 0 && d < o.lodBelow[lod - 1] - o.hysteresis) lod--
    while (lod < coarse && d > o.lodBelow[lod] + o.hysteresis) lod++
    while (lod < coarse && used + t.tris[lod] + reserve > o.budget) lod++
    used += t.tris[lod]
    out.set(key, lod)
  }
  return out
}

/** Sum of the selected tiles' triangles, optionally only those whose chunk passes `keep(chunkKey)`. */
export function selectionTris(index, sel, keep = null) {
  let n = 0
  for (const [key, lod] of sel) {
    const t = index.get(key)
    if (keep === null || keep(chunkKey(chunkOf(t.i, t.j).ci, chunkOf(t.i, t.j).cj))) n += t.tris[lod]
  }
  return n
}

/**
 * A chunk's bounding sphere from its tiles' height ranges: heights(i, j) -> { lo, hi }. Conservative like three's own (a sphere around the box).
 */
export function chunkSpheres(index, heights) {
  const boxes = new Map()
  for (const t of index.values()) {
    const { ci, cj } = chunkOf(t.i, t.j), k = chunkKey(ci, cj)
    const { lo, hi } = heights(t.i, t.j)
    const b = boxes.get(k) ?? { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, lo: Infinity, hi: -Infinity }
    b.x0 = Math.min(b.x0, t.i * TILE); b.x1 = Math.max(b.x1, (t.i + 1) * TILE)
    b.z0 = Math.min(b.z0, t.j * TILE); b.z1 = Math.max(b.z1, (t.j + 1) * TILE)
    b.lo = Math.min(b.lo, lo); b.hi = Math.max(b.hi, hi)
    boxes.set(k, b)
  }
  const out = new Map()
  for (const [k, b] of boxes) {
    out.set(k, { x: (b.x0 + b.x1) / 2, y: (b.lo + b.hi) / 2, z: (b.z0 + b.z1) / 2, r: Math.hypot(b.x1 - b.x0, b.hi - b.lo, b.z1 - b.z0) / 2 })
  }
  return out
}

/**
 * Whether a sphere touches the view cone of a camera at (cx, cy, cz) looking along `yaw` (radians, 0 = -z, positive turns left as in three) with a square field of view `fov` (radians, full angle). Side planes only: the fog hides the far plane and the near plane never excludes a chunk the head stands in.
 */
export function sphereInView(s, cam) {
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw)
  const half = cam.fov / 2
  const dx = s.x - cam.x, dy = s.y - cam.y, dz = s.z - cam.z
  const depth = dx * fx + dz * fz
  const side = dx * -fz + dz * fx // signed sideways distance from the view axis
  // The horizontal and vertical half-angle planes through the eye.
  const sinCos = [Math.sin(half), Math.cos(half)]
  if (side * sinCos[1] - depth * sinCos[0] > s.r) return false
  if (-side * sinCos[1] - depth * sinCos[0] > s.r) return false
  if (dy * sinCos[1] - depth * sinCos[0] > s.r) return false
  if (-dy * sinCos[1] - depth * sinCos[0] > s.r) return false
  return true
}
