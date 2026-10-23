// Gates for the labyrinths' treasure and patrols (src/v2/labyrinth-loot.js, labyrinth-patrol.js, render/palisades.js; DESIGN.md §41), on the shipped world.
//
//   node scripts/check-labyrinth-loot.mjs
//
// Treasure: the contents are seeded and fit the plinth table of the labyrinth's rings; a loot survives a save round trip; a looted labyrinth's torches and flames are out, its beacon dark, its chest open and its ground glow still cancelled; the chest is lifted through the hands source (pickAt, take); two clients, and a late joiner, agree through the room's `taken` registry.
// Patrols: 1-3 per labyrinth, seeded from the region's biome and danger, one tier over the region's, walking the maze on a closed-form clock the same on two clients, noticing her in the half circle they face, engaging when close.

import * as THREE from 'three'
import { readFileSync } from 'node:fs'

import { WaterSurfaces } from '../src/v2/render/water-surfaces.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { BiomeField } from '../src/v2/layers/biome.js'
import { ALTAR } from '../src/v2/layers/labyrinths.js'
import { Palisades, fixtureKit } from '../src/v2/render/palisades.js'
import { buildGem } from '../src/props/palisade.js'
import { LabyrinthLoot, TREASURE_KIND, contentsOf } from '../src/v2/labyrinth-loot.js'
import { LabyrinthPatrol, PATROL, patrolOf, regionTier, roundAt } from '../src/v2/labyrinth-patrol.js'
import { Taken } from '../src/v2/taken.js'
import { plinthTable, LOOT } from '../src/pocket/items/loot.js'
import { wildBand } from '../src/pocket/danger.js'
import { HABITATS, TIER_ORDER, UNSEEN, WATER } from '../src/pocket/habitat.js'
import { SEED, WORLD_HALF } from '../src/v2/config.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${detail ? `   ${detail}` : ''}`)
}

const hm = await Heightmap.read({ path: new URL('../public/world/height.png', import.meta.url), metaPath: new URL('../public/world/height.json', import.meta.url) })
const field = new V2Height({ heightmap: hm, layers: new Layers(), seed: SEED, relief: RELIEF_SHIPPED })
const layers = Layers.deserialize(JSON.parse(readFileSync(new URL('../public/world/layers.json', import.meta.url), 'utf8')))
field.setLayers(layers)
new WaterSurfaces({ water: { material: new THREE.ShaderMaterial(), group: new THREE.Group() }, layers, field }).rebuild()
const labyrinths = new BiomeField({ seed: SEED, ground: field }).labyrinths
const sites = labyrinths.sitesIn(-WORLD_HALF, -WORLD_HALF, WORLD_HALF, WORLD_HALF).slice()
check(sites.length >= 40, 'the world holds at least 40 labyrinths', `${sites.length}`)

const world = () => {
  const taken = new Taken()
  const loot = new LabyrinthLoot({ taken })
  loot.attach({ seed: SEED, labyrinths })
  return { taken, loot }
}
const signature = (c) => c.map((e) => `${e.n} ${e.item}`).join(', ')

console.log('\nthe contents')
{
  const sigs = new Set()
  let drift = 0, empty = 0, stray = 0, diamondSmall = 0, diamondLarge = 0, largest = 0
  for (const s of sites) {
    const a = contentsOf(SEED, s), b = contentsOf(SEED, s)
    if (signature(a) !== signature(b)) drift++
    if (a.length === 0 || a.some((e) => !(e.n >= 1))) empty++
    const ids = new Set(LOOT[plinthTable(s.rings)].entries.map((e) => e[0]))
    if (a.some((e) => !ids.has(e.item))) stray++
    const diamond = a.some((e) => e.item === 'diamond')
    if (plinthTable(s.rings) === 'plinth-large') { largest++; if (diamond) diamondLarge++ } else if (diamond) diamondSmall++
    sigs.add(signature(a))
  }
  check(drift === 0, 'every labyrinth: the contents rolled twice from the world seed are the same', `${drift} drifted`)
  check(empty === 0 && stray === 0, 'every labyrinth: the contents are not empty and are all from its rings\' plinth table', `${empty} empty, ${stray} stray`)
  check(sigs.size >= sites.length / 3, 'the labyrinths do not all hold the same', `${sigs.size} different of ${sites.length}`)
  check(diamondSmall === 0 && largest > 0 && diamondLarge > 0, 'a diamond turns up only in the largest labyrinths, and in some of them', `${diamondLarge}/${largest} large hold one, ${diamondSmall} smaller`)
  check(sites.some((s) => signature(contentsOf(SEED, s)) !== signature(contentsOf(SEED + 1, s))), 'another world seed rolls other contents')
}

console.log('\nlooting and the save')
const [s0, s1, s2] = sites
{
  const { loot, taken } = world()
  check(!loot.has(s0) && !loot.has(s1), 'a fresh world has nothing looted')
  let heard = null
  loot.onLoot = (s, c) => { heard = { s, c } }
  const got = loot.loot(s0)
  check(loot.has(s0) && !loot.has(s1), 'looting one labyrinth loots only it')
  check(heard !== null && heard.s === s0 && signature(heard.c) === signature(got) && signature(got) === signature(contentsOf(SEED, s0)), 'the loot returns the seeded contents and tells the inventory seam')
  check(taken.has(TREASURE_KIND, s0.cx, s0.cz), 'the loot is in the room\'s registry at the labyrinth\'s centre')
  let threw = false
  try { loot.loot(s0) } catch { threw = true }
  check(threw, 'a labyrinth cannot be looted twice')

  const saved = JSON.parse(JSON.stringify({ labyrinthsLooted: loot.save() }))
  const again = world()
  const entries = []
  again.taken.onAdd = (k, x, z) => entries.push([k, x, z])
  again.loot.load(saved.labyrinthsLooted)
  check(again.loot.has(s0) && !again.loot.has(s1), 'after a save round trip the labyrinth is still looted and the others are not')
  check(entries.length === 1 && entries[0][0] === TREASURE_KIND && entries[0][1] === s0.cx && entries[0][2] === s0.cz, 'a loaded save tells the room of its loot once', JSON.stringify(entries))
  check(JSON.stringify(again.loot.save()) === JSON.stringify(loot.save()), 'and saves what it loaded')

  // A save made before the world exists: the keys wait, and are announced when the world is attached.
  const early = new LabyrinthLoot({ taken: new Taken() })
  const told = []
  early.taken.onAdd = (k, x, z) => told.push([k, x, z])
  early.load(saved.labyrinthsLooted)
  check(told.length === 0, 'a save loaded before any world says nothing yet')
  early.attach({ seed: SEED, labyrinths })
  check(told.length === 1 && early.has(s0), 'and announces its loot once the world is attached')
}

console.log('\nthe torches, the glow and the chest')
{
  const { loot } = world()
  const placed = []
  const light = { uLabyrinthLive: { value: [0, 1, 2].map(() => new THREE.Vector4()) } }
  const fake = Object.assign(Object.create(Palisades.prototype), fixtureKit(), {
    loot, labyrinths, field, light,
    fixtures: new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 1),
    active: new Map([[0, { site: s0 }]]),
    torches: [],
    flames: { count: 0, place: (i, x, y, z) => placed.push([i, x, y, z]) },
    _lootVersion: -1,
  })
  const lights = () => { const out = []; fake.torchLights({ x: s0.cx, y: 0, z: s0.cz }, 0, 10, out); return out }
  fake._placeFixtures()
  fake._liveGlow()
  check(fake.torches.length === 3 && placed.length === 3 && lights().length === 3, 'an unlooted labyrinth burns its two gate torches and its beacon, and lights the fire', `${fake.torches.length} torches, ${placed.length} flames, ${lights().length} lights`)
  check(fake.fixtureCounts.chests === 1 && fake.fixtureCounts.chestsOpen === 0, 'and its chest is shut')
  check(fake.fixtures.visible && fake.fixtureGeometry.drawRange.count > 0, 'every fixture of the labyrinth is baked into the one mesh that draws them')
  const live = fake.light.uLabyrinthLive.value[0]
  const glow = [live.x, live.z, live.y]
  check(live.x === s0.cx && live.y === s0.cz && live.z > s0.reach, 'its ground glow is live over the labyrinth', `${glow}`)

  placed.length = 0
  loot.loot(s0)
  check(fake._lootVersion !== loot.version, 'a loot is seen by the palisades as a change')
  fake._placeFixtures()
  fake._liveGlow()
  check(fake.torches.length === 0 && placed.length === 0 && lights().length === 0, 'once looted both gate torches and the beacon are out: no flames, no light', `${fake.torches.length} torches, ${placed.length} flames, ${lights().length} lights`)
  check(fake.fixtureCounts.chests === 0 && fake.fixtureCounts.chestsOpen === 1 && fake.fixtureCounts.poles === 2 && fake.fixtureCounts.beacons === 1, 'the chest stands open and the poles stay', `${fake.fixtureCounts.chestsOpen} open, ${fake.fixtureCounts.poles} poles`)
  const after = fake.light.uLabyrinthLive.value[0]
  check(after.x === s0.cx && after.y === s0.cz && after.z > s0.reach, 'the looted labyrinth keeps its glow entry, which cancels the baked ground glow, with no torch left to light it')
}

console.log('\nthe chest in her hand')
{
  const { loot } = world()
  const fake = Object.assign(Object.create(Palisades.prototype), { loot, labyrinths, field, active: new Map([[0, { site: s0 }]]), gem: buildGem(), material: new THREE.MeshBasicMaterial() })
  const al = labyrinths.mazeOf(s0).altar, top = field.heightAt(al.x, al.z) + ALTAR.height + 0.15
  check(fake.pickAt(al.x, top, al.z, 0.3) !== null && fake.pickAt(al.x + 2, top, al.z, 0.3) === null && fake.pickAt(al.x, top + 2, al.z, 0.3) === null, 'a hand at the chest finds it; a hand 2 m off, or 2 m over, does not')
  const hit = fake.pickAt(al.x, top, al.z, 0.3)
  check(!loot.has(s0), 'reaching for it loots nothing: standing at the altar is not looting')
  const rec = fake.take(hit)
  const okRecord = rec.kind === 'treasure' && typeof rec.name === 'string' && rec.name.length > 0 && rec.size > 0 && rec.geometry.isBufferGeometry && rec.material.isMaterial && rec.scale.length === 3 && rec.color.length === 3 && rec.stowable === true
  check(okRecord, 'lifting it hands the hand a treasure record in the hands.js shape', rec.name)
  check(rec.name === contentsOf(SEED, s0).map((e) => `${e.n} ${e.item}`).join(', '), 'which names the seeded contents')
  check(loot.has(s0) && fake.pickAt(al.x, top, al.z, 0.3) === null, 'the labyrinth is looted and its chest can be lifted no more')
  check(fake.evict('egg', s0.cx, s0.cz) === false && fake.dress({ kind: 'treasure' }).geometry === fake.gem, 'it dresses a packed treasure, and answers only the treasure\'s taken key')
}

console.log('\ntwo clients')
{
  const a = world(), b = world()
  a.taken.onAdd = (k, x, z) => { if (!b.loot.evict(k, x, z)) b.taken.add(k, x, z) }
  b.taken.onAdd = (k, x, z) => { if (!a.loot.evict(k, x, z)) a.taken.add(k, x, z) }
  a.loot.loot(s1)
  check(b.loot.has(s1) && !b.loot.has(s0), 'a loot on one client is looted on the other, and only that one')
  b.loot.loot(s2)
  check(a.loot.has(s2) && a.loot.has(s1) && b.loot.has(s1) && JSON.stringify(a.loot.save().sort()) === JSON.stringify(b.loot.save().sort()), 'a loot on the other comes back, and both then save the same set', JSON.stringify(a.loot.save()))
  check(a.taken.count === 1 && b.taken.count === 1, 'and each registry holds only its own client\'s loot: a peer\'s arrives through evict, never echoed back', `${a.taken.count}, ${b.taken.count}`)

  // A client that joins late is handed the relay's log as plain `taken` entries before its sources can evict.
  const late = world()
  late.taken.add(TREASURE_KIND, s1.cx, s1.cz)
  check(late.loot.has(s1) && !late.loot.has(s2) && late.loot.save().length === 1, 'a late joiner handed the registry entry sees the labyrinth looted, and saves it')
  check(!late.loot.evict(TREASURE_KIND, s1.cx + 5, s1.cz) && !late.loot.evict('egg', s1.cx, s1.cz), 'an entry that is no labyrinth\'s centre, or not treasure, is not taken for one')
}

console.log('\nthe patrols')
const BIOMES = ['forest', 'swamp', 'canyon', 'jungle', 'desert', 'snow']
const regionOf = (s) => ({ biome: BIOMES[(((s.rx + s.rz) % 6) + 6) % 6], danger: ((((s.rx * 7 + s.rz * 3) % 10) + 10) % 10) / 10 })
const regionAt = (x, z) => regionOf(labyrinths.siteAt(x, z))
{
  const water = (family) => HABITATS[family].ground.every((g) => WATER.includes(g))
  const forms = new Map()
  for (const [family, H] of Object.entries(HABITATS)) for (const [form, tier] of Object.entries(H.forms)) forms.set(form, { family, tier, biomes: H.biomes })
  const counts = new Set()
  let drift = 0, wrongCount = 0, wrongBiome = 0, wrongTier = 0, unseen = 0, swimmers = 0, band = 0
  for (const s of sites) {
    const m = labyrinths.mazeOf(s), r = regionOf(s)
    const a = patrolOf(SEED, s, m, r), b = patrolOf(SEED, s, m, r)
    if (a.map((p) => `${p.id} ${p.species} ${p.level} ${p.round.length}`).join() !== b.map((p) => `${p.id} ${p.species} ${p.level} ${p.round.length}`).join()) drift++
    counts.add(a.length)
    if (a.length < PATROL.count[0] || a.length > PATROL.count[1]) wrongCount++
    const want = Math.min(4, TIER_ORDER.indexOf(regionTier(r.danger)) + 1)
    for (const p of a) {
      const f = forms.get(p.species)
      if (!f || f.family !== p.family || !f.biomes.includes(r.biome)) wrongBiome++
      const have = (t) => [...forms.values()].some((x) => x.biomes.includes(r.biome) && x.tier === t && !water(x.family) && x.family !== undefined)
      const order = [...TIER_ORDER.slice(0, want + 1).reverse(), ...TIER_ORDER.slice(want + 1)]
      if (p.tier !== order.find(have)) wrongTier++
      if (UNSEEN.includes(p.species)) unseen++
      if (water(p.family)) swimmers++
      const [lo, hi] = wildBand(p.tier)
      if (!(p.level >= lo && p.level <= hi)) band++
    }
  }
  check(drift === 0, 'every labyrinth: its patrollers are the same drawn twice from the world seed', `${drift} drifted`)
  check(wrongCount === 0 && counts.size >= 2, 'every labyrinth holds 1 to 3 patrollers, and the count varies', `${[...counts].sort()}`)
  check(wrongBiome === 0, 'every patroller\'s species lives in its region\'s biome (habitat.js)', `${wrongBiome} wrong`)
  check(wrongTier === 0, 'every patroller stands one tier over its region\'s median tier, else the nearest tier its biome has', `${wrongTier} wrong`)
  check(unseen === 0 && swimmers === 0, 'none is a species never seen in the wild, or one that lives in water', `${unseen} unseen, ${swimmers} swimmers`)
  check(band === 0, 'every level is in its tier\'s wild band', `${band} out`)
  check(regionTier(0) === 'H' && TIER_ORDER.indexOf(regionTier(1)) > TIER_ORDER.indexOf(regionTier(0)), 'a safer region\'s median tier is lower than a wilder one\'s')
}

{
  // Walking: on the maze, slowly, the same on two clients and from one round to the next.
  const make = () => new LabyrinthPatrol({ labyrinths, seed: SEED, regionAt, ground: (x, z) => field.heightAt(x, z) })
  const A = make(), B = make()
  let off = 0, jumped = 0, fast = 0, drifted = 0, lapped = 0, samples = 0
  const here = { x: 0, z: 0, moving: false, heading: 0 }
  const at = { x: 0, z: 0, moving: false, heading: 0 }
  const speedCap = PATROL.speed[1] + 1e-6
  for (const s of sites.slice(0, 12)) {
    const m = labyrinths.mazeOf(s)
    for (const p of patrolOf(SEED, s, m, regionOf(s))) {
      const r = p.round
      for (let t = 0; t < 600; t += 1) {
        roundAt(r, t, here)
        roundAt(r, t + 1, at)
        samples++
        if (labyrinths.nodeAt(s, here.x, here.z) === -1 || labyrinths.wallAt(here.x, here.z)) off++
        if (Math.hypot(at.x - here.x, at.z - here.z) > speedCap) fast++
        if (Math.hypot(here.x - s.cx, here.z - s.cz) > s.reach) jumped++
        roundAt(r, t + r.length, at)
        if (Math.hypot(at.x - here.x, at.z - here.z) > 1e-6) lapped++
      }
    }
    const head = { x: s.cx + s.reach + 5, y: 0, z: s.cz }
    A.update(head, 1234.5)
    B.update(head, 1234.5)
  }
  const la = A.list(), lb = B.list()
  drifted = la.length === lb.length ? la.filter((p, i) => JSON.stringify(p) !== JSON.stringify(lb[i])).length : -1
  check(off === 0, 'a patroller is always on open ground inside the maze: never in a wall, never off the cells', `${off}/${samples} samples off`)
  check(fast === 0 && jumped === 0, `and never faster than ${PATROL.speed[1]} m/s, never outside the labyrinth`, `${fast} too fast, ${jumped} outside`)
  check(lapped === 0, 'its round repeats exactly every lap (the clock is closed-form)', `${lapped} off`)
  check(la.length > 0 && drifted === 0, 'two clients on the same clock list every patroller in the same place and heading', `${la.length} listed, ${drifted} differ`)
  check(la.every((p) => Object.keys(p).join() === 'id,species,tier,level,x,z,heading,state' && p.state === 'patrol'), 'the provider lists { id, species, tier, level, x, z, heading, state }, each patrolling while she is far')
}

{
  // Noticing: the half circle it faces, within noticeM; engaging within engageM; the deck is out of its sight.
  const P = new LabyrinthPatrol({ labyrinths, seed: SEED, regionAt, ground: (x, z) => field.heightAt(x, z) })
  const s = sites[3], T = 4321
  const far = { x: s.cx + s.reach * 3, y: 0, z: s.cz }
  P.update({ x: s.cx, y: 0, z: s.cz }, T)
  const [lead] = P.list()
  const probe = (ahead, side = 0, rise = 0) => {
    const g = field.heightAt(lead.x, lead.z)
    const fx = Math.sin(lead.heading), fz = Math.cos(lead.heading)
    const head = { x: lead.x + fx * ahead - fz * side, y: g + rise, z: lead.z + fz * ahead + fx * side }
    P.update(head, T)
    return P.list().find((p) => p.id === lead.id)
  }
  const stateOf = (...a) => { const e = probe(...a); P.update(far, T); return e.state }
  const encounters = []
  P.onEncounter = (p) => encounters.push(p)
  check(stateOf(4) === 'noticed', `she is noticed ${4} m ahead of it`)
  check(stateOf(-4) === 'patrol', 'and not 4 m behind it: it faces a half circle')
  check(stateOf(4, 4) === 'noticed' && stateOf(0.1, 4) === 'noticed' && stateOf(-0.1, 4) === 'patrol', 'the half circle runs to its sides, 4 m across, and ends at its shoulders')
  check(stateOf(PATROL.noticeM + 1) === 'patrol', `and not ${PATROL.noticeM + 1} m ahead: past noticeM`)
  check(stateOf(4, 0, PATROL.aboveM + 3) === 'patrol', `and not from ${PATROL.aboveM + 3} m over the ground, up on a deck`)
  check(encounters.length === 0, 'noticing alone starts no encounter')
  const engaged = probe(PATROL.engageM - 1)
  check(engaged.state === 'engaged' && encounters.length === 1 && encounters[0].id === lead.id && encounters[0].species === lead.species && encounters[0].level === lead.level, 'close inside the half circle it engages, and the callback gets it', JSON.stringify(encounters[0]))
  probe(PATROL.engageM - 1)
  check(encounters.length === 1, 'staying close starts the encounter once, not every frame')
  P.update(far, T)
  check(P.list().find((p) => p.id === lead.id).state === 'patrol', 'once she is past forgetM it is on its round again')
  const again = probe(PATROL.engageM - 1)
  check(again.state === 'engaged' && encounters.length === 2, 'and it can engage her again')
  let refused = false
  try { new LabyrinthPatrol({ labyrinths, seed: SEED, regionAt, ground: field }) } catch { refused = true }
  check(refused, 'a patrol handed the height field instead of a ground function is refused at construction, not at the first walker in sight')
  check(PATROL.forgetM > PATROL.noticeM && PATROL.noticeM > PATROL.engageM, 'the ranges nest: engage inside notice inside forget')
}

console.log(failures === 0 ? '\nall labyrinth loot checks passed' : `\n${failures} labyrinth loot check(s) FAILED`)
process.exit(failures === 0 ? 0 : 1)
