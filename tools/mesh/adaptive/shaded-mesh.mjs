// Writes a built GLB back with darkened inside faces added, as hinge.mjs and insides.mjs do.
import fs from 'node:fs'
import { viewOf } from '../../tripo-pack.mjs'
import { glbBytes } from '../../props/gen/source.mjs'

/** Writes `file` as one primitive of `out` { pos, nrm, uv, shade, idx }, flat arrays with `shade` one number a vertex, its paint's multiplier, kept as COLOR_0; `json` and `bin` are the built file as read, whose one map stays as it is, and `extras` joins its mesh's. */
export function writeShaded(file, { json, bin }, out, extras) {
  const count = out.pos.length / 3
  if (json.images.length !== 1 || count > 65535) throw new Error(`${file}: ${json.images.length} images and ${count} vertices`)
  const image = viewOf(json, bin, json.images[0].bufferView), prim = json.meshes[0].primitives[0]
  const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
  const parts = [bytes(new Float32Array(out.pos)), bytes(new Float32Array(out.nrm)), bytes(new Float32Array(out.uv)), bytes(Uint8Array.from(out.shade.flatMap((s) => [s, s, s, 1]), (v) => Math.round(v * 255))), bytes(new Uint16Array(out.idx)), image]
  const views = []
  let at = 0
  const padded = parts.map((p) => { const b = Buffer.concat([p, Buffer.alloc((4 - (p.length % 4)) % 4)]); views.push({ buffer: 0, byteOffset: at, byteLength: p.length }); at += b.length; return b })
  const span = (f) => [0, 1, 2].map((d) => out.pos.reduce((m, v, i) => (i % 3 === d ? f(m, v) : m), out.pos[d]))
  fs.writeFileSync(file, glbBytes({
    ...json,
    meshes: [{ ...json.meshes[0], extras: { ...json.meshes[0].extras, ...extras }, primitives: [{ ...prim, attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: span(Math.min), max: span(Math.max) },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count, type: 'VEC2' },
      { bufferView: 3, componentType: 5121, normalized: true, count, type: 'VEC4' },
      { bufferView: 4, componentType: 5123, count: out.idx.length, type: 'SCALAR' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: at }],
    images: [{ ...json.images[0], bufferView: 5 }],
  }, Buffer.concat(padded)))
}
