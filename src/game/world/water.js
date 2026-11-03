// The swamp water view (v5-client.md §A package format, `.water`): flat sheets at each wet column's level, one translucent vertex-coloured mesh per resident tile. The sea is terrain.js's plane; river water does not exist yet. Standing depth for the walk comes from `.walk`, never from these meshes.
import THREE from '../../three-instance.js'
import { TILE, tileName } from '../../world/format.js'
import { decodeMesh, dequantize } from '../../world/mesh.js'

const OPACITY = 0.72
export const RADIUS_M = 200
const MAX_IN_FLIGHT = 4
const MOVE_EPS_M = 8

const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: OPACITY, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })

/** Island-space BufferGeometry of a `.water` file's bytes. */
export function waterGeometry(bytes) {
  const m = decodeMesh(bytes)
  const { position, normal, color } = dequantize(m)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(position), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(color, (v) => v / 255), 3))
  g.setIndex(new THREE.BufferAttribute(m.index, 1))
  g.computeBoundingSphere()
  return g
}

/** The view alone: tiles are set and dropped by `i,j`. */
export function createWater(scene) {
  const group = new THREE.Group()
  group.name = 'water'
  scene.add(group)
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
      mesh.renderOrder = 1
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

/**
 * Streams the `.water` tiles within RADIUS_M of the head. `source` is loadSource's result (base, manifest), null for the flat stub.
 * `update(head)` once a frame; `idle()` true when nothing is in flight; an HTTP or size mismatch is thrown from the next update.
 */
export function mountWater({ scene, source }) {
  const view = createWater(scene)
  if (source === null) return { ...view, update() {}, idle: () => true, dispose() {} }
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
