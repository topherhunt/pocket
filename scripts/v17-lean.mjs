// How far the shipped walls lean, against the contours planned for them (src/v17/profiles.js). The bake samples the plan, the shape gate measures the mesh. design/pocket/23-terrain-v17.md, The gates.
import { KNOTS } from '../src/v17/profiles.js'
import { RES } from '../src/v17/relief.js'

const LEAST = 8, EVERY = 7 // the lowest wall sampled (m), and one in how many
const HI = 0.08, LO = 0.9 // the shares of the way down between which a wall's run is taken: its rounded rim and foot are no part of it
const CLEAR = 3, REACH = 24 // level floor (m) wanted past the contour at both ends, and how far each way (m) an end is looked for
const LAYERS = 4

const at = (v, s) => { const q = s * (KNOTS - 1), i = Math.min(KNOTS - 2, Math.floor(q)); return v[i] + (v[i + 1] - v[i]) * (q - i) }

/** Walls of the plan between two level floors, on ground of kind 1 (v17-bake.mjs): [x, z, way out x, z, rim, drop, planned run in metres (under 0 where it leans in)]. */
export function planned(G, kind) {
  const { w, h, n, y, x0, z0, bend } = G, out = []
  let c = 0
  for (let j = 60; j < h - 60; j++) for (let i = 60; i < w - 60; i++) for (const o of [1, w]) {
    const k = j * w + i, l = k + o, [u, d] = y[k] > y[l] ? [k, l] : [l, k], T = y[u] - y[d]
    if (T < LEAST || kind[u] !== 1 || kind[d] !== 1 || c++ % EVERY) continue
    let nx = 0, nz = 0
    for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (y[d + b * w + a] > (y[u] + y[d]) / 2) { nx -= a; nz -= b }
    const g = Math.hypot(nx, nz)
    if (g < 1) continue
    nx /= g; nz /= g
    const v = bend.subarray(d * KNOTS, d * KNOTS + KNOTS), di = d % w, dj = Math.floor(d / w)
    const level = (s, far, was) => { for (let q = 1; q * RES <= far; q++) if (Math.abs(y[Math.round(dj + s * nz * q) * w + Math.round(di + s * nx * q)] - was) > 1 && q > 1) return false; return true }
    if (!level(1, Math.max(0, ...v) + CLEAR, y[d]) || !level(-1, Math.max(0, -Math.min(...v)) + CLEAR, y[u])) continue
    out.push([x0 + ((u % w) + di) / 2 * RES, z0 + (Math.floor(u / w) + dj) / 2 * RES, nx, nz, y[u], T, at(v, LO) - at(v, HI)].map((q) => +q.toFixed(2)))
  }
  return out
}

/** The same runs in a mesh (walker() of v17-mesh.mjs): from where the floor above has dropped away to where the floor below begins, under the rock or out from it. NaN where either is not met. */
export function drawn(W, walls) {
  return walls.map(([x, z, nx, nz, rim, T]) => {
    const col = (q) => { const i = Math.round((x + nx * q - W.x0) / RES), j = Math.round((z + nz * q - W.z0) / RES); return i < 0 || j < 0 || i >= W.N || j >= W.NZ ? -1 : (j * W.N + i) * LAYERS }
    const has = (q, y, by) => { const g = col(q); for (let l = 0; g >= 0 && l < LAYERS; l++) if (Math.abs(W.H[g + l] - y) < by) return true; return false }
    // From the plan's own plumb wall to the last place toward the other side that still holds the floor.
    const end = (y, by, s) => { let q = 0; if (has(0, y, by)) { while (q < REACH && has(s * (q + RES / 2), y, by)) q += RES / 2; return q < REACH ? s * q : NaN } while (q < REACH && !has(-s * q, y, by)) q += RES / 2; return q < REACH ? -s * q : NaN }
    return end(rim - T, (1 - LO) * T, -1) - end(rim, HI * T, 1)
  })
}
