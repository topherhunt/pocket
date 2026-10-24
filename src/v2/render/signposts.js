// The signposts at the road forks and every town's street ends (DESIGN.md §35, design/pocket/systems/town-names.md): a hewn post propped in a cairn, with an arrow board for each place it names. Every post near the eye is one merged mesh on one material: the lettering, the stones and the timber are cells of a single canvas atlas, so any number of posts in view cost one draw. A post is built when the eye comes within `near` of its foot, in 3D, and dropped past `far`: from the air, even the one under her is not built.
import THREE from '../../three-instance.js'
import { mulberry32 } from '../../sim/mathx.js'

export const SIGN = { near: 60, far: 70, post: { h: 3.1, w: 0.16 }, board: { len: 1.7, h: 0.42, t: 0.05, tip: 0.26, gap: 0.5, top: 2.85 }, cairn: { stones: 11, r: 0.42 } }
// A cell has the board's aspect (len : h); lettering is cream on dark stained wood so it reads from 4-5 m, and the material is lit from its own map as well so shade does not sink it.
const CELL = { w: 512, h: 128, cols: 4 }
const WOOD = '#4a3220'
const INK = '#f6e8c6'

/** The atlas cells: one per distinct label, then 'stone' and 'timber'. */
export function atlasCells(labels) {
  return [...new Set(labels), 'stone', 'timber']
}

// Each label on planked wood in its cell, the stone and timber cells plain speckle.
function atlas(cells) {
  const rows = Math.ceil(cells.length / CELL.cols)
  const canvas = document.createElement('canvas')
  canvas.width = CELL.w * CELL.cols
  canvas.height = CELL.h * rows
  const ctx = canvas.getContext('2d')
  const rand = mulberry32(7717)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  cells.forEach((label, i) => {
    const cx = (i % CELL.cols) * CELL.w
    const cy = Math.floor(i / CELL.cols) * CELL.h
    const base = label === 'stone' ? '#7a7872' : label === 'timber' ? '#6a4f33' : WOOD
    ctx.fillStyle = base
    ctx.fillRect(cx, cy, CELL.w, CELL.h)
    for (let y = 0; y < CELL.h; y += 2) {
      ctx.fillStyle = `rgba(${rand() < 0.5 ? '60,35,15' : '190,150,100'},${0.05 + rand() * 0.12})`
      ctx.fillRect(cx, cy + y, CELL.w, 1 + Math.floor(rand() * 2))
    }
    if (label === 'stone' || label === 'timber') return
    ctx.fillStyle = INK
    let size = 92
    ctx.font = `bold ${size}px Georgia, serif`
    // The text keeps clear of the arrow's tip, which takes the cell's right end: shrunk to 64 px, then squeezed.
    const room = CELL.w * (1 - SIGN.board.tip / SIGN.board.len) - 36
    while (ctx.measureText(label).width > room && size > 64) ctx.font = `bold ${--size}px Georgia, serif`
    const squeeze = Math.min(1, room / ctx.measureText(label).width)
    ctx.save()
    ctx.translate(cx + 18 + room / 2, cy + CELL.h / 2 + 4)
    ctx.scale(squeeze, 1)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 8
    ctx.strokeStyle = '#1e1208'
    ctx.strokeText(label, 0, 0)
    ctx.fillText(label, 0, 0)
    ctx.restore()
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return { texture, rows }
}

// Plain arrays for one mesh in the prop layout.
export function propArrays() {
  return { position: [], normal: [], uvProj: [], texLayer: [], color: [], index: [] }
}

export function addGeometry(out, g, m, layer, tint) {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const base = out.position.length / 3
  const v = new THREE.Vector3()
  const nm = new THREE.Matrix3().getNormalMatrix(m)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m)
    out.position.push(v.x, v.y, v.z)
    const px = v.x, py = v.y, pz = v.z
    v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize()
    out.normal.push(v.x, v.y, v.z)
    // Box-projected along the dominant normal axis, in metres.
    const ax = Math.abs(v.x), ay = Math.abs(v.y), az = Math.abs(v.z)
    out.uvProj.push(...(ay >= ax && ay >= az ? [px, pz] : ax >= az ? [pz, py] : [px, py]))
    out.texLayer.push(layer)
    out.color.push(...tint)
  }
  const idx = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i)
  for (const k of idx) out.index.push(base + k)
}

export function toGeometry(a) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a.normal, 3))
  if (a.uvProj) g.setAttribute('uvProj', new THREE.Float32BufferAttribute(a.uvProj, 2))
  if (a.texLayer) g.setAttribute('texLayer', new THREE.Float32BufferAttribute(a.texLayer, 1))
  if (a.color) g.setAttribute('color', new THREE.Float32BufferAttribute(a.color, 3))
  if (a.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2))
  g.setIndex(a.index)
  g.computeBoundingSphere()
  return g
}

const WHITE = [1, 1, 1]

// A solid piece (a stone or the post) into `out` under matrix `m`, every vertex mapped to the middle of atlas cell `uv` and tinted.
function addSolid(out, g, m, uv, tint) {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const base = out.position.length / 3
  const v = new THREE.Vector3()
  const nm = new THREE.Matrix3().getNormalMatrix(m)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m)
    out.position.push(v.x, v.y, v.z)
    v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize()
    out.normal.push(v.x, v.y, v.z)
    out.uv.push(uv[0], uv[1])
    out.color.push(...tint)
  }
  const idx = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i)
  for (const k of idx) out.index.push(base + k)
}

// One arrow board along +x from the post's face, its faces mapped to atlas cell `cell` (`u0`, `v0`, size `du`, `dv`): the front reads left to right, the back mirrored so it reads too.
function addBoard(out, m, u0, v0, du, dv) {
  const { len, h, t, tip } = SIGN.board
  const x0 = SIGN.post.w / 2
  const outline = [[x0, -h / 2], [len - tip, -h / 2], [len, 0], [len - tip, h / 2], [x0, h / 2]]
  const v = new THREE.Vector3()
  const nm = new THREE.Matrix3().getNormalMatrix(m)
  const push = (x, y, z, nx, ny, nz, u, w) => {
    v.set(x, y, z).applyMatrix4(m)
    out.position.push(v.x, v.y, v.z)
    v.set(nx, ny, nz).applyMatrix3(nm).normalize()
    out.normal.push(v.x, v.y, v.z)
    out.uv.push(u, w)
    out.color.push(...WHITE)
    return out.position.length / 3 - 1
  }
  const uvAt = (x, y, flip) => [u0 + du * (flip ? 1 - x / len : x / len), v0 + dv * (y / h + 0.5)]
  for (const side of [1, -1]) {
    const ids = outline.map(([x, y]) => push(x, y, (side * t) / 2, 0, 0, side, ...uvAt(x, y, side < 0)))
    for (let k = 1; k < ids.length - 1; k++) out.index.push(...(side > 0 ? [ids[0], ids[k], ids[k + 1]] : [ids[0], ids[k + 1], ids[k]]))
  }
  // The edges, on a strip of bare wood from the cell's left margin.
  for (let k = 0; k < outline.length; k++) {
    const [ax, ay] = outline[k]
    const [bx, by] = outline[(k + 1) % outline.length]
    const nx = by - ay
    const ny = -(bx - ax)
    const nl = Math.hypot(nx, ny)
    const e = [[ax, ay, t / 2], [bx, by, t / 2], [bx, by, -t / 2], [ax, ay, -t / 2]].map(([x, y, z]) => push(x, y, z, nx / nl, ny / nl, 0, u0 + du * 0.01, v0 + dv * 0.1))
    out.index.push(e[0], e[2], e[1], e[0], e[3], e[2])
  }
}

export class Signposts {
  /** `signs` as planRoads and RoadRoutes.exits return them (`boards` of `{ town, angle }` or `{ label, angle }`), `names` the towns' names by town index, `field.heightAt` for the ground. */
  constructor(scene, { signs, names, field, patch }) {
    this.scene = scene
    this.field = field
    this.signs = signs.map((s) => ({ ...s, boards: s.boards.map((b) => ({ label: b.label === undefined ? names[b.town] : b.label, angle: b.angle })), y: null, arrays: null }))
    for (const s of this.signs) for (const b of s.boards) if (typeof b.label !== 'string') throw new Error(`Signposts: a board of ${s.node} names no place`)
    this.cells = atlasCells(this.signs.flatMap((s) => s.boards.map((b) => b.label)))
    const { texture, rows } = atlas(this.cells)
    this.atlas = { texture, rows }
    this.material = new THREE.MeshLambertMaterial({ map: texture, vertexColors: true, side: THREE.FrontSide, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.45 })
    patch(this.material, 'v2-sign-board')
    this.stone = new THREE.IcosahedronGeometry(1, 0)
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material)
    this.mesh.name = 'signposts'
    this.mesh.visible = false
    scene.add(this.mesh)
    this.stats = { signs: signs.length, shown: 0 }
  }

  // The (u0, v0, du, dv) of a cell: row 0 is the atlas's top.
  _cell(label) {
    const i = this.cells.indexOf(label)
    const du = 1 / CELL.cols
    const dv = 1 / this.atlas.rows
    return [(i % CELL.cols) * du, 1 - (Math.floor(i / CELL.cols) + 1) * dv, du, dv]
  }

  _solidUv(label) {
    const [u0, v0, du, dv] = this._cell(label)
    return [u0 + du / 2, v0 + dv / 2]
  }

  // Sign `s`'s cairn, post and boards as world-space arrays.
  _build(s) {
    const rand = mulberry32(s.seed)
    const out = { position: [], normal: [], uv: [], color: [], index: [] }
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const at = (x, y, z) => new THREE.Vector3(s.x + x, s.y + y, s.z + z)
    // The cairn: a ring of stones round the post's foot and a few more on top of them.
    const { stones, r } = SIGN.cairn
    const stoneUv = this._solidUv('stone')
    for (let k = 0; k < stones; k++) {
      const top = k >= stones - 4
      const a = (k / (top ? 4 : stones - 4)) * Math.PI * 2 + rand() * 0.5
      const rr = (top ? 0.2 : r) * (0.85 + rand() * 0.3)
      const size = (top ? 0.16 : 0.22) * (0.8 + rand() * 0.5)
      q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3))
      m.compose(at(Math.cos(a) * rr, top ? 0.36 : size * 0.45, Math.sin(a) * rr), q, new THREE.Vector3(size * (1 + rand() * 0.4), size * 0.75, size))
      const g = 0.75 + rand() * 0.3
      addSolid(out, this.stone, m, stoneUv, [g, g * 0.98, g * 0.94])
    }
    // The post, leaning a little.
    const { h, w } = SIGN.post
    const lean = new THREE.Quaternion().setFromEuler(e.set((rand() - 0.5) * 0.06, rand() * Math.PI, (rand() - 0.5) * 0.06))
    const post = new THREE.BoxGeometry(w, h, w)
    m.compose(at(0, h / 2 - 0.25, 0), lean, new THREE.Vector3(1, 1, 1))
    addSolid(out, post, m, this._solidUv('timber'), WHITE)
    post.dispose()
    // The boards, top down nearest first, each turned to its road and tilted a touch.
    s.boards.forEach((b, k) => {
      q.setFromEuler(e.set((rand() - 0.5) * 0.08, -b.angle, 0, 'YXZ'))
      m.compose(at(0, SIGN.board.top - k * SIGN.board.gap, 0), q, new THREE.Vector3(1, 1, 1))
      addBoard(out, m, ...this._cell(b.label))
    })
    s.arrays = out
  }

  // The one mesh over every built sign.
  _merge() {
    const old = this.mesh.geometry
    const all = { position: [], normal: [], uv: [], color: [], index: [] }
    for (const s of this.signs) {
      if (s.arrays === null) continue
      const base = all.position.length / 3
      for (const k of ['position', 'normal', 'uv', 'color']) for (const v of s.arrays[k]) all[k].push(v)
      for (const i of s.arrays.index) all.index.push(base + i)
    }
    this.mesh.visible = all.index.length > 0
    if (all.index.length > 0) this.mesh.geometry = toGeometry(all)
    old.dispose()
  }

  update(eye) {
    let shown = 0
    let changed = false
    for (const s of this.signs) {
      const dx = s.x - eye.x
      const dz = s.z - eye.z
      if (s.arrays === null && dx * dx + dz * dz > SIGN.near * SIGN.near) continue
      if (s.y === null) s.y = this.field.heightAt(s.x, s.z)
      const d = Math.hypot(dx, s.y - eye.y, dz)
      if (s.arrays === null && d < SIGN.near) { this._build(s); changed = true }
      else if (s.arrays !== null && d > SIGN.far) { s.arrays = null; changed = true }
      if (s.arrays !== null) shown++
    }
    if (changed) this._merge()
    this.stats.shown = shown
  }

  dispose() {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.stone.dispose()
    this.atlas.texture.dispose()
    this.material.dispose()
  }
}
