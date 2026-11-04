// Props for every town in world.json (design/pocket/systems/v5-client.md §C Towns): a market ring round the plaza from the biome's kit and a few crates and barrels at each door. Layout is pure and seeded; Wrecks.groups draws the pieces.

import { KITS, TOWN_PROPS } from '../../v2/render/town-props.js'

const RING_M = [1.5, 5] // metres past the plaza's edge, nearest to farthest
const DOORSTEP_M = 1.6 // metres out from the door step
const CLEAR_M = 1 // the market's keep-out beyond a building's footprint
const CLUTTER_EVERY = 2 // every n-th building gets doorstep clutter
const TRIES = 12

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Whether (x, z) lies within `margin` metres of any of the town's building footprints (the roofs' extent). */
export function insideBuilding(town, x, z, margin) {
  return town.buildings.some((b) => {
    const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw)
    const lx = dx * c - dz * s, lz = dx * s + dz * c
    const [x0, x1, z0, z1] = b.box
    return lx > x0 - margin && lx < x1 + margin && lz > z0 - margin && lz < z1 + margin
  })
}

/** One town's pieces as Wrecks.groups takes them: { id, x, z, pieces: [{ id, x, z, yaw, roll, sink, r }] }. */
export function layTownProps(town, index) {
  const kit = KITS[town.biome]
  if (kit === undefined) throw new Error(`town-props: no kit for the biome ${town.biome}`)
  const rand = rng(town.buildings[0].seed ^ (index * 7919))
  const { plaza } = town
  const pieces = []
  const put = (id, x, z, yaw) => {
    if (TOWN_PROPS[id] === undefined) throw new Error(`town-props: ${town.id}'s kit names ${id}, which TOWN_PROPS lacks`)
    pieces.push({ id, x, z, yaw, roll: 0, sink: 0.02, r: TOWN_PROPS[id].size / 2 })
  }
  const market = kit.market.flatMap(([id, n]) => Array.from({ length: n }, () => id))
  market.forEach((id, k) => {
    for (let t = 0; t < TRIES; t++) {
      const a = ((k + rand() * 0.8) / market.length) * Math.PI * 2
      const d = plaza.r + RING_M[0] + rand() * (RING_M[1] - RING_M[0])
      const x = plaza.x + Math.sin(a) * d, z = plaza.z + Math.cos(a) * d
      if (insideBuilding(town, x, z, CLEAR_M)) continue
      put(id, x, z, Math.atan2(plaza.x - x, plaza.z - z))
      return
    }
  })
  town.buildings.forEach((b, k) => {
    if (k % CLUTTER_EVERY !== 0) return
    const nx = Math.sin(b.yaw), nz = Math.cos(b.yaw)
    for (let n = 0; n < 2; n++) {
      const id = kit.clutter[Math.floor(rand() * kit.clutter.length)]
      const side = (n === 0 ? -1 : 1) * (0.9 + rand() * 0.8)
      const x = b.door.x + nx * DOORSTEP_M + nz * side, z = b.door.z + nz * DOORSTEP_M - nx * side
      if (insideBuilding(town, x, z, 0)) continue
      put(id, x, z, rand() * Math.PI * 2)
    }
  })
  return { id: `props-${town.id}`, x: town.x, z: town.z, pieces }
}
