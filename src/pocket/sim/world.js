// The island as the journey sim walks it (design/pocket/systems/playtest-sim.md): the real signals (biome, blended tier, coast, road and town distances, the opening ring) at any point, a stand-in for the ones the bake holds (cover, slope, water), and the grounds, towns and route a player picks between. Built from scripts/lib/island-places.mjs, so the sim needs the baked island.

import { SPAWN, cellGroup } from '../spawn.js'
import { START_RING, dangerAt } from '../danger.js'
import { WOODED } from '../habitat.js'
import { smoothstep } from '../../sim/mathx.js'

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// A smooth-enough 0..1 field from integer cell hashes: cover, slope and the snow line have no signal here, so each 100 m square gets a stable draw.
function noise(seed, i, j, salt) {
  let h = Math.imul((seed ^ Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b) ^ salt) >>> 0, 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
}
const SQUARE = 100

/** `island` is islandPlaces()'s answer. */
export function createWorld(island, seed) {
  const { places, spawn, towns, coast, tiers, threads, biome, zones, vault } = island
  const surface = places.filter((p) => !p.cave)
  const caves = places.filter((p) => p.cave)
  const opening = { x: spawn.x, z: spawn.z }

  /** The signals spawn.js reads at a surface point; `cover`, `steep` and `high` are the stand-ins, water is never near. `onRoad` reads the road as underfoot. */
  const siteOf = (onRoad) => (x, z) => {
    const b = biome(x, z), coastM = coast.at(x, z), roadM = onRoad ? 0 : threads.roadM(x, z), townM = threads.townM(x, z)
    const i = Math.floor(x / SQUARE), j = Math.floor(z / SQUARE)
    const steep = noise(seed, i, j, 1) < 0.15 ? 0.6 : 0.05 * noise(seed, i, j, 2)
    const s = { x, z, biome: b, tier: coastM < 0 ? null : tiers.at(x, z), cave: false, ring: dist({ x, z }, opening) <= START_RING.m, coastM, roadM, townM,
      cover: WOODED.includes(b) ? 0.3 + 0.7 * noise(seed, i, j, 3) : 0, steep, high: b === 'snow' ? noise(seed, i, j, 4) * 0.6 : 0, waterM: 100, water: null, dry: 1, wx: x, wz: z }
    s.far = smoothstep(...SPAWN.far, Math.min(s.coastM, s.roadM, s.townM))
    s.tuck = Math.max(s.cover, steep > 0.5 ? 0.6 : 0)
    return s
  }

  const site = siteOf(false), roadSite = siteOf(true)

  /** The group in cell (i, j) of a surface ground on `time`, or null; `onRoad` for a cell on the road between towns. */
  const surfaceGroup = (i, j, time, onRoad = false) => cellGroup(seed, onRoad ? roadSite : site, i, j, time)

  /** The group in cave chamber `k` of a cave ground on `time`, or null: its depth varies about the mouth's. */
  const caveGroup = (ground, k, time) => {
    const deep = Math.min(1, Math.max(0, ground.deep * (0.6 + 0.8 * noise(seed, k, ground.index, 5))))
    return cellGroup(seed, () => ({ x: ground.x, z: ground.z, biome: ground.biome, tier: ground.tier, cave: true, ring: false, coastM: ground.coastM, roadM: Infinity, townM: Infinity, deep, cover: 0, steep: 0, high: 0, waterM: 100, water: null, dry: 1, far: 0, tuck: 1, wx: ground.x, wz: ground.z }), k, ground.index, time)
  }
  caves.forEach((c, index) => { c.index = index })

  /** The ring ground: the opening cove. */
  const ring = { x: spawn.x, z: spawn.z, biome: biome(spawn.x, spawn.z), danger: 0, cave: false, ring: true }

  const byDanger = [...surface, ...caves].sort((a, b) => a.danger - b.danger)

  // Towns nearest the cove first: the first village, then the maker's.
  const near = [...towns].sort((a, b) => dist(a, opening) - dist(b, opening))
  const nearestTown = (p) => towns.reduce((best, t) => (dist(t, p) < dist(best, p) ? t : best), towns[0])

  /** The danger of the road to `to` from `from`, sampled every 64 m: what a trainer's party and a road fight are rolled at. */
  const roadDanger = (from, to) => {
    const n = Math.max(1, Math.ceil(dist(from, to) / 64))
    let sum = 0
    for (let k = 0; k <= n; k++) {
      const x = from.x + ((to.x - from.x) * k) / n, z = from.z + ((to.z - from.z) * k) / n
      const c = coast.at(x, z)
      sum += dangerAt({ tier: tiers.at(x, z), coastM: Math.max(0, c), roadM: 0, townM: threads.townM(x, z) })
    }
    return { danger: sum / (n + 1), biome: biome(from.x, from.z) }
  }

  return { places, zones, vault, surface, caves, byDanger, towns, near, opening, ring, site, surfaceGroup, caveGroup, nearestTown, roadDanger, dist }
}
