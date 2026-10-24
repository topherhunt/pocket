// Real places on the baked v3 island with their danger (src/pocket/danger.js), for the danger gate and the playtest
// sim: a seeded scatter of dry surface points, and a place in each cave system under a mouth. Needs `npm run bake:v3`.

import { SEED, WORLD_HALF } from '../../src/v2/config.js'
import { corruptionAt, planIslandCorruption } from '../../src/pocket/corruption.js'
import { siteVault } from '../../src/pocket/vault.js'
import { planWorld } from '../../src/v2/layers/world-plan.js'
import { BiomeQuery } from '../../src/v3/query.js'
import { CavernQuery } from '../../src/v3/caverns.js'
import { BIOMES } from '../../src/v3/biomes.js'
import { TierField, dangerAt, safeThreads } from '../../src/pocket/danger.js'
import { loadIslandField } from './island-field.mjs'

/** `{ places, spawn, towns, coast, caverns, tiers, threads, biome }`; `threads` and `biome` answer roadM/townM and the biome id at any point; each place is `{ x, z, biome, tier, cave, coastM, roadM, townM, deep, danger }`, `tier` blended. */
export async function islandPlaces({ seed = SEED, surface = 4000 } = {}) {
  const { island, heightmap: hm, layers, field, coast, biome } = await loadIslandField(seed)
  const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface: (x, z) => field.heightAt(x, z), layers, seed, coast: (x, z) => coast.at(x, z), biome })
  const towns = plan.townPlan.towns
  const threads = safeThreads({ roads: plan.roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts), towns })
  const biomes = new BiomeQuery(island.ground, island.n, island.cell)
  const caverns = new CavernQuery(biomes, coast)
  const tiers = new TierField(biomes, BIOMES.map((b) => b.id))

  let s = seed >>> 0 || 1
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  const edge = coast.half - 250 // TierField's outer ring stays in the box
  const places = []
  while (places.length < surface) {
    const x = (rand() * 2 - 1) * edge, z = (rand() * 2 - 1) * edge
    const coastM = coast.at(x, z)
    if (coastM < 0) continue
    const p = { x, z, biome: biome(x, z), tier: tiers.at(x, z), cave: false, coastM, roadM: threads.roadM(x, z), townM: threads.townM(x, z), deep: null }
    places.push({ ...p, danger: dangerAt(p) })
  }
  for (const m of plan.mouths) {
    const c = caverns.at(m.x, m.z)
    const p = { x: m.x, z: m.z, biome: c.biome, tier: tiers.at(m.x, m.z), cave: true, coastM: coast.at(m.x, m.z), roadM: null, townM: null, deep: c.deep }
    places.push({ ...p, danger: dangerAt(p) })
  }
  const surface_ = (x, z) => field.heightAt(x, z)
  const wet = (x, z) => { const l = layers.waterLevelAt(x, z); return l !== null && surface_(x, z) < l + 0.3 }
  const { zones, grid } = planIslandCorruption({ seed, biome, coast, field, layers, towns, opening: plan.spawn, half: WORLD_HALF })
  const avoid = [...plan.settlements, ...towns].map((o) => ({ x: o.x, z: o.z }))
  const vault = siteVault({ half: WORLD_HALF, spawn: plan.spawn, heightAt: surface_, land: (x, z) => coast.at(x, z) >= 0 && !wet(x, z), goo: (x, z) => corruptionAt(grid, x, z) !== null, avoid })
  return { places, spawn: plan.spawn, towns, coast, caverns, tiers, threads, biome, zones, vault }
}
