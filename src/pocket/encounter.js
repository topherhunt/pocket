// A fight's edges in the world, design/pocket/systems/combat.md (Where fights happen, Fleeing): who joins as it starts,
// and who follows you when you run. Pure, so the headless sim and the running game share it.

export const DETECT_M = 20 // placeholder until the creatures stream sets senses per family
export const PACK_MAX = 3
export const LEASH_M = 40
export const HUNTER_LEASH_M = 60 // Greymane packs and other hunters; a placeholder past combat.md's "more"
export const HUNTERS = new Set(['Greymane'])
export const UNSEEN_S = 5

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/**
 * The wild side of a fight `lead` starts: it, and the nearest of its family within detection range of `you`, up to
 * PACK_MAX. `nearby` is every wild creature around, each { id, family, x, z }.
 */
export function packFor(lead, nearby, you) {
  const kin = nearby.filter((c) => c.id !== lead.id && c.family === lead.family && dist(c, you) <= DETECT_M)
  kin.sort((a, b) => dist(a, you) - dist(b, you))
  return [lead, ...kin.slice(0, PACK_MAX - 1)]
}

/**
 * Whether a wild creature follows you when you flee: not a cautious one, not one below half HP, and only one faster
 * than you on this ground. `yourSpeed` and `its.groundSpeed` are m/s.
 */
export function chases(its, yourSpeed) {
  if (its.temperament === 'cautious' || its.hp < its.maxHp / 2) return false
  return its.groundSpeed > yourSpeed
}

export const leashOf = (family) => (HUNTERS.has(family) ? HUNTER_LEASH_M : LEASH_M)

/** You've escaped a chaser once you're past its leash from where the fight was, or out of its sight long enough. */
export const escaped = ({ family, fromFight, unseenS }) => fromFight > leashOf(family) || unseenS >= UNSEEN_S
