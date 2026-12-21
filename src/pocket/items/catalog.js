// The item catalog: every item by id, validated at load. design/pocket/systems/economy.md.
// `mesh` prompts exist for items that are also world objects (solid, closed meshes; the tools/concept/items-mesh.json source).

import { CURATED } from './data.js'
import { INGREDIENTS } from './ingredients.js'
import { validateUse } from './effects.js'

const INGREDIENT_USE = { where: 'world', on: 'none', consumed: true, effects: [{ k: 'none' }] }

/** World-object meshes, each a prompt (a fantasy twist, a solid body with no smoke or spray) and what the adaptive build needs: `longestM`, and `tris` where 1000 is not right.
 * `style` names an items-manifest.mjs style other than the default. Both Pockets, full and empty, are the one pouch; the egg is made in code. */
export const MESH = {
  coin: { prompt: 'A 4 cm copper coin stamped with a ship riding a stylised wave, its rim worn and notched.' },
  'bog-iron': { prompt: 'A 7 cm lumpy rust-brown bog iron nodule with a small green moss tuft growing from one crevice.' },
  pickaxe: { prompt: 'A 0.8 m pickaxe with a worn iron head etched with a spiral and an ash handle bound in green cord.', longestM: 0.8 },
  backpack: { prompt: 'A 0.5 m patched canvas backpack with brass buckles, a coiled rope strapped on and a small brass star sewn to the flap.' },
  'empty-pocket': { style: 'bright', longestM: 0.15, prompt: 'A small plump drawstring pouch of deep indigo-violet leather, its neck gathered shut by one thick braided gold cord with a fat knot, its whole round body covered in big bold arcane runes and spirals carved deep into the leather, every carved line glowing brilliant turquoise and pale gold as if a bright light from another world shone out through it. The leather between the runes shimmers faintly from violet to teal.' },
  'builder-relic': { prompt: 'A 20 cm smooth black relic carved like a folded hand, inlaid with fine silver lines.', longestM: 0.2 },
  'egg-cradle': { prompt: 'A 0.4 m woven reed cradle lined with grey wool and hung with three small carved wooden birds.', longestM: 0.4 },
  'hearth-brick': { prompt: 'A 25 cm fired clay brick with a carved spiral on its top and a warm orange glaze.' },
  'egg-glass': { prompt: 'A 0.3 m stick topped with a ground-glass lens in a carved horn ring.' },
  rope: { prompt: 'A 0.4 m coil of thick tarred rope tied with a red cord.', longestM: 0.4 },
  'seeker-needle': { prompt: 'A 15 cm dark needle suspended from a green vine loop, its tip painted white.' },
  'curry-comb': { prompt: 'A 18 cm wooden-backed curry comb with iron teeth and a carved fox on its back.' },
  flask: { prompt: 'A 14 cm stoppered round glass flask with a cork and a loop of twine.', longestM: 0.14, tris: 500 },
  'potion-bottle-green': { prompt: 'A 16 cm stoppered round glass bottle filled solid with green glass, with a cork and a paper tag.' },
  'potion-bottle-red': { prompt: 'A 16 cm stoppered round glass bottle filled solid with red glass, with a cork and a paper tag.' },
  'potion-bottle-blue': { prompt: 'A 16 cm stoppered round glass bottle filled solid with blue glass, with a cork and a paper tag.' },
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
