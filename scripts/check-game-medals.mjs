// Medals, headless over the baked package (design/pocket/quests/gates.md, Medals): the plan, the trainers who refuse, clearing a site through the game's own speak, choose and fight, and the save.
//
//   node scripts/check-game-medals.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { ENGAGE_M } from '../src/game/play/guardians.js'
import { regionsOf } from '../src/pocket/quests/gates.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const pkg = readPackage()
const { world, cover } = pkg
const ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const newGame = () => new PocketGame({ world, ground, rule, clock: new WorldClock(), save: memory(), bodies, cover: (x, z) => rasterAt(cover, x, z) / 255, corrupt })
const put = (g, p) => { g.teleport(p.x, ground.surface(p.x, p.z), p.z, 0); g.update(1 / 60) }
const strong = (g) => { for (const c of g.party.creatures.values()) { c.level = 99; c.maxHp = 9999; c.hp = 9999 } }
const win = (g) => {
  for (let n = 0; g.fight.on; n++) {
    if (n > 4000) throw new Error('check-game-medals: a fight did not end')
    const buttons = g.fight.session.view().buttons.filter((b) => b.enabled)
    const b = buttons.find((x) => x.id === 'done') ?? buttons.find((x) => x.id.startsWith('tgt:')) ?? buttons.find((x) => x.id.startsWith('move:')) ?? buttons.find((x) => x.id === 'hold')
    if (b === undefined) { g.update(1 / 60); continue }
    g.press(b.id)
    g.update(1 / 60)
  }
}

// ---- the plan
const game = newGame(), { medals } = game
const { sources, doors } = medals.plan
const roomOf = (id) => world.content.rooms[id], towns = new Set(world.places.towns.map((t) => t.room))
const forts = sources.filter((s) => s.kind === 'fort'), mazes = sources.filter((s) => s.kind === 'labyrinth'), quests = sources.filter((s) => s.kind === 'quest')
check(forts.length >= 10 && mazes.length >= 5 && quests.length === 10, 'forts, labyrinths and quests all earn medals', `${forts.length} forts, ${mazes.length} labyrinths, ${quests.length} quests`)
check([...forts, ...mazes].every((s) => !towns.has(s.room)), 'no fort or labyrinth stands in a town\'s room')
check([...forts, ...mazes].every((s) => !roomOf(s.room).corrupt), 'and none in a corrupted room')
const high = forts.filter((s) => s.level >= roomOf(s.room).level.lo + 12)
check(high.length >= 4, 'some forts stand far over their room, to come back for', high.map((s) => `L${s.level} in L${roomOf(s.room).level.lo}`).join(', '))
const low = [...forts, ...mazes].filter((s) => s.level <= 12)
check(low.length >= 1, 'an early site shows what a medal is', low.map((s) => `L${s.level}`).join(', '))
const asked = [...doors].map(([id, d]) => ({ g: world.content.guardians.find((c) => c.id === id), ...d })).sort((a, b) => a.g.level - b.g.level)
const share = asked.length / world.graph.edges.length
check(share >= 0.4 && share <= 0.65, 'trainers block about half of all doorways', `${asked.length} of ${world.graph.edges.length}`)
check(asked.every((d, i) => i === 0 || d.need >= asked[i - 1].need) && asked.at(-1).need > asked[0].need, 'each crossing asks for more medals', asked.map((d) => d.need).join(' '))
check(asked.at(-1).need >= 15, 'the last crossing asks for most of them', `${asked.at(-1).need} of ${sources.length}`)
check(asked.every((d) => sources.filter((s) => d.rooms.has(s.room) && s.level <= d.g.level - 3).length + d.carried >= d.need), 'every door can be satisfied from its own side, plus what the door of a drop into it already asked')

// ---- quests point back
const regions = regionsOf(world), plan = game.questGates.plan
const back = plan.gates.flatMap((g) => g.quests.filter((q) => q.steps.some((s) => s.at.some((a) => regions.get(a.room) <= g.n - 3))).map((q) => q))
check(back.length >= 4, 'quests send you back to rooms from long ago', back.map((q) => `${q.n}: ${q.title}`).join('; '))

// ---- a trainer refuses
const first = asked.find((d) => d.need > 0)
const g = game.guardians.byId.get(first.g.id)
check(g.keeper !== null, 'a door that asks for medals has a trainer')
put(game, { x: g.x + 2, z: g.z })
check(Math.hypot(g.x - game.player.x, g.z - game.player.z) <= ENGAGE_M && game.guardians.due() === null, 'short of medals the trainer will not fight')
const said = game.takeNotices().find((n) => n.includes('medal'))
check(said !== undefined && said.includes(`${first.need}`) && /km/.test(said), 'and says how many they want and where one lies', said)
check(game.sealedAt(g.door.x + g.dir.x * 2, g.door.z + g.dir.z * 2) === g.id, 'and the door stays sealed')
let threw = false
try { game.challenge(g.id) } catch { threw = true }
check(threw, 'a challenge cannot be forced')

// ---- clearing a site
const play = newGame(), site = play.medals.uncleared()[0], speaker = play.medals.speakers()[0]
put(play, speaker)
const hail = play.speak(speaker.id)
check(hail.options.at(-1).id === 'leave' && play.choose(speaker.id, 'leave').options.length === 0 && !play.fight.on, 'a site can be left alone')
let fights = 0
for (let n = 0; play.medals.count === 0 && n < 6; n++) {
  check(play.progress.medals.size === 0, `  fight ${n + 1} still to win`)
  strong(play)
  put(play, speaker)
  play.choose(speaker.id, 'go')
  check(play.fight.on, '  it opens a fight')
  fights++
  win(play)
  play.update(1 / 60)
}
check(fights === 3 && play.medals.count === 1 && play.progress.medals.has(site.id), 'three fights clear it and earn a medal', `${fights} fights`)
check(!play.medals.speakers().some((p) => p.id === speaker.id), 'a cleared site offers nothing more')
const need = asked.at(-1)
for (const s of play.medals.plan.sources) if (s.kind !== 'quest') play.progress.medals.add(s.id)
const held = play.medals.count
check(play.medals.short(need.g.id) === Math.max(0, need.need - held), 'the count shortens what a door asks', `${held} held, ${need.need} asked`)
const lastDoor = play.guardians.byId.get(first.g.id)
put(play, { x: lastDoor.x + 2, z: lastDoor.z })
check(play.guardians.due() === first.g.id, 'with enough medals the trainer fights')

// ---- a lost fight sends her back to the first of a site's fights
const lost = newGame(), s2 = lost.medals.speakers()[0]
strong(lost)
put(lost, s2)
lost.choose(s2.id, 'go')
win(lost)
lost.update(1 / 60)
check(lost.medals.waves.get(lost.medals.uncleared()[0].id) === 1, 'one fight won is remembered')
lost.medals.fighting = lost.medals.uncleared()[0]
lost.medals.fightDone({ winner: 'wild', fled: false })
check(!lost.medals.waves.has(lost.medals.uncleared()[0].id), 'a lost one starts the site over')

// ---- a save keeps them
const saved = JSON.parse(JSON.stringify(play.progress.save()))
const restored = newGame()
restored.progress.restore(saved)
check(restored.medals.count === held && held > 1, 'the save keeps the medals', `${restored.medals.count}`)

if (failed > 0) { console.error(`check-game-medals: ${failed} failed`); process.exit(1) }
console.log('check-game-medals: ok')
