// Town props built in code rather than shipped as remeshes: crooked poles of
// several jittered segments. Each builder returns a fine and a coarse geometry
// on one atlas, in metres, centred on the box with its feet at y = 0, for
// town-props.js loadProp.

import THREE from '../../three-instance.js'
import { mulberry32 } from '../../sim/mathx.js'

const CELL = 128
// The atlas's cells, [column, row]. Uploaded unflipped, so v runs down the image as in the buildings' array.
const WOOD = [0, 0], ROPE = [1, 0]
const ATLAS_W = 2 * CELL, ATLAS_H = CELL
// A texel in from each cell's edge, so bilinear filtering stays in the cell.
const at = ([c, r], u, v) => [(c * CELL + 1 + u * (CELL - 2)) / ATLAS_W, (r * CELL + 1 + v * (CELL - 2)) / ATLAS_H]

// [fine, coarse]: sides round a pole.
const SIDES = [5, 3]

let assets = null
async function loadAssets() {
  const image = async (url) => createImageBitmap(await (await fetch(url)).blob())
  const wood = await image('buildings/timber_beam.png')
  const canvas = new OffscreenCanvas(ATLAS_W, ATLAS_H)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(wood, WOOD[0] * CELL, WOOD[1] * CELL, CELL, CELL)
  wood.close()
  // Twisted hemp: diagonal strands.
  const rope = ctx.createImageData(CELL, CELL)
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const k = 0.72 + 0.28 * Math.cos(((x + y) / 16) * Math.PI * 2)
      rope.data.set([150 * k, 122 * k, 82 * k, 255], (y * CELL + x) * 4)
    }
  }
  ctx.putImageData(rope, ROPE[0] * CELL, ROPE[1] * CELL)
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

/** Triangles in flat arrays, written to by the part builders below. */
class Mesh {
  constructor() {
    this.pos = []
    this.nrm = []
    this.uv = []
    this.idx = []
  }

  vert(p, n, uv) {
    this.pos.push(p.x, p.y, p.z)
    this.nrm.push(n.x, n.y, n.z)
    this.uv.push(uv[0], uv[1])
    return this.pos.length / 3 - 1
  }

  quad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d)
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    return g
  }
}

const v3 = (x, y, z) => new THREE.Vector3(x, y, z)

/**
 * The joints of a crooked pole from `a` to `b`: `segs` segments, each interior
 * joint pushed off the line by up to `bend` of the pole's length and slid a
 * little along it. `pin` lists joints (by index) that stay put, where another
 * piece rests on or crosses the pole.
 */
function crooked(rand, a, b, segs, bend, pin = []) {
  const len = a.distanceTo(b)
  const axis = b.clone().sub(a).normalize()
  const side = Math.abs(axis.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)
  const u = side.clone().cross(axis).normalize()
  const w = axis.clone().cross(u)
  const pts = []
  for (let i = 0; i <= segs; i++) {
    const free = i > 0 && i < segs && !pin.includes(i)
    const t = (i + (free ? (rand() - 0.5) * 0.3 : 0)) / segs
    const p = a.clone().lerp(b, t)
    if (free) p.addScaledVector(u, (rand() - 0.5) * 2 * bend * len).addScaledVector(w, (rand() - 0.5) * 2 * bend * len)
    pts.push(p)
  }
  return pts
}

/** Radii down a pole's joints: tapering from `r` and swelling or pinching per joint. */
const radii = (rand, n, r) => Array.from({ length: n }, (_, i) => r * (1 - 0.25 * (i / (n - 1))) * (0.85 + rand() * 0.3))

/**
 * A pole round the joints `pts`, each segment wearing one `cell` tile along
 * its length (the grain runs along u) and a span of v round it. `cap` closes
 * the far end.
 */
function tube(m, pts, rs, sides, cell, { vSpan = 0.5, cap = true } = {}) {
  // A frame carried down the pole so the rings do not twist at a kink.
  const tan = pts.map((_, i) => pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize())
  let n = Math.abs(tan[0].y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)
  n = n.sub(tan[0].clone().multiplyScalar(n.dot(tan[0]))).normalize()
  const frames = tan.map((t) => {
    n = n.sub(t.clone().multiplyScalar(n.dot(t))).normalize()
    return [n.clone(), t.clone().cross(n)]
  })
  const ring = (i, u) => {
    const [a, b] = frames[i]
    const first = m.pos.length / 3
    for (let s = 0; s <= sides; s++) {
      const th = (s / sides) * Math.PI * 2
      const d = a.clone().multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th))
      m.vert(pts[i].clone().addScaledVector(d, rs[i]), d, at(cell, u, (s / sides) * vSpan))
    }
    return first
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const r0 = ring(i, 0), r1 = ring(i + 1, 1)
    for (let s = 0; s < sides; s++) m.quad(r0 + s, r0 + s + 1, r1 + s + 1, r1 + s)
  }
  if (!cap) return
  const e = pts.length - 1
  const [a, b] = frames[e]
  const c = m.vert(pts[e], tan[e], at(cell, 0.5, 0.25))
  for (let s = 0; s < sides; s++) {
    const th0 = (s / sides) * Math.PI * 2, th1 = ((s + 1) / sides) * Math.PI * 2
    const p = (th) => pts[e].clone().addScaledVector(a, Math.cos(th) * rs[e]).addScaledVector(b, Math.sin(th) * rs[e])
    const uv = (th) => at(cell, 0.5 + 0.4 * Math.cos(th), 0.25 + 0.2 * Math.sin(th))
    m.idx.push(c, m.vert(p(th0), tan[e], uv(th0)), m.vert(p(th1), tan[e], uv(th1)))
  }
}

/** Centre the box on x and z with the feet at y = 0. */
function seat(geometries) {
  geometries[0].computeBoundingBox()
  const b = geometries[0].boundingBox
  for (const g of geometries) {
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)
    g.computeBoundingBox()
  }
  return geometries
}

/** The inn's mailbox: a post with a square wooden box on top, its flag up. */
function mailbox() {
  const rand = mulberry32(13)
  return seat([0, 1].map((t) => {
    const m = new Mesh()
    tube(m, crooked(rand, v3(0, 0, 0), v3(0, 1.0, 0), 2, 0.008), radii(rand, 3, 0.05), SIDES[t], WOOD)
    tube(m, [v3(-0.3, 1.12, 0), v3(0.3, 1.12, 0)], [0.17, 0.17], 4, WOOD, { vSpan: 1 })
    tube(m, [v3(0.28, 1.15, 0.17), v3(0.28, 1.5, 0.17)], [0.015, 0.015], 3, ROPE, { vSpan: 1 })
    tube(m, [v3(0.28, 1.5, 0.17), v3(0.42, 1.5, 0.17)], [0.04, 0.04], 4, ROPE, { vSpan: 1 })
    return m.geometry()
  }))
}

/** The crafted kinds, each to `{ geometries: [fine, coarse], maps, foliage }` in metres. */
const crafted = (build) => async () => {
  assets ??= loadAssets()
  const map = await assets
  return { geometries: build(), maps: [map, map], foliage: true }
}

export const CRAFTED = {
  mailbox: crafted(() => mailbox()),
}
