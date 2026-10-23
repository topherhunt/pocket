// The item catalog: every item by id, validated at load. design/pocket/systems/economy.md.
// `mesh` prompts exist for items that are also world objects (solid, closed meshes; the tools/concept/items-mesh.json source).

import { CURATED } from './data.js'
import { INGREDIENTS } from './ingredients.js'
import { validateUse } from './effects.js'

const INGREDIENT_USE = { where: 'world', on: 'none', consumed: true, effects: [{ k: 'none' }] }

/** Prompts for world-object meshes: a fantasy twist on each, a solid body with no smoke or spray. */
export const MESH = {
  coin: 'A 4 cm copper coin stamped with a ship riding a stylised wave, its rim worn and notched.',
  flint: 'A 6 cm grey flint nodule with one knapped edge and a small spiral fossil in the cortex.',
  'bog-iron': 'A 7 cm lumpy rust-brown bog iron nodule with a small green moss tuft growing from one crevice.',
  lodestone: 'A 8 cm dark grey lodestone with a polished face carved with a fine arrow, a little iron filing clinging to its tip.',
  rimesilver: 'A 8 cm lump of pale silver with a permanent crust of white frost crystals along one side.',
  firestone: 'An 8 cm dull red stone with cracks that glow soft orange, like a coal that never goes out.',
  jade: 'A 7 cm polished green jade cabochon with a swirl of darker green running through it like a leaf vein.',
  ruby: 'A 7 cm rough deep red ruby with one polished window showing a small golden star inside.',
  sapphire: 'A 7 cm rough deep blue sapphire with one polished window showing a tiny drifting wave.',
  diamond: 'A 7 cm rough clear diamond with one polished facet and a thin rainbow thread frozen inside.',
  pickaxe: 'A 0.8 m pickaxe with a worn iron head etched with a spiral and an ash handle bound in green cord.',
  backpack: 'A 0.5 m patched canvas backpack with brass buckles, a coiled rope strapped on and a small brass star sewn to the flap.',
  glowstone: 'A 12 cm cage of thin brass and glass holding a rough red stone and a blue-green glowing mushroom gill.',
  'flare-gun': 'A 0.3 m short brass pistol with a wide flared barrel, a pine-wood grip and a green patina.',
  'empty-pocket': 'A 15 cm stitched grey leather ring, hollow in the middle and sewn with silver thread in a spiral.',
  'sealed-pocket': 'A 15 cm stitched grey leather ring sealed across its middle with red wax stamped with a sleeping eye.',
  'builder-relic': 'A 20 cm smooth black relic carved like a folded hand, inlaid with fine silver lines.',
  egg: 'A 15 cm speckled ovoid egg in a nest ring of woven grass.',
  'egg-cradle': 'A 0.4 m woven reed cradle lined with grey wool and hung with three small carved wooden birds.',
  'hearth-brick': 'A 25 cm fired clay brick with a carved spiral on its top and a warm orange glaze.',
  'egg-glass': 'A 0.3 m stick topped with a ground-glass lens in a carved horn ring.',
  rope: 'A 0.4 m coil of thick tarred rope tied with a red cord.',
  'seeker-needle': 'A 15 cm dark needle suspended from a green vine loop, its tip painted white.',
  'curry-comb': 'A 18 cm wooden-backed curry comb with iron teeth and a carved fox on its back.',
  flask: 'A 14 cm stoppered round glass flask with a cork and a loop of twine.',
  'potion-bottle-green': 'A 16 cm stoppered round glass bottle filled solid with green glass, with a cork and a paper tag.',
  'potion-bottle-red': 'A 16 cm stoppered round glass bottle filled solid with red glass, with a cork and a paper tag.',
  'potion-bottle-blue': 'A 16 cm stoppered round glass bottle filled solid with blue glass, with a cork and a paper tag.',
}

const normalised = [
  ...CURATED,
  ...INGREDIENTS.map((i) => ({ ...i, slot: 'small', use: INGREDIENT_USE })),
]

export const ITEMS = {}
for (const it of normalised) {
  if (ITEMS[it.id]) throw new Error(`catalog: duplicate item ${it.id}`)
  validateUse(it.id, it.use)
  ITEMS[it.id] = it
}
export const ALL = Object.values(ITEMS)
