// Trainers and chests in the rooms, headless over the baked package (design/pocket/systems/trainers.md, economy.md).
//
//   node scripts/check-game-trainers.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { REGROW_HOURS } from '../src/game/play/shop.js'
import { chestsOf, waysOf } from '../src/game/play/sites.js'
import { CAST, CHALLENGE_FROM, NOTICE_M, WALK_OFF_M } from '../src/game/play/trainers.js'
import { rollOf } from '../src/pocket/stock.js'
import { timeOf } from '../src/pocket/wild-world.js'
import { standing } from '../src/pocket/trust.js'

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
const say = (g, id, option) => g.apply({ type: 'trainer-choose', id, option })

const disk0 = memory()
const dayHour = (g) => { const { day, hour } = timeOf(g.clock); return [day, hour] }
const game = newGame()
const { roster } = game.trainers
const room = (t) => world.content.rooms[t.room]
const count = (role) => roster.filter((t) => t.role === role).length

// ---- the roster
check(['challenger', 'chatter', 'wanderer', 'pro'].every((r) => count(r) > 0), 'every role stands somewhere', ['challenger', 'chatter', 'wanderer', 'pro'].map((r) => `${r} ${count(r)}`).join(', '))
check(roster.every((t) => !room(t).corrupt), 'no trainer stands in a corrupted room')
check(roster.every((t) => t.level > room(t).level.lo), 'every trainer stands above the baseline of their room')
check(roster.every((t) => t.party[0].level === t.level && t.party.slice(1).every((p) => p.reserve === true)), 'one creature leads and the rest wait in reserve')
check(roster.every((t) => t.role !== 'challenger' || room(t).level.lo >= CHALLENGE_FROM), `no challenger in a room whose roads are under L${CHALLENGE_FROM}`)
check(roster.filter((t) => t.role === 'pro').every((t) => t.party.length >= 4), 'a pro keeps at least four creatures')
check(JSON.stringify(newGame().trainers.roster) === JSON.stringify(roster), 'the roster is a pure function of the world and the hour')
const castOf = (id, list = roster) => list.filter((t) => t.room === id)
const fullRooms = world.content.rooms.filter((r) => !r.corrupt && r.level.lo >= CHALLENGE_FROM)
const castSizes = fullRooms.map((r) => game.trainers.cast.filter((t) => t.room === r.id).length)
check(castSizes.every((n) => n >= CAST[0] && n <= CAST[1]), `every room past the opening keeps ${CAST[0]}-${CAST[1]} trainers`, `${Math.min(...castSizes)}-${Math.max(...castSizes)}`)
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
const challenger = roster.find((t) => t.role === 'challenger' && t.holds === null && ground.roomAt(t.x + NOTICE_M + 1, t.z) === t.room && ground.roomAt(t.x + WALK_OFF_M + 1, t.z) === t.room && [NOTICE_M + 1, NOTICE_M - 1, 3].every((m) => aloneAt(t, m)))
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

// ---- nothing fit to send: every creature under half HP is a blackout as the fight opens, not a flight on foot
const limping = newGame()
limping.purse = { ...limping.purse, coins: 100 }
const limper = [...limping.party.creatures.values()][0]
limper.hp = Math.floor(limper.maxHp / 2) - 1
near(limping, foe)
limping.fight.begin(limping.trainers.encounter(foe), limping.player)
check(limping.fight.session.mode === 'over' && limping.fight.session.result.blackout === true, 'a party with nothing fit to send blacks out as the fight opens', JSON.stringify(limping.fight.session.result))
limping.press('done')
check(limping.purse.coins === 50 && limper.hp === limper.maxHp, 'and pays the full price: half her money, and home healed', `${limping.purse.coins}`)

console.log(failed === 0 ? 'ok' : `${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
