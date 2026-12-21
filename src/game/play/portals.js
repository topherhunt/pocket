// Portals and the travelspace as game rules (design/pocket/systems/v5-client.md §C Portals; 00-requirements.md Portals). Three-free.
//
// Each portal's seal bears two symbols, an element and a move type. A creature of hers that knows a move of both, cast at the door, opens it for good (`progress.portals`, saved). An opened portal leads into the travelspace, a miniature of the island at 1/SPACE.scale in a place far outside it; from there she travels to any opened portal and lands on real ground beside it. In the travelspace `game.travel` is { from }; the wild and the trainers do not step, and a save holds her beside the portal she entered by.
//
// PocketGame.#run routes 'portal-cast', 'portal-enter' and 'portal-travel' here; each throws when its rule is not met, so a refused event is never logged.

import { typeOf } from '../../pocket/moves.js'
import { MOVES } from '../../pocket/stats.js'

/** How near a portal's centre she must stand to cast at it or enter it, metres. */
export const PORTAL_REACH_M = 4
/** How near an opened portal in the travelspace she must stand to travel through it, travelspace metres. */
export const TRAVEL_REACH_M = 2
/** Where she lands beside a portal, metres from its centre. */
export const LAND_M = 3
/** The travelspace: the island's metres per travelspace metre and where the island's origin stands in it, far past the sea so no real tile is near. */
export const SPACE = { scale: 20, x: 6000, z: 6000 }

/** What each portal's seal asks for, [element, move type], by biome and portal: no two alike, drawn from the pairs planned for the 24 doors (design/pocket/architecture/portal-doors.json). The package's portals do not carry their own. */
export const SEALS = {
  forest: { portal4: ['Flora', 'afflict'], portal8: ['Water', 'hinder'], portal13: ['Water', 'strike'] },
  swamp: { portal11: ['Gloom', 'strike'], portal12: ['Water', 'afflict'], portal15: ['Gloom', 'hinder'] },
  jungle: { portal6: ['Flora', 'strike'], portal7: ['Flora', 'hinder'], portal16: ['Sinew', 'hinder'] },
  desert: { portal0: ['Stone', 'strike'], portal2: ['Fire', 'afflict'], portal14: ['Venom', 'afflict'] },
  canyon: { portal1: ['Wind', 'strike'], portal10: ['Wind', 'hinder'], portal17: ['Stone', 'afflict'] },
  snow: { portal3: ['Sinew', 'strike'], portal5: ['Frost', 'afflict'], portal9: ['Stone', 'ward'] },
}

/** Travelspace (x, z) of island point (x, z). */
export const toSpace = (x, z) => ({ x: x / SPACE.scale + SPACE.x, z: z / SPACE.scale + SPACE.z })
/** Island (x, z) of travelspace point (x, z). */
export const fromSpace = (x, z) => ({ x: (x - SPACE.x) * SPACE.scale, z: (z - SPACE.z) * SPACE.scale })

/** The { element, type } the seal of portal `p` ({ id, biome }) asks for. */
export function sealOf(p) {
  const s = SEALS[p.biome]?.[p.id]
  if (s === undefined) throw new Error(`portals: no seal for ${p.id} in the ${p.biome}`)
  return { element: s[0], type: s[1] }
}

const portalOf = (game, id, what) => {
  const p = game.world.places.portals.find((q) => q.id === id)
  if (p === undefined) throw new Error(`${what}: no portal ${id}`)
  return p
}

const dist = (game, p) => Math.hypot(p.x - game.player.x, p.z - game.player.z)

function atPortal(game, p, what) {
  if (game.travel !== null) throw new Error(`${what}: she is in the travelspace`)
  if (game.fight.busy) throw new Error(`${what}: not mid-fight`)
  const d = dist(game, p)
  if (d > PORTAL_REACH_M) throw new Error(`${what}: ${d.toFixed(1)} m from ${p.id}, reach is ${PORTAL_REACH_M}`)
}

/** The portal she stands within reach of, or null (always null in the travelspace). */
export const nearPortal = (game) => (game.travel !== null ? null : game.world.places.portals.find((p) => dist(game, p) <= PORTAL_REACH_M) ?? null)

/** The first move of `creature` ({ moves }) that `seal` ({ element, type }) answers, or null. */
export const sealMove = (creature, seal) => creature.moves.find((m) => MOVES[m].element === seal.element && typeOf(MOVES[m]) === seal.type) ?? null

/** The creatures she holds that can cast at `portal` now: `[{ id, move }]` in id order (unspent, knowing a move its seal answers). */
export function casters(game, portal) {
  const seal = sealOf(portal)
  const out = []
  for (const c of game.party.creatures.values()) {
    const move = c.hp > 0 ? sealMove(c, seal) : null
    if (move !== null) out.push({ id: c.id, move })
  }
  return out
}

/** Where she lands beside portal `p`: the first standable point, y included, on a ring LAND_M round it, starting toward the room's centre. */
export function landingBeside(game, p) {
  const stand = game.ground.standable(p.room)
  const box = game.ground.bounds(p.room)
  const toward = Math.atan2((box[1] + box[3]) / 2 - p.z, (box[0] + box[2]) / 2 - p.x)
  for (let k = 0; k < 16; k++) {
    const a = toward + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8)
    const x = p.x + Math.cos(a) * LAND_M, z = p.z + Math.sin(a) * LAND_M
    const y = stand(x, z)
    if (y !== null) return { x, y, z, yaw: Math.atan2(p.x - x, p.z - z) }
  }
  throw new Error(`portals: no standable ground within ${LAND_M} m of ${p.id}`)
}

/** The point her save and a landing put her at once she leaves the travelspace by `id`. */
export const landing = (game, id) => landingBeside(game, portalOf(game, id, 'landing'))

export const PORTAL_EVENTS = {
  'portal-cast': (game, ev) => {
    const p = portalOf(game, ev.id, 'portal-cast')
    atPortal(game, p, 'portal-cast')
    if (game.progress.portals.has(p.id)) throw new Error(`portal-cast: ${p.id} is already open`)
    const c = game.party.get(ev.creature)
    if (c.hp <= 0) throw new Error(`portal-cast: ${c.id} is spent`)
    if (!c.moves.includes(ev.move)) throw new Error(`portal-cast: ${c.form} does not know ${ev.move}`)
    const seal = sealOf(p), { element } = MOVES[ev.move], type = typeOf(MOVES[ev.move])
    if (element !== seal.element || type !== seal.type) throw new Error(`portal-cast: ${ev.move} is ${element} ${type}, the seal of ${p.id} asks for ${seal.element} ${seal.type}`)
    game.progress.portals.add(p.id)
    return seal
  },
  'portal-enter': (game, ev) => {
    const p = portalOf(game, ev.id, 'portal-enter')
    atPortal(game, p, 'portal-enter')
    if (!game.progress.portals.has(p.id)) throw new Error(`portal-enter: ${p.id} is not open`)
    const s = toSpace(p.x, p.z)
    game.travel = { from: p.id }
    Object.assign(game.player, { x: s.x, y: p.y / SPACE.scale, z: s.z })
    return { from: p.id }
  },
  'portal-travel': (game, ev) => {
    if (game.travel === null) throw new Error('portal-travel: she is not in the travelspace')
    const p = portalOf(game, ev.to, 'portal-travel')
    if (!game.progress.portals.has(p.id)) throw new Error(`portal-travel: ${p.id} is not open`)
    Object.assign(game.player, landingBeside(game, p))
    game.travel = null
    return { to: p.id }
  },
}
