// The island's far foliage stays inside its card budget: standing in the heart of each biome, the tree and flora cards (singles and clumps) in any one view number at most CARD_BUDGET. More than that is a law too dense or a cull too loose, not a pool to grow. Lakes are counted as dry ground (a heart may even be one), so the count is a ceiling.

import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { SEED } from '../src/v2/config.js'
import { Trees } from '../src/v2/render/trees.js'
import { LitterCards } from '../src/v2/render/litter-cards.js'
import { buildTextureArray } from '../src/textures.js'
import { loadFloraBank } from '../src/props/flora-bank.js'
import { BiomeQuery } from '../src/v3/query.js'
import { BIOMES } from '../src/v3/biomes.js'
import { loadIslandField } from './lib/island-field.mjs'

const CARD_BUDGET = 1000
// The view counted: a wedge this wide about the heading, every height in it, at HEADINGS headings.
const VIEW_DEG = 110
const HEADINGS = 16
// A biome's heart: a spot whose class owns every sample out to HEART_M.
const HEART_M = 250
const SITES_PER_BIOME = 3

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// loadFloraBank fetches relative to the page; here the page is public/.
globalThis.fetch = async (url) => new Response(readFileSync(new URL(`../public/${url}`, import.meta.url)))

const { island, field, coast } = await loadIslandField(SEED)
const biomes = new BiomeQuery(island.ground, island.n, island.cell)
const bank = await loadFloraBank()
const texArray = buildTextureArray()
// A fresh scatter per site: one moved there would keep the tiles it grew at the last site's distances.
const grow = () => new Trees(new THREE.Scene(), field, { isSubmerged: (x, z) => coast.at(x, z) < 0 }, texArray, {
  seed: SEED, cards: new LitterCards(12288), flora: { bank, biomes, coast },
})

const share = new Float32Array(BIOMES.length)
const owns = (c, x, z) => coast.at(x, z) > 30 && (biomes.at(x, z, share), share[c] > 0.999)
const hearts = BIOMES.flatMap((b, c) => {
  const found = []
  const lim = Math.min(biomes.half, coast.half) - HEART_M
  for (let x = -lim; x <= lim && found.length < SITES_PER_BIOME; x += 157) {
    for (let z = -lim; z <= lim && found.length < SITES_PER_BIOME; z += 157) {
      if (!owns(c, x, z)) continue
      let all = true
      for (let r = HEART_M / 2; r <= HEART_M && all; r += HEART_M / 2) for (let a = 0; a < 8 && all; a++) all = owns(c, x + r * Math.cos(a * Math.PI / 4), z + r * Math.sin(a * Math.PI / 4))
      if (all && found.every((s) => Math.hypot(s.x - x, s.z - z) > 1000)) found.push({ id: b.id, x, z })
    }
  }
  check(found.length > 0, `the island has a ${b.id} heart`, `${found.length} of ${SITES_PER_BIOME}`)
  return found
})

const half = (VIEW_DEG / 2) * Math.PI / 180
for (const s of hearts) {
  const eye = field.heightAt(s.x, s.z) + 1.6
  const flora = grow()
  flora.place(s.x, s.z)
  for (let k = 0; k < 4; k++) flora.update(s.x, eye, s.z)
  const angles = []
  for (const tile of flora.tiles.values()) {
    for (let k = 0; k < tile.n; k++) {
      const i = tile.ids[k]
      const tier = flora.tierAt[i]
      if ((tier === flora.cardTier || tier === flora.clumpTier) && !flora.rim.isHidden(i)) angles.push(Math.atan2(flora.instZ[i] - s.z, flora.instX[i] - s.x))
    }
  }
  let worst = 0
  for (let h = 0; h < HEADINGS; h++) {
    const head = (h / HEADINGS) * 2 * Math.PI
    let n = 0
    for (const a of angles) if (Math.abs(Math.atan2(Math.sin(a - head), Math.cos(a - head))) <= half) n++
    worst = Math.max(worst, n)
  }
  check(worst <= CARD_BUDGET, `at most ${CARD_BUDGET} foliage cards in a ${VIEW_DEG} deg view from the ${s.id} heart at (${s.x.toFixed(0)}, ${s.z.toFixed(0)})`, `${worst} in view, ${angles.length} around`)
}

console.log(failures ? `\n${failures} FAILED` : '\nall flora island checks passed')
process.exit(failures ? 1 : 0)
