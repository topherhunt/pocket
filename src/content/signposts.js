// The signposts at the roads' forks and where a road leaves a village (scripts/lib/road-plan.mjs says where): a post on the shipped town-signpost's own foot, with an arrow board for each road, turned down it and naming the nearest village that way on both faces. Each post is one mesh, and all share one material and one picture. Design: design/pocket/27-placing-content.md "The roads".
import THREE from '../three-instance.js'
import { createPropMaterial } from '../material.js'
import { mulberry32 } from '../sim/mathx.js'
import { loadCritterGlb } from '../v2/render/critters.js'
import { mapArray } from '../v2/render/town-props.js'

const SHOWN = 120 // metres a post is drawn to
const TALL = 2.4, CUT = 0.6 // m: the shipped mesh as drawn, and how much of it, from the ground, stands under the new post
const POST = { top: 2.75, r: 0.085, sides: 8 }
const BOARD = { tail: -0.28, tip: 1.32, half: 0.2, t: 0.035, bevel: 0.014, top: 2.45, gap: 0.42 } // along x from the post's middle; half its height; half its thickness
const PX = 1024, CELL = { w: 340, h: 85, cols: 3 }, MAP = 340 // the picture: from its top two cells for each name, a board's front and its back; the mesh's own map in its bottom left corner
const WOOD = [0.835, 0.23, 0.14, 0.15] // x, y, w, h of plain timber in that map
const HAND = 'MedievalSharp'

/** A board's outline round from its tail's lower corner, `[x, y]`, `by` metres inside its edge. */
function outline(by) {
  const { tail, tip, half } = BOARD, body = half * 0.72 - by
  return [[tail + by, -body], [tip - 0.36 - by * 0.4, -body], [tip - 0.36 + by, -half + by * 1.8], [tip - by * 1.8, 0], [tip - 0.36 + by, half - by * 1.8], [tip - 0.36 - by * 0.4, body], [tail + by, body]]
}

/** The one picture: each of `names` on a cream face in a wooden frame, then the same again to be seen from behind, and the mesh's `map`. */
function picture(names, map) {
  const canvas = new OffscreenCanvas(PX, PX), g = canvas.getContext('2d', { willReadFrequently: true }), { image } = map, [x, y, w, h] = WOOD, rand = mulberry32(7717)
  if (Math.ceil((names.length * 2) / CELL.cols) * CELL.h > PX - MAP) throw new Error(`signposts: no room for ${names.length} names in the picture`)
  g.drawImage(image, 0, PX - MAP, MAP, MAP)
  const cells = names.flatMap((name) => [{ name, back: false }, { name, back: true }])
  cells.forEach(({ name, back }, i) => {
    const s = CELL.w / (BOARD.tip - BOARD.tail), trace = (by) => { g.beginPath(); for (const [a, b] of outline(by)) g.lineTo((a - BOARD.tail) * s, CELL.h / 2 - b * s); g.closePath() }
    g.save()
    g.translate((i % CELL.cols) * CELL.w, Math.floor(i / CELL.cols) * CELL.h)
    g.beginPath(); g.rect(0, 0, CELL.w, CELL.h); g.clip()
    g.drawImage(image, x * image.width, y * image.height, w * image.width, h * image.height, 0, 0, CELL.w, CELL.h)
    trace(0.034); g.fillStyle = '#3a2412'; g.fill()
    trace(0.042); g.fillStyle = '#e2d3ae'; g.fill()
    g.clip()
    for (let n = 0; n < 60; n++) { g.fillStyle = `rgba(${rand() < 0.6 ? '120,84,40' : '255,248,224'},${0.05 + rand() * 0.1})`; g.fillRect(rand() * CELL.w - 40, rand() * CELL.h, 40 + rand() * 160, 1 + rand() * 2) }
    // The name lies between the post and the arrow's head.
    const from = (0.14 - BOARD.tail) * s, room = (BOARD.tip - 0.2) * s - BOARD.tail * s - from
    let size = 54
    do g.font = `${size--}px ${HAND}`; while (g.measureText(name).width > room && size > 26)
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'
    const m = g.measureText(name)
    g.fillStyle = '#33200f'
    g.translate(from + room / 2, 0)
    if (back) g.scale(-1, 1)
    g.fillText(name, 0, CELL.h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, room)
    g.restore()
  })
  return canvas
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
}
/** Where (u, v) of the mesh's map lies in the picture. */
const mapped = (u, v) => [(u * MAP) / PX, 1 - MAP / PX + (v * MAP) / PX]
const wooden = (a, b) => mapped(WOOD[0] + WOOD[2] * a, WOOD[1] + WOOD[3] * b)

/** What of the shipped mesh lies under CUT, and the middle of the post there, `[x, z]`. */
function footOf({ pos, nrm, uv, idx }) {
  const high = Math.max(...pos.filter((_, i) => i % 3 === 1)), k = TALL / high, out = { pos: [], nrm: [], uv: [], idx: [] }, at = new Map(), rim = []
  for (let t = 0; t < idx.length; t += 3) {
    const tri = [idx[t], idx[t + 1], idx[t + 2]]
    if (!tri.some((i) => pos[i * 3 + 1] * k < CUT)) continue
    for (const i of tri) {
      if (!at.has(i)) { out.pos.push([0, 1, 2].map((a) => pos[i * 3 + a] * k)); out.nrm.push([...nrm.slice(i * 3, i * 3 + 3)]); out.uv.push([...uv.slice(i * 2, i * 2 + 2)]); at.set(i, out.pos.length - 1) }
      out.idx.push(at.get(i))
      if (pos[i * 3 + 1] * k > CUT) rim.push(i)
    }
  }
  const mid = (a) => { const l = rim.map((i) => pos[i * 3 + a] * k); return (Math.min(...l) + Math.max(...l)) / 2 }
  return { ...out, mid: [mid(0), mid(2)] }
}

function post(p, foot, lean) {
  const at = foot.pos.map((q, i) => p.vertex([q[0] - foot.mid[0], q[1], q[2] - foot.mid[1]], foot.nrm[i], ...mapped(...foot.uv[i])))
  for (const i of foot.idx) p.idx.push(at[i])
  const { top, r, sides } = POST, rings = [[0.1, r], [top - 0.05, r * 0.86], [top, r * 0.6]], ids = rings.map(([y, w], k) => Array.from({ length: sides + 1 }, (_, i) => { const a = (i * 2 * Math.PI) / sides; return p.vertex([Math.cos(a) * w + lean[0] * y, y, Math.sin(a) * w + lean[1] * y], [Math.cos(a), k === 2 ? 1 : 0, Math.sin(a)], ...wooden(y / top, i / sides)) }))
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) p.idx.push(ids[k][i], ids[k + 1][i], ids[k + 1][i + 1], ids[k][i], ids[k + 1][i + 1], ids[k][i + 1])
  const mid = p.vertex([lean[0] * top, top + 0.02, lean[1] * top], [0, 1, 0], ...wooden(0.5, 0.5))
  for (let i = 0; i < sides; i++) p.idx.push(mid, ids[2][i + 1], ids[2][i])
}

/** One board along +x for the picture's name `which`. */
function board(p, which) {
  const { tail, tip, t, bevel } = BOARD, rim = outline(0), face = outline(bevel), n = rim.length
  const across = (x) => (x - tail) / (tip - tail), down = (y) => 0.5 - (y * (CELL.w / (tip - tail))) / CELL.h
  const out = rim.map((q, i) => { const a = rim[(i + n - 1) % n], b = rim[(i + 1) % n], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y); return [x / l, y / l] }), faces = THREE.ShapeUtils.triangulateShape(face.map(([x, y]) => new THREE.Vector2(x, y)), [])
  const edges = [1, -1].map((side) => {
    const cell = which * 2 + (side > 0 ? 0 : 1), inCell = (a, b) => [((cell % CELL.cols) + a) * (CELL.w / PX), (Math.floor(cell / CELL.cols) + b) * (CELL.h / PX)]
    const flat = face.map(([x, y]) => p.vertex([x, y, side * t], [0, 0, side], ...inCell(across(x), down(y)))), edge = rim.map(([x, y], i) => p.vertex([x, y, side * (t - bevel)], [out[i][0], out[i][1], 0], ...inCell(across(x), down(y))))
    for (const [a, b, c] of faces) p.idx.push(flat[a], ...(side > 0 ? [flat[b], flat[c]] : [flat[c], flat[b]]))
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; p.idx.push(...(side > 0 ? [flat[i], edge[i], edge[j], flat[i], edge[j], flat[j]] : [flat[i], edge[j], edge[i], flat[i], flat[j], edge[j]])) }
    return edge
  })
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; p.idx.push(edges[0][i], edges[1][i], edges[1][j], edges[0][i], edges[1][j], edges[0][j]) }
}

export class Signposts {
  /** `signs` roads.json's, `towns` towns.json's, `surface(x, z)` the drawn ground's height. */
  static async create({ signs, towns, surface }) {
    const [mesh, hand] = await Promise.all([loadCritterGlb('gen-props/town-signpost.glb'), new FontFace(HAND, 'url(/fonts/medieval-sharp.ttf)').load()])
    document.fonts.add(hand)
    const map = mapArray([{ map: { flipY: false, image: picture(towns.map((t) => t.name), mesh.map) }, opaque: true }], PX)
    mesh.map.dispose()
    return new Signposts(signs.map((s) => ({ ...s, y: surface(s.x, s.z), names: s.to.map((o) => towns.findIndex((t) => t.id === o.village)) })), footOf(mesh), createPropMaterial(map, { vertexColors: true, side: THREE.FrontSide }))
  }

  constructor(signs, foot, material) {
    material.userData.noDiscard = true
    material.alphaTest = 0
    this.material = material
    this.group = new THREE.Group()
    this.group.name = 'signposts'
    this.signs = signs
    const turn = new THREE.Quaternion(), tilt = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1)
    for (const s of signs) {
      const p = new Parts(), rand = mulberry32(s.seed), some = (a) => (rand() * 2 - 1) * a, lean = [some(0.03), some(0.03)]
      p.m.makeRotationY(0)
      post(p, foot, lean)
      s.names.forEach((name, k) => {
        const y = BOARD.top - k * BOARD.gap
        p.m.compose(new THREE.Vector3(lean[0] * y, y, lean[1] * y), turn.setFromEuler(tilt.set(0, -s.to[k].angle, some(0.05), 'YXZ')), one)
        board(p, name)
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
