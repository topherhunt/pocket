// The trees Topher picked (props/nature.js BIOME_TREES), drawn: each its full mesh near her and a 2-triangle card past `swapDistance`, and farther off neighbours one clump card, then those clumps one wider card, every swap dissolved. A clump card lies as the trees it stands for do: as wide, as long, turned and sloped the same way. Design: design/pocket/flora/ragged-trees.md "What the game draws".
import THREE from '../../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { loadFloraBank } from '../../props/flora-bank.js'
import { BIOME_BUSHES, BIOME_TREES, TREE_SCALE, buildNature } from '../../props/nature.js'
import { MOSS_STATES } from '../../props/ragged/moss.js'
import { clumpStems, photoClump, photoViews } from '../../props/tree-photo.js'
import { TEX_SIZE, buildTextureArray, loadImageLayers } from '../../textures.js'
import { PropArena, PropMeshes } from '../../v2/render/prop-arena.js'
import { Sweep, outlook, worth } from './far-cull.js'
import { SHAPES, WOODS, groupTrees, isFar, layPicture, metres, swapDistance, woodOf } from './tree-swap.js'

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
    /** Multiplies every tree's swap distance: 0 draws only cards, Infinity only meshes. */
    this.reach = 1
    this.clumping = true
    this.relief = relief
    /** Whether far cards are left out: only haze as thick as Aurora's covers for them. */
    this.culling = true
    this.outer = []
    this.sweep = new Sweep(0)
  }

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
      return { x: t.x, y: t.y, z: t.z, v, swap: swapDistance(this.list[v].crown * t.scale), top: t.y + this.list[v].tall * t.scale, far: true, since: REST, held: false, inner: false, gone: false }
    })
    const stems = trees.map((t) => { const { crown, tall } = this.art.species.get(t.id); return { x: t.x, y: t.y, z: t.z, r: (crown * t.scale) / 2, tall: tall * t.scale, wood: woodOf(t) } })
    this.clumps = groupTrees(stems).map((c, k) => {
      const of = c.trees.map((m) => trees[m].id), id = this.max + k, count = (a) => of.filter((b) => b === a).length, lead = of.reduce((a, b) => (count(b) > count(a) ? b : a))
      const { picture, axes: { x, y, z, at } } = layPicture(this.photos.clumps(c.level, c.wood, lead), c.trees.map((m) => stems[m]), c)
      this.far.setLayerShiftAt(id, picture.layer)
      this.far.setMatrixAt(id, _m.set(x.x, 0, z.x, at.x, x.y, y, z.y, at.y, x.z, 0, z.z, at.z, 0, 0, 0, 1))
      return { ...c, id, top: Math.max(...c.trees.map((m) => this.trees[m].top)), on: false, since: REST, held: false, inner: false, gone: false }
    })
    // Only what is in no clump, or no wider one, is ever left out: the rest is drawn too near to be.
    for (const c of this.clumps) for (const m of c.members) (m < trees.length ? this.trees[m] : this.clumps[m - trees.length]).inner = true
    this.outer = this.relief ? [...this.trees, ...this.clumps].map((o, k) => ({ o, id: k < trees.length ? k : o.id })).filter(({ o }) => !o.inner) : []
    for (const { o } of this.outer) o.outlook = outlook(o, this.relief)
    this.sweep = new Sweep(this.outer.length)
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

  /** Leaves the card `id` of `o` out, or brings it back, if it stands as one and is not dissolving. */
  #cull({ o, id }, head, now) {
    if (o.held || o.since !== REST || !(id < this.max ? o.far : o.on)) return
    const gone = this.culling && !worth(o, head, metres(o, head), o.gone)
    if (gone === o.gone) return
    o.gone = gone
    this.#turn(this.far, id, !gone, now)
    if (now !== null) o.since = now
  }

  /** Once a frame, after setPropClock: swaps whatever crossed its distance from `head`. */
  update(head) {
    const now = getPropClock(), { fresh } = this, start = dissolvesOn() && !fresh ? now : null
    this.fresh = false
    const over = (since) => { const age = now - since; return age < 0 || age > PROP_FADE_SECONDS }
    const n = this.trees.length, item = (m) => (m < n ? this.trees[m] : this.clumps[m - n]), card = (m) => (m < n ? m : this.max + m - n)
    const settled = (m) => { const o = item(m); return o.since === REST && (m < n ? o.far : o.on) }
    for (const c of this.clumps) {
      if (c.held) continue
      if (c.since !== REST) {
        if (!over(c.since)) continue
        c.since = REST
        this.#show(this.far, c.id, c.on && !c.gone)
        for (const m of c.members) {
          this.#show(this.far, card(m), !c.on)
          item(m).held = c.on
        }
      }
      const on = this.clumping && isFar(metres(c, head) - c.reach, c.at, c.on)
      // A clump gathers only once each member stands as its own card.
      if (on === c.on || (on && !c.members.every(settled))) continue
      this.#turn(this.far, c.id, on, c.gone ? null : start)
      c.gone = false
      for (const m of c.members) {
        this.#turn(this.far, card(m), !on, start)
        item(m).held = on || start !== null
      }
      c.on = on
      if (start !== null) c.since = start
    }
    this.trees.forEach((t, i) => {
      if (t.held) return
      if (t.since !== REST) {
        if (!over(t.since)) return
        t.since = REST
        this.#tier(i, false)
        this.#show(this.near, i, !t.far)
        this.#show(this.far, i, t.far && !t.gone)
      }
      const far = this.reach !== Infinity && isFar(metres(t, head), t.swap * this.reach, t.far)
      // A tree just planted shows as whichever it is.
      if (far === t.far && !fresh) return
      if (far !== t.far) this.#tier(i, start !== null)
      t.far = far
      this.#turn(this.near, i, !far, start)
      this.#turn(this.far, i, far, t.gone ? null : start)
      t.gone = false
      if (start !== null) t.since = start
    })
    this.sweep.step((k) => this.#cull(this.outer[k], head, start))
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
