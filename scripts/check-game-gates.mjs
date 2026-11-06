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
import { planGates, regionsOf, GATE_COUNT, QUESTS_AT } from '../src/pocket/quests/gates.js'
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
const { gates, quests } = game.questGates
const regions = regionsOf(world)
check(gates.length === GATE_COUNT, `${GATE_COUNT} gates between the wreck and the Vault`, `${gates.length}`)
check(gates.every((g, i) => g.quests.length === QUESTS_AT[i]) && gates.some((g) => g.quests.length > 1), 'a region can ask for several quests', gates.map((g) => g.quests.length).join(' '))
check(JSON.stringify(planGates(world).gates.flatMap((g) => g.quests.map((q) => q.premise))) === JSON.stringify(quests.map((g) => g.premise)), 'the same world plans the same quests')
const counts = Map.groupBy(quests, (g) => g.premise)
check(counts.size === 14 && [...counts.values()].some((v) => v.length > 1), 'every kind of quest appears, and some more than once', [...counts].map(([k, v]) => `${k} ${v.length}`).join(', '))
check(gates.every((g) => new Set(g.quests.map((q) => q.premise)).size === g.quests.length), 'no region asks for the same kind twice')
check(new Set(quests.map((g) => g.title)).size === quests.length, 'no story is told twice')
check(new Set(quests.map((g) => g.keeper.name)).size === quests.length, 'no keeper name repeats', quests.map((g) => g.keeper.name).join(', '))
check(new Set(quests.map((g) => g.keeper.id)).size === quests.length, 'every keeper is their own speaker')
check(new Set(quests.map((g) => `${g.keeper.x},${g.keeper.z}`)).size === quests.length, 'no two keepers stand on one spot')
check(gates.filter((g) => g.quests.length > 1).every((g) => new Set(g.quests.map((q) => q.keeper.room)).size > 1), 'a region with several quests spreads its keepers across rooms')
// A drop must not leave a gate's steps behind her: from every room she can stand in with the gates before it done, each one can still be walked to.
const walkable = (start, opened) => {
  const out = new Set([start]), todo = [start]
  while (todo.length > 0) {
    const from = todo.pop()
    for (const e of world.graph.edges) {
      if (e.a !== from && (e.oneWay || e.b !== from)) continue
      const to = e.a === from ? e.b : e.a
      if (regions.has(to) && !out.has(to) && Math.max(regions.get(from), regions.get(to)) <= opened) { out.add(to); todo.push(to) }
    }
  }
  return out
}
const stranded = gates.flatMap((g, i) => {
  const stands = walkable(world.graph.start, i)
  return g.quests.flatMap((q) => [q.keeper.room, ...q.steps.flatMap((s) => s.at.map((a) => a.room))].filter((room) => [...stands].some((from) => !walkable(from, i).has(room))).map((room) => `quest ${q.n} room ${room}`))
})
check(stranded.length === 0, 'no one-way drop can strand a quest step', stranded.join(', '))
const tones = new Set(quests.map((g) => g.tone))
check(tones.size === TONES.length, `every tone appears: ${[...tones].join(', ')}`)
check(quests.every((g, i) => i === 0 || g.tone !== quests[i - 1].tone), 'no two quests running share a tone')
check(gates.every((g, i) => i === 0 || g.level > gates[i - 1].level), 'levels rise gate by gate', gates.map((g) => g.level).join(' '))
const crossing = world.graph.edges.filter((e) => regions.has(e.a) && regions.has(e.b) && regions.get(e.a) !== regions.get(e.b))
check(crossing.length === gates.flatMap((g) => g.doors).length && crossing.every((e) => game.questGates.byEdge.has(e.id)), 'every door between regions belongs to a gate', `${crossing.length} doors`)
check(world.graph.edges.every((e) => !game.questGates.byEdge.has(e.id) || !(regions.get(e.a) === regions.get(e.b))), 'a door inside a region is left to its guardian')
const text = quests.flatMap((g) => [g.title, ...g.steps.flatMap((s) => [s.say, s.who, s.wait ?? '', s.take ?? '', ...(s.options ?? []).flatMap((o) => [o.label, o.reply])])])
check(text.every((t) => !t.includes('{') && !t.includes('undefined')), 'every slot in every line is filled', text.find((t) => t.includes('{')) ?? '')
check(quests.every((g) => g.steps.every((s) => s.at.every((a) => a.room !== undefined && a.biome !== undefined))), 'every step has a place to happen')
const guards = world.places.guardians
const standsClear = (p) => guards.every((g) => Math.hypot(g.x - p.x, g.z - p.z) >= 16)
check(quests.every((g) => standsClear(g.keeper) && g.steps.every((s) => s.at.every(standsClear))), 'nobody stands in a guardian\'s reach')
const staged = gates.flatMap((g) => g.quests.flatMap((q) => q.steps.filter((s) => s.kind === 'fight').map((s) => ({ s, g }))))
check(staged.length >= 3 && staged.every(({ s, g }) => s.level >= g.level && s.level <= g.level + 3), 'fights sit at the gate\'s level', staged.map(({ s }) => s.level).join(' '))

// ---- no deadlock: each quest's every step is reachable with only the gates before it open
for (const g of quests) {
  const shut = (e) => { const o = game.questGates.byEdge.get(e); return o !== undefined && o.n >= g.gate }
  const route = new Gates(world, () => true, () => true, (e) => shut(e.id))
  const reach = route.reach(world.graph.start)
  const missing = [g.keeper, ...g.steps.flatMap((s) => s.at)].filter((p) => !reach.has(p.room))
  check(missing.length === 0, `quest ${g.n} "${g.title}" (${g.tone}) can be done from the rooms before its gate`, missing.map((p) => p.room).join(' '))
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
const speaker = game.questGates.at(quests[0].keeper.id)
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
for (const gate of q.gates) {
  check(q.shut(gate.doors[0].edge), `gate ${gate.n} starts shut`)
  for (const g of gate.quests) {
    check(q.shut(gate.doors[0].edge), `  gate ${gate.n} still shut before quest ${g.n}`)
    for (let guard = 0; !q.done(g.n); guard++) {
      if (guard > 40) throw new Error(`check-game-gates: quest ${g.n} did not finish, stuck on ${JSON.stringify(q.current(g))}`)
      const s = q.current(g)
      if (s.kind === 'show' && !q.ready(g, s)) { [...play.party.creatures.values()][0].form = elementOf(g.element); check(q.ready(g, s), `quest ${g.n} asks to see ${g.element}`) }
      if (s.kind === 'night') {
        while (q.ready(g, s)) play.clock.elapsed += 1
        put(play, q.stepSpeakers(g)[0])
        check(play.speak(q.stepSpeakers(g)[0].id).options.length === 0, `quest ${g.n}'s vigil waits for the dark`)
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
  }
  check(!q.shut(gate.doors[0].edge) && play.sealedAt(gate.doors[0].x, gate.doors[0].z) < 2000, `gate ${gate.n}'s last quest done opens its door`)
  check(q.gates.filter((o) => o.n > gate.n).every((o) => o.doors.every((d) => q.shut(d.edge))), 'and no later one')
}
check(q.allDone && scenes >= 20 && fights >= 3, `all ${q.quests.length} played: ${scenes} scenes, ${fights} fights`)

// ---- a save keeps it
const part = newGame(), pq = part.questGates, two = pq.quests[1], first = pq.stepSpeakers(two)[0]
put(part, first)
part.choose(first.id, part.speak(first.id).options[0].id)
const saved = JSON.parse(JSON.stringify(part.progress.save()))
const back = newGame()
back.progress.restore(saved)
check(JSON.stringify(back.progress.gates) === JSON.stringify(part.progress.gates) && Object.keys(back.progress.gates).length > 0, 'the save keeps how far a gate has gone', JSON.stringify(back.progress.gates))

if (failed > 0) { console.error(`check-game-gates: ${failed} failed`); process.exit(1) }
console.log('check-game-gates: ok')
