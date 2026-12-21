// The item catalog: every item by id, validated at load. design/pocket/systems/economy.md.
// `mesh` prompts exist for items that are also world objects (solid, closed meshes; the tools/concept/items-mesh.json source).

import { CURATED } from './data.js'
import { INGREDIENTS } from './ingredients.js'
import { validateUse } from './effects.js'

const INGREDIENT_USE = { where: 'world', on: 'none', consumed: true, effects: [{ k: 'none' }] }

/** World-object meshes, each a prompt (a fantasy twist, a solid body with no smoke or spray) and what the adaptive build needs: `longestM`, and `tris` where 1000 is not right; `seal` closes the gaps in a heap.
 * `style` names an items-manifest.mjs style other than the default. Both Pockets, full and empty, are the one pouch; the egg is made in code. */
export const MESH = {
  coin: { prompt: 'A 4 cm copper coin stamped with a ship riding a stylised wave, its rim worn and notched.' },
  'coin-pile': { style: 'bright', longestM: 0.35, tris: 500, seal: 64, prompt: 'A low heaped mound of about forty fat oversized coins of bright warm copper-gold, wider than it is tall and spreading into a round skirt at its foot, the coins big and chunky and packed so close that the heap is one solid mass with no gaps, a few leaning on its slope and one standing half buried at the top, each coin stamped with a simple ship on a curling wave.' },
  flint: { prompt: 'A 6 cm grey flint nodule with one knapped edge and a small spiral fossil in the cortex.', longestM: 0.06, tris: 200, texPx: 128, anyWayUp: true },
  lodestone: { prompt: 'A 8 cm dark grey lodestone with a polished face carved with a fine arrow, a little iron filing clinging to its tip.', longestM: 0.08, tris: 200, texPx: 128, anyWayUp: true },
  rimesilver: { prompt: 'A 8 cm lump of pale silver with a permanent crust of white frost crystals along one side.', longestM: 0.08, tris: 200, texPx: 128, anyWayUp: true },
  firestone: { prompt: 'An 8 cm dull red stone with cracks that glow soft orange, like a coal that never goes out.', longestM: 0.08, tris: 200, texPx: 128, anyWayUp: true },
  jade: { prompt: 'A 7 cm polished green jade cabochon with a swirl of darker green running through it like a leaf vein.', longestM: 0.07, tris: 200, texPx: 128, anyWayUp: true },
  ruby: { prompt: 'A 7 cm rough uncut ruby, an opaque crystal lump of deep saturated red all over, dry and matt with no shine and no see-through part, with a few big flat broken faces and a small golden star-shaped speck on the largest one.', longestM: 0.07, tris: 200, texPx: 128, anyWayUp: true },
  sapphire: { prompt: 'A 7 cm rough deep blue sapphire with one polished window showing a tiny drifting wave.', longestM: 0.07, tris: 200, texPx: 128, anyWayUp: true },
  diamond: { prompt: 'A 7 cm rough clear diamond with one polished facet and a thin rainbow thread frozen inside.', longestM: 0.07, tris: 200, texPx: 128, anyWayUp: true },
  'bog-iron': { prompt: 'A 7 cm lumpy rust-brown bog iron nodule with a small green moss tuft growing from one crevice.' },
  pickaxe: { prompt: 'A 0.8 m pickaxe with a worn iron head etched with a spiral and an ash handle bound in green cord.', longestM: 0.8 },
  backpack: { prompt: 'A 0.5 m patched canvas backpack with brass buckles, a coiled rope strapped on and a small brass star sewn to the flap.', longestM: 0.5, tris: 500 },
  'empty-pocket': { style: 'bright', longestM: 0.15, prompt: 'A small plump drawstring pouch of deep indigo-violet leather, its neck gathered shut by one thick braided gold cord with a fat knot, its whole round body covered in big bold arcane runes and spirals carved deep into the leather, every carved line glowing brilliant turquoise and pale gold as if a bright light from another world shone out through it. The leather between the runes shimmers faintly from violet to teal.' },
  'builder-relic': { prompt: 'A 20 cm smooth black relic carved like a folded hand, inlaid with fine silver lines.', longestM: 0.2 },
  'egg-cradle': { prompt: 'A 0.4 m woven reed cradle lined with grey wool and hung with three small carved wooden birds.', longestM: 0.4 },
  'egg-glass': { prompt: 'A 0.3 m stick topped with a ground-glass lens in a carved horn ring.' },
  rope: { prompt: 'A 0.4 m coil of thick tarred rope tied with a red cord.', longestM: 0.4 },
  'seeker-needle': { prompt: 'A 15 cm dark needle suspended from a green vine loop, its tip painted white.' },
  'curry-comb': { prompt: 'A 18 cm wooden-backed curry comb with iron teeth and a carved fox on its back.' },
  flask: { prompt: 'A 14 cm stoppered round glass flask with a cork and a loop of twine.', longestM: 0.14, tris: 500 },
  'potion-bottle-green': { style: 'bright', prompt: 'A stoppered potion bottle of thick, opaque, matt leaf-green pottery glass, evenly bright leaf-green all over like painted enamel, not clear and not shiny. Its body is round as an apple with a short neck. A fat cork fills its neck, a cord is tied round the neck, and one small paper tag lies flat against its shoulder.', longestM: 0.16, tris: 500 },
  'potion-bottle-red': { style: 'bright', prompt: 'A stoppered potion bottle of thick, opaque, matt cherry-red pottery glass, evenly bright cherry-red all over like painted enamel, not clear and not shiny. Its body is a squat straight-sided jar with round shoulders and a short neck. A fat cork fills its neck, a cord is tied round the neck, and one small paper tag lies flat against its shoulder.', longestM: 0.16, tris: 500 },
  'potion-bottle-blue': { style: 'bright', prompt: 'A stoppered potion bottle of thick, opaque, matt sky-blue pottery glass, evenly bright sky-blue all over like painted enamel, not clear and not shiny. Its body is a flattened round flask with a short neck. A fat cork fills its neck, a cord is tied round the neck, and one small paper tag lies flat against its shoulder.', longestM: 0.16, tris: 500 },
}

const model = (mesh, size = MESH[mesh].longestM) => ({ mesh, size })
/** The shipped mesh (public/gen-props) that stands for one of an item, or for coin's whole pile, where it lies in the open, and its longest side in metres. Three bottles serve every potion, told apart by colour. */
export const MODEL = {
  coin: model('coin-pile'),
  rope: model('rope-coil', 0.26),
  ...Object.fromEntries(['flint', 'lodestone', 'rimesilver', 'firestone', 'jade', 'ruby', 'sapphire', 'diamond', 'builder-relic'].map((id) => [id, model(id)])),
  ...Object.fromEntries(['potion-lesser', 'potion', 'potion-greater', 'sapsolve', 'ward-flora'].map((id) => [id, model('potion-bottle-green')])),
  ...Object.fromEntries(['rouse-tonic', 'hearthwake-elixir', 'ward-fire'].map((id) => [id, model('potion-bottle-red')])),
  ...Object.fromEntries(['eyebright-wash', 'ward-water'].map((id) => [id, model('potion-bottle-blue')])),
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
