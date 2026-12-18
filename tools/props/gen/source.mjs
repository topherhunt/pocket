// The mesh a prop is built from (tools/mesh/adaptive/build.mjs): its generation, work/<id>/meshes/0.glb, in the shipped frame. A
// Trellis mesh is that already. Tripo's low-poly one sits under a node yaw, which is dropped, and takes the roster's edits: `cut`
// pieces go and `glass` pieces have their red texels painted dark glass (pieces.mjs), and `delight` takes the baked top-down light
// out of the map (delight.mjs).

import fs from 'node:fs'
import path from 'node:path'
import { readGlbChunks, viewOf } from '../../tripo-pack.mjs'
import { delightJpeg } from './delight.mjs'
import { cutPieces, paintGlass } from './pieces.mjs'

const pad4 = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)])

/** A GLB file's bytes from its chunks. */
export function glbBytes(json, bin) {
  const j = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20), b = pad4(bin, 0)
  const head = Buffer.alloc(20), binHead = Buffer.alloc(8)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + b.length, 8)
  head.writeUInt32LE(j.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
  binHead.writeUInt32LE(b.length, 0); binHead.writeUInt32LE(0x004e4942, 4)
  return Buffer.concat([head, j, binHead, b])
}

/** Writes the low-poly generation `src` to `out`, edited as `meta` says. */
export function writeLowSource(src, out, meta) {
  let { json, bin } = readGlbChunks(src)
  const nodes = json.nodes.filter((n) => n.mesh !== undefined)
  if (nodes.length !== 1 || json.materials.length !== 1) throw new Error(`${src}: ${nodes.length} mesh nodes and ${json.materials.length} materials, expected one of each`)
  const { rotation, translation, scale } = nodes[0]
  if (rotation || translation || scale) throw new Error(`${src}: the mesh node spells its transform as TRS, which is not carried`)
  if (meta.cut) ({ json, bin } = cutPieces(src, json, bin, meta.cut))
  const slot = json.textures[json.materials[0].pbrMetallicRoughness.baseColorTexture.index].source
  let image = viewOf(json, bin, json.images[slot].bufferView)
  if (meta.delight) image = delightJpeg(src, image).png
  if (meta.glass) image = paintGlass(src, image, json, bin, meta.glass).png
  // The colour map alone, appended; the maps it replaces stay behind as orphans in this throwaway file.
  const at = pad4(bin, 0)
  const packed = {
    ...json,
    nodes: json.nodes.map(({ matrix, ...n }) => n),
    bufferViews: [...json.bufferViews, { buffer: 0, byteOffset: at.length, byteLength: image.length }],
    buffers: [{ byteLength: at.length + image.length }],
    images: [{ bufferView: json.bufferViews.length, mimeType: image[0] === 0x89 ? 'image/png' : 'image/jpeg' }],
    textures: [{ source: 0 }],
    materials: [{ name: json.materials[0].name, doubleSided: json.materials[0].doubleSided ?? false, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
  }
  delete packed.samplers
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, glbBytes(packed, Buffer.concat([at, image])))
}
