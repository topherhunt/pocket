// The nonhuman peoples' settlements in the world (design/pocket/peoples/dwellings.md): each site of layers/settlements.js built on demand by render/dwellings and drawn as one solid mesh on the prop material plus one glass mesh, so a settlement is at most two draws. Stone to the walker (v2/walk.js addStone).

import THREE from '../../three-instance.js'
import { createPropMaterial } from '../../material.js'
import { specOf, hiddenSites, settlementsOccupyAt } from '../layers/settlements.js'
import { buildSettlement } from './dwellings/index.js'

const CELL = 8
const BUILD_MARGIN = 200
// The glass shows only this close: its windows are lit, and a far one is a speck.
const GLASS_NEAR = 160

export class Settlements {
  /** `sites` the plan's settlements, less the hidden peoples' (glades, not drawn); `field.heightAt(x, z)` the ground; `layers.waterLevelAt(x, z)` the water's surface or null; `textures` the prop texture array; `patch(material, cacheKey)` lights a material. */
  constructor(scene, { sites, field, layers, textures, patch }) {
    const hidden = new Set(hiddenSites(sites))
    this.sites = sites.filter((s) => !hidden.has(s)).map((s) => ({ ...s, built: null, solid: null, glass: null, folk: [] }))
    this.ctx = { ground: (x, z) => field.heightAt(x, z), level: (x, z) => layers.waterLevelAt(x, z) }
    this.group = new THREE.Group()
    scene.add(this.group)
    this.material = createPropMaterial(textures, { vertexColors: true })
    patch(this.material, 'v2-settlements')
    const map = new THREE.TextureLoader().load('/interiors/window.webp')
    map.colorSpace = THREE.SRGBColorSpace
    this.glassMaterial = new THREE.MeshBasicMaterial({ map, color: 0x8a6a40 })
    this.materials = [this.material]
    this.grid = new Map()
    this._span = new Float32Array(8)
  }

  /** Builds `s` now: its meshes into the group, its boxes into the walker's grid. */
  _build(s) {
    const built = buildSettlement(s, this.ctx)
    s.built = built
    s.folk = built.folk
    s.solid = new THREE.Mesh(built.geometry, this.material)
    s.solid.position.set(s.x, s.y, s.z)
    s.solid.frustumCulled = true
    this.group.add(s.solid)
    if (built.glow !== null) {
      s.glass = new THREE.Mesh(built.glow, this.glassMaterial)
      s.glass.position.set(s.x, s.y, s.z)
      this.group.add(s.glass)
    }
    for (const st of built.stones) {
      const reach = Math.hypot(st.hx, st.hz)
      for (let cz = Math.floor((st.z - reach) / CELL); cz <= Math.floor((st.z + reach) / CELL); cz++) for (let cx = Math.floor((st.x - reach) / CELL); cx <= Math.floor((st.x + reach) / CELL); cx++) {
        const key = `${cx},${cz}`
        const list = this.grid.get(key)
        if (list === undefined) this.grid.set(key, [st])
        else list.push(st)
      }
    }
  }

  /** Every folk entry of the built settlements, `{ people, role, x, y, z, yaw, perch?, seated? }` in world metres. */
  get folk() { return this.sites.flatMap((s) => s.folk) }

  /** Every enterable door of the built settlements (dwellings/kit.js `door`), in world metres. */
  get doors() { return this.sites.flatMap((s) => (s.built === null ? [] : s.built.doors)) }

  get stats() {
    const built = this.sites.filter((s) => s.built !== null)
    return { sites: this.sites.length, built: built.length, shown: this.sites.filter((s) => s.solid !== null && s.solid.visible).length, calls: built.reduce((n, s) => n + (s.solid.visible ? 1 : 0) + (s.glass !== null && s.glass.visible ? 1 : 0), 0), triangles: built.reduce((n, s) => n + s.built.triangles, 0) }
  }

  occupiesAt(x, z, pad) { return settlementsOccupyAt(this.sites, x, z, pad) }

  // Stone to the walker (walk.js addStone), as wrecks.js's.
  columnAt(x, z, _minSize, out) {
    const list = this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)
    if (list === undefined) return 0
    const cap = out.length >> 1
    let n = 0
    for (const w of list) {
      if (n >= cap) break
      const dx = x - w.x, dz = z - w.z
      if (w.r > 0 ? dx * dx + dz * dz > w.r * w.r : Math.abs(dx * w.c - dz * w.s) > w.hx || Math.abs(dx * w.s + dz * w.c) > w.hz) continue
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

  /** Builds the one nearest unbuilt settlement within its cull range plus a margin, and shows each by range. Every frame. */
  update(x, z) {
    let todo = null, best = Infinity
    for (const s of this.sites) {
      const d = Math.hypot(s.x - x, s.z - z) - s.r
      const cull = specOf(s).cull
      if (s.built === null) {
        if (d < cull + BUILD_MARGIN && d < best) { best = d; todo = s }
        continue
      }
      s.solid.visible = d < cull
      if (s.glass !== null) s.glass.visible = d < GLASS_NEAR
    }
    if (todo !== null) this._build(todo)
  }

  dispose() {
    this.group.removeFromParent()
    for (const s of this.sites) {
      if (s.solid !== null) s.solid.geometry.dispose()
      if (s.glass !== null) s.glass.geometry.dispose()
    }
    this.glassMaterial.map.dispose()
    this.glassMaterial.dispose()
    this.material.dispose()
  }
}
