// The opening wreck drawn (layers/wrecks.js lays it): each kit piece and the cargo's town props as an InstancedMesh per piece kind and mesh tier, on the generated props' material and ladder (gen-props.js PROP_STEPS), the coarse tier holding where a town prop would turn to a card. A handful of pieces in one cove, so a tier change pops rather than dithering.

import THREE from '../../three-instance.js'
import { WRECK_KIT, layoutOpeningWreck } from '../layers/wrecks.js'
import { LOD_DEG, distAt, ladderTier } from './critters.js'
import { PROP_STEPS, createGenPropMaterial, propCull } from './gen-props.js'
import { TOWN_PROPS, loadLadder } from './town-props.js'

// The share of a piece's box the walker meets, as town-props.js's HIT.
const HIT = 0.7
// Metres a rolled hull settles into the shingle.
const SINK = 0.6
const CELL = 8
const RUNGS = 2

const spec = (id) => WRECK_KIT[id] ?? TOWN_PROPS[id]

// Geometries moved to rest on y = 0, centred in x, z, every tier by the fine one's box so they stay registered; as { geometries, maps, foot }.
function settle(geometries, maps) {
  geometries[0].computeBoundingBox()
  const b = geometries[0].boundingBox
  const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2
  for (const g of geometries) {
    g.translate(-cx, -b.min.y, -cz)
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
  const box = geometries[0].boundingBox
  return { geometries, maps, foot: { hx: box.max.x, hz: box.max.z, h: box.max.y } }
}

/** A piece kind's ladder with its long axis on local +x, as the layout lays it. */
async function loadPiece(id) {
  const { geometries, maps } = await loadLadder(id, spec(id))
  const b = geometries[0].boundingBox
  if (b.max.z - b.min.z > b.max.x - b.min.x) for (const g of geometries) g.rotateY(Math.PI / 2)
  return settle(geometries, maps)
}

/** `piece` rolled `roll` radians about its long axis, on its own geometries and the same maps. */
const rolled = (piece, roll) => settle(piece.geometries.map((g) => g.clone().rotateX(roll)), piece.maps)

export class Wrecks {
  /** The opening wreck round `spawn` (the plan's opening cove), seated on `field.heightAt` with `layers`' water telling the tideline. */
  static async create(scene, { spawn, field, layers }) {
    const wet = (x, z) => {
      const level = layers.waterLevelAt(x, z)
      return level !== null && field.heightAt(x, z) < level + 0.3
    }
    // The layout needs every kind's half extents; a kind's roll only turns it, so the unrolled ladder's footprint serves.
    const ids = [...new Set([...Object.keys(WRECK_KIT), 'crate', 'barrel', 'rope-coil', 'grain-sack'])]
    const flat = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadPiece(id)])))
    const layout = layoutOpeningWreck(spawn, { half: Object.fromEntries(ids.map((id) => [id, flat[id].foot])), wet })
    const kinds = new Map()
    for (const p of layout.pieces) {
      const key = `${p.id}@${p.roll}`
      if (!kinds.has(key)) kinds.set(key, { id: p.id, roll: p.roll, pieces: [] })
      kinds.get(key).pieces.push(p)
    }
    for (const k of kinds.values()) k.ladder = k.roll === 0 ? flat[k.id] : rolled(flat[k.id], k.roll)
    return new Wrecks(scene, { field, layout, kinds: [...kinds.values()] })
  }

  constructor(scene, { field, layout, kinds }) {
    this.anchors = layout.anchors
    this.group = new THREE.Group()
    this.group.name = 'wrecks'
    this.materials = []
    this.meshes = []
    this.grid = new Map()
    this._span = new Float64Array(2)
    // Every placed piece: { id, x, y, z, yaw, loot, kind, size, tier }, `tier` -1 while culled.
    this.pieces = []
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3()
    kinds.forEach((k, v) => {
      const { hx, hz, h } = k.ladder.foot
      const tiers = [0, 1].map((t) => {
        const g = k.ladder.geometries[t]
        g.setAttribute('aPropFade', new THREE.InstancedBufferAttribute(new Float32Array(k.pieces.length).fill(1), 1))
        const mat = createGenPropMaterial()
        mat.map = k.ladder.maps[t]
        this.materials.push(mat)
        const mesh = new THREE.InstancedMesh(g, mat, k.pieces.length)
        mesh.name = `wreck-${k.id}-t${t}`
        mesh.count = 0
        mesh.frustumCulled = false
        this.group.add(mesh)
        return mesh
      })
      this.meshes.push(tiers)
      for (const p of k.pieces) {
        // On the lowest ground under its box, a rolled hull settled into it.
        const c = Math.cos(p.yaw), s = -Math.sin(p.yaw)
        let y = Infinity
        for (const [u, w] of [[0, 0], [-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) y = Math.min(y, field.heightAt(p.x + c * u - s * w, p.z + s * u + c * w))
        if (p.roll !== 0) y -= SINK
        const piece = { id: p.id, x: p.x, y, z: p.z, yaw: p.yaw, loot: p.loot, kind: v, size: spec(p.id).size, tier: -1, matrix: m.compose(at.set(p.x, y, p.z), q.setFromAxisAngle(up, p.yaw), one).clone() }
        this.pieces.push(piece)
        this._solid({ x: p.x, z: p.z, c: Math.cos(p.yaw), s: Math.sin(p.yaw), hx: hx * HIT, hz: hz * HIT, y0: y, y1: y + h })
      }
    })
    scene.add(this.group)
  }

  _solid(w) {
    const r = Math.hypot(w.hx, w.hz)
    for (let gx = Math.floor((w.x - r) / CELL); gx <= Math.floor((w.x + r) / CELL); gx++) {
      for (let gz = Math.floor((w.z - r) / CELL); gz <= Math.floor((w.z + r) / CELL); gz++) {
        const key = `${gx},${gz}`
        if (!this.grid.has(key)) this.grid.set(key, [])
        this.grid.get(key).push(w)
      }
    }
  }

  /** The salvage pieces (layers/wrecks.js LOOT) as { id, x, y, z }. */
  get loot() {
    return this.pieces.filter((p) => p.loot).map(({ id, x, y, z }) => ({ id, x, y, z }))
  }

  get stats() {
    return { pieces: this.pieces.length, drawn: this.pieces.filter((p) => p.tier >= 0).length, calls: this.meshes.flat().filter((m) => m.count > 0).length }
  }

  setShown(on) {
    this.group.visible = on
  }

  // Stone to the walker (walk.js addStone), as town-props.js's.
  columnAt(x, z, _minSize, out) {
    const list = this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)
    if (list === undefined) return 0
    const cap = out.length >> 1
    let n = 0
    for (const w of list) {
      if (n >= cap) break
      const dx = x - w.x, dz = z - w.z
      if (Math.abs(dx * w.c - dz * w.s) > w.hx || Math.abs(dx * w.s + dz * w.c) > w.hz) continue
      out[n * 2] = w.y0
      out[n * 2 + 1] = w.y1
      n++
    }
    return n
  }

  blockTopAt(x, z) {
    const n = this.columnAt(x, z, 0, this._span)
    return n ? this._span[1] : -Infinity
  }

  /** Each piece to its tier by distance from (x, z), the coarse one out to propCull. Every frame; rewrites only the kinds whose tiers moved. */
  update(x, z) {
    let dirty = null
    for (const p of this.pieces) {
      const d = Math.hypot(p.x - x, p.z - z)
      let tier = d > propCull(p.size) ? -1 : Math.min(ladderTier(distAt(p.size, LOD_DEG), PROP_STEPS, RUNGS, d, p.tier), RUNGS - 1)
      if (tier === p.tier) continue
      p.tier = tier
      ;(dirty ??= new Set()).add(p.kind)
    }
    if (dirty === null) return
    for (const v of dirty) {
      const tiers = this.meshes[v]
      for (const mesh of tiers) mesh.count = 0
      for (const p of this.pieces) {
        if (p.kind !== v || p.tier < 0) continue
        const mesh = tiers[p.tier]
        mesh.setMatrixAt(mesh.count++, p.matrix)
      }
      for (const mesh of tiers) mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const tiers of this.meshes) for (const mesh of tiers) mesh.geometry.dispose()
    for (const map of new Set(this.materials.map((mat) => mat.map))) map.dispose()
    for (const mat of this.materials) mat.dispose()
  }
}
