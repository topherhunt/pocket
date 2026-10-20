// The towns' props (design/pocket/props/list.md): the shipped remesh ladders
// (tools/props/gen/ship.mjs) set by the doors, round the clearing and beside
// the hitching rails of every layers/towns.js town, as one InstancedMesh per
// prop per drawn tier. `townPropSlots` reads the spots off today's layout and
// stands in for the slot list layoutTown will carry (list.md Placement).
//
// Each prop is stone to the walker (v2/walk.js addStone): a box of HIT times
// its footprint from the ground to its top, so she squeezes past a corner but
// not through the middle, and steps up onto anything under WALK.reach.
// The ladder pops between its two drawn tiers; there is no card past them.

import THREE from '../../three-instance.js'
import { boxesOverlap, TOWN } from '../layers/towns.js'
import { loadCritterGlb } from './critters.js'
import { createGenPropMaterial, ladderGeometries, propCull, propReach } from './gen-props.js'
import { TOWN_BANDS } from './towns.js'

// Each prop's longest side in metres (list.md Size) and how many tiers shipped: a remesh drops a tier no seal holds.
export const TOWN_PROPS = {
  barrel: { size: 0.9, tiers: 3 },
  crate: { size: 0.7, tiers: 3 },
  'grain-sack': { size: 0.8, tiers: 3 },
  bucket: { size: 0.4, tiers: 3 },
  basket: { size: 0.5, tiers: 3 },
  'clay-jar': { size: 0.8, tiers: 3 },
  handcart: { size: 2.4, tiers: 3 },
  trough: { size: 1.8, tiers: 3 },
  bench: { size: 1.6, tiers: 3 },
  'lantern-post': { size: 2.6, tiers: 3 },
  'forest-well': { size: 2.5, tiers: 2 },
  'forest-stall': { size: 3.0, tiers: 3 },
}
const CLUTTER = ['barrel', 'crate', 'grain-sack', 'bucket', 'basket', 'clay-jar']
// The market ring outside the clearing's road, centre to slot: [nearest, farthest] metres.
const MARKET = [7, 13]
// towns.js's own SWELL_MIN, unexported: a way's drawn half-width over its nominal one at its narrowest.
const SWELL_MIN = 0.8
// A walker solid's half extents over the prop's drawn ones.
const HIT = 0.65
// Metres per side of the solids' lookup grid.
const CELL = 8

function hash(...ns) {
  let h = 2166136261
  for (const n of ns) h = Math.imul(h ^ Math.round(n * 100), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

function segDist(ax, az, bx, bz, x, z) {
  const ex = bx - ax, ez = bz - az
  const len2 = ex * ex + ez * ez
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / len2)) : 0
  return Math.hypot(x - ax - ex * t, z - az - ez * t)
}

/**
 * A town's props as [{ id, x, y, z, yaw }]. `foot[id]` is the prop's half
 * extents { hx, hz } in metres; `ground(x, z)` the live surface; `wet(x, z, h)`
 * the towns' own water test. A spot is taken only clear of every building,
 * work, rail, way and prop already set, on dry ground that falls little across it.
 */
export function townPropSlots(town, { foot, ground, wet }) {
  const rand = hash(town.x, town.z, 4049)
  const taken = []
  const solids = [...town.buildings, ...town.works, ...town.posts].map((o) => o.box)
  const ways = [
    ...town.roads.map((pts) => ({ pts, half: TOWN.road.width / 2 / SWELL_MIN })),
    ...town.paths.map((p) => ({ pts: p.pts, half: TOWN.path.width / 2 / SWELL_MIN })),
  ]
  const out = []
  // `own` is a building whose box the spot may stand in: a doorstep sits on the box's porch margin.
  const tryPut = (id, x, z, yaw, own = null) => {
    const { hx, hz } = foot[id]
    const box = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz }
    const r = Math.hypot(hx, hz)
    if (Math.hypot(x - town.x, z - town.z) < TOWN.clearing.r + r) return false
    if (solids.some((b) => b !== own && boxesOverlap(box, b, 0.3))) return false
    if (taken.some((b) => boxesOverlap(box, b, 0.1))) return false
    for (const { pts, half } of ways) {
      for (let k = 1; k < pts.length; k++) if (segDist(pts[k - 1][0], pts[k - 1][2], pts[k][0], pts[k][2], x, z) < half + r + 0.2) return false
    }
    const hs = [[0, 0], [hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]].map(([lx, lz]) => {
      const wx = x + lx * box.c + lz * box.s, wz = z - lx * box.s + lz * box.c
      const h = ground(wx, wz)
      return wet(wx, wz, h) ? NaN : h
    })
    if (hs.some(Number.isNaN) || Math.max(...hs) - Math.min(...hs) > 0.35) return false
    taken.push(box)
    out.push({ id, x, y: Math.min(...hs), z, yaw })
    return true
  }

  // Doorsteps: a little cluster against the front wall to one side of the door, both sides at an inn.
  for (const b of town.buildings) {
    const d = b.plan.door
    const { porch, steps } = b.plan
    const hw = Math.max(d.width, porch ? porch.width : 0, steps ? steps.width : 0) / 2
    const front = b.plan.masses.reduce((z, m) => Math.max(z, m.cz + m.d / 2), -Infinity)
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw)
    const at = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c]
    const sides = b.kind === 'inn' ? [1, -1] : [rand() < 0.5 ? 1 : -1]
    for (const side of sides) {
      let lx = d.x + side * (hw + 0.4)
      const n = b.kind === 'inn' ? 3 : 1 + Math.floor(rand() * 3)
      for (let k = 0; k < n; k++) {
        const id = b.kind === 'inn' && k < 2 ? 'barrel' : CLUTTER[Math.floor(rand() * CLUTTER.length)]
        const { hx, hz } = foot[id]
        const yaw = b.yaw + (rand() - 0.5) * 1.2
        const half = Math.max(hx, hz)
        const [x, z] = at(lx + side * half, front + half + 0.1)
        if (tryPut(id, x, z, yaw, b.box)) lx += side * (2 * half + 0.1)
      }
    }
    if (b.kind !== 'hut' && rand() < 0.5) {
      const side = -sides[0]
      const { hx } = foot.bench
      const [x, z] = at(d.x + side * (hw + 0.5 + hx), front + foot.bench.hz + 0.15)
      tryPut('bench', x, z, b.yaw, b.box)
    }
  }

  // The market: a well, a stall or two, benches and lantern posts round the clearing, each facing the hearth.
  const market = [['forest-well', 1], ['forest-stall', 1 + (town.buildings.length > 12 ? 1 : 0)], ['lantern-post', 3], ['bench', 2], ['handcart', 1]]
  for (const [id, n] of market) {
    let placed = 0
    for (let tries = 0; tries < 40 && placed < n; tries++) {
      const a = rand() * Math.PI * 2
      const r = MARKET[0] + foot[id].hz + rand() * (MARKET[1] - MARKET[0])
      const x = town.x + Math.cos(a) * r, z = town.z + Math.sin(a) * r
      // Local +z toward the centre.
      if (tryPut(id, x, z, Math.atan2(town.x - x, town.z - z))) placed++
    }
  }

  // A trough at one end of each hitching rail, along it.
  for (const p of town.posts) {
    const [[ax, az], [bx, bz]] = p.rail
    const len = Math.hypot(bx - ax, bz - az)
    const ux = (bx - ax) / len, uz = (bz - az) / len
    const reach = foot.trough.hx + 0.6
    // Local +x along the rail.
    const yaw = Math.atan2(-uz, ux)
    tryPut('trough', bx + ux * reach, bz + uz * reach, yaw) || tryPut('trough', ax - ux * reach, az - uz * reach, yaw)
  }
  return out
}

/** One prop's drawn ladder: its finest tier and its coarsest, each on its own map, scaled so the longest side is `size`. */
async function loadLadder(id, { size, tiers }) {
  const url = (k) => `gen-props/${id}-lod${k}.glb`
  const fine = await loadCritterGlb(url(1))
  const coarse = await loadCritterGlb(url(tiers), { origin: fine.origin })
  const geometries = ladderGeometries([fine, coarse])
  const b = geometries[0].boundingBox
  const scale = size / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z)
  for (const g of geometries) {
    g.scale(scale, scale, scale)
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
  const box = geometries[0].boundingBox
  return {
    geometries,
    maps: [fine.map, coarse.map],
    // The slot box is centred on the origin, which loadCritterGlb set at the box centre.
    foot: { hx: Math.max(-box.min.x, box.max.x), hz: Math.max(-box.min.z, box.max.z), h: box.max.y },
  }
}

export class TownProps {
  /** `towns` is planTowns' list, `field.heightAt` the live ground, `layers` the authored layers (water and rivers). */
  static async create(scene, { towns, field, layers }) {
    const ids = Object.keys(TOWN_PROPS)
    const ladders = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadLadder(id, TOWN_PROPS[id])])))
    return new TownProps(scene, { towns, field, layers, ladders })
  }

  constructor(scene, { towns, field, layers, ladders }) {
    const foot = Object.fromEntries(Object.entries(ladders).map(([id, l]) => [id, l.foot]))
    const ground = (x, z) => field.heightAt(x, z)
    const wet = (x, z, h) => {
      const level = layers.waterLevelAt(x, z)
      if (level !== null && h < level + 1.5) return true
      const river = layers.paths.nearest(x, z, 'river')
      return river !== null && river.dist < river.halfWidth * 3 + 4
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1)
    this.towns = towns.map((t) => ({
      x: t.x, z: t.z, radius: t.radius,
      slots: townPropSlots(t, { foot, ground, wet }).map((s) => ({
        ...s,
        matrix: m.compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), one).clone(),
      })),
    }))
    this.grid = new Map()
    for (const t of this.towns) for (const s of t.slots) {
      const { hx, hz, h } = foot[s.id]
      const solid = { x: s.x, z: s.z, c: Math.cos(s.yaw), s: Math.sin(s.yaw), hx: hx * HIT, hz: hz * HIT, y0: s.y, y1: s.y + h }
      const r = Math.hypot(solid.hx, solid.hz)
      for (let gx = Math.floor((s.x - r) / CELL); gx <= Math.floor((s.x + r) / CELL); gx++) {
        for (let gz = Math.floor((s.z - r) / CELL); gz <= Math.floor((s.z + r) / CELL); gz++) {
          const key = `${gx},${gz}`
          if (!this.grid.has(key)) this.grid.set(key, [])
          this.grid.get(key).push(solid)
        }
      }
    }
    this._span = new Float64Array(2)
    const counts = {}
    for (const t of this.towns) for (const s of t.slots) counts[s.id] = (counts[s.id] ?? 0) + 1
    this.group = new THREE.Group()
    this.group.name = 'town-props'
    this.kinds = {}
    for (const [id, l] of Object.entries(ladders)) {
      // A town's worth at most can be near at once; every town's is the safe cap.
      const cap = Math.max(1, counts[id] ?? 0)
      const size = TOWN_PROPS[id].size
      const meshes = l.geometries.map((g, k) => {
        const material = createGenPropMaterial()
        material.map = l.maps[k]
        const mesh = new THREE.InstancedMesh(g, material, cap)
        g.setAttribute('aPropFade', new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1))
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.name = `town-prop-${id}-${k === 0 ? 'fine' : 'coarse'}`
        this.group.add(mesh)
        return mesh
      })
      this.kinds[id] = { meshes, near: Math.max(propReach(size, 1), 12), cull: Math.min(propCull(size), TOWN_BANDS.mid) }
    }
    scene.add(this.group)
    this.last = null
  }

  get stats() {
    let slots = 0, drawn = 0
    for (const t of this.towns) slots += t.slots.length
    for (const k of Object.values(this.kinds)) for (const mesh of k.meshes) drawn += mesh.count
    return { slots, drawn }
  }

  setShown(on) {
    this.group.visible = on
  }

  // Stone to the walker (walk.js addStone): every prop solid over (x, z) as [bottom, top] into out. Small props count too: a bucket is a step, not clutter.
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

  /** Re-seats the instances when the head has moved a metre since the last time. */
  update(x, z) {
    if (this.last && Math.hypot(x - this.last[0], z - this.last[1]) < 1) return
    this.last = [x, z]
    for (const k of Object.values(this.kinds)) for (const mesh of k.meshes) mesh.count = 0
    for (const t of this.towns) {
      if (Math.hypot(t.x - x, t.z - z) > t.radius + TOWN_BANDS.mid) continue
      for (const s of t.slots) {
        const kind = this.kinds[s.id]
        const d = Math.hypot(s.x - x, s.z - z)
        if (d > kind.cull) continue
        const mesh = kind.meshes[d < kind.near ? 0 : 1]
        mesh.setMatrixAt(mesh.count++, s.matrix)
      }
    }
    for (const k of Object.values(this.kinds)) for (const mesh of k.meshes) mesh.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.group.removeFromParent()
    for (const k of Object.values(this.kinds)) for (const mesh of k.meshes) {
      mesh.geometry.dispose()
      mesh.material.map.dispose()
      mesh.material.dispose()
      mesh.dispose()
    }
  }
}
