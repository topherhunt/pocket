// Gate for the corruption clearing rules (src/pocket/clearing.js): pressure, strain, Guardians, seeds, healing, saves.
//
//   node scripts/check-pocket-clearing.mjs

import { CLEARING, corruptScale, allCleared, createClearing, defeatGuardian, deposit, guardianOf, isCleared, learnCleared, load, noteFight, pressure, save, seedLiftable, strainOver, takeSeed, zoneLevel } from '../src/pocket/clearing.js'
import { readFileSync } from 'node:fs'
import { FORMS } from '../src/pocket/stats.js'
import { HABITATS, UNSEEN } from '../src/pocket/habitat.js'
import { levelAt, wildBand } from '../src/pocket/danger.js'
import { Taken } from '../src/v2/taken.js'
import { GooLook } from '../src/v2/render/corruption.js'
import { CLEARED_KIND, ZoneClearing } from '../src/v2/zone-clearing.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (f) => { try { f(); return false } catch { return true } }

const form = Object.keys(FORMS).find((f) => FORMS[f].tier === 'F' || FORMS[f].tier === 'S' || FORMS[f].tier === 'C')
const zones = [
  { id: 'forest0', guardian: { family: FORMS[form].family, form } },
  { id: 'snow1', guardian: { family: FORMS[form].family, form } },
]

// --- size ---
{
  const us = Array.from({ length: 20000 }, (_, k) => (k + 0.5) / 20000), sizes = us.map(corruptScale)
  const mean = sizes.reduce((a, b) => a + b, 0) / sizes.length
  check(Math.min(...sizes) >= 1.25 && Math.max(...sizes) <= 2.0, 'a corrupt creature is 1.25 to 2.0 times its size')
  check(Math.abs(mean - 1.5) < 0.01, 'a corrupt creature averages 1.5 times its size', mean.toFixed(3))
  check(CLEARING.guardian.scale === CLEARING.size.min + CLEARING.size.span, 'a Guardian stands at the top of that range')
}

// --- pressure ---
{
  const c = createClearing()
  check(pressure(c, 'forest0', 0, false) === 0, 'a fresh zone at world minute 0 has no pressure')
  check(pressure(c, 'forest0', CLEARING.pressure.minutesPer * 2, false) === 2, 'pressure rises one step per world hour')
  check(pressure(c, 'forest0', 0, true) === CLEARING.pressure.flare, 'the door\'s flare adds a step')
  for (let i = 0; i < CLEARING.pressure.usesPer; i++) noteFight(c, 'forest0')
  check(pressure(c, 'forest0', 0, false) === 1 && pressure(c, 'snow1', 0, false) === 0, 'every few fights in a zone add a step to that zone only')
  check(pressure(c, 'forest0', 100000, true) === CLEARING.pressure.cap, 'pressure never passes the cap')
}

// --- levels and strain ---
check(zoneLevel(10, 0) === Math.ceil(10 * CLEARING.wildMul), 'an uncleared zone raises a wild level by the zone multiplier')
check(zoneLevel(10, 3) > zoneLevel(10, 0), 'each pressure step raises zone levels')
check(zoneLevel(99, 4) === 100, 'zone levels stop at 100')
{
  const g = guardianOf(zones[0], 0), top = wildBand(FORMS[form].tier)[1]
  check(g.form === form && g.id === 'guardian:forest0' && g.scale === CLEARING.guardian.scale, 'a Guardian is its zone\'s form, id\'d by zone, scaled up')
  check(g.level >= top && g.level >= levelAt(FORMS[form].tier, CLEARING.guardian.band), 'a Guardian stands at the top of its tier\'s wild band or higher')
  check(guardianOf(zones[0], 4).level > g.level, 'pressure raises a Guardian\'s level')
  check(throws(() => guardianOf({ id: 'x', guardian: { family: 'f', form: 'no-such-form' } }, 0)), 'a Guardian of an unknown form throws')
}
check(strainOver(60, 1, 100) === CLEARING.strain.perMin, 'a minute at full depth costs the strain rate')
check(strainOver(60, 0.5, 100) === CLEARING.strain.perMin / 2, 'strain scales with depth')
check(strainOver(60, 0, 100) === 0, 'no strain outside the goo')
check(strainOver(600, 1, CLEARING.strain.floor + 1) === 1, 'strain never takes her under the floor')
check(strainOver(60, 1, CLEARING.strain.floor) === 0, 'strain stops at the floor')

// --- guardian, seed, deposit ---
{
  const c = createClearing()
  check(!seedLiftable(c, 'forest0') && throws(() => takeSeed(c, zones, 'forest0')), 'a seed cannot be lifted before its Guardian falls')
  defeatGuardian(c, zones, 'forest0')
  check(seedLiftable(c, 'forest0') && !seedLiftable(c, 'snow1'), 'beating a Guardian frees only its own seed')
  check(throws(() => defeatGuardian(c, zones, 'nowhere')), 'beating the Guardian of an unknown zone throws')
  takeSeed(c, zones, 'forest0')
  check(c.carried.includes('forest0') && !seedLiftable(c, 'forest0'), 'a lifted seed is carried and cannot be lifted twice')
  check(throws(() => deposit(c, 'snow1')), 'depositing a seed she does not carry throws')
  deposit(c, 'forest0')
  check(isCleared(c, 'forest0') && c.carried.length === 0, 'depositing heals the zone and empties her hands')
  check(throws(() => defeatGuardian(c, zones, 'forest0')), 'a healed zone has no Guardian left to beat')
  noteFight(c, 'forest0')
  check(c.fights.forest0 === undefined, 'fights in a healed zone are not counted')
  check(!allCleared(c, zones), 'not every zone is healed after one')
  learnCleared(c, 'snow1')
  check(allCleared(c, zones), 'a peer\'s healing counts toward every zone being healed')
}
{
  const c = createClearing()
  defeatGuardian(c, zones, 'snow1'); takeSeed(c, zones, 'snow1')
  learnCleared(c, 'snow1')
  check(c.carried.length === 0 && isCleared(c, 'snow1'), 'a peer healing the zone whose seed she carries takes the seed from her hands')
}

// --- save and load ---
{
  const c = createClearing()
  defeatGuardian(c, zones, 'forest0'); takeSeed(c, zones, 'forest0'); noteFight(c, 'snow1')
  const back = load(save(c), zones)
  check(JSON.stringify(back) === JSON.stringify(c), 'a saved state loads back identical')
  const bad = (mut) => { const d = JSON.parse(save(c)); mut(d); return throws(() => load(JSON.stringify(d), zones)) }
  check(bad((d) => { d.version = 9 }), 'loading a wrong version throws')
  check(bad((d) => { d.cleared = ['ghost'] }), 'loading an unknown zone throws')
  check(bad((d) => { d.beaten = [] }), 'loading a carried seed whose Guardian never fell throws')
  check(bad((d) => { d.cleared = ['forest0'] }), 'loading a seed carried from a healed zone throws')
  check(bad((d) => { d.beaten = ['forest0', 'forest0'] }), 'loading a repeated zone throws')
  check(bad((d) => { d.fights = { snow1: -1 } }), 'loading a negative fight count throws')
  check(bad((d) => { delete d.carried }), 'loading a missing list throws')
}

// --- the room's clearing (src/v2/zone-clearing.js) ---
{
  const placed = zones.map((z, i) => ({ ...z, seed: { x: 100 * i, z: -50, y: 0 } }))
  const taken = new Taken()
  const a = new ZoneClearing({ taken }), heard = []
  a.onCleared = (id, mine) => heard.push([id, mine])
  a.attach(placed)
  defeatGuardian(a.c, placed, 'forest0'); takeSeed(a.c, placed, 'forest0')
  check(a.heal('forest0') === 1 && a.isCleared('forest0'), 'healing a zone leaves the count of zones still dark')
  check(taken.has(CLEARED_KIND, 0, -50) && !taken.has(CLEARED_KIND, 100, -50), 'a healed zone is announced to the room at its seed only')
  check(heard.length === 1 && heard[0][0] === 'forest0' && heard[0][1] === true, 'healing tells the caller it was her own')
  const b = new ZoneClearing({ taken: new Taken() })
  b.attach(placed)
  b.taken.add(CLEARED_KIND, 100, -50)
  b.poll()
  check(b.isCleared('snow1') && !b.isCleared('forest0'), 'a peer\'s entry in the registry heals that zone here')
  let seen = null
  b.onCleared = (id, mine) => { seen = [id, mine] }
  b.poll()
  check(seen === null, 'a zone already learnt is not reported twice')
  const late = new ZoneClearing({ taken: new Taken() })
  late.load(a.save())
  check(late.save() === a.save(), 'a save read before the plan exists is kept as it was')
  late.attach(placed)
  check(late.isCleared('forest0') && late.taken.has(CLEARED_KIND, 0, -50), 'attaching the plan applies the save and tells the room')
  const bad = new ZoneClearing({ taken: new Taken() })
  bad.load(JSON.stringify({ ...JSON.parse(a.save()), cleared: ['ghost'] }))
  check(throws(() => bad.attach(placed)), 'a save naming a zone the plan lacks throws when the plan arrives')
  late.load(null)
  check(late.healedCount() === 0, 'loading nothing starts afresh')
}

// --- every form a zone can field has a roster body (wild-creatures throws on a missing one) ---
{
  const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
  const lacking = Object.entries(HABITATS).filter(([f]) => !UNSEEN.includes(f)).flatMap(([, H]) => Object.keys(H.forms)).filter((n) => !bodies[n.toLowerCase()])
  check(lacking.length === 0, 'every wild form, so every Guardian and hostile form, has a roster body', lacking.join(', '))
}

// --- the goo heals outward from the seed (render/corruption.js recede)
{
  const n = 8, depth = new Uint8Array(n * n), zone = new Uint8Array(n * n).fill(1)
  for (let k = 0; k < n * n; k++) depth[k] = Math.round(255 * (k % n) / (n - 1))
  const look = new GooLook()
  look.setPlan({ zones: [{ id: 'z' }], grid: { n, cell: 16, half: 64, zone, depth } })
  const cover = (k) => look.plan.data[2 * k]
  const seed = n - 1, edge = 0, mid = 4
  check(cover(seed) === 255 && cover(mid) === 255 && cover(edge) === 128, 'an unhealed zone is whole: full cover inside, half at its edge')
  look.recede(0, 0.3)
  check(cover(seed) === 0 && cover(mid) === 255 && cover(edge) === 128, 'a third healed, the seed end is clear and the rim is untouched')
  look.recede(0, 0.7)
  check(cover(seed) === 0 && cover(mid) === 0 && cover(edge) > 0, 'two thirds healed, the front has passed the middle but not the rim')
  look.recede(0, 1)
  check(look.plan.data.every((v, i) => i % 2 === 1 || v === 0), 'a healed zone has no goo at all')
}

if (failures) { console.log(`\n${failures} failed`); process.exit(1) }
console.log('\nall ok')
