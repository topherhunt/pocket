// ---------------------------------------------------------------------------
// FLIGHT TOOLKIT for future flying apex creatures: cruise and swoop, hunt and
// stoop on prey, carry the kill home, land on a nest. Creature-agnostic and
// pure arithmetic (no three.js, no DOM), NOT WIRED INTO THE GAME YET: no layer
// imports it; scripts/check-flight.mjs is its only caller.
//
// It is the flight half of the Aurora dragons' score (design/pocket/creatures/
// flight-toolkit.md), lifted out of them when they were removed. A layer built
// on it plans a chapter of phrases over sim/score.js (a phrase is `{ kind, dur,
// from, to, ... }`, a pose `{ x, y, z, heading, speed }`, +X forward, a
// positive heading toward -Z), then integrates the body each tick:
//
//   plan:   planFlight (patrol legs, perches, the hunt, the way home) built from
//           legPhrase / huntPhrases / homewardPhrases / landPhrase / restPhrase;
//   fly:    followLeg for a `fly` phrase (after the leg's ghost, no lower than a
//           floor), steer toward a point for a `stoop` or `land` phrase.
//
// A leg ends at LOITER_PACE of its cruise, the ghost's pace, so the ease onto
// the planned end pose has no speed to make up. A body is `{ x, y, z, heading,
// pitch, roll, speed, phase }`; `phase` offsets the cruise meander per body.
//
// The `world` a plan asks (planFlight, homewardPhrases, landPhrase):
//   heightAt(x, z)            ground height
//   floorAt(dest, u, v)       the floor height at (dest.x + u, dest.z + v)
//   spotAt(site, x, z)        a perch `{ x, y, z, ... }` or null (exploring only)
//   roster(x, z, r)           prey `[{ key, ... }]` within r (hunting only)
//   poseAt(key, t)            where prey `key` is at world time t, closed form
// ---------------------------------------------------------------------------

import { clamp, lerp } from './mathx.js'
import { swing } from './score.js'

/** Tunables, in metres, seconds and radians. TURN_RATE sets the turning circle: widen it past PATROL_MPS / TURN_RATE and legTime's clock no longer fits the turns, so legs end far off their ghost. */
export const FLIGHT = Object.freeze({
  PATROL_MPS: 24, HUNT_MPS: 32, DIVE_MPS: 44, LAND_MPS: 5, ACCEL: 6,
  TURN_RATE: 1.2, LAND_TURN_RATE: 1.5, PITCH_MAX: 0.5, DIVE_PITCH: 1.1, PITCH_RATE: 0.8, BANK: 0.7, ROLL_RATE: 1.2,
  // The cruise meander: bearing swing and climb swing (radians), their periods (s), and the height over the floor the downward swoop fades out across.
  CAREEN: 0.4, CAREEN_S: 5, SWOOP: 0.3, SWOOP_S: 8, SWOOP_ROOM: 10,
  PATROL_M: 300, CRUISE_AGL: [40, 80], MIN_AGL: 15, LOOK_AHEAD_M: 40,
  HUNT_M: 250, STOOP_M: 80, STOOP_AGL: 50, STRIKE_AGL: 2, STOOP_PAD_S: 1,
  LAND_M: 30, RETURN_AGL: 30, LAND_SNAP_M: 3, TOUCHDOWN: 0.8, FLIGHT_SLACK: 1.15, LAND_PAD_S: 4,
  // A leg is flown after its ghost: the ghost's pace as a fraction of the cruise, the slowest and fastest the body flies against it, how far ahead of it the body steers, and how hard it closes.
  LOITER_PACE: 0.9, SLOW_PACE: 0.5, SPRINT_PACE: 1.3, LOITER_M: 10, LEAD_M: 30, PACE_GAIN: 0.3,
  // The shortest leg: one nearer its start has no room to come round onto its end line.
  MIN_LEG_M: 80,
  // Exploring: the share of aims that become a landing and a perch (PERCH_S seconds), and the most aims tried.
  VISIT_P: 0.5, PERCH_S: [20, 60], MAX_AIMS: 64,
})

const roll = (rand, [lo, hi]) => lerp(lo, hi, rand())

/** The heading that carries the body from a to b. */
export const bearing = (a, b) => Math.atan2(-(b.z - a.z), b.x - a.x)
/** What a turn of `a` radians flown on an arc costs over flying its chord, in radians of turn. */
export const turnLag = (a) => Math.abs(a) - 2 * Math.sin(Math.abs(a) / 2)
export const gap3 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)

/** Seconds a leg from pose `a` to pose `b` at `mps` is given: the line at the ghost's pace, the climb or descent at the steepest cruise, and what the turns onto the line and onto the end heading cost over flying straight. */
export function legTime(a, b, mps, p = FLIGHT) {
  const h = bearing(a, b)
  return Math.hypot(b.x - a.x, b.z - a.z) / (mps * p.LOITER_PACE) + Math.abs(b.y - a.y) / (mps * Math.sin(p.PITCH_MAX)) + (turnLag(swing(a.heading, h)) + turnLag(swing(h, b.heading))) / p.TURN_RATE
}

/** Seconds a stoop from `a` onto `b` is given: the dive at the mean of the pace it starts at and DIVE_MPS, at the cruise's slack, and STOOP_PAD_S. */
export function stoopTime(a, b, p = FLIGHT) {
  return (gap3(a, b) / (0.5 * (a.speed + p.DIVE_MPS))) * p.FLIGHT_SLACK + p.STOOP_PAD_S
}

/** Where a leg that lands on `dest` ends: LAND_M short of its centre along the approach heading `h`, RETURN_AGL over it, at `mps`. */
export function approachPose(dest, h, mps, p = FLIGHT) {
  return { x: dest.x - Math.cos(h) * p.LAND_M, y: dest.y + p.RETURN_AGL, z: dest.z + Math.sin(h) * p.LAND_M, heading: h, speed: mps * p.LOITER_PACE }
}

/** A leg from `from` to `to` at `mps` in `mode`, its clock sized by the distance; `dest` is the floor it lands on, if it does. */
export function legPhrase(from, to, mps, mode, dest = null, p = FLIGHT) {
  if (to.speed !== mps * p.LOITER_PACE) throw new Error('flight: a leg whose end is not at its loiter pace')
  return { kind: 'fly', dur: legTime(from, to, mps, p), from, to, mps, mode, dest }
}

/** The landing on `dest` from the approach pose `from`: the glide to a touchdown short of the centre along the approach, on the floor there, stopped. */
export function landPhrase(dest, from, world, p = FLIGHT) {
  const s = p.TOUCHDOWN * p.LAND_SNAP_M
  const u = -Math.cos(from.heading) * s, v = Math.sin(from.heading) * s
  const to = { x: dest.x + u, y: world.floorAt(dest, u, v), z: dest.z + v, heading: from.heading, speed: 0 }
  return { kind: 'land', dur: gap3(from, to) / (p.LAND_MPS * Math.sin(p.DIVE_PITCH)) + p.LAND_PAD_S, from, to, dest }
}

/** A rest on `at` from pose `from` for `dur`, ending at the floor's centre facing a rolled way; with a `kill` (`{ prey, struck }`) it is the meal. */
export function restPhrase(at, from, dur, rand, world, kill = null) {
  return { kind: 'rest', dur, from, to: { x: at.x, y: world.floorAt(at, 0, 0), z: at.z, heading: rand() * Math.PI * 2, speed: 0 }, at, meal: kill !== null, kill }
}

/** The phrases that bring a body at `from` down on `dest`: the leg to the approach and the landing -- first, from nearer `dest` than a leg can come round from, a leg straight on along its heading to where one can. */
export function homewardPhrases(from, dest, mode, world, p = FLIGHT) {
  const out = []
  const reach = p.LAND_M + p.MIN_LEG_M
  if (Math.hypot(dest.x - from.x, dest.z - from.z) < reach) {
    const ux = Math.cos(from.heading), uz = -Math.sin(from.heading)
    const b = ux * (from.x - dest.x) + uz * (from.z - dest.z)
    const s = Math.max(p.MIN_LEG_M, -b + Math.sqrt(b * b - ((from.x - dest.x) ** 2 + (from.z - dest.z) ** 2) + reach * reach))
    const x = from.x + ux * s, z = from.z + uz * s
    const aim = { x, y: world.heightAt(x, z) + p.CRUISE_AGL[0], z, heading: from.heading, speed: p.PATROL_MPS * p.LOITER_PACE }
    out.push(legPhrase(from, aim, p.PATROL_MPS, mode, null, p))
    from = aim
  }
  const leg = legPhrase(from, approachPose(dest, bearing(from, dest), p.PATROL_MPS, p), p.PATROL_MPS, mode, dest, p)
  out.push(leg, landPhrase(dest, leg.to, world, p))
  return out
}

/**
 * The hunt of `prey` (a key `world.poseAt` knows) from pose `from` at world
 * time `t`: the leg to STOOP_M short of and STOOP_AGL over where the prey's
 * free plan has it when the leg ends, the leg resized to the moved prey thrice;
 * and the stoop onto its pose at the stoop's end, STRIKE_AGL over it. The stoop
 * carries the prey's key and its end is the strike.
 */
export function huntPhrases(from, prey, t, world, p = FLIGHT) {
  const over = { x: from.x, y: from.y, z: from.z, heading: from.heading, speed: p.HUNT_MPS * p.LOITER_PACE }
  let T = t
  for (let i = 0; i < 3; i++) {
    T = t + legTime(from, over, p.HUNT_MPS, p)
    const at = world.poseAt(prey, T)
    const b = bearing(from, at)
    over.x = at.x - Math.cos(b) * p.STOOP_M; over.y = at.y + p.STOOP_AGL; over.z = at.z + Math.sin(b) * p.STOOP_M
  }
  const strike = { x: over.x, y: over.y, z: over.z, heading: 0, speed: p.HUNT_MPS }
  let dur = 0
  for (let i = 0; i < 2; i++) {
    dur = stoopTime(over, strike, p)
    const at = world.poseAt(prey, T + dur)
    strike.x = at.x; strike.y = at.y + p.STRIKE_AGL; strike.z = at.z
  }
  over.heading = strike.heading = bearing(over, strike)
  const leg = legPhrase(from, over, p.HUNT_MPS, 'hunt', null, p)
  return [leg, { kind: 'stoop', dur, from: over, to: strike, prey }]
}

/**
 * One flight from pose `from` on the nest `home` at world time `t0`: legs to
 * aims within PATROL_M while `budget` seconds (the way home always counted)
 * allow, each aim CRUISE_AGL over its ground -- or, exploring, VISIT_P of the
 * time and where `world.spotAt` allows, a landing and a perch there -- then the
 * leg home and the landing on the nest. Hungry, with prey in the roster and the
 * hunt in the budget, the way home is the hunt and the return with the kill
 * (`phrase.kill = { prey, struck }` on the return leg, the landing and the meal).
 */
export function planFlight(home, from, rand, hungry, budget, t0, world, p = FLIGHT) {
  const mode = hungry ? 'patrol' : 'explore'
  const out = []
  let flown = 0
  let pos = from
  let prey = null
  if (hungry) {
    const herd = world.roster(home.x, home.z, p.HUNT_M)
    if (herd.length) prey = herd[(rand() * herd.length) | 0].key
  }
  const way = (at, T) => {
    if (prey === null) return homewardPhrases(at, home, 'return', world, p)
    const hunt = huntPhrases(at, prey, T, world, p)
    const kill = { prey, struck: T + hunt[0].dur + hunt[1].dur }
    const back = homewardPhrases(hunt[1].to, home, 'return', world, p)
    for (const ph of back) ph.kill = kill
    return [...hunt, ...back]
  }
  const cost = (phs) => phs.reduce((s, ph) => s + ph.dur, 0)
  if (prey !== null && cost(way(from, t0)) > budget) prey = null
  for (let n = 0; n < p.MAX_AIMS; n++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * p.PATROL_M
    const ax = home.x + Math.cos(a) * r, az = home.z + Math.sin(a) * r
    const agl = roll(rand, p.CRUISE_AGL)
    const spot = !hungry && rand() < p.VISIT_P ? world.spotAt(home, ax, az) : null
    const tail = []
    let leg
    if (spot) {
      leg = legPhrase(pos, approachPose(spot, bearing(pos, spot), p.PATROL_MPS, p), p.PATROL_MPS, mode, spot, p)
      const land = landPhrase(spot, leg.to, world, p)
      tail.push(land, restPhrase(spot, land.to, roll(rand, p.PERCH_S), rand, world))
    } else {
      const aim = { x: ax, y: world.heightAt(ax, az) + agl, z: az, heading: 0, speed: p.PATROL_MPS * p.LOITER_PACE }
      aim.heading = bearing(pos, aim)
      leg = legPhrase(pos, aim, p.PATROL_MPS, mode, null, p)
    }
    if (Math.hypot(leg.to.x - pos.x, leg.to.z - pos.z) < p.MIN_LEG_M) continue
    const end = tail.length ? tail[tail.length - 1].to : leg.to
    const spent = leg.dur + cost(tail)
    if (flown + spent + cost(way(end, t0 + flown + spent)) > budget) break
    out.push(leg, ...tail)
    flown += spent
    pos = end
  }
  out.push(...way(pos, t0 + flown))
  return out
}

let _gx = 0
let _gz = 0
/** Into (ghost.x, ghost.z): where phrase `ph` has the body `elapsed` seconds in. A leg's end is a ghost on the line through it along its heading, at its speed, reaching it on the phrase's end; any other phrase's is its end point. */
export function ghostAt(ph, elapsed, out) {
  const to = ph.to
  const back = ph.kind === 'fly' ? to.speed * Math.max(0, ph.dur - elapsed) : 0
  out.x = to.x - Math.cos(to.heading) * back
  out.z = to.z + Math.sin(to.heading) * back
  return out
}

/**
 * One tick of `dt` seconds steering `body` toward (tx, ty, tz) at up to `mps`:
 * heading closes on the bearing at `turnRate`, pitch on the climb angle at
 * PITCH_RATE (to `pitchMax`), roll leans into the turn by BANK, speed closes on
 * `mps` at ACCEL. With a `floor` (a cruise) the bearing and climb are swung by
 * slow sines of world time `now` and the body's phase, the downward swoop fading
 * out within SWOOP_ROOM of the floor; without one the flight is true. Returns
 * the distance left to the target.
 */
export function steer(body, dt, tx, ty, tz, mps, pitchMax, turnRate, floor = null, now = 0, p = FLIGHT) {
  const dx = tx - body.x
  const dy = ty - body.y
  const dz = tz - body.z
  const horiz = Math.hypot(dx, dz)
  let sw = swing(body.heading, Math.atan2(-dz, dx))
  let wantPitch = Math.atan2(dy, Math.max(horiz, 1))
  if (floor !== null) {
    const w = 2 * Math.PI * now
    sw += p.CAREEN * Math.sin(w / p.CAREEN_S + body.phase)
    let swoop = p.SWOOP * Math.sin(w / p.SWOOP_S + 1.7 * body.phase)
    if (swoop < 0) swoop *= clamp((body.y - floor) / p.SWOOP_ROOM, 0, 1)
    wantPitch += swoop
  }
  body.heading += clamp(sw, -turnRate * dt, turnRate * dt)
  wantPitch = clamp(wantPitch, -pitchMax, pitchMax)
  body.pitch += clamp(wantPitch - body.pitch, -p.PITCH_RATE * dt, p.PITCH_RATE * dt)
  // Banked into the turn: a left turn (heading increasing, toward -Z) dips the left wing, a negative roll about +X.
  const wantRoll = -clamp(sw, -1, 1) * p.BANK
  body.roll += clamp(wantRoll - body.roll, -p.ROLL_RATE * dt, p.ROLL_RATE * dt)
  body.speed += clamp(mps - body.speed, -p.ACCEL * dt, p.ACCEL * dt)
  const step = body.speed * dt
  const level = Math.cos(body.pitch) * step
  body.x += Math.cos(body.heading) * level
  body.z -= Math.sin(body.heading) * level
  body.y += Math.sin(body.pitch) * step
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

/**
 * One tick of a `fly` phrase `ph`, `elapsed` seconds in, flown after its ghost
 * no lower than `floor`: behind the ghost or level, steering LEAD_M past it along
 * the end line and closing at up to SPRINT_PACE; ahead, easing off to SLOW_PACE;
 * more than LOITER_M ahead, wheeling round at it again. The body never slows
 * below SLOW_PACE, so nothing holds it still in the air.
 */
export function followLeg(body, dt, ph, elapsed, floor, now, p = FLIGHT) {
  const to = ph.to
  const g = ghostAt(ph, elapsed, { x: 0, z: 0 })
  _gx = g.x
  _gz = g.z
  const cx = Math.cos(to.heading), cz = -Math.sin(to.heading)
  const along = (body.x - _gx) * cx + (body.z - _gz) * cz
  const lead = along > p.LOITER_M ? 0 : p.LEAD_M
  const mps = clamp(to.speed - p.PACE_GAIN * along, p.SLOW_PACE * ph.mps, p.SPRINT_PACE * ph.mps)
  return steer(body, dt, _gx + cx * lead, Math.max(to.y, floor), _gz + cz * lead, mps, p.PITCH_MAX, p.TURN_RATE, floor, now, p)
}

/** One tick of a `stoop`: the dive onto the strike at DIVE_MPS, flown true. */
export function stepStoop(body, dt, ph, p = FLIGHT) {
  const to = ph.to
  return steer(body, dt, to.x, to.y, to.z, p.DIVE_MPS, p.DIVE_PITCH, p.LAND_TURN_RATE, null, 0, p)
}

/** One tick of a `land` glide onto the touchdown at LAND_MPS, flown true; the distance left, which the caller settles the body on within LAND_SNAP_M. */
export function stepLand(body, dt, ph, p = FLIGHT) {
  const to = ph.to
  return steer(body, dt, to.x, to.y, to.z, p.LAND_MPS, p.DIVE_PITCH, p.LAND_TURN_RATE, null, 0, p)
}
