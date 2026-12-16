// Bake the v12 island's coarse tiles, trees and index: node scripts/v12-bake.mjs [name = island] [seed = 1] [layer = clean]
// Each world.js layer bakes the land as it stands there; walk, plan, paths and clean add layers 4 and 5 (scripts/v12-paths.mjs): the network, its works, its brushed Δ (delta.bin) and worn tracks (tracks.bin). Writes public/world-v12/<name>/. The viewer (src/v12/view.js) draws these tiles far off and builds finer ones itself, from the same plan.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { makePlan, makeColumn } from '../src/v12/plan.js'
import { buildTile } from '../src/v12/tile.js'
import { SUN } from '../src/v12/paint.js'
import { HALF, SWAMP, LAYERS } from '../src/v12/world.js'
import { noise2, hash2, smoothstep } from '../src/v12/noise.js'
import { boundsOf } from './v12-graph.mjs'
import { buildNet } from './v12-paths.mjs'
import { lineOf } from './v12-sculpt.mjs'

const [name = 'island', seedArg = '1', layer = 'clean'] = process.argv.slice(2), seed = Number(seedArg)
if (!LAYERS.includes(layer)) throw new Error(`layer must be one of ${LAYERS.join(', ')}`)
const SIZE = 256, RES = 4, dir = `public/world-v12/${name}`
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })

let t = Date.now()
const lap = (what) => { console.log(`${what}: ${((Date.now() - t) / 1000).toFixed(1)} s, rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`); t = Date.now() }
const plan = makePlan(seed, { layer })
lap(`plan, ${plan.stats.rooms} rooms`)
const net = ['walk', 'plan', 'paths', 'clean'].includes(layer) ? buildNet(plan.world, seed, layer, dir) : null
if (net) {
  plan.tunnels = net.tunnels; plan.arches = net.arches
  // Each walk is worn into the ground along its line, in stretches of about 4 m (paint.js gates).
  const tracks = []
  for (const w of net.walks) { const line = lineOf(w.cells); for (let m = 4; m < line.length + 3; m += 4) { const a = line[m - 4], b = line[Math.min(m, line.length - 1)]; tracks.push(a[0], a[1], b[0], b[1]) } }
  plan.tracks = new Float32Array(tracks)
  writeFileSync(`${dir}/tracks.bin`, Buffer.from(plan.tracks.buffer))
  lap(`network: ${tracks.length / 4} track stretches`)
}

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

// Trees and boulders are decoration: x, y, z, height, kind each (kind = biome for a tree, 8 + biome for a boulder), on jittered grids thinned by a clump noise. Trees keep clear of ledges, scarps and water, boulders of the crossings, and both of everything built.
const worn = net ? net.worn : () => false, built = new Map(), bkey = (x, z) => Math.floor(x / 64) * 4096 + Math.floor(z / 64)
const boxes = net ? [...net.bridges.map((b) => box(b.a, b.b, b.w / 2 + 1)), ...net.arches.map((b) => box([b.ax, 0, b.az], [b.bx, 0, b.bz], b.w / 2 + 1)), ...net.tunnels.map((b) => box([b.ax, 0, b.az], [b.bx, 0, b.bz], 3)), ...net.ladders.map((b) => box(b.a, b.b, 2))] : []
function box(a, b, hw) { const l = Math.max(0.1, Math.hypot(b[0] - a[0], b[2] - a[2])); return { cx: (a[0] + b[0]) / 2, cz: (a[2] + b[2]) / 2, ux: (b[0] - a[0]) / l, uz: (b[2] - a[2]) / l, hl: l / 2 + 4, hw } }
for (const B of boxes) { const r = B.hl + B.hw; for (let x = B.cx - r; x <= B.cx + r + 64; x += 64) for (let z = B.cz - r; z <= B.cz + r + 64; z += 64) { const k = bkey(x, z); if (!built.has(k)) built.set(k, []); built.get(k).push(B) } }
const onBuilt = (x, z) => worn(x, z) || (built.get(bkey(x, z)) ?? []).some((B) => { const dx = x - B.cx, dz = z - B.cz; return Math.abs(dx * B.ux + dz * B.uz) < B.hl + 1 && Math.abs(dx * B.uz - dz * B.ux) < B.hw + 1 })
const SPACING = [6.5, 24, 5, 48, 8, 11], TALL = [8, 3.5, 11, 4, 8, 7], ROCKS = [15, 9, 17, 24, 0, 10], trees = [], S = plan.S, C = makeColumn(), rB = plan.rooms.biome
for (let b = 0; b < SPACING.length; b++) {
  const sp = SPACING[b], g = Math.ceil(HALF / sp)
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const x = (gx + hash2(gx, gz, S + 400 + b) / 4294967296) * sp, z = (gz + hash2(gx, gz, S + 410 + b) / 4294967296) * sp
    const clump = noise2(x / 85, z / 85, S + 420) + 0.5 * noise2(x / 27, z / 27, S + 421)
    if (hash2(gx, gz, S + 430) / 4294967296 > 0.62 * smoothstep(-0.45, 0.25, clump)) continue
    plan.column(x, z, C)
    const r = C.r[0]
    if (r < 0 || rB[r] !== b || C.f[0] < (b === SWAMP ? plan.rooms.water[r] - 0.75 : 2.2) || onBuilt(x, z)) continue
    // Rock holds a tree only where it lies easy.
    if (plan.rooms.rock[r] && Math.hypot(plan.floorAt(x + 2, z) - C.f[0], plan.floorAt(x, z + 2) - C.f[0]) >= 1.1) continue
    plan.column(x, z, C)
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
    if (C.r[0] < 0 || rB[C.r[0]] !== b || C.f[0] < 1.6 || C.wet > 0 || onBuilt(x, z)) continue
    const size = 0.7 + 2.6 * (hash2(gx, gz, S + 480) / 4294967296) ** 2.5
    trees.push(x, C.f[0] - 0.22 * size, z, size, 8 + b); boulders++
  }
}
writeFileSync(`${dir}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))

// The overlay (graph.bin): [places, ways, bounds, slides, cut-off ways] counts, then places (x, y, z, gx, gz) and segments (6 floats each); the sector boundaries alone on a layer before walk.
let graph = new Float32Array(5)
if (layer !== 'macro') {
  const bounds = boundsOf(plan), G = net ? net.graph : { rooms: [], blue: [], orange: [], purple: [] }, parts = [G.rooms, G.blue, bounds, G.orange, G.purple]
  graph = new Float32Array(5 + parts.reduce((a, p) => a + p.length, 0))
  graph.set([G.rooms.length / 5, G.blue.length / 6, bounds.length / 6, G.orange.length / 6, G.purple.length / 6])
  let o = 5
  for (const p of parts) { graph.set(p, o); o += p.length }
  writeFileSync(`${dir}/graph.bin`, Buffer.from(graph.buffer))
}
const start = { x: plan.start.x, y: plan.floorAt(plan.start.x, plan.start.z), z: plan.start.z }, N = net ?? { bridges: [], arches: [], tunnels: [], ladders: [] }
const files = net ? { tracks: 'tracks.bin', ...(['paths', 'clean'].includes(layer) ? { lift: 'delta.bin' } : {}) } : {}
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, layer, sig: plan.sig, sun: SUN, size: SIZE, res: RES, tiles, trees: trees.length / 5, boulders, bridges: N.bridges, arches: N.arches, tunnels: N.tunnels, ladders: N.ladders, necks: plan.necks, plains: plan.plains, start, stats: plan.stats, ...files, ...(net ? { about: net.about, report: net.report } : {}) }))
if (net) writeFileSync(`${dir}/report.json`, JSON.stringify(net.report, null, 1))
lap(`${trees.length / 5} trees, ${N.bridges.length + N.arches.length} bridges, ${N.tunnels.length} tunnels, ${N.ladders.length} ladders, ${graph[0]} places and ${graph[1]} way segments, index`)
