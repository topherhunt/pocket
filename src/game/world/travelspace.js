// The travelspace as a mesh (design/pocket/systems/v5-client.md §C Portals): the island model from travel-model.js as one vertex-coloured draw, and every portal as a small Old Ones doorway (dark angular stone, a rune inlay in its element's colour) in a second draw. A portal's inlay and pane burn once opened and are dark before; the doorways stand at their real positions at 1/SPACE.scale. About 7k triangles in two draws.

import { SPACE, sealOf } from '../play/portals.js'
import { RUNE_COLOR } from './landmarks.js'
import { modelHeight } from './travel-model.js'

/** Half-diagonal of a doorway, travelspace metres. */
export const DOOR_R = 0.55
const BAR = 0.16
const DEPTH = 0.2
const STONE = [0.1, 0.1, 0.115]
const SHUT_PANE = [0.01, 0.01, 0.015]
const LIGHT = [0.3, 0.8, 0.5]

const diamond = (r) => [[0, r], [r, 0], [0, -r], [-r, 0]]
const trace = (path, pts) => pts.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)))

/** The model as an indexed mesh: heights on the lattice, colours per point, cells split along the anti-diagonal as modelHeight reads them. */
function terrainGeometry(THREE, m) {
  const W = m.nx + 1, N = W * (m.nz + 1)
  const pos = new Float32Array(N * 3), index = new Uint32Array(m.nx * m.nz * 6)
  for (let j = 0; j <= m.nz; j++) for (let i = 0; i <= m.nx; i++) {
    const k = j * W + i
    pos.set([i * m.cell, m.h[k] + (m.h[k] === 0 ? 0.02 : 0), j * m.cell], k * 3)
  }
  let o = 0
  for (let j = 0; j < m.nz; j++) for (let i = 0; i < m.nx; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1
    index.set([a, c, b, d, b, c], o)
    o += 6
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(m.rgb), 3))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  g.computeVertexNormals()
  return g
}

// One doorway's parts as non-indexed geometry with baked vertex colours, shaded by face normal against LIGHT, standing at local (x, y, z) facing `yaw`.
function doorway(THREE, at, yaw, lit, tint) {
  const ring = (outer, bar) => {
    const shape = new THREE.Shape()
    trace(shape, diamond(outer))
    const hole = new THREE.Path()
    trace(hole, diamond(outer - bar * Math.SQRT2))
    shape.holes.push(hole)
    return new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false }).translate(0, 0, -DEPTH / 2)
  }
  const pane = new THREE.ShapeGeometry(new THREE.Shape(diamond(DOOR_R - BAR * Math.SQRT1_2)))
  const rune = ring(DOOR_R - BAR * 0.9, BAR * 0.45).translate(0, 0, DEPTH * 0.12)
  const glow = new THREE.Color(RUNE_COLOR[tint]).toArray()
  const paneRgb = lit ? glow.map((c) => c * 0.35) : SHUT_PANE
  const runeRgb = lit ? glow : glow.map((c) => c * 0.12)
  const parts = [[ring(DOOR_R, BAR), STONE], [pane, paneRgb], [rune, runeRgb]]
  const light = new THREE.Vector3(...LIGHT).normalize()
  const turn = new THREE.Matrix4().makeRotationY(yaw).setPosition(...at)
  const pos = [], col = []
  for (const [geo, rgb] of parts) {
    const g = (geo.index === null ? geo : geo.toNonIndexed()).applyMatrix4(turn)
    g.computeVertexNormals()
    const p = g.getAttribute('position'), n = g.getAttribute('normal')
    for (let v = 0; v < p.count; v++) {
      const shade = 0.55 + 0.45 * Math.max(0, n.getX(v) * light.x + n.getY(v) * light.y + n.getZ(v) * light.z)
      pos.push(p.getX(v), p.getY(v), p.getZ(v))
      col.push(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade)
    }
    geo.dispose(); g.dispose()
  }
  return { pos, col }
}

/**
 * Adds the model and the doorways to `scene` as one group at (SPACE.x, 0, SPACE.z), hidden until `update` is told she is in the travelspace. `model` is travel-model.js's buildModel result; `opened()` the Set of opened portal ids.
 * Returns `{ group, draws, update(active), dispose() }`; the doorway mesh is rebuilt when `opened()` changes.
 */
export function mountTravelspace({ THREE, scene, world, model, opened }) {
  const group = new THREE.Group()
  group.name = 'travelspace'
  group.position.set(model.ox, 0, model.oz)
  group.visible = false
  const terrain = new THREE.Mesh(terrainGeometry(THREE, model), new THREE.MeshLambertMaterial({ vertexColors: true }))
  terrain.name = 'model'
  const doorMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  let doors = null, key = null
  group.add(terrain)
  scene.add(group)

  const rebuild = (set) => {
    const pos = [], col = []
    for (const p of world.places.portals) {
      const box = world.roomBounds.find((b) => b.room === p.room)
      if (box === undefined) throw new Error(`mountTravelspace: portal ${p.id} room ${p.room} has no bounds`)
      const x = p.x / SPACE.scale + SPACE.x - model.ox, z = p.z / SPACE.scale + SPACE.z - model.oz
      const yaw = Math.atan2((box.x0 + box.x1) / 2 - p.x, (box.z0 + box.z1) / 2 - p.z)
      const d = doorway(THREE, [x, modelHeight(model, x + model.ox, z + model.oz) + DOOR_R, z], yaw, set.has(p.id), sealOf(p).element)
      pos.push(...d.pos)
      col.push(...d.col)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    if (doors !== null) { group.remove(doors); doors.geometry.dispose() }
    doors = new THREE.Mesh(g, doorMaterial)
    doors.name = 'doorways'
    group.add(doors)
  }

  return {
    group,
    draws: 2,
    update(active) {
      group.visible = active
      if (!active) return
      const set = opened()
      const k = [...set].sort().join()
      if (k !== key) { key = k; rebuild(set) }
    },
    dispose() {
      scene.remove(group)
      terrain.geometry.dispose(); terrain.material.dispose()
      if (doors !== null) doors.geometry.dispose()
      doorMaterial.dispose()
    },
  }
}
