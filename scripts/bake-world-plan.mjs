// Lays the overworld's towns, roads, cave mouths, labyrinths and trails and writes them as the plan file the client reads instead of laying them (src/v2/layers/world-plan.js): against the shipped v2 world, or with --island against the baked v3 island (npm run bake:v3 first), which also sites the spawn. vite.config.js runs it for `npm run build` and for the dev server.
//
//   node scripts/bake-world-plan.mjs [--island] <out.json>

import { readFileSync, writeFileSync } from 'node:fs'
import { SEED, SPAWN } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_DEFAULTS, RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { applyWorldPlan, packShores, planWorld, packWorldPlan, worldPlanKey } from '../src/v2/layers/world-plan.js'
import { loadIslandField } from './lib/island-field.mjs'

const island = process.argv.includes('--island')
const out = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!out) throw new Error('usage: node scripts/bake-world-plan.mjs [--island] <out.json>')
const t0 = performance.now()
let doc, hm, layers, field, relief, plan
if (island) {
  let coast, biome
  ;({ doc, heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED))
  relief = RELIEF_DEFAULTS
  plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
} else {
  const root = new URL('../public/world/', import.meta.url)
  doc = JSON.parse(readFileSync(new URL('layers.json', root), 'utf8'))
  hm = await Heightmap.read({ path: new URL('height.png', root), metaPath: new URL('height.json', root) })
  layers = Layers.deserialize(structuredClone(doc))
  relief = RELIEF_SHIPPED
  field = new V2Height({ heightmap: hm, layers: new Layers(), seed: SEED, relief })
  field.setLayers(layers)
  plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, spawn: SPAWN })
}
applyWorldPlan(layers, plan)
const shores = packShores(layers, field)
const text = JSON.stringify({ key: worldPlanKey({ doc, relief, seed: SEED, spawn: island ? null : SPAWN }), plan: packWorldPlan(plan), shores })
writeFileSync(out, text)
console.log(`[bake-world-plan] ${island ? 'island' : 'v2'}: ${plan.townPlan.towns.length} towns, ${plan.roadPlan.ways.length} ways, ${Object.keys(shores).length} lake shores, ${(text.length / 1024).toFixed(0)} KB in ${(performance.now() - t0).toFixed(0)} ms -> ${out}`)
