// Draws the live ground cover (cover.js) about her: grass and pebbles one InstancedMesh each, ferns and bushes a mesh near and a card in the shared pool past it. All but the pebbles dissolve in and out; a grass tuft does it in a small InstancedMesh of its own, so the one that holds the rest needs no discard. Squares of ground are worked out a few milliseconds a frame, nearest first, and forgotten behind her. Design: design/pocket/27-placing-content.md "Where to look at it".
import THREE from '../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../material.js'
import { bakeFloraCards, floraCard } from '../props/flora-bank.js'
import { bladeTipMul, buildBladeClump, createBladeMaterial } from '../props/grass-blades.js'
import { BUSH_SCALE } from '../props/nature.js'
import { STONE_GAIN } from '../props/rock-bank.js'
import { CARD_TILT, fernSpecies } from '../game/world/foliage-art.js'
import { addPhotos } from '../game/world/trees.js'
import { photoViews } from '../props/tree-photo.js'
import { PropArena } from '../v2/render/prop-arena.js'
import { buildPebble } from '../v2/render/litter.js'
import { COVER, STRIDE, coverSquare } from './cover.js'

/** The most of each kind drawn at once, as meshes and as cards. */
export const CAPS = { grass: [9000, 0], pebble: [4000, 0], fern: [900, 3000], bush: [250, 1500] }
/** The most tufts dissolving at once: past it one comes whole, or goes at once. */
export const FADING = 1024
/** Metres a blade of a tuft at scale 1 runs on under the ground, so it meets the cliff below a lip. */
export const ROOT_M = 0.5
const BUDGET_MS = 3, MOVE_M = 1.5, TURN = Math.cos(0.2), CONE = Math.cos(1.3), ROUND = 6, JUMP_M = 12 // how far she goes or turns before the drawn set is gathered again; the half angle drawn ahead, and the metres drawn all round; and a step so long that what it changes is cut, not dissolved

const SNOWY = [[0.86, 0.88, 0.94], [0.74, 0.78, 0.86]] // of the grass on snow, most of it
/** Colours by biome name, for coverSquare: grass near white on snow, a little of it sandy or green, and dry on sand. */
export const TONES = { grass: { snow: [...SNOWY, ...SNOWY, ...SNOWY, [0.72, 0.65, 0.5], [0.6, 0.68, 0.5]], desert: [[0.5, 0.38, 0.12], [0.36, 0.33, 0.12]], canyon: [[0.45, 0.31, 0.09], [0.3, 0.32, 0.1]] }, pebble: STONE_GAIN }

/** Aurora's pebble (v2/render/litter.js) without its lower half, smooth shaded, standing on y = 0: a triangle wholly under the cut goes, and a corner under it slides up its edges to it, which adds none. */
export function halfPebble() {
  const g = buildPebble(), p = g.attributes.position
  g.computeBoundingBox()
  const cut = g.boundingBox.max.y / 2, key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`, slid = new Map(), kept = []
  for (let t = 0; t < p.count; t += 3) {
    const tri = [t, t + 1, t + 2], above = tri.filter((i) => p.getY(i) > cut)
    if (above.length) kept.push(...tri)
    for (const i of tri) if (p.getY(i) <= cut) for (const a of above) {
      const f = (p.getY(a) - cut) / (p.getY(a) - p.getY(i)), s = slid.get(key(i)) ?? [0, 0, 0]
      slid.set(key(i), [s[0] + p.getX(a) + (p.getX(i) - p.getX(a)) * f, s[1] + p.getZ(a) + (p.getZ(i) - p.getZ(a)) * f, s[2] + 1])
    }
  }
  const out = new THREE.BufferGeometry()
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, new THREE.BufferAttribute(new a.array.constructor(kept.flatMap((i) => [...a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize)])), a.itemSize))
  kept.forEach((i, k) => { const s = slid.get(key(i)); out.attributes.position.setXYZ(k, s && p.getY(i) <= cut ? s[0] / s[2] : p.getX(i), Math.max(cut, p.getY(i)) - cut, s && p.getY(i) <= cut ? s[1] / s[2] : p.getZ(i)) })
  out.computeVertexNormals()
  // Corners at one place share the mean of their faces' normals.
  const o = out.attributes.position, n = out.attributes.normal, sums = new Map(), spot = (i) => `${o.getX(i).toFixed(4)},${o.getY(i).toFixed(4)},${o.getZ(i).toFixed(4)}`
  for (let i = 0; i < o.count; i++) { const s = sums.get(spot(i)) ?? [0, 0, 0]; sums.set(spot(i), [s[0] + n.getX(i), s[1] + n.getY(i), s[2] + n.getZ(i)]) }
  for (let i = 0; i < o.count; i++) { const s = sums.get(spot(i)), l = Math.hypot(...s); n.setXYZ(i, s[0] / l, s[1] / l, s[2] / l) }
  g.dispose()
  return out
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _ahead = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)

/** A tuft's tips (coverSquare). */
export const tip = (rand) => bladeTipMul({}, rand)

const HIDDEN = 0, MESH = 1, CARD = 2
/** A square of ground as `gather` draws it: its things' `list` (coverSquare), what each is drawn as `now` and `was` before, when it last changed (the prop clock, -1 once that is over), and whether any is drawn at all. */
export function squareOf(kind, i, j, world) {
  const list = coverSquare(kind, i, j, world), n = list.length / STRIDE
  return { i, j, list, now: new Uint8Array(n), was: new Uint8Array(n), since: new Float64Array(n).fill(-1), live: false }
}

/** Adds the thing at `o` of `list` to `mesh`, dissolving since `since` or, at -1, whole; false if there is no room. */
function add(mesh, list, o, since, arriving) {
  const n = mesh.count, to = mesh.instanceMatrix.array, tint = mesh.instanceColor.array, { aTipMul, aPropFade } = mesh.geometry.attributes, m = n * 16
  if (n === mesh.instanceMatrix.count) return false
  for (let c = 0; c < 3; c++) { for (let r = 0; r < 3; r++) to[m + c * 4 + r] = list[o + c * 3 + r]; to[m + c * 4 + 3] = 0; to[m + 12 + c] = list[o + 9 + c]; tint[n * 3 + c] = list[o + 12 + c] }
  to[m + 15] = 1
  if (aTipMul) aTipMul.array[n] = list[o + 16]
  if (aPropFade) since < 0 ? setPropSolidAt(mesh, n) : setPropFadeTimerAt(mesh, n, since, arriving)
  mesh.count++
  return true
}

/** Draws what `k`, one of Cover's kinds, has about `head`, which looks along `ahead`, at `clock` (getPropClock), with a change made at once if `cut`; returns how many there was no room for. A thing takes any slot, so all that is told of it is written each time, and it looks the same from anywhere. */
export function gather(k, head, ahead, clock, cut) {
  const { mesh, fading, arena, squares, side, reach, near } = k, meshes = fading ? [mesh, fading] : [mesh]
  let cards = 0, dropped = 0
  for (const m of meshes) m.count = 0
  k.changing = false
  const card = (list, o, since, arriving) => {
    if (cards === k.far) return false
    // It stands upright, turned as the thing is.
    const size = Math.hypot(list[o + 3], list[o + 4], list[o + 5])
    arena.setMatrixAt(cards, _m.compose(_p.set(list[o + 9], list[o + 10], list[o + 11]), _q.setFromAxisAngle(UP, Math.atan2(-list[o + 2], list[o])), _s.setScalar(size)))
    arena.setColorAt(cards, _c.setRGB(list[o + 12], list[o + 13], list[o + 14]))
    since < 0 ? setPropSolidAt(arena, cards) : setPropFadeTimerAt(arena, cards, since, arriving)
    arena.setVisibleAt(cards++, true)
    return true
  }
  const draw = (as, list, o, since, arriving) => {
    if (as === HIDDEN) return
    if (as === CARD ? card(list, o, since, arriving) : since >= 0 && fading ? add(fading, list, o, since, arriving) || (arriving && add(mesh, list, o, -1, true)) : add(mesh, list, o, since, arriving)) return
    if (arriving) dropped++
  }
  for (const [key, square] of squares) {
    const { list, now, was, since } = square, off = away(head, square.i, square.j, side)
    if (off > reach + 2 * side) { squares.delete(key); continue }
    if (off > reach && !square.live) continue
    square.live = false
    for (let o = 0, t = 0; o < list.length; o += STRIDE, t++) {
      const x = list[o + 9] - head.x, y = list[o + 10] - head.y, z = list[o + 11] - head.z, d = Math.sqrt(x * x + y * y + z * z), as = d >= list[o + 15] ? HIDDEN : d < near ? MESH : CARD
      if (as !== now[t]) { was[t] = now[t]; now[t] = as; since[t] = cut ? -1 : clock }
      else if (since[t] >= 0 && !(clock >= since[t] && clock - since[t] <= PROP_FADE_SECONDS)) since[t] = -1
      if (as === HIDDEN && since[t] < 0) continue
      square.live = true
      if (since[t] >= 0) k.changing = true
      if (d > ROUND && x * ahead.x + y * ahead.y + z * ahead.z < CONE * d) continue
      draw(as, list, o, since[t], true)
      if (since[t] >= 0) draw(was[t], list, o, since[t], false)
    }
  }
  for (let c = cards; c < k.carded; c++) arena.setVisibleAt(c, false)
  k.carded = cards
  for (const m of meshes) {
    m.visible = m.count > 0
    const { aTipMul, aPropFade } = m.geometry.attributes
    for (const a of [m.instanceMatrix, m.instanceColor, aTipMul, aPropFade]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true }
  }
  return dropped
}

/** An InstancedMesh of up to `most`, with a slot each for a tuft's tips and for a dissolve if asked. */
function pool(name, geometry, material, most, { tips, fades }) {
  const mesh = new THREE.InstancedMesh(geometry, material, most), each = (size) => new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceColor = each(3)
  if (tips) geometry.setAttribute('aTipMul', each(1))
  if (fades) geometry.setAttribute('aPropFade', each(1))
  return mesh
}

export class Cover {
  /** Over `art` (loadTreeArt) with its far cards in `cards`, the shared pool; shown by adding `group` to a scene. It grows once `ground` (a CoverGround) and `stands` (a Stands) are given to `settle`. */
  constructor(renderer, art, cards) {
    this.group = new THREE.Group()
    const bush = art.bushes.get('thorn-knot'), fern = fernSpecies(), plant = createPropMaterial(art.atlas, { vertexColors: true, instancedFade: true }), stone = createPropMaterial(art.atlas, { side: THREE.FrontSide })
    stone.userData.noDiscard = true
    stone.alphaTest = 0
    const fernCard = cards.addPicture({ ...floraCard(fern), tilt: CARD_TILT })
    cards.setPixels(fernCard, bakeFloraCards(renderer, art.atlas, [fern])[0].pixels)
    // Its colours hold the ground's light already (coverSquare).
    this.blades = [false, true].map((instancedFade) => createBladeMaterial({ wind: true, unlit: true, rooted: true, instancedFade }))
    const made = { grass: [buildBladeClump({ root: ROOT_M }, 1), this.blades[0]], pebble: [halfPebble(), stone], fern: [fern.geometry, plant, fernCard], bush: [bush.geometry, createPropMaterial(art.atlas, { vertexColors: true, limbTurn: true, instancedFade: true }), addPhotos(cards, photoViews(renderer, art.atlas, bush.id, bush.geometry))] }
    this.kinds = Object.entries(made).map(([kind, [geometry, material, picture]]) => {
      const [most, far] = CAPS[kind], grass = kind === 'grass', mesh = pool(`cover-${kind}`, geometry, material, most, { tips: grass, fades: !grass && COVER[kind].fades })
      const fading = grass ? pool('cover-grass-fading', buildBladeClump({ root: ROOT_M }, 1), this.blades[1], FADING, { tips: true, fades: true }) : null
      // Drawn after the ground, which then hides the roots before they are shaded.
      if (grass) mesh.renderOrder = fading.renderOrder = 1
      this.group.add(mesh, ...(fading ? [fading] : []))
      const arena = far ? PropArena.over(cards.meshes, far, `cover-${kind}-far`) : null
      for (let i = 0; i < far; i++) { arena.addInstance(0); arena.setVisibleAt(i, false); arena.setLayerShiftAt(i, picture) }
      return { kind, ...COVER[kind], mesh, fading, near: COVER[kind].mesh ?? Infinity, arena, far, carded: 0, squares: new Map(), tris: (geometry.index ?? geometry.attributes.position).count / 3 }
    })
    this.world = null
    this.at = null
    /** Where she was when the squares near her were last looked over, and how many of them are still to be worked out. */
    this.looked = null
    this.waiting = 0
    /** When things last changed, on the prop clock, until the gathering that finds them all done. */
    this.changed = null
    /** Things there was no room to draw at the last gathering. */
    this.dropped = 0
  }

  settle(ground, stands) {
    this.world = { ground, stands, scales: BUSH_SCALE['thorn-knot'], tones: TONES, tip }
    for (const k of this.kinds) k.squares.clear()
    this.at = null
    this.looked = null
  }

  /** Once a frame: works out the squares she has come near, and gathers what is drawn when she has moved, turned or gained some. */
  update(camera) {
    for (const m of this.blades) m.userData.uniforms.uTime.value = performance.now() / 1000
    if (!this.world) return
    const head = camera.position, ahead = camera.getWorldDirection(_ahead), wanted = [], look = this.waiting > 0 || !this.looked || this.looked.distanceTo(head) > MOVE_M
    if (look) this.looked = head.clone()
    if (look) for (const k of this.kinds) {
      const { side, reach, squares } = k, to = (v) => Math.floor(v / side)
      for (let i = to(head.x - reach); i <= to(head.x + reach); i++) for (let j = to(head.z - reach); j <= to(head.z + reach); j++) {
        const d = away(head, i, j, side)
        if (d < reach && !squares.has(`${i},${j}`)) wanted.push({ k, i, j, d: d / reach })
      }
    }
    wanted.sort((a, b) => a.d - b.d)
    const end = performance.now() + BUDGET_MS
    let grown = 0
    while (grown < wanted.length && performance.now() < end) { const { k, i, j } = wanted[grown++]; k.squares.set(`${i},${j}`, squareOf(k.kind, i, j, this.world)) }
    this.waiting = wanted.length - grown
    this.owed ||= grown > 0
    const moved = this.at ? this.at.p.distanceTo(head) : Infinity, clock = getPropClock(), settled = this.changed !== null && !(clock >= this.changed && clock - this.changed <= PROP_FADE_SECONDS)
    if (moved < MOVE_M && this.at.f.dot(ahead) > TURN && !settled && !(this.owed && (this.waiting === 0 || ++this.since > 8))) return
    this.at = { p: head.clone(), f: ahead.clone() }
    this.owed = false
    this.since = 0
    this.dropped = 0
    for (const k of this.kinds) this.dropped += gather(k, head, ahead, clock, !k.fades || !dissolvesOn() || moved > JUMP_M)
    this.changed = this.kinds.some((k) => k.changing) ? clock : null
  }

  /** What is drawn: a kind to `{ meshes, cards, tris }`. */
  get stats() { return Object.fromEntries(this.kinds.map((k) => { const meshes = k.mesh.count + (k.fading?.count ?? 0); return [k.kind, { meshes, cards: k.carded, tris: meshes * k.tris + k.carded * 2 }] })) }
}

/** How far off, on the level, the nearest of the square (i, j) is. */
function away(head, i, j, side) {
  const gap = (v, lo) => Math.max(lo - v, 0, v - lo - side)
  return Math.hypot(gap(head.x, i * side), gap(head.z, j * side))
}
