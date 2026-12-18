// Bake the v15 island's coarse tiles, trees and index: node scripts/v15-bake.mjs [name = island] [seed = 1] [layer = joined] [floor scan cache]
// The slabs layer (layer 4) reads its ground as built and runs the repair stage on it (scripts/v15-repair.mjs), so the tiles carry its plains, necks and ramps (plan.fills) and the index its ladders; the index keeps what the repair did. The joined layer (layer 5: the same plan with refined faces, field.js) takes that repair from public/world-v15/slabs/ rather than finding its own, so both walk alike, and fails if its graph differs. Writes public/world-v15/<name>/. The viewer (src/v15/view.js) draws these tiles far off and builds finer ones itself, from the same plan.
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { makePlan, makeColumn } from '../src/v15/plan.js'
import { makeWorld, HALF, SWAMP, LAYERS } from '../src/v15/world.js'
import { buildTile } from '../src/v15/tile.js'
import { SUN } from '../src/v15/paint.js'
import { noise2, hash2, smoothstep } from '../src/v15/noise.js'
import { makeGround, planLinks } from './v15-ground.mjs'
import { settle, keepRepair, applyRepair } from './v15-repair.mjs'
import { planLadder, drawn } from './v15-ladder.mjs'
import { graphOf, boundsOf, builtOf, tell, slidesOf } from './v15-graph.mjs'

const [name = 'island', seedArg = '1', layer = 'joined', cache = null] = process.argv.slice(2), seed = Number(seedArg)
if (!LAYERS.includes(layer)) throw new Error(`layer must be one of ${LAYERS.join(', ')}`)
const SIZE = 256, RES = 4, dir = `public/world-v15/${name}`
const slabs = layer === 'joined' ? JSON.parse(readFileSync('public/world-v15/slabs/index.json', 'utf8')) : null
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })

let t = Date.now()
const lap = (what) => { console.log(`${what}: ${((Date.now() - t) / 1000).toFixed(1)} s, rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`); t = Date.now() }
const world = makeWorld(seed), plan = makePlan(seed, { layer, world })
lap(`plan, ${plan.stats.rooms} rooms`)
if (slabs && slabs.sig !== plan.sig) throw new Error(`joined plan ${plan.sig} is not the slabs bake's ${slabs.sig}: bake slabs again first`)
const fills0 = plan.fills.length, bridges0 = [...plan.bridges]
let fixed = slabs ? applyRepair(plan, slabs.repair) : { ramps: [], left: [], faults: [], boxes: plan.boxes }
const G = layer === 'slabs' || layer === 'joined' ? makeGround(plan, 1, cache) : null
if (G && !slabs) fixed = settle(G, plan)
// The flood that finds what is reached crosses ladders, bridges and tunnels only as links joined on this ground: the kept repair must be joined afresh.
else if (G) planLinks(G, plan)
if (G) lap(`ground${slabs ? '' : ' and repair'}: ${plan.plains.length} plains, ${plan.necks.length} necks, ${fixed.ramps.length} ramps, ${fixed.left.length} left, ${fixed.faults.length} faults`)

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

// Trees and boulders are decoration: x, y, z, height, kind each (kind = biome for a tree, 8 + biome for a boulder), on jittered grids thinned by a clump noise. Trees keep off steep ground, ledges, water and the paths, boulders off the crossings and paths, and both off everything built.
const built = new Map(), bkey = (x, z) => Math.floor(x / 64) * 4096 + Math.floor(z / 64)
for (const B of fixed.boxes) { const r = B.hl + B.hw; for (let x = B.cx - r; x <= B.cx + r + 64; x += 64) for (let z = B.cz - r; z <= B.cz + r + 64; z += 64) { const k = bkey(x, z); if (!built.has(k)) built.set(k, []); built.get(k).push(B) } }
const onBuilt = (x, z) => (built.get(bkey(x, z)) ?? []).some((B) => { const dx = x - B.cx, dz = z - B.cz; return Math.abs(dx * B.ux + dz * B.uz) < B.hl + 1 && Math.abs(dx * B.uz - dz * B.ux) < B.hw + 1 })
const SPACING = [6.5, 24, 5, 48, 8, 11], TALL = [8, 3.5, 11, 4, 8, 7], ROCKS = [15, 9, 17, 24, 0, 10], trees = [], S = plan.S, C = makeColumn(), rB = plan.rooms.biome
for (let b = 0; b < SPACING.length; b++) {
  const sp = SPACING[b], g = Math.ceil(HALF / sp)
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const x = (gx + hash2(gx, gz, S + 400 + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + 410 + b) / 4294967296) * sp
    const clump = noise2(x / 85, z / 85, S + 420) + 0.5 * noise2(x / 27, z / 27, S + 421)
    if (hash2(gx, gz, S + 430) / 4294967296 > 0.62 * smoothstep(-0.45, 0.25, clump)) continue
    plan.column(x, z, C)
    const r = C.r[0]
    if (r < 0 || rB[r] !== b || C.f[0] < (b === SWAMP ? world.waterAt(x, z) - 0.75 : 2.2) || onBuilt(x, z)) continue
    let ledge = false
    for (let i = 1; i < C.n; i++) if (C.u[i] < 2 && Math.abs(C.f[i] - C.f[0]) > 0.8) ledge = true
    if (ledge || Math.hypot(plan.floorAt(x + 2, z) - C.f[0], plan.floorAt(x, z + 2) - C.f[0]) >= 1.1) continue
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
    if (C.r[0] < 0 || rB[C.r[0]] !== b || C.f[0] < 1.6 || C.wet > 0 || onBuilt(x, z)) continue
    const size = 0.7 + 2.6 * (hash2(gx, gz, S + 480) / 4294967296) ** 2.5
    trees.push(x, C.f[0] - 0.22 * size, z, size, 8 + b); boulders++
  }
}
writeFileSync(`${dir}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))

const ends = (b) => ({ a: [b.ax, b.ay, b.az], b: [b.bx, b.by, b.bz] })
const bridges = [...plan.bridges.map((b) => ({ kind: b.kind, w: b.w, low: b.low, water: b.water, sag: b.sag, ...ends(b) }))], arches = plan.arches.map(ends), tunnels = plan.tunnels.map(ends)
const ladders = plan.ladders.filter((L) => !L.off).map((L) => drawn(planLadder(plan, L)))
// The overlay (graph.bin): the graph routed over the ground as built on the slabs and joined bakes, the sector boundaries alone on any other layer past the macro.
let graph = [0, 0], shape = null
if (G) {
  const { state } = G.classify(), { data, report } = graphOf(plan, G, state, builtOf(plan, (L) => drawn(planLadder(plan, L))), slidesOf(G, plan, state).map((s) => s.line))
  writeFileSync(`${dir}/graph.bin`, Buffer.from(data.buffer)); graph = data
  console.log(tell(report).lines.join('\n'))
  shape = { nodes: report.rooms, ways: report.ways, shut: report.shut.length, off: report.offAt.reduce((s, o) => s + o.cells, 0), tight: report.tight.length }
  if (slabs) {
    const moved = Object.keys(shape).filter((k) => k !== 'tight' && Math.abs(shape[k] - slabs.shape[k]) > Math.max(2, 0.01 * slabs.shape[k]))
    console.log(`graph against the slabs bake: ${Object.keys(shape).map((k) => `${k} ${slabs.shape[k]} -> ${shape[k]}`).join(', ')}`)
    if (moved.length) console.log(`  FAIL: layer 5 moved the graph (${moved.join(', ')})`)
  }
} else if (layer !== 'macro') {
  const bounds = boundsOf(plan)
  graph = new Float32Array(4 + bounds.length); graph[2] = bounds.length / 6; graph.set(bounds, 4)
  writeFileSync(`${dir}/graph.bin`, Buffer.from(graph.buffer))
}
const start = { x: plan.start.x, y: plan.floorAt(plan.start.x, plan.start.z), z: plan.start.z }
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, layer, sig: plan.sig, sun: SUN, size: SIZE, res: RES, tiles, trees: trees.length / 5, boulders, bridges, arches, tunnels, ladders, necks: plan.necks, plains: plan.plains, fills: plan.fills, start, stats: plan.stats, shape, repair: layer === 'slabs' ? keepRepair(plan, fixed, fills0, bridges0) : null }))
lap(`${trees.length / 5} trees, ${bridges.length} bridges, ${arches.length} arches, ${tunnels.length} tunnels, ${ladders.length} ladders, ${graph[0]} room centres and ${graph[1]} way segments, index`)
