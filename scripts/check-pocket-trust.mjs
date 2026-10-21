// Holds src/pocket/trust.js to design/pocket/systems/trust.md: the event log, its wire form, the arrival rule along
// social ties, and that every client recomputes the same standing from it.
//
//   node scripts/check-pocket-trust.mjs

import { SPEED, arrival, createLog, decode, encode, heard, merge, network, standing } from '../src/pocket/trust.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (f) => { try { f() } catch { return true } return false }
const mins = (m) => Math.ceil(m / SPEED)

// A canyon pass at the origin. Two aeries, two glades, two villages, and a Rememberer city nobody trades with.
const places = {
  aerie1: { people: 'windsworn', x: 1300, z: 0 },
  aerie2: { people: 'windsworn', x: 1300, z: 5000 },
  glade1: { people: 'leafkin', x: -2600, z: 0 },
  glade2: { people: 'leafkin', x: -2600, z: -4000 },
  village1: { people: 'humans', x: -2600, z: 3000 },
  village2: { people: 'humans', x: 1000, z: 3000 },
  deep1: { people: 'rememberers', x: 0, z: 0 },
}
const net = network(places)
const sentinel = { npc: 'sentinel1', home: 'aerie1' }
const forager = { npc: 'forager1', home: 'glade1' }
const ev = (actor, seq, act, t, witnesses, extra = {}) => ({ actor, seq, act, t, x: 0, z: 0, place: null, subject: null, witnesses, ...extra })

// The done-when case. Weights are deliverable 3, so here a sealing weighs -10 with the Windsworn.
const weigh = (e, s) => (e.act === 'seal' && s.people === 'windsworn' ? -10 : 0)
const sealed = ev('p1', 0, 'seal', 100, [sentinel], { subject: 'foxmoth' })
const log = merge(createLog(), [sealed])
const home = 100 + mins(1300)
check(arrival(sealed, 'aerie1', net) === home, 'news reaches the witness\'s home after distance / walking speed', `${home}`)
check(standing(log, 'aerie1', home - 1, net, weigh) === 0, 'a sealing before a sentinel costs nothing before the news arrives')
check(standing(log, 'aerie1', home, net, weigh) === -10, 'and costs at the aerie the minute it does')
check(arrival(sealed, 'aerie2', net) === home + mins(5000), 'it spreads from there to the people\'s other settlements at walking speed')
check(['glade1', 'village1', 'deep1'].every((s) => arrival(sealed, s, net) === Infinity), 'the Windsworn trade with no one, so their news stays among the aeries')

const seen = ev('p2', 0, 'rescue', 0, [forager])
const toGlade = mins(2600)
check(arrival(seen, 'glade2', net) === toGlade + mins(4000), 'leafkin news reaches the other glade')
check(arrival(seen, 'village1', net) === toGlade + mins(3000), 'and crosses to the nearest human village by trade')
check(arrival(seen, 'village2', net) === toGlade + mins(3000) + mins(3600), 'and on to further villages through it, not directly')
check(arrival(seen, 'deep1', net) === Infinity && arrival(seen, 'aerie1', net) === Infinity, 'but never to a people with no ties to it')
check(net.minutes.every((row, i) => row.every((m, j) => m === net.minutes[j][i])), 'ties are symmetric')

const unseen = ev('p1', 1, 'seal', 200, [])
check(Object.keys(places).every((s) => arrival(unseen, s, net) === Infinity), 'an unwitnessed act reaches nowhere')

const twice = ev('p1', 2, 'seal', 300, [{ npc: 'sentinel2', home: 'aerie2' }, sentinel], { x: 1300, z: 4000 })
check(arrival(twice, 'aerie1', net) === 300 + mins(4000), 'witnesses from two aeries: each settlement hears from the first to reach it',
  `${arrival(twice, 'aerie1', net)}`)
check(standing(merge(createLog(), [twice]), 'aerie1', 1e9, net, weigh) === -10, 'and it counts once there')

// Netplay: two clients receive the same events in different orders and duplicated.
const events = [
  sealed, unseen, twice, seen,
  ev('p2', 1, 'show', 100, [sentinel], { subject: 'wind,flora', place: 'aerie1', x: 1300, z: 0 }),
  ev('a', 0, 'gift', 100, [sentinel], { subject: 'shiny' }),
]
const a = merge(createLog(), events)
const b = merge(merge(createLog(), [...events].reverse()), events.slice(0, 3))
const order = (l) => l.events.map((e) => `${e.actor}.${e.seq}`).join(' ')
check(order(a) === order(b), 'log order is the same however events arrive', order(a))
check(order(a) === 'p2.0 a.0 p1.0 p2.1 p1.1 p1.2', 'ordered by time, then actor, then seq')
const all = (e, s) => (e.act === 'rescue' ? 7 : e.act === 'gift' ? 3 : weigh(e, s))
const same = [0, 400, 1000, 2000, 5000].every((t) => Object.keys(places).every((s) => standing(a, s, t, net, all) === standing(b, s, t, net, all)))
check(same, 'both clients compute the same standing at every settlement and time')
check(heard(a, 'aerie1', 100, net).map((e) => e.act).join() === 'show', 'witnessed at the settlement itself: heard the same minute')

const wire = events.map(encode)
check(JSON.stringify(merge(createLog(), wire.map(decode)).events) === JSON.stringify(a.events), 'the wire form round-trips')
check(JSON.stringify(encode(merge(createLog(), [ev('p3', 0, 'help', 5, [{ npc: 'b', home: 'glade1' }, { npc: 'a', home: 'glade1' }])]).events[0])) ===
  JSON.stringify(['p3', 0, 'help', 5, 0, 0, null, null, 'a', 'glade1', 'b', 'glade1']), 'witnesses are held in canonical order')

check(throws(() => merge(createLog(), [sealed, { ...sealed, act: 'gift' }])), 'one id with two payloads throws: a seq is never reused')
check(throws(() => merge(createLog(), [ev('p1', 9, 'seal', 1.5, [])])), 'a fractional minute throws')
check(throws(() => merge(createLog(), [ev('p1', 9, 'dance', 1, [])])), 'an unknown act throws')
check(throws(() => merge(createLog(), [ev('p1', 9, 'seal', 1, [sentinel, sentinel])])), 'a witness listed twice throws')
check(throws(() => arrival(ev('p1', 9, 'seal', 1, [{ npc: 'x', home: 'nowhere' }]), 'aerie1', net)), 'a witness from an unknown settlement throws')
check(throws(() => network({ x1: { people: 'giants', x: 0, z: 0 } })), 'a settlement of an unknown people throws')

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
