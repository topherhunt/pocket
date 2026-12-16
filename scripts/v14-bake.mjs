// Bake the v14 island's coarse tiles, trees and index: node scripts/v14-bake.mjs [name = island] [seed = 1] [layer = rooms]
// The rooms and joined layers first analyse the coast layer's land into rooms and paths (src/v14/sculpt.js) and write it as sculpt.bin, which the plan reads as its ground; joined adds nothing past rooms yet. Writes public/world-v14/<name>/. The viewer (src/v14/view.js) draws these tiles far off and builds finer ones itself, from the same plan.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { makePlan, makeColumn } from '../src/v14/plan.js'
import { makeWorld, HALF, SWAMP, LAYERS } from '../src/v14/world.js'
import { buildTile } from '../src/v14/tile.js'
import { SUN } from '../src/v14/paint.js'
import { buildSculpt, makeSculpt } from '../src/v14/sculpt.js'
import { noise2, hash2, smoothstep } from '../src/v14/noise.js'
import { boundsOf } from './v13-graph.mjs'

const [name = 'island', seedArg = '1', layer = 'rooms'] = process.argv.slice(2), seed = Number(seedArg)
if (!LAYERS.includes(layer)) throw new Error(`layer must be one of ${LAYERS.join(', ')}`)
const SIZE = 256, RES = 4, dir = `public/world-v14/${name}`
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })

let t = Date.now()
const lap = (what) => { console.log(`${what}: ${((Date.now() - t) / 1000).toFixed(1)} s, rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`); t = Date.now() }
const world = makeWorld(seed), sculpted = layer === 'rooms' || layer === 'joined'
lap('world')
const sc = sculpted ? buildSculpt(world, (what) => lap(`sculpt: ${what}`)) : null
if (sc) writeFileSync(`${dir}/sculpt.bin`, Buffer.from(sc.buf))
const plan = makePlan(seed, { layer, world, sculpt: sc?.buf ?? null })
lap('plan')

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

// Trees and boulders are decoration: x, y, z, height, kind each (kind = biome for a tree, 8 + biome for a boulder), on jittered grids thinned by a clump noise. Trees keep off steep ground and water, and both off the paths.
const SPACING = [6.5, 24, 5, 48, 8, 11], TALL = [8, 3.5, 11, 4, 8, 7], ROCKS = [15, 9, 17, 24, 0, 10], trees = [], S = plan.S, C = makeColumn(), rB = plan.rooms.biome
for (let b = 0; b < SPACING.length; b++) {
  const sp = SPACING[b], g = Math.ceil(HALF / sp)
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const x = (gx + hash2(gx, gz, S + 400 + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + 410 + b) / 4294967296) * sp
    const clump = noise2(x / 85, z / 85, S + 420) + 0.5 * noise2(x / 27, z / 27, S + 421)
    if (hash2(gx, gz, S + 430) / 4294967296 > 0.62 * smoothstep(-0.45, 0.25, clump)) continue
    plan.column(x, z, C)
    const r = C.r[0]
    if (r < 0 || rB[r] !== b || C.f[0] < (b === SWAMP ? world.waterAt(x, z) - 0.75 : 2.2) || plan.pathEdge(x, z) < 1.5) continue
    if (Math.hypot(plan.floorAt(x + 2, z) - C.f[0], plan.floorAt(x, z + 2) - C.f[0]) >= 1.1) continue
    trees.push(x, C.f[0] - 0.3, z, TALL[b] * (0.7 + 0.7 * (hash2(gx, gz, S + 440) / 4294967296)), b)
  }
}
let boulders = 0
for (let b = 0; b < ROCKS.length; b++) {
  const sp = ROCKS[b], g = sp ? Math.ceil(HALF / sp) : 0
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const x = (gx + hash2(gx, gz, S + 450 + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + 460 + b) / 4294967296) * sp
    if (hash2(gx, gz, S + 470) / 4294967296 > 0.75 * smoothstep(-0.3, 0.35, noise2(x / 60, z / 60, S + 422) + 0.6 * noise2(x / 19, z / 19, S + 423))) continue
    plan.column(x, z, C)
    if (C.r[0] < 0 || rB[C.r[0]] !== b || C.f[0] < 1.6 || C.wet > 0 || plan.pathEdge(x, z) < 0.5) continue
    const size = 0.7 + 2.6 * (hash2(gx, gz, S + 480) / 4294967296) ** 2.5
    trees.push(x, C.f[0] - 0.22 * size, z, size, 8 + b); boulders++
  }
}
writeFileSync(`${dir}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))

// The overlay (graph.bin): a disc at each room's centre and the paths as its ways, over the sector boundaries.
let graph = [0, 0]
if (layer !== 'macro') {
  const discs = [], ways = []
  if (sc) {
    const { lines: { P, starts }, centres } = makeSculpt(world, sc.buf)
    for (let r = 0; r < centres.length; r += 2) discs.push(centres[r], plan.floorAt(centres[r], centres[r + 1]), centres[r + 1], 0, 0)
    for (let p = 0; p < starts.length - 1; p++) for (let q = starts[p]; q < starts[p + 1] - 1; q++) ways.push(P[q * 4], P[q * 4 + 2] + 0.3, P[q * 4 + 1], P[q * 4 + 4], P[q * 4 + 6] + 0.3, P[q * 4 + 5])
  }
  const bounds = boundsOf(plan)
  graph = new Float32Array(4 + discs.length + ways.length + bounds.length); graph[0] = discs.length / 5; graph[1] = ways.length / 6; graph[2] = bounds.length / 6; graph.set(discs, 4); graph.set(ways, 4 + discs.length); graph.set(bounds, 4 + discs.length + ways.length)
  writeFileSync(`${dir}/graph.bin`, Buffer.from(graph.buffer))
}
const start = { x: plan.start.x, y: plan.floorAt(plan.start.x, plan.start.z), z: plan.start.z }
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, layer, sig: plan.sig, sun: SUN, size: SIZE, res: RES, tiles, trees: trees.length / 5, boulders, bridges: [], arches: [], tunnels: [], ladders: [], necks: [], plains: [], start, stats: plan.stats, sculpt: sc?.stats ?? null }))
lap(`${trees.length / 5} trees, ${graph[1]} path segments, index`)
