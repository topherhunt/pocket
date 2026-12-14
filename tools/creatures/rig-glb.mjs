/**
 * The pieces a hand-authored rig is written with (rig-stag.mjs, rig-strider.mjs):
 * the mesh in the world frame, its welded adjacency, inverse-distance skin
 * weights to stated bones, and the rigged GLB.
 */

import { readAccessor, readGlb, writeGlb } from './apply-rig-edit.mjs'

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/**
 * The mesh's vertices in the world frame: its node matrix applied and the whole
 * thing lifted so the lowest vertex is the ground. The rig is written with the
 * mesh node at identity, so the vertices themselves carry this transform.
 */
export function loadMesh(file) {
  const { json, bin } = readGlb(file)
  if (json.meshes.length !== 1 || json.meshes[0].primitives.length !== 1) throw new Error(`${file}: expected one mesh with one primitive`)
  const meshNode = json.nodes.find((n) => n.mesh !== undefined)
  if (!meshNode || json.nodes.length !== 1) throw new Error(`${file}: expected one node, the mesh`)
  const m = meshNode.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const prim = json.meshes[0].primitives[0]
  const P = readAccessor(json, bin, prim.attributes.POSITION)
  const N = readAccessor(json, bin, prim.attributes.NORMAL)
  const I = readAccessor(json, bin, prim.indices)
  const rot = (v) => [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
  ]
  const V = [], Nw = []
  for (let i = 0; i < P.length; i += 3) {
    const p = rot([P[i], P[i + 1], P[i + 2]])
    V.push([p[0] + m[12], p[1] + m[13], p[2] + m[14]])
    Nw.push(rot([N[i], N[i + 1], N[i + 2]]))
  }
  const floor = Math.min(...V.map((p) => p[1]))
  for (const p of V) p[1] -= floor
  // `m` and `floor` are the frame: a tier of the same pick is put in it by the same move.
  return { json, bin, prim, V, N: Nw, I, m, floor }
}

/**
 * Vertex adjacency over WELDED positions. A UV seam splits a vertex in two, and
 * a leg traced over unwelded vertices stops dead at its first seam.
 */
export function adjacency(V, I) {
  const rep = []
  const seen = new Map()
  V.forEach((p, i) => {
    const k = p.map((v) => v.toFixed(4)).join(',')
    if (!seen.has(k)) seen.set(k, i)
    rep[i] = seen.get(k)
  })
  const adj = new Map()
  const link = (a, b) => {
    if (a === b) return
    if (!adj.has(a)) adj.set(a, new Set())
    adj.get(a).add(b)
  }
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [rep[I[t]], rep[I[t + 1]], rep[I[t + 2]]]
    link(a, b); link(b, a); link(b, c); link(c, b); link(a, c); link(c, a)
  }
  return { rep, adj, unique: [...new Set(rep)] }
}

/** Distance from point `p` to the segment a-b. */
function segDist(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a)
  const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / l2))
  return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t])
}

const MAX_INFLUENCES = 4
const WEIGHT_FLOOR = 0.01

/**
 * Per-vertex joint indices and weights. `groupOf(v)` says which segment a vertex
 * is in; only that segment's bones may claim it.
 */
export function skinWeights(V, joints, groupOf) {
  const bones = joints.map((j, i) => ({ i, j })).filter(({ j }) => j.boneTo)
  const J = new Uint8Array(V.length * 4)
  const Wt = new Float32Array(V.length * 4)
  for (let v = 0; v < V.length; v++) {
    const g = groupOf(v)
    const cands = bones.filter(({ j }) => j.group === g)
    if (!cands.length) throw new Error(`vertex ${v} is in group ${g}, which has no bones`)
    const scored = cands.map(({ i, j }) => ({ i, w: 1 / (segDist(V[v], j.at, j.boneTo) ** 4 + 1e-10) }))
      .sort((a, b) => b.w - a.w).slice(0, MAX_INFLUENCES)
    let total = scored.reduce((s, x) => s + x.w, 0)
    const kept = scored.filter((x) => x.w / total >= WEIGHT_FLOOR)
    total = kept.reduce((s, x) => s + x.w, 0)
    kept.forEach((x, k) => { J[v * 4 + k] = x.i; Wt[v * 4 + k] = x.w / total })
  }
  return { J, Wt }
}

/**
 * Write the rigged glb: the mesh's own json with the vertices rewritten into the
 * world frame, skin attributes added, and the joint nodes appended. The mesh's
 * material, textures and images ride through untouched.
 */
export function writeRig(out, mesh, joints, skin, id) {
  if (!id) throw new Error('writeRig: name the creature')
  const { json, bin, prim, V, N } = mesh
  const parts = [bin]
  let at = bin.length
  const view = (bytes) => {
    const pad = (4 - (at % 4)) % 4
    if (pad) { parts.push(Buffer.alloc(pad)); at += pad }
    json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length })
    parts.push(bytes)
    at += bytes.length
    return json.bufferViews.length - 1
  }
  const accessor = (bytes, componentType, count, type, extra = {}) => {
    json.accessors.push({ bufferView: view(bytes), componentType, count, type, ...extra })
    return json.accessors.length - 1
  }
  const f32 = (arr) => Buffer.from(new Float32Array(arr).buffer)

  const flatV = V.flat(), flatN = N.flat()
  const min = [0, 1, 2].map((k) => Math.min(...V.map((p) => p[k])))
  const max = [0, 1, 2].map((k) => Math.max(...V.map((p) => p[k])))
  prim.attributes.POSITION = accessor(f32(flatV), 5126, V.length, 'VEC3', { min, max })
  prim.attributes.NORMAL = accessor(f32(flatN), 5126, N.length, 'VEC3')
  prim.attributes.JOINTS_0 = accessor(Buffer.from(skin.J.buffer), 5121, V.length, 'VEC4')
  prim.attributes.WEIGHTS_0 = accessor(Buffer.from(skin.Wt.buffer), 5126, V.length, 'VEC4')

  // Joint nodes follow the mesh node. Identity rotations and parent-relative
  // translations, so a joint's world position is exactly its `at`.
  const meshNode = json.nodes[0]
  delete meshNode.matrix
  meshNode.name = id
  meshNode.skin = 0
  const index = new Map(joints.map((j, i) => [j.name, i + 1]))
  json.nodes = [meshNode, ...joints.map((j) => {
    const from = j.parent ? joints.find((p) => p.name === j.parent).at : [0, 0, 0]
    const node = { name: j.name, translation: sub(j.at, from), rotation: [0, 0, 0, 1], scale: [1, 1, 1] }
    if (j.children.length) node.children = j.children.map((c) => index.get(c.name))
    return node
  })]
  const root = joints.find((j) => j.parent === null)
  json.scenes = [{ nodes: [0, index.get(root.name)] }]
  json.scene = 0

  const ibm = joints.flatMap((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.at[0], -j.at[1], -j.at[2], 1])
  json.skins = [{
    name: `${id}-skeleton`,
    joints: joints.map((j) => index.get(j.name)),
    inverseBindMatrices: accessor(f32(ibm), 5126, joints.length, 'MAT4'),
    skeleton: index.get(root.name),
  }]

  const outBin = Buffer.concat(parts)
  json.buffers[0].byteLength = outBin.length
  writeGlb(out, json, outBin)
}
