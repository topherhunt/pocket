// The world bake (design/pocket/systems/v5-client.md §A Bake): stages plan, terra, site, dress, pack, each cached by the hash of its inputs, assembled into a package at public/world/<key>/.
//
//   node scripts/bake/world.mjs [--seed 1] [--rooms 42] [--relief r] [--only fixture|id,id,..] [--out dir] [--jobs 3] [--rss 4096] [--check 1]
//
// --check 1 bakes nothing: it exits 0 when every stage is cached and the package for this key is in place (and is public/world/latest.json for a full bake), else exits 3 naming the first stale stage. scripts/ensure-bake.mjs runs it.
// A full bake also moves public/world/latest.json to the new key and deletes the older keyed folders there. Every bake then prunes the stage cache (prune.mjs).
// --only fixture bakes the opening room, the first town's room and one neighbour (default out tmp/world-fixture). Terra and pack run in child processes, each polled for resident memory and killed past --rss MB.
import { join, resolve } from 'node:path'
import { mkdirSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { planGraph } from '../../src/v4/graph.js'
import { ROOM5 } from '../../src/v5/room-lab.js'
import { planContent, lostEdges } from '../../src/v5/content.js'
import { sitePlaces } from '../../src/v5/places.js'
import { FORMAT, TILE, FLAG, NONE, validateWorld, validateManifest, encodeFloraTile, tileName } from '../../src/world/format.js'
import { TILE_HSTEP, quantize, encodeMesh } from '../../src/world/mesh.js'
import { RASTER_CELL, encodeRaster } from '../../src/world/raster.js'
import { hop } from '../../src/v5/move.js'
import { SEED as MACRO_SEED } from '../../src/v2/config.js'
import { BAKE_DIR } from '../../src/v3/bake.js'
import { loadMacroNode } from '../lib/v4-macro.mjs'
import { ROOT, CACHE, FAR_STEP, parseArgs, hashBytes, hashText, hashSources, macroHash, readBundle, atomicWrite, stageDir, isDone, markDone } from './lib.mjs'
import { pruneCache } from './prune.mjs'
import { dressFlora, CANOPY } from './dress.mjs'
import { biomeLayer, ROAD_HALF_M, WAY_RANGE_M } from '../../src/world/ground-layers.js'

const ps = promisify(execFile)
export const LODS = [0, 0.25, 1, 4] // metres of simplification error per LOD; LOD0 is the welded source
export const BORDER_ERR = [0, 0, 0, 0.1] // metres a tile border may be thinned by per LOD (the crack against a finer neighbour); 0 keeps every plane vertex
const o = parseArgs(process.argv.slice(2), { seed: 1, rooms: 42, relief: ROOM5.relief, only: '', out: '', jobs: 3, rss: 4096, check: 0 })
ROOM5.relief = o.relief
const T0 = Date.now()
const log = (...a) => console.error(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a)
const timings = {}
const stale = (why) => { console.log(`stale: ${why}`); process.exit(3) }
let peakChildMB = 0

// ---- plan: the graph and the content plan, and which rooms this package bakes.
const macro = await loadMacroNode()
const graph = planGraph(macro, { seed: o.seed, rooms: o.rooms, minExits: ROOM5.minExits, shares: ROOM5.shares })
const full = planContent(graph, { seed: o.seed })
const { wreckRoom, townRoom } = full.opening
let baked
if (o.only === '') baked = graph.rooms.map((r) => r.id)
else if (o.only === 'fixture') {
  const near = graph.edges.filter((e) => e.a === wreckRoom || e.b === wreckRoom || e.a === townRoom || e.b === townRoom).map((e) => (e.a === wreckRoom || e.a === townRoom ? e.b : e.a)).filter((r) => r !== wreckRoom && r !== townRoom)
  if (!near.length) throw new Error('bake: the opening rooms have no third neighbour for the fixture')
  baked = [wreckRoom, townRoom, Math.min(...near)]
} else baked = o.only.split(',').map(Number)
baked = [...new Set(baked)].sort((a, b) => a - b)
for (const r of baked) if (!graph.rooms[r]) throw new Error(`bake: room ${r} is not in the ${graph.rooms.length}-room graph`)
if (!baked.includes(wreckRoom) || !baked.includes(townRoom)) throw new Error(`bake: the opening needs rooms ${wreckRoom} and ${townRoom}`)
const bakedSet = new Set(baked)
const partial = baked.length < graph.rooms.length
// The plan is rerun once terra says which exits the room labs wall off (a guardian never stands on one); the opening does not depend on that, so terra's cache key can use it.
const narrow = (plan) => (partial ? { ...plan, rooms: plan.rooms.map((r) => (bakedSet.has(r.id) && (r.id === wreckRoom || r.id === townRoom || o.only !== 'fixture') ? r : { ...r, places: [], pois: [] })), guardians: plan.guardians.filter((g) => bakedSet.has(g.room) && o.only !== 'fixture') } : plan)

// ---- hashes.
const SRC = hashSources(['src/v4', 'src/v5', 'src/sim', 'src/v2/layers', 'src/world', 'scripts/lib'])
const MACRO = macroHash(join(ROOT, 'public', BAKE_DIR, String(MACRO_SEED)))
const H = {}
H.terra = hashText('terra', FORMAT, o.seed, o.rooms, o.relief, SRC, MACRO, hashSources(['scripts/bake/room-child.mjs', 'scripts/bake/clip.mjs', 'scripts/bake/lib.mjs']))

// ---- child processes under an RSS watchdog.
function runChild(args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = '', killed = false, peak = 0
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { err += d })
    const timer = setInterval(async () => {
      try {
        const kb = Number((await ps('/bin/ps', ['-o', 'rss=', '-p', String(child.pid)])).stdout.trim())
        peak = Math.max(peak, kb / 1024); peakChildMB = Math.max(peakChildMB, peak)
        if (kb / 1024 > o.rss) { killed = true; child.kill('SIGKILL') }
      } catch { /* the child already exited */ }
    }, 1000)
    child.on('exit', (code) => {
      clearInterval(timer)
      if (killed) fail(new Error(`bake: ${args.slice(0, 4).join(' ')} passed ${o.rss} MB resident and was killed`))
      else if (code !== 0) fail(new Error(`bake: ${args.join(' ')} exited ${code}\n${err.slice(-2000)}`))
      else done(out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)))
    })
  })
}
async function pool(jobs) {
  const results = new Array(jobs.length)
  let next = 0, failure = null
  const worker = async () => {
    while (failure === null && next < jobs.length) {
      const k = next++
      try { results[k] = await runChild(jobs[k]) } catch (e) { failure = e }
    }
  }
  await Promise.all(Array.from({ length: Math.min(o.jobs, jobs.length) }, worker))
  if (failure) throw failure
  return results
}
const stamp = (name, t) => { timings[name] = (Date.now() - t) / 1000; log(`${name} ${timings[name].toFixed(1)} s`) }
const here = (f) => join(ROOT, 'scripts/bake', f)

// ---- terra: one child per room not yet in the cache.
const terraDir = stageDir('terra', H.terra)
{
  const t = Date.now()
  mkdirSync(terraDir, { recursive: true })
  const todo = baked.filter((r) => !isDone(terraDir, `room-${r}`))
  if (o.check && todo.length) stale(`terra has ${todo.length} of ${baked.length} rooms to bake`)
  const stats = await pool(todo.map((r) => [here('room-child.mjs'), '--seed', o.seed, '--rooms', o.rooms, '--relief', o.relief, '--room', r, '--dir', terraDir]))
  stats.forEach(([s]) => log(`  room ${s.id} ${s.biome}: ${s.tris} tris, ${s.columns} columns, ${s.ms} ms, ${s.maxRssMB} MB`))
  timings.terraRooms = todo.length
  stamp('terra', t)
}
const ground = new Map(baked.map((r) => [r, readBundle(join(terraDir, `room-${r}.ground`))]))
const lost = lostEdges(graph, new Map([...ground].map(([r, g]) => [r, g.meta.lost])))
const content = narrow(planContent(graph, { seed: o.seed, lost }))
if (JSON.stringify(content.opening) !== JSON.stringify(full.opening)) throw new Error('bake: walled exits changed the opening')
H.site = hashText('site', H.terra, baked.join(), JSON.stringify(content.opening), [...lost].sort((p, q) => p - q).join(), hashSources(['scripts/bake/world.mjs']), partial && o.only === 'fixture' ? 'fixture' : '')
H.dress = hashText('dress', H.site, hashSources(['scripts/bake/dress.mjs']))

// ---- site: sitePlaces on the stored grounds.
const siteDir = stageDir('site', H.site)
if (o.check && !isDone(siteDir, 'places')) stale('site stage')
if (!isDone(siteDir, 'places')) {
  const t = Date.now()
  mkdirSync(siteDir, { recursive: true })
  const groundOf = (id) => {
    const g = ground.get(id)
    if (!g) throw new Error(`site: room ${id} holds a place but is not baked`)
    const { top, own, open, trees } = g.arrays
    return { id, biome: g.meta.biome, origin: g.meta.origin, n: g.meta.n, top, own, open, nodes: g.meta.nodes, edges: g.meta.edges, paths: g.meta.paths, trees: id === wreckRoom ? trees : undefined }
  }
  const places = sitePlaces({ graph, content, ground: groundOf, seed: o.seed })
  atomicWrite(join(siteDir, 'places.json'), JSON.stringify(places))
  markDone(siteDir, 'places')
  stamp('site', t)
}
const places = JSON.parse(readFileSync(join(siteDir, 'places.json'), 'utf8'))

// ---- tiles the baked rooms touch, and who touches them.
const tileRooms = new Map()
for (const [r, g] of ground) for (const key of g.meta.tiles) {
  if (!tileRooms.has(key)) tileRooms.set(key, [])
  tileRooms.get(key).push(r)
}
const tileList = [...tileRooms].map(([key, rooms]) => { const [i, j] = key.split(',').map(Number); return { i, j, rooms: rooms.sort((a, b) => a - b) } }).sort((a, b) => a.i - b.i || a.j - b.j)
const bounds = { x0: Math.min(...tileList.map((t) => t.i)) * TILE, z0: Math.min(...tileList.map((t) => t.j)) * TILE, x1: (Math.max(...tileList.map((t) => t.i)) + 1) * TILE, z1: (Math.max(...tileList.map((t) => t.j)) + 1) * TILE }

// ---- walk graph: the rooms' nodes and edges, door joints where two rooms meet, roads between towns, and the flag cells the pack stage writes into the walk tiles.
const nodeId = (room, id) => `r${room}:${id}`
const walkNodes = [], walkEdges = [], docks = [], edgePts = new Map()
for (const [r, g] of ground) {
  const [ox, oz] = g.meta.origin
  for (const d of g.meta.nodes) walkNodes.push({ id: nodeId(r, d.id), room: r, kind: d.kind, x: ox + d.at[0], y: d.y, z: oz + d.at[1] })
  for (const e of g.meta.edges) walkEdges.push({ a: nodeId(r, e.a), b: nodeId(r, e.b), kind: e.kind, w: e.w })
  for (const dk of g.meta.docks) docks.push({ room: r, x: ox + dk.at[0], y: dk.y, z: oz + dk.at[1], dx: dk.dir[0], dz: dk.dir[1], len: dk.len })
  for (const p of g.meta.paths) {
    const pts = p.pts.map(([x, z], k) => [ox + x, p.ys[k], oz + z])
    edgePts.set(`${nodeId(r, p.a)}|${nodeId(r, p.b)}`, pts)
    edgePts.set(`${nodeId(r, p.b)}|${nodeId(r, p.a)}`, [...pts].reverse())
  }
}
const nodeById = new Map(walkNodes.map((d) => [d.id, d]))

// Terra's walk pieces by room and tile, for the door search.
const walkCache = new Map()
function walkTile(r, i, j) {
  const key = `${r}:${i},${j}`
  if (!walkCache.has(key)) {
    let b = null
    try { b = readBundle(join(terraDir, `room-${r}`, `${i}_${j}.walk`)) } catch (e) { if (e.code !== 'ENOENT') throw e }
    if (b) {
      const A = b.arrays, at = new Int32Array(TILE * TILE).fill(-1), from = new Uint32Array(A.cols.length + 1)
      for (let q = 0; q < A.cols.length; q++) { at[A.cols[q]] = q; from[q + 1] = from[q] + A.nsp[q] }
      b = { A, at, from }
    }
    walkCache.set(key, b)
  }
  return walkCache.get(key)
}
/** The spans of whole-metre column (X, Z) held by `rooms`, as move.js hop() reads them. */
function spansAt(rooms, X, Z) {
  const i = Math.floor(X / TILE), j = Math.floor(Z / TILE), c = (Z - j * TILE) * TILE + (X - i * TILE), list = []
  for (const r of rooms) {
    const w = walkTile(r, i, j)
    if (!w || w.at[c] < 0) continue
    const q = w.at[c], wy = w.A.wy[q]
    for (let s = w.from[q]; s < w.from[q + 1]; s++) list.push({ room: r, X, Z, top: w.A.top[s], ceil: w.A.ceil[s], slide: w.A.slide[s] === 1, water: wy === wy ? wy : null })
  }
  return list
}

// The spans of room r reachable from its exit node u by dry steps that hop() allows both ways, within JOINT_REACH m of the door point: Map "X,Z,top" -> span, in flood order.
const DRY = { parasail: false, swim: false }, JOINT_REACH = 150, N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
function dryReach(r, u, door) {
  const start = []
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (const sp of spansAt([r], Math.round(u.x) + dx, Math.round(u.z) + dz)) if (Math.abs(sp.top - u.y) <= 1.5) start.push({ sp, d: Math.hypot(dx, dz) + Math.abs(sp.top - u.y) })
  if (!start.length) throw new Error(`bake: exit node ${u.id} (${u.x}, ${u.y.toFixed(1)}, ${u.z}) of room ${r} has no span within 3 m`)
  start.sort((p, q) => p.d - q.d)
  const from = start[0].sp, reach = new Map([[`${from.X},${from.Z},${from.top}`, from]]), queue = [from]
  for (let h = 0; h < queue.length; h++) {
    const cur = queue[h]
    for (const [dx, dz] of N4) {
      const X = cur.X + dx, Z = cur.Z + dz
      if (Math.hypot(X - door.x, Z - door.z) > JOINT_REACH) continue
      for (const nb of spansAt([r], X, Z)) {
        const key = `${X},${Z},${nb.top}`
        if (reach.has(key) || !hop(cur, nb, DRY).ok || !hop(nb, cur, DRY).ok) continue
        reach.set(key, nb); queue.push(nb)
      }
    }
  }
  return reach
}

// A door joint (a string describing the gap when the terrain offers none, left to check-world-package to fail): a step both ways between a span room a's exit node u reaches and a span room b's exit node v reaches, each by dry steps within JOINT_REACH m of the door point; the crossing nearest the door point wins, so both door nodes join their own exit by walkable ground. Its two adjacent columns become door nodes.
function joint(a, b, u, v, door) {
  const fa = dryReach(a, u, door), fb = dryReach(b, v, door)
  let best = null, refused = 0
  for (const cur of fa.values()) {
    for (const [dx, dz] of N4) {
      const X = cur.X + dx, Z = cur.Z + dz
      for (const nb of spansAt([b], X, Z)) {
        if (!fb.has(`${X},${Z},${nb.top}`)) continue
        if (hop(cur, nb, DRY).ok && hop(nb, cur, DRY).ok) { const d = Math.hypot(X - door.x, Z - door.z); if (best === null || d < best.d) best = { a: cur, b: nb, d } } else refused++
      }
    }
  }
  if (best === null) return `exit node ${u.id} of room ${a} to ${v.id} of room ${b}: ${fa.size} and ${fb.size} spans flooded within ${JOINT_REACH} m of the door, ${refused} crossings refused`
  return best
}

// Door edges join the exit nodes of two baked neighbours (several exits between one pair pair up by nearest door); each runs exit -> door node | door node -> exit.
const exitsOf = (r, to) => ground.get(r).meta.nodes.filter((d) => d.kind === 'exit' && d.to === to).map((d) => ({ node: nodeById.get(nodeId(r, d.id)), x: ground.get(r).meta.origin[0] + d.door.at[0], z: ground.get(r).meta.origin[1] + d.door.at[1] }))
const doorNodes = [], doorFailures = [], doorPaint = []
for (const a of baked) for (const b of baked) {
  if (a >= b) continue
  const A = exitsOf(a, b), B = exitsOf(b, a)
  if (A.length !== B.length) throw new Error(`bake: rooms ${a} and ${b} have ${A.length} and ${B.length} exits toward each other`)
  const free = [...B]
  A.forEach((u, n) => {
    free.sort((p, q) => Math.hypot(p.x - u.x, p.z - u.z) - Math.hypot(q.x - u.x, q.z - u.z))
    const v = free.shift(), j = joint(a, b, u.node, v.node, u)
    if (typeof j === 'string') { doorFailures.push(j); walkEdges.push({ a: u.node.id, b: v.node.id, kind: 'door', w: 1 }); doorPaint.push(u.node, v.node); return }
    const dA = { id: nodeId(a, `door${b}.${n}`), room: a, kind: 'door', x: j.a.X, y: j.a.top, z: j.a.Z }
    const dB = { id: nodeId(b, `door${a}.${n}`), room: b, kind: 'door', x: j.b.X, y: j.b.top, z: j.b.Z }
    walkNodes.push(dA, dB); doorNodes.push(dA, dB); doorPaint.push(dA, dB)
    walkEdges.push({ a: u.node.id, b: dA.id, kind: 'path', w: Math.hypot(u.node.x - dA.x, u.node.z - dA.z) }, { a: dA.id, b: dB.id, kind: 'door', w: 1 }, { a: dB.id, b: v.node.id, kind: 'path', w: Math.hypot(v.node.x - dB.x, v.node.z - dB.z) })
  })
}
for (const f of doorFailures) log(`  DOOR GAP: ${f}`)
for (const d of doorNodes) nodeById.set(d.id, d)

// Roads: the minimum spanning tree of the towns under shortest walks over path, bridge and door edges.
const ROADABLE = new Set(['path', 'bridge', 'door'])
const adj = new Map(walkNodes.map((d) => [d.id, []]))
for (const e of walkEdges) if (ROADABLE.has(e.kind)) { adj.get(e.a).push([e.b, e.w]); adj.get(e.b).push([e.a, e.w]) }
function dijkstra(src) {
  const dist = new Map([[src, 0]]), prev = new Map(), done = new Set()
  for (;;) {
    let u = null
    for (const [id, d] of dist) if (!done.has(id) && (u === null || d < dist.get(u) || (d === dist.get(u) && id < u))) u = id
    if (u === null) return { dist, prev }
    done.add(u)
    for (const [v, w] of adj.get(u)) if (!done.has(v) && (!dist.has(v) || dist.get(u) + w < dist.get(v))) { dist.set(v, dist.get(u) + w); prev.set(v, u) }
  }
}
const townNodes = places.towns.map((t) => { const id = nodeId(t.room, t.glade); if (!nodeById.has(id)) throw new Error(`bake: town ${t.id} stands on ${id}, which is no walk node`); return id })
const from = new Map(townNodes.map((id) => [id, dijkstra(id)]))
const roads = [], roadHops = []
{
  const inTree = new Set(townNodes.slice(0, 1))
  while (inTree.size < townNodes.length) {
    let best = null
    for (const a of inTree) for (const b of townNodes) {
      const d = inTree.has(b) ? undefined : from.get(a).dist.get(b)
      if (d !== undefined && (best === null || d < best.d)) best = { a, b, d }
    }
    if (best === null) { log(`  roads: ${townNodes.length - inTree.size} towns have no walk to the rest`); break }
    inTree.add(best.b)
    const route = [best.b]
    while (route[0] !== best.a) route.unshift(from.get(best.a).prev.get(route[0]))
    const pts = []
    route.forEach((id, k) => {
      if (k === 0) return
      const p = nodeById.get(route[k - 1]), q = nodeById.get(id)
      roadHops.push({ a: p.id, b: q.id })
      const seg = edgePts.get(`${p.id}|${q.id}`) ?? [[p.x, p.y, p.z], [q.x, q.y, q.z]]
      for (const pt of seg) if (!pts.length || Math.hypot(pt[0] - pts.at(-1)[0], pt[2] - pts.at(-1)[2]) > 1e-6) pts.push([+pt[0].toFixed(2), +pt[1].toFixed(2), +pt[2].toFixed(2)])
    })
    roads.push({ id: `road${roads.length}`, a: best.a, b: best.b, pts })
  }
}

// The ways the terrain overlay draws, binned by tile: [kind (0 road, 1 path), ax, az, bx, bz]. Every walked path and door edge is a path; a road's own hops are road and win over the path beneath them. A bridge deck is its own model, so no way runs under it.
const WAY_REACH = WAY_RANGE_M + 1
const tileWays = new Map(tileList.map((t) => [`${t.i},${t.j}`, []]))
function addWay(kind, pts) {
  for (let k = 1; k < pts.length; k++) {
    const [ax, , az] = pts[k - 1], [bx, , bz] = pts[k]
    for (let j = Math.floor((Math.min(az, bz) - WAY_REACH) / TILE); j <= Math.floor((Math.max(az, bz) + WAY_REACH) / TILE); j++) for (let i = Math.floor((Math.min(ax, bx) - WAY_REACH) / TILE); i <= Math.floor((Math.max(ax, bx) + WAY_REACH) / TILE); i++) tileWays.get(`${i},${j}`)?.push([kind, ax, az, bx, bz])
  }
}
const edgeShape = (a, b) => { const p = nodeById.get(a), q = nodeById.get(b); return edgePts.get(`${a}|${b}`) ?? [[p.x, p.y, p.z], [q.x, q.y, q.z]] }
const WAYABLE = new Set(['path', 'door'])
for (const e of walkEdges) if (WAYABLE.has(e.kind)) addWay(1, edgeShape(e.a, e.b))
const edgeKind = new Map(walkEdges.flatMap((e) => [[`${e.a}|${e.b}`, e.kind], [`${e.b}|${e.a}`, e.kind]]))
for (const hop of roadHops) if (WAYABLE.has(edgeKind.get(`${hop.a}|${hop.b}`))) addWay(0, edgeShape(hop.a, hop.b))
for (const t of tileList) t.ways = tileWays.get(`${t.i},${t.j}`)

// Flag cells per tile: FLAG.road on the road's width, FLAG.door within 2 m of a door node.
const flagCells = new Map(tileList.map((t) => [`${t.i},${t.j}`, new Map()]))
function paint(x, z, r, bit) {
  for (let Z = Math.round(z) - Math.ceil(r); Z <= Math.round(z) + Math.ceil(r); Z++) for (let X = Math.round(x) - Math.ceil(r); X <= Math.round(x) + Math.ceil(r); X++) {
    if (Math.hypot(X - x, Z - z) > r) continue
    const i = Math.floor(X / TILE), j = Math.floor(Z / TILE), cells = flagCells.get(`${i},${j}`)
    if (!cells) continue
    const c = (Z - j * TILE) * TILE + (X - i * TILE)
    cells.set(c, (cells.get(c) ?? 0) | bit)
  }
}
for (const road of roads) for (let k = 1; k < road.pts.length; k++) {
  const [ax, , az] = road.pts[k - 1], [bx, , bz] = road.pts[k], L = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) * 2))
  for (let s = 0; s <= L; s++) paint(ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L, ROAD_HALF_M, FLAG.road)
}
for (const d of doorPaint) paint(d.x, d.z, 2, FLAG.door)
for (const t of tileList) t.flags = [...flagCells.get(`${t.i},${t.j}`)].sort((p, q) => p[0] - q[0])
const zones = places.zones
const corruptRooms = baked.filter((r) => content.rooms[r].corrupt)
// The closed outlines of a room's owned land (own === 1), island metres, as flat [x, y, z, ...] loops: pixel-edge boundary traced clockwise, then thinned to LOOP_ERR m. y is the top surface under the edge (0 where there is none).
const LOOP_ERR = 1.5
function traceLoops(own, top, n, ox, oz) {
  const next = new Map(), edges = []
  const add = (ax, az, bx, bz, y) => { const e = { ax, az, bx, bz, y, used: false }; edges.push(e); const key = ax * (n + 1) + az; if (!next.has(key)) next.set(key, []); next.get(key).push(e) }
  const land = (x, z) => x >= 0 && z >= 0 && x < n && z < n && own[z * n + x] === 1
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    if (!land(x, z)) continue
    const y = top[z * n + x] === top[z * n + x] ? top[z * n + x] : 0
    if (!land(x, z - 1)) add(x, z, x + 1, z, y)
    if (!land(x + 1, z)) add(x + 1, z, x + 1, z + 1, y)
    if (!land(x, z + 1)) add(x + 1, z + 1, x, z + 1, y)
    if (!land(x - 1, z)) add(x, z + 1, x, z, y)
  }
  const loops = []
  for (const e0 of edges) {
    if (e0.used) continue
    const pts = []
    let e = e0
    for (;;) {
      e.used = true
      pts.push([e.ax, e.y, e.az])
      const nx = next.get(e.bx * (n + 1) + e.bz).find((q) => !q.used)
      if (nx === undefined) break
      e = nx
    }
    loops.push(pts)
  }
  const keep = (pts) => {
    const m = pts.length, flag = new Uint8Array(m)
    const dp = (a, b) => {
      let far = -1, fd = LOOP_ERR
      const [ax, , az] = pts[a % m], [bx, , bz] = pts[b % m], L = Math.hypot(bx - ax, bz - az)
      for (let i = a + 1; i < b; i++) {
        const [px, , pz] = pts[i % m]
        const d = L === 0 ? Math.hypot(px - ax, pz - az) : Math.abs((bx - ax) * (az - pz) - (ax - px) * (bz - az)) / L
        if (d > fd) { fd = d; far = i }
      }
      if (far >= 0) { flag[far % m] = 1; dp(a, far); dp(far, b) }
    }
    let mid = 0, md = -1
    for (let i = 1; i < m; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][2] - pts[0][2]); if (d > md) { md = d; mid = i } }
    flag[0] = 1; flag[mid] = 1
    dp(0, mid); dp(mid, m)
    return pts.filter((_, i) => flag[i])
  }
  return loops.filter((p) => p.length >= 4).map((p) => keep(p).flatMap(([x, y, z]) => [ox + x, Math.round(y * 10) / 10, oz + z]))
}
const roomBounds = baked.map((r) => {
  const g = ground.get(r), n = g.meta.n, [ox, oz] = g.meta.origin
  let x0 = n, z0 = n, x1 = -1, z1 = -1
  for (let k = 0; k < n * n; k++) if (g.arrays.own[k] !== 0) { const x = k % n, z = (k / n) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
  if (x1 < 0) throw new Error(`bake: room ${r} owns no pixel`)
  return { room: r, x0: ox + x0, z0: oz + z0, x1: ox + x1 + 1, z1: oz + z1 + 1, loops: traceLoops(g.arrays.own, g.arrays.top, n, ox, oz) }
})

// ---- dress: flora tiles, the cover raster and the corruption raster.
const dressDir = stageDir('dress', H.dress)
if (o.check && !isDone(dressDir, 'stage')) stale('dress stage')
if (!isDone(dressDir, 'stage')) {
  const t = Date.now()
  mkdirSync(dressDir, { recursive: true })
  const flora = dressFlora({ terraDir, rooms: baked, biomeOf: (id) => ground.get(id).meta.biome, places, seed: o.seed })
  const w = (bounds.x1 - bounds.x0) / RASTER_CELL, h = (bounds.z1 - bounds.z0) / RASTER_CELL
  const cover = new Float32Array(w * h)
  for (const ft of flora.values()) {
    atomicWrite(join(dressDir, `${tileName(ft.i, ft.j)}.flora`), encodeFloraTile(ft))
    for (const it of ft.items) {
      if (it.form === 'bush') continue
      const r = CANOPY * it.scale, area = Math.PI * r * r, cells = []
      for (let cz = Math.floor((it.z - r - bounds.z0) / RASTER_CELL); cz <= Math.floor((it.z + r - bounds.z0) / RASTER_CELL); cz++) for (let cx = Math.floor((it.x - r - bounds.x0) / RASTER_CELL); cx <= Math.floor((it.x + r - bounds.x0) / RASTER_CELL); cx++) {
        if (cx < 0 || cz < 0 || cx >= w || cz >= h) continue
        if (Math.hypot(bounds.x0 + (cx + 0.5) * RASTER_CELL - it.x, bounds.z0 + (cz + 0.5) * RASTER_CELL - it.z) <= r) cells.push(cz * w + cx)
      }
      if (!cells.length) cells.push(Math.floor((it.z - bounds.z0) / RASTER_CELL) * w + Math.floor((it.x - bounds.x0) / RASTER_CELL))
      for (const c of cells) cover[c] += area / cells.length
    }
  }
  const coverBytes = Uint8Array.from(cover, (a) => Math.min(255, Math.round((a / (RASTER_CELL * RASTER_CELL)) * 255)))
  atomicWrite(join(dressDir, 'cover.bin'), encodeRaster({ x0: bounds.x0, z0: bounds.z0, cell: RASTER_CELL, w, h, data: coverBytes }))
  const corrupt = new Uint8Array(w * h)
  for (const [r, g] of ground) {
    if (!corruptRooms.includes(r)) continue
    const [ox, oz] = g.meta.origin, n = g.meta.n
    for (let cz = 0; cz < h; cz++) for (let cx = 0; cx < w; cx++) {
      const px = Math.round(bounds.x0 + (cx + 0.5) * RASTER_CELL - ox), pz = Math.round(bounds.z0 + (cz + 0.5) * RASTER_CELL - oz)
      if (px >= 0 && pz >= 0 && px < n && pz < n && g.arrays.own[pz * n + px] === 1) corrupt[cz * w + cx] = 255
    }
  }
  for (const z of zones) for (let cz = 0; cz < h; cz++) for (let cx = 0; cx < w; cx++) if (Math.hypot(bounds.x0 + (cx + 0.5) * RASTER_CELL - z.x, bounds.z0 + (cz + 0.5) * RASTER_CELL - z.z) <= z.r) corrupt[cz * w + cx] = 255
  atomicWrite(join(dressDir, 'corrupt.bin'), encodeRaster({ x0: bounds.x0, z0: bounds.z0, cell: RASTER_CELL, w, h, data: corrupt }))
  markDone(dressDir, 'stage')
  stamp('dress', t)
}

// ---- pack: welded, simplified, quantized tile meshes and walk tiles. The plan carries the overlay (flag cells, corrupted rooms, zone discs), so it is part of the stage and package hash.
const plan = JSON.stringify({ tiles: tileList, lods: LODS, borderErr: BORDER_ERR, corruptRooms, zones: zones.map((z) => ({ x: z.x, z: z.z, r: z.r })) })
H.pack = hashText('pack', H.terra, baked.join(), plan, hashSources(['scripts/bake/pack-child.mjs', 'scripts/bake/simplify.mjs', 'scripts/bake/clip.mjs', 'scripts/bake/ways.mjs']))
const KEY = hashText('package', H.dress, H.pack, hashSources(['scripts/bake/world.mjs'])).slice(0, 16)
const OUT = resolve(o.out || (o.only === 'fixture' ? join(ROOT, 'tmp/world-fixture') : join(ROOT, 'public/world', KEY)))
log(`key ${KEY}, ${baked.length} of ${graph.rooms.length} rooms, out ${OUT}`)
const packDir = stageDir('pack', H.pack)
if (o.check) {
  if (!isDone(packDir, 'stage')) stale('pack stage')
  let have = null
  try { have = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')).key } catch { /* absent */ }
  if (have !== KEY) stale(`no package for key ${KEY} at ${OUT}`)
  if (!OUT.startsWith(join(ROOT, 'tmp'))) {
    let latest = null
    try { latest = JSON.parse(readFileSync(join(ROOT, 'public/world/latest.json'), 'utf8')).key } catch { /* absent */ }
    if (latest !== KEY) stale(`public/world/latest.json names ${latest}, want ${KEY}`)
  }
  console.log(`current: ${KEY}`)
  process.exit(0)
}
if (!isDone(packDir, 'stage')) {
  const t = Date.now()
  mkdirSync(packDir, { recursive: true })
  const planFile = join(packDir, 'plan.json')
  atomicWrite(planFile, plan)
  const slices = Math.min(o.jobs, tileList.length)
  const out = await pool(Array.from({ length: slices }, (_, k) => [here('pack-child.mjs'), '--cache', terraDir, '--out', packDir, '--plan', planFile, '--slice', k, '--of', slices]))
  const stats = out.flatMap((lines) => lines.filter((l) => l.tris))
  atomicWrite(join(packDir, 'stats.json'), JSON.stringify(stats.sort((a, b) => a.i - b.i || a.j - b.j)))
  markDone(packDir, 'stage')
  stamp('pack', t)
}
const packStats = JSON.parse(readFileSync(join(packDir, 'stats.json'), 'utf8'))

// ---- far.mesh: the 16 m top-surface lattice of every baked room.
function buildFar() {
  const pts = new Map()
  for (const g of ground.values()) {
    const F = g.arrays.far
    for (let q = 0; q < F.length; q += 6) pts.set(`${F[q] / FAR_STEP},${F[q + 2] / FAR_STEP}`, { x: F[q], y: F[q + 1], z: F[q + 2], c: [F[q + 3], F[q + 4], F[q + 5]], layer: biomeLayer(g.meta.biome) })
  }
  const keys = [...pts.keys()].sort((a, b) => { const [ax, az] = a.split(',').map(Number), [bx, bz] = b.split(',').map(Number); return ax - bx || az - bz })
  const id = new Map(keys.map((k, n) => [k, n]))
  const position = new Float32Array(keys.length * 3), normal = new Int8Array(keys.length * 3), color = new Uint8Array(keys.length * 3), layers = new Uint8Array(keys.length * 4)
  const yAt = (p, dx, dz) => { const q = pts.get(`${p.x / FAR_STEP + dx},${p.z / FAR_STEP + dz}`); return q ? q.y : p.y }
  keys.forEach((k, n) => {
    const p = pts.get(k)
    // A point standing 16 m or more over a neighbour is a cliff's rim: it darkens toward rock so the face below it reads as a cliff from afar.
    let drop = 0
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) drop = Math.max(drop, p.y - yAt(p, dx, dz))
    const w = 0.7 * Math.min(1, Math.max(0, (drop - 16) / 20)), lum = (p.c[0] + p.c[1] + p.c[2]) / 3
    position.set([p.x, p.y, p.z], n * 3); color.set(p.c.map((v) => v + w * (0.3 * v + 0.25 * lum - v)), n * 3); layers.set([p.layer, p.layer, 0, 255], n * 4)
    const gx = (yAt(p, 1, 0) - yAt(p, -1, 0)) / (2 * FAR_STEP), gz = (yAt(p, 0, 1) - yAt(p, 0, -1)) / (2 * FAR_STEP), l = Math.hypot(gx, 1, gz)
    normal.set([Math.round((-gx / l) * 127), Math.round((1 / l) * 127), Math.round((-gz / l) * 127)], n * 3)
  })
  const index = []
  for (const k of keys) {
    const [x, z] = k.split(',').map(Number), a = id.get(k), b = id.get(`${x},${z + 1}`), c = id.get(`${x + 1},${z}`), d = id.get(`${x + 1},${z + 1}`)
    if (b === undefined || c === undefined || d === undefined) continue
    index.push(a, b, c, c, b, d)
  }
  let minY = Infinity
  for (let v = 1; v < position.length; v += 3) minY = Math.min(minY, position[v])
  const q = quantize({ position, normal, color, ground: layers }, { x0: bounds.x0, z0: bounds.z0, hstep: 0.25, ybase: Math.floor(minY * 100) })
  return { bytes: encodeMesh({ ...q, blendStart: index.length, index: keys.length > 65535 ? Uint32Array.from(index) : Uint16Array.from(index) }), tris: index.length / 3 }
}
const far = buildFar()

// ---- world.json: graph, walk graph, content and places.
const { zones: _zones, ...placesOut } = places
const world = {
  format: FORMAT, key: KEY, seed: o.seed, sea: 0,
  graph: { start: graph.start, rooms: graph.rooms.map((r) => ({ id: r.id, biome: r.biome, tier: r.tier, exits: r.exits })), edges: graph.edges.map((e) => ({ id: e.id, a: e.a, b: e.b, kind: e.kind, oneWay: e.oneWay, lock: e.lock })) },
  walk: { nodes: walkNodes, edges: walkEdges },
  content, places: placesOut, docks, wrecks: [], roads, signposts: [], roomBounds,
  corruption: { rooms: corruptRooms, zones },
  baked,
}
validateWorld(world, KEY)

// ---- assemble the package and its manifest.
if (!OUT.startsWith(join(ROOT, 'tmp') + '/') && !OUT.startsWith(join(ROOT, 'public/world') + '/')) throw new Error(`bake: refusing to clear ${OUT}`)
rmSync(OUT, { recursive: true, force: true })
mkdirSync(join(OUT, 'tiles'), { recursive: true })
const files = {}
const put = (path, bytes) => { atomicWrite(join(OUT, path), bytes); files[path] = { bytes: bytes.length, hash: hashBytes(bytes).slice(0, 32) } }
const copy = (dir, name, path) => put(path, readFileSync(join(dir, name)))
for (const f of readdirSync(packDir).sort()) if (/^t-?\d+_-?\d+\.(walk|water|ways|L\d+\.mesh)$/.test(f)) copy(packDir, f, `tiles/${f}`)
for (const f of readdirSync(dressDir).sort()) if (f.endsWith('.flora')) copy(dressDir, f, `tiles/${f}`)
copy(dressDir, 'cover.bin', 'cover.bin'); copy(dressDir, 'corrupt.bin', 'corrupt.bin')
put('far.mesh', far.bytes)
put('world.json', Buffer.from(JSON.stringify(world)))
const manifest = {
  format: FORMAT, key: KEY, seed: o.seed, rooms: o.rooms, relief: o.relief, sea: 0, bounds, tile: TILE,
  tiles: packStats.map((s) => ({ i: s.i, j: s.j, tris: s.tris })), lods: LODS, borderErr: BORDER_ERR, baked, only: o.only,
  files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))),
}
validateManifest(manifest, KEY)
atomicWrite(join(OUT, 'manifest.json'), JSON.stringify(manifest))
if (!OUT.startsWith(join(ROOT, 'tmp'))) {
  atomicWrite(join(ROOT, 'public/world/latest.json'), JSON.stringify({ key: KEY }))
  for (const f of readdirSync(join(ROOT, 'public/world'))) if (/^[0-9a-f]{16}$/.test(f) && f !== KEY) rmSync(join(ROOT, 'public/world', f), { recursive: true })
}
log(`cache: pruned ${pruneCache(CACHE, [terraDir, siteDir, dressDir, packDir]).length} stale stage folders`)

// ---- report.
const kinds = {}
for (const [p, f] of Object.entries(files)) { const k = p.replace(/^tiles\//, '').replace(/^t-?\d+_-?\d+\./, '').replace(/^L\d+\./, 'L.') ; kinds[k] = (kinds[k] ?? 0) + f.bytes }
const lodTris = LODS.map((_, k) => packStats.reduce((s, t) => s + t.tris[k], 0))
const lodBytes = LODS.map((_, k) => packStats.reduce((s, t) => s + t.meshBytes[k], 0))
console.log(JSON.stringify({
  key: KEY, out: OUT, rooms: baked.length, tiles: tileList.length, seconds: timings, wallSeconds: (Date.now() - T0) / 1000,
  peakChildRssMB: Math.round(peakChildMB), parentRssMB: Math.round(process.resourceUsage().maxRSS / 1024),
  bytesByKind: kinds, roads: roads.length, zones: zones.length, doorNodes: doorNodes.length, doorGaps: doorFailures, totalBytes: Object.values(files).reduce((s, f) => s + f.bytes, 0), trisPerLod: lodTris, meshBytesPerLod: lodBytes, farTris: far.tris,
}))
