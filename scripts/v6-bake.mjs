// Bake the v6 island's coarse tiles, trees and index: node scripts/v6-bake.mjs [name = island] [seed = 1]
// Writes public/world-v6/<name>/. The viewer (src/v6/view.js) draws these tiles far off and builds finer ones itself, from the same plan.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { makePlan, makeColumn } from '../src/v6/plan.js'
import { buildTile } from '../src/v6/tile.js'
import { SUN } from '../src/v6/paint.js'
import { HALF, SWAMP, SWAMP_WATER } from '../src/v6/world.js'
import { noise2, hash2, smoothstep } from '../src/v6/noise.js'

const [name = 'island', seedArg = '1'] = process.argv.slice(2), seed = Number(seedArg)
const SIZE = 256, RES = 4, dir = `public/world-v6/${name}`
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })

let t = Date.now()
const lap = (what) => { console.log(`${what}: ${((Date.now() - t) / 1000).toFixed(1)} s, rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`); t = Date.now() }
const plan = makePlan(seed)
lap(`plan, ${plan.stats.rooms} rooms`)

const tiles = [], edge = Math.ceil(HALF / SIZE) * SIZE
let tris = 0
for (let z = -edge; z < edge; z += SIZE) for (let x = -edge; x < edge; x += SIZE) {
  const tile = buildTile(plan, x, z, SIZE, RES)
  if (!tile) continue
  const file = `t${x}_${z}.bin`
  writeFileSync(`${dir}/${file}`, Buffer.from(tile.buf))
  tiles.push({ file, x, z, ymin: tile.ymin, ymax: tile.ymax })
  tris += tile.tris
}
lap(`${tiles.length} tiles, ${(tris / 1e6).toFixed(2)} M triangles`)

// Trees and boulders are decoration: x, y, z, height, kind each (kind = biome for a tree, 8 + biome for a boulder), on jittered grids thinned by a clump noise. Trees keep clear of ledges and water, boulders of the crossings.
const SPACING = [6.5, 24, 5, 48, 8, 11], TALL = [8, 3.5, 11, 4, 8, 7], ROCKS = [15, 9, 17, 24, 0, 10], trees = [], S = plan.S, C = makeColumn(), rB = plan.rooms.biome
for (let b = 0; b < SPACING.length; b++) {
  const sp = SPACING[b], g = Math.ceil(HALF / sp)
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const x = (gx + hash2(gx, gz, S + 400 + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + 410 + b) / 4294967296) * sp
    const clump = noise2(x / 85, z / 85, S + 420) + 0.5 * noise2(x / 27, z / 27, S + 421)
    if (hash2(gx, gz, S + 430) / 4294967296 > 0.62 * smoothstep(-0.45, 0.25, clump)) continue
    plan.column(x, z, C)
    if (C.r[0] < 0 || rB[C.r[0]] !== b || C.f[0] < (b === SWAMP ? SWAMP_WATER + 0.15 : 2.2)) continue
    let ledge = false
    for (let i = 1; i < C.n; i++) if (C.u[i] < 2 && Math.abs(C.f[i] - C.f[0]) > 0.8) ledge = true
    if (ledge) continue
    trees.push(x, C.f[0] - 0.3, z, TALL[b] * (0.7 + 0.7 * (hash2(gx, gz, S + 440) / 4294967296)), b)
  }
}
const gated = new Set(), cell = (x, z) => Math.floor(x / 5) * 4096 + Math.floor(z / 5)
for (const L of plan.links) for (const [x, z] of [[L.ax, L.az], [L.bx, L.bz]]) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) gated.add(cell(x + i * 5, z + j * 5))
let boulders = 0
for (let b = 0; b < ROCKS.length; b++) {
  const sp = ROCKS[b], g = sp ? Math.ceil(HALF / sp) : 0
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const x = (gx + hash2(gx, gz, S + 450 + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + 460 + b) / 4294967296) * sp
    if (hash2(gx, gz, S + 470) / 4294967296 > 0.75 * smoothstep(-0.3, 0.35, noise2(x / 60, z / 60, S + 422) + 0.6 * noise2(x / 19, z / 19, S + 423)) || gated.has(cell(x, z))) continue
    plan.column(x, z, C)
    if (C.r[0] < 0 || rB[C.r[0]] !== b || C.f[0] < 1.6 || C.wet > 0) continue
    const size = 0.7 + 2.6 * (hash2(gx, gz, S + 480) / 4294967296) ** 2.5
    trees.push(x, C.f[0] - 0.22 * size, z, size, 8 + b); boulders++
  }
}
writeFileSync(`${dir}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))

const bridges = plan.bridges.map((b) => ({ a: [b.ax, b.ay, b.az], b: [b.bx, b.by, b.bz] }))
const start = { x: plan.start.x, y: plan.floorAt(plan.start.x, plan.start.z), z: plan.start.z }
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, sig: plan.sig, sun: SUN, size: SIZE, res: RES, tiles, trees: trees.length / 5, boulders, bridges, start, stats: plan.stats }))
lap(`${trees.length / 5} trees, ${bridges.length} bridges, index`)
