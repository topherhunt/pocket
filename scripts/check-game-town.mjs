// The first town and the save policy, headless, over the baked package (design/pocket/systems/v5-client.md §C Towns, Save): the buildings' geometry, the elder's talk, a night at the inn, a Pocket slot from the enchanter, the handler's tending, a blackout waking her at the inn, a save that resumes in the inn, and a save of another world key that is archived with a notice while the game starts fresh.
//
//   node scripts/check-game-town.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { SAVE_KEY, archiveName, localSave, memorySave, openSave, readSave } from '../src/game/play/save.js'
import { TOWN_REACH_M, elderOf, innBed, townOffers, townStations } from '../src/game/play/town.js'
import { WALL, bedLayout, buildingOf, firstTownOf, townGeometry, wallParts, wallBox, doorLocal } from '../src/game/world/buildings.js'
import { BED_REACH_M } from '../src/v2/vitals.js'
import { SLOT_RELIC } from '../src/pocket/items/index.js'
import { give } from '../src/v2/shops/economy.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const throws = (fn) => { try { fn() } catch (e) { return e.message } return null }

const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const pkg = readPackage()
const { world } = pkg
const ground = worldGround(pkg)
const town = firstTownOf(world)

// ---- buildings
const geo = townGeometry(town)
const triangles = geo.index.length / 3
check(town.buildings.length >= 6 && ['inn', 'enchanter', 'handler'].every((t) => town.buildings.some((b) => b.trade === t)), `the first town ${town.id} has ${town.buildings.length} buildings with an inn, an enchanter and a handler`)
check(geo.position.every(Number.isFinite) && geo.normal.every(Number.isFinite) && geo.index.every((i) => i < geo.position.length / 3), 'the town geometry is finite and its indices are in range', `${triangles} triangles`)
check(triangles < 20000, 'the whole town is under 20k triangles in one mesh', `${triangles}`)
let gapBad = 0
for (const b of town.buildings) {
  const dx = doorLocal(b), w = wallBox(b)
  const closed = wallParts(b).filter((q) => q.part !== 'plinth' && q.y0 < WALL.doorH - 0.01 && q.z1 >= w.z1 - 0.01 && q.x0 < dx && q.x1 > dx)
  if (closed.length > 0) gapBad++
}
check(gapBad === 0, 'every building has a door gap: no wall box below the lintel covers the door line')
const inn = buildingOf(town, 'inn')
const beds = bedLayout(inn)
const w = wallBox(inn)
check(beds.length === 2 && beds.every((b) => b.lx - 0.95 >= w.x0 && b.lx + 0.95 <= w.x1 && b.lz >= w.z0 && b.lz <= w.z1) && beds.every((b) => Math.abs(b.floor - inn.y) < 0.1), 'the inn has two beds inside its walls at floor height')

// ---- a game with the town installed
const newGame = (save, seed = 1) => new PocketGame({ world: { ...world, seed }, ground, rule, clock: new WorldClock(), save, bodies, cover: () => 0 })
const stand = (g, x, z) => g.teleport(x, ground.surface(x, z), z)
const store = memorySave()
const game = newGame(store)

// ---- the elder
const elder = elderOf(game)
const stations = townStations(game)
check(stations.length === 6 && stations.every((s) => Number.isFinite(s.x) && Number.isFinite(s.z)), 'the first town has six stations: elder, inn, enchanter, handler, alchemist, trading post')
check(throws(() => game.apply({ type: 'town-talk', id: elder.id })) !== null && game.log.every((e) => e.type !== 'town-talk'), 'the elder cannot be reached from the spawn, and the refused talk is not logged')
stand(game, elder.x + 2, elder.z)
const said = game.apply({ type: 'town-talk', id: elder.id })
check(said.name === elder.name && said.text.length > 20 && game.log.at(-1).type === 'town-talk', `talking to the elder ${elder.name} of ${elder.town} returns words and logs the event`, `${elder.standIn ? '(stand-in) ' : ''}${said.text.slice(0, 70)}`)
check(throws(() => game.apply({ type: 'town-talk', id: 'town0:99' })) !== null, 'talking to a name that is not the elder throws')

// ---- the inn: heal, bed, respawn
const bed = beds[0]
stand(game, bed.x + 1, bed.z)
game.apply({ type: 'hurt', n: 60 })
const hurt = game.health.hp
const creature = [...game.party.creatures.values()][0]
creature.hp = 1
check(game.bed === null && hurt <= 40, 'before the inn she has no bed and is hurt', `hp ${hurt}`)
stand(game, bed.x + BED_REACH_M + 3, bed.z)
check(throws(() => game.apply({ type: 'sleep', bed: innBed(game) })) !== null && game.bed === null, 'sleeping out of the bed\'s reach throws and sets no bed')
stand(game, bed.x + 1, bed.z)
const hours = game.apply({ type: 'sleep', bed: innBed(game) })
check(game.health.hp > hurt && game.health.hp === 100 && creature.hp === creature.maxHp, 'sleeping at the inn heals her and her creatures', `hp ${hurt} -> ${game.health.hp}, creature ${creature.hp}/${creature.maxHp}`)
check(game.bed.place === town.id && game.bed.bed === 0 && Math.hypot(game.player.x - bed.x, game.player.z - bed.z) < 0.05 && Math.abs(game.clock.hour - 7) < 0.01 && hours > 0, 'the bed is set to the inn\'s first and she wakes in it at 07:00', `${JSON.stringify(game.bed)}, ${hours.toFixed(1)} h`)
const afterSleep = readSave(store)
check(afterSleep.bed.place === town.id && afterSleep.pos.x === game.player.x, 'a sleep at the inn saves')

// ---- the enchanter
const ench = townStations(game).find((s) => s.id === 'enchanter')
check(throws(() => game.apply({ type: 'buy-slot' })) !== null && game.party.pocket.slots === 2, 'the enchanter cannot be reached from the inn\'s bed')
stand(game, ench.x, ench.z)
check(throws(() => game.apply({ type: 'buy-slot' }))?.includes('relic') && game.party.pocket.slots === 2, 'with no builder relic she sells no slot')
game.purse = give(game.purse, { [SLOT_RELIC]: 2 })
const offer = townOffers(game)
const coins = game.purse.coins
const slots = game.apply({ type: 'buy-slot' })
check(offer.slot.fee > 0 && slots === 3 && game.party.pocket.slots === 3 && game.purse.coins === coins - offer.slot.fee, 'buying a slot adds one Pocket slot and takes its fee', `${coins} -> ${game.purse.coins} coins, ${slots} slots`)
check(throws(() => game.apply({ type: 'buy-slot' }))?.includes('slot costs') && game.party.pocket.slots === 3, 'a second slot she cannot afford throws and changes nothing', `${game.purse.coins} coins vs ${townOffers(game).slot.fee}`)

// ---- the handler
const hand = townStations(game).find((s) => s.id === 'handler')
creature.hp = 1
stand(game, hand.x, hand.z)
const purse = game.purse.coins
game.apply({ type: 'tend' })
check(creature.hp === creature.maxHp && game.purse.coins === purse - townOffers(game).tend.fee, 'the handler tends her creatures for the fee')

// ---- blackout
game.apply({ type: 'hurt', n: 90 })
creature.hp = 0
stand(game, town.x + 300, town.z)
const far = Math.hypot(game.player.x - bed.x, game.player.z - bed.z)
creature.xp = 7
const levelBefore = creature.level, countBefore = game.party.creatures.size, coinsBefore = game.purse.coins
game.fight.done({ blackout: true, tamed: null, coins: 0 }, { corrupt: false })
check(creature.xp === 0 && creature.level === levelBefore && game.party.creatures.size === countBefore, 'a blackout takes all experience, not levels and not a creature', `L${creature.level}, xp ${creature.xp}, ${game.party.creatures.size} creatures`)
check(game.purse.coins === coinsBefore - Math.floor(coinsBefore / 2), 'a blackout takes half her coins', `${coinsBefore} to ${game.purse.coins}`)
check(far > 100 && Math.hypot(game.player.x - bed.x, game.player.z - bed.z) < 0.05 && game.health.hp === 100 && creature.hp === creature.maxHp, 'a blackout wakes her at the inn\'s bed, healed', `${far.toFixed(0)} m away before`)

// ---- save and load resume in the inn
game.save()
const raw = store.read()
const again = newGame(store)
check(JSON.stringify(again.snapshot()) === raw, 'a new game from the save holds the same state')
check(again.bed.place === town.id && Math.hypot(again.player.x - bed.x, again.player.z - bed.z) < 0.05 && again.party.pocket.slots === 3 && again.purse.coins === game.purse.coins, 'it resumes in the inn with the bought slot and the purse')
check(townOffers(again).slot.relic && townOffers(again).reach.inn === true, 'the resumed game offers the enchanter\'s next slot and the inn is in reach', `reach ${TOWN_REACH_M} m`)

// ---- a save of another world key
const otherStore = memorySave(raw.replace(`"world":"${world.key}"`, '"world":"deadbeef00000000"'))
const opened = openSave(otherStore, world.key)
check(opened.notice !== null && opened.notice.includes('deadbeef00000000') && opened.notice.includes(world.key) && !opened.notice.includes('\n'), 'a save of another world key gives one line of notice naming both keys', opened.notice)
check(otherStore.kept.get(archiveName('deadbeef00000000')) !== undefined && JSON.parse(otherStore.kept.get(archiveName('deadbeef00000000'))).bed.place === town.id && otherStore.read() === null, 'the old save is archived whole under pocket.v5.save.<oldkey> and the main save is cleared')
let fresh = null
const err = throws(() => { fresh = newGame(opened.store) })
check(err === null && fresh.bed === null && fresh.purse.coins === 20 && fresh.party.pocket.slots === 2 && Math.hypot(fresh.player.x - world.places.spawn.x, fresh.player.z - world.places.spawn.z) < 0.01, 'the game boots fresh at the opening, without throwing', err ?? '')
const second = memorySave(raw.replace(`"world":"${world.key}"`, '"world":"deadbeef00000000"'))
second.kept.set(archiveName('deadbeef00000000'), 'earlier')
openSave(second, world.key)
check(second.kept.get(archiveName('deadbeef00000000')) === 'earlier' && second.kept.has(`${archiveName('deadbeef00000000')}.2`), 'an archive already under that name is kept and the new one takes the next name')
check(openSave(store, world.key).notice === null && store.read() === raw, 'a save of this world key is left alone with no notice')
check(throws(() => openSave(memorySave('{"v":1}'), world.key)) !== null && throws(() => openSave(memorySave('not json'), world.key)) !== null, 'a stored save that names no world, or is not JSON, throws')

const storage = new Map()
const ls = localSave({ getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) })
ls.write(raw.replace(`"world":"${world.key}"`, '"world":"cafe"'))
const lo = openSave(ls, world.key)
check(lo.notice !== null && storage.has(`${SAVE_KEY}.cafe`) && !storage.has(SAVE_KEY), 'localSave archives into localStorage under pocket.v5.save.<oldkey> and removes the main key')

console.log(failed === 0 ? '\ncheck-game-town: all ok' : `\ncheck-game-town: ${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
