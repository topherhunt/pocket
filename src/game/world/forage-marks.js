// The spots she can pick round her, in one instanced draw (design/pocket/systems/brewing.md §Gathering): bright mounds tinted by kind, the one cue that a spot is there. Redrawn only when she enters a new cell, a spot goes or the day turns: `spots` walks every cell in reach.

import THREE from '../../three-instance.js'
import { CELL_M } from '../../pocket/items/forage.js'

const REACH_M = 24
const CAP = 96
const RADIUS_M = { plant: 0.17, rock: 0.14, water: 0.17, shore: 0.14, cache: 0.24 }
const TINT = { plant: 0x9cff3a, rock: 0xe4e6f0, water: 0x4fd2ff, shore: 0xffe9a0, cache: 0xffc21a }

export class ForageMarks {
  constructor(scene, game) {
    Object.assign(this, { scene, game, was: '' })
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP)
    this.mesh.name = 'qa-forage-marks'
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    scene.add(this.mesh)
    this.m = new THREE.Matrix4()
    this.c = new THREE.Color()
  }

  update() {
    const { x, z } = this.game.player, { trade, ground, clock } = this.game
    const key = `${Math.floor(x / CELL_M)},${Math.floor(z / CELL_M)},${trade.picked.keys.size},${Math.floor(clock.elapsed / 24)}`
    if (key === this.was) return
    this.was = key
    const spots = trade.spots(x, z, REACH_M).slice(0, CAP)
    spots.forEach((s, i) => {
      const r = RADIUS_M[s.kind]
      this.m.makeScale(r, r * 0.75, r).setPosition(s.x, ground.surface(s.x, s.z) + r * 0.6, s.z)
      this.mesh.setMatrixAt(i, this.m)
      this.mesh.setColorAt(i, this.c.set(TINT[s.kind]))
    })
    this.mesh.count = spots.length
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor !== null) this.mesh.instanceColor.needsUpdate = true
  }

  dispose() {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
