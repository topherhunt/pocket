// Writes tools/creatures/marionette/rigs.json: each trial creature's joints in the shipped geometry's frame and order (ship-roster.mjs's F), with its rig's groupings.
//   node tools/creatures/marionette/export-rigs.mjs
import fs from 'node:fs'
import { readGlb } from '../apply-rig-edit.mjs'
import { worldFrame } from '../ship-skinned.mjs'

const IDS = ['bowerstag', 'gravelfist', 'echowing', 'gyreking', 'vinecoil', 'rootcrawler', 'sapweaver', 'nightvane', 'sandray', 'icewisp']
const { forms } = JSON.parse(fs.readFileSync('public/creatures/roster/roster.json'))
const geo = fs.readFileSync('public/creatures/roster/geo.bin')

const floats = (json, bin, i) => {
  const a = json.accessors[i], v = json.bufferViews[a.bufferView]
  if (a.componentType !== 5126 || (v.byteStride && v.byteStride !== 12)) throw new Error('expected tight floats')
  const n = a.count * { VEC3: 3, MAT4: 16 }[a.type], at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  return Float32Array.from({ length: n }, (_, k) => bin.readFloatLE(at + k * 4))
}

const out = {}
for (const id of IDS) {
  const body = forms[id]
  const { json, bin } = readGlb(`tools/creatures/work/${id}/rigged.glb`)
  const map = JSON.parse(fs.readFileSync(`tools/creatures/work/${id}/rig-map.json`))
  const rig = JSON.parse(fs.readFileSync(`tools/creatures/rigs/${id}.json`))
  const skin = json.skins[0]
  const prim = json.meshes[json.nodes.find((n) => n.mesh !== undefined && n.skin !== undefined).mesh].primitives[0]
  const P = floats(json, bin, prim.attributes.POSITION)
  const fr = worldFrame(map, P)
  const k = body.sizeM / (body.fit === 'height' ? fr.height : Math.max(fr.span, fr.width, fr.height))
  const move = ([x, y, z]) => [(fr.c * x + fr.s * z + fr.t[0]) * k, (y + fr.t[1]) * k, (fr.c * z - fr.s * x + fr.t[2]) * k]

  const L = body.lods[0]
  if (P.length / 3 !== L.verts) throw new Error(`${id}: ${P.length / 3} rig vertices, ${L.verts} shipped`)
  let err = 0
  for (let v = 0; v < L.verts; v++) {
    const p = move([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]])
    for (let a = 0; a < 3; a++) err = Math.max(err, Math.abs(p[a] - (L.lo[a] + (geo.readUInt16LE(L.pos + (v * 3 + a) * 2) / 65535) * (L.hi[a] - L.lo[a]))))
  }
  if (err > body.sizeM * 1e-3) throw new Error(`${id}: joints' frame is off the shipped mesh by ${err}`)

  const ibm = floats(json, bin, skin.inverseBindMatrices)
  const joints = skin.joints.map((n, j) => {
    // Rest position = -Rt * t of the rigid inverse bind.
    const m = ibm.subarray(j * 16, j * 16 + 16)
    const s2 = m[0] ** 2 + m[1] ** 2 + m[2] ** 2
    const at = [0, 1, 2].map((r) => -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14]) / s2)
    return { name: json.nodes[n].name, at: move(at) }
  })
  if (joints.length !== body.joints) throw new Error(`${id}: ${joints.length} joints, roster says ${body.joints}`)
  const parentName = new Map()
  for (const n of json.nodes) for (const c of n.children ?? []) parentName.set(json.nodes[c].name, n.name)
  // The rig file's `at`/`tip` are in its own scale: only the tip's offset from its joint is taken, scaled by the ratio of the two rigs' joint spans.
  const ref = new Map(rig.joints.map((j) => [j.name, j]))
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  let sa = 0, sb = 0
  for (const j of joints) { const r = ref.get(j.name), r0 = ref.get(joints[0].name); if (r) { sa += d(j.at, joints[0].at); sb += d(r.at, r0.at) } }
  const scale = sa / sb
  let off = 0
  for (const j of joints) {
    j.parent = joints.findIndex((q) => q.name === parentName.get(j.name))
    let r = ref.get(j.name), flip = 1
    if (!r && j.name.endsWith('.R')) { r = ref.get(j.name.replace(/\.R$/, '.L')); flip = -1 }
    if (r?.tip) j.tip = j.at.map((v, a) => v + (r.tip[a] - r.at[a]) * scale * (a === 2 ? flip : 1))
    if (r && flip === 1) for (let a = 0; a < 3; a++) off = Math.max(off, Math.abs(j.at[a] - joints[0].at[a] - (r.at[a] - ref.get(joints[0].name).at[a]) * scale))
  }
  const side = (chain) => chain.map((n) => n.replace(/\.L$/, '.R'))
  const both = (list) => (list ?? []).flatMap((l) => (l.mirror ? [l.chain, side(l.chain)] : [l.chain]))
  out[id] = { joints, spine: rig.spine ?? [], head: rig.head ?? [], tail: rig.tail ?? [], legs: both(rig.legs), wings: both(rig.wings), arms: both(rig.arms), ripple: (rig.ripple ?? []).flat() }
  const names = new Set(joints.map((j) => j.name))
  for (const c of [...out[id].legs, ...out[id].wings, ...out[id].arms].flat()) if (!names.has(c)) throw new Error(`${id}: no joint ${c}`)
  console.log(id.padEnd(12), `mesh match ${(err * 1000).toFixed(2)} mm`, `rig file match ${(off * 1000).toFixed(1)} mm`, `scale ${scale.toFixed(3)}`)
}
fs.writeFileSync('tools/creatures/marionette/rigs.json', JSON.stringify(out))
