// Wild creatures and guardians as real roster meshes (src/v2/render/wild-creatures.js): LOD0 InstancedMesh per species, then a heading card in the shared pool. PocketGame steps the wild; this only draws it.
import { WildCreatures, loadRoster } from '../../v2/render/wild-creatures.js'
import { timeOf } from '../../pocket/wild-world.js'
import { sharedCardsFor } from './card-pool.js'

/** The guardians still standing, as WildCreatures' extras: heading is atan2(x, z) of the way each faces, back into its room. */
export function guardianExtras(guardians, drawnNear) {
  return {
    list(out) {
      out.length = 0
      for (const g of guardians.roster) {
        if (guardians.beaten(g.id) || !drawnNear(g)) continue
        out.push({ id: g.id, species: g.form, tier: g.tier, level: g.level, x: g.x, z: g.z, heading: Math.atan2(-g.dir.x, -g.dir.z), state: 'idle', corrupt: g.corrupt ? 1 : null })
      }
    },
  }
}

/** Every roster form photographed into the shared pool with no world behind it: what the deploy's card bake records (debug/bake-cards.js). */
export async function bakeRosterCards({ scene, renderer }) {
  const world = { creatures: [], byId: new Map(), height: () => 0, update() {}, onEncounter() {}, onSense() {} }
  const wc = new WildCreatures(scene, world, await loadRoster(), { cards: sharedCardsFor(scene), extras: [] })
  wc.bakeCards(renderer)
  wc.bakeAll()
  return wc
}

/** `{ update(dt, you), dispose(), wc }`: `you` is { x, z, yaw } at her feet. */
export async function mountCreatures({ THREE, scene, renderer, game, drawM }) {
  const assets = await loadRoster()
  const cards = sharedCardsFor(scene)
  const wild = game.wild
  const world = { get creatures() { return wild.creatures }, get byId() { return wild.byId }, height: wild.height, update() {}, onEncounter() {}, onSense() {} }
  const near = { x: 0, z: 0 }
  const extras = guardianExtras(game.guardians, (g) => Math.hypot(g.x - near.x, g.z - near.z) <= drawM)
  const wc = new WildCreatures(scene, world, assets, { cards, extras: [extras] })
  wc.bakeCards(renderer)
  wc.bakeAll()
  return {
    wc,
    update(dt, you, camera) {
      near.x = you.x
      near.z = you.z
      wc.update(you, timeOf(game.clock), dt, camera)
    },
    dispose() { wc.dispose() },
  }
}
