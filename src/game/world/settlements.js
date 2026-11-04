// The nonhuman peoples' settlements, the hermitages and the opening hut (design/pocket/peoples/dwellings.md): each site built on demand by v2/render/dwellings and drawn as one solid mesh on the prop material plus one glass mesh, so a site is at most two draws.

import THREE from '../../three-instance.js'
import { createPropMaterial } from '../../material.js'
import { buildTextureArray } from '../../textures.js'
import { specOf, hiddenSites } from '../../v2/layers/settlements.js'
import { buildSettlement } from '../../v2/render/dwellings/index.js'

const BUILD_MARGIN = 200
// The glass shows only this close: its windows are lit, and a far one is a speck.
const GLASS_NEAR = 160

export class Settlements {
  /** `sites` world.json's settlements, hermitages and hut, less the hidden peoples' (glades, not drawn) and the Vault (landmarks.js draws it); `ground.surface(x, z)` the ground, `ground.waterLevel(x, z)` the water's surface or null. `ready(site)` says whether the ground under the site is resident: an unloaded tile reads as sea, so a site is built only once it is. */
  constructor(scene, { sites, ground, ready }) {
    this.ready = ready
    const hidden = new Set(hiddenSites(sites))
    this.sites = sites.filter((s) => !hidden.has(s) && s.people !== 'vault').map((s) => ({ ...s, built: null, solid: null, glass: null, folk: [] }))
    this.ctx = { ground: (x, z) => ground.surface(x, z), level: (x, z) => ground.waterLevel(x, z) }
    this.group = new THREE.Group()
    this.group.name = 'settlements'
    scene.add(this.group)
    this.material = createPropMaterial(buildTextureArray(), { vertexColors: true })
    const map = new THREE.TextureLoader().load('/interiors/window.webp')
    map.colorSpace = THREE.SRGBColorSpace
    this.glassMaterial = new THREE.MeshBasicMaterial({ map, color: 0x8a6a40 })
  }

  /** Builds `s` now: its meshes into the group. */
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
  }

  /** Every folk entry of the built settlements, `{ people, role, x, y, z, yaw, perch?, seated? }` in world metres. */
  get folk() { return this.sites.flatMap((s) => s.folk) }

  get stats() {
    const built = this.sites.filter((s) => s.built !== null)
    return { sites: this.sites.length, built: built.length, shown: this.sites.filter((s) => s.solid !== null && s.solid.visible).length, calls: built.reduce((n, s) => n + (s.solid.visible ? 1 : 0) + (s.glass !== null && s.glass.visible ? 1 : 0), 0), triangles: built.reduce((n, s) => n + s.built.triangles, 0) }
  }

  /** Builds the one nearest unbuilt settlement within its cull range plus a margin, and shows each by range. Every frame. */
  update(x, z) {
    let todo = null, best = Infinity
    for (const s of this.sites) {
      const d = Math.hypot(s.x - x, s.z - z) - s.r
      const cull = specOf(s).cull
      if (s.built === null) {
        if (d < cull + BUILD_MARGIN && d < best && this.ready(s)) { best = d; todo = s }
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
