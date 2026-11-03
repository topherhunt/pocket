// The v5 game's state, headless, over the baked package (design/pocket/systems/v5-client.md §C): PocketGame talks to the survivor, takes the Pocket, meets a roomWild group, fights it to a tame through the FightHost with the tame left to its own roll, sleeps at the hut bed, saves, and a new PocketGame reloads the same state.
//
//   node scripts/check-game-play.mjs
//
// The package is public/world/latest.json's, read through scripts/lib/world-package.mjs; its ground answers through src/game/play/adapter.js. Seeds 1-4 each play the tame on their own wild roll and fight seed (the package's ground and places are the same for all four); seed 1 also plays the survivor, the bed and the save.

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { COLUMNS, NONE, TILE, tileName } from '../src/world/format.js'
import { rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame, TALK_M } from '../src/game/play/game.js'
import { siteTiles, worldGround } from '../src/game/play/adapter.js'
import { readSave } from '../src/game/play/save.js'
import { hutLayout } from '../src/v2/layers/hut.js'
import { WILD } from '../src/pocket/wild-world.js'
import { TIER_ORDER } from '../src/pocket/habitat.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const SEEDS = [1, 2, 3, 4]
const TAME_TRIES = 12
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms

// ---- the package and its ground
const pkg = readPackage()
const { world: pworld, manifest, tiles, cover } = pkg
const ground = worldGround(pkg)
const coverAt = (x, z) => rasterAt(cover, x, z) / 255
check(pworld.key === manifest.key, `the baked package ${manifest.key} validates: ${pworld.graph.rooms.length} rooms, ${tiles.size} walk tiles, ${pworld.places.towns.length} town(s)`)

const owned = new Array(pworld.graph.rooms.length).fill(0), inside = new Array(pworld.graph.rooms.length).fill(0)
for (const t of tiles.values()) {
  for (let c = 0; c < COLUMNS; c++) {
    const r = t.region[c]
    if (r === NONE || t.start[c] === t.start[c + 1]) continue
    owned[r]++
    const [x0, z0, x1, z1] = ground.bounds(r), x = t.i * TILE + (c % TILE), z = t.j * TILE + Math.floor(c / TILE)
    if (x >= x0 && x < x1 && z >= z0 && z < z1) inside[r]++
  }
}
const spill = owned.map((o, r) => [r, o - inside[r]]).filter(([, k]) => k > 0)
check(spill.length === 0, 'every walkable column a room owns lies inside its box, so roomWild sees the whole room', spill.slice(0, 4).map(([r, k]) => `room ${r}: ${k} outside`).join(', '))

const { spawn, hut, survivor } = pworld.places
check(ground.roomAt(spawn.x, spawn.z) === spawn.room && Math.abs(ground.surface(spawn.x, spawn.z) - spawn.y) < 0.5, 'the ground puts the spawn on its room at its height', `room ${ground.roomAt(spawn.x, spawn.z)}, y ${ground.surface(spawn.x, spawn.z).toFixed(2)} vs ${spawn.y.toFixed(2)}`)
check(ground.roomAt(hut.x, hut.z) === hut.room && ground.roomAt(survivor.x, survivor.z) === survivor.room, 'the hut and the survivor stand in their rooms')
check(ground.coastM(spawn.x, spawn.z) >= 0 && ground.coastM(manifest.bounds.x0 - 500, 0) < 0, 'coastM is positive on land and negative off the island')
const std = ground.standable(spawn.room)
let stand = 0
for (let dx = -40; dx <= 40; dx += 4) for (let dz = -40; dz <= 40; dz += 4) if (std(spawn.x + dx, spawn.z + dz) !== null) stand++
check(stand > 20, `the opening room has dry gentle ground to stand wild groups on: ${stand} of 441 sampled points`)

const sited = new Map(siteTiles(pworld, manifest).map((t) => [tileName(t.i, t.j), tiles.get(tileName(t.i, t.j))]))
let built = null
try { new PocketGame({ world: { ...pworld, seed: 1 }, ground: worldGround({ world: pworld, manifest, tiles: sited }), rule, clock: new WorldClock(), save: { read: () => null, write() {} }, bodies, cover: coverAt }); built = 'built' } catch (e) { built = e.message }
check(built === 'built', `a game constructs with only the ${sited.size} tiles under the towns and sites resident, of ${tiles.size}`, built)

const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const newGame = (seed, save = memory(), clock = new WorldClock()) => new PocketGame({ world: { ...pworld, seed }, ground, rule, clock, save, bodies, cover: coverAt })
const TIER_RANK = (t) => TIER_ORDER.indexOf(t)

// ---- the tame: a lone, worn-down creature, kneeled to until its own roll lets it in
function tameRun(seed) {
  const game = newGame(seed)
  const sv = game.host.survivorPlace()
  game.slots(2)
  game.teleport(sv.x, ground.surface(sv.x, sv.z), sv.z)
  game.warm()
  const live = () => game.wild.creatures.filter((c) => c.mode !== 'gone' && c.dying === null)
  // Lone groups, most isolated first: the cove's hatchlings stand 15-50 m apart, so a neighbour can join; the met group's own size is checked below.
  const gap = (c) => Math.min(...live().filter((o) => o !== c).map((o) => Math.hypot(o.x - c.x, o.z - c.z)))
  const loners = live().filter((c) => live().filter((o) => o.group === c.group).length === 1)
  loners.sort((a, b) => TIER_RANK(a.tier) - TIER_RANK(b.tier) || gap(b) - gap(a))
  let enc = null
  game.wild.onEncounter((e) => { enc = e })
  for (const c of loners.slice(0, 6)) {
    if (game.fight.on) break
    game.teleport(c.x + 1.5, ground.surface(c.x + 1.5, c.z), c.z)
    for (let n = 0; n < 200 && !game.fight.on; n++) game.update(0.1)
  }
  if (!game.fight.on) return { seed, groups: live().length, loners: loners.length, enc: null }
  const before = game.party.creatures.size
  const foe = game.fight.session.fight.creatures.get(enc.id)
  foe.hp = 1 // worn down, as a won fight leaves it; its respect and wildness are the fight's own, and the tame's draw is the fight's seeded roll
  const fight = game.fight.session.fight
  fight.wildRespect.get(enc.id).set([...fight.players.keys()][0], 100)
  let chance = null, tamed = false, tries = 0
  for (; tries < TAME_TRIES && game.fight.on && !tamed; tries++) {
    const btn = game.fight.session.view().buttons.find((b) => b.id === 'tame')
    if (btn === undefined || !btn.enabled) break
    chance = btn.detail
    game.press('tame')
    const w = game.wild.byId.get(enc.id)
    game.apply({ type: 'move', x: w.x + 1, y: ground.surface(w.x + 1, w.z), z: w.z, yaw: game.player.yaw })
    game.apply({ type: 'pose', headY: 1.2, standY: 1.7 })
    for (let n = 0; n < 40 && game.fight.on && game.fight.session.mode === 'kneel'; n++) game.update(0.1)
    game.apply({ type: 'pose', headY: 1.7, standY: 1.7 })
    tamed = game.fight.on && game.fight.session.result !== null && game.fight.session.result.tamed !== null
  }
  const mode = game.fight.on ? game.fight.session.mode : 'ended'
  if (game.fight.on && game.fight.session.mode === 'over') game.press('done')
  return { seed, enc, tamed, tries, chance, mode, grew: game.party.creatures.size - before, party: [...game.party.creatures.values()].at(-1), game, groups: live().length }
}

const runs = SEEDS.map(tameRun)
for (const r of runs) {
  if (r.enc === null) { check(false, `seed ${r.seed}: a lone creature round the cove starts a fight`, `${r.groups} live, ${r.loners} loners`); continue }
  console.log(`  seed ${r.seed}: ${r.enc.form} L${r.enc.level} ${r.enc.tier}, tame offered at ${r.chance}, ${r.tries} kneel(s), ${r.tamed ? 'tamed' : `not tamed (${r.mode})`}`)
  check(r.enc.pack.length === 1, `seed ${r.seed}: the group met is a lone creature, which can be tamed`, `${r.enc.pack.length}`)
  check(r.tamed ? r.grew === 1 && r.party.form === r.enc.form && !r.party.starter : r.grew === 0, `seed ${r.seed}: the party gains the ${r.enc.form} exactly when the roll lets it in`, `grew ${r.grew}, tamed ${r.tamed}`)
}
check(runs.filter((r) => r.tamed).length >= 1, `at least one of the seeds tames on its real roll: ${runs.filter((r) => r.tamed).length} of ${runs.length}`)
const tamedRun = runs.find((r) => r.tamed)
if (tamedRun !== undefined) {
  const { game, enc } = tamedRun
  for (let n = 0; n < Math.ceil(WILD.fade / 0.1) + 2; n++) game.update(0.1)
  check(!game.wild.byId.has(enc.id), 'the tamed creature fades out of the wild', `${WILD.fade} s`)
}

// ---- seed 1: the survivor, the bed, the save
const game = newGame(1, undefined)
const store = game.store
const sv = game.host.survivorPlace()
check(game.party.creatures.size === 1 && [...game.party.creatures.values()][0].starter, 'a new game starts with the starter in the party')
let err = null
try { game.speak('survivor') } catch (e) { err = e }
check(err !== null && err.message.includes('talk reach') && game.log.length === 0, 'the survivor is out of earshot from the spawn, and the refused talk is not in the event log', err ? err.message : 'no throw')
game.teleport(sv.x + 2, ground.surface(sv.x + 2, sv.z), sv.z)
const hail = game.speak('survivor')
check(hail.options.some((o) => o.id === 'answer:come') && hail.options.some((o) => o.id === 'answer:stay'), 'the survivor offers to be walked up or left', hail.options.map((o) => o.id).join())
const answered = game.choose('survivor', 'answer:come')
check(answered.options.some((o) => o.id === 'open'), 'answering hands over the Pocket and offers to open it', answered.text.slice(-60))
game.choose('survivor', 'open')
check(game.host.facts.opened === true || game.host.seen.opened !== undefined, 'opening the Pocket is recorded as a quest event')
const more = game.speak('survivor')
check(more.options.some((o) => o.id === 'road') && more.options.some((o) => o.id.startsWith('advice:')), 'after the Pocket is open he gives tips and the road', more.options.map((o) => o.id).join())
check(TALK_M > 0 && game.log.filter((e) => e.type === 'speak' || e.type === 'choose').length === 4, 'every talk step is one event in the log', game.log.map((e) => e.type).join())

const bed = hutLayout(pworld.places.hut).beds[0]
check(bed !== undefined, 'the hut has a bed', JSON.stringify(bed))
game.health.harm(Math.floor(game.health.hp / 2))
const hurt = game.health.hp
game.teleport(bed.x + 1, bed.floor, bed.z)
const hours = game.sleep(0)
check(game.health.hp > hurt && Math.abs(game.clock.hour - 7) < 0.01 && hours > 0, 'sleeping at the hut bed heals her and passes the night to 07:00', `hp ${hurt} -> ${game.health.hp}, ${hours.toFixed(2)} h, hour ${game.clock.hour.toFixed(2)}`)
check(game.bed.place === 'hut' && Math.hypot(game.player.x - bed.x, game.player.z - bed.z) < 0.5, 'she wakes at the bed')

game.save()
const saved = readSave(store)
const raw = JSON.stringify(game.snapshot())
check(JSON.stringify(saved) === raw, 'the saved document is the snapshot of the game', `${raw.length} bytes`)
const again = new PocketGame({ world: { ...pworld, seed: 1 }, ground, rule, clock: new WorldClock(), save: store, bodies, cover: coverAt })
check(JSON.stringify(again.snapshot()) === raw, 'a new game loaded from the save has the same state: party, purse, hp, clock, bed, position, quests')
check(again.party.creatures.size === game.party.creatures.size, `the reloaded party holds ${again.party.creatures.size} creatures`)

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
