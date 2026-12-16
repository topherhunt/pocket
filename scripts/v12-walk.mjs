// v12 layer 4a: the land read on a 2 m grid (design/pocket/17-paths-v11.md, "Read the land"). Height, slope, water, class, biome, sector, landmass and walkable pieces per cell.
import { HALF, SWAMP } from '../src/v12/world.js'

export const RES = 2, N = Math.ceil((2 * HALF) / RES)
export const OPEN = 0, WALK = 1, BAND = 2, SLIDE = 3, STEEP = 4, SEA = 5, DEEP = 6
export const cx = (i) => -HALF + (i + 0.5) * RES
export const ci = (x) => Math.floor((x + HALF) / RES)
const T15 = Math.tan((15 * Math.PI) / 180), T25 = Math.tan((25 * Math.PI) / 180), T30 = Math.tan((30 * Math.PI) / 180), T45 = Math.tan((45 * Math.PI) / 180)

/** The grid of `layer`'s ground (any surface T(x, z, layer) gives). Arrays are N x N, row j (z) then column i (x). */
export function readLand(world, layer) {
  const NN = N * N, H = new Float32Array(NN), gx = new Float32Array(NN), gz = new Float32Array(NN), wet = new Float32Array(NN), cls = new Uint8Array(NN), biome = new Uint8Array(NN), sector = new Int8Array(NN)
  world.grain(0)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = world.T(cx(i), cx(j), layer)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = cx(i), z = cx(j), h = H[k]
    biome[k] = world.biomeAt(x, z, h); sector[k] = world.sectorAt(x, z)
    if (i > 0 && j > 0 && i < N - 1 && j < N - 1) { gx[k] = (H[k + 1] - H[k - 1]) / (2 * RES); gz[k] = (H[k + N] - H[k - N]) / (2 * RES) }
    if (biome[k] === SWAMP) wet[k] = Math.max(0, world.waterAt(x, z) - h)
    const g = Math.hypot(gx[k], gz[k])
    cls[k] = h <= 0 ? SEA : wet[k] >= 1 ? DEEP : g < T15 ? OPEN : g < T25 ? WALK : g < T30 ? BAND : g < T45 ? SLIDE : STEEP
  }
  return { H, gx, gz, wet, cls, biome, sector, ...components(H, cls) }
}

export const walkable = (c) => c <= WALK

/** Landmasses (8-connected ground over the sea; 0 is the largest, the mainland) and pieces (4-connected walkable ground), each with its cell count. */
function components(H, cls) {
  const NN = N * N, land = new Int32Array(NN).fill(-1), piece = new Int32Array(NN).fill(-1), stack = new Int32Array(NN)
  const flood = (out, k0, id, ok, eight) => {
    let n = 0, top = 0
    stack[top++] = k0; out[k0] = id
    while (top) {
      const k = stack[--top], i = k % N, j = (k - i) / N
      n++
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || (!eight && di && dj)) continue
        const a = i + di, b = j + dj
        if (a < 0 || b < 0 || a >= N || b >= N) continue
        const q = b * N + a
        if (out[q] < 0 && ok(q)) { out[q] = id; stack[top++] = q }
      }
    }
    return n
  }
  let lands = [], pieces = []
  for (let k = 0; k < NN; k++) if (land[k] < 0 && H[k] > 0) lands.push(flood(land, k, lands.length, (q) => H[q] > 0, true))
  // Renumber landmasses by size, largest first.
  const order = lands.map((n, i) => i).sort((a, b) => lands[b] - lands[a]), rank = new Int32Array(lands.length)
  order.forEach((o, r) => { rank[o] = r })
  for (let k = 0; k < NN; k++) if (land[k] >= 0) land[k] = rank[land[k]]
  lands = order.map((o) => lands[o])
  for (let k = 0; k < NN; k++) if (piece[k] < 0 && walkable(cls[k])) pieces.push(flood(piece, k, pieces.length, (q) => walkable(cls[q]), false))
  return { land, lands, piece, pieces }
}
