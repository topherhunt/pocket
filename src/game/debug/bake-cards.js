// The deploy's card bake (scripts/bake-cards.mjs): `/?bakecards` photographs every far card the game can draw, with no world behind it, and leaves them for the script to pack. Cache design: src/props/card-cache.js.
import THREE from '../../three-instance.js'
import { cardSpecies, cardStats, packCards, recordCards } from '../../props/card-cache.js'
import { createSession } from '../xr/session.js'
import { loadFoliageArt } from '../world/foliage-art.js'
import { bakeRosterCards } from '../world/creatures.js'
import { bakePropCards } from '../world/wrecks.js'

/** Records every flora species (flora bank, pine, ship fern), every roster form and every wreck and town prop. Sets `window.__cards = { done, stats, species, pack }`; `done` is true once all are photographed. */
export async function runCardBake(params) {
  recordCards()
  const cards = window.__cards = { done: false, stats: cardStats, species: cardSpecies, pack: packCards }
  const { renderer } = createSession(document.body, params)
  const scene = new THREE.Scene()
  await loadFoliageArt({ renderer, scene })
  await bakeRosterCards({ scene, renderer })
  await bakePropCards({ scene, renderer })
  cards.done = true
}
