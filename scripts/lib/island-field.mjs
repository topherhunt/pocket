// The v3 island as the game stands on it, read in node from the bake under public/world-v3/<seed>/ (DESIGN §31 step E): the 8 m base with every 2 m tile resident, attached before the V2Height as src/v3/main.js attaches it, the read-time rungs at the tiles' pitch, and the coast and biome queries the world plan sites by. About 72 MB of tiles. Throws when there is no bake for this VERSION; `npm run bake:v3` makes one.

import { readFileSync } from 'node:fs'
import { SEED } from '../../src/v2/config.js'
import { Heightmap } from '../../src/v2/height/heightmap.js'
import { V2Height } from '../../src/v2/height/field.js'
import { RELIEF_DEFAULTS } from '../../src/v2/height/relief.js'
import { Layers } from '../../src/v2/layers/layers.js'
import { BAKE_DIR, openBaked } from '../../src/v3/bake.js'
import { TileStore, tileCount, tileKey } from '../../src/v3/tiles.js'
import { islandDetail } from '../../src/v3/swamp.js'
import { CoastDistance } from '../../src/v3/coast.js'
import { BiomeQuery } from '../../src/v3/query.js'
import { BIOMES } from '../../src/v3/biomes.js'

export const islandDir = (seed) => new URL(`../../public/${BAKE_DIR}/${seed}/`, import.meta.url)

export async function loadIslandField(seed = SEED) {
  const dir = islandDir(seed)
  const get = async (path) => {
    let buf
    try {
      buf = readFileSync(new URL(path, dir))
    } catch (e) {
      if (e.code === 'ENOENT') return new Response(null, { status: 404 })
      throw e
    }
    return new Response(buf, { headers: { 'content-type': path.endsWith('.json') ? 'application/json' : 'application/octet-stream' } })
  }
  const baked = await openBaked({ seed, tune: null, get, root: '.', log: (line) => console.log(`  [bake] ${line}`) })
  if (baked === null) throw new Error(`island-field: no current bake under ${dir.pathname}; run npm run bake:v3`)
  const { result: island, readTile } = baked
  const heightmap = Heightmap.fromRaw({ width: island.n, height: island.n, data: island.height, meta: island.meta })
  const tiles = new TileStore({ cell: island.fineCell })
  for (let tz = 0; tz < tileCount(); tz++) {
    for (let tx = 0; tx < tileCount(); tx++) {
      const data = await readTile(tileKey(tx, tz))
      if (data === null) throw new Error(`island-field: the bake has no tile ${tileKey(tx, tz)}`)
      tiles.put(tileKey(tx, tz), data)
    }
  }
  heightmap.attachTiles(tiles)
  const doc = structuredClone(island.doc)
  const layers = Layers.deserialize(island.doc)
  const field = new V2Height({ heightmap, layers: new Layers(), seed, relief: RELIEF_DEFAULTS, detail: islandDetail({ seed, cell: island.fineCell }, { data: island.height, classes: island.ground, n: island.n, world: (island.n - 1) * island.cell }) })
  field.setLayers(layers)
  const coast = CoastDistance.fromMask(island.coast)
  const biomes = new BiomeQuery(island.ground, island.n, island.cell)
  return { island, doc, heightmap, layers, field, coast, biome: (x, z) => BIOMES[biomes.at(x, z)].id }
}
