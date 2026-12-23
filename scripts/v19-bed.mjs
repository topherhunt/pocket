// Bakes the sea's bed for the viewer, which draws it only while the camera is under water: node scripts/v19-bed.mjs. Writes public/world-v19/bed.bin: the length of its head (Uint32), the head (JSON: the tiles), then the tiles as in a pack's land.bin.
import { writeFileSync } from 'node:fs'
import { smoothstep } from '../src/v16/noise.js'
import { HALF, makeWorld } from '../src/v19/world.js'
import { ready, decimate } from '../src/v19/simplify.js'
import { shade, cut, pack } from '../src/v19/tiles.js'

const CELL = 2.875, SIZE = 128, ERR = 0.6
const TOP = -1 // the bed is drawn from this height (m) down
const LAP = [-14, -18, 0.6] // down to the first of these heights (m) the sectors draw it themselves, and this one lies the third under theirs; by the second it is at its own
const SAND = [0.9, 0.83, 0.62], ROCK = [0.5, 0.47, 0.43], STEEP = [0.93, 0.8] // sand where the ground's normal is steeper upright than the first, and bare rock by the second
await ready
const world = makeWorld(1), n = (2 * HALF) / CELL, pos = new Float32Array((n + 1) ** 2 * 3), idx = [], t0 = Date.now()
world.grain(3)
for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k += 3) {
  const x = -HALF + i * CELL, z = -HALF + j * CELL, y = world.T(x, z, 'coast') + world.jitter(x, z, 1.5, 3)
  pos[k] = x; pos[k + 1] = y - LAP[2] * smoothstep(LAP[1], LAP[0], y); pos[k + 2] = z
}
const y = (v) => pos[v * 3 + 1]
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if (Math.min(y(a), y(b), y(c), y(d)) < TOP) idx.push(a, c, b, b, c, d) }
const paint = (x, y, z, ax, ay, az, out) => {
  const rock = smoothstep(STEEP[0], STEEP[1], ay)
  for (let q = 0; q < 3; q++) out[q] = SAND[q] + (ROCK[q] - SAND[q]) * rock
  out[3] = rock; out[4] = 0.9; out[5] = 1; out[6] = 0; out[7] = 0
}
// The normals are the full grid's: a thin face's own would show as a dark slit.
const mesh = shade(decimate({ pos, idx: Uint32Array.from(idx) }, ERR, false), ERR, null)
for (let v = 0; v < mesh.geo.length; v++) {
  const i = Math.round((mesh.pos[v * 3] + HALF) / CELL), j = Math.round((mesh.pos[v * 3 + 2] + HALF) / CELL), at = (a, b) => y(Math.max(0, Math.min(n, b)) * (n + 1) + Math.max(0, Math.min(n, a)))
  const nx = at(i - 1, j) - at(i + 1, j), nz = at(i, j - 1) - at(i, j + 1), l = Math.hypot(nx, 2 * CELL, nz)
  mesh.nor[v * 3] = nx / l; mesh.nor[v * 3 + 1] = (2 * CELL) / l; mesh.nor[v * 3 + 2] = nz / l
}
const tiles = cut(mesh, SIZE, -HALF, -HALF).map((t) => pack(t, { l: 0, s: SIZE }, paint))
let at = 0
for (const t of tiles) { t.head.at = at; at += t.data.byteLength }
const head = Buffer.from(JSON.stringify(tiles.map((t) => t.head))), pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32), size = Buffer.alloc(4)
size.writeUInt32LE(head.length + pad.length)
writeFileSync('public/world-v19/bed.bin', Buffer.concat([size, head, pad, ...tiles.map((t) => Buffer.from(t.data))]))
console.log(`bed.bin: ${tiles.length} tiles, ${(tiles.reduce((s, t) => s + t.head.ni / 3, 0) / 1000).toFixed(0)}k triangles, ${(at / 1e6).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
