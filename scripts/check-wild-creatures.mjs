// Holds the wildlife stream (design/pocket/workstreams/wildlife.md) to its docs: habitat.js against
// design/pocket/wildlife/habitats.md and the roster, then the spawn rule (src/pocket/spawn.js) walked over every
// cell of the baked island for several days. Needs `npm run bake:v3`.
//
//   node scripts/check-wild-creatures.mjs

import { swampHabitat } from '../src/v3/swamp.js'
import { readFileSync } from 'node:fs'

import * as THREE from 'three'

import { ALL_DAY, GROUNDS, HABITATS, HOURS, REACTIONS, SURFACE, TIER_ORDER, UNSEEN, WATER, WOODED, inHours, reactionOf, swimShareOf } from '../src/pocket/habitat.js'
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
import { goneM, longestM, swapM } from '../src/v2/render/marionettes.js'
import { shippedMarionettes } from './lib/shipped-marionettes.mjs'
import { SENSE_M, notices, senseM } from '../src/pocket/encounter.js'
import { mulberry32 } from '../src/sim/mathx.js'
import { WILD } from '../src/pocket/wild-world.js'
import { offHover } from './lib/hover-ends.mjs'
import { LIE_S, flies, flyOnly, hoverM, idleClip, knockdownAt, pickClip } from '../src/pocket/posture.js'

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
    // A cell that reaches past the field's edge is open sea.
    if (Math.max(Math.abs(i), Math.abs(i + 1), Math.abs(j), Math.abs(j + 1)) * SPAWN.cell >= coast.half) continue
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

// --- reactions by personality, calls, rest, the schedule: design/pocket/wildlife/renderer.md, Reactions and Life
/** A fresh world with an awake, walking, ground-bound creature of `reaction` 90 m or more from where the world was warmed: [world, creature]. Every other creature is deaf, so it alone reacts. */
const awakeOf = (reaction, seed, anim = 'walk') => {
  for (const spot of spots(80, seed, wild)) {
    const w = WI.newWorld()
    w.warm({ ...spot, yaw: 0 }, T(0))
    for (let k = 1; k <= 3; k++) w.update({ ...spot, yaw: 0 }, T(0.1 * k), 0.1)
    const c = w.creatures.find((o) => o.reaction === reaction && o.mode === 'wander' && o.anim === anim && !o.guard && !o.resting && !o.swims && !o.flies && !o.floats && o.calmUntil === 0
      && Math.hypot(o.x - spot.x, o.z - spot.z) > 90)
    if (c) {
      for (const o of w.creatures) if (o !== c) o.calmUntil = Infinity
      return [w, c]
    }
  }
  throw new Error(`no awake ${reaction} creature found`)
}
/** Runs `w` with the player standing at `you` for `secs`, calling `each(t)` after every 0.1 s frame; returns the sense events and the encounter. */
const stand = (w, you, secs, each) => {
  const calls = []
  let hit = null
  w.onSense((e) => { if (e.kind === 'call') calls.push(e) })
  w.onEncounter((e) => { hit = e })
  for (let k = 1; k <= secs * 10; k++) { w.update(you, T(0.3 + 0.1 * k), 0.1); each(0.1 * k) }
  return { calls, get hit() { return hit } }
}
const runs = (modes) => modes.filter((m, i) => i === 0 || m !== modes[i - 1])
const angleTo = (c, you) => Math.abs(Math.atan2(Math.sin(Math.atan2(you.z - c.z, you.x - c.x) - c.heading), Math.cos(Math.atan2(you.z - c.z, you.x - c.x) - c.heading)))

{
  const [w, c] = awakeOf('flee', 21)
  const D = (c.threatM + c.sense) / 2
  const you = { x: c.x - Math.cos(c.heading) * D, z: c.z - Math.sin(c.heading) * D, yaw: 0 } // behind it: prey senses all round
  const modes = [], back = []
  let last = { x: c.x, z: c.z }
  const r = stand(w, you, 9, () => {
    modes.push(c.mode)
    if (c.mode === 'back') { back.push({ v: Math.hypot(c.x - last.x, c.z - last.z) / 0.1, face: angleTo(c, you) }) }
    last = { x: c.x, z: c.z }
  })
  const sp = back.reduce((s, b) => s + b.v, 0) / Math.max(1, back.length)
  const mine = r.calls.filter((e) => e.id === c.id)
  check(runs(modes).filter((m) => m !== 'wander').slice(0, 2).join() === 'alert,back' && !modes.includes('hunt') && mine.length === 1 && mine[0].reaction === 'flee',
    'prey that notices her behind it calls, then backs away and does not charge outside its threat radius', `${runs(modes).join('>')}, ${mine.length} call, threat ${c.threatM.toFixed(0)} m, she stands at ${D.toFixed(0)} m`)
  check(back.length > 30 && sp >= 0.3 * c.walkV && sp <= 0.6 * c.walkV && back.every((b) => b.face < 0.2), 'back away then charge when close: the backing walk is slow, about half walk speed, and faces her', `${back.length} frames, ${sp.toFixed(2)} m/s of walk ${c.walkV.toFixed(2)}, worst facing error ${Math.max(...back.map((b) => b.face)).toFixed(2)} rad`)
  // ... and she walks up to it: inside the threat radius it charges and strikes.
  const seq = []
  let t0 = 0
  w.onEncounter(() => {})
  for (let k = 1; k <= 600 && c.mode !== 'engaged'; k++) {
    const dx = c.x - you.x, dz = c.z - you.z, d = Math.hypot(dx, dz)
    you.x += (dx / d) * 0.14; you.z += (dz / d) * 0.14
    w.update(you, T(10 + 0.1 * k), 0.1)
    if (seq.at(-1)?.[0] !== c.mode) seq.push([c.mode, d])
  }
  const hunt = seq.find(([m]) => m === 'hunt')
  check(!!hunt && hunt[1] <= c.threatM + 1.6 && seq.at(-1)[0] === 'engaged', 'back away then charge when close: once she is inside its threat radius it charges and strikes', `${seq.map(([m, d]) => `${m}@${d.toFixed(0)}`).join('>')}, threat ${c.threatM.toFixed(1)} m`)
}

{
  const [w, c] = awakeOf('stalk', 22)
  const D = 0.7 * c.sense
  const you = { x: c.x + Math.cos(c.heading) * D, z: c.z + Math.sin(c.heading) * D, yaw: 0 } // in front of it: a predator senses the half circle it faces
  const modes = [], at = []
  let last = { x: c.x, z: c.z }
  const r = stand(w, you, 40, () => {
    modes.push(c.mode)
    at.push({ m: c.mode, v: Math.hypot(c.x - last.x, c.z - last.z) / 0.1, d: Math.hypot(c.x - you.x, c.z - you.z) })
    last = { x: c.x, z: c.z }
  })
  const seq = runs(modes)
  const dur = (m) => at.filter((a) => a.m === m).length * 0.1
  const meanV = (m) => { const a = at.filter((x) => x.m === m); return a.reduce((s, x) => s + x.v, 0) / Math.max(1, a.length) }
  const rushAt = at.find((a) => a.m === 'hunt')
  check(seq.filter((m) => m !== 'wander').join('>') === 'alert>stalk>hunt>engaged' && r.calls.length === 1 && r.calls[0].reaction === 'stalk' && !!r.hit, 'predator call-hold-stalk-rush: it calls, holds, stalks, rushes and strikes, in that order', `${seq.join('>')}, ${r.calls.length} call`)
  check(dur('alert') >= WILD.holdS[0] - 0.15 && dur('alert') <= WILD.holdS[1] + 0.15, 'predator call-hold-stalk-rush: the alert hold lasts 1 to 2 s', `${dur('alert').toFixed(1)} s`)
  check(Math.abs(meanV('stalk') / (c.walkV * WILD.stalkV) - 1) < 0.25 && meanV('hunt') > meanV('stalk') && !!rushAt && rushAt.d <= c.rushM + 1.6, 'predator call-hold-stalk-rush: the stalk is the walk clip at stalk speed and the rush starts from pounce range', `stalk ${meanV('stalk').toFixed(2)} m/s, rush ${meanV('hunt').toFixed(2)} m/s from ${rushAt.d.toFixed(1)} m (rush range ${c.rushM.toFixed(1)})`)
}

{
  const [w, c] = awakeOf('stalk', 22)
  w.roomAt = () => c.room + 1
  const D = 0.7 * c.sense, you = { x: c.x + Math.cos(c.heading) * D, z: c.z + Math.sin(c.heading) * D, yaw: 0 }
  const modes = []
  const r = stand(w, you, 20, () => modes.push(c.mode))
  check(modes.every((m) => m === 'wander') && !r.hit, 'a predator takes no notice of anyone standing in another room', [...new Set(modes)].join('>'))
}

for (const reaction of ['defend', 'display']) {
  const [w, c] = awakeOf(reaction, 23)
  const D = 0.85 * c.sense
  const you = { x: c.x + Math.cos(c.heading) * D, z: c.z + Math.sin(c.heading) * D, yaw: 0 }
  const modes = []
  const home = { x: c.x, z: c.z }
  const r = stand(w, you, 8, () => modes.push(c.mode))
  const drift = Math.hypot(c.x - home.x, c.z - home.z)
  check(runs(modes).filter((m) => m !== 'wander').slice(0, 2).join('>') === 'alert>hold' && !modes.includes('hunt') && (reaction === 'defend' ? r.calls.length === 0 : r.calls.length === 1), `a ${reaction} creature holds its ground while she stands off`, `${runs(modes).join('>')}, ${r.calls.length} call, sense ${c.sense.toFixed(0)} m, she stands at ${D.toFixed(0)} m`)
  let struck = false
  w.onEncounter(() => { struck = true })
  for (let k = 1; k <= 600 && !struck; k++) {
    const dx = c.x - you.x, dz = c.z - you.z, d = Math.hypot(dx, dz)
    you.x += (dx / d) * 0.14; you.z += (dz / d) * 0.14
    w.update(you, T(20 + 0.1 * k), 0.1)
  }
  check(struck && c.mode === 'engaged', `a ${reaction} creature charges once she comes close`, `held ${drift.toFixed(1)} m off its place meanwhile`)
}

{
  const [w, c] = awakeOf('stalk', 24, 'sleep')
  const front = (D) => ({ x: c.x + Math.cos(c.heading) * D, z: c.z + Math.sin(c.heading) * D, yaw: 0 })
  const far = front(0.6 * c.sense), close = front(0.15 * c.sense)
  let woke = false
  for (let k = 1; k <= 15; k++) { w.update(far, T(0.3 + 0.1 * k), 0.1); woke = woke || c.mode !== 'wander' }
  const farRested = c.anim === 'sleep'
  check(farRested && !woke, 'a creature at rest does not notice her at 60% of its sense', `${c.mode}/${c.anim}, sense ${c.sense.toFixed(0)} m`)
  const x0 = c.x, z0 = c.z
  const you = { x: x0 + Math.cos(c.heading) * 0.15 * c.sense, z: z0 + Math.sin(c.heading) * 0.15 * c.sense, yaw: 0 }
  for (let k = 1; k <= 15; k++) w.update(you, T(2 + 0.1 * k), 0.1)
  check(c.mode !== 'wander' || c.calmUntil > 0, 'a creature at rest still notices her up close', `${c.mode}, she stands at ${(0.15 * c.sense).toFixed(1)} m of sense ${c.sense.toFixed(0)}`)
}

// While a fight is on, nothing notices inside its circle and whatever stands in it walks out.
{
  let fights = 0, insideTotal = 0, bad = []
  for (const [i, spot] of spots(24, 31, wild).entries()) {
    if (fights >= 3) break
    const w = WI.newWorld(), yaw = i * 0.8, you = { ...spot, yaw }
    let hit = null
    w.onEncounter((e) => { hit = e })
    w.warm(you, T(0))
    let t = 0
    for (let s = 0; s < 1500 && !hit && WI.coastM(you.x, you.z) >= 0; t += 0.2) { you.x += Math.cos(yaw) * 0.29; you.z += Math.sin(yaw) * 0.29; s += 0.29; w.update(you, T(t), 0.2) }
    if (!hit) continue
    const engaged = w.creatures.filter((c) => c.mode === 'engaged')
    const inCircle = (c) => engaged.some((e) => Math.hypot(c.x - e.x, c.z - e.z) < WILD.fightM + c.size)
    const inside = w.creatures.filter((c) => c.mode === 'wander' && c.dying === null && inCircle(c))
    if (!inside.length) continue
    fights++
    insideTotal += inside.length
    let noticed = 0
    for (let k = 0; k < 400; k++, t += 0.2) {
      w.update(you, T(t), 0.2)
      noticed += w.creatures.filter((c) => c.mode !== 'wander' && c.mode !== 'engaged' && c.dying === null).length
    }
    const stuck = inside.filter((c) => inCircle(c))
    if (noticed > 0 || stuck.length) bad.push(`fight ${i}: ${noticed} reacted, ${stuck.length} of ${inside.length} still inside`)
  }
  check(fights >= 2 && bad.length === 0, 'no notice inside a fight\'s circle: nothing reacts to her during a fight and what stood in the circle walks out of it', bad.length ? bad.join('; ') : `${fights} fights, ${insideTotal} creatures walked out`)
}

// The amphibious families live on the bank and swim for fun: both, by turns, and the same on every client.
for (const [family, names, least, most] of [['Weirwright', 'Brookrunners and Weirwrights', 0.2, 0.6], ['Dirgetoad', 'Bogpips and Dirgetoads', 0.4, 0.6], ['Floeseal', 'Floepups', 0.2, 0.6]]) {
  const spent = new Map(), bad = []
  let agreed = 0, apart = 0, jump = 0, ashore = 0
  // Floeseals are too rare to meet at random: watch the groups with water in reach, from far enough off not to scare them.
  const deepNear = (g) => [6, 10, 14, 18].some((r) => [0, 1, 2, 3, 4, 5, 6, 7].some((a) => { const x = g.x + r * Math.cos(a * Math.PI / 4), z = g.z + r * Math.sin(a * Math.PI / 4), wl = WI.waterLevel(x, z); return wl !== null && wl - WI.height(x, z) > 0.5 }))
  const homes = family === 'Floeseal' ? groups.filter((g) => g.family === family && g.cell && deepNear(g)).map((g) => ({ x: g.x + 70, z: g.z, day: g.day, hour: g.hour }))
    : spots(400, 71, (x, z) => { for (let a = 0; a < 8; a++) if (WI.waterLevel(x + 15 * Math.cos(a), z + 15 * Math.sin(a)) !== null) return true; return false }).map((s) => ({ ...s, day: 2, hour: 22 }))
  let packs = 0
  for (const spot of homes) {
    if (packs >= 4) break
    const you = { x: spot.x, z: spot.z, yaw: 0 }, w = WI.newWorld(), at = (seconds) => ({ day: spot.day, hour: spot.hour, seconds })
    w.warm(you, at(0))
    const mine = w.creatures.filter((c) => c.family === family && !c.resting)
    if (!mine.length) continue
    packs++
    for (const o of w.creatures) o.calmUntil = Infinity
    const last = new Map()
    for (let t = 0.25; t <= 300; t += 0.25) {
      w.update(you, at(t), 0.25)
      for (const c of mine) {
        if (c.mode !== 'wander' || c.rejoin !== null || c.dying !== null) { last.delete(c.id); continue }
        const wl = WI.waterLevel(c.x, c.z), deep = wl === null ? 0 : wl - WI.height(c.x, c.z)
        if (swimShareOf(c.family, c.form) === 0) { ashore++; if (c.swims || c.anim.startsWith('swim')) bad.push(`${c.form} swims`); continue }
        if (c.swims !== deep > c.draft) bad.push(`${c.form} ${c.swims ? 'swims' : 'walks'} in ${deep.toFixed(2)} m`)
        const own = spent.get(c.id) ?? { bank: 0, water: 0, frolic: 0 }
        spent.set(c.id, own)
        own[c.swims ? 'water' : 'bank']++
        if (c.swims && c.anim === 'walk') own.frolic++
        const l = last.get(c.id)
        if (l) jump = Math.max(jump, Math.hypot(c.x - l.x, c.z - l.z) / 0.25 / c.walkV)
        last.set(c.id, { x: c.x, z: c.z })
      }
    }
    const late = WI.newWorld()
    late.warm(you, at(299)); late.update(you, at(300), 1)
    for (const c of mine) {
      const o = late.byId.get(c.id)
      if (!o || c.mode !== 'wander' || o.mode !== 'wander') continue
      agreed++
      apart = Math.max(apart, Math.hypot(c.x - o.x, c.z - o.z) + (c.swims === o.swims ? 0 : 99))
    }
  }
  // Only those with water in reach: a pond too shallow to float in keeps a group ashore.
  const swam = [...spent.values()].filter((o) => o.water > 0), sum = (k) => swam.reduce((n, o) => n + o[k], 0)
  const share = sum('water') / (sum('water') + sum('bank')), both = swam.filter((o) => o.bank > 0).length
  check(both >= 3 && share >= least && share <= most && sum('frolic') > 0, `${names} near water spend ${100 * least}-${100 * most}% of their time in it, some of that swimming about`, `${(100 * share).toFixed(0)}%; ${both} of ${spent.size} did both, in ${packs} groups`)
  check(bad.length === 0, `${names} swim wherever the water floats them and walk elsewhere${family === 'Floeseal' ? ', and a Bergtusk never swims' : ''}`, bad.slice(0, 3).join('; '))
  if (family === 'Floeseal') check(ashore > 0, 'a Bergtusk was watched beside them', `${ashore} samples`)
  check(jump < 1.6, `${names} never jump`, `fastest ${jump.toFixed(2)} of its walking speed`)
  check(agreed > 0 && apart <= 0.05, `a client that arrives later sees ${names} in the same place`, `${agreed} creatures, worst ${apart.toFixed(3)} m`)
}

// The schedule is a function of the room's time alone: a slow client and a fast one agree on every creature out of notice range.
{
  const spot = spots(1, 41, wild)[0], you = { ...spot, yaw: 0 }
  const fast = WI.newWorld(), slow = WI.newWorld()
  fast.warm(you, T(0)); slow.warm(you, T(0))
  for (let t = 0.05; t <= 30.001; t += 0.05) fast.update(you, T(t), 0.05)
  for (let t = 1; t <= 30.001; t += 1) slow.update(you, T(t), 1)
  let n = 0, worst = 0
  for (const a of fast.creatures) {
    const b = slow.byId.get(a.id), d = Math.hypot(a.x - you.x, a.z - you.z)
    if (d < 100 || d > 160 || !b || a.mode !== 'wander') continue
    n++
    worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z))
  }
  check(n > 5 && worst <= 0.05, 'schedule closed-form: positions at 30 s agree between a 20 Hz and a 1 Hz client', `${n} creatures, worst ${worst.toFixed(3)} m`)
}

// A herbivore group sometimes walks down to the water and drinks: it stands at the shore, facing the water, grazing clip.
{
  const wet = (x, z) => { const wl = WI.waterLevel(x, z); return (wl !== null && wl > WI.height(x, z)) || WI.coastM(x, z) < 0 }
  const shoreSpot = (x, z) => WI.coastM(x, z) >= 40 && WI.coastM(x, z) < 160 && WI.roadM(x, z) >= 200
  let drinkers = 0, sampled = 0
  const ids = new Set()
  for (const spot of spots(8, 61, shoreSpot)) {
    const w = WI.newWorld(), you = { ...spot, yaw: 0 }
    w.warm(you, T(0))
    for (let t = 0.5; t <= 600; t += 0.5) {
      w.update(you, T(t), 0.5)
      for (const c of w.creatures) {
        if (c.mode !== 'wander' || c.anim !== 'graze' || c.swims || c.flies || Math.hypot(c.x - spot.x, c.z - spot.z) < 100) continue
        sampled++
        const ahead = wet(c.x + 6 * Math.cos(c.heading), c.z + 6 * Math.sin(c.heading)) || wet(c.x + 3 * Math.cos(c.heading), c.z + 3 * Math.sin(c.heading))
        if (ahead && !wet(c.x, c.z)) { drinkers++; ids.add(c.id) }
      }
    }
  }
  check(ids.size >= 3, 'drink trips: grazing creatures are sometimes seen at the shore facing the water', `${ids.size} creatures, ${drinkers} of ${sampled} grazing samples`)
}

// Life on the schedule: flyers perch at varied heights and also land, herds hold together, idle beats vary.
{
  const flyers = [], hoverers = [], herds = new Map(), sleeps = [], anims = new Set(), speeds = new Map()
  for (const spot of spots(14, 51, wild)) {
    const w = WI.newWorld(), you = { ...spot, yaw: 0 }
    w.warm(you, T(0))
    const far = w.creatures.filter((c) => c.mode === 'wander' && Math.hypot(c.x - spot.x, c.z - spot.z) > 100 && !c.guard)
    const track = new Map(far.map((c) => [c.id, { c, air: [], poses: [], lastAnim: null, since: 0 }]))
    for (const c of far) if (c.herd) { if (!herds.has(c.group)) herds.set(c.group, { ids: [], worst: 0 }); herds.get(c.group).ids.push(c.id) }
    for (let t = 0.5; t <= 400; t += 0.5) {
      w.update(you, T(t), 0.5)
      for (const [id, tr] of track) {
        const c = tr.c
        if (c.mode !== 'wander') continue
        if (c.flies) { tr.air.push(c.y - WI.height(c.x, c.z)); tr.poses.push({ anim: c.anim, air: c.air }) }
        anims.add(c.anim)
        if (c.anim !== tr.lastAnim) {
          if (tr.lastAnim === 'sleep' && tr.since > 0) sleeps.push(t - tr.since)
          tr.lastAnim = c.anim
          tr.since = c.anim === 'sleep' && t > 1 ? t : 0
        }
      }
      for (const h of herds.values()) {
        const m = h.ids.map((id) => w.byId.get(id)).filter((c) => c && c.mode === 'wander' && !c.dying)
        for (const a of m) for (const b of m) h.worst = Math.max(h.worst, Math.hypot(a.x - b.x, a.z - b.z))
      }
    }
    for (const tr of track.values()) {
      if (tr.c.flies && tr.air.length) flyers.push(tr.air)
      if (flyOnly(w.bodies[tr.c.key]) && tr.c.flies) hoverers.push(...tr.poses)
      if (!speeds.has(tr.c.form)) speeds.set(tr.c.form, tr.c.tempo)
    }
  }
  const low = hoverers.filter((p) => p.air <= 0.3).length / hoverers.length, fed = hoverers.filter((p) => p.anim === 'graze')
  check(low >= 0.05 && low <= 0.5 && fed.length > 0 && fed.every((p) => p.air <= 0.3), 'a flyer that hovers comes down low for some of its time, and feeds only there', `${hoverers.length} samples, ${(100 * low).toFixed(0)}% low, ${fed.length} feeding`)
  const all = flyers.flat(), aloft = all.filter((h) => h > 0.3)
  const share = (f) => all.filter(f).length / all.length
  const climbing = aloft.filter((h) => h < 0.5).length / aloft.length
  const top = all.reduce((m, h) => Math.max(m, h), 0)
  check(flyers.length >= 5 && top <= 4.001 && climbing < 0.1 && share((h) => h <= 0.3) >= 0.05 && share((h) => h <= 0.3) <= 0.5 && flyers.some((a) => Math.max(...a) - Math.min(...a.filter((h) => h > 0.5)) > 1.5),
    'flyer heights within 0.5-4 m and some ground time', `${flyers.length} flyers, ${all.length} samples: ${(100 * share((h) => h <= 0.3)).toFixed(0)}% on the ground (hops under 0.3 m), ${(100 * climbing).toFixed(1)}% of the airborne ones in an eased takeoff or landing under 0.5 m, highest ${top.toFixed(2)} m`)
  {
    // A fight pins a flyer at a height: it eases up to it, lands when pinned at 0, and falls when it is beaten aloft.
    let w = null, c = null, at = null
    for (const spot of spots(80, 23, wild)) {
      w = WI.newWorld(); at = { ...spot, yaw: 0 }
      w.warm(at, T(0)); w.update(at, T(0.1), 0.1)
      c = w.creatures.find((o) => o.flies && !o.dying)
      if (c) break
    }
    if (!c) throw new Error('no flyer found to pin')
    let t = 0.1
    const hold = (air, secs) => { for (let k = 0; k < secs * 10; k++) { if (air !== undefined) w.pin(c.id, c.x, c.z, 0, air); t += 0.1; w.update(at, T(t), 0.1) } return c.air }
    w.freeze([c.id])
    const up = hold(2, 3), down = hold(0, 3)
    hold(2, 3)
    const was = { x: c.x, z: c.z }
    w.fall([c.id], { x: c.x + 2, z: c.z })
    const fell = hold(undefined, 3), slid = Math.hypot(c.x - was.x, c.z - was.z)
    check(Math.abs(up - 2) < 0.05 && down < 0.05 && fell < 0.05 && slid < 0.01, 'a pinned flyer eases to its fight height, lands when pinned at 0 and falls where it was when beaten aloft', `${c.form}: ${up.toFixed(2)} m, ${down.toFixed(2)} m, beaten ${fell.toFixed(2)} m after sliding ${slid.toFixed(2)} m`)
  }
  {
    // A fight's end lets a pinned creature go: it eases to its schedule's height, never jumps to it.
    const w = WI.newWorld(), at = { x: 0, z: 0, yaw: 0 }
    let c = null, t = 0.1
    for (const spot of spots(80, 23, wild)) {
      Object.assign(at, spot); w.warm(at, T(t)); w.update(at, T(t), 0.1)
      c = w.creatures.find((o) => o.flies && !o.dying)
      if (c) break
    }
    w.freeze([c.id])
    for (let k = 0; k < 30; k++) { w.pin(c.id, c.x, c.z, 0, 3.5); t += 0.1; w.update(at, T(t), 0.1) }
    w.unpin(c.id); w.release([c.id])
    let worst = 0, last = c.air
    for (let k = 0; k < 40; k++) { t += 0.1; w.update(at, T(t), 0.1); worst = Math.max(worst, Math.abs(c.air - last)); last = c.air }
    check(worst < 0.3 * 3.5 + 0.05 && !c.settle, 'a flyer let go after a fight eases from its fight height to its schedule\'s', `${c.form}: biggest 0.1 s step ${worst.toFixed(2)} m from 3.5 m, now ${c.air.toFixed(2)} m`)

    // A beaten creature scampers off away from her, faster than it hunts, and is gone once it fades.
    const b = w.creatures.find((o) => !o.flies && !o.swims && !o.dying && o.mode === 'wander')
    w.freeze([b.id]); w.pin(b.id, b.x, b.z, 0); t += 0.1; w.update(at, T(t), 0.1)
    const from = { x: b.x + 2, z: b.z }, start = { x: b.x, z: b.z }, hunt = b.runV
    w.bolt([b.id], from)
    let away = true, prev = Math.hypot(b.x - from.x, b.z - from.z), steps = 0
    for (let k = 0; k < 30; k++) {
      t += 0.1; w.update(at, T(t), 0.1)
      const d = Math.hypot(b.x - from.x, b.z - from.z)
      if (d < prev - 1e-6 || d - prev > b.runV * 0.1 + 1e-6) away = false
      if (b.anim === 'run') steps++
      prev = d
    }
    const ran = Math.hypot(b.x - start.x, b.z - start.z)
    for (let k = 0; k < 30; k++) { t += 0.1; w.update(at, T(t), 0.1) }
    check(away && steps === 30 && ran / 3 > 0.9 * hunt * WILD.boltX && !w.byId.has(b.id), 'a beaten creature runs off away from her at its bolt speed, never snapping, and is gone after it fades', `${b.form}: ${(ran / 3).toFixed(1)} m/s against a hunt speed of ${hunt.toFixed(1)}, ${w.byId.has(b.id) ? 'still there' : 'culled'}`)

    // A beaten creature is knocked down, lies LIE_S where it fell, turns from her as it gets up, and only then runs off.
    const f = w.creatures.find((o) => !o.flies && !o.swims && !o.dying && o.mode === 'wander')
    w.freeze([f.id]); w.pin(f.id, f.x, f.z, 0); t += 0.1; w.update(at, T(t), 0.1)
    const by = { x: f.x + 2, z: f.z }, lay = { x: f.x, z: f.z, heading: f.heading }, fellAt = t
    w.fall([f.id], by)
    const clip = w.bodies[f.key].clips[f.anim], knocked = f.anim.startsWith('knockdown')
    let stillS = 0, moved = 0
    while (f.mode === 'down' && t - fellAt < 15) {
      if (f.heading === lay.heading) stillS = t - fellAt
      moved = Math.max(moved, Math.hypot(f.x - lay.x, f.z - lay.z))
      t += 0.1; w.update(at, T(t), 0.1)
    }
    const rose = t - fellAt, turned = Math.cos(f.heading - Math.atan2(f.z - by.z, f.x - by.x))
    for (let k = 0; k < 10; k++) { t += 0.1; w.update(at, T(t), 0.1) }
    const off = Math.hypot(f.x - lay.x, f.z - lay.z), mode = f.mode
    for (let k = 0; k < 50; k++) { t += 0.1; w.update(at, T(t), 0.1) }
    check(knocked && moved < 0.01 && Math.abs(stillS - clip.lies - LIE_S) < 0.25 && Math.abs(rose - clip.dur - LIE_S) < 0.25 && turned > 0.95 && mode === 'bolt' && off > 1 && !w.byId.has(f.id),
      'a beaten creature is knocked down, lies 3 s, turns away as it gets up, then runs off', `${f.form} ${f.anim}: turning from ${stillS.toFixed(1)} s (${(clip.lies + LIE_S).toFixed(1)}), up at ${rose.toFixed(1)} s (${(clip.dur + LIE_S).toFixed(1)}) after sliding ${moved.toFixed(2)} m, facing ${turned.toFixed(2)} away, ${off.toFixed(1)} m off a second later, ${mode}, ${w.byId.has(f.id) ? 'still there' : 'culled'}`)
  }
  {
    // A pool is drawn from evenly, and a knockdown holds its lying frame for as long as it is told to.
    const forms = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
    const bad = Object.values(forms).filter((b) => !b.clips.knockdown || 'faint' in b.clips || Object.entries(b.pools).some(([s, vs]) => vs.length < 2 || vs.some((v, i) => pickClip(b, s, (i + 0.5) / vs.length) !== v || !b.clips[v])) || Object.entries(b.clips).some(([n, c]) => n.startsWith('knockdown') !== (c.lies > 0 && c.lies < c.dur)))
    check(bad.length === 0 && Object.keys(forms).length === 149, 'every form ships a knockdown with its lying moment, no faint, and pools whose every clip can come up', bad.map((b) => b.id).join(', ') || `${Object.values(forms).filter((b) => Object.keys(b.pools).length).length} forms with pools`)
    const off = offHover({ forms }, readFileSync(new URL('../public/creatures/roster/geo.bin', import.meta.url)), readFileSync(new URL('../public/creatures/roster/anim.bin', import.meta.url)))
    check(off.length === 0, 'every attack, flinch, knockdown and feeding clip of a hoverer starts and ends in its hover, and it travels at that height', off.join('; '))
    for (const id of ['dripfang', 'geodeclaw']) {
      const seen = Array.from({ length: 200 }, (_, i) => idleClip(forms[id], `c${i % 5}`, i * 7.3)), first = seen.filter((c) => c === 'idle').length
      check(new Set(seen).size === 2 && first > 60 && first < 140 && seen.every((c, i) => c === idleClip(forms[id], `c${i % 5}`, i * 7.3)), `${id} stands in either of its two idles, drawn afresh each time and the same for everyone`, `${first} of 200 in the first`)
    }
    const k = forms.ashwing.clips.knockdown, at = (s) => knockdownAt(k, s, LIE_S)
    check(at(k.lies / 2) === k.lies / 2 && at(k.lies + 1) === k.lies && at(k.lies + LIE_S - 0.01) === k.lies && Math.abs(at(k.dur + LIE_S) - k.dur) < 1e-9, 'a knockdown holds its lying frame for the lie, then plays out')
  }
  const hs = [...herds.values()].filter((h) => h.ids.length >= 3)
  const worst = Math.max(...hs.map((h) => h.worst))
  check(hs.length >= 3 && worst <= 40, 'herd members stay within 40 m', `${hs.length} herds of 3 or more over 400 s, widest ${worst.toFixed(1)} m`)
  check(anims.has('alert') && anims.has('sleep') && anims.has('graze') && anims.has('walk') && anims.has('idle'), 'idle variety: creatures on the schedule look around, graze, walk, stand and sleep', [...anims].join(', '))
  const long = sleeps.filter((s) => s >= 9.5).length / sleeps.length
  check(sleeps.length >= 30 && Math.max(...sleeps) <= 30.5 && long >= 0.6, 'idle variety: a rest sleeps up to 30 s, mostly 10 s or more', `${sleeps.length} complete rests, ${Math.min(...sleeps).toFixed(1)} to ${Math.max(...sleeps).toFixed(1)} s, ${(100 * long).toFixed(0)}% of them 10 s or more`)
  const tempos = [...speeds.values()]
  check(Math.max(...tempos) - Math.min(...tempos) > 0.3, 'per-species tempo: creatures differ in how briskly they go about the day', `${Math.min(...tempos).toFixed(2)} to ${Math.max(...tempos).toFixed(2)}`)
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

// The draw bound: the nearest `max` creatures, however many are around; near ones LOD 0 of their species' own InstancedMesh, far ones marionettes, all one InstancedMesh.
{
  const dir = new URL('../public/creatures/roster/', import.meta.url)
  const buf = (f) => { const b = readFileSync(new URL(f, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
  const rosterJson = JSON.parse(readFileSync(new URL('roster.json', dir), 'utf8'))
  const wc = new WildCreatures(new THREE.Scene(), WI.newWorld(), { roster: rosterJson, geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { max: 4, marionettes: shippedMarionettes() })
  const you = spots(1, 19, wild)[0]
  wc.world.warm({ ...you, yaw: 0 }, T(0))
  const beside = wc.world.creatures.reduce((a, b) => (Math.hypot(b.x - you.x, b.z - you.z) < Math.hypot(a.x - you.x, a.z - you.z) ? b : a))
  Object.assign(you, { x: beside.x + 3, z: beside.z })
  for (let k = 0; k < 10; k++) wc.update({ ...you, yaw: 0 }, T(k * 0.1), 0.1)
  const drawn = () => wc.mesh.children.filter((m) => m.visible).reduce((n, m) => n + m.count, 0) + wc.far.mesh.count
  check(wc.stats.candidates > 4 && wc.stats.drawn === 4 && drawn() === 4, 'at most `max` creatures are drawn, the nearest ones', `${wc.stats.candidates} candidates, ${drawn()} drawn`)
  const species = new Set([...wc.live.keys()].map((id) => wc.world.byId.get(id)?.key ?? id))
  check(wc.mesh.children.length > 0 && wc.mesh.children.every((m) => m.isInstancedMesh && m.name.startsWith('wild-creatures-') && m.count > 0 && m.visible), 'each species near her is one InstancedMesh, and every mesh made is drawn', `${wc.mesh.children.length} meshes`)
  check(wc.mesh.children.length <= species.size && wc.mesh.children.every((m, i, all) => all.findIndex((o) => o.name === m.name) === i), 'a species is never more than one mesh', `${wc.mesh.children.length} meshes`)
  const body = Object.values(wc.bodies).find((b) => b.clips.idle)
  check(wc.mesh.children.every((m) => m.geometry.index.count / 3 === wc.bodies[m.name.slice('wild-creatures-'.length)].lods[0].tris), 'a mesh is its species\' LOD 0 and no other tier')

  // Mesh to swapM of its size, marionette to goneM, then nothing; each change dithers, and a teleport cuts.
  const still = { id: 7, key: 'bowerstag', form: 'Bowerstag', x: 0, y: 0, z: 0, heading: 0, scale: 1.5, walkV: 1, runV: 3, mode: 'wander', born: -1e9, dying: null, oneShot: null, anim: 'idle', animAt: 0, air: 0, phase: 0 }
  const flatWorld = { creatures: [still], byId: new Map([[7, still]]), height: () => 0, update() {} }
  const wcFar = new WildCreatures(new THREE.Scene(), flatWorld, { roster: rosterJson, geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { max: 40, marionettes: shippedMarionettes() })
  const size = longestM(wcFar.bodies.bowerstag) * 1.5
  let clock = 0
  /** She goes to `d` metres off in steps too short to be a teleport, then waits `secs`. */
  const walkTo = (d, secs) => {
    const from = wcFar.you?.x ?? d, n = Math.max(1, Math.ceil(Math.abs(d - from) / 5))
    for (let k = 1; k <= n; k++) wcFar.update({ x: from + ((d - from) * k) / n, z: 0 }, T((clock += 0.001)), 0.001)
    for (let k = 0; k < secs * 100; k++) wcFar.update({ x: d, z: 0 }, T((clock += 0.01)), 0.01)
    return `${wcFar.stats.meshes} mesh ${wcFar.stats.marionettes} marionette`
  }
  const fades = () => [wcFar.pools.get('bowerstag-dissolving')?.fade.getX(0), wcFar.far.k.getZ(0)]
  const at = [[swapM(size) - 0.5, '1 mesh 0 marionette'], [swapM(size) + 0.5, '0 mesh 1 marionette'], [goneM(size) - 0.5, '0 mesh 1 marionette'], [goneM(size) + 0.5, '0 mesh 0 marionette']]
  for (const [d, want] of at) { const got = walkTo(d, 0.5); check(got === want, `a bowerstag ${size.toFixed(2)} m long is ${want} at ${d.toFixed(1)} m`, got) }
  walkTo(swapM(size) * 0.8, 1)
  const mid = walkTo(swapM(size) + 0.5, 0.15), [near, far] = fades()
  check(mid === '1 mesh 1 marionette' && near > 0.3 && near < 0.8 && Math.abs(near - far - 1) < 1e-3, 'part way through a swap both are drawn, on opposite halves of the pixels', `${mid}, ${near?.toFixed(2)} and ${far.toFixed(2)}`)
  walkTo(swapM(size) + 0.5, 0.5)
  check(walkTo(swapM(size) * 0.95, 0.5) === '0 mesh 1 marionette' && walkTo(swapM(size) * 0.88, 0.5) === '1 mesh 0 marionette', 'coming back it is a mesh again only at 0.9 of the distance')
  wcFar.update({ x: goneM(size) * 0.8, z: 0 }, T((clock += 0.01)), 0.01)
  check(wcFar.stats.meshes === 0 && wcFar.stats.marionettes === 1 && wcFar.far.k.getZ(0) === 1, 'a teleport cuts straight to what stands there')
  still.anim = 'walk'; still.animAt = clock
  wcFar.update({ x: goneM(size) * 0.8, z: 0 }, T((clock += 0.05)), 0.05)
  check(wcFar.far.b.getW(0) > 0.5 && wcFar.far.b.getX(0) === wcFar.bodies.bowerstag.clips.idle.start && wcFar.far.a.getX(0) === wcFar.bodies.bowerstag.clips.walk.start, 'a marionette cross-fades between clips as a mesh does')

  // Afloat: a water creature swims wherever it would walk or stand.
  const lacks = Object.values(HABITATS).filter((H) => H.lair === 'pool' || H.ground.every((g) => WATER.includes(g))).flatMap((H) => Object.keys(H.forms)).map((f) => wcFar.bodies[f.toLowerCase()]).filter((b) => b.plan === 'quadruped' && !(b.clips.swim && b.clips['swim-idle'])).map((b) => b.id)
  check(lacks.length === 0, 'every four-legged form that lives in water has a swim and a swim-idle', lacks.join(', '))
  const wet = { ...still, id: 8, key: 'paddlebill', form: 'Paddlebill', swims: true }, plays = (swims, anim, oneShot = null) => {
    Object.assign(wet, { swims, anim, oneShot, animAt: clock, oneShotAt: clock })
    wcWet.update({ x: 1, z: 0 }, T((clock += 0.01)), 0.01)
    return Object.entries(wcWet.bodies.paddlebill.clips).find(([, c]) => c.start === wcWet.pools.get('paddlebill').a.getX(0))[0]
  }
  const wcWet = new WildCreatures(new THREE.Scene(), { creatures: [wet], byId: new Map([[8, wet]]), height: () => 0, update() {} }, { roster: rosterJson, geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { max: 40, marionettes: shippedMarionettes() })
  const got = [[true, 'walk'], [true, 'run'], [true, 'idle'], [true, 'graze'], [true, 'sleep'], [true, 'idle', 'hit'], [false, 'walk']].map((a) => plays(...a)).join()
  check(got === 'swim,swim,swim-idle,swim-idle,sleep,hit,walk', 'in water a paddlebill swims, treads water, and sleeps and flinches as ever; on land it walks', got)

  // Extras (labyrinth patrols, trainers' parties) hold themselves like the wild: a fly-only form hovers, a fight's pin lifts or lands one.
  const bodies = Object.values(wcFar.bodies)
  const floater = bodies.find((b) => flyOnly(b)), walker = bodies.find((b) => !flies(b))
  const listed = [floater, walker].map((b, i) => ({ id: `x${i}`, species: b.id, tier: 'C', level: 10, x: you.x + i, z: you.z, heading: 0, state: 'idle' }))
  const wcX = new WildCreatures(new THREE.Scene(), WI.newWorld(), { roster: rosterJson, geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { extras: [{ list: (out) => { out.length = 0; out.push(...listed) } }], marionettes: shippedMarionettes() })
  const step = (secs, t0) => { for (let k = 0; k < secs * 10; k++) wcX.update({ ...you, yaw: 0 }, T(t0 + k * 0.1), 0.1) }
  step(1, 0)
  const fa = wcX.pseudo.get('lp:x0'), wa = wcX.pseudo.get('lp:x1'), ground = (a) => wcX.world.height(a.x, a.z)
  const scale = wcX.sizeOf('lp:x0') / floater.sizeM, hover = Math.max(0, hoverM(floater.sizeM * scale) - (floater.rise ?? 0) * scale)
  check(Math.abs(fa.air - hover) < 0.01 && Math.abs(fa.y - ground(fa) - hover) < 0.01 && wa.air === 0, 'an extras fly-only form is raised to its hover height, less what its own clip lifts it, and a walker stands', `${floater.id} ${fa.air.toFixed(2)} m, ${walker.id} ${wa.air} m`)
  wcX.pinPseudo('lp:x1', wa.x, wa.z, 0, 'alert', 1, 1.5)
  step(0.1, 1)
  const first = wa.air
  step(3, 1.1)
  const up = wa.air
  wcX.pinPseudo('lp:x1', wa.x, wa.z, 0, 'knockdown', 4, 0)
  step(3, 4)
  check(first > 0 && first < 0.5 && Math.abs(up - 1.5) < 0.02 && wa.air < 0.02, 'a fight\'s pin eases an extras creature up to its height and back down when it is beaten', `first step ${first.toFixed(2)} m, then ${up.toFixed(2)} m, beaten ${wa.air.toFixed(2)} m`)
}

{
  const forms = Object.values(JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms)
  const CEILING_M = 10.5, FLOOR_M = 0.2
  // The longest extent of the shipped mesh, not sizeM: a form fitted by height can be longer than it is tall.
  const longest = (f) => Math.max(...f.bounds.max.map((v, i) => v - f.bounds.min[i]))
  const biggest = forms.reduce((a, f) => (longest(f) > longest(a) ? f : a))
  const maxCorrupt = longest(biggest) * levelScale(100) * CLEARING.size
  check(maxCorrupt <= CEILING_M, `no creature is drawn past ${CEILING_M} m, a corrupt level 100 one included`, `${biggest.id} ${maxCorrupt.toFixed(2)} m`)
  const smallest = forms.reduce((a, f) => (f.sizeM < a.sizeM ? f : a))
  check(smallest.sizeM >= FLOOR_M, `no creature is under ${FLOOR_M} m, a level 1 one included`, `${smallest.id} ${smallest.sizeM} m`)
  const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
  const sizes = Object.fromEntries([...'HCSFA'].map((t) => {
    const [lo, hi] = wildBand(t)
    return [t, forms.filter((f) => f.tier === t).map((f) => f.sizeM * levelScale((lo + hi) / 2))]
  }))
  const seen = Object.fromEntries(Object.entries(sizes).map(([t, s]) => [t, median(s)]))
  check('HCSFA'.split('').every((t, i, all) => i === 0 || seen[all[i - 1]] < seen[t]), 'the median size seen at a tier\'s mid wild level rises H < C < S < F < A', Object.entries(seen).map(([t, m]) => `${t} ${m.toFixed(2)}`).join(', '))
  const overlap = [...'HCSF'].map((t, i) => [t, sizes[t].filter((s) => s > Math.min(...sizes['CSFA'[i]])).length])
  check(overlap.every(([, n]) => n >= 3), 'sizes overlap across every tier: at least three forms of each tier outsize the next tier\'s smallest', overlap.map(([t, n]) => `${t} ${n}`).join(', '))
}

// Glow: every form the rig kit gave a glow ships its colour and a per-LOD emissive mask that lights some of it.
{
  const R = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8'))
  const geo = readFileSync(new URL('../public/creatures/roster/geo.bin', import.meta.url))
  const glowing = Object.entries(R.forms).filter(([, f]) => f.glow)
  const bad = glowing.filter(([, f]) => !(f.glow.strength > 0) || f.lods.some((l) => !('glw' in l) || !geo.subarray(l.glw, l.glw + l.verts).some((v) => v > 0))).map(([k]) => k)
  const stray = Object.entries(R.forms).filter(([, f]) => !f.glow && f.lods.some((l) => 'glw' in l)).map(([k]) => k)
  check(glowing.length >= 10 && !bad.length && !stray.length, 'glow forms ship a lit emissive mask on every LOD, and only they do', `${glowing.length} glow forms${bad.length ? `, unlit ${bad}` : ''}${stray.length ? `, stray ${stray}` : ''}`)
}

const count = {}
for (const g of groups) count[g.family] = (count[g.family] ?? 0) + 1
console.log(`  per family over ${DAYS} days: ${Object.keys(HABITATS).map((f) => `${f} ${count[f] ?? 0}`).join(', ')}`)

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
