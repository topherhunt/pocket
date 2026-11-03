// world.json's places as the PocketHost options (design/pocket/systems/v5-client.md §C Quests and talk). The towns are laid out and named by v2's layout until the client reads the fitted buildings. Three-free.

import { layoutTowns } from '../../v2/layers/towns.js'
import { nameTowns, nameSettlements } from '../../v2/layers/names.js'
import { TalkWorld } from '../../v2/talk/world.js'

// layoutTowns reads these only to lay out roads and snow, which a v5 town has none of.
const NO_LAYERS = { paths: { riverLevelAt: () => null, nearest: () => null }, snow: { base: 1e9 }, lakes: { lakes: new Map() } }

/**
 * `{ world: TalkWorld, hostOpts }` for `new PocketHost(world, {...hostOpts, held, slots, slotsFree, take, deliver, night, fight, state})`.
 * `ground.surface(x, z)` the floor height and `ground.roomAt(x, z)` the room id there. The hermit is not wired: `hermit` is null and the hermitages are not offered as recluses.
 */
export function questWorld(world, ground) {
  const { places, content, seed } = world
  const sites = places.towns.map((t) => ({ id: t.id, x: t.x, y: t.y, z: t.z, biome: t.biome }))
  const laid = layoutTowns({ sites, roadPlan: { nodes: [], ways: [] }, surface: ground.surface, layers: NO_LAYERS, seed }).towns
  nameTowns(laid, { seed })
  const settlements = places.settlements.map((s) => ({ ...s }))
  nameSettlements(settlements, { seed, taken: laid.map((t) => t.name) })
  const biomeOf = (p) => {
    const room = ground.roomAt(p.x, p.z)
    if (room === null) throw new Error(`questWorld: (${p.x.toFixed(0)}, ${p.z.toFixed(0)}) is in no room`)
    return content.rooms[room].biome
  }
  return {
    world: new TalkWorld(seed, laid),
    hostOpts: {
      biomeOf, settlements, caves: places.mouths.map((m) => ({ x: m.x, z: m.z })), sites: [], hermit: null, recluses: [],
      // She reaches a town on entering its fitted disc, not v2's laid radius plus margin (95 m for the first town, which takes in the wreck's survivor).
      townReach: new Map(places.towns.map((t) => [t.id, Math.hypot(t.disc.x - t.x, t.disc.z - t.z) + t.disc.r])),
      hut: places.hut, opening: places.spawn, vault: places.vault === null ? null : { x: places.vault.x, z: places.vault.z },
    },
  }
}
