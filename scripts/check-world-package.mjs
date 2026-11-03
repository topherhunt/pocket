// The world package gate (design/pocket/systems/v5-client.md Testing layer 1, `check-world-package`): a baked package read back through src/world/format.js, mesh.js and raster.js, and the island-joined walk checked under move.js.
//
//   node scripts/check-world-package.mjs [--dir tmp/world-fixture] [--floods 40] [--rebake cold|warm|skip]
//
// Anything the package cannot carry yet is a printed SKIP with its reason, never a silent pass.
import { readFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { FORMAT, TILE, COLUMNS, NONE, FLAG, validateManifest, validateWorld, decodeWalkTile, decodeFloraTile, tileName } from '../src/world/format.js'
import { decodeMesh, dequantize, TILE_HSTEP } from '../src/world/mesh.js'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { hop, MOVE } from '../src/v5/move.js'
import { layoutTowns } from '../src/v2/layers/towns.js'
import { nameTowns, nameSettlements } from '../src/v2/layers/names.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { PocketHost } from '../src/v2/talk/pocket-host.js'
import { ROOT, parseArgs } from './bake/lib.mjs'

const o = parseArgs(process.argv.slice(2), { dir: 'tmp/world-fixture', floods: 40, rebake: '' })
const DIR = resolve(ROOT, o.dir)
let failed = 0, skipped = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const skip = (what, why) => { console.log(`  SKIP ${what}   ${why}`); skipped++ }
const section = (s) => console.log(`\n${s}`)
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 32)
const read = (p) => readFileSync(join(DIR, p))

// ---- manifest, files, hashes.
section(`package ${DIR}`)
const manifest = JSON.parse(read('manifest.json').toString())
validateManifest(manifest, manifest.key)
const world = JSON.parse(read('world.json').toString())
validateWorld(world, manifest.key)
check(manifest.format === FORMAT && world.key === manifest.key && world.seed === manifest.seed, `manifest and world.json agree on format ${FORMAT}, key ${manifest.key}, seed ${manifest.seed}`)
const listed = Object.keys(manifest.files)
const onDisk = [...readdirSync(DIR).filter((f) => f !== 'manifest.json'), ...readdirSync(join(DIR, 'tiles')).map((f) => `tiles/${f}`)].filter((f) => statSync(join(DIR, f)).isFile())
check(listed.length === onDisk.length && listed.every((f) => onDisk.includes(f)), `the manifest lists exactly the ${onDisk.length} files on disk`, onDisk.filter((f) => !listed.includes(f)).slice(0, 3).join())
const wrong = listed.filter((f) => { const b = read(f); return b.length !== manifest.files[f].bytes || sha(b) !== manifest.files[f].hash })
check(wrong.length === 0, 'every file matches the byte count and hash the manifest records', wrong.slice(0, 3).join())
const total = listed.reduce((s, f) => s + manifest.files[f].bytes, 0)
const byKind = {}
for (const f of listed) { const k = f.replace(/^tiles\/t-?\d+_-?\d+\./, '').replace(/^L\d+\./, 'L.'); byKind[k] = (byKind[k] ?? 0) + manifest.files[f].bytes }
console.log(`  note: ${(total / 1e6).toFixed(1)} MB in ${listed.length} files: ${Object.entries(byKind).map(([k, v]) => `${k} ${(v / 1e6).toFixed(2)} MB`).join(', ')}`)
check(manifest.tiles.every((t) => manifest.files[`tiles/${tileName(t.i, t.j)}.walk`] !== undefined), 'every manifest tile has a walk file')

// ---- tiles decode, counts agree with the manifest, LODs shrink and keep their borders.
section('tiles')
const walk = new Map(), tris = new Map(), levels = manifest.lods.length
const dq = new Map()
let meshTris = Array(levels).fill(0), upward = 0, faces = 0
for (const t of manifest.tiles) {
  const name = tileName(t.i, t.j)
  walk.set(`${t.i},${t.j}`, decodeWalkTile(read(`tiles/${name}.walk`)))
  tris.set(`${t.i},${t.j}`, t.tris)
  if (t.tris.length !== levels) throw new Error(`tile ${name}: ${t.tris.length} LODs, the manifest lists ${levels}`)
  const lod = t.tris.map((n, k) => { const m = decodeMesh(read(`tiles/${name}.L${k}.mesh`)); if (m.index.length / 3 !== n) throw new Error(`tile ${name} L${k}: ${m.index.length / 3} triangles, manifest says ${n}`); return m })
  dq.set(`${t.i},${t.j}`, lod)
  t.tris.forEach((n, k) => { meshTris[k] += n })
  const f = existsSync(join(DIR, `tiles/${name}.flora`)) ? decodeFloraTile(read(`tiles/${name}.flora`)) : null
  if (f && (f.i !== t.i || f.j !== t.j)) throw new Error(`flora ${name} names tile ${f.i},${f.j}`)
}
check(true, `${manifest.tiles.length} tiles decode through format.js and mesh.js; triangles per LOD ${meshTris.join(' / ')}`)
// Whether the border points `pl` (Map key -> [x, z, y]) pass within `tol` m of the border point (x, z, y): the distance, in the plane's (along, height) coordinates, to the segment between the nearest points either side along the same plane (`onX`: the plane is x = const).
const within = (pl, onX, x, z, y, tol) => {
  const al = onX ? 1 : 0, a0 = onX ? z : x
  const pts = [...pl.values()].filter((p) => p[onX ? 0 : 1] === (onX ? x : z))
  const lo = pts.filter((p) => p[al] <= a0), hi = pts.filter((p) => p[al] >= a0)
  if (!lo.length || !hi.length) return false
  const aLo = Math.max(...lo.map((p) => p[al])), aHi = Math.min(...hi.map((p) => p[al]))
  for (const p of lo.filter((q) => q[al] === aLo)) for (const q of hi.filter((r) => r[al] === aHi)) {
    const ux = q[al] - p[al], uy = q[2] - p[2], len2 = ux * ux + uy * uy
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((a0 - p[al]) * ux + (y - p[2]) * uy) / len2))
    if (Math.hypot(p[al] + ux * t - a0, p[2] + uy * t - y) <= tol + 1e-3) return true
  }
  return false
}
const T_JUNCTION = 0.02 // m a border vertex may sit off the neighbouring edge that skips it: a collapse leaves collinear vertices only on one side
const bad = { range: [], shrink: [], border: [], wind: [] }
const key3 = (m, v) => `${Math.round((m.x0 + m.pos[v * 3] * m.hstep) * 512)},${m.ybase + m.pos[v * 3 + 1]},${Math.round((m.z0 + m.pos[v * 3 + 2] * m.hstep) * 512)}`
// A tile's border vertices: endpoints of edges lying in a tile plane that exactly one of the tile's triangles uses, not counting triangles wholly in a plane (a wall there lands in one tile only). An edge two triangles share, such as a ridge that touches the plane, is no border: the surface is closed there and the neighbour need not meet it.
const plane = (m, i, j) => {
  const x0 = i * TILE, x1 = x0 + TILE, z0 = j * TILE, z1 = z0 + TILE, out = new Map()
  const X = (v) => m.x0 + m.pos[v * 3] * m.hstep, Z = (v) => m.z0 + m.pos[v * 3 + 2] * m.hstep
  const onPl = (v, w) => (w === 0 ? X(v) === x0 : w === 1 ? X(v) === x1 : w === 2 ? Z(v) === z0 : Z(v) === z1)
  const uses = new Map()
  out.all = new Set()
  out.wall = new Set()
  for (let v = 0; v < m.pos.length / 3; v++) if ([0, 1, 2, 3].some((w) => onPl(v, w))) out.all.add(key3(m, v))
  for (let f = 0; f < m.index.length; f += 3) {
    const t = [m.index[f], m.index[f + 1], m.index[f + 2]]
    if ([0, 1, 2, 3].some((w) => t.every((u) => onPl(u, w)))) { for (const u of t) out.wall.add(key3(m, u)); continue }
    for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3]
      if (![0, 1, 2, 3].some((w) => onPl(a, w) && onPl(b, w))) continue
      const key = a < b ? a * 4294967296 + b : b * 4294967296 + a
      uses.set(key, (uses.get(key) ?? 0) + 1)
      if (uses.get(key) === 1) uses.set(`e${key}`, [a, b])
    }
  }
  for (const [key, n] of uses) if (typeof key === 'number' && n === 1) for (const v of uses.get(`e${key}`)) out.set(key3(m, v), [X(v), Z(v), (m.ybase + m.pos[v * 3 + 1]) / 100])
  return out
}
const planes = new Map()
for (const [k, lod] of dq) {
  const [i, j] = k.split(',').map(Number), n = tris.get(k)
  lod.forEach((m, l) => {
    const d = dequantize(m)
    for (let v = 0; v < d.position.length; v += 3) if (d.position[v] < i * TILE - 1e-9 || d.position[v] > (i + 1) * TILE + 1e-9 || d.position[v + 2] < j * TILE - 1e-9 || d.position[v + 2] > (j + 1) * TILE + 1e-9) { bad.range.push(`${k} L${l}`); break }
    if (l > 0 && n[l] > n[l - 1]) bad.shrink.push(`${k} L${l}`)
    planes.set(`${k},${l}`, plane(m, i, j))
    if (l === 0) for (let f = 0; f < m.index.length; f += 3) {
      const P = d.position, N = d.normal, a = m.index[f] * 3, b = m.index[f + 1] * 3, c = m.index[f + 2] * 3
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
      const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx
      faces++; if (gx * (N[a] + N[b] + N[c]) + gy * (N[a + 1] + N[b + 1] + N[c + 1]) + gz * (N[a + 2] + N[b + 2] + N[c + 2]) > 0) upward++
    }
  })
  const p0 = planes.get(`${k},0`)
  for (let l = 1; l < levels; l++) {
    const pl = planes.get(`${k},${l}`), tol = manifest.borderErr[l]
    if ([...pl.keys()].some((q) => !p0.has(q) && !p0.all.has(q))) { bad.border.push(`${k} L${l} adds a border vertex`); continue }
    const onX = (x) => x === i * TILE || x === (i + 1) * TILE
    // A lone vertex both tiles of a border drop is a feature the simplification removed whole; the seam check proves the two sides agree.
    const droppedByBoth = (q, x, z, l) => { const nb = planes.get(`${x === i * TILE ? i - 1 : x === (i + 1) * TILE ? i + 1 : i},${z === j * TILE ? j - 1 : z === (j + 1) * TILE ? j + 1 : j},${l}`); return nb !== undefined && !nb.has(q) && !nb.all.has(q) }
    if ([...p0].some(([q, [x, z, y]]) => !pl.has(q) && !pl.all.has(q) && !within(pl, onX(x), x, z, y, Math.max(tol, T_JUNCTION, manifest.lods[l])) && !droppedByBoth(q, x, z, l))) bad.border.push(`${k} L${l} strays over ${Math.max(tol, T_JUNCTION, manifest.lods[l])} m`)
  }
}
check(bad.range.length === 0, 'every vertex of every LOD lies inside its tile', bad.range.slice(0, 3).join())
check(bad.shrink.length === 0, 'triangle counts never grow from one LOD to the next', bad.shrink.slice(0, 3).join())
check(bad.border.length === 0, `each LOD's border is LOD0's border (borderErr ${manifest.borderErr.join('/')}): thinned LODs only drop vertices, and the points they drop lie within the LOD's simplification error of the thinned border`, bad.border.slice(0, 3).join())
check(upward / faces > 0.98, 'LOD0 triangles wind counter-clockwise about their vertex normals (front faces out) for 98%+ of faces', `${(100 * upward / faces).toFixed(2)}%`)
check(meshTris[levels - 1] <= 0.2 * meshTris[0], `the coarsest LOD holds at most 20% of LOD0's triangles`, `${(100 * meshTris[levels - 1] / meshTris[0]).toFixed(1)}%`)
const regionAtColumn = (X, Z) => { const t = walk.get(`${Math.floor(X / TILE)},${Math.floor(Z / TILE)}`); return t ? t.region[(Z - Math.floor(Z / TILE) * TILE) * TILE + (X - Math.floor(X / TILE) * TILE)] : NONE }
// Seams: the plane vertices two neighbouring tiles share agree wherever both have terrain on that plane.
let seamPairs = 0, roomSeams = 0, seamVerts = 0, seamMiss = 0
const seamBad = []
for (const [k] of dq) {
  const [i, j] = k.split(',').map(Number)
  for (const [di, dj] of [[1, 0], [0, 1]]) {
    const nk = `${i + di},${j + dj}`
    if (!dq.has(nk)) continue
    for (let l = 0; l < levels; l++) {
      const A = [...planes.get(`${k},${l}`)].filter(([, [x, z]]) => (di ? x === (i + 1) * TILE : z === (j + 1) * TILE)), B = [...planes.get(`${nk},${l}`)].filter(([, [x, z]]) => (di ? x === (i + 1) * TILE : z === (j + 1) * TILE))
      if (!A.length || !B.length) continue
      const along = ([, [x, z]]) => (di ? z : x), lo = Math.max(Math.min(...A.map(along)), Math.min(...B.map(along))), hi = Math.min(Math.max(...A.map(along)), Math.max(...B.map(along)))
      const inB = new Set(B.map(([q]) => q)), inA = new Set(A.map(([q]) => q))
      const mapA = new Map(A), mapB = new Map(B), onX = di === 1
      // A vertex the neighbour holds on the plane without it ending a border edge (a wall lying in the plane lands in one tile only) leaves no crack.
      const allA = planes.get(`${k},${l}`).all, allB = planes.get(`${nk},${l}`).all
      // A vertex ending a wall that lies in the plane is closed by that wall: the neighbour's lower surface meets the wall's foot.
      const wallA = planes.get(`${k},${l}`).wall, wallB = planes.get(`${nk},${l}`).wall
      const off = (q, other) => !within(other, onX, q[1][0], q[1][1], q[1][2], Math.max(manifest.borderErr[l], T_JUNCTION, manifest.lods[l]))
      const miss = [...A.filter((a) => along(a) >= lo && along(a) <= hi && !inB.has(a[0]) && !allB.has(a[0]) && !wallA.has(a[0]) && off(a, mapB)), ...B.filter((b) => along(b) >= lo && along(b) <= hi && !inA.has(b[0]) && !allA.has(b[0]) && !wallB.has(b[0]) && off(b, mapA))]
      seamPairs++
      // A mismatch where the two sides of the plane belong to different rooms is a room seam (two separate fields), not a tile fault.
      const roomSeam = ([, [x, z]]) => { const r1 = regionAtColumn(di ? x - 1 : Math.round(x), di ? Math.round(z) : z - 1), r2 = regionAtColumn(di ? x : Math.round(x), di ? Math.round(z) : z); return r1 !== NONE && r2 !== NONE && r1 !== r2 }
      const real = miss.filter((q) => !roomSeam(q))
      roomSeams += miss.length - real.length; seamVerts += A.length + B.length; seamMiss += real.length
      if (real.length) seamBad.push(`${k}|${nk} L${l}: ${real.length}`)
    }
  }
}
check(seamMiss === 0, `tile seams: neighbouring tiles carry the same border vertices at every LOD, or lie within the LOD's simplification error of the other's border (${seamPairs} borders, ${seamVerts} plane vertices, ${seamMiss} unmatched, ${roomSeams} more differ where two rooms meet)`, seamBad.slice(0, 3).join('; '))
{
  let worst = 0, worstAt = ''
  for (const [k] of dq) {
    const [i, j] = k.split(',').map(Number)
    let s = 0
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const t = tris.get(`${i + a},${j + b}`); if (t) s += t[1] }
    if (s > worst) { worst = s; worstAt = k }
  }
  check(worst <= 120000, 'terrain budget: any 3 x 3 tiles at LOD1 stay under the 120k-triangle view ceiling', `worst ${worst} at tile ${worstAt}`)
}
skip('terrain draw count (about 12-20 draws on one material)', 'a client budget measured by check-world-view and check-game-browser, not by the package')
skip('.water meshes of rivers', 'terra builds no rivers; swamp pools and channels are checked below, the sea is the sea plane')

// ---- swamp water: field.swamp's pools and channels in the walk water tables and the .water sheets.
section('swamp water')
{
  const swampRooms = world.graph.rooms.filter((r) => r.biome === 'swamp' && world.baked.includes(r.id)).map((r) => r.id)
  const kindsIn = { pool: 0, channel: 0 }, foreign = []
  const waterTiles = manifest.tiles.filter((t) => manifest.files[`tiles/${tileName(t.i, t.j)}.water`] !== undefined)
  for (const [k, t] of walk) for (let c = 0; c < COLUMNS; c++) {
    if (t.water[c] === NONE) continue
    const w = t.waters[t.water[c]]
    if (w.kind === 'pool' || w.kind === 'channel') { kindsIn[w.kind]++; if (!swampRooms.includes(t.region[c])) foreign.push(`${k}:${c}`) }
  }
  if (swampRooms.length === 0) skip('swamp water tables and .water sheets', 'no swamp room is baked in this package')
  else {
    check(kindsIn.pool > 0 && kindsIn.channel > 0, `the swamp rooms' walk water tables carry pools and channels (${kindsIn.pool} pool columns, ${kindsIn.channel} channel columns in rooms ${swampRooms.join()})`)
    check(foreign.length === 0, 'pool and channel water appears only in swamp rooms', foreign.slice(0, 3).join())
    let bad = [], sheets = 0, quads = 0
    for (const t of waterTiles) {
      const key = `${t.i},${t.j}`, m = decodeMesh(read(`tiles/${tileName(t.i, t.j)}.water`)), d = dequantize(m), levels = new Set(walk.get(key).waters.map((w) => Math.round(w.y * 100)))
      sheets++; quads += m.index.length / 6
      for (let v = 1; v < d.position.length; v += 3) if (!levels.has(Math.round(d.position[v] * 100))) { bad.push(`${key}: y ${d.position[v].toFixed(2)} is no level of its water table`); break }
      for (let f = 0; f < m.index.length; f += 3) { const P = d.position, a = m.index[f] * 3, b = m.index[f + 1] * 3, c = m.index[f + 2] * 3; if ((P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]) <= 0) { bad.push(`${key}: a sheet triangle faces down`); break } }
    }
    check(sheets > 0 && bad.length === 0, `each .water sheet sits at its tile's water-table levels and faces up (${sheets} sheets, ${quads} quads)`, bad.slice(0, 3).join('; '))
    const dry = [...walk].filter(([k, t]) => t.waters.some((w) => w.kind !== 'sea') && manifest.files[`tiles/${tileName(...k.split(',').map(Number))}.water`] === undefined)
    check(dry.length === 0, 'every tile whose water table holds pools or channels has a .water sheet', dry.slice(0, 3).map(([k]) => k).join())
  }
}

// ---- far mesh and rasters.
section('far mesh and rasters')
{
  const m = decodeMesh(read('far.mesh')), d = dequantize(m)
  check(m.index.length > 0 && m.pos.length > 0, `far.mesh decodes: ${m.pos.length / 3} vertices, ${m.index.length / 3} triangles`)
  let up = 0
  for (let f = 0; f < m.index.length; f += 3) { const P = d.position, a = m.index[f] * 3, b = m.index[f + 1] * 3, c = m.index[f + 2] * 3; if ((P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]) > 0) up++ }
  check(up === m.index.length / 3, 'every far.mesh triangle winds upward')
  const cover = decodeRaster(read('cover.bin')), corrupt = decodeRaster(read('corrupt.bin'))
  const b = manifest.bounds
  check(cover.x0 === b.x0 && cover.z0 === b.z0 && cover.w * cover.cell === b.x1 - b.x0 && cover.h * cover.cell === b.z1 - b.z0 && corrupt.w === cover.w && corrupt.h === cover.h, 'cover.bin and corrupt.bin span the manifest bounds on the same grid')
  let treeCells = 0
  for (let c = 0; c < cover.data.length; c++) if (cover.data[c] > 0) treeCells++
  check(treeCells > 0, 'cover.bin marks the cells under tree canopy', `${treeCells} of ${cover.data.length} cells`)
  const corruptRooms = new Set(world.corruption.rooms)
  let wrongCells = 0, setCells = 0
  for (let c = 0; c < corrupt.data.length; c++) {
    const x = corrupt.x0 + ((c % corrupt.w) + 0.5) * corrupt.cell, z = corrupt.z0 + (((c / corrupt.w) | 0) + 0.5) * corrupt.cell
    const t = walk.get(`${Math.floor(x / TILE)},${Math.floor(z / TILE)}`)
    const region = t ? t.region[(Math.floor(z) - Math.floor(z / TILE) * TILE) * TILE + (Math.floor(x) - Math.floor(x / TILE) * TILE)] : NONE
    if (corrupt.data[c] > 0) { setCells++; if (!corruptRooms.has(region) && !world.corruption.zones.some((q) => Math.hypot(x - q.x, z - q.z) <= q.r)) wrongCells++ }
  }
  check(wrongCells === 0, 'every corrupt.bin cell lies in a wholly corrupted room or a corruption zone disc', `${setCells} cells set, ${wrongCells} outside`)
  void rasterAt
}
skip('signposts beyond the towns\' own, wrecks beyond the opening\'s', 'world.signposts and world.wrecks are empty: towns carry their own signposts, and the opening wreck is places.wreck')

// ---- the global span structure for the walk checks.
section('walk')
const tileKeys = [...walk.keys()], tix = new Map(tileKeys.map((k, n) => [k, n]))
const NT = tileKeys.length, off = new Uint32Array(NT + 1)
tileKeys.forEach((k, n) => { off[n + 1] = off[n] + walk.get(k).start[COLUMNS] })
const SP = off[NT], gtop = new Float32Array(SP), gceil = new Float32Array(SP), gslide = new Uint8Array(SP), gwater = new Float32Array(SP).fill(NaN), colOf = new Uint32Array(SP)
const start = new Uint32Array(NT * (COLUMNS + 1)), nb = new Int32Array(NT * 4).fill(-1)
tileKeys.forEach((k, n) => {
  const t = walk.get(k), [i, j] = k.split(',').map(Number)
  nb[n * 4] = tix.get(`${i + 1},${j}`) ?? -1; nb[n * 4 + 1] = tix.get(`${i - 1},${j}`) ?? -1; nb[n * 4 + 2] = tix.get(`${i},${j + 1}`) ?? -1; nb[n * 4 + 3] = tix.get(`${i},${j - 1}`) ?? -1
  for (let c = 0; c <= COLUMNS; c++) start[n * (COLUMNS + 1) + c] = off[n] + t.start[c]
  for (let c = 0; c < COLUMNS; c++) for (let s = t.start[c]; s < t.start[c + 1]; s++) {
    const g = off[n] + s
    gtop[g] = t.top[s]; gceil[g] = t.ceil[s]; gslide[g] = t.slide[s]; colOf[g] = n * COLUMNS + c
    if (t.water[c] !== NONE) gwater[g] = t.waters[t.water[c]].y
  }
})
const columnSpans = (X, Z) => {
  const n = tix.get(`${Math.floor(X / TILE)},${Math.floor(Z / TILE)}`)
  if (n === undefined) return null
  const c = (Z - Math.floor(Z / TILE) * TILE) * TILE + (X - Math.floor(X / TILE) * TILE)
  return { n, c, from: start[n * (COLUMNS + 1) + c], to: start[n * (COLUMNS + 1) + c + 1] }
}
// The span within `tol` m in height of y, in the column at (x, z) or, with `reach` > 0, the nearest such column within `reach` m (a trunk or a wall leaves its own column empty).
const spanNear = (x, y, z, tol, reach = 0) => {
  let best = -1, bd = Infinity
  for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
    const col = columnSpans(Math.round(x) + dx, Math.round(z) + dz)
    if (col === null) continue
    for (let s = col.from; s < col.to; s++) { const d = Math.abs(gtop[s] - y) + Math.hypot(dx, dz) * 1e-3; if (Math.abs(gtop[s] - y) <= tol && d < bd) { bd = d; best = s } }
  }
  return best
}
const regionOf = (s) => walk.get(tileKeys[(colOf[s] / COLUMNS) | 0]).region[colOf[s] % COLUMNS]
// Hop links: ladders both ways, ropes a to b.
const links = new Map()
const linkSpan = (a, b) => { if (!links.has(a)) links.set(a, []); links.get(a).push(b) }
let hopCount = 0
for (const [k, t] of walk) for (const h of t.hops) {
  const a = spanNear(h.a.x, h.a.y, h.a.z, 0.6), b = spanNear(h.b.x, h.b.y, h.b.z, 0.6)
  if (a < 0 || b < 0) throw new Error(`tile ${k}: a ${h.kind} hop has no span at its ${a < 0 ? 'a' : 'b'} end`)
  linkSpan(a, b); if (h.kind === 'ladder') linkSpan(b, a)
  hopCount++
}
const DRY = { parasail: false, swim: false }, SWIM = { parasail: false, swim: true }
const A = { top: 0, ceil: 0, slide: 0, water: null }, B = { top: 0, ceil: 0, slide: 0, water: null }
const setSpan = (S, s, wet) => { S.top = gtop[s]; S.ceil = gceil[s]; S.slide = gslide[s]; S.water = wet && gwater[s] === gwater[s] ? gwater[s] : null }
function flood(from, ctx, wet) {
  const seen = new Uint8Array(SP), queue = [from]
  seen[from] = 1
  while (queue.length) {
    const s = queue.pop(), n = (colOf[s] / COLUMNS) | 0, c = colOf[s] % COLUMNS, cx = c & 63, cz = c >> 6
    setSpan(A, s, wet)
    for (let d = 0; d < 4; d++) {
      let m = n, q
      if (d === 0) { if (cx < 63) q = c + 1; else { m = nb[n * 4]; q = c - 63 } }
      else if (d === 1) { if (cx > 0) q = c - 1; else { m = nb[n * 4 + 1]; q = c + 63 } }
      else if (d === 2) { if (cz < 63) q = c + 64; else { m = nb[n * 4 + 2]; q = c - 63 * 64 } }
      else if (cz > 0) q = c - 64; else { m = nb[n * 4 + 3]; q = c + 63 * 64 }
      if (m < 0) continue
      for (let t = start[m * (COLUMNS + 1) + q], e = start[m * (COLUMNS + 1) + q + 1]; t < e; t++) {
        if (seen[t]) continue
        setSpan(B, t, wet)
        if (!hop(A, B, ctx).ok) continue
        seen[t] = 1; queue.push(t)
      }
    }
    const L = links.get(s)
    if (L) for (const t of L) if (!seen[t]) { seen[t] = 1; queue.push(t) }
  }
  return seen
}
console.log(`  note: ${SP} spans in ${NT} walk tiles, ${hopCount} ladder, rope or drop hops`)

// ---- the island-joined flood equals the walk graph's closure.
const BOTH = new Set(['path', 'hidden', 'bridge', 'ladder', 'door'])
const nodes = world.walk.nodes, nodeSpan = new Map()
for (const d of nodes) {
  const s = spanNear(d.x, d.y, d.z, 0.75)
  if (s < 0) throw new Error(`walk node ${d.id}: no span within 0.75 m of its height at (${d.x}, ${d.z})`)
  if (regionOf(s) !== d.room) throw new Error(`walk node ${d.id}: its column belongs to room ${regionOf(s)}, not ${d.room}`)
  nodeSpan.set(d.id, s)
}
const out = new Map(nodes.map((d) => [d.id, []]))
for (const e of world.walk.edges) { out.get(e.a).push(e.b); if (BOTH.has(e.kind)) out.get(e.b).push(e.a) }
const closure = (id) => { const seen = new Set([id]), st = [id]; while (st.length) for (const m of out.get(st.pop())) if (!seen.has(m)) { seen.add(m); st.push(m) } return seen }
const closures = new Map(nodes.map((d) => [d.id, closure(d.id)]))
{
  const groups = new Map()
  for (const d of nodes) { const sig = [...closures.get(d.id)].sort().join('|'); if (!groups.has(sig)) groups.set(sig, []); groups.get(sig).push(d.id) }
  const picked = new Set([...groups.values()].map((g) => g[0]))
  const rest = nodes.map((d) => d.id).filter((id) => !picked.has(id))
  const stride = Math.max(1, Math.floor(rest.length / Math.max(0, o.floods - picked.size)))
  for (let k = 0; k < rest.length && picked.size < Math.max(o.floods, groups.size); k += stride) picked.add(rest[k])
  if (nodes.length <= o.floods) nodes.forEach((d) => picked.add(d.id))
  const mismatches = []
  const t0 = Date.now()
  for (const id of picked) {
    const seen = flood(nodeSpan.get(id), DRY, false), want = closures.get(id)
    for (const m of nodes) if ((seen[nodeSpan.get(m.id)] === 1) !== want.has(m.id)) mismatches.push(`${id} ${seen[nodeSpan.get(m.id)] ? 'reaches' : 'cannot reach'} ${m.id}`)
  }
  check(mismatches.length === 0, `the span flood under hop() from ${picked.size} of ${nodes.length} nodes (${groups.size} closure classes, each represented) reaches exactly each node's walk-graph closure`, `${((Date.now() - t0) / 1000).toFixed(0)} s${mismatches.length ? `; ${mismatches.slice(0, 3).join('; ')}` : ''}`)
  if (picked.size < nodes.length) console.log(`  note: sampled ${picked.size} of ${nodes.length} sources (--floods ${o.floods}); the fixture floods them all`)
}

// ---- door seams.
const doors = world.walk.edges.filter((e) => e.kind === 'door')
{
  const node = new Map(nodes.map((d) => [d.id, d]))
  const dys = doors.map((e) => Math.abs(node.get(e.a).y - node.get(e.b).y))
  const roomPairs = new Set(doors.map((e) => [node.get(e.a).room, node.get(e.b).room].sort((a, b) => a - b).join('-')))
  const want = new Set(world.graph.edges.filter((e) => world.baked.includes(e.a) && world.baked.includes(e.b)).map((e) => [e.a, e.b].sort((a, b) => a - b).join('-')))
  check([...want].every((p) => roomPairs.has(p)) && doors.every((e) => node.get(e.a).room !== node.get(e.b).room), `door edges join every pair of baked neighbouring rooms (${doors.length} doors over ${want.size} pairs)`)
  const joined = doors.filter((e) => { const seen = flood(nodeSpan.get(e.a), DRY, false); return seen[nodeSpan.get(e.b)] !== 1 })
  check(joined.length === 0, 'the ground of each door joins: the flood crosses from one room\'s exit node to the other\'s', joined.slice(0, 3).map((e) => `${e.a}-${e.b}`).join())
  check(Math.max(0, ...dys) <= 2, 'the two sides of a door meet within 2 m in height', `worst ${Math.max(0, ...dys).toFixed(2)} m over ${dys.length} doors`)
  const doorFlag = doors.flatMap((e) => [e.a, e.b]).filter((id) => { const s = nodeSpan.get(id), n = (colOf[s] / COLUMNS) | 0; return !(walk.get(tileKeys[n]).flags[colOf[s] % COLUMNS] & FLAG.door) })
  check(doorFlag.length === 0, `FLAG.door stands on the column of every door node (${doors.length * 2} nodes)`, doorFlag.slice(0, 3).join())
}

// ---- the sea.
section('sea and the opening route')
const { spawn } = world.places
const spawnSpan = spanNear(spawn.x, spawn.y, spawn.z, 0.8)
check(spawnSpan >= 0 && regionOf(spawnSpan) === spawn.room && spawn.room === world.content.opening.wreckRoom, 'the spawn stands on a span of the wreck room')
const wet = flood(spawnSpan, DRY, true)
{
  let under = 0, reached = 0
  for (let s = 0; s < SP; s++) if (wet[s]) { reached++; if (gwater[s] === gwater[s] && gwater[s] - gtop[s] > MOVE.wade + 1e-6) under++ }
  check(under === 0 && reached > 1000, 'nothing walked under the sea: from the spawn, without swimming, no reached span lies under more than 1 m of water', `${reached} spans reached, ${under} too deep`)
  const drowned = nodes.filter((d) => d.y < -MOVE.wade)
  check(drowned.length === 0, 'no walk-graph node lies under the sea', drowned.slice(0, 3).map((d) => d.id).join())
  check(world.sea === 0 && manifest.sea === 0, 'sea level is 0 in the manifest and the world')
}
const first = world.places.towns.find((t) => t.first)
{
  const edge = world.graph.edges[world.content.opening.edge]
  check(edge.lock === null && world.content.locks.every((l) => l.edge !== edge.id), `the opening edge ${edge.id} (rooms ${edge.a}-${edge.b}) is unlocked`)
  const reach = new Set([world.content.opening.wreckRoom]), st = [world.content.opening.wreckRoom]
  while (st.length) { const r = st.pop(); for (const e of world.graph.edges) { if (e.lock !== null) continue; for (const [u, v] of [[e.a, e.b], [e.b, e.a]]) if (u === r && !reach.has(v) && !(e.oneWay && e.a !== r)) { reach.add(v); st.push(v) } } }
  check(first !== undefined && reach.has(first.room), 'the room graph joins the wreck room to the first town through unlocked edges')
  const ts = spanNear(first.x, first.y, first.z, 0.8)
  check(ts >= 0 && wet[ts] === 1, 'the spawn walks to the first town\'s plaza under hop() with no swimming, parachute, lock or fall past three metres', ts < 0 ? 'no span at the plaza' : '')
}

// ---- every place on a reachable span in its own region.
section('places')
{
  const full = flood(spawnSpan, SWIM, true), P = world.places
  const recs = []
  const add = (kind, r, tol = 0.8, reach = 0) => recs.push({ kind, id: r.id ?? r.node ?? kind, x: r.x, y: r.y, z: r.z, room: r.room, tol, reach })
  for (const k of ['spawn', 'wreck', 'survivor', 'hut']) add(k, P[k])
  if (P.vault) add('vault', P.vault)
  for (const k of ['towns', 'settlements', 'ruins', 'hermitages', 'labyrinths', 'mouths']) for (const r of P[k]) add(k, r)
  for (const r of P.portals) add('portals', r)
  for (const z of world.corruption.zones) add('zone seed', { ...z.seed, id: z.id, room: z.room })
  for (const r of P.guardians) add('guardians', r)
  for (const t of P.towns) {
    for (const b of t.buildings) add('building door', { id: `${t.id}:${b.trade ?? b.kind}`, room: t.room, x: b.door.x, y: b.y, z: b.door.z }, 1.5, 3)
    for (const s of t.signposts) add('signpost', { ...s, id: `${t.id}:${s.node}`, room: t.room }, 0.8, 2)
  }
  for (const r of P.hutTrees) add('hutTree', { ...r, id: 'hut tree', room: P.hut.room }, 0.8, 2)
  const lost = [], stray = []
  for (const r of recs) {
    const s = spanNear(r.x, r.y, r.z, r.tol, r.reach)
    if (s < 0) { lost.push(`${r.kind}:${r.id} (no span within ${r.reach} columns and ${r.tol} m of y ${r.y.toFixed(1)})`); continue }
    if (regionOf(s) !== r.room) stray.push(`${r.kind}:${r.id} in room ${regionOf(s)}, not ${r.room}`)
    else if (!full[s]) lost.push(`${r.kind}:${r.id} (unreachable)`)
  }
  check(lost.length === 0 && stray.length === 0, `every place, guardian, building and signpost (${recs.length} records) stands on a reachable span in its own room`, [...lost, ...stray].slice(0, 4).join('; '))
  const byKind = {}
  for (const r of recs) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1
  console.log(`  note: ${Object.entries(byKind).map(([k, v]) => `${v} ${k}`).join(', ')}`)
  check(P.guardians.length === world.content.guardians.filter((g) => world.baked.includes(g.room)).length || world.baked.length < world.graph.rooms.length, 'every content guardian of the baked rooms has a sited record')
}

// ---- portals, corruption zones, roads and room bounds.
section('portals, zones, roads and room bounds')
{
  const baked = new Set(world.baked), P = world.places
  const poisOf = (kind) => world.content.rooms.filter((r) => baked.has(r.id)).flatMap((r) => r.pois.filter((p) => p.kind === kind).map(() => r.id))
  check(P.portals.length === poisOf('portal').length && P.portals.every((p) => baked.has(p.room)), `places.portals holds one record per portal poi of the baked rooms (${P.portals.length})`)
  const perBiome = {}
  for (const p of P.portals) perBiome[p.biome] = (perBiome[p.biome] ?? 0) + 1
  check(Object.values(perBiome).every((n) => n === 3) || world.baked.length < world.graph.rooms.length, 'a full island holds three portals per biome', JSON.stringify(perBiome))
  const guarded = world.content.rooms.filter((r) => baked.has(r.id)).flatMap((r) => r.pois.filter((p) => p.kind === 'corruption' && !p.whole).map(() => r.id))
  const Z = world.corruption.zones
  check(Z.length === guarded.length && Z.every((z) => baked.has(z.room) && z.glades.length >= 1 && z.glades.length <= 3 && z.r > 0), `corruption.zones holds one 1-3 glade disc per partial corruption poi of the baked rooms (${Z.length})`)
  const flagAt = (X, Z2) => { const c = columnSpans(X, Z2); return c === null || c.to === c.from ? null : walk.get(tileKeys[c.n]).flags[c.c] }
  const corruptRooms = new Set(world.corruption.rooms)
  let missing = 0, stray = 0, marked = 0
  for (const [k, t] of walk) {
    const [i, j] = k.split(',').map(Number)
    for (let c = 0; c < COLUMNS; c++) {
      if (t.start[c] === t.start[c + 1]) continue
      const X = i * TILE + (c & 63), Z2 = j * TILE + (c >> 6), want = corruptRooms.has(t.region[c]) || Z.some((z) => Math.hypot(X - z.x, Z2 - z.z) <= z.r), has = (t.flags[c] & FLAG.corrupt) !== 0
      if (want && !has) missing++
      if (has && !want) stray++
      if (has) marked++
    }
  }
  check(missing === 0 && stray === 0 && marked > 0, 'FLAG.corrupt marks exactly the columns of wholly corrupted rooms and zone discs', `${marked} marked, ${missing} missing, ${stray} stray`)

  // Roads.
  const R = world.roads, nodeIds = new Set(nodes.map((d) => d.id))
  const towns = P.towns.map((t) => `r${t.room}:${t.glade}`)
  const parent = new Map(towns.map((id) => [id, id]))
  const find = (a) => { while (parent.get(a) !== a) a = parent.get(a); return a }
  for (const r of R) if (parent.has(r.a) && parent.has(r.b)) parent.set(find(r.a), find(r.b))
  const comps = new Set(towns.map(find)).size
  check(towns.every((id) => nodeIds.has(id)) && R.every((r) => r.pts.length >= 2 && parent.has(r.a) && parent.has(r.b)), `every road joins two towns' walk nodes (${R.length} roads over ${towns.length} towns)`)
  check(comps === 1 || world.baked.length < world.graph.rooms.length, 'the roads connect every town into one network', `${comps} components`)
  const dense = new Map(), cellKey = (X, Z2) => `${X},${Z2}`
  let flagless = 0, roadPts = 0
  for (const r of R) for (let k = 0; k < r.pts.length; k++) {
    const [x, , z] = r.pts[k], [bx, , bz] = r.pts[Math.min(k + 1, r.pts.length - 1)], L = Math.max(1, Math.ceil(Math.hypot(bx - x, bz - z) * 2))
    for (let q = 0; q < L; q++) { const px = x + ((bx - x) * q) / L, pz = z + ((bz - z) * q) / L, key = cellKey(Math.round(px), Math.round(pz)); if (!dense.has(key)) dense.set(key, []); dense.get(key).push([px, pz]) }
    const f = flagAt(Math.round(x), Math.round(z)); roadPts++
    if (f !== null && !(f & FLAG.road)) flagless++
  }
  check(flagless === 0, `FLAG.road stands on every road point that has ground (${roadPts} points)`, `${flagless} bare`)
  let roadCols = 0, farRoad = 0
  for (const [k, t] of walk) {
    const [i, j] = k.split(',').map(Number)
    for (let c = 0; c < COLUMNS; c++) {
      if (!(t.flags[c] & FLAG.road)) continue
      roadCols++
      const X = i * TILE + (c & 63), Z2 = j * TILE + (c >> 6)
      let near = false
      for (let dz = -1; dz <= 1 && !near; dz++) for (let dx = -1; dx <= 1 && !near; dx++) near = (dense.get(cellKey(X + dx, Z2 + dz)) ?? []).some(([px, pz]) => Math.hypot(px - X, pz - Z2) <= 1.01)
      if (!near) farRoad++
    }
  }
  check(farRoad === 0 && (R.length === 0 || roadCols > 0), 'FLAG.road marks only columns within 1 m of a road', `${roadCols} columns, ${farRoad} far`)

  // Room bounds.
  const RB = new Map(world.roomBounds.map((b) => [b.room, b]))
  const outside = []
  for (const [k, t] of walk) {
    const [i, j] = k.split(',').map(Number)
    for (let c = 0; c < COLUMNS; c++) {
      if (t.start[c] === t.start[c + 1]) continue
      const b = RB.get(t.region[c]), X = i * TILE + (c & 63), Z2 = j * TILE + (c >> 6)
      if (b === undefined || X < b.x0 || X >= b.x1 || Z2 < b.z0 || Z2 >= b.z1) { outside.push(`room ${t.region[c]} at ${X},${Z2}`); break }
    }
  }
  check(RB.size === world.baked.length && world.baked.every((r) => RB.has(r)) && outside.length === 0, `roomBounds holds a box for each of the ${world.baked.length} baked rooms and every walk column lies in its room's box`, outside.slice(0, 3).join('; '))
}

// ---- PocketHost.
section('PocketHost and the quest line')
{
  const P = world.places
  const enchanter = P.towns.filter((t) => t.buildings.some((b) => b.trade === 'enchanter'))
  check(enchanter.length > 0 && P.towns.filter((t) => t.first).length === 1 && P.spawn.id === 'opening', `the opening is sited and ${enchanter.length} of ${P.towns.length} towns carry an enchanter`)
  const surfaceOf = (x, z) => { const c = columnSpans(Math.round(x), Math.round(z)); return c !== null && c.to > c.from ? gtop[c.to - 1] : 5 }
  if (P.towns.length < 6) skip('PocketHost elder and the maker\'s town', `${P.towns.length} sited towns; PocketHost needs a cast across 6 and would borrow stand-ins, which would pass without testing the package (the package towns carry no npc roles; the elder comes from the v2 layout)`)
  else {
    const layers = { paths: { riverLevelAt: () => null, nearest: () => null }, snow: { base: 1e9 }, lakes: { lakes: new Map() } }
    const sites = P.towns.map((t) => ({ id: t.id, x: t.x, y: t.y, z: t.z, biome: t.biome }))
    const laid = layoutTowns({ sites, roadPlan: { nodes: [], ways: [] }, surface: surfaceOf, layers, seed: world.seed }).towns
    nameTowns(laid, { seed: world.seed })
    const settlements = P.settlements.map((s) => ({ ...s }))
    nameSettlements(settlements, { seed: world.seed, taken: laid.map((t) => t.name) })
    const regionAt = (p) => { const c = columnSpans(Math.round(p.x), Math.round(p.z)); return c === null ? world.content.opening.wreckRoom : walk.get(tileKeys[c.n]).region[c.c] }
    let host = null, err = null
    try { host = new PocketHost(new TalkWorld(world.seed, laid), { biomeOf: (p) => world.content.rooms[regionAt(p)].biome, settlements, caves: P.mouths.map((m) => ({ x: m.x, z: m.z })), hermit: null, recluses: [], sites: [], hut: P.hut, opening: P.spawn, vault: P.vault ? { x: P.vault.x, z: P.vault.z } : { x: P.spawn.x, z: P.spawn.z }, held: () => ({}), slots: () => 8, take: () => {}, deliver: () => {}, night: () => {} }) } catch (e) { err = e }
    check(err === null && host !== null && host.markTown !== undefined && host.guildTown !== undefined, 'PocketHost builds over the package: a human town with an enchanter and one with an elder', err ? err.message : '')
  }
}

// ---- guardians and locks solve in order.
section('locks and guardians')
{
  const { edges } = world.graph, locks = world.content.locks, opened = new Set()
  const reachable = () => { const seen = new Set([world.graph.start]), st = [world.graph.start]; while (st.length) { const r = st.pop(); for (const e of edges) { if (e.lock !== null && !opened.has(e.lock)) continue; for (const [u, v] of [[e.a, e.b], [e.b, e.a]]) if (u === r && !seen.has(v) && !(e.oneWay && e.a !== r)) { seen.add(v); st.push(v) } } } return seen }
  const touches = (l, seen) => seen.has(edges[l.edge].a) || seen.has(edges[l.edge].b)
  const people = locks.filter((l) => l.kind !== 'guardian').sort((a, b) => a.order - b.order), guards = locks.filter((l) => l.kind === 'guardian')
  let problem = null
  const settle = () => { let moved = true; while (moved) { moved = false; const seen = reachable(); for (const l of guards) if (!opened.has(l.id) && touches(l, seen)) { opened.add(l.id); moved = true } } }
  settle()
  for (const l of people) {
    const seen = reachable()
    if (!touches(l, seen)) { problem = `lock ${l.id} (order ${l.order}) is not reachable when its turn comes`; break }
    if (l.key !== null && !seen.has(l.key)) { problem = `lock ${l.id} (order ${l.order}) needs a key in room ${l.key}, which is not reachable yet`; break }
    opened.add(l.id)
    settle()
  }
  check(problem === null && locks.every((l) => opened.has(l.id)), `all ${locks.length} locks open in order: ${people.length} keyed, ${guards.length} guardian; each key is reachable before its door`, problem ?? '')
  const orders = people.map((l) => l.order)
  check(orders.every((v, k) => k === 0 || v >= orders[k - 1]) && new Set(orders).size === orders.length, 'lock orders are distinct')
  if (world.content.guardians.every((g) => !world.baked.includes(g.room))) skip('guardian sites on the baked ground', 'no guardian stands in a baked room of this package')
}

// ---- byte-identical rebake.
section('rebake')
{
  const mode = o.rebake || (manifest.baked.length <= 6 ? 'cold' : 'warm')
  if (mode === 'skip') skip('byte-identical rebake', '--rebake skip')
  else {
    const dir = join(ROOT, 'tmp/world-rebake')
    rmSync(dir, { recursive: true, force: true })
    const env = { ...process.env }
    if (mode === 'cold') { env.WORLD_CACHE = join(ROOT, 'tmp/world-cache-rebake'); rmSync(env.WORLD_CACHE, { recursive: true, force: true }) }
    const args = [join(ROOT, 'scripts/bake/world.mjs'), '--seed', manifest.seed, '--rooms', manifest.rooms, '--relief', manifest.relief, '--out', dir]
    if (manifest.only !== '') args.push('--only', manifest.only)
    const r = spawnSync(process.execPath, args, { env, encoding: 'utf8', maxBuffer: 1 << 26 })
    if (r.status !== 0) throw new Error(`rebake failed:\n${r.stderr.slice(-1500)}`)
    const again = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
    const same = Object.keys(manifest.files).every((f) => again.files[f] && again.files[f].hash === manifest.files[f].hash) && Object.keys(again.files).length === listed.length
    check(same && readFileSync(join(dir, 'manifest.json')).equals(read('manifest.json')), `${mode === 'cold' ? 'a cold rebake from an empty stage cache' : 'a rebake from the stage cache'} writes byte-identical files and manifest (${listed.length} files)`)
    rmSync(dir, { recursive: true, force: true })
    if (mode === 'cold') rmSync(env.WORLD_CACHE, { recursive: true, force: true })
  }
}

console.log(failed ? `\n${failed} FAIL, ${skipped} skipped` : `\nall ok, ${skipped} skipped`)
process.exit(failed ? 1 : 0)
