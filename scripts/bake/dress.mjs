// Stage 4 (dress): the rooms' scatter becomes per-tile flora records, kept out of the sited places, with the hut's trees added (design/pocket/systems/v5-client.md §A Bake). Node only.
import { join } from 'node:path'
import { hash32 } from '../../src/sim/score.js'
import { styleOf } from '../../src/v5/style.js'
import { TILE } from '../../src/world/format.js'
import { readBundle } from './lib.mjs'

// Species ids of the foliage generators (src/v2/render/flora.js CLASSES), the commonest first; the same banks places.js draws hut trees from.
export const TREE_SPECIES = { forest: ['oak-proc', 'pine'], jungle: ['strangler-proc', 'lanternfruit-4'], swamp: ['mangrove-3', 'drowned-1'], snow: ['pine', 'bristlecone-1'], canyon: ['joshua-proc', 'juniper-2'], desert: ['candelabra-1'] }
export const TRUNK = 0.35 // trunk disc radius per unit of tree scale (m)
export const CANOPY = 2.2 // canopy radius per unit of tree scale (m), for the cover raster
// Understory per biome: [flora-bank species, draw weight]. Each stands at its native size scaled by the baked bush scale over BUSH_SCALE (the scatter's median bush).
export const UNDERSTORY = {
  forest: [['antlerbush-1', 1]],
  jungle: [['snapjaw-1', 2], ['trumpetbloom-1', 2], ['fiddlecrown-1', 2], ['stripeleaf-1', 2], ['flamebract-1', 1]],
  swamp: [['gulletwort-3', 2], ['mistpuff-1', 3]],
  snow: [['snowcandle-1', 1]],
  canyon: [['stonecup-1', 1]],
  desert: [['saltspire-4', 2], ['wellbarrel-1', 1]],
}
const BUSH_FORM = 'bush'
const BUSH_SCALE = 1.85
// A swamp's own trees are drowned broadleaves; its mangroves (src/v5/scatter.js, at the water's edge) stand on stilt roots.
const SWAMP = { plain: { species: 'drowned-1', form: 'broadleaf' }, mangrove: { species: 'mangrove-3', form: 'mangrove' } }

const u01 = (...v) => (hash32(...v) >>> 0) / 4294967296

/** Discs flora keeps clear: every safe disc plus the points the sited places occupy. */
function keepOuts(places) {
  const discs = []
  for (const list of Object.values(places.safe)) for (const s of list) discs.push([s.x, s.z, s.r])
  for (const r of places.ruins) discs.push([r.x, r.z, 6])
  for (const m of places.mouths) discs.push([m.x, m.z, 5])
  for (const l of places.labyrinths) discs.push([l.x, l.z, l.reach])
  for (const g of places.guardians) discs.push([g.x, g.z, 4])
  return discs
}

/** Map "i,j" -> { i, j, items, trunks } for the baked rooms. `rooms` is the list of room ids; `biomeOf(id)`. */
export function dressFlora({ terraDir, rooms, biomeOf, places, seed }) {
  const discs = keepOuts(places), tiles = new Map()
  const tile = (x, z) => {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), key = `${i},${j}`
    if (!tiles.has(key)) tiles.set(key, { i, j, items: [], trunks: [] })
    return tiles.get(key)
  }
  const clear = (x, z) => !discs.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)
  const add = (x, y, z, scale, species, form, trunk) => {
    const t = tile(x, z)
    t.items.push({ species, form, x, y, z, scale, yaw: u01(seed, Math.round(x * 10), Math.round(z * 10), 0x1a) * 2 * Math.PI })
    if (trunk) t.trunks.push({ x, z, r: TRUNK * scale })
  }
  for (const id of [...rooms].sort((a, b) => a - b)) {
    const { arrays } = readBundle(join(terraDir, `room-${id}.flora`)), biome = biomeOf(id), bank = TREE_SPECIES[biome]
    if (!bank) throw new Error(`dress: no tree species for biome ${biome}`)
    const form = styleOf(biome).trees.form, T = arrays.trees, B = arrays.bushes, M = arrays.mangroves
    if (M === undefined) throw new Error(`dress: room-${id}.flora has no mangroves array (stale cache: rebake terra)`)
    if (biome !== 'swamp' && M.length > 0) throw new Error(`dress: ${biome} room ${id} holds mangroves`)
    for (let t = 0; t < T.length; t += 4) {
      if (!clear(T[t], T[t + 2])) continue
      if (biome === 'swamp') add(T[t], T[t + 1], T[t + 2], T[t + 3], SWAMP.plain.species, SWAMP.plain.form, true)
      else add(T[t], T[t + 1], T[t + 2], T[t + 3], bank[u01(seed, Math.round(T[t] * 10), Math.round(T[t + 2] * 10), 0x2b) < 0.7 ? 0 : bank.length - 1], form, true)
    }
    for (let t = 0; t < M.length; t += 4) if (clear(M[t], M[t + 2])) add(M[t], M[t + 1], M[t + 2], M[t + 3], SWAMP.mangrove.species, SWAMP.mangrove.form, true)
    const plants = UNDERSTORY[biome]
    if (plants === undefined) throw new Error(`dress: no understory for biome ${biome}`)
    const weight = plants.reduce((a, p) => a + p[1], 0)
    for (let t = 0; t < B.length; t += 4) {
      if (!clear(B[t], B[t + 2])) continue
      let roll = u01(seed, Math.round(B[t] * 10), Math.round(B[t + 2] * 10), 0x3c) * weight
      const species = (plants.find((p) => (roll -= p[1]) < 0) ?? plants[plants.length - 1])[0]
      add(B[t], B[t + 1], B[t + 2], B[t + 3] / BUSH_SCALE, species, BUSH_FORM, false)
    }
  }
  for (const h of places.hutTrees) add(h.x, h.y, h.z, 1, h.kind, styleOf(biomeOf(places.hut.room)).trees.form, true)
  for (const t of tiles.values()) {
    t.items.sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y)
    t.trunks.sort((a, b) => a.x - b.x || a.z - b.z)
  }
  return tiles
}
