// The world's wrecks drawn: the opening wreck (world.places.wreck) and every sited one (world.wrecks), laid by v2/layers/wrecks.js. Each kit piece and the cargo's town props are merged into one mesh per mesh tier and cut (solid, cutout) over every wreck in range, on town-props.js's material and map arrays, the ladder following gen-props.js PROP_STEPS. A tier change pops rather than dithering and re-merges the tier, at most once a frame.

import THREE from '../../three-instance.js'
import { WRECK_KIT, layoutOpeningWreck, layoutWreck } from '../../v2/layers/wrecks.js'
import { LOD_DEG, distAt, ladderTier } from '../../v2/render/critters.js'
import { createPropMaterial } from '../../material.js'
import { PROP_STEPS, propCull } from '../../v2/render/gen-props.js'
import { MAP_PX, TOWN_PROPS, loadLadder, mapArray } from '../../v2/render/town-props.js'

const RUNGS = 2
// Metres within which a wreck is seated again on the ground as it stands: a far one is seated on the base pitch the far terrain is drawn at, and the pager has the fine tiles in long before this.
const SEAT = 200

const spec = (id) => WRECK_KIT[id] ?? TOWN_PROPS[id]

// Geometries moved to rest on y = 0, centred in x, z, every tier by the fine one's box so they stay registered; as { geometries, maps, foliage, tint, foot }.
function settle(geometries, { maps, foliage, tint }) {
  geometries[0].computeBoundingBox()
  const b = geometries[0].boundingBox
  const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2
  for (const g of geometries) {
    g.translate(-cx, -b.min.y, -cz)
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
  const box = geometries[0].boundingBox
  return { geometries, maps, foliage, tint, foot: { hx: box.max.x, hz: box.max.z, h: box.max.y } }
}

/** A piece kind's ladder with its long axis on local +x, as the layout lays it. */
async function loadPiece(id) {
  const { geometries, ...rest } = await loadLadder(id, spec(id))
  const b = geometries[0].boundingBox
  if (b.max.z - b.min.z > b.max.x - b.min.x) for (const g of geometries) g.rotateY(Math.PI / 2)
  return settle(geometries, rest)
}

/** `piece` rolled `roll` radians about its long axis, on its own geometries and the same maps. */
const rolled = (piece, roll) => settle(piece.geometries.map((g) => g.clone().rotateX(roll)), piece)

export class Wrecks {
  /** The opening wreck at `opening` ({ x, z, nx, nz }, the cove) and `sites` (world.wrecks), seated on `ground.surface` with `ground.waterLevel` telling the opening's tideline. */
  static async create(scene, { opening: spawn, sites, ground }) {
    const wet = (x, z) => {
      const level = ground.waterLevel(x, z)
      return level !== null && ground.surface(x, z) < level + 0.3
    }
    const surface = (x, z) => ground.surface(x, z)
    const ids = [...new Set([...Object.keys(WRECK_KIT), 'crate', 'barrel', 'rope-coil', 'grain-sack'])]
    const flat = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadPiece(id)])))
    const half = Object.fromEntries(ids.map((id) => [id, flat[id].foot]))
    const open = layoutOpeningWreck(spawn, { half, wet })
    const wrecks = [{ id: 'opening', x: spawn.x, z: spawn.z, pieces: open.pieces }, ...sites.map((s) => ({ id: s.id, x: s.x, z: s.z, pieces: layoutWreck(s, { half, surface }).pieces }))]
    return Wrecks.assemble(scene, { ground, wrecks, flat, anchors: open.anchors })
  }

  /** Any groups of pieces ({ id, x, z, pieces: [{ id, x, z, yaw, roll, sink, r }] }) drawn the same way, the kinds being WRECK_KIT or TOWN_PROPS ids; world/town-props.js lays a town's. */
  static async groups(scene, { ground, groups }) {
    const ids = [...new Set(groups.flatMap((g) => g.pieces.map((p) => p.id)))]
    const flat = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadPiece(id)])))
    return Wrecks.assemble(scene, { ground, wrecks: groups, flat, anchors: null })
  }

  static assemble(scene, { ground, wrecks, flat, anchors }) {
    const kinds = new Map()
    for (const w of wrecks) for (const p of w.pieces) {
      const key = `${p.id}@${p.roll}`
      if (!kinds.has(key)) kinds.set(key, { id: p.id, roll: p.roll, count: 0 })
      kinds.get(key).count++
    }
    for (const k of kinds.values()) k.ladder = k.roll === 0 ? flat[k.id] : rolled(flat[k.id], k.roll)
    return new Wrecks(scene, { ground, wrecks, kinds, anchors })
  }

  constructor(scene, { ground, wrecks, kinds, anchors }) {
    this.anchors = anchors
    this.ground = ground
    this.group = new THREE.Group()
    this.group.name = 'wrecks'
    const index = new Map()
    const list = [...kinds.values()]
    // Per kind: its layer in each tier's map array, whether it is a cutout, and its tint as a vertex colour; a map shared by rolled kinds is one layer.
    const atlas = [new Map(), new Map()]
    for (const k of list) {
      index.set(`${k.id}@${k.roll}`, index.size)
      k.layer = k.ladder.maps.map((map, rung) => {
        if (!map.image) throw new Error(`Wrecks: ${k.id}'s map has no image to copy`)
        const seen = atlas[rung].get(map)
        if (seen && seen.opaque === k.ladder.foliage) throw new Error(`Wrecks: ${k.id} shares a map with a kind cut differently`)
        if (!seen) atlas[rung].set(map, { map, opaque: !k.ladder.foliage, layer: atlas[rung].size })
        return atlas[rung].get(map).layer
      })
      const c = new THREE.Color(k.ladder.tint)
      k.color = [c.r, c.g, c.b]
    }
    this.kinds = list
    this.arrays = atlas.map((m, rung) => mapArray([...m.values()], MAP_PX[rung]))
    // [tier][cut]: a solid piece is closed and culls its back faces; a cutout shows both.
    this.materials = this.arrays.map((tex) => [false, true].map((cut) => createPropMaterial(tex, { vertexColors: true, side: cut ? THREE.DoubleSide : THREE.FrontSide })))
    // [tier][cut]: the merged mesh in the scene, or null while that half is empty.
    this.meshes = [[null, null], [null, null]]
    this._dirty = false
    // Every wreck: { id, x, z, reach, cull, near, shown, pieces }, `near` once seated on the ground as it stands within SEAT. Every piece: { id, x, y, z, yaw, roll, sink, kind, size, foot, tier }, `tier` -1 while culled.
    this.wrecks = wrecks.map((w) => {
      const pieces = w.pieces.map((p) => ({ ...p, y: 0, kind: index.get(`${p.id}@${p.roll}`), size: spec(p.id).size, foot: list[index.get(`${p.id}@${p.roll}`)].ladder.foot, tier: -1 }))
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
    for (const p of wreck.pieces) {
      const { hx, hz } = p.foot
      const c = Math.cos(p.yaw), s = -Math.sin(p.yaw)
      let y = Infinity
      for (const [u, w] of [[0, 0], [-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) y = Math.min(y, this.ground.surface(p.x + c * u - s * w, p.z + s * u + c * w))
      p.y = y - p.sink
    }
  }

  get stats() {
    return { wrecks: this.wrecks.length, pieces: this.pieces.length, shown: this.wrecks.filter((w) => w.shown).length, drawn: this.pieces.filter((p) => p.tier >= 0).length, calls: this.meshes.flat().filter((m) => m !== null).length }
  }

  setShown(on) {
    this.group.visible = on
  }

  /** Each piece to its tier by distance from (x, z), the coarse one out to propCull, a wreck seated again as it comes within SEAT. Every frame; re-merges the tiers only when a piece's tier moved. */
  update(x, z) {
    for (const w of this.wrecks) {
      const d = Math.hypot(w.x - x, w.z - z)
      if (!w.near && d < SEAT) {
        w.near = true
        this._seat(w)
        this._dirty = true
      }
      const shown = d - w.reach < w.cull
      if (!shown && !w.shown) continue
      w.shown = shown
      for (const p of w.pieces) {
        const e = Math.hypot(p.x - x, p.z - z)
        const tier = e > propCull(p.size) ? -1 : Math.min(ladderTier(distAt(p.size, LOD_DEG), PROP_STEPS, RUNGS, e, p.tier), RUNGS - 1)
        if (tier === p.tier) continue
        p.tier = tier
        this._dirty = true
      }
    }
    if (this._dirty) this._merge()
  }

  // Every drawn piece as one geometry per tier and cut, in world coordinates, in createPropMaterial's attributes: the mesh's own uv as uvProj, its map's layer as texLayer, its tint as colour.
  _merge() {
    this._dirty = false
    for (let tier = 0; tier < RUNGS; tier++) {
      for (const cut of [false, true]) {
        const old = this.meshes[tier][cut ? 1 : 0]
        if (old !== null) { this.group.remove(old); old.geometry.dispose() }
        const list = this.pieces.filter((p) => p.tier === tier && this.kinds[p.kind].ladder.foliage === cut)
        if (!list.length) { this.meshes[tier][cut ? 1 : 0] = null; continue }
        let verts = 0, idx = 0
        for (const p of list) {
          const g = this.kinds[p.kind].ladder.geometries[tier]
          verts += g.getAttribute('position').count
          idx += g.index.count
        }
        const pos = new Float32Array(verts * 3), nrm = new Float32Array(verts * 3), uv = new Float32Array(verts * 2)
        const layer = new Float32Array(verts), color = new Float32Array(verts * 3)
        const ib = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)
        let v = 0, o = 0
        for (const p of list) {
          const kind = this.kinds[p.kind]
          const g = kind.ladder.geometries[tier]
          const P = g.getAttribute('position').array, N = g.getAttribute('normal').array, I = g.index.array
          const c = Math.cos(p.yaw), sn = Math.sin(p.yaw)
          const n = P.length / 3
          for (let k = 0; k < n; k++) {
            const j = k * 3, w = (v + k) * 3
            pos[w] = p.x + P[j] * c + P[j + 2] * sn
            pos[w + 1] = p.y + P[j + 1]
            pos[w + 2] = p.z - P[j] * sn + P[j + 2] * c
            nrm[w] = N[j] * c + N[j + 2] * sn
            nrm[w + 1] = N[j + 1]
            nrm[w + 2] = -N[j] * sn + N[j + 2] * c
            color.set(kind.color, w)
          }
          uv.set(g.getAttribute('uv').array, v * 2)
          layer.fill(kind.layer[tier], v, v + n)
          for (let k = 0; k < I.length; k++) ib[o + k] = I[k] + v
          v += n
          o += I.length
        }
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
        geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
        geo.setAttribute('uvProj', new THREE.BufferAttribute(uv, 2))
        geo.setAttribute('texLayer', new THREE.BufferAttribute(layer, 1))
        geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
        geo.setIndex(new THREE.BufferAttribute(ib, 1))
        geo.computeBoundingSphere()
        const mesh = new THREE.Mesh(geo, this.materials[tier][cut ? 1 : 0])
        mesh.name = `wrecks-t${tier}${cut ? '-cut' : ''}`
        this.group.add(mesh)
        this.meshes[tier][cut ? 1 : 0] = mesh
      }
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const m of this.meshes.flat()) if (m !== null) m.geometry.dispose()
    for (const pair of this.materials) for (const m of pair) m.dispose()
    for (const tex of this.arrays) tex.dispose()
  }
}
