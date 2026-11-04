// Stage 2 (terra) for one room, in its own process: terraRoom, fillGrid, spans, meshField and scatter, written to the stage cache as the pieces the later stages assemble (design/pocket/systems/v5-client.md §A Bake).
//   node scripts/bake/room-child.mjs --seed 1 --rooms 42 --relief 0.5 --room 5 --dir <terra cache dir>
// Per room it writes room-<id>.ground (top, ownership, nodes, edges, paths for siting), room-<id>.flora (owned scatter), and per tile the room touches a mesh piece (ownership-clipped, cut on the tile planes) and a walk piece (the room's owned columns).
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { planGraph } from '../../src/v4/graph.js'
import { loadMacroNode } from '../lib/v4-macro.mjs'
import { ROOM5 } from '../../src/v5/room-lab.js'
import { terraRoom } from '../../src/v5/terra.js'
import { meshField } from '../../src/v5/mesh.js'
import { scatter } from '../../src/v5/scatter.js'
import { ownership, topSurface, topColour } from '../../src/v5/island.js'
import { spans } from '../../src/v5/verify.js'
import { TILE } from '../../src/world/format.js'
import { parseArgs, writeBundle, markDone, FAR_STEP } from './lib.mjs'
import { clipToTiles } from './clip.mjs'

const o = parseArgs(process.argv.slice(2), { seed: 1, rooms: 42, relief: ROOM5.relief, room: -1, dir: '' })
if (o.room < 0 || !o.dir) throw new Error('room-child: needs --room and --dir')
ROOM5.relief = o.relief

const t0 = Date.now()
const macro = await loadMacroNode()
const graph = planGraph(macro, { seed: o.seed, rooms: o.rooms, minExits: ROOM5.minExits, shares: ROOM5.shares })
const id = o.room
const { lab, field } = terraRoom(graph, macro, id)
if (field.waterY !== 0) throw new Error(`room ${id}: sea level ${field.waterY}, the package assumes 0`)
const grid = field.fillGrid(), n = field.n, [ox, oz] = lab.room.origin
const mesh = meshField(field, grid, { haze: false }), own = ownership(lab), top = topSurface(field, grid), rgb = topColour(field, top, mesh), flora = scatter(field, grid)
const sp = spans(field, grid)
const tMesh = Date.now()

const dir = join(o.dir, `room-${id}`)
mkdirSync(dir, { recursive: true })

// ---- mesh pieces: triangles whose centroid pixel the room owns (land or its sea), cut on the tile planes.
const pix = (x, z) => Math.min(n - 1, Math.max(0, Math.round(z))) * n + Math.min(n - 1, Math.max(0, Math.round(x)))
const pieces = clipToTiles(mesh, ox, oz, (cx, cz) => own[pix(cx, cz)] !== 0)
const tiles = new Set()
let tris = 0
for (const [key, p] of pieces) {
  writeBundle(join(dir, `${p.i}_${p.j}.mesh`), { i: p.i, j: p.j }, { position: p.position, normal: p.normal, color: p.color, ground: p.ground, index: p.index })
  tiles.add(key)
  tris += p.index.length / 3
}

// ---- walk pieces: per owned column, its spans and swamp water; ladders, ropes and drops as hops (verify.js's pairing).
const spanNear = (x, z, y, tol) => {
  const k = Math.round(z) * n + Math.round(x)
  let bestS = -1, bd = tol
  for (let s = sp.start[k]; s < sp.start[k + 1]; s++) { const d = Math.abs(sp.top[s] - y); if (d <= bd) { bd = d; bestS = s } }
  return bestS
}
const floorAt = (x, z) => field.F[Math.round(z) * n + Math.round(x)]
const hops = []
for (const { e, gap } of field.links) {
  if (e.kind !== 'ladder' && e.kind !== 'rope' && e.kind !== 'drop') continue
  const ax = gap.x - gap.nx * 3, az = gap.z - gap.nz * 3, bx = gap.x + gap.nx * 3, bz = gap.z + gap.nz * 3
  const sa = spanNear(ax, az, floorAt(ax, az), 0.6), sb = spanNear(bx, bz, floorAt(bx, bz), 0.6)
  if (sa < 0 || sb < 0) throw new Error(`room ${id} edge ${e.a}-${e.b} (${e.kind}): no span on its ${sa < 0 ? e.a : e.b} side`)
  const end = (x, z, s) => ({ x: ox + Math.round(x), y: sp.top[s], z: oz + Math.round(z) })
  const A = end(ax, az, sa), B = end(bx, bz, sb)
  if (e.kind === 'ladder') hops.push({ kind: 'ladder', a: A, b: B })
  else hops.push(sp.top[sa] > sp.top[sb] ? { kind: e.kind, a: A, b: B } : { kind: e.kind, a: B, b: A })
}
const sw = field.swamp
if ((lab.biome === 'swamp') !== (sw !== null && sw !== undefined)) throw new Error(`room ${id}: a ${lab.biome} room ${sw ? 'holds' : 'lacks'} swamp water`)
const byTile = new Map()
for (let k = 0; k < n * n; k++) {
  if (own[k] === 0) continue
  const X = ox + (k % n), Z = oz + ((k / n) | 0), ti = Math.floor(X / TILE), tj = Math.floor(Z / TILE), key = `${ti},${tj}`
  let t = byTile.get(key)
  if (!t) { t = { i: ti, j: tj, cols: [] }; byTile.set(key, t) }
  t.cols.push([(Z - tj * TILE) * TILE + (X - ti * TILE), k])
}
const hopsByTile = new Map()
for (const h of hops) {
  const key = `${Math.floor(h.a.x / TILE)},${Math.floor(h.a.z / TILE)}`
  if (!hopsByTile.has(key)) hopsByTile.set(key, [])
  hopsByTile.get(key).push(h)
}
for (const key of hopsByTile.keys()) if (!byTile.has(key)) throw new Error(`room ${id}: a hop starts in tile ${key}, which holds none of its columns`)
let columns = 0, spanCount = 0
for (const [key, t] of byTile) {
  t.cols.sort((a, b) => a[0] - b[0])
  const m = t.cols.length, cols = new Uint16Array(m), nsp = new Uint8Array(m), kind = new Uint8Array(m), flags = new Uint8Array(m), wy = new Float32Array(m).fill(NaN), wk = new Uint8Array(m)
  const topV = [], ceilV = [], slideV = []
  t.cols.forEach(([c, k], q) => {
    cols[q] = c; kind[q] = field.kind[k]
    if (sw && sw.W[k] === sw.W[k]) { wy[q] = sw.W[k]; wk[q] = sw.K[k] }
    const s0 = sp.start[k], s1 = sp.start[k + 1]
    nsp[q] = s1 - s0
    for (let s = s0; s < s1; s++) { topV.push(sp.top[s]); ceilV.push(sp.ceil[s]); slideV.push(sp.slide[s]) }
  })
  writeBundle(join(dir, `${t.i}_${t.j}.walk`), { i: t.i, j: t.j, hops: hopsByTile.get(key) ?? [] }, { cols, nsp, kind, flags, wy, wk, top: Float32Array.from(topV), ceil: Float32Array.from(ceilV), slide: Uint8Array.from(slideV) })
  tiles.add(key)
  columns += m; spanCount += topV.length
}

// ---- flora: the room's own scatter, island metres.
const keepOwned = (list) => {
  const out = []
  for (let t = 0; t < list.length; t += 4) if (own[pix(list[t], list[t + 2])] === 1) out.push(list[t] + ox, list[t + 1], list[t + 2] + oz, list[t + 3])
  return Float32Array.from(out)
}
// scatter() appends a swamp's mangroves to its trees; they are written apart so dress can give them their own form.
const plainTrees = flora.trees.subarray(0, flora.trees.length - flora.mangroves.length)
writeBundle(join(o.dir, `room-${id}.flora`), { id }, { trees: keepOwned(plainTrees), bushes: keepOwned(flora.bushes), mangroves: keepOwned(flora.mangroves) })

// ---- far samples: the top surface and its colour every FAR_STEP m on the island lattice.
const far = []
for (let k = 0; k < n * n; k++) {
  const X = ox + (k % n), Z = oz + ((k / n) | 0)
  if (own[k] === 0 || top[k] !== top[k] || X % FAR_STEP !== 0 || Z % FAR_STEP !== 0) continue
  far.push(X, top[k], Z, rgb[k * 3], rgb[k * 3 + 1], rgb[k * 3 + 2])
}

// ---- ground: what siting and the final assembly read. `open` marks pixels holding a walkable (non-slide) span at the top surface; thicket and cut columns have none.
const open = new Uint8Array(n * n)
for (let k = 0; k < n * n; k++) for (let s = sp.start[k]; s < sp.start[k + 1]; s++) if (!sp.slide[s] && Math.abs(sp.top[s] - top[k]) <= 0.5) open[k] = 1

const paths = field.links.map((L) => {
  const pts = field.route(L)
  return { a: L.e.a, b: L.e.b, kind: L.e.kind, w: L.e.w, pts: pts.map(([x, , z]) => [x, z]), ys: pts.map(([, y]) => +y.toFixed(2)) }
})
writeBundle(join(o.dir, `room-${id}.ground`), {
  id, biome: lab.biome, origin: [ox, oz], n, nodes: lab.nodes, edges: lab.edges, paths, lost: lab.room.lost, docks: lab.docks, sea: field.waterY, tiles: [...tiles].sort(),
}, { top, own, open, trees: flora.trees, far: Float32Array.from(far) })

const stats = { id, biome: lab.biome, n, tris, columns, spans: spanCount, hops: hops.length, tiles: tiles.size, ms: Date.now() - t0, msTerraMesh: tMesh - t0, maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024) }
markDone(o.dir, `room-${id}`)
console.log(JSON.stringify(stats))
