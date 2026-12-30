// The signposts at the roads' forks and where a road leaves a village (scripts/lib/road-plan.mjs says where): the shipped sign-post with a sign-board for each road, strapped to its side, turned down that road and naming the nearest village that way on both faces. Each post is one mesh, and all share one material and one picture. Design: design/pocket/27-placing-content.md "The roads".
import THREE from '../three-instance.js'
import { createPropMaterial } from '../material.js'
import { mulberry32 } from '../sim/mathx.js'
import { loadCritterGlb } from '../v2/render/critters.js'
import { TOWN_PROPS, mapArray } from '../v2/render/town-props.js'

const SHOWN = 120 // metres a post is drawn to
const TOP = 2.26, GAP = 0.6, SUNK = 0.02 // m: the highest board's middle, from one to the next, and how far a board is let into the post
// The board in its mesh's own units, x from its middle to its tip and y up: its iron strap, by which it hangs; and its parchment, which a name covers with a copy of itself, `z` just clear of either face.
const STRAP = -0.164, PAGE = { shape: [[-0.213, -0.04], [0.167, -0.04], [0.207, 0], [0.167, 0.04], [-0.213, 0.04]], z: 0.0225, from: -0.193, to: 0.182, clear: -0.06 } // a name lies between `from` and `to`, and behind, where the post is, from `clear`
const PX = 1024, CELL = { x: -0.223, wide: 0.44, tall: 0.09, w: 340, h: 70, cols: 3 }, MAP = 460 // the picture: from its top two cells for each name, a board's front and its back; the post's and the board's own maps along its bottom
const HAND = 'MedievalSharp'

/** `loadCritterGlb`'s mesh as wide, tall and deep as it is modelled, stood on its middle in every direction. */
async function load(id) {
  const { pos, nrm, uv, idx, map } = await loadCritterGlb(`gen-props/${id}.glb`), size = [0, 1, 2].map((a) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]) } return hi - lo })
  return { pos, nrm, uv, idx, map, scale: TOWN_PROPS[id].size / Math.max(...size), tall: size[1] }
}

/** The one picture: each of `names` on a copy of the board's own parchment, then the same again to be seen from behind, and the maps of `post` and `board`. */
function picture(names, post, board) {
  const canvas = new OffscreenCanvas(PX, PX), g = canvas.getContext('2d', { willReadFrequently: true }), s = CELL.w / CELL.wide
  if (Math.ceil((names.length * 2) / CELL.cols) * CELL.h > PX - MAP) throw new Error(`signposts: no room for ${names.length} names in the picture`)
  ;[post, board].forEach(({ map }, i) => g.drawImage(map.image, i * MAP, PX - MAP, MAP, MAP))
  const px = (x, y) => [(x - CELL.x) * s, CELL.h / 2 - y * s], { width, height } = board.map.image
  const pages = [1, -1].map((side) => {
    const page = new OffscreenCanvas(CELL.w, CELL.h), p = page.getContext('2d'), faces = []
    for (let t = 0; t < board.idx.length; t += 3) {
      const at = [0, 1, 2].map((q) => board.idx[t + q]), [a, b, c] = at.map((i) => px(board.pos[i * 3], board.pos[i * 3 + 1] - board.tall / 2)), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      if (area * side < -1e-3) faces.push({ corners: [a, b, c], uvs: at.map((i) => [board.uv[i * 2] * width, board.uv[i * 2 + 1] * height]), z: side * at.reduce((n, i) => n + board.pos[i * 3 + 2], 0) })
    }
    for (const { corners: [a, b, c], uvs: [d, e, f] } of faces.sort((m, n) => m.z - n.z)) {
      const det = (e[0] - d[0]) * (f[1] - d[1]) - (e[1] - d[1]) * (f[0] - d[0])
      if (Math.abs(det) < 1e-6) continue
      const [ux, uy] = [0, 1].map((k) => ((b[k] - a[k]) * (f[1] - d[1]) - (c[k] - a[k]) * (e[1] - d[1])) / det), [vx, vy] = [0, 1].map((k) => ((c[k] - a[k]) * (e[0] - d[0]) - (b[k] - a[k]) * (f[0] - d[0])) / det), mid = [0, 1].map((k) => (a[k] + b[k] + c[k]) / 3)
      p.save()
      p.beginPath()
      // A pixel past each corner, or a seam shows between triangles.
      for (const q of [a, b, c]) { const x = q[0] - mid[0], y = q[1] - mid[1], l = Math.hypot(x, y) || 1; p.lineTo(q[0] + x / l, q[1] + y / l) }
      p.clip()
      p.setTransform(ux, uy, vx, vy, a[0] - ux * d[0] - vx * d[1], a[1] - uy * d[0] - vy * d[1])
      p.drawImage(board.map.image, 0, 0)
      p.restore()
    }
    return page
  })
  names.forEach((name, n) => pages.forEach((page, behind) => {
    const i = n * 2 + behind, [from] = px(behind ? PAGE.clear : PAGE.from, 0), [to] = px(PAGE.to, 0), room = to - from
    let size = 58
    g.save()
    g.translate((i % CELL.cols) * CELL.w, Math.floor(i / CELL.cols) * CELL.h)
    g.drawImage(page, 0, 0)
    do g.font = `${size--}px ${HAND}`; while (g.measureText(name).width > room && size > 24)
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#2b190b'
    const m = g.measureText(name)
    g.translate(from + room / 2, 0)
    if (behind) g.scale(-1, 1)
    g.fillText(name, 0, CELL.h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, room)
    g.restore()
  }))
  return canvas
}

/** The middle of the post `[x, z]` at height `y`, and how far it reaches from there, in its mesh's own units. */
function girth({ pos, idx }, y) {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
  for (let i = 0; i < idx.length; i++) {
    const a = idx[i] * 3, b = idx[i % 3 === 2 ? i - 2 : i + 1] * 3, f = (y - pos[a + 1]) / (pos[b + 1] - pos[a + 1])
    if (f >= 0 && f <= 1) [0, 2].forEach((k, q) => { const v = pos[a + k] + f * (pos[b + k] - pos[a + k]); lo[q] = Math.min(lo[q], v); hi[q] = Math.max(hi[q], v) })
  }
  return { x: (lo[0] + hi[0]) / 2, z: (lo[1] + hi[1]) / 2, r: (hi[0] - lo[0] + hi[1] - lo[1]) / 4 }
}

/** Triangles gathered in the world's directions, from the post's foot. */
class Parts {
  pos = []; nrm = []; uv = []; idx = []
  constructor() { this.m = new THREE.Matrix4(); this.v = new THREE.Vector3() }
  vertex(p, n, u, v) {
    this.v.fromArray(p).applyMatrix4(this.m); this.pos.push(...this.v)
    this.v.fromArray(n).transformDirection(this.m); this.nrm.push(...this.v)
    this.uv.push(u, v)
    return this.pos.length / 3 - 1
  }
  /** `mesh`, whose map is the picture's `which`th along its bottom, `down` lower than it is modelled. */
  mesh({ pos, nrm, uv, idx }, which, down) {
    const from = this.pos.length / 3
    for (let i = 0; i < pos.length; i += 3) { const k = (i / 3) * 2; this.vertex([pos[i], pos[i + 1] - down, pos[i + 2]], [nrm[i], nrm[i + 1], nrm[i + 2]], ((which + uv[k]) * MAP) / PX, 1 - MAP / PX + (uv[k + 1] * MAP) / PX) }
    for (const i of idx) this.idx.push(from + i)
  }
  /** The name in the picture's cell pair `which`, on both faces of a board. */
  name(which) {
    for (const [behind, side] of [1, -1].entries()) {
      const cell = which * 2 + behind, at = PAGE.shape.map(([x, y]) => this.vertex([x, y, side * PAGE.z], [0, 0, side], (((x - CELL.x) / CELL.wide + (cell % CELL.cols)) * CELL.w) / PX, ((0.5 - (y / CELL.wide) * (CELL.w / CELL.h) + Math.floor(cell / CELL.cols)) * CELL.h) / PX))
      for (let i = 1; i < at.length - 1; i++) this.idx.push(at[0], ...(side > 0 ? [at[i], at[i + 1]] : [at[i + 1], at[i]]))
    }
  }
}

export class Signposts {
  /** `signs` roads.json's, `towns` towns.json's, `surface(x, z)` the drawn ground's height. */
  static async create({ signs, towns, surface }) {
    const [post, board, hand] = await Promise.all([load('sign-post'), load('sign-board'), new FontFace(HAND, 'url(/fonts/medieval-sharp.ttf)').load()])
    document.fonts.add(hand)
    const map = mapArray([{ map: { flipY: false, image: picture(towns.map((t) => t.name), post, board) }, opaque: true }], PX)
    for (const m of [post, board]) m.map.dispose()
    return new Signposts(signs.map((s) => ({ ...s, y: surface(s.x, s.z), names: s.to.map((o) => towns.findIndex((t) => t.id === o.village)) })), post, board, createPropMaterial(map, { vertexColors: true, side: THREE.FrontSide }))
  }

  constructor(signs, post, board, material) {
    material.userData.noDiscard = true
    material.alphaTest = 0
    this.material = material
    this.group = new THREE.Group()
    this.group.name = 'signposts'
    this.signs = signs
    const turn = new THREE.Quaternion(), tilt = new THREE.Euler(), at = new THREE.Vector3(), out = new THREE.Vector3(), size = new THREE.Vector3(), k = post.scale
    const thick = Math.max(...board.pos.filter((_, i) => i % 3 === 2)) * board.scale
    for (const s of signs) {
      const p = new Parts(), rand = mulberry32(s.seed), yaw = rand() * 2 * Math.PI, c = Math.cos(yaw), sn = Math.sin(yaw)
      p.m.makeRotationY(yaw).scale(size.setScalar(k))
      p.mesh(post, 0, 0)
      s.names.forEach((name, i) => {
        const y = TOP - i * GAP, { x, z, r } = girth(post, y / k)
        turn.setFromEuler(tilt.set(0, -s.to[i].angle, (rand() * 2 - 1) * 0.05, 'YXZ'))
        // Its strap against the post's side, wherever the post leans to at that height.
        at.set((x * c + z * sn) * k, y, (-x * sn + z * c) * k).add(out.set(-STRAP * board.scale, 0, r * k + thick - SUNK).applyQuaternion(turn))
        p.m.compose(at, turn, size.setScalar(board.scale))
        p.mesh(board, 1, board.tall / 2)
        p.name(name)
      })
      const g = new THREE.BufferGeometry(), n = p.pos.length / 3
      for (const [name, array, size] of [['position', p.pos, 3], ['normal', p.nrm, 3], ['uvProj', p.uv, 2], ['texLayer', new Array(n).fill(0), 1], ['color', new Array(n * 3).fill(1), 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(array, size))
      g.setIndex(p.idx)
      g.computeBoundingSphere()
      const mesh = new THREE.Mesh(g, material)
      mesh.position.set(s.x, s.y - 0.03, s.z)
      mesh.visible = false
      this.group.add(mesh)
    }
  }

  update(head) {
    this.signs.forEach((s, i) => { this.group.children[i].visible = Math.hypot(s.x - head.x, s.z - head.z) < SHOWN })
  }
}
