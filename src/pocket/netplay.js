// Fights with more than one player, design/pocket/systems/netplay.md. scripts/check-pocket-netplay.mjs holds them to the doc.

export const INVITE_M = 15
export const REARM_M = 30
export const CHALLENGE_M = 10
export const PER_SIDE = 3
export const ROUND_S = 20
export const DROP_S = 10
export const KNEEL_S = 45
export const CHALLENGE_XP = 0.5
export const DRAW_M = 30
export const WILD_MAX = 3

export const DRAW_CHANCE = 0.5

/** The seeded roll for the `joined`-th player to join a fight: a pure function of the fight's seed and the count, apart from combat.js's draws. */
export function drawRoll(seed, joined) {
  let h = Math.imul((seed ^ Math.imul(joined + 0x51ed27, 0x9e3779b9)) >>> 0, 0xc2b2ae35) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}

/** How many more wild creatures a joiner draws in: one when the roll falls under DRAW_CHANCE, there is room under WILD_MAX and one stands within DRAW_M, else none. */
export const drawIn = (roll, wild, nearby) => (roll < DRAW_CHANCE && wild < WILD_MAX && nearby > 0 ? 1 : 0)

/** How many creatures each player may have out: together no more than the wild ones, and at least one each. */
export function sendCaps(players, wild) {
  if (players < 1 || wild < 1) throw new Error(`sendCaps: ${players} players against ${wild} wild`)
  const each = Math.floor(wild / players)
  return Array.from({ length: players }, (_, i) => Math.max(1, each + (i < wild % players ? 1 : 0)))
}

/**
 * Whether the invitation shows: `dist` is to the nearest player or creature in the fight. A declined invitation
 * re-arms only once the player has been past REARM_M, which the caller tracks as `declined` per fight.
 */
export const invited = ({ dist, inFight, declined, sideFull }) => !inFight && !declined && !sideFull && dist <= INVITE_M

/**
 * The round's picks once it can resolve, else null. `picks` maps player id to that player's picks; `since` is seconds
 * since the round's first pick arrived. Alone, a round waits forever; together, a player late at ROUND_S Holds.
 */
export function lockRound(players, picks, since) {
  if (players.length === 0) throw new Error('lockRound: a fight with no players')
  const missing = players.filter((p) => !picks.has(p))
  if (missing.length === 0) return picks
  if (players.length === 1 || since < ROUND_S) return null
  const locked = new Map(picks)
  for (const p of missing) locked.set(p, 'hold')
  return locked
}

/** Order of Tame attempts at one creature in one round: most respected first, ties on the fight's seeded roll. */
export function tameOrder(tries, respectFor, roll) {
  return [...tries].sort((a, b) => respectFor(b) - respectFor(a) || roll(a) - roll(b))
}

/** The authority for a fight's wild creatures: its host, or once the host drops, the lowest remaining client id. */
export function authority(host, present) {
  if (present.length === 0) throw new Error('authority: no one is left in the fight')
  return present.includes(host) ? host : Math.min(...present)
}
