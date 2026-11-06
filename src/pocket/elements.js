// The element chart, bible §3, as data: every strength there and nothing else, so a matchup the
// player can't reason out has no way in. scripts/check-pocket-elements.mjs holds it to the bible.

export const ELEMENTS = ['Fire', 'Water', 'Flora', 'Stone', 'Wind', 'Frost', 'Venom', 'Gloom', 'Sinew']

export const STRONG = {
  Fire: ['Flora', 'Frost', 'Gloom'],
  Water: ['Fire', 'Stone', 'Gloom'],
  Flora: ['Water', 'Stone', 'Venom'],
  Stone: ['Fire', 'Wind'],
  Wind: ['Venom', 'Flora'],
  Frost: ['Flora', 'Water', 'Wind'],
  Venom: ['Water', 'Sinew'],
  Gloom: ['Sinew', 'Wind'],
  Sinew: ['Stone', 'Frost'],
}

/** The pairs that hit hardest, attacker -> defender. */
export const EXTREME = { Fire: ['Frost'], Water: ['Fire'], Stone: ['Fire'], Wind: ['Venom'] }

export const STRONG_X = 3
export const EXTREME_X = 5

const isExtreme = (a, d) => a in EXTREME && EXTREME[a].includes(d)

/** What `attack` does to one element: strength and resistance are one fact seen from both sides, so what `d` is strong against barely scratches it. */
function against(attack, d) {
  if (STRONG[attack].includes(d)) return isExtreme(attack, d) ? EXTREME_X : STRONG_X
  if (STRONG[d].includes(attack)) return 1 / (isExtreme(d, attack) ? EXTREME_X : STRONG_X)
  return 1
}

/** A move of element `attack` against a creature of one or two elements: a second weakness adds nothing, nor a second resistance, and a weakness and a resistance multiply. */
export function matchup(attack, defender) {
  if (!ELEMENTS.includes(attack)) throw new Error(`unknown element ${attack}`)
  const xs = defender.map((d) => {
    if (!ELEMENTS.includes(d)) throw new Error(`unknown element ${d}`)
    return against(attack, d)
  })
  return Math.max(1, ...xs) * Math.min(1, ...xs)
}
