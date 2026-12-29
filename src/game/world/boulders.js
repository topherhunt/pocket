// Boulders: Aurora's one rock (props/rock-bank.js) at any size, squashed, turned and tinted one by one. Each is its full mesh near her and, past BOULDER_SWAP of its own widths, a card in the shared pool that turns to face her both ways; swaps dissolve. Design: design/pocket/27-placing-content.md "Where to look at it".
import THREE from '../../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { ROCK_IMPOSTOR_LAYERS, STONE_GAIN, bakeRockImpostor, buildRockBank } from '../../props/rock-bank.js'
import { PropArena, PropMeshes } from '../../v2/render/prop-arena.js'
import { addRockPicture } from '../../v2/render/rocks.js'
import { isFar } from './tree-swap.js'

/** How many of its own widths off a boulder is its card. */
export const BOULDER_SWAP = 8
const SQUASH = { x: [0.75, 1], y: [0.7, 1.25], z: [0.75, 1] }, LEAN = 0.22 // what each axis is stretched by; how far (radians) one tips
const SUNK = 0.16 // the share of its height that is under the ground
const REST = -1
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color()

export class Boulders {
  /** Up to `max` boulders in the loaded texture array `atlas`, their card photographed into `cards`, the shared pool; shown by adding `group` to a scene. */
  constructor(renderer, atlas, cards, max) {
    bakeRockImpostor(renderer, atlas)
    this.shape = buildRockBank().shapes.boulder
    const layer = ROCK_IMPOSTOR_LAYERS.boulder
    this.picture = addRockPicture(cards, this.shape)
    cards.setPixels(this.picture, atlas.image.data.subarray(layer * cards.stride, (layer + 1) * cards.stride))
    // Tier 0 is a boulder at rest, with no discard; tier 1 the same one while it dissolves.
    this.materials = [0, 1].map((k) => createPropMaterial(atlas, { side: THREE.FrontSide, bump: true, instancedFade: k === 1 }))
    this.materials[0].userData.noDiscard = true
    this.materials[0].alphaTest = 0
    const [lod0] = this.shape.tiers, twin = () => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(lod0.attributes)) g.setAttribute(k, a); return g.setIndex(lod0.index) }
    this.meshes = new PropMeshes([0, 1].map(() => ({ geometries: [twin()] })), [max, max], (tier) => this.materials[tier], 'boulders')
    this.max = max
    this.near = PropArena.over(this.meshes, max, 'boulders-near')
    this.far = PropArena.over(cards.meshes, max, 'boulders-far')
    for (let i = 0; i < max; i++) { this.near.addInstance(0); this.far.addInstance(0) }
    this.group = new THREE.Group()
    this.group.add(...this.meshes.meshes)
    this.list = []
  }

  /** Replaces them all: `list` each `{ biome, x, y, z, yaw, size }`, `y` the ground and `size` metres across. */
  place(list) {
    if (list.length > this.max) throw new Error(`Boulders: ${list.length} boulders, room for ${this.max}`)
    for (let i = 0; i < this.max; i++) { this.near.setVisibleAt(i, false); this.far.setVisibleAt(i, false) }
    const { width, height, depth } = this.shape.measured
    this.list = list.map((b, i) => {
      const roll = (salt) => { const v = Math.sin(b.x * 12.9898 + b.z * 78.233 + salt) * 43758.5453; return v - Math.floor(v) }, lean = (salt) => LEAN * (2 * roll(salt) - 1), k = b.size / Math.max(width, depth), by = (salt, [least, most]) => k * (least + (most - least) * roll(salt))
      _s.set(by(1, SQUASH.x), by(2, SQUASH.y), by(3, SQUASH.z))
      _m.compose(_p.set(b.x, b.y - SUNK * height * _s.y, b.z), _q.setFromEuler(_e.set(lean(4), b.yaw, lean(5))), _s)
      const tints = STONE_GAIN[b.biome]
      _c.fromArray(tints[Math.floor(roll(6) * tints.length)])
      for (const arena of [this.near, this.far]) { arena.setMatrixAt(i, _m); arena.setColorAt(i, _c) }
      this.far.setLayerShiftAt(i, this.picture)
      this.#show(this.far, i, true)
      return { x: b.x, z: b.z, swap: b.size * BOULDER_SWAP, far: true, since: REST }
    })
    this.fresh = true
  }

  #show(arena, i, on) { setPropSolidAt(arena, i); arena.setVisibleAt(i, on) }

  /** Once a frame, after setPropClock: swaps whatever crossed its distance from `head`. */
  update(head) {
    const now = getPropClock(), dissolve = dissolvesOn() && !this.fresh
    this.fresh = false
    this.list.forEach((b, i) => {
      if (b.since !== REST) {
        const age = now - b.since
        if (age >= 0 && age <= PROP_FADE_SECONDS) return
        b.since = REST
        this.near.setGeometryIdAt(i, 0)
        this.#show(this.near, i, !b.far)
        this.#show(this.far, i, b.far)
      }
      const far = isFar(Math.hypot(b.x - head.x, b.z - head.z), b.swap, b.far)
      if (far === b.far) return
      b.far = far
      if (!dissolve) { this.#show(this.near, i, !far); this.#show(this.far, i, far); return }
      this.near.setGeometryIdAt(i, 1)
      for (const [arena, on] of [[this.near, !far], [this.far, far]]) { arena.setVisibleAt(i, true); setPropFadeTimerAt(arena, i, now, on) }
      b.since = now
    })
  }

  get stats() { const cards = this.list.filter((b) => b.far).length; return { boulders: this.list.length, meshes: this.list.length - cards, cards } }
}
