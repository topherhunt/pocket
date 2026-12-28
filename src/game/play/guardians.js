// Guardians at the biome doors and corruption in the client (design/pocket/systems/v5-client.md §C Guardians and locks, 00-requirements.md Guardians). Three-free; every state change is a PocketGame event or follows from a fight's events.
//
// A guardian stands inside its room at its door (world.places.guardians). Until progress records the win, the half disc just past the door is sealed: the walking ground marks its spans (`sealWalkGround`) and the movement rule refuses a hop into them (`guardRule`). Meeting one is the `challenge` event; the fight runs through FightHost like a wild one, and a win goes to Progress.beat, which the save already holds.

import { guardianAt } from '../../v5/wild.js'
import { CONTENT } from '../../v5/content.js'
import { isQuestFighter } from './quest-fight.js'
import { PEOPLES } from './trainer-peoples.js'
import { isTrainerFighter, poolOf } from './trainers.js'
import { rollLoot } from '../../pocket/items/index.js'
import { FORMS, levelScale } from '../../pocket/stats.js'
import { CLEARING } from '../../pocket/clearing.js'
import { hash32 } from '../../sim/score.js'
import { receive } from '../../v2/shops/economy.js'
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
const isStanding = (id) => isGuardianId(id) || isQuestFighter(id) || isTrainerFighter(id)
const REFUSED = Object.freeze({ ok: false, why: 'guardian' })
const KEEPER_SEED = 4409
const KEEPER_BESIDE_M = 3
const SPOIL_MUL = 1.5

const keeperSize = (level) => (level < 25 ? 4 : level < 40 ? 5 : 6)

// A trainer keeps every clean door from `keeperFrom` up, which must be more than half of all fight gates (combat.md, Who fights); corrupt doors stay creatures.
function keptDoors(world) {
  const want = Math.floor(world.places.guardians.length / 2) + 1
  const open = world.places.guardians.filter((g) => !g.corrupt && g.level >= CONTENT.guard.keeperFrom)
  if (open.length < want) throw new Error(`guardians: ${open.length} doors can take a keeper, ${want} wanted`)
  return new Set(open.map((g) => g.id))
}

// The trainer blocking door `g`: its guardian form leads, the rest are theirs, two out at first and the others sent as they are needed.
function keeperOf(world, g, form, tier, dir) {
  const pool = poolOf(g.biome, g.level), seed = hash32(world.seed, g.id, KEEPER_SEED, 1)
  const party = Array.from({ length: keeperSize(g.level) }, (_, k) => {
    const F = k === 0 ? { form, tier } : pool[hash32(seed, k) % pool.length]
    return { id: k === 0 ? `${ID}${g.id}` : `${ID}${g.id}:${k}`, form: F.form, tier: F.tier, level: Math.max(1, g.level - k), ...(k > 1 ? { reserve: true } : {}) }
  })
  const x = g.x - dir.z * KEEPER_BESIDE_M, z = g.z + dir.x * KEEPER_BESIDE_M
  return { id: `keeper:${g.id}`, guardian: g.id, name: `${PEOPLES.humans.names[seed % PEOPLES.humans.names.length]} of the ${g.biome}`, biome: g.biome, seed, x, y: g.y, z, party, potions: 1 + Math.floor(g.level / 20) }
}

/**
 * Every guardian of `world` with its creature: { ...record, form, family, tier, elements, size, fighterId, dir: { x, z } }. `bodies` is roster.json's `forms`. A corrupt guardian is CLEARING.size bigger than a clean one of its level.
 */
export function guardianRoster(world, bodies) {
  const kept = keptDoors(world)
  return world.places.guardians.map((g) => {
    const m = guardianAt(world.content.guardians.find((c) => c.id === g.id), { x: g.door.x, z: g.door.z, y: g.door.y, inside: [g.x, g.z] }, { seed: world.seed })
    const member = m.members[0], F = FORMS[member.form], body = bodies[member.form.toLowerCase()]
    if (body === undefined) throw new Error(`guardians: no roster body for ${member.form}`)
    const dir = { x: Math.cos(g.yaw), z: Math.sin(g.yaw) }
    return {
      ...g, form: member.form, family: m.family, tier: member.tier, elements: F.elements, fighterId: `${ID}${g.id}`,
      size: body.sizeM * levelScale(g.level) * (g.corrupt ? CLEARING.size : 1), dir,
      keeper: kept.has(g.id) ? keeperOf(world, g, member.form, member.tier, dir) : null,
    }
  })
}

/** WildWorld's side of FightHost for ids that are guardians, trainers' creatures or a quest's foe: they are not in the WildWorld, so they stand still and are never removed. */
class GuardianWild {
  constructor(wild, guardians) {
    this.wild = wild
    this.byId = { get: (id) => (isStanding(id) ? guardians.stand(id) : wild.byId.get(id)) }
  }
  strangers(x, z, m) { return this.wild.strangers(x, z, m) }
  freeze(ids) { this.wild.freeze(ids) }
  remove(ids) { this.wild.remove(ids.filter((id) => !isStanding(id))) }
  fall(ids, from) { this.wild.fall(ids.filter((id) => !isStanding(id)), from) }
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

  /** The trainers blocking doors, for the people drawn in the world. */
  keepers() {
    return this.roster.filter((g) => g.keeper !== null).map((g) => g.keeper)
  }

  /** Where a guardian's, a trainer's or a quest foe's fighter stands, for FightHost. */
  stand(fighterId) {
    if (isTrainerFighter(fighterId)) return this.game.trainers.stand(fighterId)
    if (isQuestFighter(fighterId)) return { x: this.questAt.x, z: this.questAt.z, runV: 0 }
    const g = this.byId.get(Number(fighterId.slice(ID.length).split(':')[0]))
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

  /** The unbeaten guardian within ENGAGE_M of her that should challenge her now, or null; a trainer short of medals refuses instead. The caller applies a `challenge` event for it. */
  due() {
    const { game } = this
    if (game.fight.busy || game.surveying) return null
    for (const g of this.roster) {
      if (this.beaten(g.id) || game.clock.seconds < (this.rearmAt.get(g.id) ?? -Infinity)) continue
      if (Math.hypot(g.x - game.player.x, g.z - game.player.z) > ENGAGE_M || (g.keeper !== null && game.medals.refuses(g))) continue
      return g.id
    }
    return null
  }

  /** The encounter FightHost.begin takes. Untameable (`trainer` greys the Tame button); corrupt ones also tell the fight so. */
  encounter(id) {
    const g = this.byId.get(id)
    if (g === undefined) throw new Error(`guardians: no guardian ${id}`)
    const danger = Math.min(1, g.level / 60)
    const enc = {
      id: String(g.id), guardian: g.id, family: g.family, form: g.form, tier: g.tier, level: g.level, danger, roadM: 0, rewardMul: 1 + WILD_WORLD.hunger * danger, reaction: 'stalk',
      x: g.x, z: g.z, corrupt: g.corrupt ? `door${g.id}` : null, trainer: { guardian: g.id },
      pack: [{ id: g.fighterId, form: g.form, tier: g.tier, level: g.level, corrupt: g.corrupt }],
    }
    if (g.keeper === null) return enc
    return { ...enc, gate: true, potions: g.keeper.potions, rewardMul: 1 + SPOIL_MUL * danger, pack: g.keeper.party.map((p) => ({ ...p })) }
  }

  /** The encounter of the guardian whose fighter id is `fighterId`, or null for any other id. */
  encounterOfFighter(fighterId) {
    return isGuardianId(fighterId) ? this.encounter(Number(fighterId.slice(ID.length).split(':')[0])) : null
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
    if (game.medals.short(id) > 0) throw new Error(`guardians: guardian ${id} refuses her, ${game.medals.short(id)} medals short`)
    if (g.keeper !== null) game.notices.push(`${g.keeper.name} blocks the door.`)
    return game.fight.begin(this.encounter(id), game.player)
  }

  /**
   * A fight finished: the PocketGame.#fightDone hook. Returns 'beaten' when she won a guardian fight (Progress.beat has opened its locks), 'lost' or 'fled' for the others, 'corrupt' for a corrupted wild fight (nothing to record: it cannot be tamed), and null for a clean wild fight.
   */
  fightDone(result, enc) {
    if (enc.guardian === undefined) return enc.corrupt ? 'corrupt' : null
    if (result.winner === 'players' && !result.fled) {
      const { game } = this, g = this.byId.get(enc.guardian)
      game.progress.beat(enc.guardian, game.world.content)
      if (g.keeper !== null) game.purse = receive(game.purse, rollLoot(`chest-${g.tier}`, game.world.seed, [g.id], Math.floor(game.clock.elapsed / 24)))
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
 * WildWorld.corruptAt over the package: (x, z) -> { id } where corrupt.bin holds goo or the room is wholly corrupted, else null. `id` is the zone whose disc holds the point, else `room<id>`. Inside, WildWorld rolls creatures a zoneLevel higher, hostile and untameable (corruption.md).
 * `corrupt` is the decoded corrupt.bin raster; `roomAt` the ground's.
 */
export function corruptionAt({ world, corrupt, roomAt }) {
  const whole = new Set(world.corruption.rooms)
  return (x, z) => {
    const room = roomAt(x, z)
    if (rasterAt(corrupt, x, z) === 0 && !(room !== null && whole.has(room))) return null
    const zone = world.corruption.zones.find((q) => Math.hypot(q.x - x, q.z - z) <= q.r)
    return { id: zone === undefined ? `room${room}` : zone.id }
  }
}

/** Wires the guardians into `game` (PocketGame's constructor calls it): FightHost learns to hold guardian fights, and WildWorld gets `corruptAt` when `corrupt` (the decoded corrupt.bin) is given. Returns the Guardians. */
export function installGuardians(game, { corrupt = null } = {}) {
  const guardians = new Guardians(game)
  if (corrupt !== null) game.wild.corruptAt = corruptionAt({ world: game.world, corrupt, roomAt: game.ground.roomAt })
  return guardians
}
