// The Fold as a place she can stand in (design/pocket/systems/pocket.md): a grassy valley floor ringed by boulders, set high over the island where she asked for it, with a door of light back out. Three draws; the creatures in it are the wild-creature renderer's batch (solo).
import THREE from '../../three-instance.js'
import { FOLD_ROOM, FoldWander } from './wander.js'

const RING = 22
const PORTAL_AT = Math.PI * 0.5

export class FoldRoom {
  /** The valley centred at (ox, oy, oz). */
  constructor(scene, ox, oy, oz) {
    this.ox = ox
    this.oy = oy
    this.oz = oz
    const R = FOLD_ROOM.radius
    this.group = new THREE.Group()
    this.group.position.set(ox, oy, oz)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x4f7a3c }))
    const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x7b7d78 }), RING)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
    for (let i = 0; i < RING; i++) {
      const a = (i / RING) * 2 * Math.PI
      if (Math.abs(Math.atan2(Math.sin(a - PORTAL_AT), Math.cos(a - PORTAL_AT))) < 0.18) { rocks.setMatrixAt(i, m.makeScale(0, 0, 0)); continue }
      const k = 1.1 + 0.5 * Math.abs(Math.sin(i * 12.9898))
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7)
      rocks.setMatrixAt(i, m.compose(p.set(Math.cos(a) * (R + 0.4), k * 0.5, Math.sin(a) * (R + 0.4)), q, s.set(k * 1.4, k, k * 1.4)))
    }
    this.portalMat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, toneMapped: false, fog: false })
    const portal = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 8, 24), this.portalMat)
    this.portal = { x: ox + Math.cos(PORTAL_AT) * (R - 1.2), z: oz + Math.sin(PORTAL_AT) * (R - 1.2) }
    portal.position.set(Math.cos(PORTAL_AT) * (R - 1.2), 1.3, Math.sin(PORTAL_AT) * (R - 1.2))
    portal.rotation.y = -PORTAL_AT + Math.PI / 2
    this.group.add(floor, rocks, portal)
    this.materials = [floor.material, rocks.material]
    this.meshes = [floor, rocks, portal]
    scene.add(this.group)
  }

  /** The point nearest (x, z) inside the valley, as { x, z } world coordinates. */
  clamp(x, z) {
    const dx = x - this.ox, dz = z - this.oz, d = Math.hypot(dx, dz), max = FOLD_ROOM.radius - 0.6
    return d <= max ? { x, z } : { x: this.ox + (dx / d) * max, z: this.oz + (dz / d) * max }
  }

  atDoor(x, z) {
    return Math.hypot(x - this.portal.x, z - this.portal.z) < 1.3
  }

  dispose() {
    this.group.removeFromParent()
    for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose() }
  }
}

/** The valley as the walk's stone: a level floor at `oy` inside the disc, no spans (the boulder ring is the clamp's job). */
export class FoldStone {
  constructor(oy) {
    this.oy = oy
  }

  columnAt() {
    return 0
  }

  blockTopAt() {
    return this.oy
  }

  deckAt() {
    return true
  }
}

/** The held creatures wandering the valley as the renderer's solo actors. */
export class FoldVisit {
  constructor(room, party, wc, seed) {
    this.room = room
    this.party = party
    this.wc = wc
    this.wander = new FoldWander(seed)
    wc.solo = true
    for (const id of [...wc.actors.keys()]) wc.dropActor(id)
  }

  update(dt, now) {
    const { wc, room } = this
    this.wander.sync([...this.party.creatures.values()].map((c) => ({ id: c.id, speed: wc.actor(c.id, c.form, c.level).walkV, hurt: c.hp < c.maxHp / 2 })))
    this.wander.update(dt)
    for (const c of this.wander.of.values()) {
      const a = wc.actors.get(c.id)
      a.x = room.ox + c.x
      a.z = room.oz + c.z
      a.y = room.oy
      a.heading = c.heading
      wc.animActor(c.id, c.anim, now)
    }
    for (const id of [...wc.actors.keys()]) if (!this.wander.of.has(id)) wc.dropActor(id)
  }

  /** Back to the island's creatures. */
  end() {
    for (const id of [...this.wc.actors.keys()]) this.wc.dropActor(id)
    this.wc.solo = false
  }
}
