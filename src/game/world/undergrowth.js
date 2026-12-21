// Ground cover generated round the head from the bake's walk columns and cover raster: blade-clump grass (one InstancedMesh) and ferns (LOD0 mesh near, a far card in the shared pool past it). Placement is a pure function of the world seed and the cell, so two clients agree. Nothing grows on roads, door lanes, corrupt ground, water, beaches, walls or inside a safe disc (town, settlement, vault). Design: design/pocket/systems/v5-client.md §B Foliage.
import THREE from '../../three-instance.js'
import { hash32 } from '../../sim/score.js'
import { TILE, NONE, FLAG, tileName } from '../../world/format.js'
import { decodeRaster, rasterAt } from '../../world/raster.js'
import { styleOf } from '../../v5/style.js'
import { KIND } from '../../v5/sculpt.js'
import { buildBladeClump, createBladeMaterial } from '../../props/grass-blades.js'
import { PropArena } from '../../v2/render/prop-arena.js'
import { chestsOf } from '../play/sites.js'

export const GRASS = Object.freeze({ cell: 1.3, radius: 22, fadeM: 6, cap: 2200 })
export const FERN = Object.freeze({ cell: 2.4, radius: 60, meshRadius: 26, cap: 500, cardCap: 500 })
const MOVE_M = 2.5
const TURN = 0.26
const CONE = Math.cos(1.3) // half angle about 75 degrees
const CONE_NEAR_M = 6
const CHEST_M = 0.95 // bare round a treasure chest: half its width and a clump's reach, or blades stand up through its floor
const BEACH_M = 0.9 // surface this close to the sea is sand, not meadow
const GROUND_KINDS = new Set([KIND.FLOOR, KIND.THICKET, KIND.SLOPE])
const SKIP_FLAGS = FLAG.corrupt | FLAG.road | FLAG.door

// Probability a cell holds a clump by biome; a desert holds almost none, a snowfield dry tufts (design/pocket/flora/scatter.md UNDERGROWTH).
const GRASS_P = { forest: 0.8, jungle: 0.65, swamp: 0.5, snow: 0.1, canyon: 0.12, desert: 0.04 }
const FERN_P = { forest: 0.22, jungle: 0.4, swamp: 0.2, snow: 0, canyon: 0, desert: 0 }
const DRY = [0.55, 0.58, 0.5] // snow-country tufts: the snow layer itself is white

const u01 = (...v) => (hash32(...v) >>> 0) / 4294967296

/** `art` is foliage-art.js's result. Returns the undergrowth view; `update(head, fx, fz)` once a frame, `fx, fz` the unit heading. */
export function createUndergrowth({ scene, source, art, lighting }) {
  const group = new THREE.Group()
  group.name = 'undergrowth'
  scene.add(group)
  const none = { update() {}, instances: () => 0, tris: () => 0, draws: () => 0, cards: () => 0, stats: () => ({}) }
  if (source === null) return none

  const { tiles, world, manifest } = source
  const seed = world.seed
  const biomeOfRoom = new Map(world.graph.rooms.map((r) => [r.id, r.biome]))
  const safe = Object.values(world.places.safe).flat()
  const chests = chestsOf(world)
  let near = [] // the chests ground cover may reach about the head
  const sea = manifest.sea
  let cover = null
  fetch(`${source.base}cover.bin`).then((r) => { if (!r.ok) throw new Error(`cover.bin: HTTP ${r.status}`); return r.arrayBuffer() }).then((b) => { cover = decodeRaster(new Uint8Array(b)) })
  const coverAt = (x, z) => {
    if (cover === null) return 0
    const r = cover
    return x < r.x0 || z < r.z0 || x >= r.x0 + r.w * r.cell || z >= r.z0 + r.h * r.cell ? 0 : rasterAt(r, x, z) / 255
  }

  // ---- grass
  const blade = buildBladeClump({}, 1)
  const tip = new THREE.InstancedBufferAttribute(new Float32Array(GRASS.cap).fill(1), 1)
  blade.setAttribute('aTipMul', tip)
  const bladeMaterial = createBladeMaterial({ wind: true })
  if (lighting !== null) lighting.patch(bladeMaterial, { mode: 'vertex', cacheKey: 'game-grass' })
  const grass = new THREE.InstancedMesh(blade, bladeMaterial, GRASS.cap)
  grass.name = 'grass'
  grass.frustumCulled = false
  grass.count = 0
  grass.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  grass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(GRASS.cap * 3).fill(1), 3)
  grass.instanceColor.setUsage(THREE.DynamicDrawUsage)
  group.add(grass)
  const bladeTris = blade.attributes.position.count / 3

  // ---- ferns
  const fernArt = art.species.get('fern')
  if (fernArt === undefined) throw new Error('undergrowth: foliage art has no fern')
  const fern = new THREE.InstancedMesh(fernArt.geometry, art.material, FERN.cap)
  fern.name = 'ferns'
  fern.frustumCulled = false
  fern.count = 0
  fern.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  group.add(fern)
  const fernCards = PropArena.over(art.cards.meshes, FERN.cardCap, 'fern-cards')
  for (let i = 0; i < FERN.cardCap; i++) { fernCards.addInstance(0); fernCards.setVisibleAt(i, false) }
  art.cards.claim('ferns', FERN.cardCap)
  let fernCardN = 0

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), col = new THREE.Color(), white = new THREE.Color(1, 1, 1)
  const UP = new THREE.Vector3(0, 1, 0)
  const hit = { t: null, c: 0 }

  /** Column of whole-metre point (X, Z) in a resident tile into `hit`; false when its tile is not resident. */
  const column = (X, Z) => {
    const i = Math.floor(X / TILE), j = Math.floor(Z / TILE)
    const t = tiles.get(tileName(i, j))
    if (t === undefined) return false
    hit.t = t
    hit.c = (Z - j * TILE) * TILE + (X - i * TILE)
    return true
  }
  const topOf = (t, c) => (t.start[c + 1] > t.start[c] ? t.top[t.start[c + 1] - 1] : NaN)

  /** Surface height at (x, z) from the four columns about it, or NaN when one is missing. */
  const surface = (x, z) => {
    const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0
    const h = [0, 0, 0, 0]
    for (let k = 0; k < 4; k++) {
      if (!column(x0 + (k & 1), z0 + (k >> 1))) return NaN
      h[k] = topOf(hit.t, hit.c)
      if (Number.isNaN(h[k])) return NaN
    }
    return (h[0] * (1 - fx) + h[1] * fx) * (1 - fz) + (h[2] * (1 - fx) + h[3] * fx) * fz
  }

  /** The biome at (x, z) if ground cover may grow there, else null. Leaves the surface height in `spot.y`. */
  const spot = { y: 0 }
  const growsAt = (x, z) => {
    if (!column(Math.round(x), Math.round(z))) return null
    const { t, c } = hit
    if (!GROUND_KINDS.has(t.kind[c]) || (t.flags[c] & SKIP_FLAGS) !== 0 || t.water[c] !== NONE || t.region[c] === NONE) return null
    const y = surface(x, z)
    if (Number.isNaN(y) || y < sea + BEACH_M) return null
    for (const s of safe) if ((x - s.x) ** 2 + (z - s.z) ** 2 < s.r * s.r) return null
    for (const c of near) if ((x - c.x) ** 2 + (z - c.z) ** 2 < CHEST_M * CHEST_M) return null
    spot.y = y
    const biome = biomeOfRoom.get(t.region[c])
    if (biome === undefined) throw new Error(`undergrowth: region ${t.region[c]} is not a room of the world`)
    return biome
  }

  const inView = (dx, dz, d, fx, fz, near) => d <= near || (dx * fx + dz * fz) / d >= CONE

  function growGrass(head, fx, fz) {
    const R = GRASS.radius
    let n = 0
    for (let iz = Math.floor((head.z - R) / GRASS.cell); iz <= Math.floor((head.z + R) / GRASS.cell) && n < GRASS.cap; iz++) {
      for (let ix = Math.floor((head.x - R) / GRASS.cell); ix <= Math.floor((head.x + R) / GRASS.cell) && n < GRASS.cap; ix++) {
        const h = hash32(seed, ix, iz, 0x6a)
        const x = (ix + ((h & 255) + 0.5) / 256) * GRASS.cell, z = (iz + (((h >>> 8) & 255) + 0.5) / 256) * GRASS.cell
        const dx = x - head.x, dz = z - head.z, d = Math.hypot(dx, dz)
        if (d >= R || !inView(dx, dz, d, fx, fz, CONE_NEAR_M)) continue
        const biome = growsAt(x, z)
        if (biome === null) continue
        if (((h >>> 16) & 255) / 256 >= GRASS_P[biome] * (1 - 0.5 * coverAt(x, z))) continue
        const size = (0.8 + 0.5 * (((h >>> 24) & 255) / 256)) * Math.min(1, (R - d) / GRASS.fadeM)
        grass.setMatrixAt(n, m4.compose(p3.set(x, spot.y - 0.03, z), q.setFromAxisAngle(UP, (h & 0xffff) / 0xffff * Math.PI * 2), s3.set(size, size, size)))
        const look = biome === 'snow' ? DRY : styleOf(biome).look.grass
        const shade = 0.85 + 0.3 * u01(seed, ix, iz, 0x6b)
        grass.setColorAt(n, col.setRGB(look[0] * shade, look[1] * shade, look[2] * shade))
        tip.array[n] = 0.9 + 0.2 * u01(seed, ix, iz, 0x6c)
        n++
      }
    }
    grass.count = n
    grass.visible = n > 0
    grass.instanceMatrix.needsUpdate = true
    grass.instanceColor.needsUpdate = true
    tip.needsUpdate = true
  }

  function growFerns(head, fx, fz) {
    const R = FERN.radius
    let nm = 0, nc = 0
    for (let iz = Math.floor((head.z - R) / FERN.cell); iz <= Math.floor((head.z + R) / FERN.cell); iz++) {
      for (let ix = Math.floor((head.x - R) / FERN.cell); ix <= Math.floor((head.x + R) / FERN.cell); ix++) {
        const h = hash32(seed, ix, iz, 0x7a)
        const x = (ix + ((h & 255) + 0.5) / 256) * FERN.cell, z = (iz + (((h >>> 8) & 255) + 0.5) / 256) * FERN.cell
        const dx = x - head.x, dz = z - head.z, d = Math.hypot(dx, dz)
        if (d >= R || !inView(dx, dz, d, fx, fz, CONE_NEAR_M)) continue
        const mesh = d < FERN.meshRadius
        if (mesh ? nm >= FERN.cap : nc >= FERN.cardCap) continue
        const biome = growsAt(x, z)
        if (biome === null) continue
        if (((h >>> 16) & 255) / 256 >= FERN_P[biome] * (0.5 + coverAt(x, z))) continue
        const size = 1 + 0.9 * (((h >>> 24) & 255) / 256)
        p3.set(x, spot.y - 0.02, z)
        s3.set(size, size, size)
        if (mesh) {
          fern.setMatrixAt(nm++, m4.compose(p3, q.setFromAxisAngle(UP, (h & 0xffff) / 0xffff * Math.PI * 2), s3))
        } else {
          fernCards.setLayerShiftAt(nc, fernArt.picture)
          fernCards.setMatrixAt(nc, m4.compose(p3, q.identity(), s3))
          fernCards.setColorAt(nc, white)
          fernCards.setVisibleAt(nc, true)
          nc++
        }
      }
    }
    for (let k = nc; k < fernCardN; k++) fernCards.setVisibleAt(k, false)
    fernCardN = nc
    fern.count = nm
    fern.visible = nm > 0
    fern.instanceMatrix.needsUpdate = true
  }

  let at = null
  let tileCount = -1
  return {
    update(head, fx, fz) {
      bladeMaterial.userData.uniforms.uTime.value = performance.now() / 1000
      const yaw = Math.atan2(fx, fz)
      const dyaw = at === null ? 0 : Math.abs(Math.atan2(Math.sin(yaw - at.yaw), Math.cos(yaw - at.yaw)))
      if (at !== null && tiles.size === tileCount && Math.hypot(head.x - at.x, head.z - at.z) < MOVE_M && dyaw < TURN) return
      near = chests.filter((c) => Math.hypot(c.x - head.x, c.z - head.z) < FERN.radius + CHEST_M)
      growGrass(head, fx, fz)
      growFerns(head, fx, fz)
      at = { x: head.x, z: head.z, yaw }
      tileCount = tiles.size
    },
    instances: () => grass.count + fern.count + fernCardN,
    tris: () => grass.count * bladeTris + fern.count * fernArt.tris + fernCardN * 2,
    draws: () => (grass.count > 0 ? 1 : 0) + (fern.count > 0 ? 1 : 0),
    cards: () => fernCardN,
    stats: () => ({ grass: grass.count, ferns: fern.count, fernCards: fernCardN }),
  }
}
