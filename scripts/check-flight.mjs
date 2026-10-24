// Node-side gate for the flight toolkit (src/sim/flight.js): a plan is built on
// a flat stand-in world and flown tick by tick, headless.
//
//   node scripts/check-flight.mjs

import { FLIGHT, bearing, followLeg, planFlight, stepLand, stepStoop } from '../src/sim/flight.js'
import { mulberry32 } from '../src/sim/mathx.js'
import { TICK_S, swing } from '../src/sim/score.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const GROUND = 5
const prey = { x: 150, z: 100 }
const world = {
  heightAt: () => GROUND,
  floorAt: (dest) => dest.y,
  spotAt: (site, x, z) => ({ x, y: GROUND + 1, z }),
  roster: () => [{ key: 'deer' }],
  poseAt: (key, t) => ({ x: prey.x + 2 * t, y: GROUND, z: prey.z }),
}
const home = { x: 0, y: GROUND + 3, z: 0 }
const start = { x: 0, y: GROUND + 40, z: 0, heading: 0.5, speed: FLIGHT.PATROL_MPS * FLIGHT.LOITER_PACE }
const BUDGET = 400

/** Flies the plan from `start` with no ease onto phrase ends (a layer's ease, EASE_S in score.js, takes up what is left): the body, the worst miss of a leg's or landing's end pose, the miss of the stoop's, and the worst height under the floor of a leg that began above it. */
function fly(phrases, t0) {
  const body = { ...start, pitch: 0, roll: 0, phase: 1.3 }
  let t = t0
  let miss = 0
  let stoopMiss = 0
  let sunk = 0
  for (const ph of phrases) {
    const above = body.y >= GROUND + FLIGHT.MIN_AGL
    for (let e = 0; e < ph.dur; e += TICK_S) {
      t += TICK_S
      if (ph.kind === 'fly') followLeg(body, TICK_S, ph, e, GROUND + FLIGHT.MIN_AGL, t)
      else if (ph.kind === 'stoop') stepStoop(body, TICK_S, ph)
      else if (ph.kind === 'land') stepLand(body, TICK_S, ph)
      else { body.x = ph.to.x; body.y = ph.to.y; body.z = ph.to.z; body.speed = 0 }
      if (ph.kind === 'fly' && above) sunk = Math.max(sunk, GROUND + FLIGHT.MIN_AGL - body.y)
    }
    const m = Math.hypot(body.x - ph.to.x, body.y - ph.to.y, body.z - ph.to.z)
    if (ph.kind === 'stoop') stoopMiss = Math.max(stoopMiss, m)
    else miss = Math.max(miss, m)
  }
  return { body, miss, stoopMiss, sunk }
}

const patrol = planFlight(home, start, mulberry32(7), true, BUDGET, 0, world)
const kinds = patrol.map((p) => p.kind)
check(kinds.includes('stoop') && kinds.at(-1) === 'land', 'a hungry flight with prey stoops and ends on a landing', kinds.join(','))
const back = patrol.filter((p) => p.kill)
check(back.length >= 2 && back.every((p) => p.kill.prey === 'deer' && p.kill.struck > 0), 'the way home carries the kill on its return leg and landing')
check(patrol.reduce((s, p) => s + p.dur, 0) <= BUDGET, 'the flight fits its budget')

const explore = planFlight(home, start, mulberry32(11), false, BUDGET, 0, world)
check(explore.some((p) => p.kind === 'rest') && explore.at(-1).kind === 'land', 'an exploring flight perches somewhere and ends on a landing')
check(!explore.some((p) => p.kind === 'stoop'), 'an exploring flight does not hunt')

for (const [label, plan] of [['hunting', patrol], ['exploring', explore]]) {
  const r = fly(plan, 0)
  check(r.miss < 45, `a ${label} flight comes within an ease of every leg's and landing's end pose`, `worst miss ${r.miss.toFixed(1)} m`)
  const to = plan.at(-1).to
  if (label === 'hunting') check(r.stoopMiss < 60, 'the stoop closes on the strike within an ease', `${r.stoopMiss.toFixed(1)} m`)
  check(Math.hypot(r.body.x - to.x, r.body.z - to.z) < FLIGHT.LAND_SNAP_M * 4, `a ${label} flight finishes on the nest`)
  check(r.sunk <= 1, `a ${label} flight never flies under its floor`, `${r.sunk.toFixed(1)} m under`)
}

const stoop = patrol.find((p) => p.kind === 'stoop')
const strike = world.poseAt('deer', patrol.slice(0, patrol.indexOf(stoop) + 1).reduce((s, p) => s + p.dur, 0))
check(Math.hypot(stoop.to.x - strike.x, stoop.to.z - strike.z) < 5 && Math.abs(stoop.to.y - strike.y - FLIGHT.STRIKE_AGL) < 1e-6, 'the stoop ends on where the moving prey is when it lands')
check(Math.abs(swing(stoop.to.heading, bearing(stoop.from, stoop.to))) < 1e-9, 'the stoop is flown along its own bearing')

const again = planFlight(home, start, mulberry32(7), true, BUDGET, 0, world)
check(JSON.stringify(again) === JSON.stringify(patrol), 'a plan is a pure function of its seed')

if (failures) { console.log(`\n${failures} failed`); process.exit(1) }
console.log('\nall flight checks passed')
