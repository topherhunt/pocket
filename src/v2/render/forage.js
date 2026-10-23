import THREE from '../../three-instance.js'
import { taken, TOLERANCE_M } from '../taken.js'
import { CELL_M, periodOf, siteFor, spotsIn, veinOf } from '../../pocket/items/forage.js'

// ---------------------------------------------------------------------------
// FORAGE: the wild ingredients and loot caches lying about the island (src/pocket/items/forage.js has the spots, brewing.md §Gathering the rules). A near scatter like sticks.js: cells of CELL_M roll their spots, one InstancedMesh draws them all in one call, tinted by what kind of spot each is. A pick is absorbed -- nothing is held -- and its items go to `onTake(spot)`, the inventory's seam. A picked spot is recorded in `taken` under a kind that carries the regrow period, so it stays gone for the period, a peer's pick reaches it through evict(), and the next period lays it again with new contents.
// ---------------------------------------------------------------------------

export const KIND = 'forage'
export const REACH_M = 24
export const CAP = 96
const CELLS_PER_FRAME = 3
// Mound radius by spot kind: a herb clump or a stone cluster is a hand's width or two across, a cache a visible heap. The geometry has radius 1.
const RADIUS_M = { plant: 0.17, rock: 0.14, water: 0.17, shore: 0.14, cache: 0.24, kettle: 0.3 }
// Instance tint by spot kind: saturated and brighter than the ground cover around it, so a spot reads as something to pick; the one cue, inside the one draw.
const TINT = { plant: 0x9cff3a, rock: 0xe4e6f0, water: 0x4fd2ff, shore: 0xffe9a0, cache: 0xffc21a, kettle: 0xff6a1a }
const SINK = 0.25

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _c = new THREE.Color()
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
const UP = new THREE.Vector3(0, 1, 0)

export class Forage {
  /**
   * @param ground  `{ heightAt(x, z) }`
   * @param water   `{ isSubmerged(x, z, groundY) }`; no spot lies under water
   * @param place   (x, z) -> { biome, coastM, wet, ruin } for siteFor, or null off the island
   * @param day     () -> the in-game day
   * @param onTake  (spot) called with the picked spot { kind, items } on this client's pick
   * @param extra   (cx, cz, day) -> the further spots { x, z, key, kind, items, tk } (a `kettle` or `nest` spot has no items and is never picked, a nest being a flat bowl of radius `r`, height scale `sy` and `tint`; an egg spot carries `r`, `tint`, `egg` and its guard's id `guard`) that lie in forage cell (cx, cz) on `day`, `tk` the `taken` kind that records their
   * @param guardHeld (id) -> whether the creature of that id still guards: its spot cannot be picked pick; the nest hoards. Null for none.
   */
  constructor(scene, ground, water, { seed, place, day, onTake, extra = null, guardHeld = () => false, none = false, cap = CAP, radius = REACH_M }) {
    this.ground = ground
    this.water = water
    this.seed = seed >>> 0
    this.placeAt = place
    this.dayOf = day
    this.onTake = onTake
    this.extra = extra
    this.guardHeld = guardHeld
    this.laidDay = day()
    this.none = none
    this.radius = radius
    this.cap = cap
    this.period = periodOf(day())
    this.geometry = new THREE.IcosahedronGeometry(1, 1)
    this.material = new THREE.MeshLambertMaterial({ color: 0xffffff })
    this.batch = new THREE.InstancedMesh(this.geometry, this.material, cap)
    this.batch.name = 'v2-forage'
    this.batch.frustumCulled = false
    this.batch.count = 0
    this.batch.visible = false
    this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.batch.setColorAt(0, _c.set(0xffffff))
    scene.add(this.batch)
    // cell key -> { cx, cz, ids }; per instance: its spot.
    this.cells = new Map()
    this.free = []
    this.high = 0
    this.spots = new Array(cap).fill(null)
    this.placed = 0
  }

  get materials() { return [this.material] }

  get stats() { return { placed: this.placed, cells: this.cells.size, cap: this.cap, period: this.period } }

  get takenKind() { return `${KIND}${this.period}` }

  _slot() {
    if (this.free.length > 0) return this.free.pop()
    if (this.high >= this.cap) return -1
    return this.high++
  }

  _lay(id, spot) {
    spot.r ??= RADIUS_M[spot.kind]
    // A flat spot (`sy`, a nest's bowl) lies on the ground at its exact radius; `lift` raises a spot that sits in one.
    spot.y = this.ground.heightAt(spot.x, spot.z) + (spot.sy === undefined ? spot.r * (1 - SINK) : 0) + (spot.lift ?? 0)
    this.spots[id] = spot
    const k = spot.sy === undefined ? spot.r * (0.8 + 0.5 * ((spot.key[2] * 0.37 + Math.abs(spot.x) * 0.113) % 1)) : spot.r
    this.batch.setMatrixAt(id, _m.compose(_p.set(spot.x, spot.y, spot.z), _q.setFromAxisAngle(UP, spot.x * 12.9898 + spot.z * 78.233), _s.set(k, k * (spot.sy ?? 0.75), k)))
    this.batch.setColorAt(id, _c.set(spot.tint ?? TINT[spot.kind]))
  }

  _unlay(id) {
    this.batch.setMatrixAt(id, ZERO)
    this.spots[id] = null
    this.free.push(id)
    this.placed--
  }

  _grow(cx, cz) {
    const cell = { cx, cz, ids: [] }
    this.cells.set(`${cx},${cz}`, cell)
    if (this.none) return
    const siteAt = (x, z, u) => {
      const at = this.placeAt(x, z)
      if (at === null || this.water.isSubmerged(x, z, this.ground.heightAt(x, z))) return null
      return siteFor(at, u)
    }
    const day = this.dayOf()
    const spots = spotsIn(this.seed, cx, cz, day, siteAt)
    for (const spot of spots) spot.tk = this.takenKind
    if (this.extra !== null) spots.push(...this.extra(cx, cz, day))
    for (const spot of spots) {
      if (taken.has(spot.tk, spot.x, spot.z)) continue
      const id = this._slot()
      if (id < 0) break
      this._lay(id, spot)
      cell.ids.push(id)
      this.placed++
    }
    this.batch.count = this.high
    this.batch.visible = this.high > 0
    this.batch.instanceMatrix.needsUpdate = true
    if (this.batch.instanceColor) this.batch.instanceColor.needsUpdate = true
  }

  _drop(key) {
    const cell = this.cells.get(key)
    for (const id of cell.ids) this._unlay(id)
    this.cells.delete(key)
    if (cell.ids.length > 0) this.batch.instanceMatrix.needsUpdate = true
  }

  place(x, z) {
    this.update(x, 0, z, Infinity)
  }

  /** One frame: a new regrow period lays every cell again; cells out of the radius are dropped and up to `budget` inside it are grown, nearest first. */
  update(x, y, z, budget = CELLS_PER_FRAME) {
    const period = periodOf(this.dayOf())
    // A new period relays every spot; with hoards, so does a new day, since the nests move.
    if (period !== this.period || (this.extra !== null && this.dayOf() !== this.laidDay)) {
      this.period = period
      this.laidDay = this.dayOf()
      for (const key of [...this.cells.keys()]) this._drop(key)
    }
    const cx0 = Math.floor(x / CELL_M), cz0 = Math.floor(z / CELL_M)
    const reach = Math.ceil(this.radius / CELL_M)
    const far = (this.radius + CELL_M) ** 2
    for (const [key, cell] of this.cells) {
      const dx = (cell.cx + 0.5) * CELL_M - x, dz = (cell.cz + 0.5) * CELL_M - z
      if (dx * dx + dz * dz > far) this._drop(key)
    }
    const want = []
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const d2 = (dx * CELL_M) ** 2 + (dz * CELL_M) ** 2
        if (d2 > this.radius * this.radius || this.cells.has(`${cx0 + dx},${cz0 + dz}`)) continue
        want.push([d2, cx0 + dx, cz0 + dz])
      }
    }
    want.sort((a, b) => a[0] - b[0])
    for (let i = 0; i < want.length && i < budget; i++) this._grow(want[i][1], want[i][2])
  }

  /** Lay every cell again from the world's present answers, when the hoards' source has loaded or changed. */
  relay() {
    for (const key of [...this.cells.keys()]) this._drop(key)
  }

  /** Lay the ground again under every spot, after the relief moved. */
  reground() {
    for (const cell of this.cells.values()) for (const id of cell.ids) this._lay(id, this.spots[id])
    this.batch.instanceMatrix.needsUpdate = true
  }

  /** The spot nearest (x, y, z) within `reach` metres of its surface: `{ dist, id, cell, size }` for take(), or null. For hands.js. */
  pickAt(x, y, z, reach) {
    let best = null
    let bestD = reach
    for (const cell of this.cells.values()) {
      if (Math.abs((cell.cx + 0.5) * CELL_M - x) > reach + CELL_M || Math.abs((cell.cz + 0.5) * CELL_M - z) > reach + CELL_M) continue
      for (const id of cell.ids) {
        const s = this.spots[id]
        if (s.kind === 'kettle' || s.kind === 'nest' || (s.guard !== undefined && this.guardHeld(s.guard))) continue
        const d = Math.max(0, Math.hypot(s.x - x, s.y - y, s.z - z) - s.r)
        if (d < bestD) { bestD = d; best = { dist: d, id, cell, size: s.r * 2 } }
      }
    }
    return best
  }

  /** The camp kettle nearest (x, z) within `reach` metres: `{ x, z }`, or null. A camp's kettle is laid for as long as its cell is. */
  kettleNear(x, z, reach) {
    let best = null
    let bestD = reach
    for (const cell of this.cells.values()) {
      for (const id of cell.ids) {
        const s = this.spots[id]
        const d = Math.hypot(s.x - x, s.z - z)
        if (s.kind === 'kettle' && d < bestD) { bestD = d; best = { x: s.x, z: s.z } }
      }
    }
    return best
  }

  _remove(cell, id) {
    const at = cell.ids.indexOf(id)
    if (at < 0) throw new Error(`Forage: instance ${id} is not in its cell`)
    const spot = this.spots[id]
    taken.add(spot.tk, spot.x, spot.z)
    cell.ids.splice(at, 1)
    this._unlay(id)
    this.batch.instanceMatrix.needsUpdate = true
    return spot
  }

  /** The spot of a pickAt() hit picked: gone for the period, its items to `onTake`, nothing held. */
  take(hit) {
    const spot = this._remove(hit.cell, hit.id)
    this.onTake(spot)
    return { kind: KIND, absorbed: true, items: spot.items }
  }

  /** A peer picked the spot at (x, z) in this period: gone here too. For hands-net.js. */
  evict(key, x, z) {
    for (const cell of this.cells.values()) {
      for (const id of cell.ids) {
        const s = this.spots[id]
        if (s.tk !== key || Math.abs(s.x - x) >= TOLERANCE_M || Math.abs(s.z - z) >= TOLERANCE_M) continue
        this._remove(cell, id)
        return true
      }
    }
    return false
  }

  dress() {
    throw new Error('Forage.dress: a picked spot is absorbed, never held')
  }

  dispose() {
    this.batch.removeFromParent()
    this.batch.dispose()
    this.geometry.dispose()
    this.material.dispose()
  }
}

// ---------------------------------------------------------------------------
// CAVE VEINS: the ore and crystal gather spots on a cave's floor (caves/props.js `veins`, contents from veinOf), a hands source of kind 'vein'. One InstancedMesh of its own, live only while a cave is built; a pick is absorbed and kept in `taken` under `vein<period>` like a forage spot, so a peer's pick reaches it and the next period lays it again.
// ---------------------------------------------------------------------------

export const VEIN_KIND = 'vein'
const VEIN_CAP = 96
const VEIN_R = 0.3
const VEIN_TINT = { ore: 0xffa94d, crystal: 0x7ff0ff }

export class CaveVeins {
  /** `day()` the in-game day; `onTake({ kind, items })` the inventory's seam. */
  constructor(scene, { day, onTake }) {
    this.dayOf = day
    this.onTake = onTake
    this.geometry = new THREE.IcosahedronGeometry(1, 1)
    this.material = new THREE.MeshLambertMaterial({ color: 0xffffff })
    this.batch = new THREE.InstancedMesh(this.geometry, this.material, VEIN_CAP)
    this.batch.name = 'v2-cave-veins'
    this.batch.frustumCulled = false
    this.batch.count = 0
    this.batch.visible = false
    this.batch.setColorAt(0, _c.set(0xffffff))
    scene.add(this.batch)
    this.room = null
    this.seed = 0
    this.period = 0
    this.rows = []
  }

  get materials() { return [this.material] }

  get takenKind() { return `${VEIN_KIND}${this.period}` }

  /** Lay the veins of `room` (a CaveRoom) whose plan is `plan`, for the cave of `seed`; null clears. Lays again when the regrow period has turned. */
  setRoom(room, plan, seed) {
    this.room = room
    this.rows = []
    if (room === null) {
      this.batch.count = 0
      this.batch.visible = false
      return
    }
    if (plan.props.veins.length > VEIN_CAP) throw new Error(`CaveVeins: ${plan.props.veins.length} veins past the cap ${VEIN_CAP}`)
    this.seed = seed
    this.relay()
  }

  relay() {
    this.period = periodOf(this.dayOf())
    const veins = this.room.plan.props.veins
    this.rows = veins.map((v) => ({ ...veinOf(this.seed, v.key, this.dayOf()), x: v.x, y: v.y, z: v.z, gone: taken.has(this.takenKind, v.x, v.z) }))
    this.rows.forEach((r, i) => this._set(i, r))
    this.batch.count = this.rows.length
    this.batch.instanceMatrix.needsUpdate = true
    if (this.batch.instanceColor) this.batch.instanceColor.needsUpdate = true
  }

  _set(i, r) {
    const k = r.gone ? 0 : VEIN_R
    this.batch.setMatrixAt(i, _m.compose(_p.set(r.x, r.y + this.room.oy + VEIN_R * 0.6, r.z), _q.setFromAxisAngle(UP, r.x * 12.9898 + r.z * 78.233), _s.set(k, k * 1.2, k)))
    this.batch.setColorAt(i, _c.set(VEIN_TINT[r.kind]))
  }

  /** Shown while she is in the cave; a new regrow period lays them again. */
  update(shown) {
    this.batch.visible = shown && this.rows.length > 0
    if (shown && this.room !== null && periodOf(this.dayOf()) !== this.period) this.relay()
  }

  /** The vein nearest (x, y, z) in world metres within `reach` of its surface: `{ dist, i, size }`, or null. */
  pickAt(x, y, z, reach) {
    if (this.room === null) return null
    const ly = y - this.room.oy
    let best = null
    let bestD = reach
    this.rows.forEach((r, i) => {
      if (r.gone) return
      const d = Math.max(0, Math.hypot(r.x - x, r.y + VEIN_R * 0.6 - ly, r.z - z) - VEIN_R)
      if (d < bestD) { bestD = d; best = { dist: d, i, size: VEIN_R * 2 } }
    })
    return best
  }

  _remove(i) {
    const r = this.rows[i]
    r.gone = true
    taken.add(this.takenKind, r.x, r.z)
    this._set(i, r)
    this.batch.instanceMatrix.needsUpdate = true
    return r
  }

  take(hit) {
    const r = this._remove(hit.i)
    this.onTake({ kind: VEIN_KIND, items: r.items })
    return { kind: VEIN_KIND, absorbed: true, items: r.items }
  }

  /** A peer picked the vein at (x, z) in this period: gone here too, if it lies in this cave. For hands-net.js. */
  evict(key, x, z) {
    if (key !== this.takenKind || this.room === null) return false
    const i = this.rows.findIndex((r) => !r.gone && Math.abs(r.x - x) < TOLERANCE_M && Math.abs(r.z - z) < TOLERANCE_M)
    if (i < 0) return false
    this._remove(i)
    return true
  }

  dress() {
    throw new Error('CaveVeins.dress: a vein is absorbed, never held')
  }

  dispose() {
    this.batch.removeFromParent()
    this.batch.dispose()
    this.geometry.dispose()
    this.material.dispose()
  }
}

// ---------------------------------------------------------------------------
// WRECK SALVAGE: the loot pieces of the wrecks (render/wrecks.js) as a hands source of kind 'salvage'. Nothing is drawn here; a pick is absorbed like a forage spot's, the piece restocks on the wrecks' own ledger, and the pick reaches peers as `taken` under `salvage<day>`, which evict() replays into the peer's ledger.
// ---------------------------------------------------------------------------

export const SALVAGE_KIND = 'salvage'
const SALVAGE_KEY = /^salvage(\d+)$/
// A hand reaches a piece from this far above or below its base.
const SALVAGE_BAND_M = 2.5

export class WreckSalvage {
  /** `wrecks` is Wrecks; `day()` the in-game day; `onTake({ kind, items })` the inventory's seam. */
  constructor(wrecks, { day, onTake }) {
    this.wrecks = wrecks
    this.dayOf = day
    this.onTake = onTake
  }

  /** The loot piece nearest (x, y, z) within `reach` metres of its footprint that holds something today: `{ dist, size, x, z }`, or null. */
  pickAt(x, y, z, reach) {
    const day = this.dayOf()
    let best = null
    for (const w of this.wrecks.wrecks) {
      if (Math.hypot(w.x - x, w.z - z) > w.reach + reach) continue
      for (const p of w.pieces) {
        if (!p.loot || Math.abs(p.y - y) > SALVAGE_BAND_M) continue
        const d = Math.max(0, Math.hypot(p.x - x, p.z - z) - Math.max(p.foot.hx, p.foot.hz))
        if (d >= reach || (best !== null && d >= best.dist)) continue
        if (this.wrecks.salvageAt(p.x, p.z, day).length === 0) continue
        best = { dist: d, size: p.size, x: p.x, z: p.z }
      }
    }
    return best
  }

  take(hit) {
    const day = this.dayOf()
    const items = this.wrecks.take(hit.x, hit.z, day)
    if (items === null || items.length === 0) throw new Error(`WreckSalvage: the piece at ${hit.x}, ${hit.z} held nothing on day ${day}`)
    taken.add(`${SALVAGE_KIND}${day}`, hit.x, hit.z)
    this.onTake({ kind: SALVAGE_KIND, items })
    return { kind: SALVAGE_KIND, absorbed: true, items }
  }

  /** A peer emptied the piece at (x, z) on the day in `key`: emptied here too. For hands-net.js. */
  evict(key, x, z) {
    const m = SALVAGE_KEY.exec(key)
    if (m === null) return false
    const items = this.wrecks.take(x, z, Number(m[1]))
    return items !== null && items.length > 0
  }

  dress() {
    throw new Error('WreckSalvage.dress: salvage is absorbed, never held')
  }
}
