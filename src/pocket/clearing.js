// The corruption zones as play (design/pocket/systems/corruption.md, Clearing): what a zone does to her, the Guardian at its seed, the seed she carries to the Vault and the zones the Vault has healed. Three-free and clockless; the caller passes minutes.

import { levelAt, wildBand } from './danger.js'
import { FORMS } from './stats.js'

export const CLEARING = {
  size: { min: 1.25, span: 0.75, skew: 2 }, // a corrupt creature's size multiplier is min + span * u^skew for its seed's u in [0, 1): 1.25-2.0, mean 1.5
  wildMul: 1.3, // an uncleared zone's wild creatures are this much higher a level than the ground's roll, hostile and untameable
  guardian: { scale: 2.0, band: 1.0, perStep: 4 }, // a Guardian: bigger by `scale` (the top of `size`'s range), at its tier's `band` of danger (top of the wild band), `perStep` levels higher per pressure step
  strain: { perMin: 5, floor: 40 }, // HP a minute lost at depth 1 (scaled by depth), never taking her under `floor`
  pressure: { cap: 4, minutesPer: 60, usesPer: 4, flare: 1 }, // steps: one per `minutesPer` in the world, one per `usesPer` fights in the zone, one after the door's flare; at most `cap`
  seedM: 6, // how near the seed she must stand to lift it
}

const bad = (why) => { throw new Error(`clearing: ${why}`) }

export function createClearing() {
  return { version: 1, beaten: [], carried: [], cleared: [], fights: {} }
}

const known = (zones, id) => { if (!zones.some((z) => z.id === id)) bad(`no zone ${id}`) }

/** The pressure step (0..cap) of an uncleared zone: the world's age, fights fought in it, and whether the door has flared. */
export function pressure(c, zoneId, minutes, flared) {
  const P = CLEARING.pressure
  return Math.min(P.cap, Math.floor(minutes / P.minutesPer) + Math.floor((c.fights[zoneId] ?? 0) / P.usesPer) + (flared ? P.flare : 0))
}

/** A fight fought in `zoneId`: Pocket use strains the seal, so it counts toward the zone's pressure. */
export function noteFight(c, zoneId) {
  if (c.cleared.includes(zoneId)) return
  c.fights[zoneId] = (c.fights[zoneId] ?? 0) + 1
}

export const isCleared = (c, zoneId) => c.cleared.includes(zoneId)

/** The size multiplier of the corrupt creature whose seed rolled `u` in [0, 1). */
export const corruptScale = (u) => CLEARING.size.min + CLEARING.size.span * u ** CLEARING.size.skew

/** The level of a wild creature rolled at `level` inside an uncleared zone at `step` pressure. */
export const zoneLevel = (level, step) => Math.min(100, Math.ceil(level * (CLEARING.wildMul + 0.05 * step)))

/** The Guardian of `zone` (a planCorruption zone) at `step` pressure: its form, tier, level and scale. */
export function guardianOf(zone, step) {
  const G = CLEARING.guardian
  const F = FORMS[zone.guardian.form]
  if (F === undefined) bad(`${zone.id}'s Guardian ${zone.guardian.form} is no form`)
  const tier = F.tier
  const [, top] = wildBand(tier)
  return { id: `guardian:${zone.id}`, form: zone.guardian.form, family: zone.guardian.family, tier, level: Math.min(100, Math.ceil(Math.max(levelAt(tier, G.band), top) + G.perStep * step)), scale: G.scale }
}

/** HP lost over `dt` seconds standing at `depth` (0..1) with `hp` in hand; 0 once she is down to the floor. */
export function strainOver(dt, depth, hp) {
  const S = CLEARING.strain
  return Math.max(0, Math.min((S.perMin / 60) * depth * dt, hp - S.floor))
}

/** The Guardian of `zoneId` is down: its seed may be lifted. */
export function defeatGuardian(c, zones, zoneId) {
  known(zones, zoneId)
  if (c.cleared.includes(zoneId)) bad(`${zoneId} is already healed`)
  if (!c.beaten.includes(zoneId)) c.beaten.push(zoneId)
}

export const seedLiftable = (c, zoneId) => c.beaten.includes(zoneId) && !c.carried.includes(zoneId) && !c.cleared.includes(zoneId)

/** She lifts the seed of `zoneId`; it needs the Guardian beaten. */
export function takeSeed(c, zones, zoneId) {
  known(zones, zoneId)
  if (!seedLiftable(c, zoneId)) bad(`${zoneId}'s seed cannot be lifted`)
  c.carried.push(zoneId)
}

/** She gives the Vault `zoneId`'s seed: the zone is healed for good. Returns the zone id. */
export function deposit(c, zoneId) {
  const at = c.carried.indexOf(zoneId)
  if (at < 0) bad(`no seed of ${zoneId} is carried`)
  c.carried.splice(at, 1)
  c.cleared.push(zoneId)
  return zoneId
}

/** A peer healed `zoneId` (room netplay): it is cleared here too, with nothing carried or owed for it. */
export function learnCleared(c, zoneId) {
  if (c.cleared.includes(zoneId)) return
  c.cleared.push(zoneId)
  c.carried = c.carried.filter((z) => z !== zoneId)
}

/** Every surface zone is healed. */
export const allCleared = (c, zones) => zones.every((z) => c.cleared.includes(z.id))

export const save = (c) => JSON.stringify(c)

/** Parses and checks a saved state against the plan's `zones`; throws on any fault. */
export function load(text, zones) {
  const c = JSON.parse(text)
  if (c.version !== 1) bad(`version ${c.version}`)
  const ids = new Set(zones.map((z) => z.id))
  for (const k of ['beaten', 'carried', 'cleared']) {
    if (!Array.isArray(c[k])) bad(`${k} is no list`)
    for (const id of c[k]) if (!ids.has(id)) bad(`${k} names unknown zone ${id}`)
    if (new Set(c[k]).size !== c[k].length) bad(`${k} repeats a zone`)
  }
  for (const id of c.carried) if (!c.beaten.includes(id)) bad(`${id}'s seed is carried before its Guardian fell`)
  for (const id of c.carried) if (c.cleared.includes(id)) bad(`${id}'s seed is carried after its zone was healed`)
  for (const [id, n] of Object.entries(c.fights)) if (!ids.has(id) || !Number.isInteger(n) || n < 0) bad(`fights of ${id}`)
  return c
}
