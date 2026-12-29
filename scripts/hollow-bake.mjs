// Bakes the hollow (src/hollow/field.js) into public/hollow/ as a pack that src/v19/view.js reads, with what its foliage needs. Run: node scripts/hollow-bake.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import { deflateRawSync } from 'node:zlib'
import { MASK, NOWHERE, encodeCover } from '../src/content/cover-ground.js'
import { encodePlaced, stampOf } from '../src/content/placed.js'
import { candidates, settle as standing } from '../src/content/scatter.js'
import { treeSizes } from '../src/content/tree-sizes.js'
import { POOLS, S, START, SUN, field, floorY, inside, poolOff, shore } from '../src/hollow/field.js'
import { BIOME_TREES, TREE_SCALE } from '../src/props/nature.js'
import { clamp, hash2, lerp, noise2, noise3, smoothstep } from '../src/v16/noise.js'
import { edges } from '../src/v19/edges.js'
import { compact, decimate, ready } from '../src/v19/simplify.js'
import { diamondDir, gridTransform, packSkyline } from '../src/v19/skyline.js'
import { cut, pack, shade } from '../src/v19/tiles.js'

const OUT = 'public/hollow/', CELL = 0.75, BOX = { x: -180, y: -7.5, z: -180, w: 481, h: 180, d: 481 }
const ERR = 0.22, OUTER = 0.5 // metres the cave's rock and the mountain's outside may lose to simplifying
const FOREST = 0, SNOW = 5, TILE = 32, t0 = performance.now()
const say = (what) => console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s  ${what}`)
await ready
mkdirSync(OUT, { recursive: true })
const write = (name, bytes) => { writeFileSync(OUT + name, bytes); return bytes.length }

// --- the field on a grid, and its surface (surface nets)
const { w: W, h: H, d: D } = BOX, buffer = new SharedArrayBuffer(W * H * D * 4), V = new Float32Array(buffer), id = (i, j, k) => (k * H + j) * W + i
const SLAB = 40, AT_ONCE = 4 // a slab's layers, and the workers that share them out
let next = 0
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (next < D) {
    const k0 = next, k1 = Math.min(D, next += SLAB)
    await new Promise((done, fail) => new Worker(new URL('./lib/hollow-slab.mjs', import.meta.url), { workerData: { buffer, box: BOX, cell: CELL, k0, k1 } }).on('error', fail).on('exit', (code) => (code ? fail(new Error(`slab ${k0}: exit ${code}`)) : done())))
  }
}))
say('field')
/** The field between the grid's points; open air above it. */
function at(x, y, z) {
  const u = (x - BOX.x) / CELL, v = (y - BOX.y) / CELL, w = (z - BOX.z) / CELL, i = Math.floor(u), j = Math.floor(v), k = Math.floor(w)
  if (i < 0 || j < 0 || k < 0 || i >= W - 1 || j >= H - 1 || k >= D - 1) return -4
  const a = u - i, b = v - j, c = w - k, o = id(i, j, k), n = W * H
  const near = (o) => lerp(lerp(V[o], V[o + 1], a), lerp(V[o + W], V[o + W + 1], a), b)
  return lerp(near(o), near(o + n), c)
}
function surface() {
  const made = new Int32Array(W * H * D).fill(-1), P = [], I = [], corner = [0, 1, W, W + 1, W * H, W * H + 1, W * H + W, W * H + W + 1]
  for (let k = 0; k < D - 1; k++) for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const o = id(i, j, k)
    let n = 0, x = 0, y = 0, z = 0, m = 0
    for (let c = 0; c < 8; c++) if (V[o + corner[c]] > 0) m |= 1 << c
    if (m === 0 || m === 255) continue
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) {
      if (c & bit || !(m >> c & 1) === !(m >> (c | bit) & 1)) continue
      const p = V[o + corner[c]], q = V[o + corner[c | bit]], t = p / (p - q)
      x += (c & 1) + (bit === 1 ? t : 0); y += ((c >> 1) & 1) + (bit === 2 ? t : 0); z += (c >> 2) + (bit === 4 ? t : 0); n++
    }
    made[o] = P.length / 3
    P.push(BOX.x + (i + x / n) * CELL, BOX.y + (j + y / n) * CELL, BOX.z + (k + z / n) * CELL)
  }
  const quad = (a, b, c, d, flip) => (flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d))
  for (let k = 1; k < D - 1; k++) for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const o = id(i, j, k), s = V[o] > 0, X = 1, Y = W, Z = W * H
    if (s !== V[o + X] > 0) quad(made[o - Y - Z], made[o - Z], made[o], made[o - Y], !s)
    if (s !== V[o + Y] > 0) quad(made[o - X - Z], made[o - X], made[o], made[o - Z], !s)
    if (s !== V[o + Z] > 0) quad(made[o - X - Y], made[o - Y], made[o], made[o - X], !s)
  }
  return { pos: new Float32Array(P), idx: Uint32Array.from(I) }
}
/** The largest piece alone: the mountain, without the crumbs its roughening leaves. */
function whole({ pos, idx }) {
  const root = Int32Array.from({ length: pos.length / 3 }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }, n = new Map()
  for (let t = 0; t < idx.length; t += 3) { root[find(idx[t])] = find(idx[t + 1]); root[find(idx[t + 1])] = find(idx[t + 2]) }
  for (const i of idx) n.set(find(i), (n.get(find(i)) ?? 0) + 1)
  const most = [...n].sort((a, b) => b[1] - a[1])[0][0]
  return compact(pos, idx.filter((i) => find(i) === most))
}
let mesh = whole(surface())
say(`surface: ${mesh.idx.length / 3} triangles`)

// --- light: rays through the field
/** How far the ray from a point gets, up to `far`, and how narrowly (the least clearance per metre gone, 0 where it hits). */
function ray(x, y, z, dx, dy, dz, far) {
  let clear = 1
  for (let t = 0.5; t < far; ) {
    const d = -at(x + dx * t, y + dy * t, z + dz * t)
    if (d <= 0) return { t, clear: 0 }
    clear = Math.min(clear, d / t)
    if (y + dy * t > BOX.y + H * CELL - 2) break
    t += Math.max(0.5, 0.75 * Math.min(d, 9))
  }
  return { t: far, clear }
}
const DIRS = Array.from({ length: 40 }, (_, i) => { const y = 1 - (2 * i + 1) / 40, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)] })
/** [how open, how sunlit] a point with its normal is, 0 to 1. In the cave the light that comes off the lit floor and the walls counts as openness. */
function light(x, y, z, nx, ny, nz) {
  const px = x + nx * 0.9, py = y + ny * 0.9, pz = z + nz * 0.9
  let near = 0, sky = 0, sum = 0
  for (const [a, b, c] of DIRS) {
    const n = a * nx + b * ny + c * nz
    if (n <= 0.05) continue
    const { t } = ray(px, py, pz, a, b, c, 150)
    sum += n; near += n * Math.min(1, t / 14); if (t === 150) sky += n
  }
  const { clear } = ray(px, py, pz, ...SUN, 220)
  return [clamp(0.15 + 0.7 * (near / sum) ** 1.7 + 1.6 * (sky / sum), 0, 1), smoothstep(0, 0.05, clear)]
}

// --- the ground's maps
const R = 88, MAP = { x0: -R, z0: -R, w: 4 * R + 1, h: 4 * R + 1, res: 0.5 }, cells = MAP.w * MAP.h, plan = { ...MAP, y: new Float32Array(cells).fill(NaN) }, wall = new Float32Array(cells), pool = new Float32Array(cells), snow = new Float32Array(cells)
const GRASS = [[0.36, 0.52, 0.2], [0.5, 0.6, 0.25]], DIRT = [0.66, 0.56, 0.38], WHITE = [0.95, 0.97, 1], STONE = [[0.52, 0.54, 0.59], [0.4, 0.42, 0.49]] // src/v19/paint.js's, its snow country's rock lighter for the shade it stands in here
const mix = (a, b, t) => [0, 1, 2].map((q) => lerp(a[q], b[q], t))
/** How deep snow lies on the floor: over the fringe, in patches toward the middle, and none by the warm pools. */
const snowAt = (x, z, d, p) => smoothstep(0.42, 0.58, smoothstep(30, 5, d) + 0.42 * noise2(x / 11, z / 11, S + 200) + 0.16 * noise2(x / 3.6, z / 3.6, S + 201)) * smoothstep(0.8, 3.5, p)
const floor = Buffer.alloc(cells * 3), lit = Buffer.alloc(cells * 3)
for (let k = 0; k < cells; k++) {
  const i = k % MAP.w, j = Math.floor(k / MAP.w), x = MAP.x0 + i / 2, z = MAP.z0 + j / 2, y = floorY(x, z), gx = floorY(x + 0.5, z) - floorY(x - 0.5, z), gz = floorY(x, z + 0.5) - floorY(x, z - 0.5), l = Math.hypot(gx, 1, gz), d = inside(x, z), p = poolOff(x, z)
  if (d > -2) plan.y[k] = y
  wall[k] = d; pool[k] = p; snow[k] = snowAt(x, z, d, p)
  const worn = Math.max(smoothstep(1.1, 0.2, p + 0.6 * noise2(x / 2, z / 2, S + 203)), 0.7 * smoothstep(0.2, 0.55, noise2(x / 9, z / 9, S + 204)) * smoothstep(24, 6, d))
  const c = mix(mix(mix(...GRASS, clamp(0.5 + 0.8 * noise2(x / 14, z / 14, S + 205), 0, 1)), DIRT, worn), WHITE, snow[k])
  for (let q = 0; q < 3; q++) floor[k * 3 + q] = c[q] * 255
  if (d < -6) continue
  const [open, sun] = light(x, y, z, -gx / l, 1 / l, -gz / l)
  lit[k * 3] = open * 255; lit[k * 3 + 1] = sun * 255
}
for (const [name, rgb] of [['floor', floor], ['light', lit]]) {
  const ppm = `${OUT}${name}.ppm`
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${MAP.w} ${MAP.h}\n255\n`), rgb]))
  execFileSync('cwebp', ['-quiet', '-q', '90', ppm, '-o', `${OUT}${name}.webp`])
  rmSync(ppm)
}
const hw = Math.ceil(MAP.w / 2), hh = Math.ceil(MAP.h / 2), soil = new Uint8Array(4 * hw * hh)
for (let j = 0; j < hh; j++) for (let i = 0; i < hw; i++) { const s = snow[Math.min(MAP.h - 1, j * 2) * MAP.w + Math.min(MAP.w - 1, i * 2)]; const k = 2 * (j * hw + i); soil.set([s > 0.5 ? SNOW : FOREST, s > 0.5 ? FOREST : SNOW], k); soil.set([s * 255, 255 * Math.min(s, 1 - s)], 2 * hw * hh + k) } // the soils, then the snow and the other's share
write('soil.bin', deflateRawSync(soil, { level: 9 }))
say('maps')

// --- the mesh, simplified, shaded and cut
/** Whether a point of the surface is the mountain's outside: it sees much of the sky. */
function outer(x, y, z) {
  const e = 0.8, g = [at(x + e, y, z) - at(x - e, y, z), at(x, y + e, z) - at(x, y - e, z), at(x, y, z + e) - at(x, y, z - e)], l = Math.hypot(...g) || 1
  const [px, py, pz] = [x - (g[0] / l) * 2, y - (g[1] / l) * 2, z - (g[2] / l) * 2]
  let out = 0
  for (const [a, b, c] of DIRS) if (b > -0.2 && ray(px, py, pz, a, b, c, 110).t === 110) out++
  return out > 9
}
// The pools' banks lose nothing, or their waterlines turn to polygons.
const bank = () => Uint8Array.from({ length: mesh.pos.length / 3 }, (_, v) => { const [x, y, z] = mesh.pos.subarray(v * 3, v * 3 + 3); return +(Math.hypot(x, z) < 70 && Math.abs(y - floorY(x, z)) < 0.5 && Math.abs(poolOff(x, z)) < 0.7) })
mesh = decimate(mesh, 0.05, false, bank())
mesh = decimate(mesh, ERR, false, bank())
const kept = Uint8Array.from({ length: mesh.pos.length / 3 }, (_, v) => +!outer(mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]))
mesh = decimate(mesh, OUTER, false, kept)
say(`simplified: ${mesh.idx.length / 3} triangles`)
/** How much of the hollow's own light a wall takes, 0 to 1 and more: from the sky in the opening and off the sunlit floor, by which way it faces. The viewer lights shade by its height alone, which leaves crags flat, so this goes into the rock's colour. */
function glow(x, y, z, nx, ny, nz) {
  let sum = 0
  for (const [tx, ty, tz, reach, power] of LAMPS) {
    const dx = tx - x, dy = ty - y, dz = tz - z, l = Math.hypot(dx, dy, dz), n = (dx * nx + dy * ny + dz * nz) / l
    if (n > 0 && ray(x + nx * 0.9, y + ny * 0.9, z + nz * 0.9, dx / l, dy / l, dz / l, l - 4).clear > 0) sum += n * power * Math.min(1.4, (reach / l) ** 1.2)
  }
  return sum
}
const LAMPS = [[-16, 96, 19, 60, 0.45], [-26, 94, 12, 60, 0.3], [-6, 94, 26, 60, 0.3], [2, 27, -2, 55, 0.4], [12, 27, 8, 55, 0.25], [-8, 27, -12, 55, 0.25]] // x, y, z, the distance (m) it is that strong at, and how strong
const paint = (x, y, z, nx, ny, nz, out) => {
  const [open, sun] = light(x, y, z, nx, ny, nz), high = smoothstep(34, 46, y + 5 * noise2(x / 15, z / 15, S + 210)), outside = Math.hypot(x, z) > 92 || y > 100 ? 1 : 0
  const tone = mix(...STONE, clamp(0.5 + 0.9 * noise3(x / 23, y / 13, z / 23, S + 211), 0, 1)).map((c) => c * (0.9 + 0.2 * noise2(x / 5, z / 5, S + 212)))
  const c = mix(tone, WHITE, Math.max(high * smoothstep(0.55, 0.8, ny), outside * smoothstep(0.4, 0.62, ny) * smoothstep(6, 16, y)))
  const by = outside ? 1 : 0.62 + 0.75 * glow(x, y, z, nx, ny, nz)
  out.set([...c.map((v) => clamp(v * by, 0, 1)), 1, open, sun, 0, 0.5])
}
// The floor plan with room round it for the whole mountain: shade() reads a place past its side as one on the far side.
const WIDE = 192, wide = { x0: -WIDE, z0: -WIDE, w: 4 * WIDE + 1, h: 4 * WIDE + 1, res: 0.5, y: new Float32Array((4 * WIDE + 1) ** 2).fill(NaN) }
for (let j = 0; j < MAP.h; j++) wide.y.set(plan.y.subarray(j * MAP.w, (j + 1) * MAP.w), (j + 2 * (WIDE - R)) * wide.w + 2 * (WIDE - R))
const tiles = [], land = []
let bytes = 0
for (const t of cut(shade(mesh, ERR, wide), TILE, -192, -192)) {
  const { head, data } = pack(t, { l: 0, s: TILE }, paint)
  tiles.push({ t: head, data: new Uint8Array(data) })
}
edges(tiles)
const heads = tiles.map(({ t, data }) => { const out = { ...t, at: bytes }; land.push(data); bytes += data.length; return out })
write('land.bin', Buffer.concat(land))
say(`${heads.length} tiles, ${(bytes / 1024).toFixed(0)} KB, most ${Math.max(...heads.map((t) => t.ni / 3))} triangles in one`)

// --- water and what it reflects
const tris = [], water = []
for (const p of POOLS) {
  const from = tris.length, n = 48, rim = (i) => { const a = (i / n) * 2 * Math.PI, r = shore(p, a) * 1.18; return [p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r] }
  for (let i = 0; i < n; i++) tris.push(p.x, p.y, p.z, ...rim(i + 1), ...rim(i))
  water.push({ at: from * 4, n: tris.length - from, kind: 'lake' })
}
write('water.bin', Buffer.from(new Float32Array(tris).buffer))
write('trees.bin', Buffer.alloc(0))
// No seabed: an index of no tiles.
{ const head = Buffer.from(JSON.stringify({ levels: [{ size: TILE, err: ERR, near: 0 }], tiles: [] }).padEnd(128)), size = Buffer.alloc(4); size.writeUInt32LE(head.length); write('bed.bin', Buffer.concat([size, head])) }
write('graph.bin', Buffer.from(new Float32Array(8).buffer))
{
  const wide = 2 * (POOLS.length + 1), near = { W: wide, H: 2, D: 128 }, far = { W: wide, H: 2, D: 512 }, N = new Uint8Array(wide * 2 * 128 * 4), F = new Uint8Array(wide * 2 * 512 * 4)
  const POOLED = [0.13, 0.27, 0.3] // linear: the walls as warm, milky water gives them back
  const sheets = POOLS.map((p, i) => {
    const r = p.r * 1.5, box = { x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r }, g = { ...box, nx: 2, nz: 2, u0: 2 * (i + 1), v0: 0 }
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) for (let d = 0; d < 128; d++) {
      const [dx, dz] = diamondDir((d + 0.5) / 128), x = p.x + (a - 0.5) * p.r, z = p.z + (b - 0.5) * p.r
      let sine = 1
      for (let s = 0.02; s < 1; s += 0.02) { const c = Math.sqrt(1 - s * s); if (ray(x, p.y + 0.4, z, dx * c, s, dz * c, 150).t === 150) { sine = s; break } }
      const o = ((d * 2 + b) * wide + g.u0 + a) * 4
      const crag = 1 + 0.35 * noise2(dx * 4 + i * 9, dz * 4, S + 230)
      for (let q = 0; q < 3; q++) N[o + q] = Math.sqrt(clamp(POOLED[q] * crag, 0, 1)) * 255
      N[o + 3] = Math.sqrt(sine < 1 ? sine * 0.8 : 0.96) * 255 // a little more sky than there is, or the pools lie black
    }
    return { ...box, y0: p.y, y1: p.y, near: gridTransform(g, wide, 2), far: gridTransform(g, wide, 2) }
  })
  const sea = gridTransform({ x0: -2400, x1: 2400, nx: 2, u0: 0, z0: -2400, z1: 2400, nz: 2, v0: 0 }, wide, 2)
  write('skyline.bin', await packSkyline({ near, far, sea: { near: sea, far: sea }, sheets }, N, F))
}
const index = { seed: 1, sectors: [0], sun: SUN, start: [START[0], floorY(...START), START[1]], map: MAP, levels: [{ size: TILE, err: ERR, near: 0 }], tiles: heads, far: [], water, built: [] }
write('index.json', JSON.stringify(index))
say('water')

// --- foliage: scatter.js's, thinned toward the middle to leave a village room
const { treeShapes } = await import('./lib/content-placement.mjs')
const sizes = treeSizes(await treeShapes()), of = (a, x, z) => a[Math.round((z - MAP.z0) * 2) * MAP.w + Math.round((x - MAP.x0) * 2)], within = (x, z) => Math.abs(x) < R - 1 && Math.abs(z) < R - 1 && of(wall, x, z) > 0.5
const ground = { x0: -R, x1: R, z0: -R, z1: R, seed: 1, height: (x, z) => (Math.abs(x) < R && Math.abs(z) < R && of(wall, x, z) > -2 ? floorY(x, z) : NaN), shore: () => null, wayFrom: () => 99, at: (x, z) => (within(x, z) ? { biome: of(snow, x, z) > 0.5 ? SNOW : FOREST, way: 99, edge: of(wall, x, z), pool: of(pool, x, z), water: of(pool, x, z) < 1 ? floorY(x, z) + 9 : -Infinity, room: [x, z] } : null) }
const roomy = (o) => Math.hypot(o.x - START[0], o.z - START[1]) > 11 && hash2(Math.round(o.x * 100), Math.round(o.z * 100), S + 220) / 4294967296 < (o.id === 'boulder' ? 0.5 : lerp(0.05, 0.8, smoothstep(34, 8, of(wall, o.x, o.z))))
const { trees, boulders } = standing(candidates(ground, within, { peak: () => 0, palms: [], picks: BIOME_TREES, scales: TREE_SCALE, sizes }).filter(roomy)), stamp = stampOf(index)
write('content.bin', encodePlaced([{ name: 'hollow', stamp, items: [...trees, ...boulders] }]))
const mw = R + 1, mask = new Uint8Array(4 * mw * mw)
for (let j = 0; j < mw; j++) for (let i = 0; i < mw; i++) {
  const x = -R + i * MASK.res, z = -R + j * MASK.res, k = j * mw + i, metres = (v) => clamp(v, 0, MASK.far) * MASK.unit
  mask[k] = of(wall, x, z) > 0 ? (of(snow, x, z) > 0.5 ? SNOW : FOREST) : NOWHERE
  mask[mw * mw + k] = metres(99); mask[2 * mw * mw + k] = metres(of(wall, x, z)); mask[3 * mw * mw + k] = metres(of(pool, x, z))
}
write('cover.bin', encodeCover([{ name: 'hollow', stamp, x0: -R, z0: -R, w: mw, h: mw, bytes: deflateRawSync(mask, { level: 9 }) }]))
say(`${trees.length} trees, ${boulders.length} boulders`)
