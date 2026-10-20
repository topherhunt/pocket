// Gates the LOD tiers tools/mesh/remesh.mjs files into the creature work dirs.
//
//   node scripts/check-remesh.mjs
//
// Like check-blend-rig, this never runs Blender: remesh.py refuses to write an
// unsealed tier, and this re-reads what landed on disk. Sealed means every
// edge, welded by position, borders exactly two triangles -- a GLB splits
// vertices along UV seams, so counting edges by index would call every seam
// an opening.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const WORK = path.join(ROOT, 'tools/creatures/work')

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

function readGlb(file) {
  const buf = fs.readFileSync(file)
  const jsonLen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const bin = buf.subarray(20 + jsonLen + 8)
  const read = (index) => {
    const acc = json.accessors[index]
    const view = json.bufferViews[acc.bufferView]
    const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0)
    const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[acc.componentType]
    const width = { SCALAR: 1, VEC3: 3 }[acc.type]
    return new Type(bin.buffer.slice(bin.byteOffset + start, bin.byteOffset + start + acc.count * width * Type.BYTES_PER_ELEMENT))
  }
  return json.meshes.flatMap((m) => m.primitives).map((p) => ({ position: read(p.attributes.POSITION), index: read(p.indices) }))
}

function seal(prims) {
  const ids = new Map()
  const edges = new Map()
  let tris = 0
  for (const { position, index } of prims) {
    const welded = Array.from({ length: position.length / 3 }, (_, i) => {
      const key = `${position[i * 3]},${position[i * 3 + 1]},${position[i * 3 + 2]}`
      if (!ids.has(key)) ids.set(key, ids.size)
      return ids.get(key)
    })
    for (let t = 0; t < index.length; t += 3) {
      tris++
      const v = [welded[index[t]], welded[index[t + 1]], welded[index[t + 2]]]
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3]
        const key = a < b ? `${a}_${b}` : `${b}_${a}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
  }
  let open = 0, nonManifold = 0
  for (const n of edges.values()) {
    if (n === 1) open++
    else if (n > 2) nonManifold++
  }
  return { tris, open, nonManifold }
}

console.log('every remeshed tier on disk')
const ids = fs.existsSync(WORK) ? fs.readdirSync(WORK).filter((id) => fs.existsSync(path.join(WORK, id, 'state.json'))) : []
let seen = 0
for (const id of ids) {
  const state = JSON.parse(fs.readFileSync(path.join(WORK, id, 'state.json'), 'utf8'))
  for (const m of state.meshes ?? []) {
    for (const lod of (m.lods ?? []).filter((l) => l.kind === 'remesh')) {
      seen++
      const file = `${m.file.replace(/\.[^.]+$/, '')}-lod${lod.level}.glb`
      const full = path.join(WORK, id, 'meshes', file)
      if (!fs.existsSync(full)) {
        check(false, `${id}/${file} exists`, 'state.json records it')
        continue
      }
      const s = seal(readGlb(full))
      check(s.open === 0 && s.nonManifold === 0, `${id}/${file} is sealed`, `${s.open} open, ${s.nonManifold} non-manifold edges`)
      check(Math.abs(s.tris - lod.targetTris) <= 0.02 * lod.targetTris, `${id}/${file} lands on its target`, `${s.tris} of ${lod.targetTris} tris`)
      check(s.tris === lod.tris, `${id}/${file} matches state.json`, `${s.tris} on disk, ${lod.tris} recorded`)
    }
  }
}
// Not an assertion: the work dir is gitignored, so a fresh clone has no tiers.
if (!seen) console.log('       no remeshed tiers here, nothing to check')

if (failures) {
  console.log(`\n${failures} failure(s)`)
  process.exit(1)
}
console.log('\nall remesh checks passed')
