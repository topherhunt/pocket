// One square tile of the v12 island, meshed and painted at any resolution. The bake (scripts/v12-bake.mjs) and the viewer's workers both build tiles here, so a tile is the same wherever it is made. Three-free.
import { makeField } from './field.js'
import { meshChunk } from './nets.js'
import { paintVerts } from './paint.js'
import { NEAR } from './plan.js'
import { SWAMP } from './world.js'

/**
 * The tile whose corner is (x, z): size metres across, res metres per cell. x, z and size must be multiples of res, so every tile samples one world lattice. The mesh runs one cell past each side, to lap its neighbours at any resolution.
 * Returns null for open sea, else { buf, ymin, ymax, verts, tris }. buf: Uint32 [verts, indices, water verts], Float32 positions (3 each), Int8 normals (4), Uint8 colour + rock (4), Uint8 ao, sun, snow, spare (4), Uint32 indices, Float32 water positions (3 each, loose triangles).
 */
export function buildTile(plan, x, z, size, res) {
  // The land's jitter is cut to what this mesh can draw, so a coarse tile does not alias.
  plan.grain(res)
  try { return build(plan, x, z, size, res) } finally { plan.grain(0) }
}

function build(plan, x, z, size, res) {
  const n = Math.round(size / res), M = Math.ceil(9.5 / res) + 3, nx = n + 2 * M + 1
  const R = { x0: x - M * res, z0: z - M * res, nx, nz: nx, res }, F = makeField(plan, R)
  const m = meshChunk(F, M - 1, M - 1, n + 2)
  if (!m) return null
  const nv = m.pos.length / 3
  let ymin = Infinity, ymax = -Infinity
  for (let v = 0; v < nv; v++) { const y = m.pos[v * 3 + 1]; if (y < ymin) ymin = y; if (y > ymax) ymax = y }
  // The viewer's deep plane hides any sea bed under 12 m; a tile dropped above that leaves a straight-edged hole in the shallows.
  if (ymax < -12.5) return null

  const gates = []
  for (const L of plan.links) for (const [gx, gz, r] of [[L.ax, L.az, L.a], [L.bx, L.bz, L.b]]) {
    if (gx < R.x0 - 10 || gz < R.z0 - 10 || gx > R.x0 + nx * res + 10 || gz > R.z0 + nx * res + 10) continue
    const ux = plan.rooms.cx[r] - gx, uz = plan.rooms.cz[r] - gz, l = Math.hypot(ux, uz)
    if (l > 1) gates.push(gx, gz, gx + (ux / l) * Math.min(l, 9), gz + (uz / l) * Math.min(l, 9))
  }
  // A track is worn off each end of a bridge, an arch and a tunnel, and to the foot and head of a ladder.
  const worn = (x, z, ux, uz, far) => { if (x > R.x0 - 10 && z > R.z0 - 10 && x < R.x0 + nx * res + 10 && z < R.z0 + nx * res + 10) gates.push(x, z, x + ux * far, z + uz * far) }
  for (const b of [...plan.bridges, ...plan.arches, ...plan.tunnels]) {
    const ux = b.bx - b.ax, uz = b.bz - b.az, l = Math.hypot(ux, uz)
    worn(b.ax, b.az, -ux / l, -uz / l, 7); worn(b.bx, b.bz, ux / l, uz / l, 7)
  }
  for (const L of plan.ladders) { worn(L.x, L.z, -L.nx, -L.nz, 6); worn(L.x, L.z, L.nx, L.nz, 6) }
  // A trail is worn along its whole line: each stretch from both ends, since a track fades toward its far end.
  for (let q = 0, T = plan.tracks; q < T.length; q += 4) {
    const ux = T[q + 2] - T[q], uz = T[q + 3] - T[q + 1]
    worn(T[q], T[q + 1], ux, uz, 2); worn(T[q + 2], T[q + 3], -ux, -uz, 2)
  }
  const col = new Uint8Array(nv * 4), aux = new Uint8Array(nv * 4), nor = new Int8Array(nv * 4)
  paintVerts(F, m.pos, m.nor, col, aux, gates)
  for (let v = 0; v < nv; v++) { nor[v * 4] = m.nor[v * 3] * 127; nor[v * 4 + 1] = m.nor[v * 3 + 1] * 127; nor[v * 4 + 2] = m.nor[v * 3 + 2] * 127 }

  // Swamp water: a quad over every block that holds a swamp floor under the water line, inland of the shore.
  const water = [], step = Math.max(1, Math.round(2 / res)), rB = plan.rooms.biome, rW = plan.rooms.water, w = step * res
  for (let j = 0; j < n; j += step) for (let i = 0; i < n; i += step) {
    let wl = 0
    for (let dj = 0; dj <= step && !wl; dj++) for (let di = 0; di <= step; di++) {
      const k = (M + j + dj) * nx + M + i + di
      if (F.own[k] >= 0 && rB[F.own[k]] === SWAMP && rW[F.own[k]] && F.cf[k * NEAR] < rW[F.own[k]] - 0.05) { wl = rW[F.own[k]]; break }
    }
    const qx = x + i * res, qz = z + j * res
    if (!wl || plan.world.shore(qx + w / 2, qz + w / 2, plan.layer) < wl + 0.5) continue
    water.push(qx, wl, qz, qx, wl, qz + w, qx + w, wl, qz + w, qx, wl, qz, qx + w, wl, qz + w, qx + w, wl, qz)
  }

  const parts = [new Uint32Array([nv, m.idx.length, water.length / 3]), m.pos, nor, col, aux, m.idx, new Float32Array(water)]
  const buf = new Uint8Array(parts.reduce((s, a) => s + a.byteLength, 0))
  let o = 0
  for (const a of parts) { buf.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o); o += a.byteLength }
  return { buf: buf.buffer, ymin, ymax, verts: nv, tris: m.idx.length / 3 }
}
