// Holds the wildlife stream (design/pocket/workstreams/wildlife.md) to its docs: habitat.js against
// design/pocket/wildlife/habitats.md and the roster, then the spawn rule (src/pocket/spawn.js) walked over every
// cell of the baked island for several days. Needs `npm run bake:v3`.
//
//   node scripts/check-wild-creatures.mjs

import { swampHabitat } from '../src/v3/swamp.js'
import { readFileSync } from 'node:fs'

import * as THREE from 'three'

import { ALL_DAY, GROUNDS, HABITATS, HOURS, REACTIONS, SURFACE, TIER_ORDER, UNSEEN, WATER, WOODED, inHours, reactionOf } from '../src/pocket/habitat.js'
import { BIOME_TIER, START_RING, TierField, safeThreads, wildBand } from '../src/pocket/danger.js'
import { SPAWN, WaterIndex, cellGroup, groupAt, regimeAt, siteQuery } from '../src/pocket/spawn.js'
import { SEED } from '../src/v2/config.js'
import { levelScale } from '../src/pocket/stats.js'
import { CLEARING } from '../src/pocket/clearing.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { BiomeField } from '../src/v2/layers/biome.js'
import { BiomeQuery } from '../src/v3/query.js'
import { BIOMES } from '../src/v3/biomes.js'
import { CavernQuery } from '../src/v3/caverns.js'
import { loadIslandField } from './lib/island-field.mjs'
import { loadWildIsland } from './lib/wild-island.mjs'
import { WildCreatures } from '../src/v2/render/wild-creatures.js'
import { SharedCards } from '../src/v2/render/shared-cards.js'
import { SENSE_M, notices, senseM } from '../src/pocket/encounter.js'
import { mulberry32 } from '../src/sim/mathx.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const doc = (p) => readFileSync(new URL(`../design/pocket/${p}`, import.meta.url), 'utf8')

// --- the roster: every family's forms and tiers by section, and whether it lays
const roster = doc('creatures/roster.md')
const families = new Map()
for (const section of roster.split(/^## /m).slice(1)) {
  const biome = section.slice(0, section.indexOf('\n')).trim()
  for (const [line, family, chain] of section.matchAll(/^\| (\w+) \| ([^|]+) \|.*$/gm)) {
    if (family === 'Family') continue
    const egg = line.split('|').at(-2).trim()
    families.set(family, { biome, lays: egg !== 'live young', forms: Object.fromEntries([...chain.matchAll(/(\w+) \((\w), /g)].map((m) => [m[1], m[2]])) })
  }
}
check(families.size > 80, 'the roster parses', `${families.size} families`)

// --- habitat.js on its own terms and against the roster
const BELOW = ['cave', 'depths']
for (const [family, H] of Object.entries(HABITATS)) {
  const R = families.get(family)
  check(!!R, `${family} is on the roster`)
  if (!R) continue
  const forms = Object.keys(H.forms)
  const bad = [
    ...H.biomes.filter((b) => !SURFACE.includes(b)).map((b) => `biome ${b}`),
    ...H.ground.filter((g) => !(g in GROUNDS)).map((g) => `ground ${g}`),
    ...H.hours.filter((h) => !(h in HOURS)).map((h) => `hour ${h}`),
    ...H.biomes.filter((b) => !WOODED.includes(b) && H.ground.every((g) => g === 'edge' || g === 'wood')).map((b) => `no ground it can find in ${b}`),
    ...(H.nest ?? []).filter((g) => !(g in GROUNDS)).map((g) => `nest ${g}`),
  ]
  if (!!H.nest !== R.lays) bad.push(R.lays ? 'no nest for a family that lays' : 'a nest for live young')
  if (JSON.stringify(H.forms) !== JSON.stringify(R.forms)) bad.push(`forms ${JSON.stringify(H.forms)} for the roster's ${JSON.stringify(R.forms)}`)
  if (!(Number.isInteger(H.group[0]) && H.group[0] >= 1 && H.group[1] >= H.group[0])) bad.push(`group ${H.group}`)
  if (H.led && !forms.includes(H.led)) bad.push(`leader ${H.led}`)
  if (typeof H.reacts === 'object' && Object.keys(H.reacts).join() !== forms.join()) bad.push(`reacts names ${Object.keys(H.reacts).join('/')} for ${forms.join('/')}`)
  for (const form of forms) if (!REACTIONS.includes(reactionOf(family, form))) bad.push(`${form} reacts ${reactionOf(family, form)}`)
  check(bad.length === 0, `${family}'s habitat is well formed`, bad.join(', '))
  if (R.biome === 'Caverns') check(H.ground.every((g) => BELOW.includes(g)), `${family} keeps to the caverns`, H.ground.join())
  else if (R.biome !== 'Waters') check(H.biomes.includes(R.biome.toLowerCase()), `${family} lives in its roster biome`, `${R.biome} vs ${H.biomes.join()}`)
}
const missing = [...families.keys()].filter((f) => !HABITATS[f] && !UNSEEN.includes(f))
check(missing.length === 0, 'every roster family but the unseen has a habitat', missing.join(', '))
const unused = Object.keys(GROUNDS).filter((g) => !Object.values(HABITATS).some((H) => H.ground.includes(g)))
check(unused.length === 0, "every ground is somebody's", unused.join(', '))

// --- hours tile the day
const covered = new Array(24).fill(0)
for (const [a, b] of Object.values(HOURS)) for (let h = a; h !== b; h = (h + 1) % 24) covered[h]++
check(covered.every((n) => n === 1) && ALL_DAY.join() === Object.keys(HOURS).join(), 'the hours cover the day once', covered.join(''))

// --- habitats.md's tables against the data
const table = doc('wildlife/habitats.md')
const rows = [...table.matchAll(/^\| (\w+) \| ([^|]+) \| ([^|]+) \| ([\d-]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].filter((m) => m[1] !== 'Family')
const list = (s) => s.split(',').map((x) => x.trim())
for (const [, family, biomes, ground, group, led, hours, reacts, nest] of rows) {
  const H = HABITATS[family]
  if (!H) { check(false, `${family} in habitats.md has data`); continue }
  const docBiomes = biomes.trim() === 'any' ? SURFACE : list(biomes)
  const docHours = hours.trim() === 'all' ? ALL_DAY : list(hours)
  const [lo, hi = lo] = group.split('-').map(Number)
  const docReacts = reacts.includes(' ') ? Object.fromEntries(list(reacts).map((r) => r.split(' '))) : reacts.trim()
  const same = docBiomes.join() === H.biomes.join() && list(ground).join() === H.ground.join() && lo === H.group[0] && hi === H.group[1] &&
    (led.trim() === '--' ? !H.led : led.trim() === H.led) && docHours.join() === H.hours.join() && JSON.stringify(docReacts) === JSON.stringify(H.reacts) &&
    (nest.trim() === 'live young' ? !H.nest : list(nest).join() === H.nest?.join())
  check(same, `${family}'s row matches habitat.js`)
}
check(rows.length === Object.keys(HABITATS).length, 'every habitat has a row', `${rows.length} rows, ${Object.keys(HABITATS).length} habitats`)

// --- the spawn rule on the island
const DAYS = 6
const t0 = Date.now()
const { island, doc: layerDoc, heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const threads = safeThreads({ roads: plan.roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts), towns: plan.townPlan.towns })
const cover = new BiomeField({ seed: SEED, ground: field })
const biomes = new BiomeQuery(island.ground, island.n, island.cell)
const tiers = new TierField(biomes, BIOMES.map((b) => b.id))
const habitat = swampHabitat(field, { waterLevel: (x, z) => layers.waterLevelAt(x, z), water: new WaterIndex(layerDoc) })
const site = siteQuery({ biome, tier: (x, z) => tiers.at(x, z), coastM: (x, z) => coast.at(x, z), roadM: threads.roadM, townM: threads.townM, height: (x, z) => field.heightAt(x, z),
  snowLine: (x, z) => layers.snowLineAt(x, z), waterLevel: habitat.waterLevel, cover: (x, z) => cover.coverAt(x, z), water: habitat.water, opening: plan.spawn })
const caverns = new CavernQuery(biomes, coast)
const caves = plan.mouths.map((m) => ({ ...caverns.at(m.x, m.z), x: m.x, z: m.z, coastM: coast.at(m.x, m.z), cave: true, tier: tiers.at(m.x, m.z) }))

const groups = []
const N = Math.ceil(coast.half / SPAWN.cell)
let cells = 0
for (let day = 0; day < DAYS; day++) {
  const hour = (6 + day * 5) % 24
  for (let j = -N; j < N; j++) for (let i = -N; i < N; i++) {
    if (day === 0 && site((i + 0.5) * SPAWN.cell, (j + 0.5) * SPAWN.cell).coastM >= 0) cells++
    const g = cellGroup(SEED, site, i, j, { day, hour })
    if (g) groups.push({ ...g, hour, day, cell: [i, j], at: site(g.x, g.z) })
  }
  caves.forEach((c, k) => { for (let slot = 0; slot < 8; slot++) { const g = groupAt(SEED, [k, slot, 0xca7e], c, { day, hour }); if (g) groups.push({ ...g, hour, at: c }) } })
}
const surface = groups.filter((g) => !g.at.cave)
console.log(`  island: ${cells} land cells, ${DAYS} days: ${surface.length / DAYS | 0} surface groups a day (${((surface.length / DAYS) / (cells * SPAWN.cell ** 2 / 1e6)).toFixed(1)} per km²), ${(groups.length - surface.length) / DAYS | 0} in ${caves.length} cave systems; ${((Date.now() - t0) / 1000).toFixed(1)} s`)

const seen = new Set(groups.map((g) => g.family))
const unseen = Object.keys(HABITATS).filter((f) => !seen.has(f))
check(unseen.length === 0, 'every family is reachable somewhere', unseen.join(', '))
const hatch = SURFACE.filter((b) => !surface.some((g) => g.at.biome === b && g.members.some((m) => m.tier === 'H')))
check(hatch.length === 0, 'hatchlings in every biome', hatch.join(', '))
const apex = SURFACE.map((b) => [b, surface.filter((g) => g.at.biome === b)]).map(([b, gs]) => [b, gs.filter((g) => g.members.some((m) => m.tier === 'A')), gs.length])
check(apex.every(([, a]) => a.length > 0), 'apexes in every biome', apex.map(([b, a, n]) => `${b} ${a.length}/${n}`).join(', '))
// Pure forest only (blended tier under 1.05, as check-pocket-danger's `pure()`): at a border the tier ramps toward the neighbour's apex share by design.
const tame = apex.find(([b]) => b === 'forest')[1].filter((g) => g.at.tier < 1.05 && Math.min(g.at.coastM, g.at.roadM, g.at.townM) < 100).map((g) => `${g.family} at ${g.x | 0},${g.z | 0}`)
check(tame.length === 0, 'no apex in pure forest within 100 m of a road, the coast or a village', tame.slice(0, 5).join(', '))

const mean = (gs) => { const ls = gs.flatMap((g) => g.members.map((m) => m.level)); return ls.reduce((a, b) => a + b, 0) / ls.length }
// Standard error of `mean` over groups (members of one group share its roll, so the group is the sample).
const stderr = (gs) => {
  const ms = gs.map((g) => mean([g])), mu = ms.reduce((a, b) => a + b, 0) / ms.length
  return Math.sqrt(ms.reduce((a, m) => a + (m - mu) ** 2, 0) / (ms.length - 1) / ms.length)
}
// Neighbouring bands may tie within two standard errors; the ends must not.
const rising = (xs, err) => xs.every((x, k) => k === 0 || x > xs[k - 1] - 2 * Math.hypot(err[k], err[k - 1])) && xs.at(-1) > xs[0] + 2 * Math.hypot(err.at(-1), err[0])
const BANDS = [[0, 75], [75, 200], [200, Infinity]]
for (const b of SURFACE) {
  const gs = BANDS.map(([lo, hi]) => surface.filter((g) => g.at.biome === b && g.at.roadM >= lo && g.at.roadM < hi))
  const ms = gs.map(mean)
  check(rising(ms, gs.map(stderr)), `${b}: mean level rises away from roads`, ms.map((m) => m.toFixed(1)).join(' < '))
}
const byTier = [1, 2, 3, 4].map((t) => mean(surface.filter((g) => BIOME_TIER[g.at.biome] === t)))
check(byTier.every((m, k) => k === 0 || m > byTier[k - 1]), 'mean level rises with biome tier', byTier.map((m) => m.toFixed(1)).join(' < '))
const below = mean(groups.filter((g) => g.at.cave))
check(below > mean(surface), 'the caverns run higher than the surface', `${below.toFixed(1)} vs ${mean(surface).toFixed(1)}`)

const wrong = surface.flatMap((g) => g.members.filter((m) => coast.at(m.x, m.z) < 0 || threads.townM(m.x, m.z) <= 0).map((m) => `${m.form} at ${m.x | 0},${m.z | 0}`))
check(wrong.length === 0, 'nothing stands in the sea or a village', wrong.slice(0, 5).join(', '))
// The starting ring (danger.md): level-1 hatchlings only round the opening cove, the gradient resumes past it.
const sp = plan.spawn
const inRing = surface.filter((g) => Math.hypot(g.x - sp.x, g.z - sp.z) <= START_RING.m)
check(inRing.length > 0 && inRing.every((g) => g.members.every((m) => m.tier === 'H' && m.level === START_RING.level)), 'inside the starting ring every wild creature is a level-1 hatchling', `${inRing.length} groups over ${DAYS} days`)
const beyond = surface.filter((g) => { const d = Math.hypot(g.x - sp.x, g.z - sp.z); return d > START_RING.m + 100 && d < 1500 })
check(beyond.some((g) => g.members.some((m) => m.level > START_RING.level)), 'past the ring the normal gradient resumes', `${beyond.length} groups to 1.5 km`)
const soaked = surface.filter((g) => {
  const wet = HABITATS[g.family].ground.filter((x) => WATER.includes(x)).length
  return g.at.waterM <= 0 ? wet === 0 : wet === HABITATS[g.family].ground.length
}).map((g) => `${g.family} at ${g.x | 0},${g.z | 0}`)
check(soaked.length === 0, 'swimmers stand in water, waders in or out, the rest on dry ground', soaked.slice(0, 5).join(', '))
check(groups.every((g) => g.active === inHours(HABITATS[g.family].hours, g.hour) && g.members.length > 0), 'a group is out in its hours and rests outside them')
check(groups.every((g) => g.members.filter((m) => m.form === HABITATS[g.family].led).length <= 1), 'a group has at most one leader')

const nests = groups.filter((g) => g.nest)
const laying = Object.keys(HABITATS).filter((f) => HABITATS[f].nest)
// Laying families whose groups should have brooded at least 5 times; the rarest may not have, by chance.
const expect = (f) => groups.filter((g) => g.family === f).length * SPAWN.nest
const barren = laying.filter((f) => !nests.some((g) => g.family === f))
check(barren.every((f) => expect(f) < 5), 'every laying family nests somewhere', `${nests.length / DAYS | 0} nests a day; none for ${barren.map((f) => `${f} (${expect(f).toFixed(1)} expected)`).join(', ')}`)
const strays = nests.filter((g) => Math.hypot(g.nest.x - g.x, g.nest.z - g.z) > SPAWN.brood || (!g.at.cave && (coast.at(g.nest.x, g.nest.z) < 0 || threads.townM(g.nest.x, g.nest.z) <= 0)))
check(strays.length === 0, 'a nest lies near its parents, clear of sea and village', strays.slice(0, 5).map((g) => `${g.family} at ${g.nest.x | 0},${g.nest.z | 0}`).join(', '))
check(nests.every((g) => !g.nest.guarded || (g.members[0].x === g.nest.x && g.members[0].z === g.nest.z)), 'a guarded nest has its leader on it')
const open = nests.filter((g) => !g.at.cave && !HABITATS[g.family].nest.every((x) => WATER.includes(x)) && !(site(g.nest.x, g.nest.z).tuck >= SPAWN.tucked))
check(open.length === 0, 'a nest on land is tucked in, never out in the open', open.slice(0, 5).map((g) => `${g.family} at ${g.nest.x | 0},${g.nest.z | 0}`).join(', '))
const nestTiers = TIER_ORDER.map((t) => nests.filter((g) => g.nest.tier === t))
// Counts, falling: negated so `rising` reads them, with Poisson error.
check(rising(nestTiers.map((ns) => -ns.length), nestTiers.map((ns) => Math.sqrt(ns.length))), 'the higher the tier, the rarer the nest', nestTiers.map((ns) => ns.length).join(' > '))
const share = (ns, f) => ns.filter(f).length / ns.length
check(nestTiers.every((ns, k) => ns.length < 20 || Math.abs(share(ns, (g) => g.nest.guarded) - SPAWN.guarded[k]) < Math.max(0.1, 3.5 * Math.sqrt((SPAWN.guarded[k] * (1 - SPAWN.guarded[k])) / ns.length))), 'and the likelier a parent sits on it',
  nestTiers.map((ns) => share(ns, (g) => g.nest.guarded).toFixed(2)).join(' < '))
check(Math.abs(share(nests, (g) => g.nest.egg) - SPAWN.egg) < 0.05, 'about three quarters of nests hold an egg', share(nests, (g) => g.nest.egg).toFixed(2))
check(nests.every((g) => g.nest.form === Object.keys(HABITATS[g.family].forms)[0]), "a nest holds the family's first form")
const later = [...surface.slice(0, 300), ...nests.filter((g) => g.cell).slice(0, 300)].map((g) => {
  const time = { day: g.day + (g.hour >= 12 ? 1 : 0), hour: (g.hour + 12) % 24 }
  return [g, cellGroup(SEED, site, g.cell[0], g.cell[1], time), time]
})
// A night keeps one roll day from its dusk to its dawn; pairs are 12 h apart, so only those inside one night or one day qualify.
const rollOf = (g, t) => JSON.stringify(regimeAt(SEED, g.cell, t.day, t.hour))
const sameRegime = later.filter(([a, b, t]) => b && rollOf(a, { day: a.day, hour: a.hour }) === rollOf(a, t))
check(sameRegime.length > 100 && sameRegime.every(([a, b]) => a.family === b.family && a.x === b.x && a.members[0].form === b.members[0].form && (!a.nest) === (!b.nest) && (!a.nest || (a.nest.x === b.nest.x && a.nest.z === b.nest.z))),
  'a group and its nest hold through its day or night regime', `${sameRegime.length} of ${later.length} pairs share a regime; ${sameRegime.filter(([a, b]) => a.family !== b.family).length} differ in family, ${sameRegime.filter(([a, b]) => a.x !== b.x).length} in place, ${sameRegime.filter(([a, b]) => (!a.nest) !== (!b.nest)).length} in nest`)

// --- the streamed roster creatures (src/pocket/wild-world.js, src/v2/render/wild-creatures.js): design/pocket/wildlife/renderer.md
const WI = await loadWildIsland()
const T = (seconds) => ({ day: 2, hour: 10, seconds })
const spots = (n, seed, ok) => {
  const rnd = mulberry32(seed), out = []
  while (out.length < n) {
    const x = (rnd() * 2 - 1) * WI.coast.half * 0.8, z = (rnd() * 2 - 1) * WI.coast.half * 0.8
    if (WI.coastM(x, z) >= 60 && ok(x, z)) out.push({ x, z })
  }
  return out
}
const wild = (x, z) => WI.roadM(x, z) >= 300 && WI.coastM(x, z) >= 300
const near = (x, z) => WI.roadM(x, z) < 60 && WI.coastM(x, z) >= 60

// Two worlds built apart, walked the same way, hold the same creatures.
{
  const you = spots(1, 11, wild)[0], a = WI.newWorld(), b = WI.newWorld()
  const walk = (w) => { for (let k = 0; k < 120; k++) w.update({ x: you.x + k * 1.4 * 0.5, z: you.z, yaw: 0 }, T(500 + k * 0.5), 0.5) ; return JSON.stringify(w.dump()) }
  a.warm({ ...you, yaw: 0 }, T(500)); b.warm({ ...you, yaw: 0 }, T(500))
  const da = walk(a), db = walk(b)
  check(JSON.parse(da).length > 5 && da === db, 'two clients walking the same way see the same creatures, species and spots', `${JSON.parse(da).length} creatures`)
}

// Size is 1% a level over level 1, times the corrupt roll inside a zone.
{
  const you = spots(1, 11, wild)[0], at = { ...you, yaw: 0 }
  const plain = WI.newWorld(), zoned = WI.newWorld()
  zoned.corruptAt = () => ({ id: 'z', step: 0 })
  plain.warm(at, T(500)); zoned.warm(at, T(500))
  const ratio = (c) => c.scale / levelScale(c.level)
  check(plain.creatures.length > 5 && plain.creatures.every((c) => c.corrupt === null && Math.abs(ratio(c) - 1) < 1e-12), 'a wild creature is 1% bigger per level over level 1 (level 1 is 1.0x)', `${plain.creatures.length} creatures, levels ${Math.min(...plain.creatures.map((c) => c.level))}-${Math.max(...plain.creatures.map((c) => c.level))}`)
  check(plain.creatures.some((c) => c.level > 1 && c.scale > 1), 'a creature above level 1 is drawn larger than 1.0x')
  check(zoned.creatures.length > 5 && zoned.creatures.every((c) => c.corrupt === 'z' && Math.abs(ratio(c) - 1.25) < 1e-9), 'a corrupt creature is its level scale times 1.25', `${zoned.creatures.length} creatures`)
  check(zoned.creatures.every((c) => Math.abs(c.attackM - Math.min(4, Math.max(1.4, 1.4 + 0.35 * plain.bodies[c.key].sizeM * c.scale))) < 1e-9), 'a creature\'s reach follows its level-scaled size')
  check(Math.abs(levelScale(1) - 1) < 1e-12 && Math.abs(levelScale(50) - 1.49) < 1e-12 && Math.abs(levelScale(100) - 1.99) < 1e-12, 'the level scale is 1.0 at level 1, 1.49 at 50 and 1.99 at the cap of 100')
}

// A world warmed at the cove holds only level-1 hatchlings within the ring, 
{
  const w = WI.newWorld()
  w.warm({ x: sp.x, z: sp.z, yaw: 0 }, T(0))
  const there = w.creatures.filter((c) => Math.hypot(c.x - sp.x, c.z - sp.z) <= START_RING.m)
  check(there.length > 0 && there.every((c) => c.tier === 'H' && c.level === START_RING.level), 'the streamed world round the cove holds only level-1 hatchlings inside the ring', `${there.length} creatures`)
}

// A straight 2 km walk through wild country: encounters per km, with every encounter released.
{
  let km = 0, n = 0
  for (const [i, { x, z }] of spots(8, 7, wild).entries()) {
    const w = WI.newWorld(), yaw = i * 0.8, you = { x, z, yaw }
    w.onEncounter((e) => { n++; w.release(e.pack.map((p) => p.id)) })
    w.warm(you, T(0))
    for (let s = 0, t = 0; s < 2000 && WI.coastM(you.x, you.z) >= 0; t += 0.2) {
      you.x += Math.cos(yaw) * 0.29; you.z += Math.sin(yaw) * 0.29; s += 0.29
      if (wild(you.x, you.z)) km += 0.00029
      w.update(you, T(t), 0.2)
    }
  }
  check(km > 3 && n / km >= 3, 'no journey through wild country goes far without a fight', `${(n / km).toFixed(1)} encounters per km over ${km.toFixed(1)} km`)
}

// While a fight is on, no other creature turns on her: a second encounter would make FightController.begin throw.
{
  let fights = 0, second = 0, held = 0
  for (const [i, { x, z }] of spots(8, 7, wild).entries()) {
    const w = WI.newWorld(), yaw = i * 0.8, you = { x, z, yaw }
    let fight = null
    w.onEncounter((e) => {
      if (fight) { second++; return }
      fight = e
      fights++
      w.freeze(e.pack.map((p) => p.id))
    })
    w.warm(you, T(0))
    let t = 0
    for (let s = 0; s < 2000 && !fight && WI.coastM(you.x, you.z) >= 0; t += 0.2) {
      you.x += Math.cos(yaw) * 0.29; you.z += Math.sin(yaw) * 0.29; s += 0.29
      w.update(you, T(t), 0.2)
    }
    if (fight) for (let k = 0; k < 600; k++, t += 0.2) { w.update(you, T(t), 0.2); held++ }
  }
  check(fights >= 4 && second === 0, 'no second creature strikes while a fight is on', `${fights} fights, ${second} second encounters in ${held * 0.2 | 0} s held`)
}

// Off the road the creatures a spot holds are stronger than beside it.
{
  const mean = (pts) => { let sum = 0, cnt = 0; for (const p of pts) { const w = WI.newWorld(); w.warm({ ...p, yaw: 0 }, T(0)); for (const c of w.creatures) if (Math.hypot(c.x - p.x, c.z - p.z) < 120) { sum += c.level; cnt++ } } return sum / cnt }
  const roadSide = mean(spots(10, 3, near)), offRoad = mean(spots(10, 5, wild))
  check(offRoad > roadSide * 2, 'off-road creatures are much stronger than road-side ones', `mean level ${roadSide.toFixed(0)} beside roads, ${offRoad.toFixed(0)} off them`)
}

// The awareness half circle.
{
  const c = { x: 0, z: 0, heading: 0.7 }, f = (d, a) => ({ x: Math.cos(0.7 + a) * d, z: Math.sin(0.7 + a) * d })
  const s = senseM('stalk', 0)
  check(notices(c, f(s * 0.9, 0), s) && notices(c, f(s * 0.9, 1.4), s) && notices(c, f(s * 0.9, -1.4), s), 'a creature notices you inside its sense, anywhere in the half circle it faces')
  check(!notices(c, f(s * 0.9, 1.8), s) && !notices(c, f(s * 0.9, Math.PI), s), 'and not from behind it')
  check(!notices(c, f(s * 1.1, 0), s) && notices(c, f(1, Math.PI), s), 'nor past its sense, except a bump from any side')
  check(Object.values(SENSE_M).every((m) => m > 0) && senseM('stalk', 4) > senseM('stalk', 0), 'a higher tier senses further')
}

// The draw bound: the nearest `max` creatures, however many are around; near ones LOD 0 of their species' own InstancedMesh, far ones cards of the shared pool.
{
  const dir = new URL('../public/creatures/roster/', import.meta.url)
  const buf = (f) => { const b = readFileSync(new URL(f, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
  const rosterJson = JSON.parse(readFileSync(new URL('roster.json', dir), 'utf8'))
  const cards = new SharedCards(4096)
  const wc = new WildCreatures(new THREE.Scene(), WI.newWorld(), { roster: rosterJson, geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { max: 4, cards })
  const you = spots(1, 19, wild)[0]
  wc.world.warm({ ...you, yaw: 0 }, T(0))
  for (let k = 0; k < 10; k++) wc.update({ ...you, yaw: 0 }, T(k * 0.1), 0.1)
  const drawn = () => wc.mesh.children.filter((m) => m.visible).reduce((n, m) => n + m.count, 0)
  check(wc.stats.candidates > 4 && wc.stats.drawn === 4 && drawn() === 4, 'at most `max` creatures are drawn, the nearest ones', `${wc.stats.candidates} candidates, ${drawn()} drawn`)
  const species = new Set([...wc.live.keys()].map((id) => wc.world.byId.get(id)?.key ?? id))
  check(wc.mesh.children.length > 0 && wc.mesh.children.every((m) => m.isInstancedMesh && m.name.startsWith('wild-creatures-') && m.count > 0 && m.visible), 'each species near her is one InstancedMesh, and every mesh made is drawn', `${wc.mesh.children.length} meshes`)
  check(wc.mesh.children.length <= species.size && wc.mesh.children.every((m, i, all) => all.findIndex((o) => o.name === m.name) === i), 'a species is never more than one mesh', `${wc.mesh.children.length} meshes`)
  const body = Object.values(wc.bodies).find((b) => b.clips.idle)
  check(wc.mesh.children.every((m) => m.geometry.index.count / 3 === wc.bodies[m.name.slice('wild-creatures-'.length)].lods[0].tris), 'a mesh is its species\' LOD 0 and no other tier')

  // A creature past its mesh's reach is a card of the pool, once its species has a picture; until then it stays a mesh.
  const far = { ...you, x: you.x + 60 }
  const wcFar = new WildCreatures(new THREE.Scene(), WI.newWorld(), { roster: rosterJson, geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { max: 40, cards: new SharedCards(4096) })
  wcFar.world.warm({ ...you, yaw: 0 }, T(0))
  for (let k = 0; k < 10; k++) wcFar.update({ ...you, yaw: 0 }, T(k * 0.1), 0.1)
  const before = wcFar.stats.cards
  check(before === 0, 'with no picture baked, no creature is a card', `${before} cards`)
  for (const key of Object.keys(wcFar.bodies)) wcFar.pictures.set(key, wcFar.cards.addPicture({ kind: 'heading', cx: 0, cy: 0.5, hw: 1, hh: 1 }))
  for (let k = 0; k < 10; k++) wcFar.update({ ...you, yaw: 0 }, T(1 + k * 0.1), 0.1)
  const meshN = wcFar.stats.meshes, cardN = wcFar.stats.cards
  check(wcFar.stats.drawn <= meshN + cardN && wcFar.stats.drawn > 0 && cardN > 0, 'every creature drawn is a mesh, a card, or a mesh dissolving into its card', `${meshN} meshes, ${cardN} cards`)
  check(wcFar.rung.view.getVisibleAt && [...wcFar.rung.held].every((e) => e.card >= 0 && wcFar.rung.view.getVisibleAt(e.card)), 'a held card is a visible instance of the pool')
  check([...wcFar.live.values()].filter((e) => e.card >= 0).every((e) => e.rung === 1), 'only creatures on the card rung hold a card')
  check([...wcFar.live.values()].filter((e) => e.rung === 0).every((e) => e.card < 0), 'a creature on the mesh rung holds no card')
}

{
  const forms = Object.values(JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms)
  const CEILING_M = 10.5
  const biggest = forms.reduce((a, f) => (f.sizeM > a.sizeM ? f : a))
  const maxCorrupt = biggest.sizeM * levelScale(100) * CLEARING.size
  check(maxCorrupt <= CEILING_M, `no creature is drawn past ${CEILING_M} m, a corrupt level 100 one included`, `${biggest.id} ${maxCorrupt.toFixed(2)} m`)
  const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
  const seen = Object.fromEntries([...'HCSFA'].map((t) => {
    const [lo, hi] = wildBand(t)
    return [t, median(forms.filter((f) => f.tier === t).map((f) => f.sizeM * levelScale((lo + hi) / 2)))]
  }))
  check('HCSFA'.split('').every((t, i, all) => i === 0 || seen[all[i - 1]] < seen[t]), 'the median size seen at a tier\'s mid wild level rises H < C < S < F < A', Object.entries(seen).map(([t, m]) => `${t} ${m.toFixed(2)}`).join(', '))
}

const count = {}
for (const g of groups) count[g.family] = (count[g.family] ?? 0) + 1
console.log(`  per family over ${DAYS} days: ${Object.keys(HABITATS).map((f) => `${f} ${count[f] ?? 0}`).join(', ')}`)

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
