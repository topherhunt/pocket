// Gate for gathering, loot placement and brewing in game: src/pocket/items/forage.js (the spots), src/v2/render/forage.js (the pickups and wreck salvage), shops/economy.js receive/brewAt, and the item icon atlas.
//
//   node scripts/check-gather.mjs
//
// What can go wrong without throwing: a biome with nothing to pick; spots that differ between two clients or move with the hour; a pick that is held as a thing in the hand as well as added to the inventory; a peer's pick that leaves the spot growing here; a spot that never regrows; a labyrinth treasure that never reaches the purse; a brew that keeps what it should eat or eats what it should keep; an item with no icon.

import * as THREE from 'three'
import { readFileSync } from 'node:fs'

import { ALL, ITEMS } from '../src/pocket/items/index.js'
import { candidates, REGROW } from '../src/pocket/items/gather.js'
import { CELL_M, SHORE_M, CACHE_BY_BIOME, CAMP_M, periodOf, siteFor, spotsIn, veinOf, hoardOf, campIn } from '../src/pocket/items/forage.js'
import { Forage, CaveVeins, WreckSalvage, KIND, VEIN_KIND, SALVAGE_KIND } from '../src/v2/render/forage.js'
import { Hands } from '../src/v2/hands.js'
import { taken } from '../src/v2/taken.js'
import { LabyrinthLoot, TREASURE_KIND } from '../src/v2/labyrinth-loot.js'
import { createPurse, receive, brewAt, flaskShort } from '../src/v2/shops/economy.js'
import { RECIPES, TRAIT_OF, brew } from '../src/pocket/items/recipes.js'
import { planCave } from '../src/v2/caves/build.js'
import { ShopHost } from '../src/v2/shops/host.js'
import { HABITATS } from '../src/pocket/habitat.js'
import { FORMS } from '../src/pocket/stats.js'
import { WildWorld } from '../src/pocket/wild-world.js'
import { SPOTS, HATCH_DAYS, LENGTH_CM } from '../src/pocket/eggs.js'
import { HUNTS, SPOT_HEX, eggAt, eggLengthM, eggName, reactionOf, spotOf, deposit, collect, swapFor, pickUp, emptyBook, checkBook } from '../src/pocket/egg-book.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `   ${detail}` : ''}`)
}
const SEED = 20261023
const BIOMES = ['snow', 'forest', 'jungle', 'swamp', 'canyon', 'desert']
const sig = (spots) => JSON.stringify(spots.map((s) => [s.x, s.z, s.kind, s.items]))

// A place that is `biome` inland, dry, not a ruin; siteAt for spotsIn over it.
const placeOf = (biome, extra = {}) => ({ biome, coastM: 100, wet: false, ruin: false, ...extra })
const siteAtOf = (place) => (x, z, u) => siteFor(place, u)
const sweep = (place, days = [0], cells = 200) => {
  const out = []
  for (let c = 0; c < cells; c++) out.push(...spotsIn(SEED, c, -c, days[0], siteAtOf(place)))
  return out
}

console.log('\nwhat each biome offers')
for (const biome of BIOMES) {
  const spots = sweep(placeOf(biome))
  const ingredient = spots.filter((s) => s.kind !== 'cache')
  check(ingredient.length > 0 && ingredient.every((s) => s.items.length > 0 && s.items.every((e) => e.item in ITEMS && e.n >= 1)), `${biome}: wild ingredients lie about, each holding catalogued items`, `${ingredient.length} spots`)
  check(candidates(biome, 'plant').length > 0, `${biome}: has plant ingredients in the gather table`)
}
{
  const spots = sweep(placeOf('forest', { coastM: SHORE_M / 2 }))
  check(spots.length > 0 && spots.every((s) => s.kind === 'shore'), 'the shore strip holds shore ingredients only', `${spots.length} spots`)
  check(sweep(placeOf('forest', { coastM: -1 })).length === 0, 'nothing lies at sea')
  const wet = sweep(placeOf('swamp', { wet: true })).filter((s) => s.kind !== 'cache')
  check(wet.length > 0 && wet.every((s) => s.kind === 'water'), 'wet ground holds water ingredients')
  const ruin = sweep(placeOf('forest', { ruin: true }))
  check(ruin.some((s) => s.kind === 'cache' && s.table === 'ruin-cache'), 'a labyrinth\'s surround holds ruin caches')
  for (const [biome, table] of Object.entries(CACHE_BY_BIOME)) check(sweep(placeOf(biome)).some((s) => s.kind === 'cache' && s.table === table), `${biome}: open ground holds ${table} caches`)
}

console.log('\ndeterminism and regrowth')
{
  const place = placeOf('forest')
  const a = sweep(place, [0]), b = sweep(place, [0])
  check(a.length > 20 && sig(a) === sig(b), 'two clients lay the same spots for a cell on the same day', `${a.length} spots`)
  const sameDay = spotsIn(SEED, 3, 4, 0, siteAtOf(place)), laterDay = spotsIn(SEED, 3, 4, REGROW - 1, siteAtOf(place))
  check(sig(sameDay) === sig(laterDay), `the spots of a period stay put through its ${REGROW} days`)
  const next = sweep(place, [REGROW])
  check(periodOf(0) !== periodOf(REGROW) && sig(a) !== sig(next), 'the next period lays new contents')
  check(spotsIn(SEED, 3, 4, 0, siteAtOf(place)).every((s) => Math.floor(s.x / CELL_M) === 3 && Math.floor(s.z / CELL_M) === 4), 'every spot lies in its own cell')
}

console.log('\npicking and sharing')
const stubScene = { add() {} }
const ground = { heightAt: () => 0 }
const sea = { isSubmerged: () => false }
const build = (inv, { day = 0 } = {}) => {
  const state = { day }
  const f = new Forage(stubScene, ground, sea, { seed: SEED, place: () => placeOf('forest'), day: () => state.day, onTake: (spot) => { inv.purse = receive(inv.purse, spot.items) } })
  f.place(0, 0)
  return { f, state }
}
{
  taken.clear()
  const mine = { purse: createPurse(0) }, theirs = { purse: createPurse(0) }
  const a = build(mine), b = build(theirs)
  check(a.f.stats.placed > 0 && a.f.stats.placed === b.f.stats.placed, 'two clients grow the same number of spots around the same place', `${a.f.stats.placed}`)
  const spot = a.f.spots.find((s) => s !== null)
  const hit = a.f.pickAt(spot.x, spot.y, spot.z, 0.5)
  check(hit !== null && hit.dist === 0, 'a hand at a spot finds it')
  const before = a.f.stats.placed
  const rec = a.f.take(hit)
  const heldTotal = Object.values(mine.purse.items).reduce((s, n) => s + n, 0)
  check(rec.absorbed === true && rec.kind === KIND, 'a pick is absorbed: the record says nothing is held')
  check(heldTotal === spot.items.reduce((s, e) => s + e.n, 0) && spot.items.every((e) => mine.purse.items[e.item] >= e.n), 'a pick lands its items in the inventory', JSON.stringify(mine.purse.items))
  check(a.f.stats.placed === before - 1 && taken.has(a.f.takenKind, spot.x, spot.z), 'the picked spot is gone and recorded in the registry')
  check(b.f.evict(a.f.takenKind, spot.x, spot.z) === true && b.f.stats.placed === before - 1 && Object.keys(theirs.purse.items).length === 0, 'a peer\'s pick removes the spot here without giving its items to this client')
  check(b.f.evict('forage999', spot.x, spot.z) === false, 'a pick of another period does not touch this period\'s spots')
  const late = build({ purse: createPurse(0) })
  check(late.f.stats.placed === before - 1, 'a late joiner never grows a spot already picked')
  a.state.day = REGROW
  a.f.update(0, 0, 0, Infinity)
  const again = a.f.pickAt(spot.x, spot.y, spot.z, 0.01)
  check(a.f.stats.period === 1 && again !== null, 'the next period lays the picked spot again, in its place')
  let threw = false
  try { a.f.dress() } catch { threw = true }
  check(threw, 'a forage spot cannot be dressed into a hand')
}

console.log('\nthrough her hands')
{
  taken.clear()
  const inv = { purse: createPurse(0) }
  const { f } = build(inv)
  const scene = new THREE.Scene()
  const walk = { heightAt: () => 0, normalAt: (x, z, eps, out = { x: 0, y: 1, z: 0 }) => out }
  const hands = new Hands(scene, { walk, water: { levelAt: () => null }, haptic() {}, stow: () => true, thud() {}, splash() {}, douse() {}, eaten() {}, rand: Math.random })
  hands.addSource(f, KIND)
  const node = new THREE.Group()
  scene.add(node)
  hands.addHand('right', node)
  const spot = f.spots.find((s) => s !== null)
  node.position.set(spot.x, spot.y, spot.z)
  node.updateMatrixWorld(true)
  const out = hands.press('right', { x: spot.x, y: 1.6, z: spot.z, yaw: 0 })
  check(out === 'pick' && hands.holding('right') === null && hands.stats.held === 0, 'a press at a spot picks it and leaves the hand empty', `press -> ${out}`)
  check(Object.keys(inv.purse.items).length > 0, 'the items arrive in the inventory through the hands source')
}

console.log('\ncave veins')
{
  taken.clear()
  const plans = [11, 12, 13, 14, 15].map((seed) => ({ seed, plan: planCave({ seed, entries: [{ x: 0, z: 0, dx: 1, dz: 0 }, { x: 90, z: 140, dx: -0.6, dz: -0.8 }] }) }))
  check(plans.every((p) => p.plan.props.veins.length > 0), 'every cave plans veins on its floors', plans.map((p) => p.plan.props.veins.length).join(', '))
  const again = planCave({ seed: 11, entries: [{ x: 0, z: 0, dx: 1, dz: 0 }, { x: 90, z: 140, dx: -0.6, dz: -0.8 }] })
  check(JSON.stringify(again.props.veins) === JSON.stringify(plans[0].plan.props.veins), 'two clients plan the same veins')
  check(plans.every((p) => p.plan.props.veins.every((v) => [v.x, v.y, v.z].every(Number.isFinite) && p.plan.field.at(v.x, v.y + 0.3, v.z) <= 0)), 'every vein stands on a floor with air above it')
  const kinds = new Set(plans.flatMap((p) => p.plan.props.veins.map((v) => veinOf(p.seed, v.key, 0).kind)))
  check(kinds.has('ore') && kinds.has('crystal'), 'veins hold both ore and crystal across caves', [...kinds].join(', '))
  check(plans.every((p) => p.plan.props.veins.every((v) => veinOf(p.seed, v.key, 0).items.length > 0)), 'a vein is never empty')
  check(JSON.stringify(veinOf(11, [1, 0], 0)) === JSON.stringify(veinOf(11, [1, 0], REGROW - 1)) && JSON.stringify(veinOf(11, [1, 0], 0)) !== JSON.stringify(veinOf(11, [1, 0], 40 * REGROW)), 'a vein is the same for a whole period and rolls anew in a later one')

  const inv = { purse: createPurse(0) }, state = { day: 0 }
  const mk = () => new CaveVeins(stubScene, { day: () => state.day, onTake: (e) => { inv.purse = receive(inv.purse, e.items) } })
  const veins = mk(), peer = mk()
  const room = { plan: plans[0].plan, oy: -2000 }
  veins.setRoom(room, plans[0].plan, 11)
  peer.setRoom(room, plans[0].plan, 11)
  const v = plans[0].plan.props.veins[0]
  check(veins.pickAt(v.x, v.y - 2000 + 0.2, v.z, 0.5) !== null && veins.pickAt(v.x + 50, v.y - 2000, v.z, 0.5) === null, 'a hand at a vein finds it, and one far off does not')
  const hit = veins.pickAt(v.x, v.y - 2000 + 0.2, v.z, 0.5)
  const rec = veins.take(hit)
  check(rec.absorbed === true && rec.kind === VEIN_KIND && rec.items.every((e) => inv.purse.items[e.item] >= e.n), 'a vein pick is absorbed and lands its items in the inventory', JSON.stringify(inv.purse.items))
  check(veins.pickAt(v.x, v.y - 2000 + 0.2, v.z, 0.5) === null && taken.has(veins.takenKind, v.x, v.z), 'the picked vein is gone and recorded')
  check(peer.evict(veins.takenKind, v.x, v.z) === true && peer.pickAt(v.x, v.y - 2000 + 0.2, v.z, 0.5) === null, 'a peer\'s pick empties the vein here too')
  veins.setRoom(null)
  veins.setRoom(room, plans[0].plan, 11)
  check(veins.pickAt(v.x, v.y - 2000 + 0.2, v.z, 0.5) === null, 'a picked vein stays gone when the cave is built again')
  state.day = REGROW
  veins.update(true)
  check(veins.pickAt(v.x, v.y - 2000 + 0.2, v.z, 0.5) !== null, 'the next period lays the vein again')
}

console.log('\nnest hoards')
{
  let held = 0
  for (let i = -20; i < 20; i++) if (hoardOf(SEED, i, 3, 5) !== null) held++
  check(held > 5 && held < 35, 'about half the nests keep a hoard', `${held} of 40`)
  check(JSON.stringify(hoardOf(SEED, 4, 4, 7)) === JSON.stringify(hoardOf(SEED, 4, 4, 7)), 'a nest\'s hoard is the same for every client')
  const items = new Set()
  for (let i = 0; i < 60; i++) for (const e of hoardOf(SEED, i, 0, 1) ?? []) items.add(e.item)
  check(['firestone', 'shiny-trinket', 'coin'].every((id) => items.has(id)), 'hoards draw the nest-hoard table', [...items].join(', '))

  taken.clear()
  const inv = { purse: createPurse(0) }, state = { day: 2 }
  const nest = { x: 3.5, z: 4.5 }
  const extra = (cx, cz, day) => (cx === Math.floor(nest.x / CELL_M) && cz === Math.floor(nest.z / CELL_M) ? [{ x: nest.x, z: nest.z, key: [9, 9, 0], kind: 'cache', items: [{ item: 'coin', n: 5 }], tk: `hoard${day}` }] : [])
  const f = new Forage(stubScene, ground, sea, { seed: SEED, place: () => placeOf('forest'), day: () => state.day, extra, onTake: (spot) => { inv.purse = receive(inv.purse, spot.items) } })
  f.place(0, 0)
  const hit = f.pickAt(nest.x, ground.heightAt(), nest.z, 0.6)
  check(hit !== null, 'the hoard lies at its nest')
  f.take(hit)
  check(inv.purse.coins === 5 && taken.has('hoard2', nest.x, nest.z), 'a hoard pick gives its coins and is recorded for the day')
  f.update(0, 0, 0, Infinity)
  check(f.pickAt(nest.x, 0, nest.z, 0.6) === null, 'a picked hoard stays gone')
  state.day = 3
  f.update(0, 0, 0, Infinity)
  check(f.pickAt(nest.x, 0, nest.z, 0.6) !== null, 'the next day lays the hoard at the nest\'s new day again')
}

console.log('\ncamp kettle')
{
  let camps = 0
  for (let i = -10; i < 10; i++) for (let j = -10; j < 10; j++) {
    const c = campIn(SEED, i, j)
    if (c === null) continue
    camps++
    if (c.x < i * CAMP_M || c.x >= (i + 1) * CAMP_M || c.z < j * CAMP_M || c.z >= (j + 1) * CAMP_M) camps = -1e9
  }
  check(camps > 40 && camps < 200, 'camps lie in a fraction of the squares, inside them', `${camps} of 400`)
  const spot = { x: 4.5, z: 4.5, key: [0, 0, 1], kind: 'kettle', items: [], tk: 'kettle' }
  const state = { day: 0 }
  const f = new Forage(stubScene, ground, sea, { seed: SEED, place: () => placeOf('forest'), day: () => state.day, extra: (cx, cz) => (cx === 0 && cz === 0 ? [{ ...spot }] : []), onTake() { throw new Error('a kettle is never picked') } })
  f.place(0, 0)
  check(f.kettleNear(5, 5, 1.8) !== null && f.kettleNear(30, 30, 1.8) === null, 'a kettle is found within reach of it and not far off')
  check(f.pickAt(spot.x, 0, spot.z, 2) === null, 'a hand cannot pick a kettle up')
  state.day = 9
  f.update(0, 0, 0, Infinity)
  check(f.kettleNear(5, 5, 1.8) !== null, 'the kettle is still there on a later day')

  // The host without its DOM panel: a stub that records show/hide.
  const host = Object.create(ShopHost.prototype)
  host.restore(null)
  Object.assign(host, { panel: { open: false, show() { this.open = true }, hide() { this.open = false }, draw() {} }, trust: () => 0, hooks: {}, health: {}, shops: new Map(), at: null, tab: 0, page: 0, message: '', dismissed: false, mix: [] })
  host.purse = receive(createPurse(0), [{ item: 'pine-pitch', n: 1 }, { item: 'fern-heart', n: 1 }])
  const at = { key: 'camp:4,4', role: 'camp', seed: 0, biome: 'forest', day: 0, counter: { x: 4.5, z: 4.5, hx: 0.3 }, toward: { x: 1, z: 0 } }
  host.update(at, { x: 5.5, z: 4.5 }, new THREE.Vector3(5.5, 1.5, 4.5), 1, false)
  check(host.open && host.tabs().length === 1 && host.tabs()[0] === 'Brew', 'at a camp kettle the panel opens with the Brew tab alone')
  const labels = host.model().rows.map((r) => r.label)
  check(labels.length >= 2 && labels[0].startsWith('Brew'), 'the kettle offers the brew rows', labels.join(' | '))
}

console.log('\neggs in the nests')
{
  const laying = Object.entries(HABITATS).filter(([, h]) => h.nest).map(([f]) => f)
  const bad = laying.filter((f) => !(spotOf(f) in SPOTS) || !(spotOf(f) in SPOT_HEX) || !reactionOf(f))
  check(laying.length === 67 && bad.length === 0, 'every laying family has a spot colour from the doc and a reaction', bad.join(', '))
  const first = Object.values(FORMS).find((f) => f.family === 'Bladewing' && f.stage === 0)
  const nest = { form: first.form, tier: first.tier, x: 6.5, z: 7.5, egg: true, guarded: true }
  check(JSON.stringify(eggAt(SEED, 1, 2, 3, nest)) === JSON.stringify(eggAt(SEED, 1, 2, 3, nest)) && eggAt(SEED, 1, 2, 3, nest).seed !== eggAt(SEED, 1, 2, 4, nest).seed, 'an egg is fixed by its place and day and differs between days')
  check(eggLengthM('Bristlet') === LENGTH_CM[FORMS.Bristlet.tier] / 100, 'an egg is as long as its tier says')

  taken.clear()
  const got = [], state = { day: 4 }, held = { on: true }
  const spot = { x: nest.x + 0.4, z: nest.z, key: [1, 2, 1], kind: 'egg', items: [], tk: 'egg4', r: eggLengthM(nest.form) / 2, tint: SPOT_HEX.sky, egg: eggAt(SEED, 1, 2, 4, nest), guard: '1,2,4,0' }
  const extra = (cx, cz, day) => (cx === Math.floor(spot.x / CELL_M) && cz === Math.floor(spot.z / CELL_M) && day === state.day ? [{ ...spot }] : [])
  const f = new Forage(stubScene, ground, sea, { seed: SEED, place: () => placeOf('forest'), day: () => state.day, extra, guardHeld: (id) => held.on && id === '1,2,4,0', onTake: (s) => got.push(s) })
  f.place(0, 0)
  check(f.pickAt(spot.x, 0, spot.z, 0.5) === null, 'an egg under its guard cannot be picked')
  check(f.spots.some((q) => q && q.kind === 'nest') === false, 'no bowl unless the extra callback lays one')
  held.on = false
  const hit = f.pickAt(spot.x, 0, spot.z, 0.5)
  check(hit !== null, 'once the guard is gone the egg can be picked')
  f.take(hit)
  check(got.length === 1 && got[0].egg.form === nest.form && taken.has('egg4', spot.x, spot.z), 'a pick hands its egg to onTake and is recorded for the day')
  f.update(0, 0, 0, Infinity)
  check(f.pickAt(spot.x, 0, spot.z, 0.5) === null, 'a picked egg stays gone')

  {
    const bowl = { x: spot.x - 0.25, z: spot.z, key: [1, 2, 2], kind: 'nest', items: [], tk: 'nest', r: 0.55, sy: 0.1, tint: SPOT_HEX.sky }
    const b = new Forage(stubScene, ground, sea, { seed: SEED, place: () => placeOf('forest'), day: () => state.day, extra: (cx, cz) => (cx === Math.floor(bowl.x / CELL_M) && cz === Math.floor(bowl.z / CELL_M) ? [{ ...bowl }] : []), onTake() { throw new Error('a nest bowl is never picked') } })
    b.place(0, 0)
    const laid = b.spots.find((q) => q && q.kind === 'nest')
    check(laid !== undefined && laid.y === 0 && b.pickAt(bowl.x, 0, bowl.z, 1) === null, 'a nest bowl lies flat on the ground and a hand cannot pick it')
  }

  const near = (id, family, x, group, mode = 'wander') => ({ id, family, x, z: 0, group, mode, dying: null, resting: true })
  const world = new WildWorld({ seed: SEED, site: null, roadM: null, coastM: null, height: null, waterLevel: null, bodies: {} })
  world.list = [near('a', 'Bladewing', 10, 'g1'), near('b', 'Bladewing', 20, 'g1'), near('c', 'Bladewing', 90, 'g1'), near('d', 'Greymane', 12, 'g2'), near('e', 'Bladewing', 14, 'g3', 'engaged')]
  check(world.provoke(0, 0, 'Bladewing', 60) === 2 && ['a', 'b'].every((id) => world.list.find((c) => c.id === id).mode === 'hunt'), 'a stolen egg turns the nearest awake family member and its group within 30 m')
  check(world.list.filter((c) => c.mode === 'hunt').length === 2 && world.provoke(0, 0, 'Bladewing', 5) === 0, 'other families, far members and engaged ones stay put, and nothing answers beyond reach')
  check(['Hunt', 'Rage', 'Siege'].every((r) => HUNTS.has(r)) && !HUNTS.has('Grief'), 'Hunt, Rage and Siege are the reactions that come after her')

  // The alchemist's counter, without its DOM panel.
  const host = Object.create(ShopHost.prototype)
  host.restore(null)
  const hatched = []
  Object.assign(host, { panel: { open: false, show() { this.open = true }, hide() { this.open = false }, draw() {} }, trust: () => 100, hooks: { hatch: (form) => hatched.push(form), slotsFree: () => 1 }, health: {}, shops: new Map(), at: null, tab: 0, page: 0, message: '', dismissed: false, mix: [] })
  host.purse = receive(createPurse(0), [{ item: 'coin', n: 100 }])
  const egg = { form: nest.form, seed: 5 }
  host.pickUpEgg(egg)
  const at = (day) => ({ key: 'alch:1', role: 'alchemist', seed: 11, biome: 'forest', day, counter: { x: 4.5, z: 4.5, hx: 0.3 }, toward: { x: 1, z: 0 } })
  const open = (day) => { host.update(at(day), { x: 5.5, z: 4.5 }, new THREE.Vector3(5.5, 1.5, 4.5), 1, false); host.tab = host.tabs().indexOf('Services'); return host.allRows() }
  const leave = open(10).find((r) => r.label.startsWith('Leave the'))
  check(leave !== undefined && leave.label.includes(eggName(egg)) && leave.price >= 15 && leave.price <= 30 && leave.enabled, 'the alchemist offers to take a carried egg for 15-30 coins', leave?.label)
  const paid = leave.price
  leave.act()
  check(host.eggs.carried.length === 0 && host.eggs.left.length === 1 && host.purse.coins === 100 - paid, 'leaving an egg moves it to the keeper and charges the fee')
  const due = host.eggs.left[0].due
  check(due === 10 + HATCH_DAYS[FORMS[nest.form].tier], 'it is due after its tier\'s hatch days')
  const early = open(due - 1).find((r) => r.label.startsWith('Ask after'))
  check(early !== undefined && !early.enabled, 'asking after the egg before it is due is refused')
  const ask = open(due).find((r) => r.label.startsWith('Ask after'))
  const outcome = host.eggs.left[0].outcome
  check(ask !== undefined && ask.enabled, 'on its due day the egg can be asked after')
  ask.act()
  check(host.eggs.left.length === 0 && (outcome === 'hatched' || outcome === 'swapped' ? hatched.length === 1 : hatched.length === 0), `the outcome (${outcome}) is found on return: a hatchling for hatched or swapped, nothing for kept or failed`)

  let seen = new Set()
  for (let s = 0; s < 400 && seen.size < 4; s++) {
    const r = deposit(pickUp(emptyBook(), { form: nest.form, seed: s }), 0, { key: 'k', kind: 'alchemist', seed: 3 }, 50, 0)
    seen.add(r.left.outcome)
  }
  check(seen.size === 4, 'a keeper\'s outcomes cover hatched, swapped, kept and failed', [...seen].join(', '))
  const sw = swapFor({ form: 'Sproutfawn', seed: 9 })
  check(FORMS[sw].tier === 'H' && sw !== 'Sproutfawn', 'a swap hands over a hatchling of no higher tier', sw)
  let threw = false
  try { collect(deposit(pickUp(emptyBook(), egg), 0, { key: 'k', kind: 'alchemist', seed: 3 }, 50, 5).book, 0, 5) } catch { threw = true }
  check(threw, 'collecting before the due day throws')

  host.pickUpEgg(egg)
  const saved = JSON.parse(JSON.stringify(host.save()))
  const back = Object.create(ShopHost.prototype)
  back.restore(saved)
  check(JSON.stringify(back.eggs) === JSON.stringify(host.eggs) && back.eggs.carried.length === 1, 'the egg book survives a save')
  threw = false
  try { delete saved.eggs; back.restore(saved) } catch { threw = true }
  check(threw, 'a shop doc without its egg book is refused')
  threw = false
  try { checkBook({ carried: [{ form: 'Nope', seed: 1 }], left: [] }) } catch { threw = true }
  check(threw, 'a book holding an unknown form is refused')
}

console.log('\nwreck salvage')
{
  taken.clear()
  const stock = new Map()
  const wrecks = {
    wrecks: [{ x: 0, z: 0, reach: 10, pieces: [{ x: 1, y: 0, z: 1, foot: { hx: 1, hz: 1 }, size: 1, loot: true }, { x: 5, y: 0, z: 5, foot: { hx: 1, hz: 1 }, size: 1, loot: false }] }],
    salvageAt: (x, z, day) => (stock.has(`${x},${z}`) ? [] : [{ item: 'rope', n: 2 }]),
    take(x, z, day) { if (stock.has(`${x},${z}`)) return []; stock.set(`${x},${z}`, day); return [{ item: 'rope', n: 2 }] },
  }
  const inv = { purse: createPurse(0) }
  const s = new WreckSalvage(wrecks, { day: () => 4, onTake: (spot) => { inv.purse = receive(inv.purse, spot.items) } })
  check(s.pickAt(5, 0, 5, 0.5) === null, 'a piece that holds no loot is not picked')
  const hit = s.pickAt(1, 0, 1, 0.5)
  const rec = s.take(hit)
  check(rec.absorbed === true && inv.purse.items.rope === 2 && taken.has(`${SALVAGE_KIND}4`, 1, 1), 'a salvage pick is absorbed, adds to the inventory and is recorded under its day')
  check(s.pickAt(1, 0, 1, 0.5) === null, 'an emptied piece is not picked again the same day')
  stock.clear()
  check(s.evict('salvage4', 1, 1) === true && s.evict('mushroom', 1, 1) === false, 'a peer\'s salvage empties the piece here; another kind is not its business')
}

console.log('\nlabyrinth loot to the inventory')
{
  taken.clear()
  const loot = new LabyrinthLoot({ taken })
  const site = { rx: 1, rz: 2, cx: 10, cz: 20, rings: 3 }
  loot.attach({ seed: SEED, labyrinths: { sitesIn: () => [site] } })
  const inv = { purse: createPurse(0) }
  loot.onLoot = (s, contents) => { inv.purse = receive(inv.purse, contents) }
  const contents = loot.loot(site)
  const want = contents.reduce((n, e) => n + e.n, 0)
  const got = Object.values(inv.purse.items).reduce((n, c) => n + c, 0) + inv.purse.coins
  check(contents.length > 0 && got >= want - contents.filter((e) => e.item === 'coin').reduce((n, e) => n + e.n, 0) && taken.has(TREASURE_KIND, 10, 20), 'a looted labyrinth\'s contents are in the purse', JSON.stringify(inv.purse))
}

console.log('\nbrewing')
{
  check(typeof receive(createPurse(5), [{ item: 'coin', n: 3 }]).coins === 'number' && receive(createPurse(5), [{ item: 'coin', n: 3 }]).coins === 8, 'a found coin becomes purse coin, not an item')
  // Find any mix that sludges and any that brews, by trial over the ingredient ids.
  const ids = Object.keys(TRAIT_OF)
  const known = new Set(RECIPES.map((r) => r.id))
  let success = null, sludge = null, untaught = null
  for (const a of ids) for (const b of ids) {
    const mix = [a, b]
    const r = brew(mix, known)
    if (r.ok && success === null) success = { mix, r }
    if (!r.ok && r.reason === 'sludge' && sludge === null) sludge = mix
    const u = brew(mix, new Set())
    if (!u.ok && u.reason === 'untaught' && untaught === null) untaught = mix
  }
  check(success !== null && sludge !== null && untaught !== null, 'ingredient pairs exist that brew, sludge, and are untaught without the recipe')
  const stockOf = (mix, extra = {}) => { const items = { ...extra }; for (const id of mix) items[id] = (items[id] ?? 0) + 1; return { coins: 0, items } }
  const s = brewAt(stockOf(sludge), sludge, known)
  check(!s.result.ok && Object.keys(s.purse.items).length === 0, 'sludge eats the whole mix')
  const u = brewAt(stockOf(untaught), untaught, new Set())
  check(!u.result.ok && u.result.reason === 'untaught' && u.purse.items[untaught[0]] >= 1, 'an untaught mix is kept whole')
  const vessel = RECIPES.find((r) => r.vessel)
  const p0 = stockOf(success.mix, { flask: 1 })
  const needsFlask = flaskShort(stockOf(success.mix), success.mix, known) === !!RECIPES.find((r) => r.id === success.r.recipe).vessel
  check(needsFlask, 'a liquid recipe is short of a flask exactly when the purse holds none', vessel ? vessel.id : 'no vessel recipe')
  const done = brewAt(p0, success.mix, known)
  check(done.result.ok && done.purse.items[success.r.product] >= 1 && success.mix.every((id) => !(id in done.purse.items) || id === success.r.product), 'a success eats the mix and puts the product in the purse', success.r.product)
}

console.log('\nthe icon atlas')
{
  const meta = JSON.parse(readFileSync(new URL('../public/items/atlas.json', import.meta.url), 'utf8'))
  const missing = ALL.filter((i) => !meta.ids.includes(i.id)).map((i) => i.id)
  check(missing.length === 0 && meta.ids.length === ALL.length, 'the atlas has a cell for every item id', missing.join(', '))
  check(meta.cell === 64 && meta.cols * meta.rows >= meta.ids.length, 'cells are 64 px and the grid holds every id')
}

if (failures > 0) {
  console.log(`\n${failures} FAILED`)
  process.exit(1)
}
console.log('\nall gather checks passed')
