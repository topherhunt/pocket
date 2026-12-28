// Bakes the sea's bed for the viewer, which draws it only while the camera is under water, off the ten packs as they ship: node scripts/v19-bed.mjs [prefix, default s] [name, default bed]. Run it after any pack is baked again. Writes public/world-v19/<name>.bin: the length of its head (Uint32), the head (JSON: the levels and the tiles, as in a pack's index.json), then the tiles as in a pack's land.bin.
import { readFileSync, writeFileSync } from 'node:fs'
import { smoothstep } from '../src/v16/noise.js'
import { HALF, makeWorld } from '../src/v19/world.js'
import { ready, decimate } from '../src/v19/simplify.js'
import { LEVELS as LAND, SIDES, shade, cut, pack } from '../src/v19/tiles.js'
import { hang } from '../src/v19/hems.js'

const CELL = 2.875
// The land's own levels from its third up: near ground under water has no need of the finer two.
const FIRST = 2, LEVELS = LAND.map(({ size, err, near }, l) => ({ size, err, near: l > FIRST ? near : 0 }))
const TOP = -1 // the bed is drawn from this height (m) down
const LAP = { cells: 2, held: 4, under: 2, beside: 0.6 } // how many cells the bed runs on under the sectors' own ground, and how many out from it no level is thinned; and how deep (m) it lies there; and how much it is sunk one cell short of it
const TRIES = 3 // how often the bed is thinned again with more of it kept
const SAND = [0.9, 0.83, 0.62], ROCK = [0.5, 0.47, 0.43], STEEP = [0.93, 0.8] // sand where the ground's normal is steeper upright than the first, and bare rock by the second
await ready
const [prefix = 's', name = 'bed'] = process.argv.slice(2), dir = 'public/world-v19'
const world = makeWorld(1), n = (2 * HALF) / CELL, pos = new Float32Array((n + 1) ** 2 * 3), idx = [], t0 = Date.now()
world.grain(3)
for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k += 3) {
  const x = -HALF + i * CELL, z = -HALF + j * CELL, y = world.T(x, z, 'coast') + world.jitter(x, z, 1.5, 3)
  pos[k] = x; pos[k + 1] = y; pos[k + 2] = z
}
/** Calls each(v, y) for every point v of the grid that a triangle of the tiles lies over. */
function over(tiles, buf, each) {
  for (const t of tiles) {
    const q = new Uint16Array(buf, t.at, t.nv * 4), ix = new Uint16Array(buf, t.at + t.nv * 20, t.ni), wide = t.s * 1.25
    const P = Array.from({ length: t.nv }, (_, v) => [(t.x - t.s / 8 + (q[v * 4] / 65535) * wide + HALF) / CELL, t.y0 + (q[v * 4 + 1] / 65535) * (t.y1 - t.y0), (t.z - t.s / 8 + (q[v * 4 + 2] / 65535) * wide + HALF) / CELL])
    for (let i = t.is[1]; i < t.is[2]; i += 3) {
      const [a, b, c] = [P[ix[i]], P[ix[i + 1]], P[ix[i + 2]]], area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])
      if (Math.abs(area) < 1e-9) continue
      for (let z = Math.max(0, Math.ceil(Math.min(a[2], b[2], c[2]))); z <= Math.min(n, Math.max(a[2], b[2], c[2])); z++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(n, Math.max(a[0], b[0], c[0])); x++) {
        const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area
        if (u >= 0 && v >= 0 && u + v <= 1) each(z * (n + 1) + x, a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))
      }
    }
  }
}
// The sectors' own ground, which a river's mouth cuts below the bare coast: the bed keeps under it, and ends there.
const own = new Float32Array(pos.length / 3).fill(Infinity)
for (let s = 0; s < 10; s++) {
  const b = readFileSync(`${dir}/${prefix}${s}/land.bin`)
  over(JSON.parse(readFileSync(`${dir}/${prefix}${s}/index.json`)).tiles.filter((t) => t.l === 0), b.buffer.slice(b.byteOffset, b.byteOffset + b.length), (v, y) => { own[v] = Math.min(own[v], y) })
}
const round = (v, r, f) => { const i = v % (n + 1), j = (v - i) / (n + 1); for (let b = Math.max(0, j - r); b <= Math.min(n, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(n, i + r); a++) f(own[b * (n + 1) + a]) }
const within = new Uint8Array(own.length), held = new Uint8Array(own.length) // held: under the sectors' ground, or within LAP.held cells of it
for (let v = 0; v < own.length; v++) {
  let least = Infinity, all = 1
  round(v, 1, (y) => { least = Math.min(least, y) })
  round(v, LAP.held, (y) => { if (y < Infinity) held[v] = 1 })
  if (own[v] < Infinity) { round(v, LAP.cells, (y) => { if (y === Infinity) all = 0 }); within[v] = all; pos[v * 3 + 1] = Math.min(pos[v * 3 + 1], least - LAP.under) } else if (least < Infinity) pos[v * 3 + 1] -= LAP.beside
}
const y = (v) => pos[v * 3 + 1]
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if (Math.min(y(a), y(b), y(c), y(d)) < TOP && !(within[a] && within[b] && within[c] && within[d])) idx.push(a, c, b, b, c, d) }
const paint = (x, y, z, ax, ay, az, out) => {
  const rock = smoothstep(STEEP[0], STEEP[1], ay)
  for (let q = 0; q < 3; q++) out[q] = SAND[q] + (ROCK[q] - SAND[q]) * rock
  out[3] = rock; out[4] = 0.9; out[5] = 1; out[6] = 0; out[7] = 0
}
const point = (m, v) => Math.round((m.pos[v * 3 + 2] + HALF) / CELL) * (n + 1) + Math.round((m.pos[v * 3] + HALF) / CELL)
const stuck = new Uint8Array(own.length) // the points kept on the nearest level too, round each place where thinning brought it up through the sectors' ground
/** The bed's tiles, level by level. */
function thinned() {
  let bare = { pos, idx: Uint32Array.from(idx) }
  const cuts = LEVELS.slice(FIRST).map(({ size, err }, i) => {
    // What is held stays as it is, or a coarser level would stand through it.
    bare = decimate(bare, err, false, Uint8Array.from({ length: bare.pos.length / 3 }, (_, v) => { const k = point(bare, v); return i ? held[k] | stuck[k] : stuck[k] }))
    const mesh = shade(bare, err, null)
    // The normals are the full grid's: a thin face's own would show as a dark slit.
    for (let v = 0; v < mesh.geo.length; v++) {
      const k = point(mesh, v), i = k % (n + 1), j = (k - i) / (n + 1), at = (a, b) => y(Math.max(0, Math.min(n, b)) * (n + 1) + Math.max(0, Math.min(n, a)))
      const nx = at(i - 1, j) - at(i + 1, j), nz = at(i, j - 1) - at(i, j + 1), l = Math.hypot(nx, 2 * CELL, nz)
      mesh.nor[v * 3] = nx / l; mesh.nor[v * 3 + 1] = (2 * CELL) / l; mesh.nor[v * 3 + 2] = nz / l
    }
    return cut(mesh, size, -HALF, -HALF)
  })
  hang(cuts, LEVELS.slice(FIRST).map((L) => L.size), SIDES)
  return cuts.flatMap((list, i) => list.map((t) => pack(t, { l: i + FIRST, s: LEVELS[i + FIRST].size }, paint)))
}
// The near level may stand 5 cm over the sectors' finest ground; one drawn further off, where that ground is coarse too, half its own error.
let tiles
for (let tries = 0; ; tries++) {
  tiles = thinned()
  const through = new Set()
  for (const t of tiles) over([{ ...t.head, at: 0 }], t.data, (v, y) => { if (y > own[v] + (t.head.l === FIRST ? 0.05 : LEVELS[t.head.l].err / 2)) through.add(v) })
  if (!through.size) break
  const told = [...through].slice(0, 5).map((v) => `${pos[v * 3]},${pos[v * 3 + 2]}`).join('; ')
  if (tries === TRIES) throw new Error(`v19 bed: it stands through the sectors' ground at ${through.size} points, the first at ${told}`)
  console.log(`through the sectors' ground at ${through.size} points, kept as laid there: ${told}`)
  for (const v of through) { const i = v % (n + 1), j = (v - i) / (n + 1); for (let b = Math.max(0, j - LAP.held); b <= Math.min(n, j + LAP.held); b++) for (let a = Math.max(0, i - LAP.held); a <= Math.min(n, i + LAP.held); a++) stuck[b * (n + 1) + a] = 1 }
}
let at = 0
for (const t of tiles) { t.head.at = at; at += t.data.byteLength }
const head = Buffer.from(JSON.stringify({ levels: LEVELS, tiles: tiles.map((t) => t.head) })), pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32), size = Buffer.alloc(4)
size.writeUInt32LE(head.length + pad.length)
writeFileSync(`${dir}/${name}.bin`, Buffer.concat([size, head, pad, ...tiles.map((t) => Buffer.from(t.data))]))
console.log(`${name}.bin: ${LEVELS.slice(FIRST).map((L, i) => `${L.size} m ${(tiles.reduce((s, t) => s + (t.head.l === i + FIRST ? t.head.ni / 3 : 0), 0) / 1000).toFixed(0)}k`).join(', ')} triangles, ${(at / 1e6).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
