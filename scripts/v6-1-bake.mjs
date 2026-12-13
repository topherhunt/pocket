// Bake a window of the v6 island to mesh tiles: node scripts/v6-1-bake.mjs <name> <centre x> <centre z> <size m> [res m = 1] [seed = 1]
// Writes public/world-v6-1/<name>/index.json, lakes.bin, trees.bin and one .bin per 64-cell tile (layout: readTile in src/v6-1/view.js).
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { makePlan, KIND } from '../src/v6-1/plan.js'
import { makeField } from '../src/v6-1/field.js'
import { meshChunk } from '../src/v6-1/nets.js'
import { paintVerts, SUN } from '../src/v6-1/paint.js'
import { HALF } from '../src/v6-1/world.js'
import { noise2, hash2, smoothstep } from '../src/v6-1/noise.js'

const [name, cx, cz, size, res = 1, seed = 1] = process.argv.slice(2).map((v, i) => (i ? Number(v) : v))
if (!name || !Number.isFinite(size)) throw new Error('usage: node scripts/v6-1-bake.mjs <name> <centre x> <centre z> <size m> [res] [seed]')
const N = 64, tile = N * res, tiles = Math.max(1, Math.round(size / tile)), PAD = Math.ceil(100 / res)
const bx = Math.round((cx - (tiles * tile) / 2) / res) * res, bz = Math.round((cz - (tiles * tile) / 2) / res) * res
const dir = `public/world-v6-1/${name}`
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })

let t = Date.now()
const lap = (what) => { console.log(`${what}: ${((Date.now() - t) / 1000).toFixed(1)} s, rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`); t = Date.now() }
const plan = makePlan(seed)
const R = plan.rasterize({ x0: bx - PAD * res, z0: bz - PAD * res, nx: tiles * N + 2 * PAD + 1, nz: tiles * N + 2 * PAD + 1, res })
lap('plan + raster')
const F = makeField(plan, R)
lap(`field, ${F.roofs.length} roofed stretches of trail`)

const out = [], total = { verts: 0, tris: 0 }
for (let tj = 0; tj < tiles; tj++) for (let ti = 0; ti < tiles; ti++) {
  const x = bx + ti * tile, z = bz + tj * tile
  if (Math.abs(x + tile / 2) > HALF + tile || Math.abs(z + tile / 2) > HALF + tile) continue
  const m = meshChunk(F, PAD + ti * N, PAD + tj * N, N)
  if (!m) continue
  const nv = m.pos.length / 3, col = new Uint8Array(nv * 4), aux = new Uint8Array(nv * 4), nor = new Int8Array(nv * 4)
  paintVerts(F, m.pos, m.nor, col, aux)
  let ymin = Infinity, ymax = -Infinity
  for (let v = 0; v < nv; v++) {
    nor[v * 4] = m.nor[v * 3] * 127; nor[v * 4 + 1] = m.nor[v * 3 + 1] * 127; nor[v * 4 + 2] = m.nor[v * 3 + 2] * 127
    ymin = Math.min(ymin, m.pos[v * 3 + 1]); ymax = Math.max(ymax, m.pos[v * 3 + 1])
  }
  if (ymax < -1.5) continue // open sea bed
  const file = `t${ti}_${tj}.bin`, head = new Uint32Array([nv, m.idx.length])
  writeFileSync(`${dir}/${file}`, Buffer.concat([head, m.pos, nor, col, aux, m.idx].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))))
  out.push({ file, x, z, size: tile, ymin, ymax, verts: nv, tris: m.idx.length / 3 })
  total.verts += nv; total.tris += m.idx.length / 3
}
lap(`mesh + paint, ${out.length} tiles, ${(total.verts / 1e6).toFixed(2)} M verts, ${(total.tris / 1e6).toFixed(2)} M tris`)

// Lake surfaces: one quad per 4 m block holding lake water, at the lake's level.
const lakes = [], step = Math.max(1, Math.round(4 / res))
for (let j = PAD; j < R.nz - PAD; j += step) for (let i = PAD; i < R.nx - PAD; i += step) {
  let level = NaN
  for (let dj = -1; dj <= step && Number.isNaN(level); dj++) for (let di = -1; di <= step; di++) {
    const l = R.label[(j + dj) * R.nx + i + di]
    if (l >= 2 && plan.rooms[l - 2].kind === KIND.LAKE) { level = plan.rooms[l - 2].level; break }
  }
  if (Number.isNaN(level)) continue
  const x = R.x0 + i * res, z = R.z0 + j * res, w = step * res
  lakes.push(x, level, z, x, level, z + w, x + w, level, z + w, x, level, z, x + w, level, z + w, x + w, level, z)
}
writeFileSync(`${dir}/lakes.bin`, Buffer.from(new Float32Array(lakes).buffer))

// Trees: x, y, z, height, biome per tree, on a jittered grid thinned by a clump noise. Room floors get a sparse scatter and stay open; the rock above them carries the forest.
const SPACING = [9, 22, 6.5, 7, 8.5, 14], trees = [], S = plan.S
const inWindow = (i, j) => i >= PAD && j >= PAD && i < R.nx - PAD && j < R.nz - PAD
for (let b = 0; b < SPACING.length; b++) {
  const sp = SPACING[b]
  for (let gz = Math.floor(bz / sp); gz * sp < bz + tiles * tile; gz++) for (let gx = Math.floor(bx / sp); gx * sp < bx + tiles * tile; gx++) {
    const x = (gx + hash2(gx, gz, S + 400 + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + 410 + b) / 4294967296) * sp
    const i = Math.round((x - R.x0) / res), j = Math.round((z - R.z0) / res), k = j * R.nx + i
    if (!inWindow(i, j) || R.biome[k] !== b || Math.abs(F.sg[k]) < 6) continue
    const up = F.sg[k] < 0, h = up ? F.hi : F.lo, lab = (up ? F.labHi : F.labLo)[k], kind = lab < 2 ? lab : plan.rooms[lab - 2].kind
    if ((kind !== KIND.ROOM && kind !== KIND.ROCK) || h[k] < 2.2) continue
    const d = Math.max(1, Math.round(2 / res)), slope = Math.hypot(h[k + d] - h[k - d], h[k + d * R.nx] - h[k - d * R.nx]) / (2 * d * res)
    const clump = noise2(x / 85, z / 85, S + 420) + 0.5 * noise2(x / 27, z / 27, S + 421), keep = hash2(gx, gz, S + 430) / 4294967296
    if (slope > 0.9 || keep > (kind === KIND.ROOM ? 0.35 : 0.95) * smoothstep(-0.45, 0.25, clump) * (1 - smoothstep(0.6, 0.9, slope))) continue
    trees.push(x, h[k] - 0.3, z, [8, 3.5, 11, 9, 8, 7][b] * (0.7 + 0.7 * (hash2(gx, gz, S + 440) / 4294967296)), b)
  }
}
writeFileSync(`${dir}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))

// Rooms: the plan's list, and for each room with floor in this window the standpoint furthest from its edge.
const rooms = plan.rooms.filter((r) => r.kind === KIND.ROOM && r.cells.length).map((r) => ({ id: r.id, biome: r.biome, x: Math.round(r.cx), z: Math.round(r.cz), y: Math.round(r.e) }))
const best = new Map()
for (let j = PAD; j < R.nz - PAD; j++) for (let i = PAD; i < R.nx - PAD; i++) {
  const k = j * R.nx + i, l = R.label[k]
  if (l < 2 || plan.rooms[l - 2].kind !== KIND.ROOM || R.b[k] < 8 || (best.has(l) && best.get(l).open >= R.b[k])) continue
  best.set(l, { id: l - 2, biome: plan.rooms[l - 2].biome, x: R.x0 + i * res, z: R.z0 + j * res, y: Math.round(R.F1[k]), open: Math.round(R.b[k]) })
}
// Bridge ends stand on the built ground, or just over the water where that lies outside the window.
const foot = ([x, z], level) => {
  const i = Math.round((x - R.x0) / res), j = Math.round((z - R.z0) / res)
  return [x, Math.max(level + 0.6, i < 0 || j < 0 || i >= R.nx || j >= R.nz ? 0 : R.F1[j * R.nx + i]), z]
}
const bridges = plan.bridges.map((b) => ({ a: foot(b.a, b.level), b: foot(b.b, b.level) }))
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, res, rect: { x: bx, z: bz, size: tiles * tile }, sun: SUN, tiles: out, lakeVerts: lakes.length / 3, trees: trees.length / 5, bridges, roofs: F.roofs, rooms, views: [...best.values()], start: { x: plan.start.cx, z: plan.start.cz, y: plan.start.e } }))
lap(`lakes, ${trees.length / 5} trees, index`)
