// The bridges, logs, plank walks and ladders of v19's ground (src/v19/crossings.js) drawn: each its own pieces within NEAR of her, all of them two instanced draws, a card in the shared pool past that, and nothing past FAR. A ladder's card stands where the ladder does; a bridge's turns about its length to face her (shared-cards.js SPAN). Those alike share a picture, stretched to each one's length. Design: design/pocket/27-placing-content.md "Bridges and ladders".
import THREE from '../three-instance.js'
import { PROP_FADE_SECONDS } from '../material.js'
import { photograph } from '../props/card-cache.js'
import { CardRung } from '../v2/render/card-rung.js'
import { SPAN_VIEWS, cardPicture } from '../v2/render/shared-cards.js'
import { crossingShapes, crossingsOf, domeOf, piecesOf, woodOf } from '../v19/crossings.js'

export const NEAR = 50, FAR = 300 // metres to the nearest point of one
const HYSTERESIS = 3 // and how much further its pieces, or its card, stay than they come
export const ROOM = [1024, 512] // the boxes and the logs drawn at once
const STEP = 1.25, DOMES = 0.4 // the most one that shares a picture is longer than another, and the most their middles differ in height, in metres
export const CLEAR = 0.12 // metres a ladder's card stands out from its wall
// A picture is 128 texels, so thin wood is drawn thicker in it than it is, or the cutout drops it.
const RAIL = 1.6, POST = 1.5 // how much thicker a ladder's rails are, and a bridge's upright posts
const RUNG = 3.2 / 128, RUNGS_UNDER = 8 // a rung's thickness as a share of the ladder's length, and the length in metres past which every other one is left out
const POST_SHADE = 0.45 // posts stand edge on to the sun, which a card's one face cannot show

const V = (p) => new THREE.Vector3(...p), mid = (a, b) => V(a).add(V(b)).multiplyScalar(0.5)

/** One of `crossingsOf`'s as it is drawn: its two ends, the frame its card lies in, and how long and wide that is. */
export function layCrossing(k) {
  const own = { k, a: null, b: null, length: 0, width: 1, frame: new THREE.Matrix4(), dome: 0, matrix: new THREE.Matrix4(), slot: -1, near: false, seen: false, drawn: false, pieces: null, card: -1, cardAt: -1, cardSeen: 0 }
  if (k.kind === 'ladder') {
    // X across it, Y up it, Z out from the wall.
    own.a = mid(...k.feet); own.b = mid(...k.tops)
    own.width = V(k.feet[0]).distanceTo(V(k.feet[1]))
    const y = own.b.clone().sub(own.a).normalize(), x = V(k.tops[1]).sub(V(k.tops[0])).normalize(), z = x.clone().cross(y).normalize()
    if (z.x * (k.ax - k.bx) + z.z * (k.az - k.bz) < 0) { x.negate(); z.negate() }
    own.frame.makeBasis(y.clone().cross(z), y, z).setPosition(own.a.clone().addScaledVector(z, CLEAR))
  } else {
    // Z along it, X level across it.
    own.a = V([k.ax, k.ay, k.az]); own.b = V([k.bx, k.by, k.bz])
    if (k.kind === 'plank') own.dome = domeOf(k)
    const z = own.b.clone().sub(own.a).normalize(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize()
    own.frame.makeBasis(x, z.clone().cross(x), z).setPosition(own.a.clone().add(own.b).multiplyScalar(0.5))
  }
  own.length = own.a.distanceTo(own.b)
  return own
}

/** Those of `list` alike enough to share a picture, each group with its middling one first. */
export function alike(list) {
  const groups = []
  for (const c of [...list].sort((p, q) => p.length - q.length)) {
    const g = groups.find(([f]) => f.k.kind === c.k.kind && (c.k.kind === 'ladder' || f.k.low === c.k.low) && c.length <= f.length * STEP && Math.abs(c.dome - f.dome) <= DOMES / 2)
    if (g) g.push(c); else groups.push([c])
  }
  return groups.map((g) => { const m = g.length >> 1; return [g[m], ...g.slice(0, m), ...g.slice(m + 1)] })
}

/** A crossing's pieces as one mesh in its card's frame, wearing the colours crossings are drawn in, a little darker where it faces down, its thinnest wood thickened. The caller disposes both parts. */
function model(c, shapes) {
  const pos = [], col = [], idx = [], into = c.frame.clone().invert(), p = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), turn = new THREE.Matrix3(), color = new THREE.Color()
  const ladder = c.k.kind === 'ladder'
  for (const [i, piece] of piecesOf(c.k).entries()) {
    const rung = ladder && i > 1
    if (rung && c.length > RUNGS_UNDER && i % 2) continue
    const [, , , , hx, hy, hz, , zx, zy, zz] = piece.m.elements, post = !ladder && Math.abs(zy) > 0.9 * Math.hypot(zx, zy, zz)
    const thick = rung ? Math.max(1, (RUNG * c.length) / Math.hypot(hx, hy, hz)) : ladder ? RAIL : post ? POST : 1
    const g = [shapes.box, shapes.log][piece.shape], P = g.attributes.position, N = g.attributes.normal, at = pos.length / 3
    turn.getNormalMatrix(piece.m)
    m.copy(into).multiply(piece.m)
    color.copy(woodOf(piece.tone)).convertSRGBToLinear()
    for (let j = 0; j < P.count; j++) {
      p.fromBufferAttribute(P, j)
      const shade = (0.55 + 0.6 * p.y) * (post ? POST_SHADE : 1) * (0.95 + 0.25 * n.fromBufferAttribute(N, j).applyMatrix3(turn).normalize().dot(up))
      p.x *= thick; p.y *= thick
      pos.push(...p.applyMatrix4(m)); col.push(color.r * shade, color.g * shade, color.b * shade)
    }
    for (const j of g.index.array) idx.push(at + j)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geometry.setIndex(idx)
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }))
}

export class Crossings {
  /** `cards` the shared pool; `wood` the material of the pieces. Draws nothing until `place`. */
  constructor(renderer, cards, wood) {
    this.renderer = renderer
    this.cards = cards
    this.shapes = crossingShapes()
    this.group = new THREE.Group()
    this.group.name = 'crossings'
    this.meshes = [this.shapes.box, this.shapes.log].map((g, i) => {
      const mesh = new THREE.InstancedMesh(g, wood, ROOM[i])
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ROOM[i] * 3), 3)
      mesh.count = 0
      mesh.visible = false
      mesh.frustumCulled = false
      this.group.add(mesh)
      return mesh
    })
    this.white = new THREE.Color(1, 1, 1)
    this.all = []
    this.rung = null
    this.last = new THREE.Vector3(Infinity, 0, 0)
    this.again = 0 // when to look again though she stands still, in ms: a card is part way in or out
  }

  /** Lays out what `packs`, the ones loaded, hold. */
  place({ packs, owns }) {
    this.rung?.dispose()
    this.all = packs.flatMap((p) => crossingsOf(p.index.built, (x, z) => owns(p, x, z))).map(layCrossing)
    for (const [first, ...rest] of alike(this.all)) {
      const slot = first.k.kind === 'ladder' ? this.#ladder(first) : this.#span(first)
      for (const c of [first, ...rest]) { c.slot = slot; c.matrix.copy(c.frame).scale(c.k.kind === 'ladder' ? new THREE.Vector3(c.width / first.width, c.length / first.length, 1) : new THREE.Vector3(1, 1, c.length / first.length)) }
    }
    this.cards.upload()
    this.rung = new CardRung(this.cards, 'crossings', this.all.length, 'crossings-card')
    this.last.set(Infinity, 0, 0)
    this.#pack()
  }

  #ladder(c) {
    const mesh = model(c, this.shapes), g = mesh.geometry
    g.computeBoundingBox()
    const { min, max } = g.boundingBox, bounds = { halfX: Math.max(-min.x, max.x), halfZ: Math.max(-min.z, max.z), height: max.y - min.y }, box = cardPicture('fixed', bounds)
    g.translate(0, -min.y, 0)
    const slot = this.cards.addPicture({ ...box, cy: box.cy + min.y })
    photograph(`crossing/ladder-${c.length.toFixed(1)}`, () => this.cards.bake(this.renderer, slot, mesh, null, bounds, 'fixed'))
    g.dispose(); mesh.material.dispose()
    return slot
  }

  #span(c) {
    const shots = SPAN_VIEWS.map((up) => {
      const mesh = model(c, this.shapes), g = mesh.geometry.rotateZ(-up)
      g.computeBoundingBox()
      // A walk's legs run on down into the bed, which the picture leaves out.
      const { min, max } = g.boundingBox, foot = Math.max(min.y, -1.6), bounds = { halfX: Math.max(-min.x, max.x), halfZ: (max.z - min.z) / 2, height: max.y - foot }, along = (min.z + max.z) / 2, box = cardPicture('axial', bounds)
      g.translate(0, -foot, -along)
      return { mesh, bounds, box: { ...box, cx: along, cy: (max.y + foot) / 2 } }
    }), slot = this.cards.addSpan(...shots.map((s) => s.box))
    shots.forEach(({ mesh, bounds }, i) => {
      photograph(`crossing/${c.k.kind}-${c.length.toFixed(1)}${i ? '/above' : ''}`, () => this.cards.bake(this.renderer, slot + i, mesh, null, bounds, 'axial'))
      mesh.geometry.dispose(); mesh.material.dispose()
    })
    return slot
  }

  /** Once a frame, `now` in ms: looks again only when she has moved a metre, or a card has come or gone since. */
  update(head, now) {
    if (!this.rung || (this.last.distanceToSquared(head) <= 1 && !(this.again && now >= this.again))) return
    this.last.copy(head)
    let changed = false, fading = false
    this.rung.begin()
    for (const c of this.all) {
      const away = awayFrom(c, head)
      c.near = away < NEAR + (c.near ? HYSTERESIS : 0)
      c.seen = !c.near && away < FAR + (c.seen ? HYSTERESIS : 0)
      const whole = !c.seen || (this.rung.on(c, c.slot, c.matrix, this.white) && this.rung.whole(c)), drawn = c.near || (c.drawn && !whole)
      if (c.seen && !whole) fading = true
      if (drawn !== c.drawn) { c.drawn = drawn; changed = true }
    }
    this.rung.end()
    if (this.rung.fading.length) fading = true
    this.again = fading ? now + PROP_FADE_SECONDS * 1000 + 50 : 0
    if (changed) this.#pack()
  }

  /** Writes the pieces of those drawn, some tens of kilobytes. */
  #pack() {
    const n = [0, 0]
    for (const c of this.all) {
      if (!c.drawn) { c.pieces = null; continue }
      c.pieces ??= piecesOf(c.k).map((p) => ({ ...p, color: woodOf(p.tone) }))
      for (const { shape, m, color } of c.pieces) {
        if (n[shape] === ROOM[shape]) throw new Error(`crossings: more than ${ROOM[shape]} pieces of one shape are near`)
        this.meshes[shape].setMatrixAt(n[shape], m)
        this.meshes[shape].setColorAt(n[shape]++, color)
      }
    }
    this.meshes.forEach((mesh, shape) => {
      mesh.count = n[shape]
      mesh.visible = n[shape] > 0
      for (const [a, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n[shape] * size); a.needsUpdate = true }
    })
  }

  get stats() { return { crossings: this.all.length, meshes: this.all.filter((c) => c.drawn).length, cards: this.rung?.held.size ?? 0 } }
}

/** Metres from `head` to the nearest point between a crossing's ends. */
export function awayFrom({ a, b, length }, head) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, t = Math.min(1, Math.max(0, ((head.x - a.x) * x + (head.y - a.y) * y + (head.z - a.z) * z) / (length * length)))
  return Math.hypot(a.x + x * t - head.x, a.y + y * t - head.y, a.z + z * t - head.z)
}
