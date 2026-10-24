// A fight's edges in the world, design/pocket/systems/combat.md (Where fights happen, Fleeing): who joins as it starts,
// and who follows you when you run. Pure, so the headless sim and the running game share it.

export const DETECT_M = 20 // how far a pack-mate of the lead hears the fight start
export const PACK_MAX = 3
export const LEASH_M = 40
export const HUNTER_LEASH_M = 60 // Greymane packs and other hunters; a placeholder past combat.md's "more"
export const HUNTERS = new Set(['Greymane'])
export const UNSEEN_S = 5

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// How far ahead a creature notices you, by how it takes you (habitat.js REACTIONS), widened a little per tier. A hunter or
// holder sees a half circle in the way it faces and hears a bump from behind; prey (`flee`) senses all round; a sleeper or
// an `ignore` is startled only that close.
export const SENSE_M = { stalk: 53, defend: 31, display: 40, flee: 44, ignore: 15 }
export const BUMP_M = 2.5
export const STARTLE_M = 3.5
export const senseM = (reaction, tierIndex) => SENSE_M[reaction] * (0.9 + 0.08 * tierIndex)

/**
 * Whether a creature at `c` { x, z, heading } (heading the angle of its facing in the x-z plane, forward = cos, sin)
 * notices `you`: inside `sense` metres and the half circle ahead (all round when `round`), or inside BUMP_M all round.
 */
export function notices(c, you, sense, round = false) {
  const dx = you.x - c.x, dz = you.z - c.z, d = Math.hypot(dx, dz)
  if (d <= BUMP_M) return true
  if (round) return d <= sense
  return d <= sense && Math.cos(c.heading) * dx + Math.sin(c.heading) * dz > 0
}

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
