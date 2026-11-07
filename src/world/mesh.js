// The world package's terrain mesh codec (design/pocket/systems/v5-client.md §A, `.mesh` and `far.mesh`). Positions are u16 steps of `hstep` m in x and z from (x0, z0) and of 1 cm in y from `ybase`; a tile's steps are powers of two, so two tiles' border vertices quantize to the same island point. Normals are octahedral i8 pairs, colours sRGB bytes, ground four bytes (layer A, layer B, weight of B, light; src/world/ground-layers.js). The index holds the triangles one-fetch first; blendStart is where the rest begin (scripts/bake/ways.mjs). Three-free, for node and the browser.
import { FORMAT, TILE } from './format.js'

export const TILE_HSTEP = 1 / 512 // 64 m is 32768 steps
const MAGIC = 0x48534d50 // 'PMSH'
const HEADER = 40
const pad4 = (n) => (n + 3) & ~3

/**
 * @typedef {{ x0: number, z0: number, hstep: number, ybase: number, pos: Uint16Array, nrm: Int8Array, col: Uint8Array, ground: Uint8Array, index: Uint16Array|Uint32Array, blendStart: number }} QuantMesh
 * pos is 3 u16 per vertex (x, y, z steps), nrm 2 i8 per vertex, col 3 u8, ground 4 u8; ybase is cm; blendStart counts indices.
 */

const oct = (x, y, z) => {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
  let u = x / l, v = z / l
  if (y < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; v = b }
  return [Math.round(u * 127), Math.round(v * 127)]
}
export function decodeOct(a, b) {
  let u = a / 127, v = b / 127
  const y = 1 - Math.abs(u) - Math.abs(v)
  if (y < 0) { const p = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), q = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = p; v = q }
  const l = Math.hypot(u, y, v) || 1
  return [u / l, y / l, v / l]
}

/** Island-space vertices (positions Float32Array xyz, normals Int8Array xyz, colours Uint8Array rgb, ground Uint8Array of 4) onto the grid whose origin is (x0, z0) and whose y base is `ybase` cm. Throws when a vertex falls outside the 16-bit range. */
export function quantize({ position, normal, color, ground }, { x0, z0, hstep, ybase }) {
  const V = position.length / 3, pos = new Uint16Array(V * 3), nrm = new Int8Array(V * 2)
  if (ground.length !== V * 4) throw new Error(`mesh: ${ground.length} ground bytes for ${V} vertices`)
  for (let v = 0; v < V; v++) {
    const q = [Math.round((position[v * 3] - x0) / hstep), Math.round(position[v * 3 + 1] * 100) - ybase, Math.round((position[v * 3 + 2] - z0) / hstep)]
    for (let c = 0; c < 3; c++) if (q[c] < 0 || q[c] > 65535) throw new Error(`mesh: vertex ${v} axis ${'xyz'[c]} is ${q[c]} steps, outside 0-65535 (x0 ${x0}, z0 ${z0}, hstep ${hstep}, ybase ${ybase})`)
    pos.set(q, v * 3)
    nrm.set(oct(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]), v * 2)
  }
  return { x0, z0, hstep, ybase, pos, nrm, col: Uint8Array.from(color), ground: Uint8Array.from(ground) }
}

/** QuantMesh to bytes. */
export function encodeMesh(m) {
  const V = m.pos.length / 3, I = m.index.length, wide = m.index instanceof Uint32Array
  if (m.nrm.length !== V * 2 || m.col.length !== V * 3 || m.ground.length !== V * 4) throw new Error('mesh: attribute lengths disagree with positions')
  if (I % 3) throw new Error(`mesh: ${I} indices is not whole triangles`)
  if (!Number.isInteger(m.blendStart) || m.blendStart < 0 || m.blendStart > I || m.blendStart % 3) throw new Error(`mesh: blendStart ${m.blendStart} of ${I} indices`)
  for (let k = 0; k < I; k++) if (m.index[k] >= V) throw new Error(`mesh: index ${k} is ${m.index[k]}, past ${V} vertices`)
  const sizes = [V * 6, V * 2, V * 3, V * 4, I * (wide ? 4 : 2)].map(pad4)
  const out = new Uint8Array(HEADER + sizes.reduce((a, b) => a + b, 0)), dv = new DataView(out.buffer)
  dv.setUint32(0, MAGIC, true); dv.setUint16(4, FORMAT, true); dv.setUint16(6, TILE, true)
  dv.setFloat32(8, m.x0, true); dv.setFloat32(12, m.z0, true); dv.setFloat32(16, m.hstep, true); dv.setInt32(20, m.ybase, true)
  dv.setUint32(24, V, true); dv.setUint32(28, I, true); dv.setUint8(32, wide ? 1 : 0); dv.setUint32(36, m.blendStart, true)
  let o = HEADER
  for (const [a, size] of [[m.pos, sizes[0]], [m.nrm, sizes[1]], [m.col, sizes[2]], [m.ground, sizes[3]], [m.index, sizes[4]]]) {
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o)
    o += size
  }
  return out
}

/** Bytes to QuantMesh; throws on a wrong magic, format, tile size, truncation or trailing bytes. */
export function decodeMesh(bytes) {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), dv = new DataView(ab)
  if (ab.byteLength < HEADER || dv.getUint32(0, true) !== MAGIC) throw new Error('mesh: not a mesh file')
  const f = dv.getUint16(4, true), t = dv.getUint16(6, true)
  if (f !== FORMAT || t !== TILE) throw new Error(`mesh: format ${f} tile ${t}, this client reads format ${FORMAT} tile ${TILE}`)
  const V = dv.getUint32(24, true), I = dv.getUint32(28, true), wide = dv.getUint8(32) === 1
  const sizes = [V * 6, V * 2, V * 3, V * 4, I * (wide ? 4 : 2)].map(pad4)
  if (HEADER + sizes.reduce((a, b) => a + b, 0) !== ab.byteLength) throw new Error(`mesh: ${ab.byteLength} bytes, header says ${HEADER + sizes.reduce((a, b) => a + b, 0)}`)
  let o = HEADER
  const take = (T, len, size) => { const a = new T(ab, o, len); o += size; return a }
  const pos = take(Uint16Array, V * 3, sizes[0]), nrm = take(Int8Array, V * 2, sizes[1]), col = take(Uint8Array, V * 3, sizes[2]), ground = take(Uint8Array, V * 4, sizes[3])
  const index = wide ? take(Uint32Array, I, sizes[4]) : take(Uint16Array, I, sizes[4])
  return { x0: dv.getFloat32(8, true), z0: dv.getFloat32(12, true), hstep: dv.getFloat32(16, true), ybase: dv.getInt32(20, true), pos, nrm, col, ground, index, blendStart: dv.getUint32(36, true) }
}

/** Island-space float vertices of a QuantMesh: { position, normal, color (bytes), ground (bytes) }. */
export function dequantize(m) {
  const V = m.pos.length / 3, position = new Float64Array(V * 3), normal = new Float32Array(V * 3)
  for (let v = 0; v < V; v++) {
    position[v * 3] = m.x0 + m.pos[v * 3] * m.hstep
    position[v * 3 + 1] = (m.ybase + m.pos[v * 3 + 1]) / 100
    position[v * 3 + 2] = m.z0 + m.pos[v * 3 + 2] * m.hstep
    normal.set(decodeOct(m.nrm[v * 2], m.nrm[v * 2 + 1]), v * 3)
  }
  return { position, normal, color: m.col, ground: m.ground }
}
