// Beds (design/pocket/systems/v5-client.md §C Towns): sleeping heals her and her creatures and passes the night to the morning. A bed is `{ place, bed }`, a content id and an index: the hut's beds, and the inns' (world/buildings.js). Three-free.

import { hutLayout } from '../../v2/layers/hut.js'
import { BED_REACH_M } from '../../v2/vitals.js'
import { townBedAt } from '../world/buildings.js'

export const MORNING_HOUR = 7

/** The world position of `bed` ({place, bed}) as vitals.js takes beds: x, z, floor. */
export function bedAt(world, bed) {
  if (bed.place !== 'hut') return townBedAt(world, bed)
  const beds = hutLayout(world.places.hut).beds
  if (!(bed.bed in beds)) throw new Error(`rest: the hut has no bed ${bed.bed}`)
  return beds[bed.bed]
}

/** She lies down at `bed` with her feet at `at` ({x, z}): throws out of reach. Heals her and her party, skips the clock to the next morning (unless `skip` is false: in a room the relay moves the clock), returns the hours slept. */
export function sleepAt({ world, bed, at, health, party, clock, skip = true }) {
  const b = bedAt(world, bed)
  if (Math.hypot(at.x - b.x, at.z - b.z) > BED_REACH_M) throw new Error(`rest: ${Math.hypot(at.x - b.x, at.z - b.z).toFixed(1)} m from the bed, reach is ${BED_REACH_M}`)
  return passNight({ health, party, clock, skip })
}

/** Heals her and her party and skips the clock to the next morning (`skip` false: only says how many hours that is). Returns the hours passed. */
export function passNight({ health, party, clock, skip = true }) {
  health.heal()
  party.healAll()
  const to = (MORNING_HOUR - clock.hour + 24) % 24
  const hours = to === 0 ? 24 : to
  if (skip) clock.skip(hours)
  return hours
}
