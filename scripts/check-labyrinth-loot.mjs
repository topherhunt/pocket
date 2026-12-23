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
import { ALTAR, altarY } from '../src/v2/layers/labyrinths.js'
import { Palisades, fixtureKit } from '../src/v2/render/palisades.js'
import { buildGem } from '../src/props/palisade.js'
import { LabyrinthLoot, TREASURE_KIND, contentsOf } from '../src/v2/labyrinth-loot.js'
import { LabyrinthPatrol, PATROL, patrolOf, regionTier, roundAt } from '../src/v2/labyrinth-patrol.js'
import { Taken } from '../src/v2/taken.js'
import { WildCreatures } from '../src/v2/render/wild-creatures.js'
import { shippedMarionettes } from './lib/shipped-marionettes.mjs'
import { FightSession } from '../src/v2/fight/session.js'
import { Party } from '../src/v2/fight/party.js'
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
    _ropes: new Set(),
    _ropeVersion: 0,
    _ropeSeen: -1,
    net: new THREE.Mesh(new THREE.BufferGeometry()),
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
  const fake = Object.assign(Object.create(Palisades.prototype), { loot, labyrinths, field, active: new Map([[0, { site: s0 }]]), gem: buildGem(), material: new THREE.MeshBasicMaterial(), _ropes: new Set() })
  const al = labyrinths.mazeOf(s0).altar, top = altarY(labyrinths.mazeOf(s0), (x, z) => field.heightAt(x, z)) + ALTAR.height + 0.15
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
  // Noticing and the chase: walls block sight, the half circle it faces, the deck out of its sight, and the graph walk to her.
  const make = () => new LabyrinthPatrol({ labyrinths, seed: SEED, regionAt, ground: (x, z) => field.heightAt(x, z) })
  const T = 4321
  const ground = (x, z) => field.heightAt(x, z)
  const here = { x: 0, z: 0, moving: false, heading: 0 }
  // Spots about walker `p` of site `s` at T, in its half circle: `open` with no wall between, `blocked` with one (and not in a wall).
  const spotsAbout = (s, p) => {
    roundAt(p.round, T, here)
    const w = { x: here.x, z: here.z, heading: here.heading }
    const out = { open: [], blocked: [] }
    for (let ax = -5.5; ax <= 5.5; ax += 0.25) {
      for (let az = -5.5; az <= 5.5; az += 0.25) {
        const x = w.x + ax, z = w.z + az, d = Math.hypot(ax, az)
        if (d < 0.8 || d > PATROL.noticeM - 0.4 || Math.sin(w.heading) * ax + Math.cos(w.heading) * az < 0.3 * d) continue
        if (labyrinths.nodeAt(s, x, z) === -1 || labyrinths.wallAt(x, z, 0.1)) continue
        out[labyrinths.sightClear(w.x, w.z, x, z) ? 'open' : 'blocked'].push({ x, z, d })
      }
    }
    return { w, ...out }
  }
  const lay = (P, s) => P.update({ x: s.cx, y: ground(s.cx, s.cz), z: s.cz }, T)
  const stateAfter = (P, id, spot, time = T) => {
    P.update({ x: spot.x, y: ground(spot.x, spot.z), z: spot.z }, time)
    return P.list().find((e) => e.id === id)
  }
  const farFrom = (s) => ({ x: s.cx + s.reach * 3, y: 0, z: s.cz })

  // The scenes: the first walkers whose half circle holds both an open spot beyond engage range, a wall-blocked spot inside engage range, and an open spot inside it.
  const scenes = []
  for (const s of sites.slice(0, 20)) {
    for (const p of patrolOf(SEED, s, labyrinths.mazeOf(s), regionOf(s))) {
      const sp = spotsAbout(s, p)
      const openFar = sp.open.find((o) => o.d > PATROL.engageM + 0.5), openNear = sp.open.find((o) => o.d < PATROL.engageM - 0.5)
      const blockedNear = sp.blocked.find((o) => o.d < PATROL.engageM - 0.3), blockedFar = sp.blocked.find((o) => o.d > PATROL.engageM + 0.5)
      if (openFar && openNear && blockedNear && blockedFar) scenes.push({ s, p, sp, openFar, openNear, blockedNear, blockedFar })
    }
    if (scenes.length >= 4) break
  }
  check(scenes.length >= 3, 'the shipped mazes hold walkers with an open spot and a walled-off spot in their half circle to test against', `${scenes.length} scenes`)

  {
    const { s, p, openFar, openNear, blockedNear, blockedFar } = scenes[0]
    const P = make()
    const encounters = []
    P.onEncounter = (e) => encounters.push(e)
    const state = (spot) => { const e = stateAfter(P, p.id, spot); P.update(farFrom(s), T); return e.state }
    lay(P, s)
    check(state(openFar) === 'chasing' && encounters.length === 0, `she is noticed ${openFar.d.toFixed(1)} m ahead of it down an open corridor, and noticing alone starts no encounter`)
    check(state(blockedFar) === 'patrol', `and not ${blockedFar.d.toFixed(1)} m ahead on the other side of a wall`)
    check(state(blockedNear) === 'patrol' && encounters.length === 0, `and a wall ${blockedNear.d.toFixed(1)} m off, within engage range, is neither noticed nor engaged`)
    const behind = { x: openNear.x - 2 * (openNear.x - scenes[0].sp.w.x), z: openNear.z - 2 * (openNear.z - scenes[0].sp.w.z) }
    if (!labyrinths.wallAt(behind.x, behind.z, 0.1) && labyrinths.nodeAt(s, behind.x, behind.z) !== -1 && labyrinths.sightClear(scenes[0].sp.w.x, scenes[0].sp.w.z, behind.x, behind.z)) {
      check(state(behind) === 'patrol', 'and not an open spot behind it: it faces a half circle')
    }
    P.update(farFrom(s), T)
    const e = stateAfter(P, p.id, openNear)
    check(e.state === 'engaged' && encounters.length === 1 && encounters[0].id === p.id && encounters[0].species === p.species && encounters[0].level === p.level, 'close with nothing between it engages, and the callback gets it', JSON.stringify(encounters[0]))
    stateAfter(P, p.id, openNear)
    check(encounters.length === 1, 'staying close starts the encounter once, not every frame')
    P.update(farFrom(s), T)
    check(P.list().find((q) => q.id === p.id).state === 'patrol', 'once she is past forgetM it is on its round again')
    check(stateAfter(P, p.id, openNear).state === 'engaged' && encounters.length === 2, 'and it can engage her again')
    const up = stateAfter(P, p.id, { ...openFar, y: 0 })
    P.update(farFrom(s), T)
    P.update({ x: openFar.x, y: ground(openFar.x, openFar.z) + PATROL.aboveM + 3, z: openFar.z }, T)
    check(P.list().find((q) => q.id === p.id).state === 'patrol' && up !== undefined, `and not from ${PATROL.aboveM + 3} m over the ground, up on a deck`)
    let refused = false
    try { new LabyrinthPatrol({ labyrinths, seed: SEED, regionAt, ground: field }) } catch { refused = true }
    check(refused, 'a patrol handed the height field instead of a ground function is refused at construction, not at the first walker in sight')
    check(PATROL.forgetM > PATROL.noticeM && PATROL.noticeM > PATROL.engageM, 'the ranges nest: engage inside notice inside forget')
  }

  {
    // Chasing: noticed down an open corridor, she steps behind a wall; it comes round by the maze's graph, never through a wall, and engages only once it sees her.
    const DT = 1 / 30
    let reached = 0, inWall = 0, crossed = 0, shortcut = 0, tooFast = 0, offGraph = 0, tried = 0
    let detail = ''
    for (const { s, p, openFar, blockedNear } of scenes) {
      for (const behind of [blockedNear, scenes.find((c) => c.p === p).blockedFar]) {
        const P = make()
        let engagedAt = null
        P.onEncounter = (e) => { if (e.id === p.id) engagedAt = { x: e.x, z: e.z } }
        lay(P, s)
        let t = T
        stateAfter(P, p.id, openFar, t)
        const start = P.list().find((e) => e.id === p.id)
        if (start.state !== 'chasing') throw new Error(`the scene's open spot did not start the chase: ${start.state}`)
        tried++
        let prev = { x: start.x, z: start.z }, travelled = 0
        const head = { x: behind.x, y: ground(behind.x, behind.z), z: behind.z }
        const straight = Math.hypot(start.x - behind.x, start.z - behind.z)
        for (let i = 0; i < 300 / DT && engagedAt === null; i++) {
          t += DT
          P.update(head, t)
          const e = P.list().find((q) => q.id === p.id)
          if (e.state === 'patrol') break
          const step = Math.hypot(e.x - prev.x, e.z - prev.z)
          if (step > PATROL.chaseSpeed * DT + 1e-6) tooFast++
          travelled += step
          if (labyrinths.wallAt(e.x, e.z) || labyrinths.nodeAt(s, e.x, e.z) === -1) inWall++
          // The step's line crosses no wall.
          if (!labyrinths.sightClear(prev.x, prev.z, e.x, e.z)) crossed++
          prev = { x: e.x, z: e.z }
        }
        if (engagedAt !== null) {
          reached++
          if (travelled < 0.5) shortcut++
          if (!labyrinths.sightClear(engagedAt.x, engagedAt.z, head.x, head.z)) offGraph++
          detail = `${travelled.toFixed(1)} m round for a ${straight.toFixed(1)} m straight line`
        }
      }
    }
    check(tried >= 4 && reached >= 1, 'a chasing patroller reaches her round a wall, within forgetM of her all the way', `${reached}/${tried} reached, last ${detail}`)
    check(inWall === 0 && crossed === 0, 'it is never in a wall or off the maze, and no step of its chase crosses one', `${inWall} in a wall, ${crossed} steps across one`)
    check(shortcut === 0, 'it does not engage through the wall: it walks the graph for a line of sight first', `${shortcut} short`)
    check(offGraph === 0, 'and it engages only with a clear line of sight to her', `${offGraph} blind`)
    check(tooFast === 0, `and never faster than chaseSpeed ${PATROL.chaseSpeed} m/s`, `${tooFast} too fast`)
  }

  {
    // An engagement is a fight: the wild-creature renderer turns it into an encounter event, and the fight session opens against one creature a tier over the region's.
    const dir = new URL('../public/creatures/roster/', import.meta.url)
    const buf = (f) => { const b = readFileSync(new URL(f, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
    const P = make()
    const wc = new WildCreatures(new THREE.Scene(), { onEncounter() {} }, { roster: JSON.parse(readFileSync(new URL('roster.json', dir), 'utf8')), geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { extras: [P], marionettes: shippedMarionettes() })
    const events = []
    wc.onEncounter((e) => events.push(e))
    let met = 0, wrongTier = 0
    for (const { s, p, openNear } of scenes) {
      const region = regionOf(s)
      lay(P, s)
      events.length = 0
      stateAfter(P, p.id, openNear)
      P.update(farFrom(s), T)
      if (events.length !== 1) throw new Error(`${p.id}: ${events.length} encounter events`)
      const [ev] = events
      const session = new FightSession({ party: (() => { const q = new Party(); q.syncSlots(1); q.add('Bristlet', 5, 100); return q })(), enc: ev, seed: 1, day: 1, playerHp: 100, stock: { count: () => 0, take: () => { throw new Error('no stock') } }, you: { x: ev.x, z: ev.z + 6 }, callbacks: { events() {}, hurt() {} } })
      const foes = session.wild
      if (foes.length !== 1 || foes[0].form !== p.species || foes[0].level !== p.level) throw new Error(`${p.id}: the fight holds ${foes.map((f) => `${f.form} ${f.level}`)}`)
      met++
      const want = Math.min(TIER_ORDER.length - 1, TIER_ORDER.indexOf(regionTier(region.danger)) + 1)
      const have = (tier) => Object.values(HABITATS).some((H) => H.biomes.includes(region.biome) && Object.values(H.forms).includes(tier))
      if (ev.tier !== p.tier || (p.tier !== TIER_ORDER[want] && have(TIER_ORDER[want]))) wrongTier++
    }
    check(met === scenes.length && met >= 3, 'an engagement through the renderer opens a fight session against exactly that patroller, its species and level', `${met} fights`)
    check(wrongTier === 0, 'and its tier is one over its region\'s median tier (the nearest the biome has when it has none)', `${wrongTier} wrong`)
  }
}

console.log(failures === 0 ? '\nall labyrinth loot checks passed' : `\n${failures} labyrinth loot check(s) FAILED`)
process.exit(failures === 0 ? 0 : 1)
