// Node-side gate for towns sited on the v3 island (src/v2/layers/towns.js with src/v3/coast.js; bible §2: villages within 1 km of the sea). The client does not boot the island with towns yet, so this is the only place they stand on it.
//
//   node scripts/check-towns-island.mjs

import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_DEFAULTS } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { TOWN, planTowns } from '../src/v2/layers/towns.js'
import { generate } from '../src/v3/generate.js'
import { FineJitter } from '../src/v3/fine.js'
import { CoastDistance } from '../src/v3/coast.js'
import { BIOMES } from '../src/v3/biomes.js'
import { BiomeQuery } from '../src/v3/query.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// Built as src/v3/main.js builds it.
const a = generate({ seed: SEED })
const hm = Heightmap.fromRaw({ width: a.n, height: a.n, data: a.height, meta: a.meta })
const layers = Layers.deserialize(a.doc)
const field = new V2Height({ heightmap: hm, layers, seed: SEED, relief: RELIEF_DEFAULTS, detail: new FineJitter({ seed: SEED, cell: a.cell }) })
const coast = new CoastDistance(a.height, a.n, a.cell)

const t0 = performance.now()
const { towns } = planTowns({ ground: (x, z) => hm.sample(x, z), surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, coast: (x, z) => coast.at(x, z) })
const ms = performance.now() - t0
check(towns.length >= 6, 'the island holds a ring of coastal towns', `${towns.length} in ${ms.toFixed(0)} ms`)

const off = towns.map((t) => ({ t, d: coast.at(t.x, t.z) }))
const far = off.filter(({ d }) => d > TOWN.site.coastMax)
const wet = off.filter(({ d }) => d < 0)
check(far.length === 0, `every town centre within ${TOWN.site.coastMax} m of the sea`, far.length ? far.map(({ t, d }) => `(${t.x}, ${t.z}) ${d.toFixed(0)} m`).join(', ') : `furthest ${Math.max(...off.map(({ d }) => d)).toFixed(0)} m`)
check(wet.length === 0, 'no town centre at sea', `nearest the water ${Math.min(...off.map(({ d }) => d)).toFixed(0)} m inland`)
const buildings = towns.flatMap((t) => t.buildings)
const soaked = buildings.filter((b) => coast.at(b.x, b.z) < 0)
check(soaked.length === 0, 'no building stands in the sea', `${soaked.length} of ${buildings.length}`)

// Spread round the coast rather than bunched on one shore: every quadrant of bearings from the island's middle holds a town.
const quads = new Set(towns.map((t) => Math.floor(((Math.atan2(t.z, t.x) + Math.PI) / (2 * Math.PI)) * 4) % 4))
check(quads.size === 4, 'towns stand on every side of the island', `${quads.size} of 4 quadrants`)

// A town's biome sets its style (pocket/architecture/styles.md), and the opening ends at a forest coast village (bible §7).
const biomes = new BiomeQuery(a.ground, a.n, a.cell)
const census = {}
for (const t of towns) {
  const id = BIOMES[biomes.at(t.x, t.z)].id
  census[id] = (census[id] ?? 0) + 1
}
check(census.forest > 0, 'a forest coast village stands for the opening', Object.entries(census).map(([id, k]) => `${id} ${k}`).join(', '))

console.log(failures ? `\n${failures} check(s) failed` : '\nall island town checks pass')
process.exit(failures ? 1 : 0)
