// Respect's rules, design/pocket/systems/respect.md, as data and pure functions. scripts/check-pocket-respect.mjs holds them to the doc.

export const MAX = 100

export const START = { wild: 20, starter: 10, returned: 10, hatchling: 50 }

export const WILD = { noble: 5, ruthless: -5, hold: 5, gift: 10 }

export const OWN = {
  winNoble: 3, winRuthless: 1, // fierce temperaments swap these two
  heal: 2, food: 3, talk: 1, walkPerHour: 1, walkPerDay: 4, worldMove: 1,
  spent: -5, sentHurt: -3, ownFamily: -5,
}

export const FOLD = { perDay: -1, floor: 25 }
export const ROTATION = { unseenDays: 3, gain: 2 }
export const BONDED = 90
export const OBEY = { base: 0.4, certainAt: 50, holdBelow: 15 }

const clamp01 = (x) => Math.min(1, Math.max(0, x))

/** Hold to 0-100. */
export const bound = (r) => Math.min(MAX, Math.max(0, r))

/**
 * The chance a wild creature joins. Health is read as HP above the last point, so 1 HP counts as fully worn down:
 * TASKS sets 100 Respect at 1 HP as certain, which hp / maxHp would put at 98%.
 */
export function tameChance(respect, hp, maxHp, wildness = 0) {
  if (!(hp >= 1 && hp <= maxHp && maxHp > 1)) throw new Error(`tameChance: hp ${hp} of ${maxHp} (a spent creature has fled)`)
  const h = (100 * (hp - 1)) / (maxHp - 1)
  return clamp01((respect - wildness - 50) / 50) * clamp01((50 - h) / 50)
}

export const obeyChance = (respect) => Math.min(1, OBEY.base + ((1 - OBEY.base) * respect) / OBEY.certainAt)

/** Respect after `days` sealed in the Fold: it drifts down, never below the floor, and never raises one already under it. */
export const afterFold = (respect, days) => (respect <= FOLD.floor ? respect : Math.max(FOLD.floor, respect + FOLD.perDay * days))
