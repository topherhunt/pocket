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
import { chestsOf } from '../src/game/play/sites.js'
import { CHALLENGE_FROM, NOTICE_M, WALK_OFF_M } from '../src/game/play/trainers.js'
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

const game = newGame()
const { roster } = game.trainers
const room = (t) => world.content.rooms[t.room]
const count = (role) => roster.filter((t) => t.role === role).length

// ---- the roster
check(['challenger', 'chatter', 'wanderer', 'pro'].every((r) => count(r) > 0), 'every role stands somewhere', ['challenger', 'chatter', 'wanderer', 'pro'].map((r) => `${r} ${count(r)}`).join(', '))
check(roster.every((t) => !room(t).corrupt), 'no trainer stands in a corrupted room')
check(roster.every((t) => t.level > room(t).level.hi), 'every trainer is above the level band of their room')
check(roster.every((t) => t.party[0].level === t.level && t.party.slice(1).every((p) => p.reserve === true)), 'one creature leads and the rest wait in reserve')
check(roster.every((t) => t.role !== 'challenger' || room(t).level.hi >= CHALLENGE_FROM), `no challenger in a room topping out under L${CHALLENGE_FROM}`)
check(roster.filter((t) => t.role === 'pro').every((t) => t.party.length >= 4), 'a pro keeps at least four creatures')
check(JSON.stringify(newGame().trainers.roster) === JSON.stringify(roster), 'the roster is a pure function of the world')

// ---- a challenge refused is known everywhere
const challenger = roster.find((t) => t.role === 'challenger')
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
check(winner.purse !== had && winner.trainers.beaten.has(challenger.n), 'beating a trainer pays spoils and marks them beaten')
near(winner, challenger)
check(winner.trainers.due() === null, 'a beaten challenger does not call again')

// ---- saved
const disk = memory(), saver = newGame(disk)
saver.trainers.beaten.add(3)
saver.trainers.asked.add(4)
saver.trainers.told.add(5)
saver.save()
const back = newGame(disk).trainers
check(back.beaten.has(3) && back.asked.has(4) && back.told.has(5), 'beaten, asked and told survive a save')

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

console.log(failed === 0 ? 'ok' : `${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
