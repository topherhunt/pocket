// Wild creatures and guardians as real roster meshes (src/v2/render/wild-creatures.js): LOD0 InstancedMesh per species, then marionettes in one call, then nothing. PocketGame steps the wild; this only draws it.
import { CreatureCards } from '../../v2/render/creature-cards.js'
import { loadMarionettes } from '../../v2/render/marionettes.js'
import { WildCreatures, loadRoster } from '../../v2/render/wild-creatures.js'
import { CLEARING } from '../../pocket/clearing.js'
import { timeOf } from '../../pocket/wild-world.js'
import { sharedCardsFor } from './card-pool.js'

const COMPANION_M = 2
const TROUBLE_M = 3.5 // how far from a trainer what set on them closes in
const STATE = { walk: 'patrol', threaten: 'engaged' }

/** The guardians still standing on resident ground, as WildCreatures' extras: heading is atan2(x, z) of the way each faces, back into its room. */
export function guardianExtras(guardians, ground, drawnNear) {
  return {
    list(out) {
      out.length = 0
      for (const g of guardians.roster) {
        if (guardians.beaten(g.id) || !drawnNear(g) || !ground.loaded(g.x, g.z)) continue
        out.push({ id: g.id, species: g.form, tier: g.tier, level: g.level, x: g.x, z: g.z, heading: Math.atan2(-g.dir.x, -g.dir.z), state: 'idle', corrupt: g.corrupt ? 1 : null, scale: g.corrupt ? CLEARING.size : 1 })
      }
    },
  }
}

/** The creatures out beside each trainer (trainers.js walkers) on a ring round them, walking as they walk, and whatever a scuffle set on one, as WildCreatures' extras. */
export function trainerExtras(trainers, ground, drawnNear) {
  return {
    list(out) {
      out.length = 0
      for (const t of trainers.roster) {
        if (!drawnNear(t)) continue
        const beside = trainers.walkers(t), state = STATE[t.pose] ?? 'idle', heading = t.heading ?? 0
        beside.forEach((p, k) => {
          const a = (k * 2 * Math.PI) / beside.length, x = t.x + COMPANION_M * Math.cos(a), z = t.z + COMPANION_M * Math.sin(a)
          if (ground.loaded(x, z)) out.push({ id: `trainer-${t.n}-${k}`, species: p.form, tier: p.tier, level: p.level, x, z, heading, state, corrupt: null })
        })
      }
      const on = trainers.scuffling()
      if (on !== null && drawnNear(on.t)) {
        on.pack.forEach((p, k) => {
          const a = (k * 2 * Math.PI) / on.pack.length + 0.4, x = on.t.x + TROUBLE_M * Math.cos(a), z = on.t.z + TROUBLE_M * Math.sin(a)
          if (ground.loaded(x, z)) out.push({ id: `trouble-${k}`, species: p.form, tier: p.tier, level: p.level, x, z, heading: Math.atan2(on.t.x - x, on.t.z - z), state: 'engaged', corrupt: null })
        })
      }
    },
  }
}

/** Every roster form photographed into the shared pool with no world behind it: what the deploy's card bake records (debug/bake-cards.js). */
export async function bakeRosterCards({ scene, renderer }) {
  const assets = await loadRoster(), cards = new CreatureCards(renderer, sharedCardsFor(scene), assets)
  for (const form of Object.keys(assets.roster.forms)) cards.picture(form)
}

/** `{ update(dt, you), dispose(), wc, cards }`: `you` is { x, z, yaw } at her feet, `cards` the creatures' still pictures (creature-cards.js). */
export async function mountCreatures({ THREE, scene, renderer, game, drawM }) {
  const [assets, marionettes] = await Promise.all([loadRoster(), loadMarionettes()])
  const wild = game.wild
  const world = { get creatures() { return wild.creatures }, get byId() { return wild.byId }, height: wild.height, update() {}, onEncounter() {}, onSense() {} }
  const near = { x: 0, z: 0 }
  const drawn = (g) => Math.hypot(g.x - near.x, g.z - near.z) <= drawM
  const extras = [guardianExtras(game.guardians, game.ground, drawn), trainerExtras(game.trainers, game.ground, drawn)]
  const wc = new WildCreatures(scene, world, assets, { marionettes, extras })
  return {
    wc,
    cards: new CreatureCards(renderer, sharedCardsFor(scene), assets),
    update(dt, you, camera) {
      near.x = you.x
      near.z = you.z
      wc.update(you, timeOf(game.clock), dt, camera)
    },
    dispose() { wc.dispose() },
  }
}
