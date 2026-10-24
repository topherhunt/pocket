// The flare gun as a mechanic-led path (design/pocket/quests/engine.md, Flare): first-town NPCs keep mentioning it until you hold one, the alchemist names the ingredients, you gather them, and he crafts the gun for a small fee. Pure state in, state out; main.js carries it as `state.flare`.

import { CRAFT } from '../items/recipes.js'

const HINTS = {
  'wreck-brass': 'Green brass fittings come off the wrecks along the coast.',
  'pine-pitch': 'Pine pitch weeps from the trunks in the forest and the snow.',
  'nitre-crust': 'Nitre blooms white on old masonry, in the ruins.',
}
/** What the alchemist wants, from the item catalogue's flare-gun craft list (src/pocket/items/recipes.js), with where each is said to be found. */
export const RECIPE = CRAFT['flare-gun'].ingredients.map((item) => {
  if (!(item in HINTS)) throw new Error(`flare: no hint for ingredient ${item}`)
  return { item, n: 1, hint: HINTS[item] }
})
/** Coin the alchemist charges for the work, and the flares a fresh gun holds. */
export const FEE = CRAFT['flare-gun'].fee
export const CHARGES = 10

/** Roles that bring the gun up in the first town until you hold one. */
export const MENTIONERS = ['inn', 'handler', 'elder', 'alchemist']
const STAGES = ['none', 'told', 'crafted']

export const createFlare = () => ({ stage: 'none', have: Object.fromEntries(RECIPE.map((r) => [r.item, 0])), gun: false, charges: 0 })

/** Ingredients still missing, as `[{item, n}]`. */
export const missing = (f) => RECIPE.filter((r) => f.have[r.item] < r.n).map((r) => ({ item: r.item, n: r.n - f.have[r.item] }))

/**
 * Plays one flare event: `told` (the alchemist named the recipe), `ingredient` ({item, n}), `craft` ({coins}: the alchemist crafts when nothing is missing and the fee is paid). Returns `{ flare, spent }`; `craft` without everything throws, so a host that offers the button only when `canCraft` holds never hits it.
 */
export function flareStep(f, ev) {
  const next = { ...f, have: { ...f.have } }
  switch (ev.type) {
    case 'told':
      if (f.stage === 'none') next.stage = 'told'
      return { flare: next, spent: 0 }
    case 'ingredient':
      if (!(ev.item in f.have)) throw new Error(`flare: ${ev.item} is not an ingredient`)
      if (!Number.isInteger(ev.n) || ev.n <= 0) throw new Error(`flare: ingredient count ${ev.n}`)
      next.have[ev.item] += ev.n
      return { flare: next, spent: 0 }
    case 'craft':
      if (f.gun) throw new Error('flare: already holds a gun')
      if (!canCraft(f, ev.coins).ok) throw new Error('flare: craft before the ingredients and fee are in hand')
      for (const r of RECIPE) next.have[r.item] -= r.n
      next.gun = true
      next.charges = CHARGES
      next.stage = 'crafted'
      return { flare: next, spent: FEE }
    default:
      throw new Error(`flare: unknown event ${ev.type}`)
  }
}

/** Whether the alchemist can craft now: `{ ok, why }` with `why` naming what is short. */
export function canCraft(f, coins) {
  if (f.gun) return { ok: false, why: 'already have one' }
  const m = missing(f)
  if (m.length > 0) return { ok: false, why: `short of ${m.map((x) => `${x.n} ${x.item}`).join(', ')}` }
  if (coins < FEE) return { ok: false, why: `${FEE - coins} coin short` }
  return { ok: true, why: null }
}

/** One use of a charge; throws on an empty gun. */
export function fire(f) {
  if (!f.gun || f.charges <= 0) throw new Error('flare: nothing to fire')
  return { ...f, charges: f.charges - 1 }
}

/**
 * What an NPC of `role` says about the gun now: the first-town reminder until you hold one, the recipe from the alchemist, and the alchemist's progress report. Empty once crafted. `{ text, moment }` lines; the alchemist at stage `none` hands over the recipe, which the host records as `told`.
 */
export function flareLines(f, role, coins) {
  if (f.gun) return []
  const recall = (text) => ({ text, moment: 'errand.recall' })
  if (role === 'alchemist') {
    if (f.stage === 'none') return [{ text: `A flare gun, is it? ${RECIPE.map((r) => r.item.replace('-', ' ')).join(', ')}, and ${FEE} coin for my trouble. Bring them and I will make you one.`, moment: 'errand.ask', teaches: 'told' }]
    const c = canCraft(f, coins)
    if (c.ok) return [{ text: `That is everything. Give me a moment, and your ${FEE} coin.`, moment: 'needs.yes', offers: 'craft' }]
    return [recall(`Not yet. You are ${c.why}.`), ...missing(f).map((m) => recall(RECIPE.find((r) => r.item === m.item).hint))]
  }
  if (!MENTIONERS.includes(role)) return []
  return [recall(f.stage === 'none' ? 'There are great beasts up on the high ledges, and worse in the dark. Do not go anywhere near either without a flare gun. The alchemist makes them.' : 'Have you got that flare gun yet? The alchemist is waiting on you.')]
}

export function checkFlare(f) {
  if (!STAGES.includes(f.stage)) throw new Error(`flare: unknown stage ${f.stage}`)
  for (const r of RECIPE) if (!Number.isInteger(f.have[r.item]) || f.have[r.item] < 0) throw new Error(`flare: bad count for ${r.item}`)
  if (f.gun !== (f.stage === 'crafted') || (f.gun && !Number.isInteger(f.charges)) || f.charges < 0) throw new Error('flare: gun and stage disagree')
}
