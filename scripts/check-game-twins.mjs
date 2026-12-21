// Netplay readiness (design/pocket/systems/v5-client.md Principles "Built for netplay", M4's twins gate in node): two PocketGames over the same baked package and seed, one fed local inputs and the other the JSON-round-tripped event log those inputs produced, hold the same wild groups, fight state and save at every checkpoint. Two sessions: the opening (over a game day at the cove, a wild fight, the hut bed), and the late game from a save (the first town's talk, slot and tending, a guardian fight, the inn bed, the swim quest, the Vault, a portal), where two games loaded from the inn's save and fed the rest of the log also end byte-identical. A twin that misses one event must diverge, so the comparison is shown able to fail. While the games run, Math.random, Date.now and performance.now throw; a static scan reads src/game/play and src/game/bot for the same tokens.
//
//   node scripts/check-game-twins.mjs

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { readPackage } from './lib/world-package.mjs'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { swimQuestOf, swimRefusal } from '../src/game/play/swim.js'
import { elderOf, innBed, townStations } from '../src/game/play/town.js'
import { bedAt } from '../src/game/play/rest.js'
import { timeOf } from '../src/pocket/wild-world.js'
import { FORMS } from '../src/pocket/stats.js'
import { SLOT_RELIC } from '../src/pocket/items/index.js'
import { give } from '../src/v2/shops/economy.js'
import { starterForm } from '../src/v2/fight/party.js'
import { APEXES } from '../src/game/play/vault.js'
import { casters } from '../src/game/play/portals.js'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { hutLayout } from '../src/v2/layers/hut.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const ROOT = resolve(import.meta.dirname, '..')
const SEED = 1
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'public/creatures/roster/roster.json'), 'utf8')).forms
const COAST_S = 3600 // one game hour is one real minute: 3600 one-second ticks
const CELLS = 3

// ---- static scan: nothing under src/game/play or src/game/bot reads an unseeded or wall-clock source
const FORBIDDEN = /Math\.random|Date\.now|performance\.now|new Date\b/
const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith('.js') ? [join(dir, f)] : []))
const bare = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1')
const scanned = ['src/game/play', 'src/game/bot'].flatMap((d) => files(resolve(ROOT, d)))
const hits = scanned.filter((f) => FORBIDDEN.test(bare(readFileSync(f, 'utf8'))))
check(hits.length === 0, `no file under src/game/play or src/game/bot reads Math.random, Date.now, performance.now or new Date: ${scanned.length} files scanned`, hits.join())

// ---- the world, as each client loads it
const pkg = readPackage()
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const ground = worldGround(pkg)
const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
const memory = (text = null) => ({ read: () => text, write: (s) => { text = s } })
const make = (save = memory()) => new PocketGame({ world: { ...pkg.world, seed: SEED }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save, bodies, cover, corrupt })
const live = (g) => g.wild.creatures.filter((c) => c.mode !== 'gone' && c.dying === null)

// What a peer must agree on: the clock, her place, the creatures, the fight on screen, the save, and the groups the source deals round her.
function stateOf(g) {
  const { x, z } = g.player, C = g.wild.cell, i0 = Math.floor(x / C), j0 = Math.floor(z / C), t = timeOf(g.clock)
  const groups = []
  for (let j = j0 - CELLS; j <= j0 + CELLS; j++) for (let i = i0 - CELLS; i <= i0 + CELLS; i++) groups.push(g.wild.groups(i, j, t))
  return JSON.stringify({
    t, player: g.player, wild: g.wild.dump(), groups,
    fight: g.fight.on ? { view: g.fight.session.view(), enc: g.fight.enc, events: g.fight.events } : null,
    save: g.snapshot(),
  })
}

const real = { random: Math.random, now: Date.now, perf: performance.now }
const trap = (what) => () => { throw new Error(`${what} read while the games run`) }
const arm = () => { Math.random = trap('Math.random'); Date.now = trap('Date.now'); performance.now = trap('performance.now') }
const disarm = () => { Math.random = real.random; Date.now = real.now; performance.now = real.perf }
const armed = (f) => { arm(); try { return f() } finally { disarm() } }

// One button per call, chosen from the fight's own view: tame when offered (win or lose, the roll ends the fight), else done, the first target, the first move, hold.
function fightPress(g) {
  const view = g.fight.session.view()
  const on = view.buttons.filter((x) => x.enabled)
  const tame = on.find((x) => x.id === 'tame')
  const pick = tame ?? on.find((x) => x.id === 'done') ?? on.find((x) => x.id.startsWith('tgt:')) ?? on.find((x) => x.id.startsWith('move:')) ?? on.find((x) => x.id === 'hold') ?? on[0]
  if (pick === undefined) throw new Error(`twins: no button in ${JSON.stringify(view)}`)
  g.press(pick.id)
}

// Runs the fight on `g` to its end (kneeling beside a wild foe when taming asks it); calls `at(step)` after each step. Returns the steps taken.
function fightOut(g, at = () => {}) {
  let steps = 0
  while (g.fight.on && steps < 400) {
    if (g.fight.session.mode === 'kneel') {
      const w = g.wild.byId.get(g.fight.enc.id)
      g.apply({ type: 'move', x: w.x + 1, y: ground.surface(w.x + 1, w.z), z: w.z, yaw: g.player.yaw })
      g.apply({ type: 'pose', headY: 1.2, standY: 1.7 })
      for (let n = 0; n < 40 && g.fight.session.mode === 'kneel'; n++) g.update(0.1)
      g.apply({ type: 'pose', headY: 1.7, standY: 1.7 })
    } else fightPress(g)
    at(steps++)
  }
  return steps
}

const differing = (a, b) => { const p = JSON.parse(a), q = JSON.parse(b); return Object.keys(p).filter((k) => JSON.stringify(p[k]) !== JSON.stringify(q[k])).join('+') }

// A twin replays `log` (arrays and numbers as the relay would carry them) and is compared at each mark; `skip` withholds one event, `capture` reads its save store after that many events.
function replay(T, log, marks, { skip = -1, capture = -1 } = {}) {
  return armed(() => {
    const diverged = []
    let at = 0, captured = null
    const step = () => { if (at !== skip) T.apply(log[at]); at++; if (at === capture) captured = T.store.read() }
    for (const m of marks) {
      while (at < m.n) step()
      const now = stateOf(T)
      if (now !== m.state) diverged.push(`${m.name} (${differing(m.state, now)})`)
    }
    while (at < log.length) step()
    return { T, diverged, captured }
  })
}

// ---- the opening: talk, an hour at the cove, a lone creature met and fought through its buttons, the hut bed, another hour
const open = { marks: [], log: null }
const lone = (g) => live(g).filter((c) => live(g).filter((o) => o.group === c.group).length === 1 && live(g).every((o) => o === c || Math.hypot(o.x - c.x, o.z - c.z) > 40))
  .sort((p, q) => Math.hypot(p.x - g.player.x, p.z - g.player.z) - Math.hypot(q.x - g.player.x, q.z - g.player.z))
armed(() => {
  const A = make()
  const mark = (name) => open.marks.push({ name, n: A.log.length, state: stateOf(A) })
  const stand = (x, z) => A.teleport(x, ground.surface(x, z), z)
  const coast = (s) => { for (let k = 0; k < s; k++) A.update(1) }
  const sv = A.host.survivorPlace()

  stand(sv.x + 2, sv.z)
  A.speak('survivor'); A.choose('survivor', 'answer:come'); A.choose('survivor', 'open'); A.speak('survivor')
  A.slots(2)
  stand(sv.x, sv.z)
  A.warm()
  coast(COAST_S)
  mark('an hour at the cove')

  let enc = null
  A.wild.onEncounter((e) => { enc = e })
  for (const c of lone(A).slice(0, 6)) {
    if (A.fight.on) break
    stand(c.x + 1.5, c.z)
    for (let n = 0; n < 200 && !A.fight.on; n++) A.update(0.1)
  }
  check(A.fight.on && enc !== null, 'a lone wild creature met at the cove starts a fight', enc ? `${enc.form} L${enc.level}` : 'none')
  mark('fight begun')
  const steps = fightOut(A, (s) => { if (s === 3) mark('three buttons into the fight') })
  check(!A.fight.on, `the fight ran to its end in ${steps} steps`, A.fight.on ? JSON.stringify(A.fight.session.view().buttons.map((b) => `${b.id}${b.enabled ? '' : '-'}`)) : `party ${A.party.creatures.size}, hp ${A.health.hp}`)
  mark('fight over')

  const bed = hutLayout(pkg.world.places.hut).beds[0]
  A.teleport(bed.x + 1, bed.floor, bed.z)
  A.sleep(0)
  coast(COAST_S)
  mark('slept, then an hour at the hut')
  open.log = JSON.parse(JSON.stringify(A.log))
  check(A.clock.elapsed > 24, `the opening spans ${A.clock.elapsed.toFixed(1)} game hours and ${open.log.length} events`, [...new Set(open.log.map((e) => e.type))].join())
})
console.log(`  checkpoints: ${open.marks.map((m) => `${m.name} @${m.n}`).join(', ')}`)

{
  const { T, diverged } = replay(make(), open.log, open.marks)
  check(diverged.length === 0, 'a twin fed the opening\'s log holds the same clock, player, creatures, groups, fight and save at every checkpoint', diverged.join())
  const last = open.marks.at(-1)
  check(stateOf(T) === last.state, `the opening's final states are byte-identical: ${last.state.length} bytes covering ${JSON.parse(last.state).wild.length} creatures and ${JSON.parse(last.state).groups.reduce((n, g) => n + g.length, 0)} dealt groups`)
  // A twin that misses one tick of the first hour must show up, or the comparison proves nothing.
  const hole = open.log.findIndex((e, k) => k > 3 && e.type === 'tick')
  const missed = replay(make(), open.log, open.marks, { skip: hole })
  check(missed.diverged.length > 0, 'a twin that misses one tick event diverges from the local game', `event ${hole}: ${missed.diverged.join('; ')}`)
}

// ---- the late game, from a save that holds a strong creature, a Water creature, coins and all but one of the guardians the swim quest asks
const { room: swimRoom, after } = swimQuestOf(pkg.world)
const WATER_FORM = Object.values(FORMS).find((f) => f.tier === 'H' && f.stage === 0 && f.elements.includes('Water')).form
const seedDoc = armed(() => {
  const g = make()
  const clean = g.guardians.roster.filter((q) => !q.corrupt).sort((a, b) => a.level - b.level || a.id - b.id)
  for (const q of clean.slice(1, after)) g.progress.beat(q.id, pkg.world.content)
  g.party.syncSlots(4)
  g.party.add(starterForm(SEED), 100, 50)
  g.party.add(WATER_FORM, 30, 50)
  g.party.add(APEXES[0].form, 60, 80) // the last plate: the others are lit in the save
  for (const a of APEXES.slice(1)) g.progress.touched.add(a.biome)
  g.purse = give(g.purse, { [SLOT_RELIC]: 1 }, 1000)
  return { text: JSON.stringify(g.snapshot()), first: clean[0] }
})
// The swim quest is the whole room (swim.js): her spot is its first standable column.
const swimHome = (() => {
  const [x0, z0, x1, z1] = ground.bounds(swimRoom), at = ground.standable(swimRoom)
  for (let x = Math.ceil(x0); x <= x1; x += 2) for (let z = Math.ceil(z0); z <= z1; z += 2) { const y = at(x, z); if (y !== null) return { x, y, z } }
  throw new Error(`twins: swimquest room ${swimRoom} has no standable column`)
})()

const late = { marks: [], log: null, savedAt: -1, saved: null }
const LATE_TYPES = ['hurt', 'town-talk', 'buy-slot', 'open-chest', 'take-from-chest', 'tend', 'challenge', 'swimquest', 'door-touch', 'vault-open', 'portal-cast', 'portal-enter', 'portal-travel']
armed(() => {
  const A = make(memory(seedDoc.text))
  check(A.progress.guardians.size === after - 1 && A.party.creatures.size === 4 && A.purse.coins >= 1000, `the late game loads from its save: ${A.progress.guardians.size} guardians beaten, ${A.party.creatures.size} creatures, ${A.purse.coins} coins`)
  const mark = (name) => late.marks.push({ name, n: A.log.length, state: stateOf(A) })
  const stand = (x, z) => A.teleport(x, ground.surface(x, z), z)
  const at = new Map(townStations(A).map((s) => [s.id, s]))
  const elder = elderOf(A)

  stand(elder.x + 2, elder.z)
  A.warm()
  for (let k = 0; k < COAST_S / 6; k++) A.update(1)
  check(!A.fight.on, `${COAST_S / 6} one-second ticks by the elder start no fight`)
  A.apply({ type: 'town-talk', id: elder.id })
  A.apply({ type: 'hurt', n: 20 })
  stand(at.get('enchanter').x, at.get('enchanter').z)
  A.apply({ type: 'buy-slot' })
  stand(at.get('handler').x, at.get('handler').z)
  A.apply({ type: 'tend' })
  const box = A.chests.list.find((c) => c.key[2] === 0)
  stand(box.x, box.z)
  A.apply({ type: 'take-from-chest', key: box.key, slot: A.apply({ type: 'open-chest', key: box.key }).at(-1).slot })
  mark('the first town\'s services, and a relic from a chest')

  const g = seedDoc.first
  A.teleport(g.x, g.y, g.z)
  A.challenge(g.id)
  mark('guardian challenged')
  const steps = fightOut(A, (s) => { if (s === 1) mark('two buttons into the guardian fight') })
  check(!A.fight.on && A.progress.guardians.has(g.id), `the guardian ${g.form} L${g.level} at door ${g.id} is beaten in ${steps} buttons`)
  mark('guardian beaten')

  const inn = bedAt(pkg.world, innBed(A))
  A.teleport(inn.x + 1, inn.floor, inn.z)
  A.sleep(innBed(A))
  late.savedAt = A.log.length
  late.saved = A.store.read()
  mark('slept at the inn')

  A.teleport(swimHome.x, swimHome.y, swimHome.z)
  check(swimRefusal(A) === null, 'in the swim room with a Water creature out and the guardians beaten, the quest is open', String(swimRefusal(A)))
  A.apply({ type: 'swimquest' })
  const { vault, portals } = pkg.world.places
  A.teleport(vault.x, vault.y, vault.z)
  A.apply({ type: 'door-touch', id: [...A.party.creatures.values()].find((c) => c.form === APEXES[0].form).id })
  A.apply({ type: 'vault-open' })
  const door = portals.find((p) => casters(A, p).length > 0)
  check(door !== undefined, 'a creature of the late game party knows a move that answers some portal\'s seal', [...A.party.creatures.values()].map((c) => `${c.form}: ${c.moves.join('/')}`).join('; '))
  A.teleport(door.x, door.y, door.z)
  const { id: caster, move } = casters(A, door)[0]
  A.apply({ type: 'portal-cast', id: door.id, creature: caster, move })
  A.apply({ type: 'portal-enter', id: door.id })
  check(A.travel !== null && A.player.x > 1000, 'entering an opened portal puts her in the travelspace')
  A.apply({ type: 'portal-travel', to: door.id })
  check(A.travel === null && A.progress.portals.has(door.id) && A.progress.unlocks.swim && A.progress.unlocks.parasail, 'the late game ends with the portal open, back on the island, swim and the parasail unlocked')
  mark('the Vault opened and a portal cast, entered and left')
  late.log = JSON.parse(JSON.stringify(A.log))
  const types = new Set(late.log.map((e) => e.type))
  check(LATE_TYPES.every((t) => types.has(t)), `the late game's ${late.log.length} events hold every late event type`, LATE_TYPES.filter((t) => !types.has(t)).join() || [...types].join())
})
console.log(`  checkpoints: ${late.marks.map((m) => `${m.name} @${m.n}`).join(', ')}`)

{
  const { T, diverged, captured } = replay(make(memory(seedDoc.text)), late.log, late.marks, { capture: late.savedAt })
  check(diverged.length === 0, 'a twin fed the late game\'s log holds the same state at every checkpoint', diverged.join())
  const last = late.marks.at(-1)
  check(stateOf(T) === last.state, `the late game's final states are byte-identical: ${last.state.length} bytes`)
  check(captured !== null && captured === late.saved, 'the twin\'s inn save is byte-identical to the local game\'s', `${late.saved.length} bytes`)

  // Two games loaded from the inn's save (one each side's) and fed the rest of the log end byte-identical, and with the save of the game that never stopped.
  const rest = late.log.slice(late.savedAt)
  const resume = (text) => armed(() => { const R = make(memory(text)); for (const ev of rest) R.apply(ev); return R })
  const R1 = resume(late.saved), R2 = resume(captured)
  check(stateOf(R1) === stateOf(R2), `two games loaded from the inn's save and fed the last ${rest.length} events end byte-identical`)
  check(JSON.stringify(R1.snapshot()) === JSON.stringify(JSON.parse(last.state).save), 'a game resumed from the inn\'s save ends with the same save as the one that never stopped', differing(JSON.stringify(R1.snapshot()), JSON.stringify(JSON.parse(last.state).save)))

  const hole = late.log.findIndex((e) => e.type === 'buy-slot')
  let missed // a later event the twin can no longer take diverges as surely as a differing state
  try { missed = replay(make(memory(seedDoc.text)), late.log, late.marks, { skip: hole }) } catch (e) { missed = { diverged: [e.message] } }
  check(missed.diverged.length > 0, 'a twin that misses the buy-slot event diverges from the local game', `event ${hole}: ${missed.diverged.join('; ')}`)
}

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
