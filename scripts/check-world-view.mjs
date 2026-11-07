// The terrain view's budget over the baked package (design/pocket/systems/v5-client.md Testing layer 1): at every walk node and 8 headings, the terrain triangles in view stay under 120k, counted the way the renderer will draw them (resident tiles merged per chunk, chunks frustum-culled, far.mesh on every tile no chunk covers). Also pins the selection's LOD rules and the merge the worker runs, and reports what dropping LOD0 would cost.
//
//   node scripts/check-world-view.mjs          the package public/world/latest.json names, or GAME_PKG=<dir>
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { validateManifest, validateWorld, tileName, TILE } from '../src/world/format.js'
import { decodeMesh, dequantize } from '../src/world/mesh.js'
import { cutFar, composeFar } from '../src/game/world/far-cover.js'
import { mergeMeshes } from '../src/world/merge.js'
import { SELECT, LOD_COUNT, CHUNK_TILES, indexTiles, selectTiles, selectionTris, chunkOf, chunkKey, chunkSpheres, sphereInView } from '../src/game/world/select.js'

const ROOT = resolve(import.meta.dirname, '..')
const TERRAIN_BUDGET = 120_000
const HEADINGS = 8
const FOV = (110 * Math.PI) / 180 // wider than any headset eye, so the count is an upper bound

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const dir = process.env.GAME_PKG ?? resolve(ROOT, 'public/world', JSON.parse(readFileSync(resolve(ROOT, 'public/world/latest.json'), 'utf8')).key)
const read = (p) => new Uint8Array(readFileSync(resolve(dir, p)))
const manifest = validateManifest(JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8')), null)
const world = validateWorld(JSON.parse(readFileSync(resolve(dir, 'world.json'), 'utf8')), manifest.key)
const index = indexTiles(manifest)
console.log(`package ${manifest.key}: ${manifest.tiles.length} tiles, ${world.walk.nodes.length} walk nodes`)

// ---- far.mesh and the height range of every tile (from its coarsest mesh, which nests inside the finer ones)
const far = decodeMesh(read('far.mesh'))
const farTris = far.index.length / 3
const farCut = cutFar({ ...dequantize(far), index: far.index })
const FAR_CELL_TRIS = 2 * 4 * 4 // two triangles a cell, four 16 m cells a tile side
check(Math.max(...[...farCut.tiles.values()].map((t) => t.tris.length / 3)) === FAR_CELL_TRIS, `far.mesh cuts into tiles of at most ${FAR_CELL_TRIS} triangles, so no triangle straddles a tile`, `${farCut.tiles.size} tiles`)
check(composeFar(farCut.tiles, new Set(), farCut.index) / 3 === farTris, 'far.mesh cut by tile keeps every triangle', `${farTris} triangles`)
const range = new Map()
for (const t of manifest.tiles) {
  const m = decodeMesh(read(`tiles/${tileName(t.i, t.j)}.L${LOD_COUNT - 1}.mesh`))
  check(m.index.length / 3 === t.tris[LOD_COUNT - 1], `tile ${t.i},${t.j}: the manifest's coarsest triangle count matches its file`, `${m.index.length / 3} vs ${t.tris[LOD_COUNT - 1]}`)
  if (failures > 3) throw new Error('manifest and mesh files disagree; stopping')
  let lo = Infinity, hi = -Infinity
  for (let v = 0; v < m.pos.length; v += 3) { const y = (m.ybase + m.pos[v + 1]) / 100; if (y < lo) lo = y; if (y > hi) hi = y }
  range.set(`${t.i},${t.j}`, { lo, hi })
}
const PAD = 4 // the finer LODs may rise this far above the coarsest (its error)
const spheres = chunkSpheres(index, (i, j) => { const r = range.get(`${i},${j}`); return { lo: r.lo - PAD, hi: r.hi + PAD } })
check(spheres.size > 0, 'chunks have bounding spheres', `${spheres.size} chunks of ${CHUNK_TILES}x${CHUNK_TILES} tiles`)

// ---- the budget at every node and heading
function sweep(label, opts, transform = null) {
  const nodes = [...world.walk.nodes].sort((a, b) => a.id.localeCompare(b.id))
  let worst = { n: 0 }, worstSel = { n: 0 }, over = 0, overBudget = 0, floorOver = 0, homeL0 = 0
  const lodTiles = new Array(LOD_COUNT).fill(0)
  let holes = 0
  for (const node of nodes) {
    const sel = selectTiles(index, node.x, node.z, null, opts)
    const raw = transform === null ? sel : transform(sel)
    let selTris = 0
    for (const [key, lod] of raw) selTris += index.get(key).tris[lod]
    if (selTris > worstSel.n) worstSel = { n: selTris, node: node.id }
    const farShown = composeFar(farCut.tiles, new Set(raw.keys()), farCut.index) / 3
    for (const lod of sel.values()) lodTiles[lod]++
    if (raw.get(`${Math.floor(node.x / TILE)},${Math.floor(node.z / TILE)}`) === 0) homeL0++
    let floor = 0
    for (const t of index.values()) {
      const d = Math.hypot(Math.max(t.i * TILE - node.x, 0, node.x - (t.i + 1) * TILE), Math.max(t.j * TILE - node.z, 0, node.z - (t.j + 1) * TILE))
      if (d > opts.keep) continue
      floor += t.tris[LOD_COUNT - 1]
      if (!sel.has(`${t.i},${t.j}`)) holes++
    }
    if (floor > opts.budget) floorOver++
    if (selTris > Math.max(opts.budget, floor)) overBudget++
    for (let h = 0; h < HEADINGS; h++) {
      const cam = { x: node.x, y: node.y + 1.6, z: node.z, yaw: (h * 2 * Math.PI) / HEADINGS, fov: FOV }
      const tris = farShown + selectionTris(index, raw, (k) => sphereInView(spheres.get(k), cam))
      if (tris > TERRAIN_BUDGET) over++
      if (tris > worst.n) worst = { n: tris, node: node.id, heading: h }
    }
  }
  const per = lodTiles.map((n) => (n / nodes.length).toFixed(1)).join('/')
  console.log(`  ${label}: worst in view ${worst.n} at node ${worst.node} heading ${worst.heading}; worst resident ${worstSel.n} at ${worstSel.node}; tiles per LOD0..3 per node ${per}; tile underfoot at LOD0 at ${((100 * homeL0) / nodes.length).toFixed(0)}% of nodes; ${holes} near-tile holes`)
  if (floorOver > 0) console.log(`  ${label}: at ${floorOver} nodes the ${opts.keep} m ring at its coarsest LOD alone exceeds the ${opts.budget} budget (the bake's coarsest LOD is too heavy there)`)
  return { worst, worstSel, over, overBudget, holes }
}

const main = sweep('as shipped', SELECT)
check(main.over === 0, `terrain triangles in view stay under ${TERRAIN_BUDGET} at every walk node and ${HEADINGS} headings`, `worst ${main.worst.n} (far.mesh ${farTris} before the resident tiles' cut)`)
check(main.overBudget === 0, `the resident set never exceeds its ${SELECT.budget} budget or, where larger, the kept ring at its coarsest`, `worst ${main.worstSel.n}`)
check(main.holes === 0, `every tile within ${SELECT.keep} m of a node is resident`, `${main.holes} missing`)

const noL0 = sweep('without LOD0', SELECT, (sel) => new Map([...sel].map(([k, l]) => [k, Math.max(1, l)])))
console.log(`  LOD0 verdict: with it the worst view is ${main.worst.n}, without it ${noL0.worst.n}; limit ${TERRAIN_BUDGET}`)

// ---- selection rules
const spawn = world.places.spawn
const a = selectTiles(index, spawn.x, spawn.z)
const homeKey = (() => { const i = Math.floor(Math.round(spawn.x) / TILE), j = Math.floor(Math.round(spawn.z) / TILE); return `${i},${j}` })()
check(a.get(homeKey) <= 1, 'the tile under the head draws at LOD0 or LOD1', `lod ${a.get(homeKey)}`)
const dist = (key) => { const t = index.get(key); return Math.hypot(Math.max(t.i * TILE - spawn.x, 0, spawn.x - (t.i + 1) * TILE), Math.max(t.j * TILE - spawn.z, 0, spawn.z - (t.j + 1) * TILE)) }
const lodFor = (d) => SELECT.lodBelow.filter((T) => d >= T).length
check([...a].every(([k, l]) => l >= lodFor(dist(k) - SELECT.hysteresis)), 'no tile draws finer than its distance allows (the budget only coarsens)')
check([...a.keys()].every((k) => dist(k) <= SELECT.radius), `no resident tile lies beyond ${SELECT.radius} m`)
check([...a].every(([k, l]) => dist(k) <= SELECT.keep || l === LOD_COUNT - 1), `tiles beyond ${SELECT.keep} m draw only at the coarsest LOD`)
// Hysteresis, on one synthetic tile 2 tiles east of the head so its distance is easy to set.
{
  const one = indexTiles({ tiles: [{ i: 2, j: 0, tris: [100, 90, 80, 70] }] })
  const T = SELECT.lodBelow[0], H = SELECT.hysteresis
  let sel = selectTiles(one, 2 * TILE - 10, 0)
  check(sel.get('2,0') === 0, 'a tile 10 m away draws at LOD0')
  const walk = (ds) => ds.map((d) => { sel = selectTiles(one, 2 * TILE - d, 0, sel); return sel.get('2,0') })
  check(walk([T - 4, T + 4, T + H - 2]).every((l) => l === 0), `LOD0 holds until ${H} m past its ${T} m threshold`)
  check(walk([T + H + 2])[0] === 1, 'LOD0 gives way to LOD1 past the hysteresis band')
  check(walk([T + H - 2, T + 4, T - 4]).every((l) => l === 1), `LOD1 holds on the way back until ${H} m inside the threshold`)
  check(walk([T - H - 2])[0] === 0, 'LOD1 returns to LOD0 inside the band')
}
check(selectTiles(index, spawn.x, spawn.z, a).size === a.size && [...a].every(([k, l]) => selectTiles(index, spawn.x, spawn.z, a).get(k) === l), 'selecting again from the same spot changes nothing')

// ---- the merge the worker runs
{
  const home = chunkOf(Math.floor(Math.round(spawn.x) / TILE), Math.floor(Math.round(spawn.z) / TILE))
  const tiles = manifest.tiles.filter((t) => chunkOf(t.i, t.j).ci === home.ci && chunkOf(t.i, t.j).cj === home.cj)
  const origin = { x: home.ci * CHUNK_TILES * TILE, z: home.cj * CHUNK_TILES * TILE }
  const m = mergeMeshes(tiles.map((t) => decodeMesh(read(`tiles/${tileName(t.i, t.j)}.L1.mesh`))), origin)
  check(m.tris === tiles.reduce((s, t) => s + t.tris[1], 0), `merging ${tiles.length} tiles of chunk ${chunkKey(home.ci, home.cj)} at LOD1 keeps every triangle`, `${m.tris}`)
  let ok = true
  for (let k = 0; k < m.index.length; k++) if (m.index[k] >= m.position.length / 3) ok = false
  check(ok, 'merged indices stay inside the merged vertices')
  let inside = true
  for (let v = 0; v < m.position.length; v += 3) if (m.position[v] < -1 || m.position[v] > CHUNK_TILES * TILE + 1 || m.position[v + 2] < -1 || m.position[v + 2] > CHUNK_TILES * TILE + 1) inside = false
  check(inside, 'merged positions are relative to the chunk origin and lie inside the chunk')
  let unit = true
  for (let v = 0; v < m.normal.length; v += 3) if (Math.abs(Math.hypot(m.normal[v], m.normal[v + 1], m.normal[v + 2]) - 1) > 0.02) unit = false
  check(unit, 'merged normals are unit length')
}

console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
