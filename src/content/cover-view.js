// Draws the live ground cover (cover.js) about her: grass and pebbles one InstancedMesh each, ferns and bushes a mesh near and a card in the shared pool past it. All but the pebbles dissolve in and out; a grass tuft does it in a small InstancedMesh of its own, so the one that holds the rest needs no discard. Squares of ground are worked out by a worker (cover-worker.js), nearest first, and forgotten behind her. Design: design/pocket/27-placing-content.md "Where to look at it".
import THREE from '../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../material.js'
import { bakeFloraCards, floraCard } from '../props/flora-bank.js'
import { BLADE_DEFAULTS, buildBladeClump, createBladeMaterial } from '../props/grass-blades.js'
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
const MOVE_M = 1.5, TURN = Math.cos(0.2), CONE = Math.cos(1.3), ROUND = 6, JUMP_M = 12 // how far she goes or turns before the drawn set is gathered again; the half angle drawn ahead, and the metres drawn all round; and a step so long that what it changes is cut, not dissolved
const EARLY = 8, SPREAD = 30, FILL_MS = 3, SLICE = 1000 // metres past its reach that a square is asked for; the frames that those due are spread over; the milliseconds a frame that go on asking after a leap instead; and the things gathered at a step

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

/** How cover looks, for coverSquare. */
export const LOOKS = { scales: BUSH_SCALE['thorn-knot'], tones: TONES, tips: [BLADE_DEFAULTS.tipGain, BLADE_DEFAULTS.tipVary] }

const HIDDEN = 0, MESH = 1, CARD = 2
/** A square of ground as `gather` draws it: its things' `list` (coverSquare), what each is drawn as `now` and `was` before, when it last changed (the prop clock, -1 once that is over), and whether any is drawn at all. */
export const squareOf = (kind, i, j, world) => squared(i, j, coverSquare(kind, i, j, world))
function squared(i, j, list) {
  const n = list.length / STRIDE
  return { i, j, list, now: new Uint8Array(n), was: new Uint8Array(n), since: new Float64Array(n).fill(-1), live: false }
}

/** Writes the thing at `o` of `list` to slot `n` of `mesh`, dissolving since `since` or, at -1, whole; false if there is no such slot. */
function put(mesh, n, list, o, since, arriving) {
  const to = mesh.instanceMatrix.array, tint = mesh.instanceColor.array, { aTipMul, aPropFade } = mesh.geometry.attributes, m = n * 16
  if (n === mesh.instanceMatrix.count) return false
  for (let c = 0; c < 3; c++) { for (let r = 0; r < 3; r++) to[m + c * 4 + r] = list[o + c * 3 + r]; to[m + c * 4 + 3] = 0; to[m + 12 + c] = list[o + 9 + c]; tint[n * 3 + c] = list[o + 12 + c] }
  to[m + 15] = 1
  if (aTipMul) aTipMul.array[n] = list[o + 16]
  if (aPropFade) since < 0 ? setPropSolidAt(mesh, n) : setPropFadeTimerAt(mesh, n, since, arriving)
  return true
}

/** Draws what `k`, one of Cover's kinds, has about `head`, which looks along `ahead`, at `clock` (getPropClock), with a change made at once if `cut`; returns how many there was no room for. A thing takes any slot, so all that is told of it is written each time, and it looks the same from anywhere. */
export function gather(k, head, ahead, clock, cut) { const steps = gathering(k, head, ahead, clock, cut); for (;;) { const s = steps.next(); if (s.done) return s.value } }

/** `gather`, about SLICE things at each step. What is drawn stays as it was until the last, when a mesh's new list goes to the GPU; a kind with cards, whose slots go there as they are written, is done in one step. */
export function* gathering(k, head, ahead, clock, cut) {
  const { mesh, fading, arena, squares, side, reach, near } = k, leaving = []
  let count = 0, cards = 0, dropped = 0, seen = 0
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
  const add = (list, o, since, arriving) => put(mesh, count, list, o, since, arriving) && ++count
  const draw = (as, list, o, since, arriving) => {
    if (as === HIDDEN) return
    if (as === CARD ? card(list, o, since, arriving) : !fading || since < 0 ? add(list, o, since, arriving) : leaving.length < fading.instanceMatrix.count ? leaving.push([list, o, since, arriving]) : arriving && add(list, o, -1, true)) return
    if (arriving) dropped++
  }
  for (const [key, square] of squares) {
    if (!arena && seen > SLICE) { seen = 0; yield }
    const { list, now, was, since } = square, off = away(head, square.i, square.j, side)
    if (off > reach + 2 * side) { squares.delete(key); continue }
    if (off > reach && !square.live) continue
    square.live = false
    seen += now.length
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
  leaving.forEach((it, n) => put(fading, n, ...it))
  mesh.count = count
  if (fading) fading.count = leaving.length
  for (const m of fading ? [mesh, fading] : [mesh]) {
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
  /** Over `art` (loadTreeArt) with its far cards in `cards`, the shared pool; shown by adding `group` to a scene. It grows once it is given a CoverLand to `settle` on. */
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
    this.land = null
    this.worker = new Worker(new URL('./cover-worker.js', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }) => this.#take(data)
    this.worker.onerror = (e) => { throw new Error(`cover: its worker failed: ${e.message}`) }
    this.worker.postMessage({ looks: LOOKS })
    this.at = null
    /** Where she was when a kind's squares near her were last looked over, those still to be asked for, the nearest last, those asked for, by id, and whether they are to be hurried, as after a leap. */
    this.looked = null
    this.queue = []
    this.asked = new Map()
    this.id = 0
    this.filling = true
    /** The gathering under way: what is left of it, a step at a time, and how many of those a frame. */
    this.job = null
    /** When things last changed, on the prop clock, until the gathering that finds them all done. */
    this.changed = null
    /** Things there was no room to draw at the last gathering. */
    this.dropped = 0
  }

  /** Grows on `land`, a CoverLand, and nothing from any before. */
  settle(land) {
    this.land = land
    for (const k of this.kinds) k.squares.clear()
    this.at = this.looked = this.job = null
    this.queue = []
    this.asked.clear()
    this.filling = true
  }

  /** How many squares are still to be worked out. */
  get waiting() { return this.queue.length + this.asked.size }

  /** Lists the squares of `k` about `head` that are neither held nor asked for, the nearest last. */
  #look(k, head) {
    const { side, squares } = k, reach = k.reach + EARLY, to = (v) => Math.floor(v / side), due = this.queue.filter((q) => q.k !== k)
    for (let i = to(head.x - reach); i <= to(head.x + reach); i++) for (let j = to(head.z - reach); j <= to(head.z + reach); j++) {
      if (squares.has(keyOf(i, j))) continue
      const d = away(head, i, j, side)
      if (d < reach) due.push({ k, i, j, d: d - k.reach })
    }
    this.queue = due.sort((a, b) => b.d - a.d)
    k.looked = this.looked = head.clone()
  }

  /** Asks the worker for the next square, held empty until it answers. */
  #ask() {
    const { k, i, j } = this.queue.pop(), brief = this.land.brief(k.kind, i, j)
    k.squares.set(keyOf(i, j), squared(i, j, NONE))
    if (!brief) return
    this.asked.set(++this.id, { k, i, j })
    this.worker.postMessage({ id: this.id, brief }, brief.packs.flatMap((p) => [p.land, p.mask.bytes.buffer, p.floor.data.buffer, p.light.data.buffer]))
  }

  #take({ id, list }) {
    const was = this.asked.get(id)
    if (!was) return // of the land before
    this.asked.delete(id)
    if (!was.k.squares.has(keyOf(was.i, was.j))) return // left behind
    was.k.squares.set(keyOf(was.i, was.j), squared(was.i, was.j, list))
    // One asked for early has nothing to draw yet: her next move gathers it.
    this.owed ||= away(this.looked, was.i, was.j, was.k.side) < was.k.reach
  }

  /** Once a frame: asks for a square she is coming near, and does some of the next gathering of what is drawn, begun when she has moved, turned or gained some. */
  update(camera) {
    for (const m of this.blades) m.userData.uniforms.uTime.value = performance.now() / 1000
    if (!this.land) return
    const head = camera.position, ahead = camera.getWorldDirection(_ahead)
    if (!this.looked || this.looked.distanceTo(head) > JUMP_M) { this.filling = true; for (const k of this.kinds) this.#look(k, head) }
    else { const k = this.kinds.find((q) => q.looked.distanceTo(head) > q.side / 4); if (k) this.#look(k, head) }
    if (this.filling) { const end = performance.now() + FILL_MS; while (this.queue.length && performance.now() < end) this.#ask(); this.filling = this.queue.length > 0 }
    else for (let n = Math.ceil(this.queue.length / SPREAD); n > 0; n--) this.#ask()
    const moved = this.at ? this.at.p.distanceTo(head) : Infinity
    if (this.job && moved <= JUMP_M) { this.#step(this.job.rate); return }
    const clock = getPropClock(), settled = this.changed !== null && !(clock >= this.changed && clock - this.changed <= PROP_FADE_SECONDS), turned = this.at ? this.at.f.dot(ahead) <= TURN : true
    if (moved < MOVE_M && !turned && !settled && !(this.owed && (this.waiting === 0 || ++this.since > 8))) return
    this.at = { p: head.clone(), f: ahead.clone() }
    this.owed = false
    this.since = 0
    this.job = { steps: this.#gathering(this.at.p, this.at.f, clock, moved > JUMP_M), rate: moved > JUMP_M ? Infinity : turned ? 3 : 1 }
    this.#step(this.job.rate)
  }

  #step(most) { for (let n = 0; this.job && n < most; n++) if (this.job.steps.next().done) this.job = null }

  /** Gathers every kind, a kind or a slice of one at each step. */
  *#gathering(head, ahead, clock, leapt) {
    let dropped = 0
    for (const k of this.kinds) { dropped += yield* gathering(k, head, ahead, clock, !k.fades || !dissolvesOn() || leapt); yield }
    this.dropped = dropped
    this.changed = this.kinds.some((k) => k.changing) ? clock : null
  }

  /** What is drawn: a kind to `{ meshes, cards, tris }`. */
  get stats() { return Object.fromEntries(this.kinds.map((k) => { const meshes = k.mesh.count + (k.fading?.count ?? 0); return [k.kind, { meshes, cards: k.carded, tris: meshes * k.tris + k.carded * 2 }] })) }
}

const NONE = new Float32Array(0), keyOf = (i, j) => (i + 4096) * 8192 + j + 4096

/** How far off, on the level, the nearest of the square (i, j) is. */
function away(head, i, j, side) {
  const gap = (v, lo) => Math.max(lo - v, 0, v - lo - side)
  return Math.hypot(gap(head.x, i * side), gap(head.z, j * side))
}
