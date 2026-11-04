// The world package formats (src/world/format.js; design/pocket/systems/v5-client.md §A): tile math, manifest and world.json checks that name the faulty path, and the .walk and .flora codecs round-tripping a real lab patch's spans and synthetic fixtures.
import { FORMAT, TILE, COLUMNS, NONE, FLAG, tileOf, columnOf, columnXZ, tileName, validateManifest, validateWorld, encodeWalkTile, decodeWalkTile, encodeFloraTile, decodeFloraTile } from '../src/world/format.js'
import { LAB } from '../src/v5/lab-graph.js'
import { sculpt } from '../src/v5/sculpt.js'
import { spans } from '../src/v5/verify.js'
import { hop } from '../src/v5/move.js'

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const throws = (f, has) => { try { f() } catch (e) { return e.message.includes(has) ? e.message : `wrong error: ${e.message}` } return 'did not throw' }
const clone = (o) => JSON.parse(JSON.stringify(o))

// Tile math
const t1 = tileOf(63.4, 0), t2 = tileOf(63.6, 0), t3 = tileOf(-0.6, -64)
check(t1.i === 0 && t2.i === 1 && t3.i === -1 && t3.j === -1, `columns sit on whole metres: x 63.4 in tile ${t1.i}, 63.6 in ${t2.i}, (-0.6, -64) in (${t3.i}, ${t3.j})`)
let inverse = 0
for (let k = 0; k < 2000; k++) {
  const x = Math.round(Math.sin(k * 12.9898) * 3000), z = Math.round(Math.cos(k * 78.233) * 3000), c = columnOf(x, z), p = columnXZ(c.i, c.j, c.c)
  if (p.x === x && p.z === z && c.c >= 0 && c.c < COLUMNS) inverse++
}
check(inverse === 2000, `columnXZ inverts columnOf over 2000 points either side of 0 (${inverse})`)
check(tileName(-3, 2) === 't-3_2', `tile names carry their sign: ${tileName(-3, 2)}`)

// Manifest
const manifest = { format: FORMAT, key: 'k1', seed: 1, rooms: 2, relief: 1, sea: 0, bounds: { x0: 0, z0: 0, x1: 128, z1: 64 }, tile: TILE, lods: [0, 1], borderErr: [0, 0.1], tiles: [{ i: 0, j: 0, tris: [9000, 2000] }], files: { 'world.json': { bytes: 10, hash: 'ab' } } }
check(validateManifest(clone(manifest), 'k1').key === 'k1' && validateManifest(clone(manifest), null).key === 'k1', 'a well-formed manifest passes, with its key or with null')
check(throws(() => validateManifest(clone(manifest), 'k2'), 'key k1, want k2').startsWith('manifest: key'), 'a manifest of another key throws')
check(throws(() => validateManifest({ ...clone(manifest), format: FORMAT + 1 }, null), `this client reads ${FORMAT}`).startsWith('manifest: format'), 'a manifest of another format throws')
check(throws(() => validateManifest({ ...clone(manifest), tile: 32 }, null), 'm tiles').includes('manifest.tile'), 'a manifest of another tile size throws')
{ const m = clone(manifest); delete m.bounds.x1; const e = throws(() => validateManifest(m, null), 'manifest.bounds.x1: missing'); check(e.startsWith('manifest.bounds.x1: missing'), `a missing field names its path: ${e}`) }
{ const m = clone(manifest); m.tiles[0].tris[1] = 2.5; const e = throws(() => validateManifest(m, null), 'manifest.tiles[0].tris[1]'); check(e.includes('want an integer, got 2.5'), `an ill-typed field names its path: ${e}`) }
{ const m = clone(manifest); delete m.borderErr; check(throws(() => validateManifest(m, null), 'manifest.borderErr: missing').startsWith('manifest.borderErr: missing'), 'a manifest from before border thinning (no borderErr) throws, so it is rebaked') }
check(throws(() => validateManifest(clone(manifest)), 'pass the expected key').includes('validateManifest'), 'validateManifest without a key argument throws')

// world.json: a two-room fixture with every field the schema pins.
const P = (id, room, more = {}) => ({ id, room, x: 1, y: 2, z: 3, ...more })
const world = {
  format: FORMAT, key: 'k1', seed: 1, sea: 0,
  graph: { start: 0, rooms: [{ id: 0, biome: 'forest', tier: 1, exits: [0] }, { id: 1, biome: 'forest', tier: 1, exits: [0] }], edges: [{ id: 0, a: 0, b: 1, kind: 'path', oneWay: false, lock: null }] },
  walk: { nodes: [{ id: 'r0:x0', room: 0, kind: 'exit', x: 60, y: 3, z: 10 }, { id: 'r1:x0', room: 1, kind: 'exit', x: 70, y: 3, z: 10 }, { id: 'r1:g1', room: 1, kind: 'glade', x: 90, y: 5, z: 20 }], edges: [{ a: 'r0:x0', b: 'r1:x0', kind: 'door', w: 8 }, { a: 'r1:x0', b: 'r1:g1', kind: 'path', w: 12 }] },
  content: {
    opening: { wreckRoom: 0, townRoom: 1, edge: 0 },
    rooms: [0, 1].map((id) => ({ id, biome: 'forest', tier: 1, level: { lo: 1, hi: 2 }, coast: true, safe: id === 1, corrupt: false, hard: false, apex: [], pois: [{ kind: id ? 'town' : 'wreck', size: id ? 'major' : 'medium' }] })),
    guardians: [], locks: [],
  },
  places: {
    spawn: P('opening', 0, { nx: 1, nz: 0 }), wreck: P('4,5', 0, { nx: 1, nz: 0 }), survivor: P('survivor', 0, { yaw: 0 }), hut: P('hut', 0, { r: 6, yaw: 0, floor: 2.4 }),
    hutTrees: [{ x: 1, y: 2, z: 3, kind: 'oak-proc', existing: false }],
    towns: [P('town0', 1, { biome: 'forest', first: true, glade: 'g1', disc: { x: 90, z: 20, r: 40 }, buildings: [{ kind: 'inn', x: 1, y: 2, z: 3, yaw: 0 }], signposts: [{ node: 'g1', x: 1, y: 2, z: 3, boards: [{ to: 'room0', bearing: 1 }] }] })],
    settlements: [], ruins: [], hermitages: [], labyrinths: [], mouths: [], portals: [], vault: null, guardians: [],
    safe: { 0: [{ id: 'opening', kind: 'opening', x: 1, z: 3, r: 20 }], 1: [{ id: 'town0', kind: 'town', x: 90, z: 20, r: 40 }] },
  },
  docks: [{ room: 0, x: 1, y: 1, z: 1, dx: 1, dz: 0, len: 10 }], wrecks: [], roads: [], signposts: [], roomBounds: [{ room: 0, x0: 0, z0: 0, x1: 63, z1: 63, loops: [[0, 0, 0, 63, 0, 0, 63, 0, 63, 0, 0, 63]] }, { room: 1, x0: 64, z0: 0, x1: 127, z1: 63, loops: [] }], corruption: { rooms: [], zones: [] },
}
check(validateWorld(clone(world), 'k1') !== undefined, 'a two-room world with the vault, roads and zones empty passes')
const worldFault = (edit, has) => { const w = clone(world); edit(w); return throws(() => validateWorld(w, null), has) }
for (const [what, edit, has] of [
  ['a missing place field', (w) => delete w.places.hut.yaw, 'world.places.hut.yaw: missing'],
  ['an ill-typed town flag', (w) => { w.places.towns[0].first = 1 }, 'world.places.towns[0].first: want a boolean'],
  ['an unknown walk edge kind', (w) => { w.walk.edges[1].kind = 'swim' }, 'world.walk.edges[1].kind: want one of'],
  ['a walk edge to no node', (w) => { w.walk.edges[1].b = 'r1:g9' }, 'world.walk.edges[1].b: no walk node r1:g9'],
  ['a repeated walk node id', (w) => { w.walk.nodes[2].id = 'r1:x0' }, 'world.walk.nodes[2].id: r1:x0 repeats'],
  ['a place in no room', (w) => { w.places.towns[0].room = 7 }, 'world.places.towns[0].room: room 7 not in'],
  ['a room whose id is not its index', (w) => { w.graph.rooms[1].id = 5 }, 'world.graph.rooms[1].id: 5, want its index 1'],
  ['a missing corruption list', (w) => delete w.corruption.zones, 'world.corruption.zones: missing'],
  ['another format', (w) => { w.format = FORMAT + 1 }, `this client reads ${FORMAT}`],
]) { const e = worldFault(edit, has); check(e.includes(has), `${what} throws naming it: ${e}`) }
check(throws(() => validateWorld(clone(world), 'k9'), 'key k1, want k9').includes('world'), 'a world of another key throws')

// .walk: tile (0, 0) of the hand-made lab patch, whose pixel (x, z) is island metre (x, z).
const field = sculpt(LAB), sp = spans(field, field.fillGrid())
const tile = { i: 0, j: 0, start: new Uint32Array(COLUMNS + 1), kind: new Uint8Array(COLUMNS), flags: new Uint8Array(COLUMNS), region: new Uint8Array(COLUMNS).fill(0), water: new Uint8Array(COLUMNS).fill(NONE), waters: [{ y: 0, kind: 'sea' }, { y: 9.25, kind: 'pool' }], hops: [{ kind: 'ladder', a: { x: 40, y: 10, z: 60 }, b: { x: 40, y: 20, z: 66 } }, { kind: 'rope', a: { x: 10.5, y: 20, z: 3 }, b: { x: 70, y: 9.5, z: -2 } }] }
const top = [], ceil = [], slide = []
for (let c = 0; c < COLUMNS; c++) {
  const { x, z } = columnXZ(0, 0, c), k = z * sp.n + x
  for (let s = sp.start[k]; s < sp.start[k + 1]; s++) { top.push(sp.top[s]); ceil.push(sp.ceil[s]); slide.push(sp.slide[s]) }
  tile.start[c + 1] = top.length
  tile.kind[c] = field.kind[k]
  tile.flags[c] = (c % 7 === 0 ? FLAG.road : 0) | (c % 11 === 0 ? FLAG.corrupt : 0) | (c === 5 ? FLAG.door : 0)
  if (c % 13 === 0) tile.water[c] = c % 2
}
Object.assign(tile, { top: Float32Array.from(top), ceil: Float32Array.from(ceil), slide: Uint8Array.from(slide) })
const bytes = encodeWalkTile(tile), back = decodeWalkTile(bytes)
let worstTop = 0, ceilOff = 0, other = 0
for (let s = 0; s < tile.top.length; s++) {
  worstTop = Math.max(worstTop, Math.abs(back.top[s] - tile.top[s]))
  if (tile.ceil[s] === Infinity ? back.ceil[s] !== Infinity : Math.abs(back.ceil[s] - tile.ceil[s]) > 0.006) ceilOff++
  if (back.slide[s] !== tile.slide[s]) other++
}
for (let c = 0; c <= COLUMNS; c++) if (back.start[c] !== tile.start[c]) other++
for (const k of ['kind', 'flags', 'region', 'water']) for (let c = 0; c < COLUMNS; c++) if (back[k][c] !== tile[k][c]) other++
check(tile.top.length > 3000 && ceil.some((c) => c !== Infinity) && slide.some((s) => s), `the lab tile holds ${tile.top.length} spans, some under a ceiling and some sliding`)
check(worstTop <= 0.005 && ceilOff === 0 && other === 0, `walk round trip: tops within ${worstTop.toFixed(4)} m, ${ceilOff} ceilings off, ${other} other fields differ, ${(bytes.length / 1024).toFixed(1)} KB`)
check(JSON.stringify(back.waters) === JSON.stringify(tile.waters) && JSON.stringify(back.hops) === JSON.stringify(tile.hops), `water table and hops round-trip: ${JSON.stringify(back.hops[1])}`)
const again = encodeWalkTile(back)
check(again.length === bytes.length && again.every((v, k) => v === bytes[k]), 'decoded walk re-encodes byte-identical')
// The decoded tile walks as the field's spans do: every neighbour pair's dry hop agrees.
let pairs = 0, disagree = 0
for (let c = 0; c < COLUMNS; c++) {
  if (c % TILE === TILE - 1) continue
  for (let s = tile.start[c]; s < tile.start[c + 1]; s++) for (let t = tile.start[c + 1]; t < tile.start[c + 2]; t++) {
    pairs++
    const dry = { parasail: false, swim: false }, sp0 = (T, q) => ({ top: T.top[q], ceil: T.ceil[q], slide: T.slide[q], water: null })
    if (hop(sp0(tile, s), sp0(tile, t), dry).ok !== hop(sp0(back, s), sp0(back, t), dry).ok) disagree++
  }
}
check(disagree <= pairs * 0.001, `decoded spans walk as the field's: ${disagree} of ${pairs} neighbour hops change at 1 cm`)

const corrupt = (f) => { const b = bytes.slice(); f(b); return b }
check(throws(() => decodeWalkTile(corrupt((b) => { b[0] = 0 })), 'not a walk file').includes('walk'), 'a walk tile with a wrong magic throws')
check(throws(() => decodeWalkTile(corrupt((b) => { b[4] = FORMAT + 1 })), 'this client reads').includes('format'), 'a walk tile of another format throws')
check(throws(() => decodeWalkTile(bytes.slice(0, bytes.length - 3)), 'truncated').includes('walk'), 'a truncated walk tile throws')
check(throws(() => decodeWalkTile(Uint8Array.from([...bytes, 0])), 'trailing').includes('1 trailing'), 'a walk tile with trailing bytes throws')
check(throws(() => encodeWalkTile({ ...tile, top: Float32Array.from(tile.top, (y, s) => (s === 9 ? y + 800 : y)) }), 'over 327 m').startsWith('walk top['), 'a tile spanning 800 m of height throws on encode')
check(throws(() => encodeWalkTile({ ...tile, water: tile.water.map((w, c) => (c === 26 ? 2 : w)) }), 'not in waters').includes('walk water[26]'), 'a water index past the table throws on encode')
const high = encodeWalkTile({ ...tile, top: Float32Array.from(tile.top, (y) => y + 450), ceil: Float32Array.from(tile.ceil, (y) => y + 450), waters: [{ y: 450, kind: 'pool' }, { y: 452, kind: 'pool' }], hops: [] })
check(Math.abs(decodeWalkTile(high).top[100] - (tile.top[100] + 450)) <= 0.005, `a tile near a 450 m summit keeps its heights: ${decodeWalkTile(high).top[100].toFixed(2)} m`)
const empty = { i: -1, j: 3, start: new Uint32Array(COLUMNS + 1), top: new Float32Array(0), ceil: new Float32Array(0), slide: new Uint8Array(0), kind: new Uint8Array(COLUMNS), flags: new Uint8Array(COLUMNS), region: new Uint8Array(COLUMNS).fill(NONE), water: new Uint8Array(COLUMNS).fill(NONE), waters: [], hops: [] }
const e2 = decodeWalkTile(encodeWalkTile(empty))
check(e2.i === -1 && e2.j === 3 && e2.top.length === 0 && e2.region[0] === NONE, 'an open-sea tile with no spans round-trips with its negative index')

// .flora
const flora = { i: 2, j: -1, items: [{ species: 'oak-proc', form: 'tree', x: 130.25, y: 12.5, z: -40.75, scale: 1.1, yaw: 2.5 }, { species: 'pine', form: 'tree', x: 150, y: 14, z: -10, scale: 0.9, yaw: 0 }, { species: 'oak-proc', form: 'bush', x: 140, y: 13, z: -20, scale: 0.5, yaw: 6 }], trunks: [{ x: 130.25, z: -40.75, r: 0.4 }] }
const fb = encodeFloraTile(flora), fback = decodeFloraTile(fb)
const f32 = (v) => Math.fround(v)
const sameItem = (a, b) => a.species === b.species && a.form === b.form && ['x', 'y', 'z', 'scale', 'yaw'].every((k) => b[k] === f32(a[k]))
check(fback.i === 2 && fback.j === -1 && fback.items.length === 3 && fback.items.every((q, k) => sameItem(flora.items[k], q)) && fback.trunks.length === 1 && fback.trunks[0].r === f32(0.4), `flora round trip: ${fback.items.length} items, ${fback.trunks.length} trunk, ${fb.length} bytes`)
const fagain = encodeFloraTile(fback)
check(fagain.length === fb.length && fagain.every((v, k) => v === fb[k]), 'decoded flora re-encodes byte-identical')
check(throws(() => decodeFloraTile(bytes), 'not a flora file').includes('flora'), 'a walk tile read as flora throws')
check(throws(() => encodeFloraTile({ ...flora, items: [{ ...flora.items[0], y: NaN }] }), 'items[0].y').includes('flora'), 'a non-finite flora number throws on encode')

console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)
