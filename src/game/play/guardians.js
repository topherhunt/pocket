// Guardians at the biome doors and corruption in the client (design/pocket/systems/v5-client.md §C Guardians and locks, 00-requirements.md Guardians). Three-free; every state change is a PocketGame event or follows from a fight's events.
//
// A guardian stands inside its room at its door (world.places.guardians). Until progress records the win, the half disc just past the door is sealed: the walking ground marks its spans (`sealWalkGround`) and the movement rule refuses a hop into them (`guardRule`). Meeting one is the `challenge` event; the fight runs through FightHost like a wild one, and a win goes to Progress.beat, which the save already holds.

import { guardianAt } from '../../v5/wild.js'
import { isQuestFighter } from './quest-fight.js'
import { FORMS, levelScale } from '../../pocket/stats.js'
import { CLEARING } from '../../pocket/clearing.js'
import { WILD as WILD_WORLD } from '../../pocket/wild-world.js'
import { rasterAt } from '../../world/raster.js'

/** How near her a guardian must stand to challenge her, metres. */
export const ENGAGE_M = 8
/** Radius of the sealed half disc past a door, metres. */
export const SEAL_M = 6
/** Game seconds after a lost or fled guardian fight before it challenges again. */
export const REARM_S = 30

const ID = 'guardian:'
const isGuardianId = (id) => id.startsWith(ID)
const isStanding = (id) => isGuardianId(id) || isQuestFighter(id)
const REFUSED = Object.freeze({ ok: false, why: 'guardian' })

/**
 * Every guardian of `world` with its creature: { ...record, form, family, tier, elements, size, fighterId, dir: { x, z } }. `bodies` is roster.json's `forms`. A corrupt guardian is CLEARING.size bigger than its level makes it.
 * The record's level already carries the corrupt +4 (planContent), so nothing is stacked on it here.
 */
export function guardianRoster(world, bodies) {
  return world.places.guardians.map((g) => {
    const m = guardianAt(world.content.guardians.find((c) => c.id === g.id), { x: g.door.x, z: g.door.z, y: g.door.y, inside: [g.x, g.z] }, { seed: world.seed })
    const member = m.members[0], F = FORMS[member.form], body = bodies[member.form.toLowerCase()]
    if (body === undefined) throw new Error(`guardians: no roster body for ${member.form}`)
    return {
      ...g, form: member.form, family: m.family, tier: member.tier, elements: F.elements, fighterId: `${ID}${g.id}`,
      size: body.sizeM * levelScale(g.level) * (g.corrupt ? CLEARING.size : 1), dir: { x: Math.cos(g.yaw), z: Math.sin(g.yaw) },
    }
  })
}

/** WildWorld's side of FightHost for ids that are guardians or a quest's foe: they are not in the WildWorld, so they stand still and are never removed. */
class GuardianWild {
  constructor(wild, guardians) {
    this.wild = wild
    this.byId = { get: (id) => (isStanding(id) ? guardians.stand(id) : wild.byId.get(id)) }
  }
  remove(ids, opts) { this.wild.remove(ids.filter((id) => !isStanding(id)), opts) }
  bolt(ids, from) { this.wild.bolt(ids.filter((id) => !isStanding(id)), from) }
  release(ids) { this.wild.release(ids.filter((id) => !isStanding(id))) }
}

export class Guardians {
  constructor(game) {
    this.game = game
    this.roster = guardianRoster(game.world, game.wild.bodies)
    this.byId = new Map(this.roster.map((g) => [g.id, g]))
    this.rearmAt = new Map()
    this.questAt = { x: 0, z: 0 } // where the quest fight now on stands, set by PocketGame#questFight
    game.fight.wild = new GuardianWild(game.wild, this)
  }

  beaten(id) {
    return this.game.progress.guardians.has(id)
  }

  /** Where a guardian's or a quest foe's fighter stands, for FightHost. */
  stand(fighterId) {
    if (isQuestFighter(fighterId)) return { x: this.questAt.x, z: this.questAt.z, runV: 0 }
    const g = this.byId.get(Number(fighterId.slice(ID.length)))
    if (g === undefined) throw new Error(`guardians: no guardian ${fighterId}`)
    return { x: g.x, z: g.z, runV: 0 }
  }

  /** The sealed guardian whose half disc holds (x, z), or -1. */
  sealedAt(x, z) {
    for (const g of this.roster) {
      if (this.beaten(g.id)) continue
      const dx = x - g.door.x, dz = z - g.door.z
      if (dx * g.dir.x + dz * g.dir.z > 0 && dx * dx + dz * dz <= SEAL_M * SEAL_M) return g.id
    }
    return -1
  }

  /** The unbeaten guardian within ENGAGE_M of her that should challenge her now, or null. The caller applies a `challenge` event for it. */
  due() {
    const { game } = this
    if (game.fight.busy || game.surveying) return null
    for (const g of this.roster) {
      if (this.beaten(g.id) || game.clock.seconds < (this.rearmAt.get(g.id) ?? -Infinity)) continue
      if (Math.hypot(g.x - game.player.x, g.z - game.player.z) <= ENGAGE_M) return g.id
    }
    return null
  }

  /** The encounter FightHost.begin takes. Untameable (`trainer` greys the Tame button); corrupt ones also tell the fight so. */
  encounter(id) {
    const g = this.byId.get(id)
    if (g === undefined) throw new Error(`guardians: no guardian ${id}`)
    const danger = Math.min(1, g.level / 60)
    return {
      id: String(g.id), guardian: g.id, family: g.family, form: g.form, tier: g.tier, level: g.level, danger, roadM: 0, rewardMul: 1 + WILD_WORLD.hunger * danger, reaction: 'stalk',
      x: g.x, z: g.z, corrupt: g.corrupt ? `door${g.id}` : null, trainer: { guardian: g.id },
      pack: [{ id: g.fighterId, form: g.form, tier: g.tier, level: g.level }],
    }
  }

  /** The encounter of the guardian whose fighter id is `fighterId`, or null for any other id. */
  encounterOfFighter(fighterId) {
    return isGuardianId(fighterId) ? this.encounter(Number(fighterId.slice(ID.length))) : null
  }

  /** The relay would not hold her fight with guardian `enc.guardian`: it challenges again after REARM_S, not every frame. */
  refused(enc) {
    if (enc.guardian !== undefined) this.rearmAt.set(enc.guardian, this.game.clock.seconds + REARM_S)
  }

  /** The `challenge` event: she meets guardian `id` and the fight begins. Throws unless it stands unbeaten within ENGAGE_M and no fight is on. */
  challenge(id) {
    const { game } = this
    const g = this.byId.get(id)
    if (g === undefined) throw new Error(`guardians: no guardian ${id}`)
    if (this.beaten(id)) throw new Error(`guardians: guardian ${id} is already beaten`)
    const d = Math.hypot(g.x - game.player.x, g.z - game.player.z)
    if (d > ENGAGE_M) throw new Error(`guardians: ${d.toFixed(1)} m from guardian ${id}, engage reach is ${ENGAGE_M}`)
    return game.fight.begin(this.encounter(id), game.player)
  }

  /**
   * A fight finished: the PocketGame.#fightDone hook. Returns 'beaten' when she won a guardian fight (Progress.beat has opened its locks), 'lost' or 'fled' for the others, 'corrupt' for a corrupted wild fight (nothing to record: it cannot be tamed), and null for a clean wild fight.
   */
  fightDone(result, enc) {
    if (enc.guardian === undefined) return enc.corrupt ? 'corrupt' : null
    if (result.winner === 'players' && !result.fled) {
      this.game.progress.beat(enc.guardian, this.game.world.content)
      return 'beaten'
    }
    this.rearmAt.set(enc.guardian, this.game.clock.seconds + REARM_S)
    return result.fled ? 'fled' : 'lost'
  }
}

/** Marks every span `spanAt` returns on the SpanWalk `walk` with `sealed`: what `seals.sealedAt` says holds it, else -1. Mutates `walk`. */
export function sealWalkGround(walk, seals) {
  const spanAt = walk.spanAt.bind(walk)
  walk.spanAt = (x, z, y, out) => {
    const s = spanAt(x, z, y, out)
    if (s !== null) s.sealed = seals.sealedAt(x, z)
    return s
  }
  return walk
}

/** move.js's rule with a hop into a sealed half disc from outside it refused (`why: 'guardian'`). Its `ctx` is the rule's own. */
export function guardRule(rule) {
  return {
    hop(from, to, ctx) {
      if (to.sealed >= 0 && from.sealed !== to.sealed) return REFUSED
      return rule.hop(from, to, ctx)
    },
    get ctx() { return rule.ctx },
  }
}

/**
 * WildWorld.corruptAt over the package: (x, z) -> { id, step: 0 } where corrupt.bin holds goo or the room is wholly corrupted, else null. `id` is the zone whose disc holds the point, else `room<id>`. Inside, WildWorld rolls creatures a zoneLevel higher, hostile and untameable (corruption.md).
 * `corrupt` is the decoded corrupt.bin raster; `roomAt` the ground's.
 */
export function corruptionAt({ world, corrupt, roomAt }) {
  const whole = new Set(world.corruption.rooms)
  return (x, z) => {
    const room = roomAt(x, z)
    if (rasterAt(corrupt, x, z) === 0 && !(room !== null && whole.has(room))) return null
    const zone = world.corruption.zones.find((q) => Math.hypot(q.x - x, q.z - z) <= q.r)
    return { id: zone === undefined ? `room${room}` : zone.id, step: 0 }
  }
}

/** Wires the guardians into `game` (PocketGame's constructor calls it): FightHost learns to hold guardian fights, and WildWorld gets `corruptAt` when `corrupt` (the decoded corrupt.bin) is given. Returns the Guardians. */
export function installGuardians(game, { corrupt = null } = {}) {
  const guardians = new Guardians(game)
  if (corrupt !== null) game.wild.corruptAt = corruptionAt({ world: game.world, corrupt, roomAt: game.ground.roomAt })
  return guardians
}
