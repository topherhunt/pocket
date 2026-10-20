// The element chart, bible §3, as data: every strength and resist there and nothing else, so a matchup the
// player can't reason out has no way in. scripts/check-pocket-elements.mjs holds it to the bible.

export const ELEMENTS = ['Fire', 'Water', 'Flora', 'Stone', 'Wind', 'Frost', 'Venom', 'Gloom', 'Sinew']

export const STRONG = {
  Fire: ['Flora', 'Frost', 'Gloom'],
  Water: ['Fire', 'Stone'],
  Flora: ['Water', 'Stone', 'Venom'],
  Stone: ['Fire', 'Wind'],
  Wind: ['Venom', 'Flora'],
  Frost: ['Flora', 'Water', 'Wind'],
  Venom: ['Water', 'Sinew'],
  Gloom: ['Sinew', 'Wind'],
  Sinew: ['Stone', 'Frost'],
}

// Defender -> the attacking elements it takes half from.
export const RESISTS = {
  Fire: ['Frost'],
  Water: ['Fire'],
  Flora: ['Water'],
  Stone: ['Venom'],
  Wind: [],
  Frost: ['Venom'],
  Venom: [],
  Gloom: ['Gloom'],
  Sinew: [],
}

export const STRONG_X = 2
export const RESIST_X = 0.5

/** A move of element `attack` against a creature of one or two elements: the product over both, so 4x and 0.25x exist. */
export function matchup(attack, defender) {
  if (!ELEMENTS.includes(attack)) throw new Error(`unknown element ${attack}`)
  let x = 1
  for (const d of defender) {
    if (!ELEMENTS.includes(d)) throw new Error(`unknown element ${d}`)
    if (STRONG[attack].includes(d)) x *= STRONG_X
    if (RESISTS[d].includes(attack)) x *= RESIST_X
  }
  return x
}
