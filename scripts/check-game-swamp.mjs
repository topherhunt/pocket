// Swamp water and the swim quest (design/pocket/systems/v5-client.md §A water, §C Movement; room-content.md swimquest): the swamp rooms carry shallow wading water and deep channels in their walk tiles, the movement rule wades 0.6 m and refuses 1.5 m until the swim quest is done, and the quest refuses without a tamed Water creature out, outside its room, or before its guardians. The water meshes decode and build.
//
//   node scripts/check-game-swamp.mjs        (WORLD_PKG=<dir> to read a package other than public/world/latest.json)
//
// PocketGame has no 'swimquest' case until the integrator wires it (src/game/play/swim.js header); the quest runs here on a stand-in for the slice of PocketGame it reads.

import { Stock } from '../src/pocket/stock.js'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import THREE from '../src/three-instance.js'
import { readPackage } from './lib/world-package.mjs'
import { NONE, TILE, tileName } from '../src/world/format.js'
import * as rule from '../src/v5/move.js'
import { FORMS } from '../src/pocket/stats.js'
import { Party, STARTER_RESPECT } from '../src/v2/fight/party.js'
import { Progress } from '../src/game/play/progress.js'
import { wildSource } from '../src/game/play/wild-source.js'
import { STARTLE_M } from '../src/pocket/encounter.js'
import { worldGround } from '../src/game/play/adapter.js'
import { PocketGame } from '../src/game/play/game.js'
import { WorldClock } from '../src/clock.js'
import { memorySave } from '../src/game/play/save.js'
import { HABITATS, WATER } from '../src/pocket/habitat.js'
import { makeSwimEvents, swimQuestOf, swimRefusal, waterCreatureOut } from '../src/game/play/swim.js'
import { RADIUS_M, createWater, mountWater, waterGeometry } from '../src/game/world/water.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const throws = (f) => { try { f(); return null } catch (e) { return e.message } }

const pkg = readPackage()
const { world, manifest, tiles, base } = pkg
const swampRooms = new Set(world.graph.rooms.filter((r) => r.biome === 'swamp').map((r) => r.id))

// ---- the walk tiles: depth of the topmost span under each wet swamp column, by water kind
const bands = { shallow: 0, wade: 0, deep: 0 }
const kinds = new Map()
for (const t of tiles.values()) {
  for (let c = 0; c < t.water.length; c++) {
    if (t.water[c] === NONE || !swampRooms.has(t.region[c])) continue
    if (t.waters[t.water[c]].kind === 'sea') continue
    let top = -Infinity
    for (let s = t.start[c]; s < t.start[c + 1]; s++) top = Math.max(top, t.top[s])
    if (top === -Infinity) continue
    const w = t.waters[t.water[c]]
    const d = w.y - top
    kinds.set(w.kind, (kinds.get(w.kind) ?? 0) + 1)
    if (d >= 0.3 && d <= 0.8) bands.wade++
    else if (d > 1) bands.deep++
    else if (d > 0) bands.shallow++
  }
}
check(bands.wade >= 1000, 'swamp rooms have water columns 0.3-0.8 m deep to wade', `${bands.wade} columns`)
check(bands.deep >= 50, 'swamp rooms have channel columns deeper than 1 m', `${bands.deep} columns; kinds ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}`)

// ---- the water meshes of tiles with swamp water
const waterFiles = manifest.tiles.map((t) => tileName(t.i, t.j)).filter((n) => existsSync(resolve(base, `tiles/${n}.water`)))
check(waterFiles.length > 0, 'the package ships .water meshes', `${waterFiles.length} tiles`)
{
  const group = new THREE.Group()
  const view = createWater(group, new THREE.MeshBasicMaterial())
  const name = waterFiles[0]
  const [i, j] = name.slice(1).split('_').map(Number)
  const bytes = new Uint8Array(readFileSync(resolve(base, `tiles/${name}.water`)))
  const g = waterGeometry(bytes)
  check(g.index.count > 0 && g.attributes.position.count > 0 && g.attributes.aLake.array.every((v) => v === 2), 'a .water file decodes to an indexed mesh flagged as still water', `${g.index.count / 3} triangles`)
  view.setTile(i, j, bytes)
  check(view.tiles.size === 1 && view.tris() === g.index.count / 3 && group.children.length === 1, 'setTile adds one mesh to the water group')
  view.dropTile(i, j)
  check(view.tiles.size === 0 && view.group.children.length === 0, 'dropTile removes it')
}
{
  // Standing still, with every load landing between two frames: streaming must not stall at the in-flight cap.
  const [i, j] = waterFiles[0].slice(1).split('_').map(Number)
  const head = { x: (i + 0.5) * TILE, z: (j + 0.5) * TILE }
  const within = (n) => { const [a, b] = n.slice(1).split('_').map(Number); return a >= Math.floor((head.x - RADIUS_M) / TILE) && a <= Math.floor((head.x + RADIUS_M) / TILE) && b >= Math.floor((head.z - RADIUS_M) / TILE) && b <= Math.floor((head.z + RADIUS_M) / TILE) }
  const want = waterFiles.filter(within).length
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url) => { const b = readFileSync(url); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) } }
  const water = mountWater({ source: { base: `${base}/`, manifest }, group: new THREE.Group(), material: new THREE.MeshBasicMaterial() })
  for (let f = 0; f < 4 * want + 8; f++) { water.update(head); await new Promise((r) => setTimeout(r, 0)) }
  globalThis.fetch = realFetch
  check(want > 4 && water.tiles.size === want, 'standing still, every .water tile within reach streams in', `${water.tiles.size} of ${want}`)
}

// ---- the movement rule and the quest, on a game over the ground
const ground = worldGround({ world, manifest, tiles })
const events = makeSwimEvents()
// The slice of PocketGame the swim rule reads (world, ground, player, party, progress, log, hop, apply, teleport, snapshot), over the real Party, Progress, ground and movement rule. A baked slice has no town for PocketHost, so the whole PocketGame is not built here; the integrator's #run routes 'swimquest' the same way apply does below.
const newGame = () => {
  const game = {
    world, ground, party: new Party(), progress: new Progress(), log: [], player: { x: 0, y: 0, z: 0, yaw: 0 },
    apply(ev) { const r = events[ev.type](game, ev); game.log.push(ev); return r },
    hop: (from, to) => rule.hop(from, to, game.progress.ctx),
    teleport(x, y, z) { Object.assign(game.player, { x, y, z }) },
    snapshot: () => game.progress.save(),
  }
  game.party.syncSlots(6)
  return game
}
const { room, after } = swimQuestOf(world)
check(swampRooms.has(room), 'the swimquest point is in a swamp room', `room ${room}, after ${after} guardians`)
// The quest is the whole room (swim.js), so she stands at any dry standable column of it.
const home = (() => {
  const [x0, z0, x1, z1] = ground.bounds(room), at = ground.standable(room)
  for (let x = Math.ceil(x0); x <= x1; x += 2) for (let z = Math.ceil(z0); z <= z1; z += 2) { const y = at(x, z); if (y !== null) return { x, y, z } }
  throw new Error(`check-game-swamp: swimquest room ${room} has no standable column`)
})()

// Morrowmaw sleeps where only a swimmer can wake it: a resting creature notices at STARTLE_M, and every column within POOL_CLEAR_M of the lair is too deep to wade.
const POOL_CLEAR_M = STARTLE_M + 1.5
{
  const source = wildSource({ world, ground, woken: () => false, stock: new Stock() })
  const lair = source.lairs().find((l) => l.form === 'Morrowmaw')
  const deep = ground.swimOnly(lair.room)
  let shallow = 0
  for (let x = -POOL_CLEAR_M; x <= POOL_CLEAR_M; x++) for (let z = -POOL_CLEAR_M; z <= POOL_CLEAR_M; z++) if (Math.hypot(x, z) <= POOL_CLEAR_M && deep(lair.x + x, lair.z + z) === null) shallow++
  check(shallow === 0, `Morrowmaw L${lair.level} sleeps ${POOL_CLEAR_M} m or more out in room ${lair.room}'s deep water`, `${shallow} columns inside that reach are wadeable, at ${lair.x}, ${lair.z}`)
}

const DRY = { top: 0 }
const WADE = { top: 0, water: 0.6 }
const DEEP = { top: 0, water: 1.5 }
const without = (game) => { for (const id of [...game.party.pocket.walking]) game.party.pocket.recall(id) }
const form = (pred) => Object.values(FORMS).find((f) => f.tier === 'H' && f.stage === 0 && pred(f)).form
const isWater = (f) => f.elements.includes('Water')
const FIT = { water: form(isWater), dry: form((f) => !isWater(f)) }

{
  const game = newGame()
  check(game.hop(DRY, WADE).ok === true, 'wading 0.6 m is allowed before the swim quest', JSON.stringify(game.hop(DRY, WADE)))
  check(game.hop(DRY, DEEP).ok === false && game.hop(DRY, DEEP).why === 'water', '1.5 m of water is refused before the swim quest', JSON.stringify(game.hop(DRY, DEEP)))
  game.teleport(home.x, home.y, home.z)
  without(game)
  check(!waterCreatureOut(game) && swimRefusal(game) === 'creature', 'with no creature out the quest refuses for want of one', String(swimRefusal(game)))
  game.party.add(FIT.dry, 5, STARTER_RESPECT)
  check(!waterCreatureOut(game) && /refused \(creature\)/.test(throws(() => game.apply({ type: 'swimquest' }))), 'a non-Water creature out does not open the quest', FIT.dry)
  game.party.add(FIT.water, 5, STARTER_RESPECT)
  check(waterCreatureOut(game), 'a tamed Water creature out is seen', FIT.water)
  check(/refused \(guardians\)/.test(throws(() => game.apply({ type: 'swimquest' }))), `with the Water creature out but fewer than ${after} guardians beaten the quest refuses`)
  for (let g = 1; g < after; g++) game.progress.guardians.add(g)
  check(/refused \(guardians\)/.test(throws(() => game.apply({ type: 'swimquest' }))), `${after - 1} guardians beaten is still short`)
  game.progress.guardians.add(after)
  game.teleport(world.places.spawn.x, world.places.spawn.y, world.places.spawn.z)
  check(swimRefusal(game) === 'room' && /refused \(room\)/.test(throws(() => game.apply({ type: 'swimquest' }))), 'away from the swimquest room the quest refuses', String(swimRefusal(game)))
  check(game.log.every((e) => e.type !== 'swimquest') && !game.progress.unlocks.swim, 'refused quests are neither logged nor granted')
  game.teleport(home.x, home.y, home.z)
  check(swimRefusal(game) === null, 'in the room, with a Water creature out and the guardians beaten, nothing refuses')
  game.apply({ type: 'swimquest' })
  check(game.progress.unlocks.swim === true && game.log.filter((e) => e.type === 'swimquest').length === 1, 'the quest grants swim as one logged event')
  check(game.hop(DRY, DEEP).ok === true, '1.5 m of water is allowed after the swim quest', JSON.stringify(game.hop(DRY, DEEP)))
  check(game.snapshot().unlocks.swim === true, 'swim is in the save')
  check(/refused \(done\)/.test(throws(() => game.apply({ type: 'swimquest' }))), 'the quest is done once')
}

console.log(failed === 0 ? '\ncheck-game-swamp: PASS' : `\ncheck-game-swamp: ${failed} FAIL`)
// Water-ground families live in the water, in any biome with fresh water, and a swimmer fights a player who stays on the bank.
{
  const swimmer = (family) => HABITATS[family].ground.every((g) => WATER.includes(g))
  const wets = (family) => HABITATS[family].ground.some((g) => WATER.includes(g))
  const source = wildSource({ world, ground, woken: () => false, stock: new Stock() })
  const wet = []
  for (const r of world.graph.rooms) {
    const [x0, z0, x1, z1] = ground.bounds(r.id), water = ground.water(r.id)
    for (let day = 0; day < 4; day++) for (let i = Math.floor(x0 / source.cell); i * source.cell <= x1; i++) for (let j = Math.floor(z0 / source.cell); j * source.cell <= z1; j++) for (const g of source.groups(i, j, { day, hour: 12 })) if (!g.lair && water(g.x, g.z).depth >= 0.15) wet.push({ g, room: r.id, day })
  }
  const inPools = wet.filter(({ g }) => swimmer(g.family))
  check(inPools.length > 0, 'wild groups of all-water families stand in fresh water', `${inPools.length} of ${wet.length} wet groups, in rooms ${[...new Set(inPools.map((w) => w.room))].join(',')}`)
  check(wet.every(({ g }) => wets(g.family)), 'no land family stands in water', [...new Set(wet.filter(({ g }) => !wets(g.family)).map(({ g }) => g.family))].join(','))
  const bank = (w) => {
    const at = ground.standable(w.room)
    for (const r of [4, 6, 8, 10]) for (let a = 0; a < 16; a++) {
      const x = w.g.x + r * Math.cos((a * Math.PI) / 8), z = w.g.z + r * Math.sin((a * Math.PI) / 8), y = at(x, z)
      if (y !== null) return { x, y, z }
    }
    return null
  }
  const shore = inPools.map((w) => ({ w, at: bank(w) })).filter((q) => q.at !== null)
  let fought = null
  for (const { w, at } of shore.slice(0, 12)) {
    const game = new PocketGame({ world, ground, rule, clock: new WorldClock(), save: memorySave(), bodies: JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms, cover: () => 0 })
    game.clock.day = w.day
    game.teleport(at.x, at.y, at.z)
    for (let t = 0; t < 900 && !game.fight.on; t++) game.update(0.1)
    if (game.fight.on) { fought = { family: w.g.family, at, standable: ground.standable(w.room)(game.player.x, game.player.z) }; break }
  }
  check(fought !== null && fought.standable !== null, 'a swimmer brings on a fight with a player standing on the bank', fought === null ? `${shore.length} banks tried` : `${fought.family} at ${fought.at.x.toFixed(0)}, ${fought.at.z.toFixed(0)}`)
}

process.exit(failed === 0 ? 0 : 1)
