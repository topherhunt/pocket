// The one SharedCards pool every far card in the game draws through (creatures, foliage, wreck and town props). `sharedCardsFor(scene)` makes it on first call and adds its group to `scene`; later calls return the same pool. Design: design/pocket/systems/v5-client.md.
import { SharedCards } from '../../v2/render/shared-cards.js'
import { setPropClock } from '../../material.js'

const CAPACITY = 12288
let pool = null
let owner = null

export function sharedCardsFor(scene, capacity = CAPACITY) {
  if (pool === null) {
    pool = new SharedCards(capacity)
    owner = scene
    scene.add(pool.group)
  } else if (owner !== scene) throw new Error('card-pool: the pool already belongs to another scene')
  return pool
}

/** Once a frame before the scene draws: the clock the cards' and props' wind rides. */
export function tickCards(seconds) { setPropClock(seconds) }

export function disposeCardPool() {
  if (pool === null) return
  owner.remove(pool.group)
  pool = null
  owner = null
}
