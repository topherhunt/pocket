// The brewing system, design/pocket/systems/brewing.md: ingredients carry traits, a mix sums them, the best-matching recipe wins.
// `brew(ingredients, known)` is pure and deterministic; `craft(id, ingredients)` is the alchemist's exact-list work.

import { INGREDIENTS, TRAITS } from './ingredients.js'
import { ELEMENTS } from '../elements.js'
import { rand, strKey, intIn } from './rng.js'

export const MIX = { min: 2, max: 4 }
export const PURITY_MIN = 0.6
export const FLASK_VALUE = 2

/** Valuables that also brew: jade heals, ruby and firestone burn, sapphire breathes, lodestone binds. */
export const BREW_VALUABLES = {
  jade: { vital: 3, Flora: 1 },
  ruby: { Fire: 3 },
  sapphire: { Water: 3, Wind: 1 },
  firestone: { Fire: 3, binding: 1 },
  lodestone: { Stone: 2, binding: 2 },
}

/** Traits of every brewable id. */
export const TRAIT_OF = Object.fromEntries([...INGREDIENTS.map((i) => [i.id, i.traits]), ...Object.entries(BREW_VALUABLES)])

// [id, product, needs, learn, hint, extra]. learn: start (everyone knows it), experiment (found by a matching mix), taught (a teacher shows it).
const BASE = [
  ['lesser-potion', 'potion-lesser', { vital: 2 }, 'start', 'a mild green smell, like cut grass'],
  ['potion', 'potion', { vital: 4 }, 'start', 'a strong green smell, like a meadow after rain'],
  ['greater-potion', 'potion-greater', { vital: 4 }, 'taught', 'a rich green smell with a mineral edge', { with: 'jade' }],
  ['stamina-tonic', 'stamina-tonic', { bracing: 2, vital: 1 }, 'start', 'a sharp, resinous smell'],
  ['rouse-tonic', 'rouse-tonic', { vital: 3, Sinew: 2 }, 'taught', 'a smell of sweat and sweet fruit'],
  ['hearthwake-elixir', 'hearthwake-elixir', { vital: 4, Fire: 2 }, 'taught', 'a smell of warm bread and woodsmoke', { with: 'firestone' }],
  ['eyebright-wash', 'eyebright-wash', { Water: 2, soothing: 1 }, 'experiment', 'a cool, clean smell'],
  ['sapsolve', 'sapsolve', { Flora: 2, Water: 1 }, 'experiment', 'a wet green smell, like a cut stem'],
  ...ELEMENTS.map((e) => [`ward-${e.toLowerCase()}`, `ward-${e.toLowerCase()}`, { [e]: 3 }, 'experiment', `a smell of strong ${e.toLowerCase()}`]),
  ['warming-draught', 'warming-draught', { Fire: 2, vital: 1 }, 'experiment', 'a spiced, peppery smell'],
  ['cooling-draught', 'cooling-draught', { Frost: 2, Water: 1 }, 'experiment', 'a minty, icy smell'],
  ['gill-draught', 'gill-draught', { Water: 4, bracing: 2 }, 'experiment', 'a briny smell of the deep'],
  ['night-sight-drops', 'night-sight-drops', { luminous: 3 }, 'experiment', 'a faint smell of lamp-oil and fruit'],
  ['ironbark-tonic', 'ironbark-tonic', { bracing: 3, Stone: 1 }, 'taught', 'a gritty, woody smell'],
  ['antivenom', 'antivenom', { Flora: 2, soothing: 1 }, 'experiment', 'a sweet, bitter smell'],
  ['hush-incense', 'hush-incense', { soothing: 3 }, 'experiment', 'a soft, honeyed smell'],
  ['calming-draught', 'calming-draught', { soothing: 2, vital: 2 }, 'taught', 'a warm, milky smell'],
]

export const RECIPES = BASE.map(([id, product, needs, learn, hint, extra = {}]) => {
  for (const t of Object.keys(needs)) if (!TRAITS.includes(t)) throw new Error(`recipe ${id}: unknown trait ${t}`)
  return { id, product, needs, learn, hint, with: null, vessel: true, ...extra }
})

/** Who can teach each `taught` recipe in this world: one people, fixed by the world seed. Alchemists are always among them. */
export const TEACHERS = ['alchemist', 'leafkin', 'mirefolk', 'windsworn', 'bonewardens']
export function teacher(worldSeed, recipeId) {
  const r = RECIPES.find((x) => x.id === recipeId)
  if (!r || r.learn !== 'taught') throw new Error(`teacher: ${recipeId} is not a taught recipe`)
  return TEACHERS[intIn(rand(worldSeed, strKey(recipeId), 77)(), [0, TEACHERS.length - 1])]
}

/** Summed traits of a mix. */
export function mixTraits(ids) {
  const sum = {}
  for (const id of ids) {
    const t = TRAIT_OF[id]
    if (!t) throw new Error(`brew: ${id} is not an ingredient`)
    for (const [k, v] of Object.entries(t)) sum[k] = (sum[k] ?? 0) + v
  }
  return sum
}

const smell = (sum) => Object.entries(sum).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 2).map(([k]) => k)

const demand = (r) => Object.values(r.needs).reduce((s, v) => s + v, 0)

/** Recipes this mix satisfies, best first: the most demanding needs, then highest purity, then id. */
function matches(ids, sum) {
  const total = Object.values(sum).reduce((s, v) => s + v, 0)
  const out = []
  for (const r of RECIPES) {
    if (r.with && !ids.includes(r.with)) continue
    if (!Object.entries(r.needs).every(([t, n]) => (sum[t] ?? 0) >= n)) continue
    const on = Object.keys(r.needs).reduce((s, t) => s + sum[t], 0)
    out.push({ r, purity: on / total })
  }
  return out.filter((m) => m.purity >= PURITY_MIN).sort((a, b) => demand(b.r) - demand(a.r) || b.purity - a.purity || (a.r.id < b.r.id ? -1 : 1))
}

/**
 * Brews a mix of 2-4 ingredient ids. `known` is the set of recipe ids the brewer was taught.
 * -> { ok, product, recipe, purity, discovered, smell } on success; { ok: false, reason: 'sludge' | 'untaught', smell, hint? } otherwise.
 */
export function brew(ingredients, known = new Set()) {
  if (!Array.isArray(ingredients) || ingredients.length < MIX.min || ingredients.length > MIX.max) throw new Error(`brew: a mix is ${MIX.min}-${MIX.max} ingredients`)
  const sum = mixTraits(ingredients)
  const hit = matches(ingredients, sum)
  const note = smell(sum)
  if (hit.length === 0) return { ok: false, reason: 'sludge', smell: note }
  const { r, purity } = hit[0]
  if (r.learn === 'taught' && !known.has(r.id)) return { ok: false, reason: 'untaught', smell: note, hint: r.hint }
  return { ok: true, product: r.product, recipe: r.id, purity, discovered: r.learn === 'experiment' && !known.has(r.id), smell: note }
}

// Exact-list work, done at an alchemist's bench (a posy is tied by hand, fee 0): [ingredient ids], a fee in coin, the product. The flare gun's ids are quest-facing (brewing.md).
export const CRAFT = {
  'flare-gun': { ingredients: ['wreck-brass', 'pine-pitch', 'nitre-crust'], fee: 15, product: 'flare-gun' },
  'flare-charge-pack': { ingredients: ['firestone', 'pine-pitch'], fee: 10, product: 'flare-charge-pack' },
  glowstone: { ingredients: ['firestone', 'glowcap-gill'], fee: 5, product: 'glowstone' },
  'frostbell-posy': { ingredients: ['frostbell', 'frostbell', 'cattail-fluff'], fee: 0, product: 'frostbell-posy' },
  'seeker-needle': { ingredients: ['lodestone', 'ladder-vine-fibre'], fee: 5, product: 'seeker-needle' },
}

/** The crafted product when `ingredients` are exactly `id`'s list in any order; throws on a wrong list. */
export function craft(id, ingredients) {
  const c = CRAFT[id]
  if (!c) throw new Error(`craft: nothing called ${id}`)
  if ([...ingredients].sort().join() !== [...c.ingredients].sort().join()) throw new Error(`craft: ${id} needs ${c.ingredients.join(', ')}`)
  return { product: c.product, fee: c.fee }
}
