// The quest gates, headless over the baked package (design/pocket/quests/gates.md): the plan, the seals, and every gate played through the game's own speak, choose and fight.
//
//   node scripts/check-game-gates.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { SpanWalk } from '../src/world/ground.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { guardRule, sealWalkGround } from '../src/game/play/guardians.js'
import { LOCK_SEAL_M } from '../src/game/play/locks.js'
import { Gates } from '../src/game/bot/route.js'
import { FORMS } from '../src/pocket/stats.js'
import { planGates, regionsOf, GATE_COUNT } from '../src/pocket/quests/gates.js'
import { TONES } from '../src/pocket/quests/gate-vocab.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const pkg = readPackage()
const { world, tiles, cover } = pkg
const ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const newGame = (save = memory()) => new PocketGame({ world, ground, rule, clock: new WorldClock(), save, bodies, cover: (x, z) => rasterAt(cover, x, z) / 255, corrupt })
const put = (g, p) => { g.teleport(p.x, ground.surface(p.x, p.z), p.z, 0); g.update(1 / 60) }

// ---- the plan
const game = newGame()
const { gates } = game.questGates
const regions = regionsOf(world)
check(gates.length === GATE_COUNT, `${GATE_COUNT} gates between the wreck and the Vault`, `${gates.length}`)
check(JSON.stringify(planGates(world).gates.map((g) => g.premise)) === JSON.stringify(gates.map((g) => g.premise)), 'the same world plans the same gates')
check(new Set(gates.map((g) => g.premise)).size === gates.length, 'no premise repeats', gates.map((g) => g.premise).join(' '))
check(new Set(gates.map((g) => g.title)).size === gates.length, 'no title repeats')
check(new Set(gates.map((g) => g.keeper.name)).size === gates.length, 'no keeper name repeats', gates.map((g) => g.keeper.name).join(', '))
const tones = new Set(gates.map((g) => g.tone))
check(tones.size === TONES.length, `every tone appears: ${[...tones].join(', ')}`)
check(gates.every((g, i) => i === 0 || g.tone !== gates[i - 1].tone), 'no two gates running share a tone')
check(gates.every((g, i) => i === 0 || g.level > gates[i - 1].level), 'levels rise gate by gate', gates.map((g) => g.level).join(' '))
const crossing = world.graph.edges.filter((e) => regions.has(e.a) && regions.has(e.b) && regions.get(e.a) !== regions.get(e.b))
check(crossing.length === gates.flatMap((g) => g.doors).length && crossing.every((e) => game.questGates.byEdge.has(e.id)), 'every door between regions belongs to a gate', `${crossing.length} doors`)
check(world.graph.edges.every((e) => !game.questGates.byEdge.has(e.id) || !(regions.get(e.a) === regions.get(e.b))), 'a door inside a region is left to its guardian')
const text = gates.flatMap((g) => [g.title, ...g.steps.flatMap((s) => [s.say, s.who, s.wait ?? '', s.take ?? '', ...(s.options ?? []).flatMap((o) => [o.label, o.reply])])])
check(text.every((t) => !t.includes('{') && !t.includes('undefined')), 'every slot in every line is filled', text.find((t) => t.includes('{')) ?? '')
check(gates.every((g) => g.steps.every((s) => s.at.every((a) => a.room !== undefined && a.biome !== undefined))), 'every step has a place to happen')
const guards = world.places.guardians
const standsClear = (p) => guards.every((g) => Math.hypot(g.x - p.x, g.z - p.z) >= 16)
check(gates.every((g) => standsClear(g.keeper) && g.steps.every((s) => s.at.every(standsClear))), 'nobody stands in a guardian\'s reach')
const staged = gates.flatMap((g) => g.steps.filter((s) => s.kind === 'fight').map((s) => ({ s, g })))
check(staged.length >= 3 && staged.every(({ s, g }) => s.level >= g.level && s.level <= g.level + 3), 'fights sit at the gate\'s level', staged.map(({ s }) => s.level).join(' '))

// ---- no deadlock: each gate's every step is reachable with only the gates before it done
for (const g of gates) {
  const shut = (e) => { const o = game.questGates.byEdge.get(e); return o !== undefined && o.n >= g.n }
  const route = new Gates(world, () => true, () => true, (e) => shut(e.id))
  const reach = route.reach(world.graph.start)
  const missing = [g.keeper, ...g.steps.flatMap((s) => s.at)].filter((p) => !reach.has(p.room))
  check(missing.length === 0, `gate ${g.n} "${g.title}" (${g.tone}) can be done from the rooms before it`, missing.map((p) => p.room).join(' '))
}

// ---- a shut door refuses the walk both ways, and the route planner agrees
const walk = new SpanWalk()
for (const t of tiles.values()) walk.addTile(t)
sealWalkGround(walk, game)
const door = gates[0].doors[0]
check(game.sealedAt(door.x, door.z) > 2000, 'a door of a gate not done is sealed')
const e = world.graph.edges[door.edge]
const routed = new Gates(world, () => true, () => true, (q) => game.questGates.shut(q.id))
check(!routed.crosses(e, e.a) && !routed.crosses(e, e.b), 'the route planner will not cross it either way')
const near = world.walk.nodes.find((n) => n.id === `r${e.a}:door${e.b}.0`), far = world.walk.nodes.find((n) => n.id === `r${e.b}:door${e.a}.0`)
const dx = far.x - near.x, dz = far.z - near.z, len = Math.hypot(dx, dz)
const onLine = (d) => { const x = door.x + (dx / len) * d, z = door.z + (dz / len) * d; return walk.spanAt(x, z, ground.surface(x, z), {}) }
const hop = guardRule(rule).hop(onLine(-LOCK_SEAL_M - 1), onLine(1 - LOCK_SEAL_M), { swim: false, parasail: false })
check(hop.ok === false, 'the walking rule refuses a hop onto the seal', hop.why)

// ---- the speakers: a keeper is hailed in reach and refused out of it
const speaker = game.questGates.at(gates[0].keeper.id)
put(game, { x: speaker.x + 3, z: speaker.z })
const hail = game.speak(speaker.id)
check(hail.text.length > 0 && hail.name.length > 0, `a keeper speaks: ${hail.name}`)
put(game, world.places.wreck)
let refused = false
try { game.speak(speaker.id) } catch { refused = true }
check(refused, 'a keeper cannot be hailed from across the island')
put(game, { x: speaker.x + 3, z: speaker.z })
const before = JSON.stringify(game.progress.gates)
const backed = game.questGates.speakers().find((p) => p.id === speaker.id)
check(backed !== undefined && JSON.stringify(game.progress.gates) === before, 'looking at the speakers changes no progress')

// ---- every gate, played through to its door opening
const win = (g) => {
  for (const c of g.party.creatures.values()) { c.level = 99; c.maxHp = 9999; c.hp = 9999 }
  for (let n = 0; g.fight.on; n++) {
    if (n > 4000) throw new Error('check-game-gates: a gate fight did not end')
    const s = g.fight.session, buttons = s.view().buttons.filter((b) => b.enabled)
    const b = buttons.find((x) => x.id === 'done') ?? buttons.find((x) => x.id.startsWith('tgt:')) ?? buttons.find((x) => x.id.startsWith('move:')) ?? buttons.find((x) => x.id === 'hold')
    if (b === undefined) { g.update(1 / 60); continue }
    g.press(b.id)
    g.update(1 / 60)
  }
}
const elementOf = (el) => Object.keys(FORMS).find((f) => FORMS[f].elements.includes(el))
const play = newGame()
const q = play.questGates
const ids = new Set()
let scenes = 0, fights = 0
for (const g of q.gates) {
  check(q.shut(g.doors[0].edge), `gate ${g.n} starts shut`)
  for (let guard = 0; !q.done(g.n); guard++) {
    if (guard > 40) throw new Error(`check-game-gates: gate ${g.n} did not finish, stuck on ${JSON.stringify(q.current(g))}`)
    const s = q.current(g)
    if (s.kind === 'show' && !q.ready(g, s)) { [...play.party.creatures.values()][0].form = elementOf(g.element); check(q.ready(g, s), `gate ${g.n} asks to see ${g.element}`) }
    if (s.kind === 'night') {
      while (q.ready(g, s)) play.clock.elapsed += 1
      put(play, q.stepSpeakers(g)[0])
      check(play.speak(q.stepSpeakers(g)[0].id).options.length === 0, `gate ${g.n}'s vigil waits for the dark`)
      while (!q.ready(g, s)) play.clock.elapsed += 1
    }
    const p = q.stepSpeakers(g)[0]
    put(play, p)
    const said = play.speak(p.id)
    check(said.options.length >= 2 && said.options.at(-1).id === 'leave', `  ${g.n}.${s.id} ${s.kind}: ${said.name} offers a way forward and a way out`)
    const left = play.choose(p.id, 'leave')
    check(left.options.length === 0 && q.current(g) === s, '  leaving moves nothing on')
    play.choose(p.id, said.options[0].id)
    scenes++
    ids.add(`${g.n}.${s.id}`)
    if (play.fight.on) { fights++; win(play); play.update(1 / 60) }
  }
  check(!q.shut(g.doors[0].edge) && play.sealedAt(g.doors[0].x, g.doors[0].z) < 2000, `gate ${g.n} done opens its door`)
  check(q.gates.filter((o) => o.n > g.n).every((o) => o.doors.every((d) => q.shut(d.edge))), 'and no later one')
}
check(q.allDone && scenes >= 20 && fights >= 3, `all ten played: ${scenes} scenes, ${fights} fights`)

// ---- a save keeps it
const part = newGame(), pq = part.questGates, two = pq.gates[1], first = pq.stepSpeakers(two)[0]
put(part, first)
part.choose(first.id, part.speak(first.id).options[0].id)
const saved = JSON.parse(JSON.stringify(part.progress.save()))
const back = newGame()
back.progress.restore(saved)
check(JSON.stringify(back.progress.gates) === JSON.stringify(part.progress.gates) && Object.keys(back.progress.gates).length > 0, 'the save keeps how far a gate has gone', JSON.stringify(back.progress.gates))

if (failed > 0) { console.error(`check-game-gates: ${failed} failed`); process.exit(1) }
console.log('check-game-gates: ok')
