// Trainers and chests in the rooms, headless over the baked package (design/pocket/systems/trainers.md, economy.md).
//
//   node scripts/check-game-trainers.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { siteTiles, worldGround } from '../src/game/play/adapter.js'
import { REGROW_HOURS } from '../src/game/play/shop.js'
import { chestsOf, openingRoad, waysOf } from '../src/game/play/sites.js'
import { CAST, HONOUR, NOTICE_M, WALK_OFF_M } from '../src/game/play/trainers.js'
import { PEOPLES } from '../src/game/play/trainer-peoples.js'
import { rollOf } from '../src/pocket/stock.js'
import { timeOf } from '../src/pocket/wild-world.js'
import { WEIGHTS, standing } from '../src/pocket/trust.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const refused = (fn, re) => { try { fn() } catch (e) { return re.test(e.message) } return false }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const pkg = readPackage()
const { world, cover } = pkg
const ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const newGame = (save = memory()) => new PocketGame({ world, ground, rule, clock: new WorldClock(), save, bodies, cover: (x, z) => rasterAt(cover, x, z) / 255, corrupt })
const stand = (g, x, z) => g.teleport(x, ground.surface(x, z), z)
const near = (g, t, m = 3) => stand(g, t.x + m, t.z)
const trust = (g) => { const town = world.places.towns[0], id = g.host.trustId.get(town.id); return standing(g.host.log, id, g.host.minute, g.host.net) }
const shame = (g, n) => { for (let k = 0; k < n; k++) g.host.publicAct('flee', 'trainer', g.player.x, g.player.z) }
const say = (g, id, option) => g.apply({ type: 'trainer-choose', id, option })

const disk0 = memory()
const dayHour = (g) => { const { day, hour } = timeOf(g.clock); return [day, hour] }
const game = newGame()
const { roster } = game.trainers
const room = (t) => world.content.rooms[t.room]
const count = (role) => roster.filter((t) => t.role === role).length

// ---- streaming: a browser holds only the tiles near her, and the roster must not read the rest
const sited = new Set(siteTiles(world, pkg.manifest).map((t) => `t${t.i}_${t.j}`))
const farRoom = roster.map((t) => t.room).find((r) => ground.tilesOf(r).some((t) => !sited.has(`t${t.i}_${t.j}`)))
const nearTiles = new Map(pkg.tiles)
for (const t of ground.tilesOf(farRoom)) if (!sited.has(`t${t.i}_${t.j}`)) nearTiles.delete(`t${t.i}_${t.j}`)
const partGround = worldGround({ ...pkg, tiles: nearTiles }), streamed = new PocketGame({ world, ground: partGround, rule, clock: new WorldClock(), save: memory(), bodies, cover: (x, z) => rasterAt(cover, x, z) / 255, corrupt })
check(!refused(() => streamed.trainers.roster, /not loaded/), 'a room whose tiles have not streamed in does not throw')
check(streamed.trainers.roster.length > 0 && !streamed.trainers.roster.some((t) => t.room === farRoom), 'and it stands nobody until they are')
for (const [k, v] of pkg.tiles) nearTiles.set(k, v)
check(JSON.stringify(streamed.trainers.roster.map((t) => t.id).sort()) === JSON.stringify(roster.map((t) => t.id).sort()), 'its trainers stand as soon as its tiles are in, in the same quarter hour')

// ---- the roster
const ROLES = ['challenger', 'needy', 'chatter', 'wanderer', 'pro']
check(ROLES.every((r) => game.trainers.cast.some((t) => t.role === r)), 'every role is in the cast', ROLES.map((r) => `${r} ${game.trainers.cast.filter((t) => t.role === r).length}`).join(', '))
check(roster.every((t) => !room(t).corrupt), 'no trainer stands in a corrupted room')
check(roster.every((t) => t.level > room(t).level.lo), 'every trainer stands above the baseline of their room')
check(roster.every((t) => t.party[0].level === t.level && t.party.slice(1).every((p) => (p.reserve === true) === (PEOPLES[t.people].walks !== 'all'))), 'one creature leads and the rest wait in reserve, or walk beside it among those who never seal')
const { wreckRoom, townRoom } = world.content.opening, road = openingRoad(world)
const opening = (t) => t.room === wreckRoom || t.room === townRoom
const roadM = (t) => Math.min(...road.map((p) => Math.hypot(p.x - t.x, p.z - t.z)))
const roadSpan = Math.hypot(road[0].x - road.at(-1).x, road[0].z - road.at(-1).z)
check(roadSpan > 100 && road.some((p) => ground.roomAt(p.x, p.z) === wreckRoom) && road.some((p) => ground.roomAt(p.x, p.z) === townRoom), 'the opening road runs from the wreck room into the town room', `${Math.round(roadSpan)} m`)
check(game.trainers.cast.filter((t) => t.room === wreckRoom || t.room === townRoom).every((t, k, all) => all.length >= 2 * CAST[0]), 'the opening pair hold the normal number of trainers')
check(game.trainers.cast.some((t) => opening(t) && t.role === 'challenger'), 'challengers stand in the opening rooms')
check(roster.filter(opening).length > 8, 'and they stand somewhere', `${roster.filter(opening).length} of the pair's cast`)
check(roster.filter(opening).every((t) => roadM(t) > NOTICE_M), 'none near enough the road from the wreck to the first town to call out', `nearest ${Math.round(Math.min(...roster.filter(opening).map(roadM)))} m`)
const posted = roster.filter((t) => t.gate)
check(posted.length >= 5 && posted.every((t) => t.role === 'challenger' && t.level >= room(t).level.lo + 0.6 * (room(t).level.hi - room(t).level.lo)), 'planned road gates stand high in their rooms', `${posted.length}`)
check(roster.filter((t) => t.role === 'pro').every((t) => t.party.length >= 4), 'a pro keeps at least four creatures')
check(JSON.stringify(newGame().trainers.roster) === JSON.stringify(roster), 'the roster is a pure function of the world and the hour')
const castOf = (id, list = roster) => list.filter((t) => t.room === id)
const fullRooms = world.content.rooms.filter((r) => !r.corrupt)
const castSizes = fullRooms.map((r) => game.trainers.cast.filter((t) => t.room === r.id).length)
check(castSizes.every((n) => n >= CAST[0] && n <= CAST[1]), `every clean room keeps ${CAST[0]}-${CAST[1]} trainers`, `${Math.min(...castSizes)}-${Math.max(...castSizes)}`)
const onRoads = fullRooms.flatMap((r) => { const ways = waysOf(world, r.id); return castOf(r.id).map((t) => ways.some((p) => Math.hypot(p.x - t.x, p.z - t.z) < 16)) })
check(onRoads.filter(Boolean).length / onRoads.length >= 0.75, 'most trainers bar a road', `${onRoads.filter(Boolean).length} of ${onRoads.length}`)
const doorNodes = (id) => world.walk.nodes.filter((n) => n.room === id && n.kind === 'door')
const gated = fullRooms.flatMap((r) => doorNodes(r.id).map((d) => castOf(r.id).some((t) => Math.hypot(d.x - t.x, d.z - t.z) <= NOTICE_M)))
check(gated.filter(Boolean).length / gated.length >= 0.4, 'many doors have a challenger or trainer just inside', `${gated.filter(Boolean).length} of ${gated.length}`)

// ---- each roll draws them anew, from what the stock has left
const rolled = newGame(), HOURS = rolled.clock
const roomT = fullRooms.find((r) => game.trainers.cast.filter((t) => t.room === r.id && t.holds === null).length >= 8).id
const slot = (t) => `${Math.round(t.x)},${Math.round(t.z)}`
const before0 = castOf(roomT, rolled.trainers.roster)
const nextRoll = (g) => { const start = rollOf(world.seed, roomT, ...dayHour(g)); while (rollOf(world.seed, roomT, ...dayHour(g)) === start) { g.clock.elapsed += 0.25; g.clock.seconds += 37.5 } }
nextRoll(rolled)
const after0 = castOf(roomT, rolled.trainers.roster)
check(after0.filter((t) => before0.some((q) => slot(q) === slot(t))).length * 2 < after0.length, 'at the next dusk or dawn most trainers stand somewhere else')
check(after0.some((t) => { const q = before0.find((p) => p.n === t.n); return q !== undefined && q.party[0].form + q.level !== t.party[0].form + t.level }) || after0.every((t) => !before0.some((p) => p.n === t.n)), 'and their parties are drawn anew')
const clearer = newGame(), free0 = castOf(roomT, clearer.trainers.roster).filter((t) => t.holds === null)
for (const t of free0) clearer.trainers.fightDone({ winner: 'players', fled: false, tamed: null, blackout: false }, clearer.trainers.encounter(t))
const counts = []
for (let k = 0; k < 3; k++) { nextRoll(clearer); counts.push(castOf(roomT, clearer.trainers.roster).filter((t) => t.holds === null).length) }
check(counts[0] < free0.length / 2 && counts[0] > 0 && counts[1] >= counts[0] && counts[2] >= counts[1] && counts[2] < free0.length, 'a cleared room comes back a quarter a roll', `${free0.length} beaten, then ${counts}`)
const spare = newGame(disk0), keptDown = castOf(roomT, spare.trainers.roster).find((t) => t.holds === null)
spare.trainers.fightDone({ winner: 'players', fled: false, tamed: null, blackout: false }, spare.trainers.encounter(keptDown))
spare.save()
check(castOf(roomT, newGame(disk0).trainers.roster).some((t) => t.n === keptDown.n && newGame(disk0).trainers.down(t)), 'who was beaten this roll survives a save')

// ---- a challenge refused is known everywhere
// Rooms are dense: the test needs a challenger alone within call of every spot it stands on.
const aloneAt = (t, m) => !roster.some((o) => o !== t && o.role === 'challenger' && Math.hypot(o.x - t.x - m, o.z - t.z) <= NOTICE_M + 2)
const challenger = roster.find((t) => t.people === 'humans' && t.role === 'challenger' && t.holds === null && ground.roomAt(t.x + NOTICE_M + 1, t.z) === t.room && ground.roomAt(t.x + WALK_OFF_M + 1, t.z) === t.room && [NOTICE_M + 1, NOTICE_M - 1, 3].every((m) => aloneAt(t, m)))
const chall = newGame()
near(chall, challenger, NOTICE_M + 1)
check(chall.trainers.due() === null, 'a challenger does not call from past notice reach')
near(chall, challenger, NOTICE_M - 1)
check(chall.trainers.due() === challenger.id, 'they call her out within it')
const before = trust(chall)
const hailed = chall.apply({ type: 'trainer-hail', id: challenger.id })
check(hailed.forced === true && hailed.options.map((o) => o.id).join() === 'accept,refuse', 'a challenge must be answered: accept or refuse, no leaving')
say(chall, challenger.id, 'refuse')
check(trust(chall) < before, 'refusing a challenge lowers her standing at once', `${before} to ${trust(chall)}`)
check(chall.trainers.due() === null, 'and they do not call again straight away')

const walked = newGame()
near(walked, challenger, NOTICE_M - 1)
walked.apply({ type: 'trainer-hail', id: challenger.id })
const mid = trust(walked)
near(walked, challenger, WALK_OFF_M + 1)
walked.trainers.update()
check(walked.trainers.challenged === null && trust(walked) < mid, 'walking off from a challenge refuses it')

// ---- a chat or a pro can be declined for free; a wanderer will not fight
const pro = roster.find((t) => t.role === 'pro')
const quiet = newGame()
near(quiet, pro)
const quietBefore = trust(quiet)
const hint = quiet.apply({ type: 'trainer-talk', id: pro.id })
check(hint.text.includes(pro.party[0].form) && hint.options.some((o) => o.id === 'fight'), 'a pro hints at their team and offers the fight')
check(trust(quiet) === quietBefore, 'leaving a pro costs her nothing')
const wanderer = roster.find((t) => t.role === 'wanderer' && t.asks !== null)
near(quiet, wanderer)
check(refused(() => say(quiet, wanderer.id, 'fight'), /will not fight/), 'a wanderer will not fight')

// ---- advice: same words, unseen result
const asker = roster.find((t) => t.asks !== null)
const wrongOf = asker.asks.options.find((e) => e !== asker.asks.good)
const right = newGame(), wrong = newGame(), blank = newGame()
for (const g of [right, wrong, blank]) near(g, asker)
const asked = right.apply({ type: 'trainer-talk', id: asker.id })
check(asked.text.includes(asker.asks.form) && asked.options.length === 4, 'they ask how to beat a creature: three elements and no idea', asked.text)
const base = trust(right)
const good = say(right, asker.id, `answer:${asker.asks.good}`), bad = say(wrong, asker.id, `answer:${wrongOf}`)
say(blank, asker.id, 'answer:none')
check(good.text === bad.text, 'the reply does not say whether the advice was right', good.text)
check(trust(right) > base, 'good advice raises her standing', `${base} to ${trust(right)}`)
check(trust(wrong) < base, 'bad advice lowers it', `${base} to ${trust(wrong)}`)
check(trust(blank) === base, 'no idea changes nothing')
check(refused(() => say(right, asker.id, `answer:${asker.asks.good}`), /asked her nothing/), 'they ask once')

// ---- a recipe told is known
const teacher = roster.find((t) => t.teaches !== null)
const pupil = newGame()
near(pupil, teacher)
if (teacher.asks !== null) { pupil.apply({ type: 'trainer-talk', id: teacher.id }); say(pupil, teacher.id, 'answer:none') }
const offered = pupil.trainers.panel(teacher)
check(offered.options.some((o) => o.id === 'recipe') && !pupil.trade.known.has(teacher.teaches), 'a trainer can offer a recipe she does not know')
const told = say(pupil, teacher.id, 'recipe')
check(pupil.trade.known.has(teacher.teaches) && told.text.includes('Mix'), 'telling it adds it to what she knows', told.text)

// ---- the fight: reserves one at a time, half coin on a loss, spoils once
const enc = game.trainers.encounter(challenger)
check(enc.pack.filter((p) => p.reserve !== true).length === 1 && enc.pack.length === challenger.party.length, 'a trainer fight sends one creature out at a time')
const flee = newGame(), fleeFrom = trust(flee)
flee.trainers.fightDone({ winner: 'wild', fled: true, tamed: null, blackout: false }, flee.trainers.encounter(challenger))
check(trust(flee) < fleeFrom, 'fleeing a trainer lowers her standing')
const winner = newGame(), had = winner.purse
winner.trainers.fightDone({ winner: 'players', fled: false, tamed: null, blackout: false }, winner.trainers.encounter(challenger))
check(winner.purse !== had && winner.trainers.down(challenger), 'beating a trainer pays spoils and marks them beaten')
near(winner, challenger)
check(winner.trainers.due() === null, 'a beaten challenger does not call again')

// ---- saved
const disk = memory(), saver = newGame(disk)
saver.trainers.beaten.set(3, 7)
saver.trainers.asked.add(4)
saver.trainers.told.add(5)
saver.save()
const back = newGame(disk).trainers
check(back.beaten.get(3) === 7 && back.asked.has(4) && back.told.has(5), 'beaten, asked and told survive a save')

// ---- chests
const chests = chestsOf(world)
const loot = world.content.rooms.reduce((n, r) => n + r.pois.filter((p) => p.kind === 'loot').length, 0)
check(chests.length > loot * 0.8 && chests.length <= loot, 'nearly every loot point of a room holds a chest', `${chests.length} of ${loot}`)
const hunter = newGame(), box = chests[0]
stand(hunter, box.x, box.z)
const found = hunter.trade.spots(box.x, box.z, 1).find((s) => s.kind === 'chest')
check(found !== undefined && Object.keys(found.items).length > 0, 'a chest holds loot where it stands')
const purse = JSON.stringify(hunter.purse)
hunter.apply({ type: 'forage', key: found.key })
check(JSON.stringify(hunter.purse) !== purse, 'opening it pays')
check(hunter.trade.spots(box.x, box.z, 1).every((s) => s.kind !== 'chest'), 'and it is gone')
const backAt = hunter.trade.picked.get(found.key.join())
check(backAt - hunter.clock.elapsed >= REGROW_HOURS[0] && backAt - hunter.clock.elapsed <= REGROW_HOURS[1], `it refills ${REGROW_HOURS[0]}-${REGROW_HOURS[1]} hours on`, `${(backAt - hunter.clock.elapsed).toFixed(0)} h`)

// ---- trainers at the doors
const doors = newGame(), gates = doors.guardians.roster
const kept = gates.filter((g) => g.keeper !== null), plainWild = gates.filter((g) => g.keeper === null && !g.corrupt)
check(kept.length * 2 > gates.length, 'more than half the fight gates are trainers', `${kept.length} of ${gates.length}`)
check(plainWild.length > 0, 'some doors stay wild', `${plainWild.map((g) => g.id)}`)
check(gates.filter((g) => g.corrupt).every((g) => g.keeper === null), 'a corrupted door keeps its creature')
check(kept.every((g) => g.keeper.party.length >= 4 && g.keeper.party.length <= 6), 'a keeper has a guaranteed 4-6 creatures', `${[...new Set(kept.map((g) => g.keeper.party.length))]}`)
check(kept.every((g) => g.keeper.potions >= 1), 'every keeper carries potions')
check(kept.every((g) => { const e = doors.guardians.encounter(g.id); return e.pack.length + (e.reserve ?? []).length === g.keeper.party.length || e.pack.length === g.keeper.party.length }), 'the fight holds the whole party')
const door = [...kept].sort((a, b) => a.level - b.level)[0]
stand(doors, door.x, door.z)
const gateEnc = doors.guardians.encounter(door.id)
check(gateEnc.gate === true && gateEnc.potions === door.keeper.potions, 'the door fight is sharp and stocked')
const gatePurse = JSON.stringify(doors.purse)
doors.guardians.fightDone({ winner: 'wild', fled: false, blackout: true, tamed: null }, gateEnc)
check(!doors.guardians.beaten(door.id) && JSON.stringify(doors.purse) === gatePurse, 'a lost door fight pays nothing and stays shut')
doors.guardians.fightDone({ winner: 'players', fled: false, blackout: false, tamed: null }, gateEnc)
check(doors.guardians.beaten(door.id) && JSON.stringify(doors.purse) !== gatePurse, 'a won door fight opens it and pays spoils')

// ---- trainers who hold what a lock wants
const holders = roster.filter((t) => t.holds !== null)
check(holders.length === world.content.locks.filter((l) => l.kind !== 'ability' && l.kind !== 'guardian' && !world.content.rooms[l.key].corrupt).length, 'every clean key room has a holder', `${holders.length}`)
check(holders.every((t) => t.role === 'challenger'), 'a holder calls you out')

// ---- spent: with every creature down she goes home poorer, whoever is still standing
const ruined = newGame(), foe = roster.find((t) => t.role === 'challenger' && t.level >= 20)
ruined.purse = { ...ruined.purse, coins: 100 }
const lead = [...ruined.party.creatures.values()][0]
lead.xp = 40
near(ruined, foe)
ruined.fight.begin(ruined.trainers.encounter(foe), ruined.player)
for (const c of ruined.fight.session.fight.creatures.values()) if (c.owner === 'you') c.hp = 1
ruined.fight.session.playerHp = 1000
let result = null
for (let k = 0; k < 2000 && ruined.fight.on; k++) {
  const s = ruined.fight.session
  if (s.mode === 'over') { result = s.result; ruined.press('done'); break }
  const offer = s.view().buttons.filter((b) => b.enabled).map((b) => b.id)
  const press = ['brace', 'hold'].find((id) => offer.includes(id))
  if (press !== undefined) ruined.press(press)
  else ruined.fight.update(0.1, { x: ruined.player.x, z: ruined.player.z, headY: 1.6, standY: 0 })
}
const { spawn } = world.places
check(result !== null && result.blackout === true, 'a party spent to the last creature is a blackout, not a walk home', JSON.stringify(result))
check(ruined.purse.coins === 50, 'it costs half her money', `${ruined.purse.coins}`)
check(lead.xp === 0, 'and the XP she had banked', `${lead.xp}`)
check(Math.hypot(ruined.player.x - spawn.x, ruined.player.z - spawn.z) < 1 && lead.hp === lead.maxHp, 'and she wakes at her last bed, healed')

// ---- nothing to fight with: a hurt creature still comes out, a fainted six is a blackout as the fight opens
const limping = newGame()
limping.purse = { ...limping.purse, coins: 100 }
const limper = [...limping.party.creatures.values()][0]
limper.hp = 1
near(limping, foe)
limping.party.rewalk()
limping.fight.begin(limping.trainers.encounter(foe), limping.player)
check(limping.fight.session.mode !== 'over' && limping.fight.session.view().buttons.length > 0, 'a creature on 1 HP still comes out', limping.fight.session.mode)

const fainted = newGame()
fainted.purse = { ...fainted.purse, coins: 100 }
const down = [...fainted.party.creatures.values()][0]
down.hp = 0
fainted.party.rewalk()
near(fainted, foe)
fainted.fight.begin(fainted.trainers.encounter(foe), fainted.player)
check(fainted.fight.session.mode === 'over' && fainted.fight.session.result.blackout === true, 'a party of nothing but fainted creatures blacks out as the fight opens', JSON.stringify(fainted.fight.session.result))
fainted.press('done')
check(fainted.purse.coins === 50 && down.hp === down.maxHp, 'and pays the full price: half her money, and home healed', `${fainted.purse.coins}`)

// ---- honour: refusing costs it; under 50 their reach doubles; under 25 they force the fight and she cannot get away
const proud = newGame(), caller = roster.find((t) => t.role === 'challenger' && t.holds === null && !t.gate && ground.roomAt(t.x + NOTICE_M + 1, t.z) === t.room && ground.roomAt(t.x + 2 * NOTICE_M - 1, t.z) === t.room && !roster.some((o) => o !== t && o.role === 'challenger' && o.room === t.room && Math.hypot(o.x - t.x - 2 * NOTICE_M + 1, o.z - t.z) <= 2 * NOTICE_M + 2))
check(proud.trainers.honour('humans') === 50, 'her honour with the trainers\' people starts at 50')
near(proud, caller, NOTICE_M - 1)
proud.apply({ type: 'trainer-hail', id: caller.id })
say(proud, caller.id, 'refuse')
check(proud.trainers.honour('humans') === 50 + WEIGHTS.flee.humans, 'a refusal costs honour', `${proud.trainers.honour('humans')}`)
check(proud.trainers.reach('humans') === 2 * NOTICE_M, 'one refusal already doubles their reach')
check(!proud.trainers.cornered('humans'), 'but one refusal does not corner her')
const dim = newGame()
near(dim, caller, 2 * NOTICE_M - 1)
check(dim.trainers.due() === null, `at ${HONOUR.watched} and up a challenger does not call from past ${NOTICE_M} m`)
shame(dim, 1)
check(dim.trainers.due() === caller.id, `below ${HONOUR.watched} they call from twice as far`)
check(dim.trainers.reach('humans') === 2 * NOTICE_M, 'their reach is double')
const low = newGame()
near(low, caller, NOTICE_M - 1)
shame(low, 2)
check(low.trainers.honour('humans') < HONOUR.cornered, 'a second refusal takes her under the cornered line', `${low.trainers.honour('humans')}`)
const forced = low.apply({ type: 'trainer-hail', id: caller.id })
check(low.fight.on && forced.options.length === 0, `below ${HONOUR.cornered} the hail is the fight: nothing to refuse`)
const fleeBtn = low.fight.session.view().buttons.find((b) => b.id === 'flee')
check(fleeBtn !== undefined && fleeBtn.enabled === false, 'and the Flee button is shut', JSON.stringify(fleeBtn))
const mended = newGame()
shame(mended, 1)
near(mended, caller, NOTICE_M - 1)
const lowName = mended.trainers.honour('humans')
for (let k = 0; k < 40; k++) mended.host.publicAct('duel', null, caller.x, caller.z)
check(mended.trainers.honour('humans') === 50 && lowName < 50, 'beating challengers mends her name to where it started and no further', `${lowName} to ${mended.trainers.honour('humans')}`)

// ---- a trainer in trouble: their creatures fight beside hers, once, for spoils and honour
const needy = roster.find((t) => t.role === 'needy')
check(needy !== undefined, 'a trainer in trouble stands somewhere')
const helper = newGame()
for (const c of helper.party.creatures.values()) { c.level = needy.level + 30; c.maxHp = c.hp = 9999; c.might = 9999 }
near(helper, needy)
const plea = helper.apply({ type: 'trainer-talk', id: needy.id })
check(plea.options.some((o) => o.id === 'help') && !plea.options.some((o) => o.id === 'fight'), 'they ask for help, not a fight', plea.text)
check(refused(() => say(helper, needy.id, 'fight'), /will not fight/), 'and will not be fought')
say(helper, needy.id, 'help')
const s0 = helper.fight.session.fight
const allies = [...s0.creatures.values()].filter((c) => c.side === 'A' && c.owner === null)
check(allies.length === needy.party.length && allies.every((c) => c.out), 'their creatures stand out beside hers', `${allies.length}`)
check([...s0.creatures.values()].filter((c) => c.side === 'wild' && c.out).length === needy.party.length + 1, 'against one more than they keep')
let actedAlly = false, ended = false
for (let k = 0; k < 400 && helper.fight.on; k++) {
  const s = helper.fight.session
  actedAlly ||= s.fight.log.some((e) => allies.some((a) => a.id === e.id) && (e.type === 'hit' || e.type === 'hold' || e.type === 'effect'))
  if (s.mode === 'over') { ended = s.result.winner === 'players'; helper.press('done'); break }
  const b = s.view().buttons.filter((q) => q.enabled)
  const go = b.find((q) => q.id.startsWith('move:') || q.id.startsWith('m:')) ?? b.find((q) => q.id === 'hold') ?? b.find((q) => q.id === 'brace') ?? b[0]
  if (go !== undefined) helper.press(go.id)
  else helper.fight.update(0.1, { x: helper.player.x, z: helper.player.z, headY: 1.6, standY: 0 })
}
check(actedAlly, 'the allies act on their own')
check(ended, 'and together they win')
check(helper.trainers.honour('humans') === 50 + WEIGHTS.aid.humans, 'helping earns honour', `${helper.trainers.honour('humans')}`)
near(helper, needy)
check(helper.apply({ type: 'trainer-talk', id: needy.id }).options.every((o) => o.id !== 'help'), 'and they need it once')
check(refused(() => say(helper, needy.id, 'help'), /needs no help/), 'the event refuses a second helping')

// ---- the other peoples: on their own ground, keeping their creatures their own way
const calm = (g) => { g.fight.session = null; g.fight.enc = null }
const { cast } = game.trainers
const settled = new Map(world.places.settlements.filter((s) => s.people in PEOPLES).map((s) => [s.room, s.people]))
const foreign = cast.filter((t) => t.people !== 'humans')
const beside = (r, people) => world.graph.edges.some((e) => { const o = e.a === r ? e.b : e.b === r ? e.a : null; return o !== null && settled.get(o) === people && world.graph.rooms[o].biome === world.graph.rooms[r].biome })
check(foreign.length > 0 && foreign.every((t) => settled.get(t.room) === t.people || beside(t.room, t.people)), 'nonhuman trainers walk only settlement rooms of their people and same-biome neighbours', `${foreign.length} of ${cast.length}`)
check([...settled.values()].every((p) => foreign.some((t) => t.people === p)), 'every people with a settlement has trainers', [...new Set(foreign.map((t) => t.people))].join(', '))
const callRate = (list) => list.filter((t) => t.role === 'challenger').length / list.length
check(callRate(foreign) > callRate(cast.filter((t) => t.people === 'humans')), 'they challenge on sight more often than human trainers', `${callRate(foreign).toFixed(2)} v ${callRate(cast.filter((t) => t.people === 'humans')).toFixed(2)}`)
check(foreign.some((t) => t.role === 'chatter' || t.role === 'wanderer') && foreign.filter((t) => t.role === 'chatter' || t.role === 'wanderer').length / foreign.length < cast.filter((t) => t.people === 'humans' && (t.role === 'chatter' || t.role === 'wanderer')).length / cast.filter((t) => t.people === 'humans').length, 'some of them only chat and wander, fewer than among humans')
const big = (people) => roster.find((t) => t.people === people && t.party.length > 1)
const free = big('windsworn') ?? big('leafkin')
check(free !== undefined && game.trainers.encounter(free).pack.every((p) => p.reserve !== true), 'Those who never seal send every creature out at once')
check(game.trainers.walkers(free).length === free.party.length, 'and all of them walk beside the trainer')
const herder = roster.find((t) => t.people === 'mirefolk')
check(herder !== undefined && game.trainers.walkers(herder).length === 0, 'the Mirefolk keep theirs sealed')
check(game.trainers.hailPanel(free).text.includes('Sealer') || game.trainers.hailPanel(free).text.includes('Stomper'), 'and their challenge is their own', game.trainers.hailPanel(free).text)
const w = newGame()
check(w.trainers.reach('windsworn') === 2 * NOTICE_M && w.trainers.reach('humans') === NOTICE_M, 'she starts under the Windsworn watch line, so they call from twice as far')
const flicked = newGame(); shame(flicked, 1)
check(flicked.trainers.honour('mirefolk') === 50 + WEIGHTS.flee.mirefolk, 'honour is read per people')

// ---- wanderers walk the room, slowly, and stop for her
const walker = newGame(), strider = walker.trainers.roster.find((t) => t.role === 'wanderer' && walker.trainers.get(t.id) !== undefined && ground.roomAt(t.x, t.z) === t.room)
stand(walker, strider.x + 30, strider.z)
const from = { x: strider.x, z: strider.z }
let top = 0, track = 0, was = { ...from }
for (let k = 0; k < 900; k++) { walker.update(0.1); track += Math.hypot(strider.x - was.x, strider.z - was.z); was = { x: strider.x, z: strider.z }; top = Math.max(top, Math.hypot(strider.x - from.x, strider.z - from.z)) }
check(top > 3, 'a wanderer moves off their spot', `${top.toFixed(1)} m in 90 s`)
check(track / 90 <= 0.75, 'slowly', `${(track / 90).toFixed(2)} m/s`)
check(ground.owns(strider.room, strider.x, strider.z), 'and stays in their room')
check(walker.trainers.movers().includes(strider), 'the view reads them as a mover')
stand(walker, strider.x + 3, strider.z)
const pauseAt = { x: strider.x, z: strider.z }
for (let k = 0; k < 50; k++) walker.update(0.1)
check(strider.x === pauseAt.x && strider.z === pauseAt.z, 'they stop for her to talk')

// ---- travelling together
const amity = newGame(), pal = amity.trainers.roster.find((t) => t.travels && t.asks === null && t.role === 'chatter' && t.holds === null) ?? amity.trainers.roster.find((t) => t.travels && t.role === 'chatter')
near(amity, pal)
if (pal.asks !== null) amity.trainers.asked.add(pal.n)
const hello = amity.apply({ type: 'trainer-talk', id: pal.id })
check(hello.options.some((o) => o.id === 'travel'), 'a trainer may offer to travel together', hello.text)
say(amity, pal.id, 'travel')
const guide = amity.trainers.company.c
check(guide !== null && guide.n === pal.n && amity.trainers.roster.filter((t) => t.n === pal.n).length === 1, 'they join her and stand once, not also at home')
const roomWalk = world.walk.nodes.filter((n) => n.room === pal.room)
const far2 = roomWalk.reduce((a, b) => (Math.hypot(b.x - guide.x, b.z - guide.z) > Math.hypot(a.x - guide.x, a.z - guide.z) ? b : a))
let stray = 0
for (let k = 0; k < 60; k++) { const p = amity.player, d = Math.hypot(far2.x - p.x, far2.z - p.z), f = Math.min(1, 1.5 / Math.max(d, 1.5)); stand(amity, p.x + (far2.x - p.x) * f, p.z + (far2.z - p.z) * f); amity.update(0.5); calm(amity); stray = Math.max(stray, Math.hypot(guide.x - amity.player.x, guide.z - amity.player.z)) }
check(stray <= 12, 'they stick close as she walks', `${stray.toFixed(1)} m at most`)
const otherRoom = world.content.rooms.find((r) => !r.corrupt && r.id !== pal.room && r.level.lo > guide.level && world.walk.nodes.some((n) => n.room === r.id && ground.owns(r.id, n.x, n.z)))
const landing = world.walk.nodes.find((n) => n.room === otherRoom.id && ground.owns(otherRoom.id, n.x, n.z))
stand(amity, landing.x, landing.z)
for (let k = 0; k < 40; k++) { amity.update(0.1); calm(amity) }
check(Math.hypot(guide.x - landing.x, guide.z - landing.z) < 8 && guide.room === otherRoom.id, 'a long jump does not lose them, and they follow into the next room', `room ${guide.room}`)
check(guide.level > otherRoom.level.lo, 'they keep level with the room', `L${guide.level} in a room from L${otherRoom.level.lo}`)
const encWild = { id: '1,2,3', tier: 'H', pack: [] }
const by = amity.trainers.company.allies(encWild, amity.player)
check(by.length === guide.party.length, 'their creatures join her wild fights')
check(amity.trainers.company.allies({ ...encWild, tier: 'A' }, amity.player).length === 0 && amity.trainers.company.allies({ ...encWild, quest: 'x' }, amity.player).length === 0 && amity.trainers.company.allies({ ...encWild, trainer: { id: 'g' } }, amity.player).length === 0, 'but not her apexes, quests, guardians or duels')
const foesByRole = [...new Map(amity.trainers.roster.filter((t) => t.n !== pal.n).map((t) => [t.role, t])).values()]
check(foesByRole.length > 1 && foesByRole.every((t) => amity.trainers.company.allies(amity.trainers.encounter(t), amity.player).length === 0), 'they never join a fight against another trainer, whatever that trainer\'s role', foesByRole.map((t) => t.role).join(' '))
amity.trainers.company.fought([guide.party[0].id])
check(amity.trainers.company.fit().length === guide.party.length - 1, 'one that falls sits out')
check(amity.trainers.walkers(guide).every((p) => p.id !== guide.party[0].id), 'and does not walk with them meanwhile')
amity.purse = { coins: 0, items: { 'potion-lesser': 2 } }
near(amity, guide)
const offer = amity.apply({ type: 'trainer-talk', id: guide.id })
check(offer.options.some((o) => o.id === 'give:potion-lesser') && offer.options.some((o) => o.id === 'part'), 'she can give them potions and ask to part')
const given = say(amity, guide.id, 'give:potion-lesser')
check(amity.purse.items['potion-lesser'] === 1 && amity.trainers.company.given === 1, 'giving takes it from her purse', given.text)
check(amity.trainers.company.fit().length === guide.party.length, 'and a potion gets the fallen one up')
const doc = amity.trainers.save()
const after = newGame(); after.trainers.restore(JSON.parse(JSON.stringify(doc)))
check(after.trainers.company.c.n === pal.n && after.trainers.company.given === 1 && after.trainers.get(pal.id).room === guide.room, 'a save keeps them with her')
let got = 0
const giver = newGame(); const gp = giver.trainers.roster.find((t) => t.travels && t.role !== 'challenger' && t.role !== 'needy'); near(giver, gp); giver.trainers.asked.add(gp.n); say(giver, gp.id, 'travel'); giver.trainers.company.given = 3
const purseCount = () => Object.values(giver.purse.items).reduce((a, b) => a + b, 0)
const held = purseCount()
for (let k = 0; k < 2400; k++) { giver.update(1); calm(giver) }
got = purseCount() - held
check(got > 0, 'they hand her supplies of their own, unasked', `${got} in 40 minutes`)
say(amity, guide.id, 'part')
stand(amity, guide.x + 35, guide.z)
amity.update(0.1); calm(amity)
check(amity.trainers.company.c === null && amity.trainers.roster.filter((t) => t.n === pal.n).length <= 1, 'parting ends it once she walks off')

// ---- a trainer set on by the wild near her, a fight she may join
const brawl = newGame(), inRoom = brawl.trainers.roster.find((t) => t.role === 'chatter' && t.holds === null)
const scuffling = (g, t) => { g.trainers.scuffle = { n: t.n, until: g.clock.seconds + 120 }; t.pose = 'threaten' }
const outcome = (g, t) => { near(g, t); scuffling(g, t); say(g, t.id, 'join'); check(g.fight.on && g.fight.enc.helping === true && g.fight.enc.scuffle === true, 'joining a scuffle puts her beside them'); return g.fight.enc }
const scEnc = outcome(brawl, inRoom)
check(scEnc.allies.length === inRoom.party.length && scEnc.pack.length === inRoom.party.length + 1, 'their creatures stand with hers against the wild')
check(brawl.trainers.scuffling().pack.length === scEnc.pack.length, 'the view draws what set on them')
const lines = new Set()
for (let k = 0; k < 24; k++) {
  const g = newGame(); g.trainers.fights = k; scuffling(g, inRoom)
  const e = { ...g.trainers.helpEncounter(inRoom), trainerRoll: 0 }; const had2 = g.host.honour('humans')
  g.trainers.fightDone({ winner: 'players', fled: false, fallen: [] }, e)
  lines.add(g.notices.at(-1).includes('my fight') ? 'mad' : 'thanks')
  if (g.notices.at(-1).includes('my fight') ? g.host.honour('humans') !== had2 : g.host.honour('humans') <= had2) check(false, 'thanks pays and anger does not')
  if (g.trainers.scuffle !== null) check(false, 'a finished scuffle ends')
}
check(lines.size === 2, 'afterwards they thank her or snap at her, by chance', [...lines].join(', '))
const ticks = newGame(); let seen = 0, tried = 0
const onlooker = ticks.trainers.roster.find((t) => t.role === 'chatter' && t.holds === null)
stand(ticks, onlooker.x + 40, onlooker.z)
for (let k = 0; k < 12000 && seen === 0; k++) { ticks.update(1); tried++; calm(ticks); if (ticks.trainers.scuffle !== null) seen++ }
check(seen === 1, 'a scuffle starts by itself near her, now and then', `after ${tried} s`)

console.log(failed === 0 ? 'ok' : `${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
