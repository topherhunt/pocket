// The world package's coarse u8 rasters (`cover.bin`: tree cover, `corrupt.bin`: corruption), one byte per CELL-metre cell, rows along z. Three-free.
import { FORMAT } from './format.js'

export const RASTER_CELL = 8
const MAGIC = 0x54534152 // 'RAST'

/** { x0, z0, cell, w, h, data } to bytes; (x0, z0) is the island point of the first cell's corner. */
export function encodeRaster({ x0, z0, cell, w, h, data }) {
  if (data.length !== w * h) throw new Error(`raster: ${data.length} bytes for ${w} x ${h} cells`)
  const out = new Uint8Array(28 + data.length), dv = new DataView(out.buffer)
  dv.setUint32(0, MAGIC, true); dv.setUint16(4, FORMAT, true)
  dv.setInt32(8, x0, true); dv.setInt32(12, z0, true); dv.setUint32(16, cell, true); dv.setUint32(20, w, true); dv.setUint32(24, h, true)
  out.set(data, 28)
  return out
}

export function decodeRaster(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 28 || dv.getUint32(0, true) !== MAGIC) throw new Error('raster: not a raster file')
  if (dv.getUint16(4, true) !== FORMAT) throw new Error(`raster: format ${dv.getUint16(4, true)}, this client reads ${FORMAT}`)
  const w = dv.getUint32(20, true), h = dv.getUint32(24, true)
  if (bytes.length !== 28 + w * h) throw new Error(`raster: ${bytes.length} bytes, header says ${28 + w * h}`)
  return { x0: dv.getInt32(8, true), z0: dv.getInt32(12, true), cell: dv.getUint32(16, true), w, h, data: bytes.slice(28) }
}

/** The cell value at island point (x, z); throws outside the raster. */
export function rasterAt(r, x, z) {
  const i = Math.floor((x - r.x0) / r.cell), j = Math.floor((z - r.z0) / r.cell)
  if (i < 0 || j < 0 || i >= r.w || j >= r.h) throw new Error(`raster: (${x}, ${z}) is outside ${r.w} x ${r.h} cells from (${r.x0}, ${r.z0})`)
  return r.data[j * r.w + i]
}
