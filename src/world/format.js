// The world package's formats (design/pocket/systems/v5-client.md §A and its "Package format"): the manifest, world.json, and the .walk and .flora tile codecs. Three-free, for node and the browser. Every check throws with the path of what is wrong.

export const FORMAT = 2
export const TILE = 64 // metres per tile side, one column per whole metre

// Column (X, Z) is the whole-metre point nearest (x, z), as verify.js's spanNear rounds, and tile (i, j) holds X in [64i, 64i + 64).
/** The tile holding island point (x, z). */
export function tileOf(x, z) {
  return { i: Math.floor(Math.round(x) / TILE), j: Math.floor(Math.round(z) / TILE) }
}
/** The tile and its column index c (row-major, z rows) holding island point (x, z). */
export function columnOf(x, z) {
  const X = Math.round(x), Z = Math.round(z), i = Math.floor(X / TILE), j = Math.floor(Z / TILE)
  return { i, j, c: (Z - j * TILE) * TILE + (X - i * TILE) }
}
/** The island point of column c of tile (i, j). */
export function columnXZ(i, j, c) {
  return { x: i * TILE + (c % TILE), z: j * TILE + ((c / TILE) | 0) }
}
export const tileName = (i, j) => `t${i}_${j}`

// ---- schema checks: each is (value, path) => void, throwing on the first fault
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const show = (v) => (v === null ? 'null' : Array.isArray(v) ? 'an array' : typeof v === 'object' ? 'an object' : typeof v === 'number' ? String(v) : JSON.stringify(v))
const bad = (p, want, v) => { throw new Error(`${p}: want ${want}, got ${show(v)}`) }
const leaf = (want, ok) => (v, p) => { if (!ok(v)) bad(p, want, v) }
const num = leaf('a finite number', isNum)
const int = leaf('an integer', Number.isInteger)
const str = leaf('a string', (v) => typeof v === 'string')
const bool = leaf('a boolean', (v) => typeof v === 'boolean')
const oneOf = (...vs) => leaf(`one of ${vs.join(', ')}`, (v) => vs.includes(v))
const vec = (n) => leaf(`${n} finite numbers`, (v) => Array.isArray(v) && v.length === n && v.every(isNum))
const maybe = (s) => (v, p) => { if (v !== null) s(v, p) }
const arr = (s) => (v, p) => { if (!Array.isArray(v)) bad(p, 'an array', v); v.forEach((x, k) => s(x, `${p}[${k}]`)) }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
// A record names the fields the client reads; others ride along unchecked.
const rec = (fields) => (v, p) => {
  if (!isObj(v)) bad(p, 'an object', v)
  for (const k in fields) { if (!(k in v)) throw new Error(`${p}.${k}: missing`); fields[k](v[k], `${p}.${k}`) }
}
const map = (s) => (v, p) => { if (!isObj(v)) bad(p, 'an object', v); for (const k of Object.keys(v)) s(v[k], `${p}.${k}`) }

// ---- manifest.json
/**
 * @typedef {{ format: number, key: string, seed: number, rooms: number, relief: number, sea: number,
 *   bounds: { x0: number, z0: number, x1: number, z1: number }, tile: number,
 *   tiles: { i: number, j: number, tris: number[] }[],
 *   files: Object<string, { bytes: number, hash: string }> }} Manifest
 * `tris` is the tile's terrain triangles per LOD, LOD0 first; `lods` the simplification error per LOD and `borderErr` the metres each LOD may thin a tile border by (0: every border vertex kept); `files` is keyed by path within the package.
 */
const MANIFEST = rec({
  format: int, key: str, seed: int, rooms: int, relief: num, sea: num,
  bounds: rec({ x0: num, z0: num, x1: num, z1: num }), tile: int,
  tiles: arr(rec({ i: int, j: int, tris: arr(int) })), lods: arr(num), borderErr: arr(num),
  files: map(rec({ bytes: int, hash: str })),
})
const formatKey = (what, o, key) => {
  if (o.format !== FORMAT) throw new Error(`${what}: format ${o.format}, this client reads ${FORMAT}`)
  if (key !== null && o.key !== key) throw new Error(`${what}: key ${o.key}, want ${key}`)
}
/** Throws unless `m` is a Manifest of this FORMAT and TILE whose key is `key` (null: any key). */
export function validateManifest(m, key) {
  if (key === undefined) throw new Error('validateManifest: pass the expected key, or null')
  if (!isObj(m)) bad('manifest', 'an object', m)
  formatKey('manifest', m, key)
  MANIFEST(m, 'manifest')
  if (m.tile !== TILE) throw new Error(`manifest.tile: ${m.tile}, this client reads ${TILE} m tiles`)
  return m
}

// ---- world.json
/**
 * Coordinates are island metres. Room ids index graph.rooms; walk ids are room-qualified strings.
 * @typedef {{ format: number, key: string, seed: number, sea: number,
 *   graph: { start: number, rooms: GraphRoom[], edges: GraphEdge[] },
 *   walk: { nodes: WalkNode[], edges: WalkEdge[] },
 *   content: Object, places: Object,
 *   docks: Dock[], wrecks: Place[], roads: Road[], signposts: Signpost[], roomBounds: RoomBounds[],
 *   corruption: { rooms: number[], zones: Zone[] } }} World
 * @typedef {{ id: number, biome: string, tier: number, exits: number[] }} GraphRoom  exits: graph edge ids
 * @typedef {{ id: number, a: number, b: number, kind: string, oneWay: boolean, lock: number|null }} GraphEdge  lock: an id in content.locks
 * @typedef {{ id: string, room: number, kind: string, x: number, y: number, z: number }} WalkNode  terraRoom's lab.nodes in island metres
 * @typedef {{ a: string, b: string, kind: 'path'|'bridge'|'drop'|'ladder'|'rope'|'hidden'|'door', w: number }} WalkEdge  drop and rope run a to b only
 * @typedef {{ id: string, room: number, x: number, y: number, z: number }} Place
 * @typedef {{ room: number, x: number, y: number, z: number, dx: number, dz: number, len: number }} Dock
 * @typedef {{ id: string, a: string, b: string, pts: number[][] }} Road  a, b: walk node ids; pts [x, y, z]
 * @typedef {{ room: number, x: number, y: number, z: number, boards: { to: string, bearing: number }[] }} Signpost
 * @typedef {{ room: number, x0: number, z0: number, x1: number, z1: number, loops: number[][] }} RoomBounds  the box round the room's owned columns, and the closed outlines of its owned land (own === 1) as flat [x, y, z, ...] loops
 * @typedef {{ id: string, room: number, x: number, y: number, z: number, r: number, glades: string[], seed: { node: string, x: number, y: number, z: number }, guard: { level: number, tier: string } }} Zone  a corruption zone: a disc over 1-3 glades, its guardian on the seed glade
 * `content` is planContent's result and `places` sitePlaces's (src/v5/content.js, places.js); the checks below pin the fields the client reads.
 * Present and possibly empty: wrecks (beyond the opening's), signposts. `places.vault` is null in a package without the snow summit; `places.portals` holds the planned portal places of the baked rooms.
 */
const XYZ = { x: num, y: num, z: num }
const place = (more = {}) => rec({ id: str, room: int, ...XYZ, ...more })
const boards = arr(rec({ to: str, bearing: num }))
const level = rec({ lo: num, hi: num })
const WORLD = rec({
  format: int, key: str, seed: int, sea: num,
  graph: rec({
    start: int,
    rooms: arr(rec({ id: int, biome: str, tier: int, exits: arr(int) })),
    edges: arr(rec({ id: int, a: int, b: int, kind: str, oneWay: bool, lock: maybe(int) })),
  }),
  walk: rec({
    nodes: arr(rec({ id: str, room: int, kind: str, ...XYZ })),
    edges: arr(rec({ a: str, b: str, kind: oneOf('path', 'bridge', 'drop', 'ladder', 'rope', 'hidden', 'door'), w: num })),
  }),
  content: rec({
    opening: rec({ wreckRoom: int, townRoom: int, edge: int }),
    rooms: arr(rec({ id: int, biome: str, tier: int, level, coast: bool, safe: bool, corrupt: bool, hard: bool, apex: arr(str), pois: arr(rec({ kind: str, size: str })) })),
    guardians: arr(rec({ id: int, edge: int, room: int, beyond: int, level: num, tier: oneOf('common', 'seasoned', 'formidable'), biome: str, corrupt: bool, visible: bool })),
    locks: arr(rec({ id: int, edge: int, kind: maybe(str) })),
  }),
  places: rec({
    spawn: place({ nx: num, nz: num }),
    wreck: place({ nx: num, nz: num }),
    survivor: place({ yaw: num }),
    hut: place({ r: num, yaw: num, floor: num }),
    hutTrees: arr(rec({ ...XYZ, kind: str })),
    towns: arr(place({ biome: str, first: bool, glade: str, disc: rec({ x: num, z: num, r: num }), buildings: arr(rec({ kind: str, ...XYZ, yaw: num })), signposts: arr(rec({ node: str, ...XYZ, boards })) })),
    settlements: arr(place({ people: str, r: num, yaw: num })),
    ruins: arr(place()),
    hermitages: arr(place({ r: num, yaw: num, foot: rec({ ...XYZ, nx: num, nz: num }) })),
    labyrinths: arr(place({ people: str, biome: str, r: num, yaw: num, reach: num, level: maybe(num) })),
    forts: arr(place({ people: str, biome: str, r: num, yaw: num, level: num })),
    mouths: arr(place({ nx: num, nz: num })),
    vault: maybe(place({ r: num, yaw: num })),
    portals: arr(place({ biome: str, glade: str, r: num })),
    guardians: arr(rec({ id: int, edge: int, room: int, level: num, tier: str, ...XYZ, yaw: num, door: rec(XYZ) })),
    safe: map(arr(rec({ id: str, kind: str, x: num, z: num, r: num }))),
  }),
  docks: arr(rec({ room: int, ...XYZ, dx: num, dz: num, len: num })),
  wrecks: arr(place({ nx: num, nz: num })),
  roads: arr(rec({ id: str, a: str, b: str, pts: arr(vec(3)) })),
  signposts: arr(rec({ room: int, ...XYZ, boards })),
  roomBounds: arr(rec({ room: int, x0: num, z0: num, x1: num, z1: num, loops: arr(arr(num)) })),
  corruption: rec({ rooms: arr(int), zones: arr(rec({ id: str, room: int, ...XYZ, r: num, glades: arr(str), seed: rec({ node: str, ...XYZ }), guard: rec({ level: num, tier: str }) })) }),
})

/** Throws unless `w` is a World of this FORMAT whose key is `key` (null: any key) and whose ids resolve: rooms by index, walk edges to nodes, every room reference to a room. */
export function validateWorld(w, key) {
  if (key === undefined) throw new Error('validateWorld: pass the expected key, or null')
  if (!isObj(w)) bad('world', 'an object', w)
  formatKey('world', w, key)
  WORLD(w, 'world')
  const R = w.graph.rooms.length
  w.graph.rooms.forEach((r, k) => { if (r.id !== k) throw new Error(`world.graph.rooms[${k}].id: ${r.id}, want its index ${k}`) })
  const room = (id, p) => { if (id < 0 || id >= R) throw new Error(`${p}: room ${id} not in world.graph.rooms (${R})`) }
  if (w.content.rooms.length !== R) throw new Error(`world.content.rooms: ${w.content.rooms.length} rooms, the graph has ${R}`)
  room(w.graph.start, 'world.graph.start')
  w.graph.edges.forEach((e, k) => { room(e.a, `world.graph.edges[${k}].a`); room(e.b, `world.graph.edges[${k}].b`) })
  const ids = new Set()
  w.walk.nodes.forEach((d, k) => {
    if (ids.has(d.id)) throw new Error(`world.walk.nodes[${k}].id: ${d.id} repeats`)
    ids.add(d.id)
    room(d.room, `world.walk.nodes[${k}].room`)
  })
  w.walk.edges.forEach((e, k) => { for (const end of ['a', 'b']) if (!ids.has(e[end])) throw new Error(`world.walk.edges[${k}].${end}: no walk node ${e[end]}`) })
  const P = w.places
  for (const k of ['spawn', 'wreck', 'survivor', 'hut']) room(P[k].room, `world.places.${k}.room`)
  if (P.vault !== null) room(P.vault.room, 'world.places.vault.room')
  for (const k of ['towns', 'settlements', 'ruins', 'hermitages', 'labyrinths', 'forts', 'mouths', 'portals', 'guardians']) P[k].forEach((q, i) => room(q.room, `world.places.${k}[${i}].room`))
  for (const k of Object.keys(P.safe)) room(Number(k), `world.places.safe.${k}`)
  w.roomBounds.forEach((b, k) => room(b.room, `world.roomBounds[${k}].room`))
  w.corruption.rooms.forEach((r, k) => room(r, `world.corruption.rooms[${k}]`))
  w.corruption.zones.forEach((z, k) => room(z.room, `world.corruption.zones[${k}].room`))
  w.roads.forEach((r, k) => { for (const end of ['a', 'b']) if (!ids.has(r[end])) throw new Error(`world.roads[${k}].${end}: no walk node ${r[end]}`) })
  return w
}

// ---- binary helpers
const MAGIC = { walk: 0x4b4c5750, flora: 0x524c4650 } // 'PWLK', 'PFLR' little-endian
class Out {
  constructor() { this.buf = new DataView(new ArrayBuffer(1 << 16)); this.n = 0 }
  room(k) {
    if (this.n + k <= this.buf.byteLength) return
    const next = new DataView(new ArrayBuffer(Math.max(this.buf.byteLength * 2, this.n + k)))
    new Uint8Array(next.buffer).set(new Uint8Array(this.buf.buffer, 0, this.n))
    this.buf = next
  }
  u8(v) { this.room(1); this.buf.setUint8(this.n, v); this.n += 1 }
  u16(v) { this.room(2); this.buf.setUint16(this.n, v, true); this.n += 2 }
  i16(v) { this.room(2); this.buf.setInt16(this.n, v, true); this.n += 2 }
  u32(v) { this.room(4); this.buf.setUint32(this.n, v, true); this.n += 4 }
  i32(v) { this.room(4); this.buf.setInt32(this.n, v, true); this.n += 4 }
  f32(v) { this.room(4); this.buf.setFloat32(this.n, v, true); this.n += 4 }
  str(s) { const b = new TextEncoder().encode(s); if (b.length > 255) throw new Error(`string over 255 bytes: ${s}`); this.u8(b.length); this.room(b.length); new Uint8Array(this.buf.buffer, this.n, b.length).set(b); this.n += b.length }
  bytes() { return new Uint8Array(this.buf.buffer.slice(0, this.n)) }
}
class In {
  constructor(bytes, what) { this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.n = 0; this.what = what }
  need(k) { if (this.n + k > this.v.byteLength) throw new Error(`${this.what}: truncated at byte ${this.n}`) }
  u8() { this.need(1); return this.v.getUint8(this.n++) }
  u16() { this.need(2); const x = this.v.getUint16(this.n, true); this.n += 2; return x }
  i16() { this.need(2); const x = this.v.getInt16(this.n, true); this.n += 2; return x }
  u32() { this.need(4); const x = this.v.getUint32(this.n, true); this.n += 4; return x }
  i32() { this.need(4); const x = this.v.getInt32(this.n, true); this.n += 4; return x }
  f32() { this.need(4); const x = this.v.getFloat32(this.n, true); this.n += 4; return x }
  str() { const k = this.u8(); this.need(k); const s = new TextDecoder().decode(new Uint8Array(this.v.buffer, this.v.byteOffset + this.n, k)); this.n += k; return s }
  header(magic) {
    if (this.u32() !== magic) throw new Error(`${this.what}: not a ${this.what} file`)
    const f = this.u16(), t = this.u16()
    if (f !== FORMAT || t !== TILE) throw new Error(`${this.what}: format ${f} tile ${t}, this client reads format ${FORMAT} tile ${TILE}`)
  }
  end() { if (this.n !== this.v.byteLength) throw new Error(`${this.what}: ${this.v.byteLength - this.n} trailing bytes`) }
}
const header = (o, magic) => { o.u32(magic); o.u16(FORMAT); o.u16(TILE) }
const sameLen = (a, n, what) => { if (a.length !== n) throw new Error(`${what}: length ${a.length}, want ${n}`) }

// ---- tiles/t<i>_<j>.walk
export const COLUMNS = TILE * TILE
export const NONE = 255 // region or water index of a column with none
export const FLAG = { corrupt: 1, road: 2, door: 4 }
export const WATER_KINDS = ['sea', 'river', 'channel', 'pool', 'swamp']
export const HOP_KINDS = ['ladder', 'rope', 'drop']
const OPEN = 32767 // a ceil of open sky

/**
 * A tile's walk data, CSR spans as verify.js spans() returns them, over the tile's COLUMNS columns.
 * @typedef {{ i: number, j: number,
 *   start: Uint32Array, top: Float32Array, ceil: Float32Array, slide: Uint8Array,
 *   kind: Uint8Array, flags: Uint8Array, region: Uint8Array, water: Uint8Array,
 *   waters: { y: number, kind: string }[],
 *   hops: { kind: string, a: { x: number, y: number, z: number }, b: { x: number, y: number, z: number } }[] }} WalkTile
 * Column c's spans are start[c]..start[c + 1]; ceil is Infinity under open sky; kind is sculpt.js KIND; flags FLAG bits; region the owning room or NONE; water an index into waters or NONE.
 * Depth over a span is waters[water[c]].y - top (none when negative). A hop is stored in the tile of its `a` end: a ladder goes both ways, a rope or drop a to b only.
 */

/** WalkTile to bytes. Heights are kept in cm about a per-tile base, so they round to 0.01 m; throws on any field out of shape or range. */
export function encodeWalkTile(t) {
  sameLen(t.start, COLUMNS + 1, 'walk start')
  const S = t.start[COLUMNS]
  if (t.start[0] !== 0) throw new Error('walk start[0]: want 0')
  for (const k of ['top', 'ceil', 'slide']) sameLen(t[k], S, `walk ${k}`)
  for (const k of ['kind', 'flags', 'region', 'water']) sameLen(t[k], COLUMNS, `walk ${k}`)
  if (t.waters.length >= NONE) throw new Error(`walk waters: ${t.waters.length}, at most ${NONE - 1}`)
  if (t.hops.length > 0xffff) throw new Error(`walk hops: ${t.hops.length}, at most 65535`)
  let lo = Infinity, hi = -Infinity
  const see = (y, what) => { if (!isNum(y)) throw new Error(`${what}: ${y}`); lo = Math.min(lo, y); hi = Math.max(hi, y) }
  for (let s = 0; s < S; s++) { see(t.top[s], `walk top[${s}]`); if (t.ceil[s] !== Infinity) see(t.ceil[s], `walk ceil[${s}]`) }
  t.waters.forEach((w, k) => see(w.y, `walk waters[${k}].y`))
  t.hops.forEach((h, k) => { see(h.a.y, `walk hops[${k}].a.y`); see(h.b.y, `walk hops[${k}].b.y`) })
  const base = lo === Infinity ? 0 : Math.round(((lo + hi) / 2) * 100)
  const cm = (y, what) => {
    const v = Math.round(y * 100) - base
    if (v < -32768 || v >= OPEN) throw new Error(`${what}: ${y} m is over 327 m from the tile's middle height ${base / 100} m`)
    return v
  }
  const o = new Out()
  header(o, MAGIC.walk)
  o.i32(t.i); o.i32(t.j); o.i32(base); o.u32(S); o.u16(t.waters.length); o.u16(t.hops.length)
  for (let c = 0; c < COLUMNS; c++) {
    const k = t.start[c + 1] - t.start[c]
    if (k < 0 || k > 255) throw new Error(`walk column ${c}: ${k} spans, want 0-255`)
    o.u8(k)
  }
  for (let c = 0; c < COLUMNS; c++) {
    if (t.flags[c] & ~7) throw new Error(`walk flags[${c}]: ${t.flags[c]} has bits outside FLAG`)
    if (t.water[c] !== NONE && t.water[c] >= t.waters.length) throw new Error(`walk water[${c}]: ${t.water[c]} not in waters (${t.waters.length})`)
  }
  for (const k of ['kind', 'flags', 'region', 'water']) for (let c = 0; c < COLUMNS; c++) o.u8(t[k][c])
  for (let s = 0; s < S; s++) o.i16(cm(t.top[s], `walk top[${s}]`))
  for (let s = 0; s < S; s++) o.i16(t.ceil[s] === Infinity ? OPEN : cm(t.ceil[s], `walk ceil[${s}]`))
  for (let s = 0; s < S; s++) o.u8(t.slide[s] ? 1 : 0)
  t.waters.forEach((w, k) => { o.i16(cm(w.y, `walk waters[${k}].y`)); o.u8(kindIx(WATER_KINDS, w.kind, `walk waters[${k}].kind`)) })
  t.hops.forEach((h, k) => {
    o.u8(kindIx(HOP_KINDS, h.kind, `walk hops[${k}].kind`))
    for (const e of [h.a, h.b]) { o.i32(Math.round(e.x * 100)); o.i16(cm(e.y, `walk hops[${k}] y`)); o.i32(Math.round(e.z * 100)) }
  })
  return o.bytes()
}
const kindIx = (list, v, what) => { const k = list.indexOf(v); if (k < 0) throw new Error(`${what}: ${v}, want one of ${list.join(', ')}`); return k }

/** Bytes to WalkTile; throws on a wrong magic, format, tile size, truncation or trailing bytes. */
export function decodeWalkTile(bytes) {
  const r = new In(bytes, 'walk')
  r.header(MAGIC.walk)
  const i = r.i32(), j = r.i32(), base = r.i32(), S = r.u32(), W = r.u16(), H = r.u16()
  const start = new Uint32Array(COLUMNS + 1)
  for (let c = 0; c < COLUMNS; c++) start[c + 1] = start[c] + r.u8()
  if (start[COLUMNS] !== S) throw new Error(`walk: column counts sum to ${start[COLUMNS]}, header says ${S}`)
  const cols = () => { const a = new Uint8Array(COLUMNS); for (let c = 0; c < COLUMNS; c++) a[c] = r.u8(); return a }
  const kind = cols(), flags = cols(), region = cols(), water = cols()
  const y = (v) => (v + base) / 100
  const top = new Float32Array(S), ceil = new Float32Array(S), slide = new Uint8Array(S)
  for (let s = 0; s < S; s++) top[s] = y(r.i16())
  for (let s = 0; s < S; s++) { const v = r.i16(); ceil[s] = v === OPEN ? Infinity : y(v) }
  for (let s = 0; s < S; s++) slide[s] = r.u8()
  const waters = []
  for (let k = 0; k < W; k++) { const wy = y(r.i16()); waters.push({ y: wy, kind: WATER_KINDS[r.u8()] }) }
  const hops = []
  const end = () => { const x = r.i32() / 100, ey = y(r.i16()), z = r.i32() / 100; return { x, y: ey, z } }
  for (let k = 0; k < H; k++) { const kd = HOP_KINDS[r.u8()]; hops.push({ kind: kd, a: end(), b: end() }) }
  r.end()
  for (const w of waters) if (w.kind === undefined) throw new Error('walk: unknown water kind')
  for (const h of hops) if (h.kind === undefined) throw new Error('walk: unknown hop kind')
  return { i, j, start, top, ceil, slide, kind, flags, region, water, waters, hops }
}

// ---- tiles/t<i>_<j>.flora
/**
 * @typedef {{ i: number, j: number,
 *   items: { species: string, form: string, x: number, y: number, z: number, scale: number, yaw: number }[],
 *   trunks: { x: number, z: number, r: number }[] }} FloraTile
 * Island metres; trunks are the discs the walk treats as obstacles. Numbers round-trip as float32.
 */
export function encodeFloraTile(t) {
  const species = [...new Set(t.items.map((q) => q.species))], forms = [...new Set(t.items.map((q) => q.form))]
  if (species.length > 255 || forms.length > 255) throw new Error(`flora: ${species.length} species and ${forms.length} forms, at most 255 each`)
  const o = new Out()
  header(o, MAGIC.flora)
  o.i32(t.i); o.i32(t.j)
  o.u8(species.length); species.forEach((s) => o.str(s))
  o.u8(forms.length); forms.forEach((s) => o.str(s))
  o.u32(t.items.length)
  t.items.forEach((q, k) => {
    for (const f of ['x', 'y', 'z', 'scale', 'yaw']) if (!isNum(q[f])) throw new Error(`flora items[${k}].${f}: ${q[f]}`)
    o.u8(species.indexOf(q.species)); o.u8(forms.indexOf(q.form))
    o.f32(q.x); o.f32(q.y); o.f32(q.z); o.f32(q.scale); o.f32(q.yaw)
  })
  o.u32(t.trunks.length)
  t.trunks.forEach((d, k) => {
    for (const f of ['x', 'z', 'r']) if (!isNum(d[f])) throw new Error(`flora trunks[${k}].${f}: ${d[f]}`)
    o.f32(d.x); o.f32(d.z); o.f32(d.r)
  })
  return o.bytes()
}

export function decodeFloraTile(bytes) {
  const r = new In(bytes, 'flora')
  r.header(MAGIC.flora)
  const i = r.i32(), j = r.i32()
  const species = Array.from({ length: r.u8() }, () => r.str()), forms = Array.from({ length: r.u8() }, () => r.str())
  const items = Array.from({ length: r.u32() }, () => {
    const s = r.u8(), f = r.u8()
    if (s >= species.length || f >= forms.length) throw new Error(`flora: species ${s} or form ${f} out of its table`)
    return { species: species[s], form: forms[f], x: r.f32(), y: r.f32(), z: r.f32(), scale: r.f32(), yaw: r.f32() }
  })
  const trunks = Array.from({ length: r.u32() }, () => ({ x: r.f32(), z: r.f32(), r: r.f32() }))
  r.end()
  return { i, j, items, trunks }
}
