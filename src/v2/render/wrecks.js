// The island's wrecks drawn (layers/wrecks.js lays them): the opening wreck and every sited one, each kit piece and the cargo's town props as an InstancedMesh per piece kind and mesh tier, on the generated props' material and ladder (gen-props.js PROP_STEPS), the coarse tier holding where a town prop would turn to a card. A tier change pops rather than dithering.

import THREE from '../../three-instance.js'
import { WRECK_KIT, SalvageLedger, layoutOpeningWreck, layoutWreck } from '../layers/wrecks.js'
import { LOD_DEG, distAt, ladderTier } from './critters.js'
import { PROP_STEPS, createGenPropMaterial, propCull } from './gen-props.js'
import { TOWN_PROPS, loadLadder } from './town-props.js'

// The share of a piece's box the walker meets, as town-props.js's HIT.
const HIT = 0.7
const CELL = 8
const RUNGS = 2
// Metres within which a wreck is seated again on the ground as it stands: a far one is seated on the base pitch the far terrain is drawn at, and the pager has the fine tiles in long before this.
const SEAT = 200
// Metres from a loot piece's centre the hand reaches it.
const REACH = 2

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
  /** The opening wreck round `spawn` (the plan's opening cove) and the plan's `sites` (siteWrecks), seated on `field.heightAt` with `layers`' water telling the opening's tideline. */
  static async create(scene, { spawn, sites, field, layers }) {
    const wet = (x, z) => {
      const level = layers.waterLevelAt(x, z)
      return level !== null && field.heightAt(x, z) < level + 0.3
    }
    const surface = (x, z) => field.heightAt(x, z)
    // The layouts need every kind's half extents; a kind's roll only turns it, so the unrolled ladder's footprint serves.
    const ids = [...new Set([...Object.keys(WRECK_KIT), 'crate', 'barrel', 'rope-coil', 'grain-sack'])]
    const flat = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadPiece(id)])))
    const half = Object.fromEntries(ids.map((id) => [id, flat[id].foot]))
    const opening = layoutOpeningWreck(spawn, { half, wet })
    const wrecks = [{ id: 'opening', x: spawn.x, z: spawn.z, pieces: opening.pieces }, ...sites.map((s) => ({ id: s.id, x: s.x, z: s.z, pieces: layoutWreck(s, { half, surface }).pieces }))]
    const kinds = new Map()
    for (const w of wrecks) for (const p of w.pieces) {
      const key = `${p.id}@${p.roll}`
      if (!kinds.has(key)) kinds.set(key, { id: p.id, roll: p.roll, count: 0 })
      kinds.get(key).count++
    }
    for (const k of kinds.values()) k.ladder = k.roll === 0 ? flat[k.id] : rolled(flat[k.id], k.roll)
    return new Wrecks(scene, { field, wrecks, kinds, anchors: opening.anchors })
  }

  constructor(scene, { field, wrecks, kinds, anchors }) {
    this.anchors = anchors
    this.field = field
    this.ledger = new SalvageLedger()
    this.group = new THREE.Group()
    this.group.name = 'wrecks'
    this.materials = []
    this.meshes = []
    this.grid = new Map()
    this._span = new Float64Array(2)
    const index = new Map()
    const list = [...kinds.values()]
    for (const k of list) {
      index.set(`${k.id}@${k.roll}`, this.meshes.length)
      this.meshes.push([0, 1].map((t) => {
        const g = k.ladder.geometries[t]
        g.setAttribute('aPropFade', new THREE.InstancedBufferAttribute(new Float32Array(k.count).fill(1), 1))
        const mat = createGenPropMaterial()
        mat.map = k.ladder.maps[t]
        this.materials.push(mat)
        const mesh = new THREE.InstancedMesh(g, mat, k.count)
        mesh.name = `wreck-${k.id}-t${t}`
        mesh.count = 0
        mesh.frustumCulled = false
        this.group.add(mesh)
        return mesh
      }))
    }
    // Every wreck: { id, x, z, reach, cull, near, shown, pieces }, `near` once seated on the ground as it stands within SEAT. Every piece: { id, x, y, z, yaw, roll, sink, loot, k, kind, size, foot, tier, matrix, solid }, `k` its index among its wreck's loot and `tier` -1 while culled.
    this.wrecks = wrecks.map((w) => {
      let loot = 0
      const pieces = w.pieces.map((p) => {
        const kind = index.get(`${p.id}@${p.roll}`)
        const foot = list[kind].ladder.foot
        const piece = { ...p, y: 0, k: p.loot ? loot++ : -1, kind, size: spec(p.id).size, foot, tier: -1, matrix: new THREE.Matrix4() }
        piece.solid = { x: p.x, z: p.z, c: Math.cos(p.yaw), s: Math.sin(p.yaw), hx: foot.hx * HIT, hz: foot.hz * HIT, y0: 0, y1: 0 }
        this._solid(piece.solid)
        return piece
      })
      const reach = Math.max(...pieces.map((p) => Math.hypot(p.x - w.x, p.z - w.z) + p.r))
      const wreck = { id: w.id, x: w.x, z: w.z, reach, cull: Math.max(...pieces.map((p) => propCull(p.size))), near: false, shown: false, pieces }
      this._seat(wreck)
      return wreck
    })
    this.pieces = this.wrecks.flatMap((w) => w.pieces)
    scene.add(this.group)
  }

  // Each of the wreck's pieces on the lowest ground under its box, settled its `sink` into it.
  _seat(wreck) {
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3()
    for (const p of wreck.pieces) {
      const { hx, hz, h } = p.foot
      const c = Math.cos(p.yaw), s = -Math.sin(p.yaw)
      let y = Infinity
      for (const [u, w] of [[0, 0], [-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) y = Math.min(y, this.field.heightAt(p.x + c * u - s * w, p.z + s * u + c * w))
      p.y = y - p.sink
      p.matrix.compose(at.set(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), one)
      p.solid.y0 = p.y
      p.solid.y1 = p.y + h
    }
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

  /** The salvage pieces (layers/wrecks.js LOOT) as { wreck, k, id, x, y, z }. */
  get loot() {
    return this.wrecks.flatMap((w) => w.pieces.filter((p) => p.loot).map(({ k, id, x, y, z }) => ({ wreck: w.id, k, id, x, y, z })))
  }

  // The loot piece within REACH of (x, z) and its wreck, or null.
  _lootAt(x, z) {
    for (const w of this.wrecks) {
      if (Math.hypot(w.x - x, w.z - z) > w.reach + REACH) continue
      for (const p of w.pieces) if (p.loot && Math.hypot(p.x - x, p.z - z) < REACH + Math.min(p.foot.hx, p.foot.hz)) return { w, p }
    }
    return null
  }

  /** What the loot piece at (x, z) holds on in-game `day` ([{ item, n }], empty while it restocks), or null where none is in reach. */
  salvageAt(x, z, day) {
    const hit = this._lootAt(x, z)
    if (hit === null) return null
    return this.ledger.stock(hit.w.id, hit.p.k, hit.p.id, day) ?? []
  }

  /** Empties the loot piece at (x, z) on `day`, returning what it held (empty while it restocks), or null where none is in reach. */
  take(x, z, day) {
    const hit = this._lootAt(x, z)
    if (hit === null) return null
    return this.ledger.take(hit.w.id, hit.p.k, hit.p.id, day) ?? []
  }

  get stats() {
    return { wrecks: this.wrecks.length, pieces: this.pieces.length, shown: this.wrecks.filter((w) => w.shown).length, drawn: this.pieces.filter((p) => p.tier >= 0).length, calls: this.meshes.flat().filter((m) => m.count > 0).length }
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

  /** Each piece to its tier by distance from (x, z), the coarse one out to propCull, a wreck seated again as it comes within SEAT. Every frame; rewrites only the kinds whose tiers moved. */
  update(x, z) {
    let dirty = null
    for (const w of this.wrecks) {
      const d = Math.hypot(w.x - x, w.z - z)
      if (!w.near && d < SEAT) {
        w.near = true
        this._seat(w)
        for (const p of w.pieces) (dirty ??= new Set()).add(p.kind)
      }
      const shown = d - w.reach < w.cull
      if (!shown && !w.shown) continue
      w.shown = shown
      for (const p of w.pieces) {
        const e = Math.hypot(p.x - x, p.z - z)
        const tier = e > propCull(p.size) ? -1 : Math.min(ladderTier(distAt(p.size, LOD_DEG), PROP_STEPS, RUNGS, e, p.tier), RUNGS - 1)
        if (tier === p.tier) continue
        p.tier = tier
        ;(dirty ??= new Set()).add(p.kind)
      }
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
