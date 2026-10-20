// Levels and evolution, design/pocket/systems/evolution.md. scripts/check-pocket-evolution.mjs holds them to the doc.

export const MAX_LEVEL = 100

// Each tier's band of levels, the lower part it's found wild in, and so the level a stage evolves into it at.
export const TIERS = {
  H: { levels: [1, 24], wild: [1, 16] },
  C: { levels: [16, 50], wild: [16, 36] },
  S: { levels: [36, 70], wild: [36, 56] },
  F: { levels: [56, 90], wild: [56, 80] },
  A: { levels: [80, 100], wild: [80, 100] },
}

export const KINDS = ['bonded', 'place', 'time', 'item', 'ritual'] // 'time' covers weather

/** The level a stage evolves into a form of tier `into` at. Apexes come by quest, never by level. */
export function evolveLevel(into) {
  if (into === 'A') throw new Error('evolveLevel: an apex is reached by quest, not by level')
  if (!(into in TIERS) || into === 'H') throw new Error(`evolveLevel: nothing evolves into tier ${into}`)
  return TIERS[into].wild[0]
}

/** Whether it evolves now. It must be out of the Fold and between fights; `condition` is whether its world condition holds. */
export const evolvesNow = ({ level, into, out, fighting, condition }) => out && !fighting && condition && level >= evolveLevel(into)
