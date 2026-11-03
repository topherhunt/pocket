// Netplay readiness (design/pocket/systems/v5-client.md Principles "Built for netplay", M4's twins gate in node): two PocketGames over the same baked package and seed, one fed local inputs and the other the JSON-round-tripped event log those inputs produced, hold the same wild groups, fight state and save at every checkpoint over more than a game day. A twin that misses one event must diverge, so the comparison is shown able to fail. While the games run, Math.random, Date.now and performance.now throw; a static scan reads src/game/play for the same tokens.
//
//   node scripts/check-game-twins.mjs

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { readPackage } from './lib/world-package.mjs'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { timeOf } from '../src/pocket/wild-world.js'
import { rasterAt } from '../src/world/raster.js'
import { hutLayout } from '../src/v2/layers/hut.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const ROOT = resolve(import.meta.dirname, '..')
const SEED = 1
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'public/creatures/roster/roster.json'), 'utf8')).forms
const COAST_S = 3600 // one game hour is one real minute: 3600 one-second ticks
const CELLS = 3

// ---- static scan: nothing under src/game/play reads an unseeded or wall-clock source
const FORBIDDEN = /Math\.random|Date\.now|performance\.now|new Date\b/
const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith('.js') ? [join(dir, f)] : []))
const bare = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1')
const hits = files(resolve(ROOT, 'src/game/play')).filter((f) => FORBIDDEN.test(bare(readFileSync(f, 'utf8'))))
check(hits.length === 0, `no file under src/game/play reads Math.random, Date.now, performance.now or new Date: ${files(resolve(ROOT, 'src/game/play')).length} files scanned`, hits.join())

// ---- the world twice, as two clients would load it
const load = () => {
  const pkg = readPackage()
  const ground = worldGround(pkg)
  const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
  return { pkg, ground, make: () => new PocketGame({ world: { ...pkg.world, seed: SEED }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save: { read: () => null, write() {} }, bodies, cover }) }
}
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

// ---- the local session: talk, an hour at the cove, a lone creature met and fought through its buttons, the hut bed, another hour
const real = { random: Math.random, now: Date.now, perf: performance.now }
const trap = (what) => () => { throw new Error(`${what} read while the games run`) }
const arm = () => { Math.random = trap('Math.random'); Date.now = trap('Date.now'); performance.now = trap('performance.now') }
const disarm = () => { Math.random = real.random; Date.now = real.now; performance.now = real.perf }

// One button per call, chosen from the fight's own view: tame when offered (win or lose, the roll ends the fight), else done, the first target, the first move, hold.
function fightPress(g) {
  const view = g.fight.session.view()
  const on = view.buttons.filter((x) => x.enabled)
  const tame = on.find((x) => x.id === 'tame')
  const pick = tame ?? on.find((x) => x.id === 'done') ?? on.find((x) => x.id.startsWith('tgt:')) ?? on.find((x) => x.id.startsWith('move:')) ?? on.find((x) => x.id === 'hold') ?? on[0]
  if (pick === undefined) throw new Error(`twins: no button in ${JSON.stringify(view)}`)
  g.press(pick.id)
}

const marks = []
let log = null
const lone = (g) => live(g).filter((c) => live(g).filter((o) => o.group === c.group).length === 1 && live(g).every((o) => o === c || Math.hypot(o.x - c.x, o.z - c.z) > 40))
  .sort((p, q) => Math.hypot(p.x - g.player.x, p.z - g.player.z) - Math.hypot(q.x - g.player.x, q.z - g.player.z))
let local = null
arm()
try {
  local = load()
  const A = local.make()
  const { ground } = local
  const mark = (name) => marks.push({ name, n: A.log.length, state: stateOf(A) })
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
  let rounds = 0
  while (A.fight.on && rounds < 80) {
    if (A.fight.session.mode === 'kneel') {
      const w = A.wild.byId.get(enc.id)
      A.apply({ type: 'move', x: w.x + 1, y: ground.surface(w.x + 1, w.z), z: w.z, yaw: A.player.yaw })
      A.apply({ type: 'pose', headY: 1.2, standY: 1.7 })
      for (let n = 0; n < 40 && A.fight.session.mode === 'kneel'; n++) A.update(0.1)
      A.apply({ type: 'pose', headY: 1.7, standY: 1.7 })
    } else fightPress(A)
    if (rounds++ === 3) mark('three buttons into the fight')
  }
  check(!A.fight.on, `the fight ran to its end in ${rounds} steps`, A.fight.on ? JSON.stringify(A.fight.session.view().buttons.map((b) => `${b.id}${b.enabled ? '' : '-'}`)) : `party ${A.party.creatures.size}, hp ${A.health.hp}`)
  mark('fight over')

  const bed = hutLayout(local.pkg.world.places.hut).beds[0]
  A.teleport(bed.x + 1, bed.floor, bed.z)
  A.sleep(0)
  coast(COAST_S)
  mark('slept, then an hour at the hut')
  log = JSON.parse(JSON.stringify(A.log))
  check(A.clock.elapsed > 24, `the session spans ${A.clock.elapsed.toFixed(1)} game hours and ${log.length} events`, [...new Set(log.map((e) => e.type))].join())
} finally {
  disarm()
}
console.log(`  checkpoints: ${marks.map((m) => `${m.name} @${m.n}`).join(', ')}`)

const differing = (a, b) => { const p = JSON.parse(a), q = JSON.parse(b); return Object.keys(p).filter((k) => JSON.stringify(p[k]) !== JSON.stringify(q[k])).join('+') }

// ---- the twin replays the log (arrays and numbers as the relay would carry them); `skip` withholds one event
function twin(skip = -1) {
  arm()
  try {
    const T = load().make()
    const diverged = []
    let at = 0
    for (const m of marks) {
      while (at < m.n) { if (at !== skip) T.apply(log[at]); at++ }
      const now = stateOf(T)
      if (now !== m.state) diverged.push(`${m.name} (${differing(m.state, now)})`)
    }
    return { T, diverged }
  } finally {
    disarm()
  }
}
const { T, diverged } = twin()
check(diverged.length === 0, 'a twin fed the event log holds the same clock, player, creatures, groups, fight and save at every checkpoint', diverged.join())
const last = marks.at(-1)
check(stateOf(T) === last.state, `the final states are byte-identical: ${last.state.length} bytes covering ${JSON.parse(last.state).wild.length} creatures and ${JSON.parse(last.state).groups.reduce((n, g) => n + g.length, 0)} dealt groups`)
check(JSON.stringify(T.snapshot()) === JSON.stringify(JSON.parse(last.state).save), 'the twin\'s save document equals the local game\'s')

// A twin that misses one tick of the first hour must show up, or the comparison proves nothing.
const hole = log.findIndex((e, k) => k > 3 && e.type === 'tick')
const missed = twin(hole)
check(missed.diverged.length > 0, 'a twin that misses one tick event diverges from the local game', `event ${hole}: ${missed.diverged.join('; ')}`)

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
