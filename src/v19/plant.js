// Trees and boulders on v19's floors, as decoration: x, y, z, height, kind each (kind = biome for a tree, 8 + biome for a boulder), on jittered grids thinned by a clump noise. Three-free.
import { noise2, hash2, smoothstep } from '../v16/noise.js'
import { SWAMP } from './world.js'
import { RES, walls } from './relief.js'
import { distances } from './grid.js'

// Per biome: metres between trees, their height, metres between boulders.
const SPACING = [6.5, 24, 5, 48, 8, 11], TALL = [8, 3.5, 11, 4, 8, 7], ROCKS = [15, 9, 17, 24, 0, 10]
const PALM = 6
const CLEAR = [1.6, 2.6, 1.2] // how far (m) a tree stands from a ledge, from a way, and a boulder from a way

/** Both keep off the ledges, the ways, the slides and everything built. */
export function plant({ G }, graph) {
  const { w, h, n, x0, z0, y, wl, room, biome, S } = G, out = [], edge = distances(walls(G), w, h).d, on = new Uint8Array(n)
  const mark = (x, z) => { const i = Math.round((x - x0) / RES), j = Math.round((z - z0) / RES); on[j * w + i] = 1 }
  const line = (p) => { for (let i = 0; i + 5 < p.length; i += 3) { const m = Math.max(1, Math.ceil(Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]) / RES)); for (let q = 0; q <= m; q++) mark(p[i] + ((p[i + 3] - p[i]) * q) / m, p[i + 2] + ((p[i + 5] - p[i + 2]) * q) / m) } }
  for (const e of [...graph.ways, ...graph.built, ...graph.slides]) line(e.pts)
  for (let k = 0; k < n; k++) if (G.slide[k]) on[k] = 1
  const way = distances(on, w, h).d, far = (d, k, m) => d[k] >= (m / RES) ** 2
  const each = (sp, b, salt, put) => {
    const i0 = Math.floor(x0 / sp), i1 = Math.ceil((x0 + w * RES) / sp), j0 = Math.floor(z0 / sp), j1 = Math.ceil((z0 + h * RES) / sp)
    for (let gz = j0; gz < j1; gz++) for (let gx = i0; gx < i1; gx++) {
      const x = (gx + hash2(gx, gz, S + salt + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + salt + 10 + b) / 4294967296) * sp, i = Math.round((x - x0) / RES), j = Math.round((z - z0) / RES), k = j * w + i
      if (i < 1 || j < 1 || i >= w - 1 || j >= h - 1 || room[k] < 0 || G.scree[k] || biome[room[k]] !== b) continue
      put(k, x, z, gx, gz)
    }
  }
  for (let b = 0; b < SPACING.length; b++) each(SPACING[b], b, 400, (k, x, z, gx, gz) => {
    const clump = noise2(x / 85, z / 85, S + 420) + 0.5 * noise2(x / 27, z / 27, S + 421)
    if (hash2(gx, gz, S + 430) / 4294967296 > 0.62 * smoothstep(-0.45, 0.25, clump) || y[k] < (b === SWAMP ? wl[k] - 0.75 : Math.max(2.2, wl[k] + 0.1)) || !far(edge, k, CLEAR[0]) || !far(way, k, CLEAR[1])) return
    out.push(x, y[k] - 0.3, z, TALL[b] * (0.7 + 0.7 * (hash2(gx, gz, S + 440) / 4294967296)), b)
  })
  // Palms ring an oasis.
  const wet = distances(G.stream, w, h).d
  for (const o of G.inland.lakes) if (o.oasis) each(2.6, 3, 490, (k, x, z, gx, gz) => {
    const d = Math.sqrt(wet[k]) * RES
    if (Math.hypot(x - o.x, z - o.z) > o.half * 1.5 + 9 || d < 0.8 || d > 6.5 || y[k] < o.level + 0.1 || hash2(gx, gz, S + 491) / 4294967296 > 0.85 - 0.1 * d || !far(edge, k, 1) || !far(way, k, 1.8)) return
    out.push(x, y[k] - 0.3, z, 5.5 + 4 * (hash2(gx, gz, S + 492) / 4294967296), PALM)
  })
  for (let b = 0; b < ROCKS.length; b++) if (ROCKS[b]) each(ROCKS[b], b, 450, (k, x, z, gx, gz) => {
    const size = 0.7 + 2.6 * (hash2(gx, gz, S + 480) / 4294967296) ** 2.5
    if (hash2(gx, gz, S + 470) / 4294967296 > 0.75 * smoothstep(-0.3, 0.35, noise2(x / 60, z / 60, S + 422) + 0.6 * noise2(x / 19, z / 19, S + 423)) || y[k] < 1.6 || y[k] < wl[k] || !far(way, k, CLEAR[2] + size / 2)) return
    out.push(x, y[k] - 0.22 * size, z, size, 8 + b)
  })
  return out
}
