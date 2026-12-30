// The baked ground under the roads, public/world-v19/road-ground.bin (scripts/lib/road-ground.mjs, by scripts/bake-content.mjs): what each tile a road, house path or plaza crosses has that its pack's land.bin does not. Three-free. The file is a Uint32 length, that many bytes of JSON `{ stamps, tiles: { pack: [[at, more, extra, drops, from], …] } }`, `at` a tile's own offset in land.bin, and from the next multiple of 4 each tile's bytes: `extra` vertices as tiles.js lays them out, ON Int16 for each, the numbers of the tile's own ground triangles to leave out, and the triangles to add.
export const LEVELS = 5 // the finest levels, which show the stones
export const ON = 4 // numbers a vertex: metres along and across its road, how far off the road's middle as RoadLines measures it, signed by the side, and how far past its end
export const UNIT = [64, 64, 128, 128] // what one metre of each is stored as
export const NONE = [0, 0, 32640, 32640] // those of a vertex without stones
export const REPEAT = 3 // metres one repeat of the cobbles covers

export function encodeRoadGround(stamps, packs) {
  const tiles = {}, parts = []
  let from = 0
  for (const [name, list] of packs) tiles[name] = list.map(({ at, more, extra, drops, bytes }) => { const row = [at, more, extra, drops, from]; parts.push(bytes); from += bytes.length; return row })
  const head = new TextEncoder().encode(JSON.stringify({ stamps, tiles })), start = Math.ceil((4 + head.length) / 4) * 4, out = new Uint8Array(start + from)
  new DataView(out.buffer).setUint32(0, head.length, true)
  out.set(head, 4)
  let o = start
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

/** `{ stamps, tiles }`: `tiles` a pack's name to a Map from a tile's `at` to `{ more, lay }`, the triangles it gains, and `lay(t, land)`, the whole tile as one laid out like land.bin's, `{ land, at, nv, ni, is, road }`, `road` its ON Int16 a vertex. */
export function decodeRoadGround(buffer) {
  const long = new DataView(buffer).getUint32(0, true), { stamps, tiles } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, long))), start = Math.ceil((4 + long) / 4) * 4
  return { stamps, tiles: new Map(Object.entries(tiles).map(([name, list]) => [name, new Map(list.map(([at, more, extra, drops, from]) => [at, { more, lay: (t, land) => lay(t, land, buffer, start + from, more, extra, drops) }]))])) }
}

function lay(t, land, file, from, more, extra, drops) {
  const n = t.nv, nv = n + extra, ni = t.ni + more * 3, bytes = new Uint8Array(Math.ceil((nv * 20 + ni * 2) / 4) * 4), road = new Int16Array(nv * ON)
  for (const [k, size] of [[0, 8], [8, 4], [12, 4], [16, 4]]) { bytes.set(new Uint8Array(land, t.at + n * k, n * size), nv * k); bytes.set(new Uint8Array(file, from + extra * k, extra * size), nv * k + n * size) }
  for (let i = 0; i < n; i++) road.set(NONE, i * ON)
  road.set(new Int16Array(file, from + extra * 20, extra * ON), n * ON)
  const was = new Uint16Array(land, t.at + n * 20, t.ni), idx = new Uint16Array(bytes.buffer, nv * 20, ni), out = new Uint16Array(file, from + extra * (20 + ON * 2), drops), g0 = t.is[1], g1 = t.is[2]
  idx.set(was.subarray(0, g0))
  let o = g0, d = 0
  for (let i = g0; i < g1; i += 3) if (d < drops && out[d] === (i - g0) / 3) d++; else { idx[o++] = was[i]; idx[o++] = was[i + 1]; idx[o++] = was[i + 2] }
  const put = new Uint16Array(file, from + extra * (20 + ON * 2) + drops * 2, (more + drops) * 3)
  idx.set(put, o); idx.set(was.subarray(g1), o + put.length)
  return { land: bytes.buffer, at: 0, nv, ni, is: t.is.map((v, k) => (k < 2 ? v : v + more * 3)), road }
}
