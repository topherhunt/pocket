// The trees, shrubs and small plants of the baked world as real art (foliage-art.js): per species one LOD0 InstancedMesh, past it one far card in the shared pool. Which rung an item takes is its arc size (height * scale / distance) under three caps: LOD0 triangles, LOD0 instances and cards in view. No BatchedMesh. Design: design/pocket/systems/v5-client.md §B Foliage.
import THREE from '../../three-instance.js'
import { PropArena } from '../../v2/render/prop-arena.js'
import { loadFoliageArt } from './foliage-art.js'
import { createUndergrowth } from './undergrowth.js'

export const BUDGET = Object.freeze({
  radiusM: 320, // items farther than this are not considered
  arcCard: 0.012, // below this arc (rad) an item is too small to draw: far.mesh and the ground carry it
  arcMesh: 0.06, // at or above this an item is a LOD0 mesh while the caps hold
  lod0Tris: 140_000,
  lod0Instances: 3000,
  cards: 1000,
  coneRad: 1.22, // half angle of the view cone items are kept in (about 70 degrees); a head turn of RETIER_TURN re-selects
  coneNearM: 14, // items this close are kept whatever the heading
  retierMoveM: 6,
  retierTurn: 0.26,
})

const UP = new THREE.Vector3(0, 1, 0)

/**
 * @returns {{ group, ready: Promise<void>, setTiles(tiles: Map<string, {key:string,data:Float32Array}[]>), update(head, camera, ground?), instances(), tris(), draws(), cards(), stats() }}
 * `tiles` maps 'i,j' to the tile's flora groups (group key 'species/form', data x, y, z, scale, yaw per item). Everything before `ready` is held and shown once the art is up.
 */
export function createFlora(scene, { renderer = null, source = null, lighting = null } = {}) {
  const group = new THREE.Group()
  group.name = 'flora'
  scene.add(group)
  const view = { group }
  if (renderer === null) {
    return Object.assign(view, { ready: Promise.resolve(), setTiles() {}, update() {}, instances: () => 0, tris: () => 0, draws: () => 0, cards: () => 0, stats: () => ({}) })
  }

  let art = null
  let under = null
  let tiles = new Map()
  let meshes = new Map() // species id -> InstancedMesh
  let cardView = null
  let dirty = true
  let at = null // { x, z, yaw } of the last selection
  const stat = { lod0Tris: 0, lod0: 0, cards: 0, considered: 0, capped: 0 }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3()
  const white = new THREE.Color(1, 1, 1), tint = new THREE.Color()
  const sized = (scale, look) => (look === null ? s3.setScalar(scale) : s3.set(scale * look.x, scale * look.y, scale * look.z))
  const tinted = (look) => tint.setRGB(look.tint[0], look.tint[1], look.tint[2])

  view.ready = loadFoliageArt({ renderer, scene, lighting }).then((a) => {
    art = a
    for (const sp of art.species.values()) {
      if (sp.id === 'fern') continue // ferns are undergrowth's
      const mesh = new THREE.InstancedMesh(sp.geometry, art.material, 64)
      mesh.name = `flora-${sp.id}`
      mesh.frustumCulled = false
      mesh.count = 0
      mesh.visible = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      group.add(mesh)
      meshes.set(sp.id, mesh)
    }
    cardView = PropArena.over(art.cards.meshes, BUDGET.cards, 'flora-cards')
    for (let i = 0; i < BUDGET.cards; i++) { cardView.addInstance(0); cardView.setVisibleAt(i, false) }
    art.cards.claim('flora', BUDGET.cards)
    under = createUndergrowth({ scene, source, art, lighting })
    dirty = true
  })

  const grow = (id, n) => {
    const old = meshes.get(id)
    if (old.instanceMatrix.count >= n) return old
    group.remove(old)
    old.dispose()
    const mesh = new THREE.InstancedMesh(old.geometry, art.material, Math.max(n, old.instanceMatrix.count * 2))
    mesh.name = old.name
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.visible = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    group.add(mesh)
    meshes.set(id, mesh)
    return mesh
  }

  function retier(head, fx, fz) {
    const R2 = BUDGET.radiusM ** 2, cosCone = Math.cos(BUDGET.coneRad)
    // candidates: species id, item data array, offset, distance
    const cand = []
    for (const groups of tiles.values()) {
      for (const g of groups) {
        const id = g.key.slice(0, g.key.indexOf('/'))
        const sp = art.species.get(id)
        if (sp === undefined) throw new Error(`flora: no art for species ${id} (tile group ${g.key})`)
        const a = g.data
        for (let o = 0; o < a.length; o += 5) {
          const dx = a[o] - head.x, dz = a[o + 2] - head.z, d2 = dx * dx + dz * dz
          if (d2 > R2) continue
          const d = Math.sqrt(d2)
          if (sp.height * a[o + 3] / Math.max(d, 1) < BUDGET.arcCard) continue
          if (d > BUDGET.coneNearM && (dx * fx + dz * fz) / d < cosCone) continue
          cand.push({ sp, a, o, d })
        }
      }
    }
    cand.sort((u, v) => u.d - v.d || u.o - v.o)
    stat.considered = cand.length
    const mesh = new Map(), cards = []
    let tris = 0, lod0 = 0
    for (const c of cand) {
      const arc = c.sp.height * c.a[c.o + 3] / Math.max(c.d, 1)
      if (arc >= BUDGET.arcMesh && lod0 < BUDGET.lod0Instances && tris + c.sp.tris <= BUDGET.lod0Tris) {
        let list = mesh.get(c.sp.id)
        if (list === undefined) mesh.set(c.sp.id, list = [])
        list.push(c)
        tris += c.sp.tris
        lod0++
      } else if (cards.length < BUDGET.cards) cards.push(c)
      else stat.capped++
    }
    for (const [id, list] of mesh) {
      const m = grow(id, list.length)
      list.forEach((c, k) => {
        const o = c.o, a = c.a
        const look = c.sp.look === undefined ? null : c.sp.look(a[o], a[o + 2])
        m.setMatrixAt(k, m4.compose(p3.set(a[o], a[o + 1], a[o + 2]), q.setFromAxisAngle(UP, a[o + 4]), sized(a[o + 3], look)))
        if (look !== null) m.setColorAt(k, tinted(look))
      })
      m.count = list.length
      m.visible = true
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor !== null) m.instanceColor.needsUpdate = true
    }
    for (const [id, m] of meshes) if (!mesh.has(id)) { m.count = 0; m.visible = false }
    cards.forEach((c, k) => {
      const a = c.a, o = c.o
      cardView.setLayerShiftAt(k, c.sp.picture)
      const look = c.sp.look === undefined ? null : c.sp.look(a[o], a[o + 2])
      cardView.setMatrixAt(k, m4.compose(p3.set(a[o], a[o + 1], a[o + 2]), q.identity(), sized(a[o + 3], look)))
      cardView.setColorAt(k, look === null ? white : tinted(look))
      cardView.setVisibleAt(k, true)
    })
    for (let k = cards.length; k < BUDGET.cards; k++) cardView.setVisibleAt(k, false)
    stat.lod0Tris = tris
    stat.lod0 = lod0
    stat.cards = cards.length
  }

  const forward = new THREE.Vector3()
  const cardCount = () => stat.cards + (under === null ? 0 : under.cards())
  return Object.assign(view, {
    setTiles(next) { tiles = next; dirty = true },
    update(head, camera) {
      if (art === null) return
      camera.getWorldDirection(forward)
      const h = Math.hypot(forward.x, forward.z)
      const fx = h > 1e-4 ? forward.x / h : 0, fz = h > 1e-4 ? forward.z / h : -1
      const yaw = Math.atan2(fx, fz)
      const dyaw = at === null ? 0 : Math.abs(Math.atan2(Math.sin(yaw - at.yaw), Math.cos(yaw - at.yaw)))
      if (dirty || at === null || Math.hypot(head.x - at.x, head.z - at.z) >= BUDGET.retierMoveM || dyaw >= BUDGET.retierTurn) {
        retier(head, fx, fz)
        at = { x: head.x, z: head.z, yaw }
        dirty = false
      }
      under.update(head, fx, fz)
    },
    instances() {
      let n = 0
      for (const m of meshes.values()) n += m.count
      return n + stat.cards + (under === null ? 0 : under.instances())
    },
    tris() {
      let n = 0
      for (const m of meshes.values()) n += m.count * m.geometry.index.count / 3
      return n + stat.cards * 2 + (under === null ? 0 : under.tris())
    },
    draws() {
      let n = 0
      for (const m of meshes.values()) if (m.visible) n++
      return n + (cardCount() > 0 ? 1 : 0) + (under === null ? 0 : under.draws())
    },
    cards: cardCount,
    stats: () => ({ ...stat, undergrowth: under === null ? null : under.stats() }),
  })
}
