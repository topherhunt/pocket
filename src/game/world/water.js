// The water (v5-client.md §A package format, `.water`): the sea, one plane at sea level, and the swamp's flat sheets, one mesh per resident tile, all on Aurora's lake shader (src/water.js) reflecting the sky and a cube capture of the world (src/world-probe.js, slow cadence in WORLD_PROBE). The game has no aurora, so the sky probe is blanked once and stays blank. River water does not exist yet. Standing depth for the walk comes from `.walk`, never from these meshes.
import THREE from '../../three-instance.js'
import { TILE, tileName } from '../../world/format.js'
import { decodeMesh, dequantize } from '../../world/mesh.js'
import { Water } from '../../water.js'
import { SkyProbe } from '../../sky-probe.js'
import { WorldProbe } from '../../world-probe.js'

export const RADIUS_M = 200
const MAX_IN_FLIGHT = 4
const MOVE_EPS_M = 8
const SEA_SIZE = 6000
// The shader's aLake: 1 laps like a lake, 2 is the swamp's still, peat-dark water.
const LAKE = 1
const STILL = 2

const flags = (n, v) => new THREE.BufferAttribute(new Uint8Array(n).fill(v), 1)

/** Island-space BufferGeometry of a `.water` file's bytes, flagged as still water. */
export function waterGeometry(bytes) {
  const m = decodeMesh(bytes)
  const { position, normal } = dequantize(m)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(position), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('aLake', flags(position.length / 3, STILL))
  g.setIndex(new THREE.BufferAttribute(m.index, 1))
  g.computeBoundingSphere()
  return g
}

/** The swamp sheets alone, in `group`: tiles are set and dropped by `i,j`. */
export function createWater(group, material) {
  const tiles = new Map()
  return {
    group,
    tiles,
    setTile(i, j, bytes) {
      const key = `${i},${j}`
      this.dropTile(i, j)
      const mesh = new THREE.Mesh(waterGeometry(bytes), material)
      mesh.name = `water ${key}`
      mesh.matrixAutoUpdate = false
      group.add(mesh)
      tiles.set(key, mesh)
    },
    dropTile(i, j) {
      const key = `${i},${j}`
      const old = tiles.get(key)
      if (old === undefined) return
      group.remove(old)
      old.geometry.dispose()
      tiles.delete(key)
    },
    tris() {
      let n = 0
      for (const m of tiles.values()) n += m.geometry.index.count / 3
      return n
    },
  }
}

/** The shader, the sea at `seaY` and the two probes. `capture(head, camera, dt, time)` once a frame before the main render (the probes bind render targets); `exclude` hides objects from the world capture. */
export function createWaterShading({ scene, renderer, stage, seaY }) {
  const skyProbe = new SkyProbe()
  const worldProbe = new WorldProbe()
  const water = new Water(scene, { sky: stage.sky, lighting: stage.lighting, probe: skyProbe, world: worldProbe })
  const plane = new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE).rotateX(-Math.PI / 2)
  plane.setAttribute('aLake', flags(plane.attributes.position.count, LAKE))
  const sea = new THREE.Mesh(plane, water.material)
  sea.name = 'sea'
  sea.position.y = seaY
  water.group.add(sea)
  worldProbe.exclude(water.group, stage.sky.mesh, stage.stars.points)
  const look = new THREE.Vector3()
  const air = { enter: () => stage.lighting.airToLinear(), leave: () => stage.lighting.airToOutput() }
  return {
    group: water.group, material: water.material, probe: worldProbe,
    exclude: (...objects) => worldProbe.exclude(...objects),
    capture(head, camera, dt, time) {
      skyProbe.update(renderer, scene, head, dt, false)
      worldProbe.update(renderer, scene, head, seaY, dt, air, camera.getWorldDirection(look))
      water.update(time, stage.hemi)
    },
  }
}

/**
 * Streams the `.water` tiles within RADIUS_M of the head into `group`, drawn with `material`. `source` is loadSource's result (base, manifest).
 * `update(head)` once a frame; `idle()` true when nothing is in flight; an HTTP or size mismatch is thrown from the next update.
 */
export function mountWater({ source, group, material }) {
  const view = createWater(group, material)
  const { base, manifest } = source
  const state = new Map() // 'i,j' -> 'pending' | 'done' | 'none'
  let inflight = 0
  let error = null
  let at = null
  let behind = false // a tile was left unrequested at the in-flight cap; without this, loads that all land between two frames stall streaming until she moves
  const need = (i, j) => manifest.files[`tiles/${tileName(i, j)}.water`]
  async function load(i, j, key) {
    const path = `tiles/${tileName(i, j)}.water`
    const res = await fetch(`${base}${path}`)
    if (!res.ok) throw new Error(`${base}${path}: HTTP ${res.status}`)
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length !== need(i, j).bytes) throw new Error(`${base}${path}: ${bytes.length} bytes, the manifest says ${need(i, j).bytes}`)
    view.setTile(i, j, bytes)
    state.set(key, 'done')
  }
  return {
    ...view,
    update(head) {
      if (error !== null) throw error
      const moved = at === null || Math.hypot(head.x - at.x, head.z - at.z) >= MOVE_EPS_M
      if (!moved && inflight === 0 && !behind) return
      at = { x: head.x, z: head.z }
      behind = false
      const i0 = Math.floor((head.x - RADIUS_M) / TILE), i1 = Math.floor((head.x + RADIUS_M) / TILE)
      const j0 = Math.floor((head.z - RADIUS_M) / TILE), j1 = Math.floor((head.z + RADIUS_M) / TILE)
      for (const key of [...state.keys()]) {
        const [i, j] = key.split(',').map(Number)
        if (i < i0 - 1 || i > i1 + 1 || j < j0 - 1 || j > j1 + 1) { view.dropTile(i, j); state.delete(key) }
      }
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const key = `${i},${j}`
          if (state.has(key)) continue
          if (need(i, j) === undefined) { state.set(key, 'none'); continue }
          if (inflight >= MAX_IN_FLIGHT) { behind = true; continue }
          state.set(key, 'pending')
          inflight++
          load(i, j, key).then(() => { inflight-- }, (e) => { inflight--; error = e })
        }
      }
    },
    idle: () => inflight === 0,
    dispose() { for (const key of [...state.keys()]) { const [i, j] = key.split(',').map(Number); view.dropTile(i, j) } state.clear() },
  }
}
