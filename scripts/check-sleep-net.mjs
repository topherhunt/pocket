// Two real Netplay clients against the real relay, each asleep in a different house: the room's clock moves by exactly SLEEP.hours, and only once both sleep.
//
//   node scripts/check-sleep-net.mjs
//
// The houses are far apart in the world (a house is built at its own offset), the case where a relay or a client that only counted peers nearby, or in its own layer, would leave both asleep and the clock still.

import { spawn } from 'node:child_process'
import { Netplay } from '../src/net.js'
import { RoomSleep, SLEEP } from '../src/v2/vitals.js'

if (!globalThis.WebSocket) throw new Error('check-sleep-net requires a Node version with the WebSocket client (Node 22+)')
globalThis.location = { protocol: 'http:', host: '127.0.0.1' }

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const port = 34131
const server = spawn(process.execPath, ['server/src/main.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'] })
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const clients = []
try {
  await wait(250)
  const houseAt = (x, y, z) => Array.from({ length: 21 }, (_, i) => (i === 0 ? x : i === 1 ? y : i === 2 ? z : i % 7 === 6 ? 1 : 0))
  const make = (pose) => {
    const netplay = new Netplay({ room: 'check-sleep-net', url: `ws://127.0.0.1:${port}/ws` })
    const c = { netplay, pose, sleeps: false, roomSleep: new RoomSleep(), asked: [], events: [] }
    clients.push(c)
    return c
  }
  const a = make(houseAt(-3000, 40, 5200))
  const b = make(houseAt(7200, 40, -900))
  const frame = () => {
    const now = performance.now()
    for (const c of clients) {
      const n = c.netplay
      n.asleep = c.sleeps
      n.sendPose(c.pose, [false, false], now)
      n.update(now)
      const r = c.roomSleep.step(now, { asleep: c.sleeps, selfId: n.id, peers: [...n.peers.values()], skipHours: n.time === null ? null : n.time.skipHours })
      if (typeof r === 'number') { c.asked.push(r); n.sendClock(r) } else if (r !== null) c.events.push(r)
    }
  }
  const run = async (ms, until = () => false) => {
    for (const end = performance.now() + ms; performance.now() < end && !until();) { frame(); await wait(25) }
  }
  await run(4000, () => a.netplay.time !== null && b.netplay.time !== null && a.netplay.peers.size === 1 && b.netplay.peers.size === 1)
  check(a.netplay.peers.size === 1 && b.netplay.peers.size === 1, 'each house sees the other player', `${a.netplay.peers.size} and ${b.netplay.peers.size}`)
  const start = a.netplay.time.skipHours

  a.sleeps = true
  await run(1500)
  check(a.netplay.time.skipHours === start && b.netplay.time.skipHours === start, 'one asleep, one awake: the clock stands')
  check(b.netplay.peers.get(a.netplay.id).asleep === true, 'the sleeper in the other house is seen asleep')

  b.sleeps = true
  await run(5000, () => a.netplay.time.skipHours !== start && b.netplay.time.skipHours !== start)
  check(a.netplay.time.skipHours === start + SLEEP.hours && b.netplay.time.skipHours === start + SLEEP.hours, `both asleep in different houses: the room's clock moves exactly ${SLEEP.hours} h`, `a ${a.netplay.time.skipHours - start} h, b ${b.netplay.time.skipHours - start} h`)
  const leader = a.netplay.id < b.netplay.id ? a : b
  check(leader.asked.length >= 1 && (leader === a ? b : a).asked.length === 0, 'only the lowest id asked the relay')
  await run(1500)
  check(a.netplay.time.skipHours === start + SLEEP.hours, 'the skip lands once per shared sleep', `${a.netplay.time.skipHours - start} h`)
} finally {
  for (const c of clients) { c.netplay.closed = true; c.netplay.socket?.close(); clearTimeout(c.netplay.pingTimer) }
  server.kill()
}
if (failures) { console.error(`\n${failures} FAIL`); process.exit(1) }
console.log('\nsleep net: all ok')
process.exit(0)
