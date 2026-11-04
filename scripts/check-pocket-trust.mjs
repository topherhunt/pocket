// Holds src/pocket/trust.js to design/pocket/systems/trust.md: the event log, its wire form, the arrival rule along
// social ties, and that every client recomputes the same standing from it.
//
//   node scripts/check-pocket-trust.mjs

import { readFileSync } from 'node:fs'
import { PEOPLES, PUBLIC, STANCE, START, WEIGHTS, arrival, band, caretakerTrust, leaderAccess, talks, createLog, decode, encode, heard, merge, network, standing, weight } from '../src/pocket/trust.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (f) => { try { f() } catch { return true } return false }

// A canyon pass at the origin. Two aeries, two glades, two villages, and a Rememberer city nobody trades with.
const places = {
  aerie1: { people: 'windsworn', x: 1300, z: 0 },
  aerie2: { people: 'windsworn', x: 1300, z: 5000 },
  glade1: { people: 'leafkin', x: -2600, z: 0 },
  glade2: { people: 'leafkin', x: -2600, z: -4000 },
  village1: { people: 'humans', x: -2600, z: 3000 },
  village2: { people: 'humans', x: 1000, z: 3000 },
  deep1: { people: 'rememberers', x: 0, z: 0 },
  hall1: { people: 'bonewardens', x: 5000, z: -8000 },
  paddock1: { people: 'mirefolk', x: -6000, z: -8000 },
}
const net = network(places)
const sentinel = { npc: 'sentinel1', home: 'aerie1' }
const forager = { npc: 'forager1', home: 'glade1' }
const ev = (actor, seq, act, t, witnesses, extra = {}) => ({ actor, seq, act, t, x: 0, z: 0, place: null, subject: null, witnesses, ...extra })

// The done-when case: a sealing costs the Windsworn 15.
const sealed = ev('p1', 0, 'seal', 100, [sentinel], { subject: 'foxmoth' })
const log = merge(createLog(), [sealed])
check(arrival(sealed, 'aerie1', net) === 100, 'news reaches the witness\'s home the minute it happens')
check(standing(log, 'aerie1', 99, net) === START.windsworn, 'a sealing before a sentinel costs nothing before it happens')
check(standing(log, 'aerie1', 100, net) === START.windsworn - 15, 'and costs at the aerie the minute it does')
check(arrival(sealed, 'aerie2', net) === 100, 'it reaches the people\'s other settlements at once, with no walking time')
check(['glade1', 'village1', 'deep1'].every((s) => arrival(sealed, s, net) === Infinity), 'the Windsworn trade with no one, so their news stays among the aeries')

const seen = ev('p2', 0, 'rescue', 0, [forager])
check(arrival(seen, 'glade2', net) === 0, 'leafkin news reaches the other glade at once')
check(arrival(seen, 'village1', net) === 0, 'and crosses to the nearest human village by trade')
check(arrival(seen, 'village2', net) === 0, 'and on to further villages through it, not directly')
check(arrival(seen, 'deep1', net) === Infinity && arrival(seen, 'aerie1', net) === Infinity, 'but never to a people with no ties to it')
check(net.tied.every((row, i) => row.every((m, j) => m === net.tied[j][i])), 'ties are symmetric')

const unseen = ev('p1', 1, 'seal', 200, [])
check(Object.keys(places).every((s) => arrival(unseen, s, net) === Infinity), 'an unwitnessed act reaches nowhere')

const twice = ev('p1', 2, 'seal', 300, [{ npc: 'sentinel2', home: 'aerie2' }, sentinel], { x: 1300, z: 4000 })
check(arrival(twice, 'aerie1', net) === 300, 'witnesses from two aeries: each settlement hears once, the minute it happens',
  `${arrival(twice, 'aerie1', net)}`)
check(standing(merge(createLog(), [twice]), 'aerie1', 1e9, net) === START.windsworn - 15, 'and it counts once there')

// Weights: the doc's tables are the code's.
const doc = readFileSync(new URL('../design/pocket/systems/trust.md', import.meta.url), 'utf8')
const docRows = Object.fromEntries([...doc.matchAll(/^\| `([a-z:]+)`[^|]* \|((?: -?\d+ \|){6})$/gm)].map((m) => [m[1], m[2].split('|').slice(0, 6).map(Number)]))
const codeRows = Object.fromEntries(Object.entries(WEIGHTS).map(([k, r]) => [k, PEOPLES.map((p) => r[p])]))
check(JSON.stringify(docRows) === JSON.stringify(codeRows), 'trust.md\'s weights table is WEIGHTS', Object.keys(docRows).join(' '))
const startRow = doc.match(/^\| Start \|((?: -?\d+ \|){6})$/m)
check(startRow && startRow[1].split('|').slice(0, 6).map(Number).join() === PEOPLES.map((p) => START[p]).join(), 'trust.md\'s start row is START')
const bible = readFileSync(new URL('../design/pocket/05-peoples.md', import.meta.url), 'utf8')
const stance = PEOPLES.slice(1).every((p) => {
  const m = bible.match(new RegExp(`^\\| \\*\\*${p}[^|]*\\|[^|]*\\|[^|]*\\| ([^|]*) \\/ ([^|]*) \\|`, 'mi'))
  return m && m[1].split(', ').join() === STANCE[p].honours.join() && m[2].split(', ').join() === STANCE[p].hates.join()
})
check(stance, 'honours and hates are bible §5\'s')

const w = (act, subject, place, at) => weight(ev('p9', 0, act, 0, [], { subject, place }), places[at], net)
check(w('show', 'Fire', 'hall1', 'hall1') === -16, 'a Fire creature walked into a Bonewarden hall: hated, and at home', `${w('show', 'Fire', 'hall1', 'hall1')}`)
check(w('show', 'Fire', 'village1', 'hall1') === -8, 'the same creature seen in a village, heard of in the hall, counts once over')
check(w('show', 'Venom,Flora', 'glade1', 'glade1') === -6, 'Venom and Flora walked into a glade: (1 + 1 - 8 + 3) x 2')
check(w('show', 'Wind,Wind,Sinew', 'aerie1', 'aerie1') === 2 * (3 * 2 + 2 * 3), 'three creatures out before an aerie, two of them Wind')
check(w('show', '', 'aerie1', 'aerie1') === 0, 'arriving with every creature sealed earns the Windsworn\'s nothing')
check(w('seal', 'foxmoth', 'glade1', 'glade1') === -16 && w('seal', 'foxmoth', null, 'glade1') === -8, 'sealing inside a glade is twice as grave')
check(w('light', 'torch', 'deep1', 'deep1') === -80, 'a torch in the Rememberers\' halls is war')
check(w('fight', 'ruthless', null, 'paddock1') > 0 && w('fight', 'noble', null, 'paddock1') < 0, 'the Mirefolk respect a ruthless win and scorn a noble one')
check(w('fight', 'noble', null, 'village1') <= 0 && w('fight', 'ruthless', null, 'village1') > 0, 'humans find noble a bit precious')
check(w('apex', 'gyreking', null, 'hall1') === -60 && w('apex', 'rite', null, 'hall1') > 0, 'an apex tamed is sacrilege to the Bonewardens, unless they led you to it')
check(PEOPLES.every((p) => WEIGHTS.rescue[p] > 0), 'a rescue counts with every people')
check(w('gift', 'shiny', null, 'glade1') === 2 * w('gift', 'shiny', null, 'village1'), 'a shiny thing is a double gift to the Leafkin')
check(throws(() => w('fight', null, null, 'village1')), 'a fight without noble or ruthless throws')
check(throws(() => w('show', 'Storm', 'aerie1', 'aerie1')), 'an unknown element throws (there is no Storm)')
check(throws(() => merge(createLog(), [ev('p9', 0, 'show', 0, [], { subject: 'Wind' })])), 'a show outside any settlement throws')

const visit = (seq, t) => ev('p9', seq, 'show', t, [sentinel], { subject: 'Wind', place: 'aerie1', x: 1300, z: 0 })
const visits = merge(createLog(), [visit(0, 100), visit(1, 200), visit(2, 100 + 24 * 60)])
check(standing(visits, 'aerie1', 300, net) === START.windsworn + 10, 'walking in and out of an aerie the same day counts once')
check(standing(visits, 'aerie1', 2000, net) === START.windsworn + 20, 'and again the next day')
const crimes = merge(createLog(), Array.from({ length: 10 }, (_, i) => ev('p9', i, 'betray', i, [{ npc: 'b', home: 'village1' }], { x: -2600, z: 3000 })))
check(standing(crimes, 'village1', 100, net) === -100, 'standing never falls below -100')
check(standing(merge(crimes, [ev('p9', 10, 'rescue', 50, [{ npc: 'b', home: 'village1' }], { x: -2600, z: 3000 })]), 'village1', 100, net) === -85,
  'and a rescue after the bottom still counts')

// Treatment.
check(band(-100).name === 'hostile' && band(-50).name === 'hostile' && band(-49).name === 'cold' && band(-10).name === 'wary' &&
  band(9).name === 'wary' && band(10).name === 'warm' && band(40).name === 'trusted' && band(100).name === 'trusted', 'the bands sit where trust.md puts them')
check(band(-60).price === null && band(0).price > band(20).price && band(20).price > band(60).price, 'no trade when hostile, and cheaper as standing rises')
check(talks('folk', START.windsworn) && !talks('guarded', START.windsworn), 'a stranger at an aerie is spoken to, guardedly')
check(!talks('folk', START.rememberers) && talks('stranger', START.rememberers) && talks('folk', START.rememberers + 20),
  'the Rememberers speak to you only after +20 of witnessed good, the stranded excepted')
check(talks('keeper', 40) && !talks('keeper', 39), 'a true piece\'s keeper talks only when you\'re trusted')
check(throws(() => talks('leader', 100)), 'a leader has no reserve: only sponsors and the bad way in reach one')
check(caretakerTrust(0) === 50 && caretakerTrust(100) === 100 && caretakerTrust(-100) === 0, 'a caretaker\'s trust is 50 at 0 standing, 0-100 across the range')
check(throws(() => band(101)), 'a standing outside -100..100 throws')

const elder = { home: 'glade1', sponsors: ['trickster1'] }
const inGlade = { x: -2600, z: 0, place: 'glade1' }
const vouch = (seq, who) => ev('p9', seq, 'vouch', 10, [{ npc: 'elder1', home: 'glade1' }], { ...inGlade, subject: who })
const access = (...es) => leaderAccess(merge(createLog(), es), elder, 1000, net)
check(JSON.stringify(access(vouch(0, 'forager9'))) === '{"sponsored":false,"summoned":false}', 'the decoy\'s vouch buys nothing with the leader')
check(access(vouch(0, 'trickster1')).sponsored, 'a sponsor\'s vouch opens the leader')
check(access(ev('p9', 0, 'show', 10, [{ npc: 'forager1', home: 'glade1' }], { ...inGlade, subject: 'Venom' })).summoned, 'Venom walked into a glade drags you before the elder: the bad way in')
check(!access(ev('p9', 0, 'show', 10, [{ npc: 'forager1', home: 'glade1' }], { ...inGlade, subject: 'Venom,Flora' })).summoned, 'Venom with Flora beside it isn\'t harm enough')
check(!access(ev('p9', 0, 'seal', 10, [{ npc: 'forager1', home: 'glade1' }], { subject: 'foxmoth' })).summoned, 'harm done outside the glade, however grave, isn\'t the bad way in')
const far = (now) => leaderAccess(merge(createLog(), [vouch(0, 'trickster1')]), { home: 'glade2', sponsors: ['trickster1'] }, now, net).sponsored
check(far(10), 'a vouch counts at another glade the minute it happens')

// Fleeing a trainer fight is known everywhere at once, no witnesses needed (00-requirements Reputation).
const fled = ev('p1', 5, 'flee', 400, [], { subject: 'trainer' })
check(PUBLIC.has('flee') && Object.keys(places).every((s) => arrival(fled, s, net) === 400), 'a fled trainer fight reaches every settlement the minute it happens, with no witness')
check(Object.keys(places).every((s) => standing(merge(createLog(), [fled]), s, 400, net) === START[places[s].people] - 30), 'and costs every people 30 standing')

// Netplay: two clients receive the same events in different orders and duplicated.
const events = [
  sealed, unseen, twice, seen,
  ev('p2', 1, 'show', 100, [sentinel], { subject: 'Wind,Flora', place: 'aerie1', x: 1300, z: 0 }),
  ev('a', 0, 'gift', 100, [sentinel], { subject: 'shiny' }),
]
const a = merge(createLog(), events)
const b = merge(merge(createLog(), [...events].reverse()), events.slice(0, 3))
const order = (l) => l.events.map((e) => `${e.actor}.${e.seq}`).join(' ')
check(order(a) === order(b), 'log order is the same however events arrive', order(a))
check(order(a) === 'p2.0 a.0 p1.0 p2.1 p1.1 p1.2', 'ordered by time, then actor, then seq')
const same = [0, 400, 1000, 2000, 5000].every((t) => Object.keys(places).every((s) => standing(a, s, t, net) === standing(b, s, t, net)))
check(same, 'both clients compute the same standing at every settlement and time')
check(heard(a, 'aerie1', 100, net).map((e) => e.act).join() === 'gift,seal,show', 'everything its sentinel saw at minute 100 is heard that minute, in log order')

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
