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
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// Canopy density varies glade by glade (design/pocket/00-requirements.md, Flora, C22). `density(x, z)` is a smooth 0..1 field per room on `cell` metre glades plus a finer octave; trees thin out between `keepFrom` and `keepTo`, and trees that stay grow by up to `lift` (`liftFrom..liftTo`) so a dense stand has clear trunks under a high canopy. Below `scrub` the removed tree sites seed small scrub at `scrubOdds` (`clearOdds` below `clearing`), `boulderShare` of them a boulder instead. `cove` m round the spawn is held at full density and `coveLift`.
export const GLADE = { cell: 46, fine: 0.28, keepFrom: 0.22, keepTo: 0.66, liftFrom: 0.3, liftTo: 0.85, lift: { forest: 0.75, jungle: 0 }, scrub: 0.36, clearing: 0.14, scrubOdds: 0.5, clearOdds: 0.1, scrubScale: [0.55, 1.1], boulderShare: 0.3, boulderScale: [0.5, 1.3], cove: 150, coveLift: 0.2 }
export const BOULDER = { species: 'boulder', form: 'boulder', trunk: 0.8 } // art: src/game/world/foliage-art.js; trunk is the obstacle radius per unit scale (m)
const GLADE_BIOMES = ['forest', 'jungle']

const lattice = (seed, room, salt, cell, x, z) => {
  const gx = x / cell, gz = z / cell, ix = Math.floor(gx), iz = Math.floor(gz), fx = smooth(0, 1, gx - ix), fz = smooth(0, 1, gz - iz)
  const c = (i, j) => u01(seed, room, i, j, salt)
  return (c(ix, iz) * (1 - fx) + c(ix + 1, iz) * fx) * (1 - fz) + (c(ix, iz + 1) * (1 - fx) + c(ix + 1, iz + 1) * fx) * fz
}

/** The room's glade density at (x, z), 0 (clearing) to 1 (dense, dark stand). The raw noise clusters at 0.5, so it is stretched to fill the range. */
export function density(seed, room, x, z) {
  const n = lattice(seed, room, 0x6d, GLADE.cell, x, z) * (1 - GLADE.fine) + lattice(seed, room, 0x6e, GLADE.cell / 2.3, x, z) * GLADE.fine
  return Math.min(1, Math.max(0, (n - 0.5) * 2.4 + 0.5))
}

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
    if (trunk) t.trunks.push({ x, z, r: (trunk === true ? TRUNK : trunk) * scale })
  }
  for (const id of [...rooms].sort((a, b) => a - b)) {
    const { arrays } = readBundle(join(terraDir, `room-${id}.flora`)), biome = biomeOf(id), bank = TREE_SPECIES[biome]
    if (!bank) throw new Error(`dress: no tree species for biome ${biome}`)
    const form = styleOf(biome).trees.form, T = arrays.trees, B = arrays.bushes, M = arrays.mangroves
    if (M === undefined) throw new Error(`dress: room-${id}.flora has no mangroves array (stale cache: rebake terra)`)
    if (biome !== 'swamp' && M.length > 0) throw new Error(`dress: ${biome} room ${id} holds mangroves`)
    const glades = GLADE_BIOMES.includes(biome), understory = UNDERSTORY[biome]
    for (let t = 0; t < T.length; t += 4) {
      const x = T[t], y = T[t + 1], z = T[t + 2], base = T[t + 3]
      if (!clear(x, z)) continue
      if (biome === 'swamp') { add(x, y, z, base, SWAMP.plain.species, SWAMP.plain.form, true); continue }
      const species = bank[u01(seed, Math.round(x * 10), Math.round(z * 10), 0x2b) < 0.7 ? 0 : bank.length - 1]
      if (!glades) { add(x, y, z, base, species, form, true); continue }
      const cove = places.spawn.room === id && Math.hypot(x - places.spawn.x, z - places.spawn.z) < GLADE.cove
      const d = cove ? 1 : density(seed, id, x, z), roll = (salt) => u01(seed, Math.round(x * 10), Math.round(z * 10), salt)
      if (cove || roll(0x4d) < smooth(GLADE.keepFrom, GLADE.keepTo, d)) {
        add(x, y, z, base * (1 + GLADE.lift[biome] * (cove ? GLADE.coveLift : smooth(GLADE.liftFrom, GLADE.liftTo, d))), species, form, true)
      } else if (d < GLADE.scrub && roll(0x5e) < (d < GLADE.clearing ? GLADE.clearOdds : GLADE.scrubOdds)) {
        const stone = roll(0x71) < GLADE.boulderShare, [lo, hi] = stone ? GLADE.boulderScale : GLADE.scrubScale, k = lo + (hi - lo) * roll(0x70)
        if (stone) add(x, y, z, k, BOULDER.species, BOULDER.form, BOULDER.trunk)
        else add(x, y, z, k, understory[Math.floor(roll(0x6f) * understory.length)][0], BUSH_FORM, false)
      }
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
