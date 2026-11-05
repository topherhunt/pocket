// Who else comes to a wild fight (combat.md, Gathering): strangers near it gang up as it opens, and one may join after any round. Pure and seeded, so every client of a shared fight rolls the same.

export const SIDE_MAX = 6 // creatures out on one side
export const GATHER_M = 18 // how far off a stranger hears a fight
export const OPEN_PER_LEVEL = 0.03 // the chance a stranger gangs up at the start, per level you stand above it
export const OPEN_MOST = 0.15
export const ROUND_PER_LEVEL = 0.015 // the same after a round
export const ROUND_MOST = 0.1
export const OUTNUMBERED = [0, 0.3, 0.5, 0.65, 0.75, 0.8] // the chance after a round, by how many creatures you have out beyond the wild's
export const STANDS_ABOVE = 8 // a wild creature never backs off or runs from a foe more than this many levels over it: outlevelled, it fights on
export const ABOVE_MOST = 2 // no stranger more than this over your best joins: a terror does not wander into a skirmish

const levelChance = (gap, per, most) => Math.min(most, Math.max(0, gap) * per)

/** The chance a stranger `gap` levels below your best gangs up as a fight opens. */
export const openChance = (gap) => levelChance(gap, OPEN_PER_LEVEL, OPEN_MOST)

/** The chance a stranger `gap` levels below your best joins after a round, with `extra` more creatures out on your side than the wild's. */
export const roundChance = (gap, extra) => {
  const numbers = OUTNUMBERED[Math.min(OUTNUMBERED.length - 1, Math.max(0, extra))]
  return 1 - (1 - numbers) * (1 - levelChance(gap, ROUND_PER_LEVEL, ROUND_MOST))
}

/** The seeded draw in [0, 1) for slot `k` of round `round` of the fight seeded `seed`; apart from combat.js's own draws. */
export function gatherRoll(seed, round, k) {
  let h = Math.imul((seed ^ Math.imul(round + 0x2f1d3, 0x9e3779b9)) >>> 0, 0xc2b2ae35) >>> 0
  h = Math.imul(h ^ (h >>> 15) ^ Math.imul(k + 1, 0x85ebca6b), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}

/** Those of `near` (nearest first, each { level }) who gang up as a fight of `seed` opens: a stranger weaker than your best `top`, rolled alone, until the wild number SIDE_MAX with the `wild` already there. */
export function openers(seed, near, top, wild) {
  const out = []
  near.forEach((c, k) => {
    if (wild + out.length < SIDE_MAX && gatherRoll(seed, 0, k) < openChance(top - c.level)) out.push(c)
  })
  return out
}

/** The stranger of `near` (nearest first) who joins after `round`, or null: at most one a round, the nearest not above ABOVE_MOST over `top`. `mine` and `wild` count the creatures out, `seen` every wild creature the fight has had: it grows to SIDE_MAX, it does not refill. */
export function joiner(seed, round, near, top, mine, wild, seen) {
  if (seen >= SIDE_MAX || wild === 0) return null
  const c = near.find((q) => q.level <= top + ABOVE_MOST)
  if (c === undefined) return null
  return gatherRoll(seed, round, 0) < roundChance(top - c.level, mine - wild) ? c : null
}
