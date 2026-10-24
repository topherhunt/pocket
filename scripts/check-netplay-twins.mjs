// Two clients of the wild roster must see the same world: the headless half of the netplay twin harness (design/pocket/systems/netplay.md, "Twin clients").
//
//   node scripts/check-netplay-twins.mjs
//
// Two WildWorlds stand in for two clients that differ in everything local -- where the player stands, frame rate, how long they have been in the room, whether they provoked anything -- and are compared on what both would draw at the same room time.
// First a static audit: the sources that carry shared creatures may reach for local randomness or the wall clock only where the design says a roll is one client's to make and announce.
// Needs `npm run bake:v3`. scripts/check-netplay-browser.mjs runs the same comparison on two live pages.

import { readFileSync } from 'node:fs'

import { WILD } from '../src/pocket/wild-world.js'
import { loadWildIsland } from './lib/wild-island.mjs'
import { wildNetLayer } from '../src/v2/wild-net.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// --- static audit -------------------------------------------------------------------------------------------------
// file -> [count of Math.random / Date.now / performance.now uses, why those are one client's own]. A new use fails until it is argued here.
const LOCAL = {
  'src/v2/render/wild-striders.js': [12, 'rolls on a strider this client owns and announces (panic, shy, balk, shake), or a voice and an idle sway only its own ear and eye can compare'],
  'src/v2/render/townsfolk.js': [5, 'a startled tied strider is announced; a greeting is aimed at the local player\'s head'],
}
const SHARED = [
  'src/pocket/wild-world.js', 'src/pocket/spawn.js', 'src/pocket/encounter.js', 'src/pocket/netplay.js', 'src/pocket/shared-fight.js', 'src/pocket/combat.js', 'src/sim/score.js', 'src/v2/creature-net.js',
  'src/v2/render/wildlife.js', 'src/v2/render/snowmen.js', 'src/v2/render/hobs.js', 'src/v2/render/villagers.js',
  'src/v2/render/wild-striders.js', 'src/v2/render/townsfolk.js',
]
for (const file of SHARED) {
  const code = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const uses = (code.match(/Math\.random|Date\.now|performance\.now/g) ?? []).length
  const [allowed, why] = LOCAL[file] ?? [0, 'none']
  check(uses === allowed, `${file}: ${allowed} local random or clock reads (${why})`, uses === allowed ? '' : `found ${uses}`)
}

// --- the wild roster, twice ---------------------------------------------------------------------------------------
const island = await loadWildIsland()
const SECONDS_PER_HOUR = 150
const timeAt = (s, hour0) => {
  const elapsed = hour0 + s / SECONDS_PER_HOUR
  const day = Math.floor(elapsed / 24)
  return { day, hour: elapsed - day * 24, seconds: s }
}
const T0 = 5000
const HOME = { x: 0, z: 0 }

/** A client: its own world, standing at `at`, stepping `rate` frames a second from `from`. */
class Client {
  constructor(at, rate, hour0, from) {
    this.world = island.newWorld()
    this.at = at
    this.dt = 1 / rate
    this.hour0 = hour0
    this.t = from
    this.world.warm({ ...at, yaw: 0 }, timeAt(from, hour0))
  }

  runTo(until, at = this.at) {
    this.at = at
    while (this.t + this.dt <= until + 1e-9) {
      this.t += this.dt
      this.world.update({ ...this.at, yaw: 0 }, timeAt(this.t, this.hour0), this.dt)
    }
    // End on the room time asked for, not the last whole frame before it: a walker moves up to its speed x one frame between two clients' last frames.
    if (until - this.t > 1e-9) {
      const rest = until - this.t
      this.t = until
      this.world.update({ ...this.at, yaw: 0 }, timeAt(this.t, this.hour0), rest)
    }
  }

  /** Every settled creature within `r` m of `around`, by id. */
  seen(around, r) {
    return new Map(this.world.creatures.filter((c) => c.dying === null && c.mode !== 'gone' && Math.hypot(c.x - around.x, c.z - around.z) <= r).map((c) => [c.id, c]))
  }
}

const TOL_M = 0.05
/** What differs between what two clients draw of the creatures round `around`: ids one lacks, and species, level, mode, clip or place that disagree. */
function differ(a, b, around, r) {
  const A = a.seen(around, r), B = b.seen(around, r)
  const bad = []
  // A creature a player has alarmed, chased off or been caught by is that client's to show; the night's predators come to a standing player,
  // until it has eased back onto the schedule (WildWorld.interrupts / applyInterrupt carry that to a peer).
  const provoked = (c) => c.mode !== 'wander' || c.rejoin !== null || Math.hypot(c.off.x, c.off.z) > 0.05
  for (const [id, x] of A) if (!B.has(id) && !provoked(x)) bad.push(`${id} only on A`)
  for (const [id, y] of B) if (!A.has(id) && !provoked(y)) bad.push(`${id} only on B`)
  for (const [id, x] of A) {
    const y = B.get(id)
    if (!y || provoked(x) || provoked(y)) continue
    if (x.form !== y.form || x.level !== y.level) bad.push(`${id} is ${x.form} L${x.level} on A, ${y.form} L${y.level} on B`)
    else if (x.mode !== y.mode || x.anim !== y.anim) bad.push(`${id} ${x.mode}/${x.anim} on A, ${y.mode}/${y.anim} on B`)
    else if (Math.hypot(x.x - y.x, x.z - y.z) > TOL_M) bad.push(`${id} ${Math.hypot(x.x - y.x, x.z - y.z).toFixed(2)} m apart`)
  }
  return { n: A.size, bad }
}
const report = (label, d) => check(d.n > 10 && d.bad.length === 0, label, d.bad.length ? `${d.bad.length} differ, e.g. ${d.bad.slice(0, 3).join('; ')}` : `${d.n} creatures`)

// Standing 60 m apart, frame rates 60 and 17, B walked into the room 10 minutes after A.
{
  const A = new Client(HOME, 60, 14, T0)
  A.runTo(T0 + 600)
  const B = new Client({ x: 60, z: 0 }, 17, 14, T0 + 600)
  A.runTo(T0 + 660)
  B.runTo(T0 + 660)
  report('afternoon: a client that joined ten minutes late draws the same creatures in the same places and clips', differ(A, B, { x: 30, z: 0 }, 160))
}

// A stays through dusk into the night; B arrives in the dead of night. Nest guards bed down at night and everything else is afoot, the same on both.
{
  const hour0 = 15
  const A = new Client(HOME, 30, hour0, T0)
  A.runTo(T0 + SECONDS_PER_HOUR * 9)
  const B = new Client({ x: 40, z: 20 }, 30, hour0, T0 + SECONDS_PER_HOUR * 9)
  A.runTo(T0 + SECONDS_PER_HOUR * 9 + 5)
  B.runTo(T0 + SECONDS_PER_HOUR * 9 + 5)
  report('night: a client that stayed through dusk and one that arrived at midnight draw the same creatures, guards abed and the rest afoot', differ(A, B, { x: 20, z: 10 }, 120))
}

// ... and on through the morning.
{
  const hour0 = 20
  const A = new Client(HOME, 30, hour0, T0)
  A.runTo(T0 + SECONDS_PER_HOUR * 16)
  const B = new Client({ x: -30, z: 30 }, 30, hour0, T0 + SECONDS_PER_HOUR * 16)
  A.runTo(T0 + SECONDS_PER_HOUR * 16 + 5)
  B.runTo(T0 + SECONDS_PER_HOUR * 16 + 5)
  report('morning: a client that slept through the night in the world and one that arrived at noon draw the same creatures', differ(A, B, { x: 0, z: 15 }, 120))
}

// A's player walks up to a creature at night and alarms it, then leaves; once it has calmed it is back on the room's schedule on both clients.
{
  const hour0 = 1
  const A = new Client(HOME, 30, hour0, T0)
  const B = new Client({ x: 140, z: 0 }, 30, hour0, T0)
  // A fight she is drawn into ends at once: the pack is let go.
  A.world.onEncounter((e) => A.world.release(e.pack.map((p) => p.id)))
  A.runTo(T0 + 20)
  B.runTo(T0 + 20)
  const near = A.world.creatures.filter((c) => c.mode === 'wander' && !c.resting).sort((x, y) => Math.hypot(x.x, x.z) - Math.hypot(y.x, y.z))[0]
  check(!!near, 'night: there are creatures afoot near the origin to alarm')
  A.runTo(T0 + 21, { x: near.x + 1.5 * Math.cos(near.heading), z: near.z + 1.5 * Math.sin(near.heading) })
  check(near.mode !== 'wander' || near.calmUntil > 0, 'night: her stepping up in front of it alarms it', near.mode)
  A.runTo(T0 + 120, { x: near.x - 150, z: near.z })
  A.runTo(T0 + 120 + WILD.calmS + 5)
  B.runTo(T0 + 120 + WILD.calmS + 5)
  check(near.mode === 'wander' && Math.hypot(near.off.x, near.off.z) < 0.05, 'night: the one she alarmed has gone back to its schedule', `mode ${near.mode} off ${Math.hypot(near.off.x, near.off.z).toFixed(2)} dying ${near.dying}`)
  const d = differ(A, B, near, 60)
  check(d.n > 0 && d.bad.length === 0, 'night: creatures A alarmed and left are back on the room\'s schedule, as they are for B', d.bad.length ? `${d.bad.length} differ, e.g. ${d.bad.slice(0, 3).join('; ')}` : `${d.n} creatures`)
}

// A pulls a creature off the schedule and lets it go; B, who is elsewhere, adopts A's interrupt record and the creature rejoins the schedule in the same places on both.
{
  const hour0 = 1
  const A = new Client(HOME, 30, hour0, T0)
  const B = new Client({ x: 140, z: 0 }, 17, hour0, T0)
  A.world.onEncounter((e) => A.world.release(e.pack.map((p) => p.id)))
  A.runTo(T0 + 20)
  B.runTo(T0 + 20)
  const near = A.world.creatures.filter((c) => c.mode === 'wander' && !c.resting).sort((x, y) => Math.hypot(x.x, x.z) - Math.hypot(y.x, y.z))[0]
  const away = { x: near.x - 150, z: near.z }
  let t = T0 + 20
  A.runTo(++t, { x: near.x + 1.5 * Math.cos(near.heading), z: near.z + 1.5 * Math.sin(near.heading) })
  while (near.rejoin === null && t < T0 + 60) A.runTo(++t, away)
  check(near.rejoin !== null, 'interrupt: a creature A let go of is easing back to its schedule', `mode ${near.mode}`)
  B.runTo(t)
  const bc = B.world.byId.get(near.id)
  const before = Math.hypot(near.x - bc.x, near.z - bc.z)
  const rec = A.world.interrupts().find((r) => r.id === near.id)
  check(!!rec && rec.releasedAt !== null && rec.dur >= 10 && rec.dur <= 30, 'interrupt: the record names the creature, when it was let go and a 10 to 30 s catch-up', JSON.stringify(rec))
  check(before > 0.5, 'interrupt: before B adopts the record B draws the creature elsewhere', `${before.toFixed(2)} m apart`)
  const wire = []
  wildNetLayer(A.world).pending(wire)
  const anchor = JSON.parse(JSON.stringify(wire.find((a) => a[0] === `wc:${near.id}`)))
  check(/^[a-z0-9:,-]{1,32}$/.test(anchor[0]) && JSON.stringify(anchor).length <= 256, 'interrupt: the record goes as a relay anchor the server accepts (key alphabet, 256 bytes)', JSON.stringify(anchor))
  wildNetLayer(B.world).apply(anchor)
  let worst = 0, speedMax = 0, last = { x: near.x, z: near.z }
  for (let k = 1; k <= 35; k++) {
    A.runTo(t + k, away)
    B.runTo(t + k)
    worst = Math.max(worst, Math.hypot(near.x - bc.x, near.z - bc.z))
    speedMax = Math.max(speedMax, Math.hypot(near.x - last.x, near.z - last.z))
    last = { x: near.x, z: near.z }
  }
  check(worst <= TOL_M, 'interrupt: after B applies the record both clients report the creature at the same place for the next 35 s', `worst ${worst.toFixed(3)} m`)
  check(near.rejoin === null && Math.hypot(near.off.x, near.off.z) === 0, 'interrupt: the creature is back on the schedule once the catch-up has run', `off ${Math.hypot(near.off.x, near.off.z).toFixed(2)}`)
  check(speedMax < 3, 'interrupt: it never beelines back, moving under 3 m a second all the way', `${speedMax.toFixed(2)} m/s`)
}

console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
