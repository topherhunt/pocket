import { BIOMES } from './biomes.js'
import { PALETTES } from '../v2/caves/regions.js'
import { clamp01, smoothstep } from '../sim/mathx.js'

// THE CAVERN QUERY (bible §2, DESIGN §31 Caverns): what a cave system under (x, z) is like, for `planCave`'s `ground` option. `deep` 0..1 is how hard its passages fall (graph.js), 0 at the coast and 1 under the massif; `palettes` are the region looks the biome above allows (regions.js PALETTES indices); `tier` is the surface biome's tier plus one, since underground is a tier harder than the ground over it.
export const CAVERNS = { inland: 2400, mix: 0.25 }

// Bible §2's progression: forest, then swamp and canyon, jungle and desert, snow; caverns are the tier past each.
const TIER = { forest: 1, swamp: 2, canyon: 2, jungle: 3, desert: 3, snow: 4 }
const LOOKS = {
  snow: ['pale limestone', 'grey rocky', 'blue-grey mushroom'],
  forest: ['grey rocky', 'blue-grey mushroom', 'green damp'],
  jungle: ['green damp', 'pale limestone', 'old ruin'],
  swamp: ['green damp', 'blue-grey mushroom', 'dusty brown'],
  canyon: ['dusty brown', 'rust red', 'old ruin'],
  desert: ['rust red', 'dusty brown', 'old ruin'],
}
const LOOK_INDEX = BIOMES.map((b) => {
  if (!LOOKS[b.id] || !TIER[b.id]) throw new Error(`caverns: biome ${b.id} has no looks or tier`)
  return LOOKS[b.id].map((name) => {
    const p = PALETTES.findIndex((q) => q.name === name)
    if (p < 0) throw new Error(`caverns: no cave palette named ${name}`)
    return p
  })
})
const SNOW = BIOMES.findIndex((b) => b.id === 'snow')

export class CavernQuery {
  /** `biomes` is a BiomeQuery and `coast` a CoastDistance over the same island. */
  constructor(biomes, coast) {
    this.biomes = biomes
    this.coast = coast
    this.w = new Float32Array(BIOMES.length)
  }

  /** The system under a world point inside the box: `{ biome, deep, tier, palettes }`. Every class with CAVERNS.mix of the ground there lends its looks, so a system under a border wears both sides. */
  at(x, z) {
    const biome = this.biomes.at(x, z, this.w)
    const deep = clamp01(Math.max(smoothstep(0, CAVERNS.inland, this.coast.at(x, z)), this.w[SNOW]))
    const palettes = new Set(LOOK_INDEX[biome])
    for (let c = 0; c < BIOMES.length; c++) if (this.w[c] >= CAVERNS.mix) for (const p of LOOK_INDEX[c]) palettes.add(p)
    return { biome: BIOMES[biome].id, deep, tier: TIER[BIOMES[biome].id] + 1, palettes: [...palettes].sort((a, b) => a - b) }
  }
}
