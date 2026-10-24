// Holds the day and night spawn mix (design/pocket/wildlife/spawn.md, Day and night) to its numbers on the baked island:
// the diurnal/nocturnal tags, the diet lean, the composition by regime, the night level skew, the cave and starting-ring
// exemptions, determinism and the dawn/dusk turnover. Needs `npm run bake:v3`.
//
//   node scripts/check-wild-daynight.mjs

import { CavernQuery } from '../src/v3/caverns.js'
import { BiomeQuery } from '../src/v3/query.js'
import { BIOMES } from '../src/v3/biomes.js'
import { TierField } from '../src/pocket/danger.js'
import { HABITATS, HOURS } from '../src/pocket/habitat.js'
import { SPAWN, cellGroup, groupAt, regimeAt } from '../src/pocket/spawn.js'
import { SEED } from '../src/v2/config.js'
import { mulberry32 } from '../src/sim/mathx.js'
import { loadWildIsland } from './lib/wild-island.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const pct = (n, d) => (d === 0 ? 0 : n / d)

// --- the tags: every family has one, about 60/40 by forms, diet leaning the way the brief says
const fams = Object.entries(HABITATS)
check(fams.every(([, H]) => (H.active === 'day' || H.active === 'night') && (H.diet === 'herb' || H.diet === 'pred')), 'every family is tagged day or night and herb or pred')
const formCount = (H) => Object.keys(H.forms).length
const formsDay = fams.filter(([, H]) => H.active === 'day').reduce((a, [, H]) => a + formCount(H), 0)
const formsAll = fams.reduce((a, [, H]) => a + formCount(H), 0)
check(Math.abs(pct(formsDay, formsAll) - 0.6) <= 0.06, 'about 60% of forms are diurnal', `${formsDay}/${formsAll} = ${pct(formsDay, formsAll).toFixed(2)}`)
const share = (diet, active) => {
  const of = fams.filter(([, H]) => H.diet === diet)
  return pct(of.filter(([, H]) => H.active === active).length, of.length)
}
check(share('herb', 'day') > 0.6 && share('herb', 'day') > share('pred', 'day') + 0.2, 'herbivores lean diurnal', `herb ${share('herb', 'day').toFixed(2)} vs pred ${share('pred', 'day').toFixed(2)}`)
check(share('pred', 'night') > 0.5 && share('pred', 'night') > share('herb', 'night') + 0.2, 'predators lean nocturnal', `pred ${share('pred', 'night').toFixed(2)} vs herb ${share('herb', 'night').toFixed(2)}`)

// --- the island: the same cells at noon and at midnight
const wild = await loadWildIsland()
const C = SPAWN.cell
const cells = []
for (let j = -40; j < 40; j++) for (let i = -40; i < 40; i++) cells.push([i, j])
const at = (day, hour) => cells.map(([i, j]) => cellGroup(SEED, wild.site, i, j, { day, hour }))
const noon = at(3, 12), midnight = at(3, 23.5)
const tally = (groups, regime) => {
  const of = groups.filter((g) => g && g.regime === regime)
  return { n: of.length, day: of.filter((g) => HABITATS[g.family].active === 'day').length }
}
const dayT = tally(noon, 'day'), nightT = tally(midnight, 'night')
check(dayT.n > 300 && nightT.n > 300, 'the sampled island holds groups by day and night', `${dayT.n} by noon, ${nightT.n} by midnight`)
const dayShare = pct(dayT.day, dayT.n), nightShare = 1 - pct(nightT.day, nightT.n)
// The favoured tag is drawn at SPAWN.mix; a tier with no family of it at the site keeps the other tag, so the realised share runs a little under.
const realised = [SPAWN.mix - 0.17, SPAWN.mix + 0.03]
check(dayShare >= realised[0] && dayShare <= realised[1], `by day ${SPAWN.mix * 100}% favour diurnal; realised share of diurnal groups`, dayShare.toFixed(3))
check(nightShare >= realised[0] && nightShare <= realised[1], `by night ${SPAWN.mix * 100}% favour nocturnal; realised share of nocturnal groups`, nightShare.toFixed(3))
check(dayShare > 0.7 && nightShare > 0.7 && dayShare < 1 && nightShare < 1, 'both regimes keep a minority of the other tag')

// --- the night level skew: the same leader at noon and midnight in a cell that holds one both times
let ratioSum = 0, pairs = 0, capped = 0
for (let k = 0; k < cells.length; k++) {
  const a = noon[k], b = midnight[k]
  if (!a || !b || a.family !== b.family || a.regime !== 'day' || b.regime !== 'night' || a.members[0].baseLevel === 1) continue
  const x = a.members[0], y = b.members[0]
  if (x.baseLevel !== y.baseLevel || x.form !== y.form) continue
  pairs++
  ratioSum += y.level / x.level
}
check(pairs > 50, 'cells holding the same leader by noon and midnight are plentiful', `${pairs}`)
check(pairs > 0 && Math.abs(ratioSum / pairs - SPAWN.nightLevel) < 0.05, `night levels run ${SPAWN.nightLevel}x the day's for the same leader`, (ratioSum / pairs).toFixed(3))
const dayMean = noon.filter((g) => g).flatMap((g) => g.members.map((m) => m.level)), nightMean = midnight.filter((g) => g).flatMap((g) => g.members.map((m) => m.level))
const mean = (xs) => xs.reduce((a, v) => a + v, 0) / xs.length
check(mean(nightMean) > mean(dayMean) * 1.1, 'the whole night population is higher in level', `${mean(dayMean).toFixed(1)} -> ${mean(nightMean).toFixed(1)}`)

// --- exemptions: the starting ring takes no skew, caves have no regime
check([...midnight].filter((g) => g && g.regime === 'night' && g.members.some((m) => m.level < m.baseLevel)).length === 0, 'no night member is lower than its roll')
const biomes = new BiomeQuery(wild.island.ground, wild.island.n, wild.island.cell)
const tiers = new TierField(biomes, BIOMES.map((b) => b.id))
const caverns = new CavernQuery(biomes, wild.coast)
const caves = wild.plan.mouths.map((m) => ({ ...caverns.at(m.x, m.z), x: m.x, z: m.z, coastM: wild.coast.at(m.x, m.z), cave: true, tier: tiers.at(m.x, m.z) }))
let caveGroups = 0, caveNight = 0, caveSkew = 0
for (let k = 0; k < caves.length; k++) for (let slot = 0; slot < 8; slot++) for (const hour of [0, 12]) {
  const g = groupAt(SEED, [k, slot, 0xca7e], caves[k], { day: 1, hour })
  if (!g) continue
  caveGroups++
  if (g.regime !== 'day') caveNight++
  if (g.members.some((m) => m.level !== m.baseLevel || m.slot >= SPAWN.nightSlot)) caveSkew++
}
check(caveGroups > 0 && caveNight === 0 && caveSkew === 0, 'cavern groups have no regime and no skew, at noon or midnight', `${caveGroups} groups`)
check(noon.concat(midnight).filter((g) => g && g.regime === 'night' && g.members.every((m) => m.level === 1)).every((g) => g.members.every((m) => m.baseLevel === 1)), 'starting-ring hatchlings keep level 1 at night')

// --- determinism: same seed, cell, day and hour give the same group, for every peer
const again = at(3, 23.5)
check(JSON.stringify(again) === JSON.stringify(midnight), 'the same seed, day and hour give the same groups twice')
check(JSON.stringify(at(3, 12)) === JSON.stringify(noon), 'the noon groups repeat too')

// --- midnight: a night keeps one roll day, so the island does not move or re-roll across 00:00
const before = at(2, 23.99), after = at(3, 0.01)
const sig = (gs) => JSON.stringify(gs.map((g, k) => g && [cells[k], g.family, g.x, g.z, g.day, g.members.map((m) => [m.slot, m.form, m.level, m.x, m.z])]))
check(before.filter((g) => g).length > 300 && sig(before) === sig(after), 'groups at 23:59 and 00:01 are identical: family, places, members and slots', `${before.filter((g) => g).length} groups`)

// --- the turnover: cells flip regime at their own dusk and dawn, not all at once
const flipHours = (hours) => hours.map((h) => cells.filter(([i, j]) => regimeAt(SEED, [i, j], 3, h).regime === 'night').length)
const [early, late] = [HOURS.dusk[0] + 0.5, HOURS.dusk[1] - 0.5]
const nightAt = flipHours([HOURS.dusk[0] - 0.01, early, 18.5, late, HOURS.dusk[1] + 0.01])
check(nightAt[0] === 0 && nightAt[4] === cells.length, 'no cell is night before the dusk window, all are after it', nightAt.join(' '))
check(nightAt[1] > 0 && nightAt[1] < nightAt[2] && nightAt[2] < nightAt[3] && nightAt[3] < cells.length, 'dusk turns the cells over gradually through the window')
const dawnAt = flipHours([HOURS.dawn[0] - 0.01, 5.5, 6.5, 7.5, HOURS.dawn[1] + 0.01])
check(dawnAt[0] === cells.length && dawnAt[4] === 0 && dawnAt[1] > dawnAt[2] && dawnAt[2] > dawnAt[3] && dawnAt[3] > 0, 'dawn turns the cells back gradually through the window', dawnAt.join(' '))
// ids: a day member and a night member of one cell never share an id, so the turnover fades the old one out
const ids = new Set()
let clash = 0
for (let k = 0; k < cells.length; k++) for (const g of [noon[k], midnight[k]]) if (g) for (const m of g.members) {
  const id = `${cells[k]},${g.regime},${m.slot}`
  if (ids.has(id)) clash++
  ids.add(id)
}
check(clash === 0 && SPAWN.nightSlot > 20, 'day and night members of a cell take different slots')

// --- out of hours: a creature of the other tag is up and about; only a nest guard is abed
{
  const rnd = mulberry32(9)
  const out = { day: { off: 0, awake: 0, abed: [], guards: 0 }, night: { off: 0, awake: 0, abed: [], guards: 0 } }
  for (let n = 0; n < 16; n++) {
    let x, z
    do { x = (rnd() * 2 - 1) * wild.coast.half * 0.8; z = (rnd() * 2 - 1) * wild.coast.half * 0.8 } while (wild.coastM(x, z) < 100 || wild.roadM(x, z) < 100)
    for (const [regime, hour] of [['day', 12], ['night', 0]]) {
      const w = wild.newWorld(), you = { x, z, yaw: 0 }
      w.warm(you, { day: 3, hour, seconds: hour * 150 })
      for (let k = 1; k <= 5; k++) w.update(you, { day: 3, hour, seconds: hour * 150 + 0.1 * k }, 0.1)
      const o = out[regime]
      for (const c of w.creatures) {
        if (HABITATS[c.family].active === regime) continue
        o.off++
        if (c.resting) { if (c.guard) o.guards++; else o.abed.push(c.id) } else o.awake++
      }
    }
  }
  check(out.day.off > 50 && out.day.abed.length === 0 && out.day.awake > 0, 'nocturnal awake by day: nocturnal creatures out in the day are awake, not abed', `${out.day.off} of them, ${out.day.awake} awake, ${out.day.guards} nest guards abed, ${out.day.abed.length} others abed`)
  check(out.night.off > 50 && out.night.abed.length === 0 && out.night.awake > 0, 'diurnal awake by night: diurnal creatures out at night are awake, not abed', `${out.night.off} of them, ${out.night.awake} awake, ${out.night.guards} nest guards abed, ${out.night.abed.length} others abed`)
}

if (failures) {
  console.log(`\n${failures} FAILED`)
  process.exit(1)
}
console.log('\nall day and night checks passed')
