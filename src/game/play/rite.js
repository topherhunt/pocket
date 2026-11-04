// The swamp hermit's rite (00-requirements.md Quest gates): the apex asleep in a pool lair stays out of the world until she has learned the rite from the hermit of that room, who speaks only to a swimmer (mount.js offers him then). Three-free.

import { HABITATS } from '../../pocket/habitat.js'

const REACH_M = 6 // from the hut's edge

/** The hermitage in the pool lair's room; throws unless there is one. Reads only world.json: no tile need be resident. */
export function riteHermit(world) {
  const room = world.content.rooms.find((r) => r.apex.some((f) => HABITATS[f].lair === 'pool'))
  if (room === undefined) throw new Error('rite: no pool lair in the world')
  const h = world.places.hermitages.find((q) => q.room === room.id)
  if (h === undefined) throw new Error(`rite: no hermitage in room ${room.id}, the pool lair's`)
  return h
}

/** The 'rite' event. Throws unless she stands by the hut having learned to swim. */
export function learnRite(game) {
  const h = riteHermit(game.world)
  const d = Math.hypot(h.x - game.player.x, h.z - game.player.z)
  if (d > h.r + REACH_M) throw new Error(`rite: ${d.toFixed(1)} m from the hermit`)
  if (!game.progress.unlocks.swim) throw new Error('rite: she reached the hermit without swimming')
  game.progress.unlock('rite')
  return { name: 'the swamp hermit', text: 'He teaches you the words that wake what sleeps in the deep pool. "Say them at the water, and be ready."' }
}
