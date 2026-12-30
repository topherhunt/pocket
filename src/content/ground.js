// A v19 pack's plan and mesh as placement reads them: which cells are room floor of which biome, which room each is in, how far each is from a wall, a way, water and the sea, and the ground's height off the triangles that are drawn. Three-free.
import { distances } from '../v19/grid.js'
import { MASK, NOWHERE } from './cover-ground.js'

const ROOM = 1 // walk.bin's byte for a cell in a room
const WALL = 1.1
const SEA = 3 // walk.bin's byte for a cell past the plan, out at sea
const SWAMP_BED = 7, SWAMP = 4 // soil.bin's index past the six biomes, and the biome it lies in

/** `index` and `walk` are the pack's JSON, `land` and `waterBin` its ArrayBuffers, `cells` walk.bin and `soil` soil.bin inflated to Uint8Arrays. */
export function groundOf({ index, walk, land, waterBin, cells, soil }) {
  const { x0, z0, w, h, res } = index.map, n = w * h, kind = cells.subarray(2 * n), rooms = new Int16Array(cells.slice(0, 2 * n).buffer), sw = Math.ceil(w / 2)
  if (kind.length !== n) throw new Error(`content: walk.bin holds ${cells.length} bytes for ${n} cells`)
  const cell = (x, z) => { const i = Math.round((x - x0) / res), j = Math.round((z - z0) / res); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i }
  const on = new Uint8Array(n)
  for (const { pts } of [...walk.ways, ...walk.built, ...walk.slides].map(([, , p]) => ({ pts: p }))) {
    for (let i = 0; i + 5 < pts.length; i += 3) {
      const [dx, dz] = [pts[i + 3] - pts[i], pts[i + 5] - pts[i + 2]], m = Math.max(1, Math.ceil(Math.hypot(dx, dz) / res))
      for (let q = 0; q <= m; q++) { const k = cell(pts[i] + (dx * q) / m, pts[i + 2] + (dz * q) / m); if (k >= 0) on[k] = 1 }
    }
  }
  const way = distances(on, w, h).d, edge = distances(kind.map((k) => (k === ROOM ? 0 : 1)), w, h).d

  /** Raises each cell of `grid` under a triangle to its height there. */
  const raise = (grid, ax, ay, az, bx, by, bz, cx, cy, cz) => {
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
    if (Math.abs(d) < 1e-6) return
    const lo = (a, b, c, from) => Math.max(0, Math.floor((Math.min(a, b, c) - from) / res)), hi = (a, b, c, from, most) => Math.min(most - 1, Math.ceil((Math.max(a, b, c) - from) / res))
    for (let j = lo(az, bz, cz, z0); j <= hi(az, bz, cz, z0, h); j++) for (let i = lo(ax, bx, cx, x0); i <= hi(ax, bx, cx, x0, w); i++) {
      const x = x0 + i * res, z = z0 + j * res, p = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, q = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
      if (p >= -1e-3 && q >= -1e-3 && p + q <= 1.001) grid[j * w + i] = Math.max(grid[j * w + i], p * ay + q * by + (1 - p - q) * cy)
    }
  }
  const wet = new Float32Array(n).fill(-Infinity), v = new Float32Array(waterBin)
  for (const { at, n: count } of index.water) for (let o = at / 4; o < at / 4 + count; o += 9) raise(wet, ...v.subarray(o, o + 9))

  const fine = index.tiles.filter((t) => t.l === 0), side = fine[0].s, tiles = new Map(fine.map((t) => [`${Math.floor(t.x / side)},${Math.floor(t.z / side)}`, t])), meshes = new Map()
  const mesh = (t) => {
    if (!meshes.has(t)) {
      const raw = new Uint16Array(land, t.at, t.nv * 4), p = new Float32Array(t.nv * 3), wide = t.s * 1.25
      for (let i = 0; i < t.nv; i++) { p[i * 3] = t.x - t.s / 8 + (raw[i * 4] / 65535) * wide; p[i * 3 + 1] = t.y0 + (raw[i * 4 + 1] / 65535) * (t.y1 - t.y0); p[i * 3 + 2] = t.z - t.s / 8 + (raw[i * 4 + 2] / 65535) * wide }
      meshes.set(t, { p, ix: new Uint16Array(land, t.at + t.nv * 20 + t.is[1] * 2, t.is[2] - t.is[1]) })
    }
    return meshes.get(t)
  }
  const top = new Float32Array(n).fill(-Infinity)
  for (const t of fine) {
    const { p, ix } = mesh(t)
    for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]; raise(top, p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]) }
  }
  const pool = distances(top.map((y, k) => (wet[k] > y + 0.1 ? 1 : 0)), w, h).d
  // The sea is the ground under sea level that joins the open sea, so a deep swamp or lake inland is not.
  const salt = Uint8Array.from(kind, (k) => (k === SEA ? 1 : 0)), queue = []
  salt.forEach((s, k) => { if (s) queue.push(k) })
  while (queue.length) {
    const k = queue.pop(), i = k % w
    for (const o of [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w]) if (o >= 0 && o < n && !salt[o] && kind[o] !== ROOM && top[o] < 0) { salt[o] = 1; queue.push(o) }
  }
  const coast = distances(salt, w, h).d, soilAt = (k) => { const s = soil[2 * ((Math.floor(k / w) >> 1) * sw + ((k % w) >> 1))]; return s === SWAMP_BED ? SWAMP : s }

  /** The height of the highest surface over (x, z), or NaN. */
  const height = (x, z) => {
    const t = tiles.get(`${Math.floor(x / side)},${Math.floor(z / side)}`)
    if (!t) return NaN
    const { p, ix } = mesh(t)
    let best = NaN
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ax = p[a], az = p[a + 2], bx = p[b], bz = p[b + 2], cx = p[c], cz = p[c + 2]
      if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      if (Math.abs(d) < 1e-6) continue
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
      if (l1 < -1e-4 || l2 < -1e-4 || l1 + l2 > 1.0001) continue
      const y = l1 * p[a + 1] + l2 * p[b + 1] + (1 - l1 - l2) * p[c + 1]
      if (!(y <= best)) best = y
    }
    return best
  }
  /** What live cover needs to know of the ground (cover-ground.js), its MASK planes one after another; `trodden(x, z)` is metres to ground worn bare besides the ways. */
  const mask = (trodden) => {
    const step = MASK.res / res, mw = Math.ceil(w / step), mh = Math.ceil(h / step), out = new Uint8Array(4 * mw * mh), rise = Math.round(1 / res)
    // The foot of a wall: ground with other ground over WALL m higher a metre away.
    const foot = distances(top.map((y, k) => { const i = k % w; return [i >= rise ? k - rise : -1, i < w - rise ? k + rise : -1, k - rise * w, k + rise * w].some((o) => o >= 0 && o < n && top[o] > y + WALL) ? 1 : 0 }), w, h).d
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
      const k = Math.min(h - 1, j * step) * w + Math.min(w - 1, i * step), o = j * mw + i, biome = soilAt(k)
      out[o] = biome > 5 || !Number.isFinite(top[k]) ? NOWHERE : biome;
      [Math.min(Math.sqrt(way[k]) * res, trodden(x0 + i * MASK.res, z0 + j * MASK.res)), Math.sqrt(foot[k]) * res, Math.sqrt(pool[k]) * res].forEach((d, p) => { out[(p + 1) * mw * mh + o] = Math.round(Math.min(MASK.far, d) * MASK.unit) })
    }
    return { x0, z0, w: mw, h: mh, bytes: out }
  }
  return {
    index, mask, seed: index.seed,
    /** The whole plan, a cell at a time: `floor(k)` whether cell k is room floor, `rooms` its place in walk.json's nodes, `top` its ground, `wet` its water's level, `sea(k)` whether it is the open sea, `biome(k)` over 5 off the six. */
    plan: { w, h, res, rooms, top, wet, floor: (k) => kind[k] === ROOM, sea: (k) => salt[k] === 1, biome: soilAt }, x0, z0, x1: x0 + w * res, z1: z0 + h * res, height,
    /** What the plan says at (x, z): `{ biome, room, edge, way, pool, water }`: the room's middle [x, z], metres to a wall, a way and open water, and the water's level (-Infinity where dry), or null off its room floors. */
    at(x, z) {
      const k = cell(x, z)
      if (k < 0 || kind[k] !== ROOM) return null
      const biome = soilAt(k), node = walk.nodes[rooms[k]]
      return biome > 5 || !node ? null : { biome, room: [node[0], node[2]], edge: Math.sqrt(edge[k]) * res, way: Math.sqrt(way[k]) * res, pool: Math.sqrt(pool[k]) * res, water: wet[k] }
    },
    /** Of ground at (x, z), on or off a floor: `{ biome, sea, water }`, the biome of its soil, metres to the sea and the water's level, or null off the six biomes. */
    shore(x, z) { const k = cell(x, z), biome = k < 0 ? 9 : soilAt(k); return biome > 5 ? null : { biome, sea: Math.sqrt(coast[k]) * res, water: wet[k] } },
    /** Metres from (x, z), on or off a floor, to the nearest way. */
    wayFrom(x, z) { const k = cell(x, z); return k < 0 ? 0 : Math.sqrt(way[k]) * res },
  }
}
