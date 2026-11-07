// Stage 5 (pack) for a slice of the tiles, in its own process: welds each tile's room pieces, collapses the LOD ladder with the border locked, quantizes, and encodes mesh and walk files (design/pocket/systems/v5-client.md §A Bake).
//   node scripts/bake/pack-child.mjs --cache <terra dir> --out <pack dir> --plan <json> --slice k --of N
// <json> is { tiles: [{ i, j, rooms: [id...], flags: [[column, FLAG bits]...], ways: [[kind, ax, az, bx, bz]...] }], lods: [error m...], borderErr: [border thinning m per LOD...], corruptRooms: [id...], zones: [{ x, z, r }...] }; this process takes tiles k, k + N, k + 2N, ...
import { join } from 'node:path'
import { readFileSync, mkdirSync } from 'node:fs'
import { TILE, COLUMNS, NONE, FLAG, encodeWalkTile } from '../../src/world/format.js'
import { TILE_HSTEP, quantize, encodeMesh } from '../../src/world/mesh.js'
import { LAYER } from '../../src/world/ground-layers.js'
import { parseArgs, readBundle, atomicWrite } from './lib.mjs'
import { rasterWays, splitTriangles, carveWays, wayCorridor } from './ways.mjs'
import { SPLIT_LOD } from '../../src/world/ground-layers.js'
import { simplify, lockedVertices, thinBorders } from './simplify.mjs'

const o = parseArgs(process.argv.slice(2), { cache: '', out: '', plan: '', slice: 0, of: 1 })
const plan = JSON.parse(readFileSync(o.plan, 'utf8'))
mkdirSync(o.out, { recursive: true })
const SEA = 0
const WATER_TINT = [60, 122, 140]
const SPLIT_TOL = 0.02 // m a neighbour's plane vertex may sit off a border edge and still split it: the 1 cm y quantization
const corruptRooms = new Set(plan.corruptRooms)

const tileRooms = new Map(plan.tiles.map((t) => [`${t.i},${t.j}`, t.rooms]))

/** The vertices neighbour tile (ni, nj) holds on the plane where its axis `axis` (0 x, 2 z) sits at `plane` m: { along (quantized steps along the plane), y cm, nrm, col, ground }. */
function planeVerts(ni, nj, axis, plane) {
  const rooms = tileRooms.get(`${ni},${nj}`), out = new Map()
  if (!rooms) return []
  const qPlane = Math.round(plane / TILE_HSTEP), other = 2 - axis
  for (const r of rooms) {
    let b
    try { b = readBundle(join(o.cache, `room-${r}`, `${ni}_${nj}.mesh`)) } catch (e) { if (e.code === 'ENOENT') continue; throw e }
    const { position: P, normal: N, color: C, ground: Gr } = b.arrays
    for (let v = 0; v < P.length / 3; v++) {
      if (Math.round(P[v * 3 + axis] / TILE_HSTEP) !== qPlane) continue
      const along = Math.round(P[v * 3 + other] / TILE_HSTEP), y = Math.round(P[v * 3 + 1] * 100), key = `${along},${y}`
      if (!out.has(key)) out.set(key, { along, y, nrm: [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], col: [C[v * 3], C[v * 3 + 1], C[v * 3 + 2]], ground: [Gr[v * 4], Gr[v * 4 + 1], Gr[v * 4 + 2], Gr[v * 4 + 3]] })
    }
  }
  return [...out.values()].sort((a, b) => a.along - b.along || a.y - b.y)
}

/** The tile's welded L0 mesh from every room's piece: vertices that quantize to the same point are one. Plane edges are split at the neighbour tile's plane vertices, so both sides of a tile edge carry the same points (no cracks). */
function weld(i, j, rooms) {
  const pos = [], nrm = [], col = [], gnd = [], index = []
  const byKey = new Map()
  let minY = Infinity, maxY = -Infinity
  const parts = []
  for (const r of rooms) {
    let b
    try { b = readBundle(join(o.cache, `room-${r}`, `${i}_${j}.mesh`)) } catch (e) { if (e.code === 'ENOENT') continue; throw e }
    parts.push(b.arrays)
    const P = b.arrays.position
    for (let v = 1; v < P.length; v += 3) { minY = Math.min(minY, P[v]); maxY = Math.max(maxY, P[v]) }
  }
  if (!parts.length) return null
  const x0 = i * TILE, z0 = j * TILE
  const sides = [[0, x0, i - 1, j], [0, x0 + TILE, i + 1, j], [2, z0, i, j - 1], [2, z0 + TILE, i, j + 1]].map(([axis, plane, ni, nj]) => ({ axis, plane, verts: planeVerts(ni, nj, axis, plane) }))
  for (const s of sides) for (const v of s.verts) { minY = Math.min(minY, v.y / 100); maxY = Math.max(maxY, v.y / 100) }
  const ymin = Math.floor(minY * 100)
  if (Math.ceil(maxY * 100) - ymin > 131071) throw new Error(`tile ${i},${j}: ${maxY - minY} m tall, the weld key holds 1310 m`)
  const keyOf = (qx, qy, qz) => (qx * 131072 + qy) * 32769 + qz
  for (const a of parts) {
    const P = a.position, remap = new Int32Array(P.length / 3)
    for (let v = 0; v < remap.length; v++) {
      const qx = Math.round((P[v * 3] - x0) / TILE_HSTEP), qy = Math.round(P[v * 3 + 1] * 100) - ymin, qz = Math.round((P[v * 3 + 2] - z0) / TILE_HSTEP)
      const key = keyOf(qx, qy, qz)
      let s = byKey.get(key)
      if (s === undefined) {
        s = pos.length / 3
        byKey.set(key, s)
        pos.push(x0 + qx * TILE_HSTEP, (qy + ymin) / 100, z0 + qz * TILE_HSTEP)
        nrm.push(a.normal[v * 3], a.normal[v * 3 + 1], a.normal[v * 3 + 2])
        col.push(a.color[v * 3], a.color[v * 3 + 1], a.color[v * 3 + 2])
        gnd.push(a.ground[v * 4], a.ground[v * 4 + 1], a.ground[v * 4 + 2], a.ground[v * 4 + 3])
      }
      remap[v] = s
    }
    for (let f = 0; f < a.index.length; f += 3) {
      const x = remap[a.index[f]], y = remap[a.index[f + 1]], z = remap[a.index[f + 2]]
      if (x !== y && y !== z && x !== z) index.push(x, y, z)
    }
  }
  // Split every triangle edge lying on a tile plane at the neighbour's vertices strictly inside it.
  const step = TILE_HSTEP
  for (const { axis, plane, verts } of sides) {
    if (!verts.length) continue
    const other = axis === 0 ? 2 : 0, o0 = axis === 0 ? z0 : x0, qPlane = Math.round(plane / step)
    const onPlane = (v) => Math.round(pos[v * 3 + axis] / step) === qPlane
    const along = (v) => Math.round((pos[v * 3 + other] - o0) / step) + Math.round(o0 / step)
    const next = []
    for (let f = 0; f < index.length; f += 3) {
      const tri = [index[f], index[f + 1], index[f + 2]]
      let split = false
      for (let k = 0; k < 3 && !split; k++) {
        const a = tri[k], b = tri[(k + 1) % 3], apex = tri[(k + 2) % 3]
        if (!onPlane(a) || !onPlane(b)) continue
        const la = along(a), lb = along(b), lo = Math.min(la, lb), hi = Math.max(la, lb)
        let mids
        if (la === lb) {
          // A vertical wall edge: split at the neighbour's vertices stacked on the same column.
          const ya = Math.round(pos[a * 3 + 1] * 100), yb = Math.round(pos[b * 3 + 1] * 100), ylo = Math.min(ya, yb), yhi = Math.max(ya, yb)
          mids = verts.filter((v) => v.along === la && v.y > ylo && v.y < yhi)
          if (ya > yb) mids.reverse()
        } else {
          // Only the neighbour's vertices on this edge: another surface on the plane (a fold, a cliff's foot) would zigzag the chain and flip the split triangles.
          const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], ds = (lb - la) * step, len = Math.hypot(ds, yb - ya)
          mids = verts.filter((v) => v.along > lo && v.along < hi && Math.abs(((v.along - la) * step) * (yb - ya) - (v.y / 100 - ya) * ds) / len <= SPLIT_TOL)
          if (la > lb) mids.reverse()
        }
        if (!mids.length) continue
        const chain = [a]
        for (const m of mids) {
          const qx = axis === 0 ? qPlane - Math.round(x0 / step) : m.along - Math.round(x0 / step), qz = axis === 0 ? m.along - Math.round(z0 / step) : qPlane - Math.round(z0 / step), qy = m.y - ymin
          const key = keyOf(qx, qy, qz)
          let s = byKey.get(key)
          if (s === undefined) {
            s = pos.length / 3
            byKey.set(key, s)
            pos.push(x0 + qx * step, (qy + ymin) / 100, z0 + qz * step)
            nrm.push(...m.nrm); col.push(...m.col); gnd.push(...m.ground)
          }
          if (s !== chain[chain.length - 1]) chain.push(s)
        }
        if (chain[chain.length - 1] !== b) chain.push(b)
        for (let c = 0; c + 1 < chain.length; c++) next.push(chain[c], chain[c + 1], apex)
        split = true
      }
      if (!split) next.push(tri[0], tri[1], tri[2])
    }
    index.length = 0
    for (const v of next) index.push(v)
  }
  return { position: Float32Array.from(pos), normal: Int8Array.from(nrm), color: Uint8Array.from(col), ground: Uint8Array.from(gnd), index: Uint32Array.from(index), ymin }
}

function packMesh(t) {
  const L0 = weld(t.i, t.j, t.rooms)
  if (L0 === null) return { tris: [], bytes: [] }
  const x0 = t.i * TILE, x1 = x0 + TILE, z0 = t.j * TILE, z1 = z0 + TILE
  const planeBits = (x, _y, z) => (x === x0 ? 1 : 0) | (x === x1 ? 2 : 0) | (z === z0 ? 4 : 0) | (z === z1 ? 8 : 0)
  const onPlane = (x, y, z) => planeBits(x, y, z) !== 0
  const planes = [{ axis: 0, value: x0 }, { axis: 0, value: x1 }, { axis: 2, value: z0 }, { axis: 2, value: z1 }]
  const roads = t.ways.filter((w) => w[0] === 0)
  const pins = lockedVertices(L0.position, L0.index, onPlane), corridor = wayCorridor(L0.position, roads)
  let lod = L0, locked = pins
  const tris = [], bytes = []
  plan.lods.forEach((err, k) => {
    if (k > 0) {
      const tol = plan.borderErr[k]
      // Thinning reads the welded L0, whose borders both neighbours share exactly; a simplified mesh has tile-local pins.
      if (tol > 0) {
        lod = { ...L0, index: thinBorders(L0.position, L0.index, planes, tol).index }
        locked = lockedVertices(lod.position, lod.index, onPlane)
      }
      lod = simplify(lod, locked, err, planeBits)
      locked = lod.locked
    }
    // L1 keeps L0's triangles along roads for carving, off the ladder coarser LODs descend. Not along paths: a tile can hold 400 m of them, which would triple L1 and spend the selection budget on what covers a few pixels at that range.
    const drawn = k === 0 ? carveWays(L0, t.ways) : k <= SPLIT_LOD ? carveWays(simplify(L0, pins.map((p, v) => p | corridor[v]), err, planeBits), roads) : lod
    const q = quantize(drawn, { x0, z0, hstep: TILE_HSTEP, ybase: L0.ymin })
    const wide = drawn.position.length / 3 > 65535
    const { index, blendStart } = splitTriangles(q, drawn.index, t.ways)
    const enc = encodeMesh({ ...q, blendStart, index: wide ? Uint32Array.from(index) : Uint16Array.from(index) })
    atomicWrite(join(o.out, `t${t.i}_${t.j}.L${k}.mesh`), enc)
    tris.push(drawn.index.length / 3); bytes.push(enc.length)
  })
  const ways = rasterWays(t.ways, x0, z0)
  if (ways !== null) atomicWrite(join(o.out, `t${t.i}_${t.j}.ways`), ways)
  return { tris, bytes }
}

const underSea = (p) => { for (let q = p.from; q < p.to; q++) if (p.A.top[q] >= SEA) return false; return true }

/** The tile's river-free water sheets (swamp pools and channels): per row, a quad over each run of columns sharing a water level, written as t<i>_<j>.water. Returns its bytes, or 0 when the tile holds none. */
function waterMesh(t, per, water, waters) {
  const x0 = t.i * TILE, z0 = t.j * TILE, pos = [], index = []
  const wet = (c) => water[c] !== NONE && per[c].wy === per[c].wy
  let minY = Infinity
  for (let r = 0; r < TILE; r++) {
    for (let q = 0; q < TILE;) {
      const c = r * TILE + q
      if (!per[c] || !wet(c)) { q++; continue }
      let e = q + 1
      while (e < TILE && per[r * TILE + e] && wet(r * TILE + e) && water[r * TILE + e] === water[c]) e++
      const y = waters[water[c]].y, xa = x0 + q - (q === 0 ? 0 : 0.5), xb = x0 + e - 0.5 + (e === TILE ? 0.5 : 0), za = z0 + r - (r === 0 ? 0 : 0.5), zb = z0 + r + 0.5 + (r === TILE - 1 ? 0.5 : 0)
      const v = pos.length / 3
      pos.push(xa, y, za, xb, y, za, xb, y, zb, xa, y, zb)
      index.push(v, v + 2, v + 1, v, v + 3, v + 2)
      minY = Math.min(minY, y)
      q = e
    }
  }
  if (!pos.length) return 0
  const V = pos.length / 3
  const q = quantize({ position: Float32Array.from(pos), normal: Int8Array.from({ length: V * 3 }, (_, k) => (k % 3 === 1 ? 127 : 0)), color: Uint8Array.from({ length: V * 3 }, (_, k) => WATER_TINT[k % 3]), ground: Uint8Array.from({ length: V * 4 }, (_, k) => (k % 4 < 2 ? LAYER.mud : 0)) }, { x0, z0, hstep: TILE_HSTEP, ybase: Math.floor(minY * 100) })
  const enc = encodeMesh({ ...q, blendStart: index.length, index: V > 65535 ? Uint32Array.from(index) : Uint16Array.from(index) })
  atomicWrite(join(o.out, `t${t.i}_${t.j}.water`), enc)
  return enc.length
}

function packWalk(t) {
  const parts = []
  for (const r of t.rooms) {
    let b
    try { b = readBundle(join(o.cache, `room-${r}`, `${t.i}_${t.j}.walk`)) } catch (e) { if (e.code === 'ENOENT') continue; throw e }
    if (r >= NONE) throw new Error(`walk tile ${t.i},${t.j}: room ${r} does not fit the region byte`)
    parts.push([r, b])
  }
  if (!parts.length) return null
  const per = Array.from({ length: COLUMNS }, () => null)
  const hops = []
  for (const [room, b] of parts) {
    const A = b.arrays
    let s = 0
    for (let q = 0; q < A.cols.length; q++) {
      const c = A.cols[q]
      const mine = { room, kind: A.kind[q], flags: A.flags[q], wy: A.wy[q], wk: A.wk[q], from: s, to: s + A.nsp[q], A }
      s += A.nsp[q]
      // Two rooms' sea territories (ISLAND.coast) overlap offshore; the lower room id keeps the column. Land never overlaps.
      if (per[c] !== null && !(underSea(per[c]) && underSea(mine))) throw new Error(`walk tile ${t.i},${t.j}: column ${c} is owned by rooms ${per[c].room} and ${room}`)
      if (per[c] === null || room < per[c].room) per[c] = mine
    }
    hops.push(...b.meta.hops)
  }
  let S = 0
  for (const p of per) if (p) S += p.to - p.from
  const start = new Uint32Array(COLUMNS + 1), top = new Float32Array(S), ceil = new Float32Array(S), slide = new Uint8Array(S)
  const kind = new Uint8Array(COLUMNS), flags = new Uint8Array(COLUMNS), region = new Uint8Array(COLUMNS).fill(NONE), water = new Uint8Array(COLUMNS).fill(NONE)
  const waters = [], waterIx = new Map(), x0 = t.i * TILE, z0 = t.j * TILE
  const zones = plan.zones.filter((z) => z.x + z.r >= x0 && z.x - z.r <= x0 + TILE && z.z + z.r >= z0 && z.z - z.r <= z0 + TILE)
  const tableIx = (y, name) => {
    const key = `${Math.round(y * 100)}|${name}`
    let ix = waterIx.get(key)
    if (ix === undefined) { ix = waters.length; waterIx.set(key, ix); waters.push({ y: Math.round(y * 100) / 100, kind: name }) }
    return ix
  }
  let s = 0
  for (let c = 0; c < COLUMNS; c++) {
    start[c] = s
    const p = per[c]
    if (!p) continue
    kind[c] = p.kind; flags[c] = p.flags; region[c] = p.room
    if (corruptRooms.has(p.room) || zones.some((z) => Math.hypot(x0 + (c % TILE) - z.x, z0 + ((c / TILE) | 0) - z.z) <= z.r)) flags[c] |= FLAG.corrupt
    let low = false
    for (let q = p.from; q < p.to; q++, s++) {
      top[s] = p.A.top[q]; ceil[s] = p.A.ceil[q]; slide[s] = p.A.slide[q]
      if (top[s] < SEA) low = true
    }
    if (p.wy === p.wy) water[c] = tableIx(p.wy, p.wk === 2 ? 'channel' : 'pool')
    else if (low) water[c] = tableIx(SEA, 'sea')
  }
  start[COLUMNS] = s
  for (const [c, bits] of t.flags) if (per[c]) flags[c] |= bits
  hops.sort((a, b) => a.a.x - b.a.x || a.a.z - b.a.z || a.a.y - b.a.y)
  const bytes = encodeWalkTile({ i: t.i, j: t.j, start, top, ceil, slide, kind, flags, region, water, waters, hops })
  const sheet = waterMesh(t, per, water, waters)
  atomicWrite(join(o.out, `t${t.i}_${t.j}.walk`), bytes)
  return { bytes: bytes.length, water: sheet }
}

for (let k = o.slice; k < plan.tiles.length; k += o.of) {
  const t = plan.tiles[k], t0 = Date.now()
  const mesh = packMesh(t), walk = packWalk(t)
  console.log(JSON.stringify({ i: t.i, j: t.j, tris: mesh.tris, meshBytes: mesh.bytes, walkBytes: walk ? walk.bytes : 0, waterBytes: walk ? walk.water : 0, ms: Date.now() - t0 }))
}
console.log(JSON.stringify({ done: true, maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024) }))
