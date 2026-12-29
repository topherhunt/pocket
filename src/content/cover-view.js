// Draws the live ground cover (cover.js) about her: grass and pebbles one InstancedMesh each, ferns and bushes a mesh near and a card in the shared pool past it. Squares of ground are worked out a few milliseconds a frame, nearest first, and forgotten behind her. Design: design/pocket/27-placing-content.md "Where to look at it".
import THREE from '../three-instance.js'
import { createPropMaterial } from '../material.js'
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
const BUDGET_MS = 3, MOVE_M = 1.5, TURN = Math.cos(0.2), CONE = Math.cos(1.3), ROUND = 6 // how far she goes or turns before the drawn set is gathered again; the half angle drawn ahead, and the metres drawn all round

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

/** Draws what `k`, one of Cover's kinds, has about `head`, which looks along `ahead`; returns how many there was no room for. A thing takes any slot, so all that is told of it is written each time, and it looks the same from anywhere. */
export function gather(k, head, ahead) {
  const { mesh, arena, squares, side, reach, near } = k, to = mesh.instanceMatrix.array, tint = mesh.instanceColor.array, tips = mesh.geometry.attributes.aTipMul
  let n = 0, cards = 0, dropped = 0
  for (const [key, { i, j, list }] of squares) {
    const off = away(head, i, j, side)
    if (off > reach + 2 * side) { squares.delete(key); continue }
    if (off > reach) continue
    for (let o = 0; o < list.length; o += STRIDE) {
      const x = list[o + 9] - head.x, y = list[o + 10] - head.y, z = list[o + 11] - head.z, d = Math.sqrt(x * x + y * y + z * z), seen = list[o + 15]
      if (d >= seen || (d > ROUND && x * ahead.x + y * ahead.y + z * ahead.z < CONE * d)) continue
      if (d < near) {
        if (n === k.most) { dropped++; continue }
        const m = n * 16
        for (let c = 0; c < 3; c++) { for (let r = 0; r < 3; r++) to[m + c * 4 + r] = list[o + c * 3 + r]; to[m + c * 4 + 3] = 0; to[m + 12 + c] = list[o + 9 + c]; tint[n * 3 + c] = list[o + 12 + c] }
        to[m + 15] = 1
        if (tips) tips.array[n] = list[o + 16]
        n++
      } else {
        if (cards === k.far) { dropped++; continue }
        // Its card stands upright, turned as it is.
        const size = Math.hypot(list[o + 3], list[o + 4], list[o + 5])
        arena.setMatrixAt(cards, _m.compose(_p.set(list[o + 9], list[o + 10], list[o + 11]), _q.setFromAxisAngle(UP, Math.atan2(-list[o + 2], list[o])), _s.setScalar(size)))
        arena.setColorAt(cards, _c.setRGB(list[o + 12], list[o + 13], list[o + 14]))
        arena.setVisibleAt(cards++, true)
      }
    }
  }
  for (let c = cards; c < k.carded; c++) arena.setVisibleAt(c, false)
  k.carded = cards
  mesh.count = n
  mesh.visible = n > 0
  for (const a of [mesh.instanceMatrix, mesh.instanceColor, ...(tips ? [tips] : [])]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true }
  return dropped
}

export class Cover {
  /** Over `art` (loadTreeArt) with its far cards in `cards`, the shared pool; shown by adding `group` to a scene. It grows once `ground` (a CoverGround) and `stands` (a Stands) are given to `settle`. */
  constructor(renderer, art, cards) {
    this.group = new THREE.Group()
    const bush = art.bushes.get('thorn-knot'), fern = fernSpecies(), plant = createPropMaterial(art.atlas, { vertexColors: true }), stone = createPropMaterial(art.atlas, { side: THREE.FrontSide })
    stone.userData.noDiscard = true
    stone.alphaTest = 0
    const fernCard = cards.addPicture({ ...floraCard(fern), tilt: CARD_TILT })
    cards.setPixels(fernCard, bakeFloraCards(renderer, art.atlas, [fern])[0].pixels)
    const blade = buildBladeClump({}, 1)
    this.blades = createBladeMaterial({ wind: true })
    blade.setAttribute('aTipMul', new THREE.InstancedBufferAttribute(new Float32Array(CAPS.grass[0]), 1).setUsage(THREE.DynamicDrawUsage))
    const made = { grass: [blade, this.blades], pebble: [halfPebble(), stone], fern: [fern.geometry, plant, fernCard], bush: [bush.geometry, createPropMaterial(art.atlas, { vertexColors: true, limbTurn: true }), addPhotos(cards, photoViews(renderer, art.atlas, bush.id, bush.geometry))] }
    this.kinds = Object.entries(made).map(([kind, [geometry, material, picture]]) => {
      const [most, far] = CAPS[kind], mesh = new THREE.InstancedMesh(geometry, material, most)
      mesh.name = `cover-${kind}`
      mesh.frustumCulled = false
      mesh.count = 0
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      const arena = far ? PropArena.over(cards.meshes, far, `cover-${kind}-far`) : null
      for (let i = 0; i < far; i++) { arena.addInstance(0); arena.setVisibleAt(i, false); arena.setLayerShiftAt(i, picture) }
      return { kind, ...COVER[kind], mesh, near: COVER[kind].mesh ?? Infinity, arena, far, most, carded: 0, squares: new Map(), tris: (geometry.index ?? geometry.attributes.position).count / 3 }
    })
    this.world = null
    this.at = null
    /** Things there was no room to draw at the last gathering. */
    this.dropped = 0
  }

  settle(ground, stands) {
    this.world = { ground, stands, scales: BUSH_SCALE['thorn-knot'], tones: TONES, tip }
    for (const k of this.kinds) k.squares.clear()
    this.at = null
  }

  /** Once a frame: works out the squares she has come near, and gathers what is drawn when she has moved, turned or gained some. */
  update(camera) {
    this.blades.userData.uniforms.uTime.value = performance.now() / 1000
    if (!this.world) return
    const head = camera.position, ahead = camera.getWorldDirection(_ahead), wanted = []
    for (const k of this.kinds) {
      const { side, reach, squares } = k, to = (v) => Math.floor(v / side)
      for (let i = to(head.x - reach); i <= to(head.x + reach); i++) for (let j = to(head.z - reach); j <= to(head.z + reach); j++) {
        const d = away(head, i, j, side)
        if (d < reach && !squares.has(`${i},${j}`)) wanted.push({ k, i, j, d: d / reach })
      }
    }
    wanted.sort((a, b) => a.d - b.d)
    const end = performance.now() + BUDGET_MS
    let grown = 0
    while (grown < wanted.length && performance.now() < end) { const { k, i, j } = wanted[grown++]; k.squares.set(`${i},${j}`, { i, j, list: coverSquare(k.kind, i, j, this.world) }) }
    this.waiting = wanted.length - grown
    this.owed ||= grown > 0
    if (this.at && this.at.p.distanceTo(head) < MOVE_M && this.at.f.dot(ahead) > TURN && !(this.owed && (this.waiting === 0 || ++this.since > 8))) return
    this.at = { p: head.clone(), f: ahead.clone() }
    this.owed = false
    this.since = 0
    this.dropped = 0
    for (const k of this.kinds) this.dropped += gather(k, head, ahead)
  }

  /** What is drawn: a kind to `{ meshes, cards, tris }`. */
  get stats() { return Object.fromEntries(this.kinds.map((k) => [k.kind, { meshes: k.mesh.count, cards: k.carded, tris: k.mesh.count * k.tris + k.carded * 2 }])) }
}

/** How far off, on the level, the nearest of the square (i, j) is. */
function away(head, i, j, side) {
  const gap = (v, lo) => Math.max(lo - v, 0, v - lo - side)
  return Math.hypot(gap(head.x, i * side), gap(head.z, j * side))
}
