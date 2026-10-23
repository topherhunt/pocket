// The town shops' roles (design/pocket/systems/economy.md §Shops): which building trade holds which role, and the pocket item shop each role keeps. Pure data; layers/towns.js assigns `building.role`, shops.js and the shop panel read it.

/** Role id by building `trade` (layers/towns.js). */
export const ROLE_OF_TRADE = { inn: 'innkeeper', potions: 'alchemist', enchanter: 'enchanter', handler: 'handler', trader: 'trader' }
export const ROLES = Object.values(ROLE_OF_TRADE)
/** Building trade by role id. */
export const TRADE_OF_ROLE = Object.fromEntries(Object.entries(ROLE_OF_TRADE).map(([t, r]) => [r, t]))
/** The src/pocket/items/shops.js shop each role keeps. */
export const SHOP_OF_ROLE = { innkeeper: 'inn', alchemist: 'alchemist', enchanter: 'enchanter', handler: 'handler', trader: 'trading-post' }
/** The folk body that keeps each role's counter (layers/trades.js bodies). */
export const KEEPER_BODY = { innkeeper: 'innkeeper', alchemist: 'alchemist', enchanter: 'herbalist', handler: 'hunter', trader: 'miner' }
/** The shop sign hung outside each role's door (render/town-props.js sign-<name>). */
export const SIGN_OF_ROLE = { innkeeper: 'tankard', alchemist: 'flask', enchanter: 'crystal', handler: 'creature', trader: 'sack' }
/** Roles the biome-spread rule guarantees in every biome that has towns; innkeeper and trader are in every town. */
export const SPREAD_ROLES = ['alchemist', 'enchanter', 'handler']

/** Roles of a town: `{ role: buildingIndex }`. */
export function rolesOf(town) {
  const out = {}
  town.buildings.forEach((b, i) => {
    if (b.trade !== undefined && b.trade in ROLE_OF_TRADE) out[ROLE_OF_TRADE[b.trade]] = i
  })
  return out
}
