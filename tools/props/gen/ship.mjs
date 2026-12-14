// ---------------------------------------------------------------------------
// Ships props into public/gen-props/, the only bridge between the gitignored
// prop workspace and the world.
//
//   node tools/props/gen/ship.mjs <id ...>
//
// Each prop ships ONE mesh, its adaptive LOD0 (work/<id>/meshes/0-adaptive.glb,
// built by tools/mesh/adaptive/build.mjs, design/43-remesh.md), as
// public/gen-props/<id>.glb on <id>.webp, its colour map boxed to the roster's
// `texPx`, packed the way tools/creatures/ship.mjs packs a critter. Past LOD0 the
// world draws the prop's baked card (design/05-rendering.md), so no lower tier
// ships. A roster `delight` flag takes the baked top-down light out of the map
// (delight.mjs); `cut` pieces are dropped and `glass` pieces have their red texels
// painted dark glass (pieces.mjs). NOT public/props/: `npm run props` wipes that
// tree before the Blender build writes it.
//
// The mesh node ships under the IDENTITY: a prop's yaw is the scatter's roll,
// and in its own frame the mesh is axis-aligned (a log along X, a stump up Y),
// which is what the world measures its length and radius off (src/v2/render/gen-props.js).
// ---------------------------------------------------------------------------

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { shipTexPx } from './prop-roster.mjs'
import { readMeta, workDir } from './workspace.mjs'
import { packTexture, readGlbChunks, viewOf } from '../../tripo-pack.mjs'
import { delightJpeg } from './delight.mjs'
import { cutPieces, paintGlass } from './pieces.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const OUT = path.join(ROOT, 'public/gen-props')

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/** The one mesh node of a GLB, which must spell its transform as a matrix (or nothing): what Tripo and three's exporter both write. */
function meshNode(id, json) {
  const nodes = json.nodes.filter((n) => n.mesh !== undefined)
  if (nodes.length !== 1) throw new Error(`${id}: ${nodes.length} mesh nodes, expected one`)
  const node = nodes[0]
  if (node.rotation || node.translation || node.scale) throw new Error(`${id}: the mesh node spells its transform as TRS, which this shipper does not carry`)
  return node
}

/** The prop's adaptive LOD0 on its own colour map. */
function ship(id) {
  const meta = readMeta(id)
  const src = path.join(workDir(id), 'meshes', '0-adaptive.glb')
  if (!fs.existsSync(src)) throw new Error(`${id}: no meshes/0-adaptive.glb -- build it with node tools/mesh/adaptive/build.mjs ${id}`)
  let glb = readGlbChunks(src)
  const notes = []
  if (meta.cut) {
    glb = cutPieces(src, glb.json, glb.bin, meta.cut)
    notes.push(`${glb.cut} tris cut`)
  }
  const slot = glb.json.materials[0]?.pbrMetallicRoughness?.baseColorTexture
  if (!slot) throw new Error(`${id}: ${src} has no base colour map`)
  const tex = glb.json.textures[slot.index]
  let image = viewOf(glb.json, glb.bin, glb.json.images[tex.source ?? tex.extensions.EXT_texture_webp.source].bufferView)
  if (meta.delight) {
    image = delightJpeg(src, image).png
    notes.push('delighted')
  }
  if (meta.glass) {
    const glass = paintGlass(src, image, glb.json, glb.bin, meta.glass)
    image = glass.png
    notes.push(`${glass.painted} texels glassed`)
  }
  const texture = `${id}.webp`
  const texPx = shipTexPx(meta)
  packTexture(image, path.join(OUT, texture), texPx)
  pack(id, src, glb, `${id}.glb`, texture, [`texture ${texPx}px ${(fs.statSync(path.join(OUT, texture)).size / 1024).toFixed(0)} KB`, ...notes].join(', '))
}

/** One GLB (`src`'s chunks, `{ json, bin }`) with only the bufferViews its accessors read, its images replaced by `texture` as an external EXT_texture_webp image, its mesh node under the identity. */
function pack(id, src, { json, bin }, outName, texture, note) {
  const required = (json.extensionsRequired ?? []).filter((e) => e !== 'EXT_texture_webp')
  if (required.length) throw new Error(`${id}: ${src} requires ${required.join(', ')}, which this shipper does not carry`)
  if (json.materials.length !== 1 || json.meshes.length !== 1) throw new Error(`${id}: ${json.materials.length} materials and ${json.meshes.length} meshes in ${src}, expected one of each`)
  const node = meshNode(id, json)
  const views = [], parts = [], index = new Map()
  let off = 0
  for (const acc of json.accessors) {
    if (acc.bufferView === undefined || acc.sparse) throw new Error(`${id}: a sparse accessor, which this shipper does not carry`)
    if (index.has(acc.bufferView)) continue
    const bytes = viewOf(json, bin, acc.bufferView)
    index.set(acc.bufferView, views.length)
    views.push({ ...json.bufferViews[acc.bufferView], byteOffset: off, byteLength: bytes.length })
    const pad = (4 - (bytes.length % 4)) % 4
    parts.push(bytes, Buffer.alloc(pad))
    off += bytes.length + pad
  }
  const { name, doubleSided } = json.materials[0]
  const packed = {
    ...json,
    nodes: json.nodes.map((n) => n === node ? { ...n, matrix: IDENTITY } : n),
    extensionsUsed: ['EXT_texture_webp'],
    extensionsRequired: ['EXT_texture_webp'],
    accessors: json.accessors.map((a) => ({ ...a, bufferView: index.get(a.bufferView) })),
    bufferViews: views,
    buffers: [{ byteLength: off }],
    images: [{ uri: texture, mimeType: 'image/webp' }],
    textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }],
    materials: [{ name, doubleSided, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
  }
  delete packed.samplers
  // glTF pads the JSON chunk with spaces and the BIN chunk with zeros, each to four bytes.
  let jsonBuf = Buffer.from(JSON.stringify(packed), 'utf8')
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)])
  const binBuf = Buffer.concat(parts)
  const header = Buffer.alloc(12), jsonHead = Buffer.alloc(8), binHead = Buffer.alloc(8)
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + jsonBuf.length + binBuf.length, 8)
  jsonHead.writeUInt32LE(jsonBuf.length, 0); jsonHead.writeUInt32LE(0x4e4f534a, 4)
  binHead.writeUInt32LE(binBuf.length, 0); binHead.writeUInt32LE(0x004e4942, 4)
  const out = path.join(OUT, outName)
  fs.writeFileSync(out, Buffer.concat([header, jsonHead, jsonBuf, binHead, binBuf]))
  console.log(`ship ${outName}: ${path.basename(src)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${note})`)
}

const ids = process.argv.slice(2)
if (!ids.length) throw new Error('name the props to ship: node tools/props/gen/ship.mjs <id ...>')
fs.mkdirSync(OUT, { recursive: true })
for (const id of ids) ship(id)
