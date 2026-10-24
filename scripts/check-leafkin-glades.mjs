// Node-side gate for the Leafkin glades on the island (src/v2/layers/settlements.js `hidden`, Rocks `pins`, design/pocket/peoples/dwellings.md): a Leafkin settlement draws no hamlet and keeps no disc clear; its glade is entered through the hollow boulder the Rocks seat at the site's centre.
//
//   node scripts/check-leafkin-glades.mjs     (after npm run bake:v3)

import * as THREE from 'three'
import { SEED } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { SETTLEMENTS, hiddenSites, settlementsOccupyAt } from '../src/v2/layers/settlements.js'
import { buildSettlement } from '../src/v2/render/dwellings/index.js'
import { Rocks } from '../src/v2/render/rocks.js'
import { SharedCards } from '../src/v2/render/shared-cards.js'
import { buildTextureArray } from '../src/textures.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const w = await loadIslandField(SEED)
const { heightmap: hm, layers, field, coast, biome } = w
const surface = (x, z) => field.heightAt(x, z)
const { settlements } = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })

// --- the layer ---
const leafkin = settlements.filter((s) => s.people === 'leafkin')
const hidden = hiddenSites(settlements)
check(leafkin.length >= 2 && hidden.length === leafkin.length && hidden.every((s) => s.people === 'leafkin'), 'every Leafkin site, and only those, is hidden', `${hidden.length} of ${settlements.length} sites`)
check(leafkin.every((s) => !settlementsOccupyAt(settlements, s.x, s.z, 0)), 'a hidden site holds no disc clear of trees and rocks')
const drawn = settlements.find((s) => !SETTLEMENTS[s.people].hidden)
check(settlementsOccupyAt(settlements, drawn.x, drawn.z, 0), 'a drawn people\'s site still does', drawn.id)
let threw = false
try { buildSettlement(leafkin[0], { ground: surface, level: () => null }) } catch { threw = true }
check(threw, 'a Leafkin site has no dwellings to build')

// --- the boulders ---
const water = {
  levelAt: (x, z) => layers.waterLevelAt(x, z),
  isSubmerged: (x, z) => coast.at(x, z) < 0,
  shoreDistAt: (x, z, reach) => Math.min(reach, Math.max(-reach, coast.at(x, z))),
}
const texArray = buildTextureArray()
const grow = (pins, at) => {
  const rocks = new Rocks(new THREE.Scene(), field, water, layers, texArray, { seed: SEED, pins, cards: new SharedCards(16384) })
  rocks.place(at.x, at.z)
  return rocks
}
const buf = new Float32Array(256 * 5)
const listed = (rocks, at) => {
  const n = rocks.hollowsInto(at.x - 600, at.z - 600, at.x + 600, at.z + 600, buf)
  return Array.from({ length: n }, (_, k) => ({ x: buf[k * 5], z: buf[k * 5 + 2] }))
}
for (const s of leafkin) {
  const pinned = listed(grow(hidden.map((h) => [h.x, h.z]), s), s)
  const near = Math.min(...pinned.map((p) => Math.hypot(p.x - s.x, p.z - s.z)))
  check(near <= 12, `${s.id} has an entrance boulder at its centre`, `${near.toFixed(1)} m off, ${pinned.length} in 1.2 km`)
  const bare = listed(grow([], s), s)
  check(bare.every((p) => Math.hypot(p.x - s.x, p.z - s.z) > 12), `${s.id} has none without its pin`, `${bare.length} in 1.2 km`)
}

console.log(failures ? `\n${failures} failed` : '\nall ok')
process.exit(failures ? 1 : 0)
