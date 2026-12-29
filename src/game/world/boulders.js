// Boulders: Aurora's one rock (props/rock-bank.js) at any size, squashed, turned and tinted one by one. Each is its full mesh near her, past BOULDER_SWAP of its own widths a card in the shared pool that turns to face her both ways, and past BOULDER_CULL nothing; swaps dissolve. The card frames each rock as it is squashed and turned, flat from the side and full from above. Design: design/pocket/27-placing-content.md "Where to look at it".
import THREE from '../../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { ROCK_IMPOSTOR_LAYERS, STONE_GAIN, bakeRockImpostor, buildRockBank } from '../../props/rock-bank.js'
import { PropArena, PropMeshes } from '../../v2/render/prop-arena.js'
import { addRockPicture } from '../../v2/render/rocks.js'
import { isFar, metres, untilSwap } from './tree-swap.js'
import { Wakes } from './wakes.js'

/** How many of its own widths off a boulder is its card, and how many off it is no longer drawn, about 10 pixels wide in the headset. */
export const BOULDER_SWAP = 5, BOULDER_CULL = 120
const SQUASH = { x: [0.75, 1], y: [0.35, 1.2], z: [0.75, 1] }, FLAT = 1.7, LEAN = 0.22 // what each axis is stretched by; how far the heights lean to flat; how far (radians) one tips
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
    this.wakes = new Wakes(0)
    this.turning = [] // those now dissolving
    this.ask = (i) => this.#ask(i)
  }

  /** Replaces them all: `list` each `{ biome, x, y, z, yaw, size }`, `y` the ground and `size` metres across. */
  place(list) {
    if (list.length > this.max) throw new Error(`Boulders: ${list.length} boulders, room for ${this.max}`)
    for (let i = 0; i < this.max; i++) { this.near.setVisibleAt(i, false); this.far.setVisibleAt(i, false) }
    const { width, height, depth } = this.shape.measured
    this.list = list.map((b, i) => {
      const roll = (salt) => { const v = Math.sin(b.x * 12.9898 + b.z * 78.233 + salt) * 43758.5453; return v - Math.floor(v) }, lean = (salt) => LEAN * (2 * roll(salt) - 1), k = b.size / Math.max(width, depth), by = (salt, [least, most], power = 1) => k * (least + (most - least) * roll(salt) ** power)
      _s.set(by(1, SQUASH.x), by(2, SQUASH.y, FLAT), by(3, SQUASH.z))
      _m.compose(_p.set(b.x, b.y - SUNK * height * _s.y, b.z), _q.setFromEuler(_e.set(lean(4), b.yaw, lean(5))), _s)
      const tints = STONE_GAIN[b.biome]
      _c.fromArray(tints[Math.floor(roll(6) * tints.length)])
      for (const arena of [this.near, this.far]) { arena.setMatrixAt(i, _m); arena.setColorAt(i, _c) }
      this.far.setLayerShiftAt(i, this.picture)
      return { x: b.x, y: b.y, z: b.z, swap: b.size * BOULDER_SWAP, cull: b.size * BOULDER_CULL, far: true, gone: true, since: REST }
    })
    this.wakes = new Wakes(list.length)
    this.turning = []
    this.fresh = true
  }

  #show(arena, i, on) { setPropSolidAt(arena, i); arena.setVisibleAt(i, on) }

  /** Swaps boulder `i` if it has crossed a distance, then lets it sleep until it could cross another; one dissolving is asked once that is over. */
  #ask(i) {
    const b = this.list[i], { start } = this
    if (b.since !== REST) return
    const d = metres(b, this.head), far = isFar(d, b.swap, b.far), gone = isFar(d, b.cull, b.gone)
    if (far !== b.far || gone !== b.gone) {
      const turns = [[this.near, !b.far, !far], [this.far, b.far && !b.gone, far && !gone]].filter(([, was, on]) => was !== on)
      b.far = far
      b.gone = gone
      if (start !== null) {
        if (turns.some(([arena]) => arena === this.near)) this.near.setGeometryIdAt(i, 1)
        for (const [arena, , on] of turns) { arena.setVisibleAt(i, true); setPropFadeTimerAt(arena, i, start, on) }
        b.since = start
        this.turning.push(i)
        return
      }
      for (const [arena, , on] of turns) this.#show(arena, i, on)
    }
    this.wakes.sleep(i, Math.min(untilSwap(d, b.swap, far), untilSwap(d, b.cull, gone)))
  }

  /** Once a frame, after setPropClock: swaps whatever crossed its distance from `head`, looking only at what is dissolving or has slept out the metres it could (wakes.js). */
  update(head) {
    const now = getPropClock(), { fresh } = this
    this.head = head
    this.start = dissolvesOn() && !fresh ? now : null
    this.fresh = false
    for (let k = this.turning.length - 1; k >= 0; k--) {
      const i = this.turning[k], b = this.list[i], age = now - b.since
      if (age >= 0 && age <= PROP_FADE_SECONDS) continue
      this.turning[k] = this.turning.at(-1)
      this.turning.pop()
      b.since = REST
      this.near.setGeometryIdAt(i, 0)
      this.#show(this.near, i, !b.far)
      this.#show(this.far, i, b.far && !b.gone)
      this.#ask(i)
    }
    this.wakes.wake(head, this.ask)
    if (fresh) for (let i = 0; i < this.list.length; i++) this.#ask(i)
  }

  get stats() { const count = (f) => this.list.filter(f).length; return { boulders: this.list.length, meshes: count((b) => !b.far), cards: count((b) => b.far && !b.gone) } }
}
