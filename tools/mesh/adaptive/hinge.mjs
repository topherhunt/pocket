// Opens a built chest: cuts its one mesh at the lid's seam and gives the body and the lid an inside, so the game can swing the lid (design/43-remesh.md "Touch-ups").
// build.mjs runs it on a prop whose manifest entry has `hinge`: { seamM, floorM, wallM, plank, rim }, the seam's and the inside floor's heights over the foot, the least thickness of a wall, and the map's
// [u0, v0, u1, v1] boxes, in pixels, whose texels the inside and the cut rim wear, darkened by COLOR_0. The outside keeps the texels the build solved. The mesh stays one primitive, its triangles in the order body outside, body inside,
// lid outside, lid inside; its extras' `hinge` holds { body, lid, inside: [body's, lid's] } as [first index, count], `pivot` [y, z] of the axis along x at the back, and `box`, the space the body
// holds things in, [x0, y0, z0, x1, y1, z1]. All in the mesh's own units, its front on +z.

import fs from 'node:fs'
import { ShapeUtils, Vector2 } from 'three'
import { readGlbChunks, viewOf } from '../../tripo-pack.mjs'
import { readAccessor } from '../../props/gen/delight.mjs'
import { glbBytes } from '../../props/gen/source.mjs'

/** How dark each inside face is, as a fraction of the outside's paint: the cut rim, the walls at the rim and at the floor, the floor, and the lid's underside. */
const SHADE = { rim: 0.9, wallTop: 0.6, wallFoot: 0.3, floor: 0.42, lid: 0.4 }
/** How far up inside the lid its underside lies, as a share of the lid's height. */
const LID_DEPTH = 0.55

/** The closed loop of `tri`'s cut at height y, as [x, z] points in order. */
function loopAt(tris, y) {
  const next = new Map(), at = new Map()
  const key = (p) => p.map((v) => Math.round(v * 1e5)).join()
  for (const t of tris) {
    const cut = []
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3]
      if ((a[1] > y) !== (b[1] > y)) { const s = (y - a[1]) / (b[1] - a[1]); cut.push([a[0] + s * (b[0] - a[0]), a[2] + s * (b[2] - a[2]), a[1] > y]) }
    }
    if (cut.length !== 2) continue
    const [down, up] = cut[0][2] ? [cut[0], cut[1]] : [cut[1], cut[0]]
    const p = [down[0], down[1]], q = [up[0], up[1]]
    if (key(p) === key(q)) continue
    if (next.has(key(p))) throw new Error(`hinge: the cut at ${y.toFixed(3)} crosses itself`)
    next.set(key(p), key(q))
    at.set(key(p), p)
  }
  const [first] = next.keys(), loop = []
  for (let k = first; loop.length === 0 || k !== first; k = next.get(k)) {
    if (!next.has(k)) throw new Error(`hinge: the cut at ${y.toFixed(3)} is not closed`)
    loop.push(at.get(k))
  }
  if (loop.length !== next.size) throw new Error(`hinge: the cut at ${y.toFixed(3)} is ${next.size - loop.length} edges more than one loop`)
  return loop
}

/** The largest box [x0, z0, x1, z1] about the middle that stays `wall` inside every one of `loops`. */
function insideOf(loops, wall) {
  const box = [-Infinity, -Infinity, Infinity, Infinity]
  for (const loop of loops) {
    const [hx, hz] = [0, 1].map((d) => Math.min(Math.max(...loop.map((p) => p[d])), -Math.min(...loop.map((p) => p[d]))) * 0.6)
    loop.forEach((a, k) => {
      const b = loop[(k + 1) % loop.length]
      for (let s = 0; s < 1; s += 0.05) {
        const x = a[0] + s * (b[0] - a[0]), z = a[1] + s * (b[1] - a[1])
        if (Math.abs(z) < hz) { if (x > 0) box[2] = Math.min(box[2], x - wall); else box[0] = Math.max(box[0], x + wall) }
        if (Math.abs(x) < hx) { if (z > 0) box[3] = Math.min(box[3], z - wall); else box[1] = Math.max(box[1], z + wall) }
      }
    })
  }
  return box
}

/** Rewrites the built `file` in place, hinged as `spec` says; `longestM` is the prop's longest side in metres, `px` its map's side. */
export function hinge(file, { seamM, floorM, wallM, plank, rim }, longestM, px) {
  const { json, bin } = readGlbChunks(file)
  if (json.meshes[0].extras?.hinge) throw new Error(`hinge: ${file} is cut already`)
  const prim = json.meshes[0].primitives[0]
  const P = readAccessor(json, bin, prim.attributes.POSITION), N = readAccessor(json, bin, prim.attributes.NORMAL), T = readAccessor(json, bin, prim.attributes.TEXCOORD_0), I = readAccessor(json, bin, prim.indices)
  const size = [0, 1, 2].map((d) => { let lo = Infinity, hi = -Infinity; for (let i = d; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]) } return [lo, hi] })
  const unit = Math.max(...size.map(([a, b]) => b - a)) / longestM, foot = size[1][0], top = size[1][1]
  const seam = foot + seamM * unit, floor = foot + floorM * unit, wall = wallM * unit, ceiling = seam + (top - seam) * LID_DEPTH
  const point = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
  const tris = Array.from({ length: I.length / 3 }, (_, t) => [0, 1, 2].map((k) => point(I[t * 3 + k])))

  const out = { pos: [], nrm: [], uv: [], shade: [], idx: [] }
  const push = (p, n, uv, shade) => { out.pos.push(...p); out.nrm.push(...n); out.uv.push(...uv); out.shade.push(shade); return out.pos.length / 3 - 1 }
  const [body, lid] = [false, true].map((above) => {
    // The outside: each triangle's part on this side of the seam.
    const start = out.idx.length, seen = new Map()
    const vertex = (i) => { if (!seen.has(i)) seen.set(i, push(point(i), [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], [T[i * 2], T[i * 2 + 1]], 1)); return seen.get(i) }
    const between = (a, b) => {
      const [i, j] = a < b ? [a, b] : [b, a], key = `${i},${j}`
      if (seen.has(key)) return seen.get(key)
      const s = (seam - P[i * 3 + 1]) / (P[j * 3 + 1] - P[i * 3 + 1]), mix = (A, w, d) => A[i * w + d] + s * (A[j * w + d] - A[i * w + d])
      const n = [0, 1, 2].map((d) => mix(N, 3, d)), l = Math.hypot(...n)
      seen.set(key, push([mix(P, 3, 0), seam, mix(P, 3, 2)], n.map((v) => v / l), [mix(T, 2, 0), mix(T, 2, 1)], 1))
      return seen.get(key)
    }
    for (let t = 0; t < I.length; t += 3) {
      const poly = []
      for (let k = 0; k < 3; k++) {
        const a = I[t + k], b = I[t + (k + 1) % 3], ina = P[a * 3 + 1] > seam === above, inb = P[b * 3 + 1] > seam === above
        if (ina) poly.push(vertex(a))
        if (ina !== inb) poly.push(between(a, b))
      }
      for (let k = 2; k < poly.length; k++) out.idx.push(poly[0], poly[k - 1], poly[k])
    }
    // The inside: the rim round the opening, four walls and a floor (the lid's: its underside).
    const mid = out.idx.length
    const end = above ? ceiling : floor, up = above ? -1 : 1
    const levels = Array.from({ length: 9 }, (_, k) => seam + (end - seam) * k / 8)
    const ring = loopAt(tris, seam), mouth = insideOf(above ? [ring] : levels.map((y) => loopAt(tris, y)), wall), base = above ? insideOf([loopAt(tris, end)], wall) : mouth
    const [x0, x1] = size[0], [z0, z1] = size[2]
    const on = ([u0, v0, u1, v1]) => (a, b) => [(u0 + (u1 - u0) * a) / px, (v0 + (v1 - v0) * b) / px], lay = on(plank), layRim = on(rim)
    const corners = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]]
    const quad = (pts, uvs, shades) => {
      const [a, b, c] = pts, e = [0, 1, 2].map((d) => b[d] - a[d]), f = [0, 1, 2].map((d) => c[d] - a[d])
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n)
      const v = pts.map((p, k) => push(p, n.map((q) => q / l), uvs[k], shades[k]))
      out.idx.push(v[0], v[1], v[2], v[0], v[2], v[3])
    }
    const contour = ring.map((p) => new Vector2(p[0], p[1])), hole = corners(mouth).map((p) => new Vector2(...p))
    const faces = ShapeUtils.triangulateShape(contour, [hole]), edge = [...contour, ...hole].map((p) => push([p.x, seam, p.y], [0, up, 0], layRim((p.x - x0) / (x1 - x0), (p.y - z0) / (z1 - z0)), SHADE.rim))
    for (const [a, b, c] of faces) {
      const [p, q, r] = [a, b, c].map((k) => (k < contour.length ? contour[k] : hole[k - contour.length]))
      const down = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) > 0 // from x toward z turns about -y
      out.idx.push(edge[a], ...(down === above ? [edge[b], edge[c]] : [edge[c], edge[b]]))
    }
    const A = corners(mouth), B = corners(base), foots = above ? SHADE.lid : SHADE.wallFoot
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) % 4, across = k % 2 === 0 ? 1 : (z1 - z0) / (x1 - x0)
      const pts = [[A[k][0], seam, A[k][1]], [A[m][0], seam, A[m][1]], [B[m][0], end, B[m][1]], [B[k][0], end, B[k][1]]], uvs = [lay(0, 0), lay(across, 0), lay(across, 1), lay(0, 1)], shades = [SHADE.wallTop, SHADE.wallTop, foots, foots]
      if (above) quad(pts, uvs, shades)
      else quad(pts.toReversed(), uvs.toReversed(), shades.toReversed())
    }
    const cap = B.map(([x, z]) => [x, end, z]), capUv = [lay(0, 0), lay(1, 0), lay(1, 1), lay(0, 1)], dark = Array(4).fill(above ? SHADE.lid : SHADE.floor)
    if (above) quad(cap, capUv, dark)
    else quad(cap.toReversed(), capUv.toReversed(), dark)
    return { range: [start, out.idx.length - start], inside: [mid, out.idx.length - mid], mouth, back: insideOf([ring], 0)[1] }
  })

  const [x0, z0, x1, z1] = body.mouth
  const extras = { body: body.range, lid: lid.range, inside: [body.inside, lid.inside], pivot: [seam, body.back], box: [x0, floor, z0, x1, seam, z1] }
  const image = viewOf(json, bin, json.images[0].bufferView), count = out.pos.length / 3
  if (json.images.length !== 1 || count > 65535) throw new Error(`hinge: ${json.images.length} images and ${count} vertices`)
  const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
  const parts = [bytes(new Float32Array(out.pos)), bytes(new Float32Array(out.nrm)), bytes(new Float32Array(out.uv)), bytes(Uint8Array.from(out.shade.flatMap((s) => [s, s, s, 1]), (v) => Math.round(v * 255))), bytes(new Uint16Array(out.idx)), image]
  const views = []
  let at = 0
  const padded = parts.map((p) => { const b = Buffer.concat([p, Buffer.alloc((4 - (p.length % 4)) % 4)]); views.push({ buffer: 0, byteOffset: at, byteLength: p.length }); at += b.length; return b })
  const span = (f) => [0, 1, 2].map((d) => f(...out.pos.filter((_, i) => i % 3 === d)))
  fs.writeFileSync(file, glbBytes({
    ...json,
    meshes: [{ ...json.meshes[0], extras: { ...json.meshes[0].extras, hinge: extras }, primitives: [{ ...prim, attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4 }] }],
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
  return { tris: out.idx.length / 3, inside: (body.inside[1] + lid.inside[1]) / 3, ...extras }
}
