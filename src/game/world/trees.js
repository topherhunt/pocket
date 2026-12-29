// The trees Topher picked (props/nature.js BIOME_TREES), drawn: each its full mesh near her and a 2-triangle card past `swapDistance`, and farther off neighbours one clump card, then those clumps one wider card, every swap dissolved. A clump card lies as the trees it stands for do: as wide, as long, turned and sloped the same way. Design: design/pocket/flora/ragged-trees.md "What the game draws".
import THREE from '../../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { loadFloraBank } from '../../props/flora-bank.js'
import { BIOME_BUSHES, BIOME_TREES, TREE_SCALE, buildNature } from '../../props/nature.js'
import { MOSS_STATES } from '../../props/ragged/moss.js'
import { clumpStems, photoClump, photoViews } from '../../props/tree-photo.js'
import { TEX_SIZE, buildTextureArray, loadImageLayers } from '../../textures.js'
import { PropArena, PropMeshes } from '../../v2/render/prop-arena.js'
import { outlook, untilWorth, worth } from './far-cull.js'
import { SHAPES, WOODS, groupTrees, isFar, layPicture, metres, swapDistance, untilSwap, woodOf } from './tree-swap.js'
import { Wakes } from './wakes.js'

export const TREE_IDS = [...new Set(Object.values(BIOME_TREES).flat())]
/** The species that gather in each wood. */
const CLUMPED = Object.fromEntries(WOODS.map((b) => [b, BIOME_TREES[b].filter((id) => woodOf({ id, biome: b }))]))
const mid = (id) => (TREE_SCALE[id][0] + TREE_SCALE[id][1]) / 2
/** A wood's species are this common in its pictures, where they are not all alike. */
const COMMON = { forest: { 'oak-ragged': 0.2 }, desert: { 'dead-claw-mossy': 0.33 } }
/** `n` species for a picture of `wood`, as common as COMMON has them; `lead`, if any, is more than half. */
function mixOf(wood, ids, lead, n) {
  const rate = (id) => COMMON[wood]?.[id] ?? 1, sum = (list) => list.reduce((s, id) => s + rate(id), 0), common = (id) => (id === lead ? 1.5 * Math.max(1, sum(ids.filter((o) => o !== lead))) : rate(id))
  const all = ids.reduce((s, id) => s + common(id), 0), got = new Map(ids.map((id) => [id, 0]))
  return Array.from({ length: n }, (_, k) => {
    const owed = (id) => ((k + 1) * common(id)) / all - got.get(id), id = ids.reduce((a, b) => (owed(b) > owed(a) ? b : a))
    got.set(id, got.get(id) + 1)
    return id
  })
}

/** Whether any texel of the layers `geometry` wears is see-through, so its program must keep the alpha test. */
function hasCutouts(geometry, atlas) {
  const { data } = atlas.image, stride = TEX_SIZE * TEX_SIZE * 4
  return [...new Set(geometry.attributes.texLayer.array)].some((l) => {
    for (let i = l * stride + 3; i < (l + 1) * stride; i += 4) if (data[i] < 128) return true
    return false
  })
}

/** Loads the texture array and builds every picked tree and bush: `{ atlas, species, bushes }`, the last two a Map id -> `{ id, geometry, crown, tall, tris, cutouts, moss, snow }`. */
export async function loadTreeArt() {
  const atlas = buildTextureArray()
  const [bank] = await Promise.all([loadFloraBank(), loadImageLayers(atlas)])
  const built = (ids) => new Map(ids.map((id) => {
    const geometry = bank.find((s) => s.id === id)?.geometry ?? buildNature(id)
    geometry.computeBoundingBox()
    const b = geometry.boundingBox
    return [id, { id, geometry, crown: (b.max.x - b.min.x + b.max.z - b.min.z) / 2, tall: b.max.y, tris: geometry.index.count / 3, cutouts: hasCutouts(geometry, atlas), moss: !!geometry.getAttribute('aMoss'), snow: !!geometry.getAttribute('aSnow') }]
  }))
  return { atlas, species: built(TREE_IDS), bushes: built([...new Set(Object.values(BIOME_BUSHES).flat())]) }
}

/** Puts a thing's four pictures (tree-photo.js) into the pool `cards`; returns the first's number, which stands for them all. */
export function addPhotos(cards, views, spread = false) {
  const first = cards.addViews(views.map((v) => v.box), spread)
  views.forEach((v, k) => cards.setPixels(first + k, v.pixels))
  return first
}

/** Photographs every tree and clump into `cards`, the one shared pool (card-pool.js), four pictures each (tree-photo.js): `{ cards, picture(id, moss), clumps(level, wood, lead) }`, the last the pictures layPicture picks from, `[{ layer, stems }]`. A wood has a small set led by each of its species and one large set. A load-time hitch, once. */
export function photographTrees(renderer, { atlas, species }, cards) {
  const singles = new Map(), clumps = new Map()
  const add = (views, spread) => addPhotos(cards, views, spread)
  for (const s of species.values()) singles.set(s.id, (s.moss ? MOSS_STATES : MOSS_STATES.slice(0, 1)).map(({ hide }) => add(photoViews(renderer, atlas, s.id, s.geometry, hide))))
  const size = (id) => ({ scale: mid(id), crown: species.get(id).crown * mid(id) })
  // The desert's claws have no moss, the swamp's an even mix of its states.
  const hidden = (id, wood, k) => (species.get(id).moss ? (wood === 'desert' ? MOSS_STATES.at(-1) : MOSS_STATES[k % MOSS_STATES.length]).hide : 0)
  const shoot = (wood, mix, shape, seed) => {
    const stems = clumpStems(mix, shape, size, seed)
    return { layer: add(photoClump(renderer, atlas, stems.map((t, k) => ({ ...t, geometry: species.get(t.id).geometry, hide: hidden(t.id, wood, k) }))), true), stems: stems.map((t) => ({ x: t.x, z: t.z, r: t.r, tall: t.scale * species.get(t.id).tall })) }
  }
  const [small, large] = SHAPES
  for (const [wood, ids] of Object.entries(CLUMPED)) {
    ids.forEach((lead, n) => clumps.set(`0 ${wood} ${lead}`, small.map((shape, k) => shoot(wood, mixOf(wood, ids, lead, shape.n), shape, 2000 + 10 * n + k))))
    clumps.set(`1 ${wood}`, large.map((shape, k) => shoot(wood, mixOf(wood, ids, null, shape.n), shape, 3000 + k)))
  }
  const known = (map, key) => { if (!map.has(key)) throw new Error(`trees: no picture of ${key}`); return map.get(key) }
  return { cards, picture: (id, moss) => known(singles, id)[moss], clumps: (level, wood, lead) => known(clumps, level ? `1 ${wood}` : `0 ${wood} ${lead}`) }
}

/** The near meshes' materials, `(tier, variant) => Material`: tier 0 a tree at rest, whose program has no discard unless its texture has cut-outs, so the headset rejects hidden pixels early; tier 1 the same tree while it dissolves. */
function meshMaterials(list, atlas, lighting) {
  const made = new Map()
  return (tier, v) => {
    const { cutouts, moss, snow } = list[v], solid = tier === 0 && !cutouts, key = `game-tree${solid ? '-solid' : ''}${moss ? '-moss' : ''}${snow ? '-snow' : ''}`
    if (!made.has(key)) {
      const m = createPropMaterial(atlas, { vertexColors: true, limbTurn: true, instancedFade: !solid, mossHalves: moss, snow })
      if (solid) { m.userData.noDiscard = true; m.alphaTest = 0 }
      if (lighting) lighting.patch(m, { mode: 'vertex', cacheKey: key })
      made.set(key, m)
    }
    return made.get(key)
  }
}

const REST = -1
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)

export class Trees {
  /** Up to `max` trees over `art` (loadTreeArt) and `photos` (photographTrees), at most `near` of one species as meshes at once, and over `relief` (far-cull.js), if given, without the far cards that would not be missed; shown by adding `group` to a scene. */
  constructor(art, photos, max, { lighting = null, near = max, relief = null } = {}) {
    this.art = art
    this.photos = photos
    this.max = max
    this.list = [...art.species.values()]
    // The twins share every vertex buffer; only the per-instance ones, which PropMeshes attaches, are their own.
    const shared = (g) => { const t = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) t.setAttribute(k, a); return t.setIndex(g.index) }
    const tiers = [0, 1].map(() => ({ geometries: this.list.map((s) => shared(s.geometry)) }))
    this.materials = meshMaterials(this.list, art.atlas, lighting)
    // layerShift is the one spare per-instance number PropMeshes keeps in step; the mossy trees read it as `aMossHide`.
    this.meshes = new PropMeshes(tiers, [near, near], this.materials, 'trees', { layerShift: true })
    this.meshes.meshes.forEach((m, g) => { if (this.list[g % this.list.length].moss) m.geometry.setAttribute('aMossHide', m.geometry.getAttribute('aLayerShift')) })
    this.near = PropArena.over(this.meshes, max, 'trees-near')
    this.far = PropArena.over(photos.cards.meshes, max * 2, 'trees-far') // ids 0..max-1 the trees' own cards, then the clumps'
    for (let i = 0; i < max; i++) this.near.addInstance(0)
    for (let i = 0; i < max * 2; i++) this.far.addInstance(0)
    this.group = new THREE.Group()
    this.group.add(...this.meshes.meshes)
    this.trees = []
    this.clumps = []
    this.relief = relief
    this.how = { reach: 1, clumping: true, culling: true }
    this.wakes = new Wakes(0)
    this.turning = [] // the trees and clumps now dissolving, numbered as a clump's `members` are
    this.ask = (m) => this.#ask(m)
  }

  /** Multiplies every tree's swap distance: 0 draws only cards, Infinity only meshes. */
  get reach() { return this.how.reach }
  set reach(v) { this.#set('reach', v) }
  get clumping() { return this.how.clumping }
  set clumping(v) { this.#set('clumping', v) }
  /** Whether far cards are left out: only haze as thick as Aurora's covers for them. */
  get culling() { return this.how.culling }
  set culling(v) { this.#set('culling', v) }
  #set(what, v) { if (this.how[what] !== v) { this.how[what] = v; this.stale = true } }

  /** Replaces the wood: `trees` each `{ id, biome, x, y, z, yaw, scale, moss, giant }`, `moss` an index into MOSS_STATES and `giant` one too large to clump. */
  plant(trees) {
    if (trees.length > this.max) throw new Error(`Trees: ${trees.length} trees, room for ${this.max}`)
    for (let i = 0; i < this.max; i++) this.near.setVisibleAt(i, false)
    for (let i = 0; i < this.max * 2; i++) this.far.setVisibleAt(i, false)
    const place = (arena, i, { x, y, z, yaw, scale }) => arena.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, yaw), _s.setScalar(scale)))
    this.trees = trees.map((t, i) => {
      const v = this.list.findIndex((s) => s.id === t.id)
      if (v < 0) throw new Error(`Trees: ${t.id} is not a picked tree`)
      const moss = this.list[v].moss ? t.moss : 0
      this.near.setGeometryIdAt(i, v)
      this.near.setLayerShiftAt(i, MOSS_STATES[moss].hide)
      this.far.setLayerShiftAt(i, this.photos.picture(t.id, moss))
      place(this.near, i, t)
      place(this.far, i, t)
      return { x: t.x, y: t.y, z: t.z, v, swap: swapDistance(this.list[v].crown * t.scale), top: t.y + this.list[v].tall * t.scale, far: true, since: REST, held: false, holder: -1, gone: false }
    })
    const stems = trees.map((t) => { const { crown, tall } = this.art.species.get(t.id); return { x: t.x, y: t.y, z: t.z, r: (crown * t.scale) / 2, tall: tall * t.scale, wood: woodOf(t) } })
    this.clumps = groupTrees(stems).map((c, k) => {
      const of = c.trees.map((m) => trees[m].id), id = this.max + k, count = (a) => of.filter((b) => b === a).length, lead = of.reduce((a, b) => (count(b) > count(a) ? b : a))
      const { picture, axes: { x, y, z, at } } = layPicture(this.photos.clumps(c.level, c.wood, lead), c.trees.map((m) => stems[m]), c)
      this.far.setLayerShiftAt(id, picture.layer)
      this.far.setMatrixAt(id, _m.set(x.x, 0, z.x, at.x, x.y, y, z.y, at.y, x.z, 0, z.z, at.z, 0, 0, 0, 1))
      return { ...c, id, top: Math.max(...c.trees.map((m) => this.trees[m].top)), on: false, since: REST, held: false, holder: -1, gone: false }
    })
    this.clumps.forEach((c, k) => { for (const m of c.members) this.#item(m).holder = trees.length + k })
    // Only what is in no clump, or no wider one, is ever left out: the rest is drawn too near to be.
    for (const o of [...this.trees, ...this.clumps]) o.outlook = this.relief && o.holder < 0 ? outlook(o, this.relief) : null
    this.wakes = new Wakes(trees.length + this.clumps.length)
    this.turning = []
    this.fresh = this.stale = true
  }

  #item(m) { const n = this.trees.length; return m < n ? this.trees[m] : this.clumps[m - n] }
  #card(m) { const n = this.trees.length; return m < n ? m : this.max + m - n }

  #show(arena, i, on) { setPropSolidAt(arena, i); arena.setVisibleAt(i, on) }

  /** Starts one half of a dissolve, or makes the cut when `now` is null. */
  #turn(arena, i, on, now) {
    if (now === null) return this.#show(arena, i, on)
    arena.setVisibleAt(i, true)
    setPropFadeTimerAt(arena, i, now, on)
  }

  #tier(i, dissolving) { const { v } = this.trees[i]; this.near.setGeometryIdAt(i, dissolving ? v + this.list.length : v) }

  /** Swaps `m` if it has crossed its distance, or leaves its far card out or brings it back, then lets it sleep. What is held, or dissolving, is asked once that is over. */
  #ask(m) {
    const o = this.#item(m), { head, start } = this
    if (o.held || o.since !== REST) return
    const d = metres(o, head), turned = m < this.trees.length ? this.#swap(o, m, d) : this.#gather(o, d)
    if (turned && start !== null) return this.#begin(o, m)
    let until = m < this.trees.length ? (this.reach === Infinity ? Infinity : untilSwap(d, o.swap * this.reach, o.far)) : this.clumping ? untilSwap(d - o.reach, o.at, o.on) : Infinity
    if (o.outlook && (o.far ?? o.on)) {
      const gone = this.culling && !worth(o, head, d, o.gone)
      if (gone !== o.gone) {
        o.gone = gone
        this.#turn(this.far, this.#card(m), !gone, start)
        if (start !== null) return this.#begin(o, m)
      }
      if (this.culling) until = Math.min(until, untilWorth(d, gone))
    }
    this.wakes.sleep(m, until)
  }

  #begin(o, m) { o.since = this.start; this.turning.push(m) }

  /** Makes tree `i` its mesh or its card, whichever it should be `d` metres off; whether it changed. */
  #swap(t, i, d) {
    const { start, fresh } = this, far = this.reach !== Infinity && isFar(d, t.swap * this.reach, t.far)
    // A tree just planted shows as whichever it is.
    if (far === t.far && !fresh) return false
    if (far !== t.far) this.#tier(i, start !== null)
    t.far = far
    this.#turn(this.near, i, !far, start)
    this.#turn(this.far, i, far, t.gone ? null : start)
    t.gone = false
    return true
  }

  /** Makes clump `c` one card, or its members' again; whether it changed. It gathers only once each member stands as its own card. */
  #gather(c, d) {
    const { start } = this, on = this.clumping && isFar(d - c.reach, c.at, c.on)
    if (on === c.on || (on && !c.members.every((m) => { const o = this.#item(m); return o.since === REST && (o.far ?? o.on) }))) return false
    c.on = on
    this.#turn(this.far, c.id, on, c.gone ? null : start)
    c.gone = false
    for (const m of c.members) {
      this.#turn(this.far, this.#card(m), !on, start)
      this.#item(m).held = on || start !== null
      if (!on) this.#ask(m)
    }
    return true
  }

  /** Ends the dissolve of `m`, and asks after it and whatever waited on it. */
  #settle(m) {
    const o = this.#item(m)
    o.since = REST
    if (m < this.trees.length) {
      this.#tier(m, false)
      this.#show(this.near, m, !o.far)
      this.#show(this.far, m, o.far && !o.gone)
    } else {
      this.#show(this.far, o.id, o.on && !o.gone)
      for (const k of o.members) { this.#show(this.far, this.#card(k), !o.on); this.#item(k).held = o.on }
    }
    this.#ask(m)
    if (o.members && !o.on) o.members.forEach(this.ask)
    if (o.holder >= 0) this.#ask(o.holder)
  }

  /** Once a frame, after setPropClock: swaps whatever crossed its distance from `head`. Only what is dissolving, or has slept out the metres it could (wakes.js), is looked at. */
  update(head) {
    const now = getPropClock()
    this.head = head
    this.start = dissolvesOn() && !this.fresh ? now : null
    for (let k = this.turning.length - 1; k >= 0; k--) {
      const m = this.turning[k], age = now - this.#item(m).since
      if (age >= 0 && age <= PROP_FADE_SECONDS) continue
      this.turning[k] = this.turning.at(-1)
      this.turning.pop()
      this.#settle(m)
    }
    this.wakes.wake(head, this.ask)
    if (!this.stale) return
    // Small clumps come before the large, which wait on them, and both before the trees.
    for (let m = this.trees.length; m < this.trees.length + this.clumps.length; m++) this.#ask(m)
    for (let m = 0; m < this.trees.length; m++) this.#ask(m)
    this.fresh = this.stale = false
  }

  /** What is drawn now, before her or behind, by kind; `trees` is how many stand and `culled` how many far cards are left out. */
  get stats() {
    const lone = this.trees.filter((t) => !t.held && !t.gone), out = [...this.trees, ...this.clumps].filter((o) => o.gone)
    return { trees: this.trees.length, meshes: lone.filter((t) => !t.far).length, cards: lone.filter((t) => t.far).length, clumps: this.clumps.filter((c) => c.on && !c.held && !c.gone).length, culled: out.length, dissolving: this.trees.filter((t) => t.since !== REST).length }
  }

  dispose() {
    this.far.dispose()
    this.meshes.dispose()
    this.group.removeFromParent()
  }
}
