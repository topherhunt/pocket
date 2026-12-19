// Bake the v16 island's coarse tiles, trees and index: node scripts/v16-bake.mjs [name = island] [seed = 1] [layer = joined] [floor scan cache] [--resume]
// The slabs layer (layer 4) and the joined layer (layer 5: the same plan with refined faces, field.js) read their ground as built, move its ledges out of the forbidden bands (scripts/v16-ledges.mjs; the joined bake starts from the slabs bake's dents and writes its own) and draw the plan's graph over it (scripts/v16-graph.mjs). The joined bake fails if its graph differs from the slabs bake's. Writes public/world-v16/<name>/, built beside it as <name>.part and swapped in whole; the ledge rounds save their dents there as they go, and --resume goes on from the last one saved. The viewer (src/v16/view.js) draws these tiles far off and builds finer ones itself, from the same plan.
import { mkdirSync, writeFileSync, readFileSync, rmSync, renameSync } from 'node:fs'
import { makePlan, makeColumn } from '../src/v16/plan.js'
import { makeWorld, HALF, SWAMP, LAYERS } from '../src/v16/world.js'
import { buildTile } from '../src/v16/tile.js'
import { SUN } from '../src/v16/paint.js'
import { noise2, hash2, smoothstep } from '../src/v16/noise.js'
import { makeGround, planLinks } from './v16-ground.mjs'
import { legalize, heal } from './v16-ledges.mjs'
import { planLadder, drawn } from './v16-ladder.mjs'
import { graphOf, boundsOf, builtOf, tell } from './v16-graph.mjs'

const [name = 'island', seedArg = '1', layer = 'joined', cache = null] = process.argv.slice(2).filter((a) => a !== '--resume'), seed = Number(seedArg), resume = process.argv.includes('--resume')
if (!LAYERS.includes(layer)) throw new Error(`layer must be one of ${LAYERS.join(', ')}`)
const SIZE = 256, RES = 4, done = `public/world-v16/${name}`, dir = `${done}.part`
const slabs = layer === 'joined' ? JSON.parse(readFileSync('public/world-v16/slabs/index.json', 'utf8')) : null, prior = slabs ? new Float32Array(readFileSync('public/world-v16/slabs/dents.bin').buffer.slice(0)) : null
const saved = resume ? JSON.parse(readFileSync(`${dir}/round.json`, 'utf8')) : null, begin = saved ? new Float32Array(readFileSync(`${dir}/${saved.file}`).buffer.slice(0)) : prior
if (!resume) { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }) }

let t = Date.now()
const lap = (what) => { console.log(`${what}: ${((Date.now() - t) / 1000).toFixed(1)} s, rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`); t = Date.now() }
const world = makeWorld(seed), plan = makePlan(seed, { layer, world, dents: begin })
lap(`plan, ${plan.stats.rooms} rooms`)
if (slabs && slabs.sig !== plan.sig) throw new Error(`joined plan ${plan.sig} is not the slabs bake's ${slabs.sig}: bake slabs again first`)
if (saved && saved.sig !== plan.sig) throw new Error(`the saved round is of plan ${saved.sig}, not ${plan.sig}: bake without --resume`)
const G = layer === 'slabs' || layer === 'joined' ? makeGround(plan, 1, cache) : null
// The graph over the ground as built.
const graphed = () => graphOf(plan, G, G.classify().state, builtOf(plan, (L) => drawn(planLadder(plan, L))))
// The flood crosses ladders, bridges and tunnels only as links joined on this ground; a ladder with an end on no ground is not drawn.
if (G) {
  const { dents: level, kept } = legalize(plan, G, { start: begin, from: saved ? saved.next : 0, links: () => planLinks(G, plan), save: (next, a) => {
    const file = `dents-${next % 2}.bin` // two files in turn, so one whole round always stands behind round.json
    writeFileSync(`${dir}/${file}`, Buffer.from(a.buffer)); writeFileSync(`${dir}/round.tmp`, JSON.stringify({ next, file, sig: plan.sig })); renameSync(`${dir}/round.tmp`, `${dir}/round.json`)
  } })
  lap(`ledges kept: ${kept}; ${level.length / 6} dents`)
  planLinks(G, plan, true)
  const { dents } = heal(plan, G, level, { graph: () => graphed().report, links: () => planLinks(G, plan, true) })
  writeFileSync(`${dir}/dents.bin`, Buffer.from(dents.buffer))
  lap(`healed; ${dents.length / 6} dents`)
}
if (G) { const { faults } = planLinks(G, plan, true); lap(`ground: ${faults.length} built ends on no ground, ${plan.ladders.filter((L) => L.off).length} ladders off`) }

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
for (const B of plan.boxes) { const r = B.hl + B.hw; for (let x = B.cx - r; x <= B.cx + r + 64; x += 64) for (let z = B.cz - r; z <= B.cz + r + 64; z += 64) { const k = bkey(x, z); if (!built.has(k)) built.set(k, []); built.get(k).push(B) } }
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
let graph = [0, 0, 0], shape = null
if (G) {
  const { data, report } = graphed()
  writeFileSync(`${dir}/graph.bin`, Buffer.from(data.buffer)); graph = data
  console.log(tell(report).lines.join('\n'))
  shape = { nodes: report.rooms, main: report.main, ways: report.ways, drops: report.drops, shut: report.shut.length, found: report.found.length, off: Math.round(report.offAt.reduce((s, o) => s + o.m2, 0)) }
  if (slabs) {
    const moved = Object.keys(shape).filter((k) => Math.abs(shape[k] - slabs.shape[k]) > Math.max(2, 0.01 * slabs.shape[k]))
    console.log(`graph against the slabs bake: ${Object.keys(shape).map((k) => `${k} ${slabs.shape[k]} -> ${shape[k]}`).join(', ')}`)
    if (moved.length) console.log(`  FAIL: layer 5 moved the graph (${moved.join(', ')})`)
  }
} else if (layer !== 'macro') {
  const bounds = boundsOf(plan)
  graph = new Float32Array(8 + bounds.length); graph[3] = bounds.length / 6; graph.set(bounds, 8)
  writeFileSync(`${dir}/graph.bin`, Buffer.from(graph.buffer))
}
const start = { x: plan.start.x, y: plan.floorAt(plan.start.x, plan.start.z), z: plan.start.z }
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, layer, sig: plan.sig, sun: SUN, size: SIZE, res: RES, tiles, dents: G ? 1 : 0, trees: trees.length / 5, boulders, bridges, arches, tunnels, ladders, start, stats: plan.stats, shape }))
lap(`${trees.length / 5} trees, ${bridges.length} bridges, ${arches.length} arches, ${tunnels.length} tunnels, ${ladders.length} ladders, ${graph[0]} room nodes and ${graph[1] + graph[2]} way segments, index`)
for (const f of ['round.json', 'dents-0.bin', 'dents-1.bin']) rmSync(`${dir}/${f}`, { force: true })
rmSync(done, { recursive: true, force: true }); renameSync(dir, done)
