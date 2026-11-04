// Room time and room sleep (design/pocket/systems/v5-client.md Netplay: two browsers, steps 1 and 2): two PocketGames in one relay room at different frame rates and join times hold the same clock, dealt wild groups and creatures at the same room second, a shared sleep leaves the clock to the relay, and a log carrying the room's `now` replays to the same state. A game that sums frames instead (no `now`) must diverge, so the comparison is shown able to fail.
//
//   node scripts/check-game-room.mjs

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readPackage } from './lib/world-package.mjs'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { bedAt } from '../src/game/play/rest.js'
import { timeOf } from '../src/pocket/wild-world.js'
import { hutLayout } from '../src/v2/layers/hut.js'
import { decodeRaster, rasterAt } from '../src/world/raster.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const ROOT = resolve(import.meta.dirname, '..')
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'public/creatures/roster/roster.json'), 'utf8')).forms
const CELLS = 3
const ANCHOR_MS = 1_000_000
const ROOM_S = 125 // two game hours at one real minute each
const POS_M = 0.05

const pkg = readPackage()
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const ground = worldGround(pkg)
const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }

/** A game in the room: `at` is the relay's ms, set by the driver before each frame. */
function joined({ anchorMs = ANCHOR_MS, skipHours = 0 } = {}) {
  const g = new PocketGame({ world: { ...pkg.world, seed: 1 }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save: memory(), bodies, cover, corrupt })
  const wire = { at: anchorMs }
  g.room = { live: () => true, now: () => wire.at }
  g.apply({ type: 'room-clock', anchorMs, skipHours })
  return { g, wire }
}

const spot = pkg.world.places.wreck
const stand = (g) => g.teleport(spot.x, ground.surface(spot.x, spot.z), spot.z)

/** Frames of about `dt` seconds from room second `from` to exactly `to`, the last one clipped; each frame ends on a whole millisecond of the relay's clock. */
function run({ g, wire }, from, to, dt, summed = false) {
  let ms = Math.round(from * 1000)
  const end = Math.round(to * 1000)
  while (ms < end) {
    const next = Math.min(end, ms + Math.max(1, Math.round(dt * 1000)))
    const step = (next - ms) / 1000
    ms = next
    wire.at = ANCHOR_MS + ms
    if (summed) g.apply({ type: 'tick', dt: step })
    else g.update(step)
  }
}

function view(g) {
  const { x, z } = g.player, C = g.wild.cell, i0 = Math.floor(x / C), j0 = Math.floor(z / C), t = timeOf(g.clock)
  const groups = []
  for (let j = j0 - CELLS; j <= j0 + CELLS; j++) for (let i = i0 - CELLS; i <= i0 + CELLS; i++) groups.push(g.wild.groups(i, j, t))
  return { seconds: g.clock.seconds, hour: g.clock.hour, time: t, groups: JSON.stringify(groups), creatures: g.wild.dump() }
}

function differ(a, b) {
  const out = []
  if (Math.abs(a.seconds - b.seconds) > 1e-6) out.push(`seconds ${a.seconds} vs ${b.seconds}`)
  if (Math.abs(a.hour - b.hour) > 1e-9) out.push(`hour ${a.hour} vs ${b.hour}`)
  if (JSON.stringify(a.time) !== JSON.stringify(b.time)) out.push('wild time')
  if (a.groups !== b.groups) out.push('dealt groups')
  const ids = (v) => v.creatures.map((c) => `${c.id}|${c.species}|${c.level}|${c.state}`).join()
  if (ids(a) !== ids(b)) out.push(`creatures ${a.creatures.length} vs ${b.creatures.length}`)
  else for (let k = 0; k < a.creatures.length; k++) {
    const d = Math.hypot(a.creatures[k].x - b.creatures[k].x, a.creatures[k].z - b.creatures[k].z)
    if (d > POS_M) { out.push(`${a.creatures[k].id} ${d.toFixed(2)} m apart`); break }
  }
  return out
}

// ---- time: A at 30 fps from the start, B at 17 fps from 40 s in; both read the room's second
const A = joined(), B = joined()
stand(A.g); stand(B.g)
A.g.warm(); B.g.warm()
run(A, 0, 40, 1 / 30)
run(B, 40, 40, 1 / 17)
run(A, 40, ROOM_S, 1 / 30)
run(B, 40, ROOM_S, 1 / 17)
const a = view(A.g), b = view(B.g)
check(Math.abs(a.seconds - ROOM_S) < 1e-9, `a game at 30 fps reads room second ${ROOM_S}`, String(a.seconds))
check(Math.floor(a.hour) !== Math.floor(joined().g.clock.hour), `the run crosses game hours: ${joined().g.clock.hour.toFixed(2)} to ${a.hour.toFixed(2)}`)
const d = differ(a, b)
check(d.length === 0, `30 fps from the start and 17 fps joined 40 s late agree on the clock, ${JSON.parse(a.groups).flat().length} dealt groups and ${a.creatures.length} creatures`, d.join('; '))

// A game that sums frames reads the second its last frame lands on, so frame rates split the room.
const S1 = joined(), S2 = joined()
stand(S1.g); stand(S2.g)
S1.g.warm(); S2.g.warm()
run(S1, 0, ROOM_S, 1 / 30, true)
run(S2, 0, ROOM_S - 0.5, 1 / 17, true)
check(differ(view(S1.g), view(S2.g)).length > 0, 'two games summing frames to different last frames diverge, so the comparison can fail', differ(view(S1.g), view(S2.g)).join('; '))

// A twin fed A's log, as the relay-free replay of one client, holds A's state.
const log = JSON.parse(JSON.stringify(A.g.log))
const T = new PocketGame({ world: { ...pkg.world, seed: 1 }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save: memory(), bodies, cover, corrupt })
for (const ev of log) T.apply(ev)
check(JSON.stringify(view(T)) === JSON.stringify(a), `a twin fed the room game's ${log.length}-event log (ticks carry the room's now) ends in the same view`)
check(log.some((e) => e.type === 'tick' && Number.isFinite(e.now)) && log.some((e) => e.type === 'room-clock'), 'the log holds room-clock and ticks with now')

// ---- sleep: the clock stays with the relay until it moves
{
  const bed = hutLayout(pkg.world.places.hut).beds[0]
  const R = joined(), P = joined()
  for (const { g } of [R, P]) g.teleport(bed.x + 1, bed.floor, bed.z)
  run(R, 0, 10, 1 / 20); run(P, 0, 10, 1 / 20)
  const before = R.g.clock.seconds
  const hours = R.g.sleep(0)
  check(R.g.clock.seconds === before && R.g.sleeping !== null && R.g.sleeping.hours === hours, `a sleep in a room passes ${hours.toFixed(1)} hours without moving the clock`, `seconds ${before} to ${R.g.clock.seconds}`)
  check(R.g.log.at(-1).room === true && R.g.player.x === bedAt(pkg.world, { place: 'hut', bed: 0 }).x, 'the sleep event carries room and lays her at the bed')
  // The relay grants the skip (asleep everywhere): every client adopts it by the room-clock event and wakes.
  for (const { g } of [R, P]) g.apply({ type: 'room-clock', anchorMs: ANCHOR_MS, skipHours: hours })
  R.g.apply({ type: 'wake' })
  run(R, 10, 11, 1 / 20); run(P, 10, 11, 1 / 20)
  check(R.g.sleeping === null && Math.abs(R.g.clock.hour - P.g.clock.hour) < 1e-9 && R.g.clock.seconds === P.g.clock.seconds, `after the relay's skip the sleeper and a waker read the same hour ${R.g.clock.hour.toFixed(2)}`)
  const local = new PocketGame({ world: { ...pkg.world, seed: 1 }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save: memory(), bodies, cover, corrupt })
  local.teleport(bed.x + 1, bed.floor, bed.z)
  local.sleep(0)
  check(local.clock.skips === 1 && local.sleeping === null && local.log.at(-1).room === false, 'a sleep with no room skips the clock itself')
}

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
