// The Vault door and the portals as game rules (design/pocket/systems/v5-client.md §C Vault and Portals; 00-requirements.md World and rooms). Three-free.
//
// Opening the door needs the key chain PocketHost already runs: six apexes tamed (beat door.ready), then arriving at the Vault fires door-opened (beat door.open). It sets progress parasail and portals. Portals are inert until then; once open, entering one is M5 (the portal realm), so the event reports it unbuilt.
//
// PocketGame.#run routes 'vault-open' and 'portal-enter' here; each throws when its rule is not met, so a refused event is never logged.

/** How near the door's centre she must stand to open it, metres. */
export const VAULT_REACH_M = 8
/** How near a portal's centre she must stand to enter it, metres. */
export const PORTAL_REACH_M = 4

/** True once the quest chain has opened the door (beat door.open). */
export const vaultKeyHeld = (game) => 'door.open' in game.host.quests.main.done

const dist = (game, p) => Math.hypot(p.x - game.player.x, p.z - game.player.z)

/** `{ 'vault-open': (game) => void, 'portal-enter': (game, { id }) => { realm: false, why } }`; `key(game) -> boolean` decides whether the door can open. */
export function makeVaultEvents({ key = vaultKeyHeld } = {}) {
  return {
    'vault-open': (game) => {
      const { vault } = game.world.places
      if (vault === null) throw new Error('vault-open: this world has no Vault')
      if (game.progress.unlocks.parasail && game.progress.unlocks.portals) throw new Error('vault-open: the door is already open')
      const d = dist(game, vault)
      if (d > VAULT_REACH_M) throw new Error(`vault-open: ${d.toFixed(1)} m from the door, reach is ${VAULT_REACH_M}`)
      if (!key(game)) throw new Error('vault-open: the door will not open without the key')
      game.progress.vaultOpened()
    },
    'portal-enter': (game, ev) => {
      const portal = game.world.places.portals.find((p) => p.id === ev.id)
      if (portal === undefined) throw new Error(`portal-enter: no portal ${ev.id}`)
      if (!game.progress.unlocks.portals) throw new Error(`portal-enter: ${ev.id} is inert until the Vault opens`)
      const d = dist(game, portal)
      if (d > PORTAL_REACH_M) throw new Error(`portal-enter: ${d.toFixed(1)} m from ${ev.id}, reach is ${PORTAL_REACH_M}`)
      console.warn(`portal ${ev.id}: portal realm not built`)
      return { realm: false, why: 'portal realm not built' }
    },
  }
}

/** The view-side helpers for `game`: what is near and whether the portals are open. Reads only; changes go through `game.apply`. */
export function installVault(game, { key = vaultKeyHeld } = {}) {
  const { vault, portals } = game.world.places
  const near = (p, m) => p !== null && dist(game, p) <= m
  return {
    vault,
    portals,
    vaultOpen: () => game.progress.unlocks.parasail,
    portalsOpen: () => game.progress.unlocks.portals,
    nearVault: () => near(vault, VAULT_REACH_M),
    nearPortal: () => portals.find((p) => near(p, PORTAL_REACH_M)) ?? null,
    /** Opens the door when she stands at it with the key (`key` must match makeVaultEvents's); false, with nothing done, otherwise. */
    tryOpen() {
      if (vault === null || this.vaultOpen() || !this.nearVault() || !key(game)) return false
      game.apply({ type: 'vault-open' })
      return true
    },
    /** Enters the portal she stands at, if they are open: the event's result, or null. */
    tryEnter() {
      const p = this.nearPortal()
      return p === null || !this.portalsOpen() ? null : game.apply({ type: 'portal-enter', id: p.id })
    },
  }
}
