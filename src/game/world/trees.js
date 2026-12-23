// The trees Topher picked (props/nature.js BIOME_TREES), drawn: each its full mesh near her and a 2-triangle card past `swapDistance`, neighbours in a wood one clump card past CLUMP_M, every swap dissolved. Design: design/pocket/flora/ragged-trees.md "What the game draws".
import THREE from '../../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { bakeFloraCards, bakeFloraClumps, floraCard, floraClumpCard, loadFloraBank } from '../../props/flora-bank.js'
import { BIOME_TREES, CARD_GAIN, TREE_SCALE, buildNature } from '../../props/nature.js'
import { MOSS_STATES } from '../../props/ragged/moss.js'
import { photoSubject } from '../../props/tree-photo.js'
import { TEX_SIZE, buildTextureArray, loadImageLayers } from '../../textures.js'
import { PropArena, PropMeshes } from '../../v2/render/prop-arena.js'
import { SharedCards } from '../../v2/render/shared-cards.js'
import { CARD_TILT } from './foliage-art.js'
import { CLUMP_COUNT, CLUMP_M, groupTrees, isFar, swapDistance } from './tree-swap.js'

export const TREE_IDS = [...new Set(Object.values(BIOME_TREES).flat())]
/** The woods thick enough to clump: per biome the species a clump picture mixes, one picture led by each. */
const CLUMPED = { forest: BIOME_TREES.forest, snow: BIOME_TREES.snow }
const CLUMP_SPACING = 4.5, LEAD = 4
const mid = (id) => (TREE_SCALE[id][0] + TREE_SCALE[id][1]) / 2

/** Whether any texel of the layers `geometry` wears is see-through, so its program must keep the alpha test. */
function hasCutouts(geometry, atlas) {
  const { data } = atlas.image, stride = TEX_SIZE * TEX_SIZE * 4
  return [...new Set(geometry.attributes.texLayer.array)].some((l) => {
    for (let i = l * stride + 3; i < (l + 1) * stride; i += 4) if (data[i] < 128) return true
    return false
  })
}

/** Loads the texture array and builds every picked tree: `{ atlas, species: Map id -> { id, geometry, crown, tris, cutouts, moss, snow } }`. */
export async function loadTreeArt() {
  const atlas = buildTextureArray()
  const [bank] = await Promise.all([loadFloraBank(), loadImageLayers(atlas)])
  const species = new Map(TREE_IDS.map((id) => {
    const geometry = bank.find((s) => s.id === id)?.geometry ?? buildNature(id)
    geometry.computeBoundingBox()
    const b = geometry.boundingBox
    return [id, { id, geometry, crown: (b.max.x - b.min.x + b.max.z - b.min.z) / 2, tris: geometry.index.count / 3, cutouts: hasCutouts(geometry, atlas), moss: !!geometry.getAttribute('aMoss'), snow: !!geometry.getAttribute('aSnow') }]
  }))
  return { atlas, species }
}

/** Photographs every tree and clump at `size` px a side into a card pool of the trees' own: `{ cards, picture(id, moss), clump(biome, lead) }`. A load-time hitch, once. */
export function photographTrees(renderer, { atlas, species }, { size = 512, capacity = 4096 } = {}) {
  const cards = new SharedCards(capacity, { size, room: 32 }), singles = new Map(), clumps = new Map()
  for (const s of species.values()) singles.set(s.id, (s.moss ? MOSS_STATES : MOSS_STATES.slice(0, 1)).map(({ hide }) => {
    const subject = photoSubject(s.id, s.geometry, hide), picture = cards.addPicture({ ...floraCard(subject), tilt: CARD_TILT })
    cards.setPixels(picture, bakeFloraCards(renderer, atlas, [subject], size)[0].pixels)
    subject.geometry.dispose()
    return picture
  }))
  for (const [biome, ids] of Object.entries(CLUMPED)) {
    const members = ids.map((id) => {
      const { geometry, geometry: { boundingBox: b } } = species.get(id)
      return { species: { geometry, gain: CARD_GAIN[id], height: b.max.y, radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) }, scale: mid(id) }
    })
    const sorts = ids.map((lead) => ({ id: `${biome} ${lead}`, count: CLUMP_COUNT, spacing: CLUMP_SPACING, members: members.map((m, k) => ({ ...m, weight: ids[k] === lead ? LEAD : 1 })) }))
    const pictures = bakeFloraClumps(renderer, atlas, sorts, size)
    sorts.forEach((c, k) => {
      const picture = cards.addPicture({ ...floraClumpCard(c), tilt: CARD_TILT })
      cards.setPixels(picture, pictures[k].pixels)
      clumps.set(c.id, picture)
    })
  }
  const known = (map, key) => { if (!map.has(key)) throw new Error(`trees: no picture of ${key}`); return map.get(key) }
  return { cards, picture: (id, moss) => known(singles, id)[moss], clump: (biome, lead) => known(clumps, `${biome} ${lead}`) }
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
  /** Up to `max` trees over `art` (loadTreeArt) and `photos` (photographTrees), shown by adding `group` to a scene. */
  constructor(art, photos, max, { lighting = null } = {}) {
    this.art = art
    this.photos = photos
    this.max = max
    this.list = [...art.species.values()]
    // The twins share every vertex buffer; only the per-instance ones, which PropMeshes attaches, are their own.
    const shared = (g) => { const t = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) t.setAttribute(k, a); return t.setIndex(g.index) }
    const tiers = [0, 1].map(() => ({ geometries: this.list.map((s) => shared(s.geometry)) }))
    this.materials = meshMaterials(this.list, art.atlas, lighting)
    // layerShift is the one spare per-instance number PropMeshes keeps in step; the mossy trees read it as `aMossHide`.
    this.meshes = new PropMeshes(tiers, [max, max], this.materials, 'trees', { layerShift: true })
    this.meshes.meshes.forEach((m, g) => { if (this.list[g % this.list.length].moss) m.geometry.setAttribute('aMossHide', m.geometry.getAttribute('aLayerShift')) })
    this.near = PropArena.over(this.meshes, max, 'trees-near')
    this.far = PropArena.over(photos.cards.meshes, max * 2, 'trees-far') // ids 0..max-1 the trees' own cards, then the clumps'
    for (let i = 0; i < max; i++) this.near.addInstance(0)
    for (let i = 0; i < max * 2; i++) this.far.addInstance(0)
    this.group = new THREE.Group()
    this.group.add(...this.meshes.meshes)
    this.trees = []
    this.clumps = []
    /** Multiplies every tree's swap distance: 0 draws only cards, Infinity only meshes. */
    this.reach = 1
    this.clumping = true
  }

  /** Replaces the wood: `trees` each `{ id, biome, x, y, z, yaw, scale, moss }`, `moss` an index into MOSS_STATES. */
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
      return { x: t.x, y: t.y, z: t.z, v, swap: swapDistance(this.list[v].crown * t.scale), far: true, since: REST, clumped: false }
    })
    this.clumps = groupTrees(trees.map((t) => ({ x: t.x, z: t.z, clumps: !!CLUMPED[t.biome]?.includes(t.id) }))).map((g, k) => {
      const of = g.members.map((m) => trees[m]), id = this.max + k, count = (t) => of.filter((o) => o.id === t.id).length
      const lead = of.reduce((a, b) => (count(b) > count(a) ? b : a))
      this.far.setLayerShiftAt(id, this.photos.clump(lead.biome, lead.id))
      place(this.far, id, { x: g.x, y: of.reduce((s, t) => s + t.y, 0) / of.length, z: g.z, yaw: 0, scale: of.reduce((s, t) => s + t.scale / mid(t.id), 0) / of.length })
      return { ...g, id, on: false, since: REST }
    })
    this.trees.forEach((_, i) => this.#show(this.far, i, true))
    this.fresh = true
  }

  #show(arena, i, on) { setPropSolidAt(arena, i); arena.setVisibleAt(i, on) }

  /** Starts one half of a dissolve, or makes the cut when `now` is null. */
  #turn(arena, i, on, now) {
    if (now === null) return this.#show(arena, i, on)
    arena.setVisibleAt(i, true)
    setPropFadeTimerAt(arena, i, now, on)
  }

  #tier(i, dissolving) { const { v } = this.trees[i]; this.near.setGeometryIdAt(i, dissolving ? v + this.list.length : v) }

  /** Once a frame, after setPropClock: swaps whatever crossed its distance from `head`. */
  update(head) {
    const now = getPropClock(), start = dissolvesOn() && !this.fresh ? now : null
    this.fresh = false
    const over = (since) => { const age = now - since; return age < 0 || age > PROP_FADE_SECONDS }
    for (const c of this.clumps) {
      if (c.since !== REST) {
        if (!over(c.since)) continue
        c.since = REST
        this.#show(this.far, c.id, c.on)
        for (const m of c.members) this.#show(this.far, m, !c.on)
        if (!c.on) for (const m of c.members) this.trees[m].clumped = false
      }
      const on = this.clumping && isFar(Math.hypot(c.x - head.x, c.z - head.z), CLUMP_M, c.on)
      // A group gathers only once each member stands as its own card.
      if (on === c.on || (on && c.members.some((m) => !this.trees[m].far || this.trees[m].since !== REST))) continue
      c.on = on
      this.#turn(this.far, c.id, on, start)
      for (const m of c.members) this.#turn(this.far, m, !on, start)
      if (on || start !== null) for (const m of c.members) this.trees[m].clumped = true
      else for (const m of c.members) this.trees[m].clumped = false
      if (start !== null) c.since = start
    }
    this.trees.forEach((t, i) => {
      if (t.clumped) return
      if (t.since !== REST) {
        if (!over(t.since)) return
        t.since = REST
        this.#tier(i, false)
        this.#show(this.near, i, !t.far)
        this.#show(this.far, i, t.far)
      }
      const far = this.reach !== Infinity && isFar(Math.hypot(t.x - head.x, t.z - head.z), t.swap * this.reach, t.far)
      if (far === t.far) return
      t.far = far
      this.#tier(i, start !== null)
      this.#turn(this.near, i, !far, start)
      this.#turn(this.far, i, far, start)
      if (start !== null) t.since = start
    })
  }

  /** What stands on screen or behind her now, by kind. */
  get stats() {
    const lone = this.trees.filter((t) => !t.clumped)
    return { trees: this.trees.length, meshes: lone.filter((t) => !t.far).length, cards: lone.filter((t) => t.far).length, clumps: this.clumps.filter((c) => c.on).length, dissolving: this.trees.filter((t) => t.since !== REST).length }
  }

  dispose() {
    this.far.dispose()
    this.meshes.dispose()
    this.group.removeFromParent()
  }
}
