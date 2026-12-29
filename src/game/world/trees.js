// The trees Topher picked (props/nature.js BIOME_TREES), drawn: each its full mesh near her and a 2-triangle card past `swapDistance`, neighbours one clump card farther off, and past THIN_FROM fewer and fewer of either, every swap dissolved. Design: design/pocket/flora/ragged-trees.md "What the game draws".
import THREE from '../../three-instance.js'
import { PROP_FADE_SECONDS, createPropMaterial, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { loadFloraBank } from '../../props/flora-bank.js'
import { BIOME_TREES, TREE_SCALE, buildNature } from '../../props/nature.js'
import { MOSS_STATES } from '../../props/ragged/moss.js'
import { clumpStems, photoClump, photoViews } from '../../props/tree-photo.js'
import { TEX_SIZE, buildTextureArray, loadImageLayers } from '../../textures.js'
import { PropArena, PropMeshes } from '../../v2/render/prop-arena.js'
import { CARD_TILT } from './foliage-art.js'
import { CLUMP_COUNT, REACHES, THIN, cullDistance, groupTrees, isFar, metres, rankAt, swapDistance, woodOf } from './tree-swap.js'

export const TREE_IDS = [...new Set(Object.values(BIOME_TREES).flat())]
/** The species a biome's clump pictures mix, one led by each, which is LEAD of its trees. */
const CLUMPED = Object.fromEntries(Object.keys(REACHES).map((b) => [b, BIOME_TREES[b].filter((id) => woodOf({ id, biome: b }))]))
const CLUMP_SPREAD = 0.45, LEAD = 2 // CLUMP_SPREAD: how far a clump's trees stand from its middle, in their crowns' mean width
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

/** Photographs every tree and clump into `cards`, the one shared pool (card-pool.js), three pictures each (tree-photo.js): `{ cards, picture(id, moss), clump(biome, lead) }`. A load-time hitch, once. */
export function photographTrees(renderer, { atlas, species }, cards) {
  const singles = new Map(), clumps = new Map()
  const add = (views) => {
    const first = cards.addViews(views.map((v) => v.box), CARD_TILT)
    views.forEach((v, k) => cards.setPixels(first + k, v.pixels))
    return first
  }
  for (const s of species.values()) singles.set(s.id, (s.moss ? MOSS_STATES : MOSS_STATES.slice(0, 1)).map(({ hide }) => add(photoViews(renderer, atlas, s.id, s.geometry, hide))))
  for (const [biome, ids] of Object.entries(CLUMPED)) ids.forEach((lead, n) => {
    const others = ids.length > 1 ? ids.filter((id) => id !== lead) : ids, mix = Array.from({ length: CLUMP_COUNT }, (_, k) => (k % 2 === 0 && k / 2 < LEAD ? lead : others[(k >> 1) % others.length]))
    clumps.set(`${biome} ${lead}`, add(photoClump(renderer, atlas, clumpStems(mix, (CLUMP_SPREAD * mix.reduce((s, id) => s + species.get(id).crown * mid(id), 0)) / mix.length, mid, 2000 + n).map((t) => ({ ...t, geometry: species.get(t.id).geometry })))))
  })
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
  /** Up to `max` trees over `art` (loadTreeArt) and `photos` (photographTrees), at most `near` of one species as meshes at once; shown by adding `group` to a scene. */
  constructor(art, photos, max, { lighting = null, near = max } = {}) {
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
      return { x: t.x, y: t.y, z: t.z, v, swap: swapDistance(this.list[v].crown * t.scale), cull: cullDistance(rankAt(t.x, t.z), THIN.tree), far: true, gone: true, since: REST, clumped: false }
    })
    this.clumps = groupTrees(trees.map((t) => ({ x: t.x, z: t.z, wood: woodOf(t) })), REACHES).map((g, k) => {
      const of = g.members.map((m) => trees[m]), id = this.max + k, count = (t) => of.filter((o) => o.id === t.id).length
      const lead = of.reduce((a, b) => (count(b) > count(a) ? b : a))
      this.far.setLayerShiftAt(id, this.photos.clump(lead.biome, lead.id))
      const y = of.reduce((s, t) => s + t.y, 0) / of.length
      place(this.far, id, { x: g.x, y, z: g.z, yaw: of[0].yaw, scale: of.reduce((s, t) => s + t.scale / mid(t.id), 0) / of.length })
      return { ...g, y, id, cull: cullDistance(rankAt(g.x, g.z), THIN.clump), on: false, gone: false, since: REST }
    })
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
    const off = (o) => metres(o, head), carded = (t) => t.far && !t.gone
    for (const c of this.clumps) {
      if (c.since !== REST) {
        if (!over(c.since)) continue
        c.since = REST
        this.#show(this.far, c.id, c.on && !c.gone)
        for (const m of c.members) {
          this.#show(this.far, m, !c.on && carded(this.trees[m]))
          this.trees[m].clumped = c.on
        }
      }
      const d = off(c), on = this.clumping && isFar(d - c.r, c.at, c.on), gone = isFar(d, c.cull, c.gone), was = c.on && !c.gone, is = on && !gone
      if (on === c.on && gone === c.gone) continue
      // A group gathers only once each member stands as its own card.
      if (on && !c.on && c.members.some((m) => !this.trees[m].far || this.trees[m].since !== REST)) continue
      if (was !== is) this.#turn(this.far, c.id, is, start)
      if (on !== c.on) for (const m of c.members) {
        const t = this.trees[m]
        if (!on) t.gone = isFar(off(t), t.cull, false)
        if (carded(t)) this.#turn(this.far, m, !on, start)
        t.clumped = on || start !== null
      }
      c.on = on
      c.gone = gone
      if (start !== null) c.since = start
    }
    this.trees.forEach((t, i) => {
      if (t.clumped) return
      if (t.since !== REST) {
        if (!over(t.since)) return
        t.since = REST
        this.#tier(i, false)
        this.#show(this.near, i, !t.far)
        this.#show(this.far, i, carded(t))
      }
      const d = off(t), far = this.reach !== Infinity && isFar(d, t.swap * this.reach, t.far), gone = far && isFar(d, t.cull, t.gone)
      if (far === t.far && gone === t.gone) return
      const wasCard = carded(t), wasFar = t.far
      t.far = far
      t.gone = gone
      if (far !== wasFar) {
        this.#tier(i, start !== null)
        this.#turn(this.near, i, !far, start)
      }
      if (carded(t) !== wasCard) this.#turn(this.far, i, !wasCard, start)
      if (start !== null) t.since = start
    })
  }

  /** What is drawn now, before her or behind, by kind; `trees` is how many stand. */
  get stats() {
    const lone = this.trees.filter((t) => !t.clumped)
    return { trees: this.trees.length, meshes: lone.filter((t) => !t.far).length, cards: lone.filter((t) => t.far && !t.gone).length, clumps: this.clumps.filter((c) => c.on && !c.gone).length, dissolving: this.trees.filter((t) => t.since !== REST).length }
  }

  dispose() {
    this.far.dispose()
    this.meshes.dispose()
    this.group.removeFromParent()
  }
}
