// The Vault door as game rules (design/pocket/systems/v5-client.md §C Vault; 00-requirements.md World and rooms). Three-free.
//
// The door (00-requirements, The Vault): it carries a black far card of each of the six apexes, and each lights once she stands at it with that apex tamed and in her six and it touches the door. With all six lit it opens, which sets progress parasail.
//
// PocketGame.#run routes 'door-touch' and 'vault-open' here; each throws when its rule is not met, so a refused event is never logged.

import { FORMS } from '../../pocket/stats.js'
import { apexBiome } from '../../v2/fight/party.js'

/** How near the door's centre she must stand to touch or open it, metres. */
export const VAULT_REACH_M = 8

/** The door's six plates, left leaf then right: `[{ biome, form }]`. */
export const APEXES = Object.keys(FORMS).filter((f) => apexBiome(FORMS[f]) !== null).map((form) => ({ biome: apexBiome(FORMS[form]), form }))
if (APEXES.length !== 6) throw new Error(`vault: the door has six plates, got ${APEXES.length} apexes`)

/** True once all six have touched the door. */
export const doorLit = (game) => APEXES.every((a) => game.progress.touched.has(a.biome))

const dist = (game, p) => Math.hypot(p.x - game.player.x, p.z - game.player.z)

function atDoor(game, what) {
  const { vault } = game.world.places
  if (vault === null) throw new Error(`${what}: this world has no Vault`)
  const d = dist(game, vault)
  if (d > VAULT_REACH_M) throw new Error(`${what}: ${d.toFixed(1)} m from the door, reach is ${VAULT_REACH_M}`)
}

/** The creatures in her six that can touch the door now: their ids. */
export function doorTouchers(game) {
  const { party, progress } = game
  return [...party.pocket.six].filter((id) => {
    const biome = apexBiome(FORMS[party.get(id).form])
    return biome !== null && !progress.touched.has(biome)
  })
}

export const VAULT_EVENTS = {
  'door-touch': (game, ev) => {
    atDoor(game, 'door-touch')
    const { party, progress } = game
    if (!party.pocket.six.has(ev.id)) throw new Error(`door-touch: ${ev.id} is not in her six`)
    const biome = apexBiome(FORMS[party.get(ev.id).form])
    if (biome === null) throw new Error(`door-touch: ${party.get(ev.id).form} is no apex`)
    if (progress.touched.has(biome)) throw new Error(`door-touch: the ${biome} plate is already lit`)
    progress.touched.add(biome)
    game.host.questEvent('apex-tamed', { biome })
    return biome
  },
  'vault-open': (game) => {
    if (game.progress.unlocks.parasail) throw new Error('vault-open: the door is already open')
    atDoor(game, 'vault-open')
    if (!doorLit(game)) throw new Error(`vault-open: ${game.progress.touched.size} of 6 plates lit`)
    game.progress.vaultOpened()
    game.host.questEvent('door-opened')
  },
}

/** The view-side helpers for `game`: what is near and whether the Vault is open. Reads only; changes go through `game.apply`. */
export function installVault(game) {
  const { vault } = game.world.places
  const near = (p, m) => p !== null && dist(game, p) <= m
  return {
    vault,
    vaultOpen: () => game.progress.unlocks.parasail,
    nearVault: () => near(vault, VAULT_REACH_M),
    /** Opens the door when she stands at it with all six plates lit; false, with nothing done, otherwise. */
    tryOpen() {
      if (vault === null || this.vaultOpen() || !this.nearVault() || !doorLit(game)) return false
      game.apply({ type: 'vault-open' })
      return true
    },
  }
}
