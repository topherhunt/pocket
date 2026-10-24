// The baked island's wildlife queries, for gates that run a WildWorld headless. Needs `npm run bake:v3`.

import { readFileSync } from 'node:fs'

import { TierField, safeThreads } from '../../src/pocket/danger.js'
import { WaterIndex, siteQuery } from '../../src/pocket/spawn.js'
import { WildWorld } from '../../src/pocket/wild-world.js'
import { SEED } from '../../src/v2/config.js'
import { planWorld } from '../../src/v2/layers/world-plan.js'
import { BiomeField } from '../../src/v2/layers/biome.js'
import { BiomeQuery } from '../../src/v3/query.js'
import { BIOMES } from '../../src/v3/biomes.js'
import { swampHabitat } from '../../src/v3/swamp.js'
import { loadIslandField } from './island-field.mjs'

export const rosterBodies = () => JSON.parse(readFileSync(new URL('../../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms

export async function loadWildIsland() {
  const { island, doc: layerDoc, heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
  const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
  const threads = safeThreads({ roads: plan.roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts), towns: plan.townPlan.towns })
  const cover = new BiomeField({ seed: SEED, ground: field })
  const biomes = new BiomeQuery(island.ground, island.n, island.cell)
  const tiers = new TierField(biomes, BIOMES.map((b) => b.id))
  const height = (x, z) => field.heightAt(x, z)
  const habitat = swampHabitat(field, { waterLevel: (x, z) => layers.waterLevelAt(x, z), water: new WaterIndex(layerDoc) })
  const site = siteQuery({ biome, tier: (x, z) => tiers.at(x, z), coastM: (x, z) => coast.at(x, z), roadM: threads.roadM, townM: threads.townM, height,
    snowLine: (x, z) => layers.snowLineAt(x, z), waterLevel: habitat.waterLevel, cover: (x, z) => cover.coverAt(x, z), water: habitat.water, opening: plan.spawn })
  const queries = { site, roadM: threads.roadM, coastM: (x, z) => coast.at(x, z), height, waterLevel: habitat.waterLevel }
  return { ...queries, island, coast, plan, threads, field, layers, biome, newWorld: (opts = {}) => new WildWorld({ seed: SEED, bodies: rosterBodies(), ...queries, ...opts }) }
}
