// The trust event log, design/pocket/systems/trust.md, as data and pure functions. scripts/check-pocket-trust.mjs holds them to the doc.
//
// Everything here is a determinism contract (netplay): the same events, in any arrival order, give every client the same
// standing. So times are integer world minutes, positions integer metres, and nothing reads Map or insertion order.
// News is instant: an event counts from the minute it happens at every settlement its witnesses' homes tie to.

import { ELEMENTS } from './elements.js'

/** What a player can be seen doing. `subject` per act is in trust.md, Acts. */
export const ACTS = new Set(['seal', 'show', 'light', 'fight', 'apex', 'rescue', 'help', 'gift', 'theft', 'egg', 'betray', 'say', 'vouch', 'flee', 'advice', 'duel', 'aid'])

/** Acts everyone knows of the moment they happen, witnesses or none (a trainer fight fled, 00-requirements Reputation). */
export const PUBLIC = new Set(['flee', 'advice', 'duel', 'aid'])

/** Acts that mend a bad name but earn no trust: they lift standing as far as the people's start and no further. */
export const MENDS = new Set(['duel'])

export const PEOPLES = ['humans', 'leafkin', 'windsworn', 'mirefolk', 'bonewardens', 'rememberers']
const row = (...w) => Object.fromEntries(PEOPLES.map((p, i) => [p, w[i]]))

/** Standing is held to 0..TOP, and starts per people. 0 is everyone hating you; 50 is a stranger they have no view of. */
export const TOP = 100
export const START = row(50, 47.5, 45, 50, 50, 35)

/**
 * What each people makes of an act, in PEOPLES order; the table in trust.md, Weights, is checked against this.
 * An `act:subject` key overrides its act for that subject. `show` is per creature out, before honours and hates.
 */
export const WEIGHTS = {
  seal: row(0, -4, -7.5, 0, 0, -2.5),
  show: row(0, 0.5, 1, 0, 0, 0),
  light: row(0, 0, 0, 0, 0, -20),
  'fight:noble': row(0, 0.5, 1.5, -1, 0.5, 0),
  'fight:ruthless': row(0.5, -1, -0.5, 2, 0, 0),
  apex: row(5, -4, -7.5, 5, -30, -2.5),
  'apex:rite': row(5, 0, -7.5, 5, 10, -2.5),
  rescue: row(7.5, 7.5, 7.5, 7.5, 7.5, 7.5),
  help: row(2.5, 2.5, 2.5, 2.5, 2.5, 2.5),
  gift: row(1.5, 1.5, 1.5, 1.5, 1.5, 1.5),
  theft: row(-5, -5, -5, -5, -5, -5),
  egg: row(0, -2.5, -2.5, 0, -1.5, 0),
  betray: row(-12.5, -12.5, -12.5, -12.5, -12.5, -12.5),
  say: row(0, 0, 0, 0, 0, 0),
  vouch: row(2.5, 2.5, 2.5, 2.5, 2.5, 2.5),
  flee: row(-15, -15, -15, -15, -15, -15),
  'advice:good': row(1, 1, 1, 1, 1, 1),
  'advice:bad': row(-3, -3, -3, -3, -3, -3),
  duel: row(1, 1, 1, 1, 1, 1),
  aid: row(2.5, 2.5, 2.5, 2.5, 2.5, 2.5),
}

/** Each creature out of an honoured or hated element (bible §5), on top of `show`. */
export const STANCE = {
  humans: { honours: [], hates: [] },
  leafkin: { honours: ['Flora'], hates: ['Venom'] },
  windsworn: { honours: ['Wind'], hates: ['Stone'] },
  mirefolk: { honours: ['Water', 'Venom'], hates: ['Frost'] },
  bonewardens: { honours: ['Frost'], hates: ['Fire'] },
  rememberers: { honours: ['Gloom'], hates: ['Fire'] },
}
export const HONOUR = 1.5
export const HATE = -4

/** A gift of what a people loves counts double. */
export const LIKES = { leafkin: ['shiny'], bonewardens: ['flower'] }

/** Done inside one of the hearer's own settlements, an act counts this many times over. */
export const AT_HOME = 2

const DAY = 24 * 60

/** Which peoples trade with which: news crosses between peoples only here (proposal). Ties are symmetric. */
export const TRADES = { leafkin: ['humans'], mirefolk: ['humans'], bonewardens: ['humans'], windsworn: [], rememberers: [], humans: [] }

const NAME = /^[0-9a-z][0-9a-z_-]{0,31}$/

export const eventId = (e) => `${e.actor}.${e.seq}`

/** Log order: time, then actor, then the actor's own count. Never arrival order, which differs per client. */
export function compare(a, b) {
  return a.t - b.t || (a.actor < b.actor ? -1 : a.actor > b.actor ? 1 : 0) || a.seq - b.seq
}

/** Throws unless `e` is a well-formed event; returns it with its witnesses in canonical order. */
export function check(e) {
  const bad = (why) => { throw new Error(`trust event ${e.actor}.${e.seq}: ${why}`) }
  if (!NAME.test(e.actor)) bad(`actor ${e.actor}`)
  if (!Number.isInteger(e.seq) || e.seq < 0) bad(`seq ${e.seq}`)
  if (!ACTS.has(e.act)) bad(`act ${e.act}`)
  if (!Number.isInteger(e.t) || e.t < 0) bad(`t ${e.t} is not a whole world minute`)
  if (!Number.isInteger(e.x) || !Number.isInteger(e.z)) bad(`place ${e.x}, ${e.z} is not whole metres`)
  if (e.place !== null && !NAME.test(e.place)) bad(`place ${e.place}`)
  if (e.subject !== null && typeof e.subject !== 'string') bad(`subject ${e.subject}`)
  if (e.act === 'show' && e.place === null) bad('show needs the settlement it was seen in')
  const seen = new Set()
  for (const w of e.witnesses) {
    if (!NAME.test(w.npc) || !NAME.test(w.home)) bad(`witness ${w.npc} of ${w.home}`)
    if (seen.has(w.npc)) bad(`witness ${w.npc} twice`)
    seen.add(w.npc)
  }
  return { ...e, witnesses: [...e.witnesses].sort((a, b) => (a.npc < b.npc ? -1 : 1)) }
}

/** An empty log: every event by id, and the same events in log order. */
export const createLog = () => ({ byId: new Map(), events: [] })

/**
 * Adds events, from this client or a peer, in any order and any number of times. An id already held with a different
 * payload throws: an actor's seq is never reused.
 */
export function merge(log, events) {
  for (const raw of events) {
    const e = check(raw)
    const id = eventId(e)
    const had = log.byId.get(id)
    if (had) {
      if (JSON.stringify(encode(had)) !== JSON.stringify(encode(e))) throw new Error(`trust event ${id} arrived twice, differently`)
      continue
    }
    log.byId.set(id, e)
    let i = log.events.length
    while (i > 0 && compare(log.events[i - 1], e) > 0) i--
    log.events.splice(i, 0, e)
  }
  return log
}

/** The wire and save form: [actor, seq, act, t, x, z, place, subject, npc, home, npc, home, ...]. */
export function encode(e) {
  const out = [e.actor, e.seq, e.act, e.t, e.x, e.z, e.place, e.subject]
  for (const w of e.witnesses) out.push(w.npc, w.home)
  return out
}

export function decode(a) {
  if (!Array.isArray(a) || a.length < 8 || a.length % 2) throw new Error(`trust event: bad tuple ${JSON.stringify(a)}`)
  const [actor, seq, act, t, x, z, place, subject] = a
  const witnesses = []
  for (let i = 8; i < a.length; i += 2) witnesses.push({ npc: a[i], home: a[i + 1] })
  return check({ actor, seq, act, t, x, z, place, subject, witnesses })
}

// Math.sqrt, not Math.hypot: hypot is approximated differently per engine, sqrt is exactly rounded everywhere.
const dist = (ax, az, bx, bz) => Math.sqrt((ax - bx) ** 2 + (az - bz) ** 2)

/**
 * The social ties between settlements, built once per world: every two settlements of one people, and each settlement
 * of a trading people to the nearest settlement of each people it trades with. `tied[a][b]` is whether a reaches b
 * along ties (a reaches itself). `places` maps settlement id to { people, x, z }.
 */
export function network(places, trades = TRADES) {
  const ids = Object.keys(places).sort()
  const n = ids.length
  const index = new Map(ids.map((id, i) => [id, i]))
  const m = ids.map((a, i) => ids.map((b, j) => i === j))
  const tie = (i, j) => {
    const p = places[ids[i]], q = places[ids[j]]
    m[i][j] = m[j][i] = true
  }
  for (let i = 0; i < n; i++) {
    const p = places[ids[i]]
    if (!(p.people in trades)) throw new Error(`trust: settlement ${ids[i]} of unknown people ${p.people}`)
    for (let j = i + 1; j < n; j++) if (places[ids[j]].people === p.people) tie(i, j)
    for (const other of trades[p.people]) {
      let best = -1, near = Infinity
      for (let j = 0; j < n; j++) {
        const q = places[ids[j]]
        if (q.people !== other) continue
        const d = dist(p.x, p.z, q.x, q.z)
        if (d < near) { best = j; near = d }
      }
      if (best >= 0) tie(i, best)
    }
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (m[i][k] && m[k][j]) m[i][j] = true
  return { places, index, tied: m }
}

/**
 * The world minute news of `e` reaches settlement `id`: the minute it happened (`e.t`) when a PUBLIC act, or when any
 * witness's home ties to `id`; else Infinity. The news counts once however many saw it.
 */
export function arrival(e, id, net) {
  const to = net.index.get(id)
  if (to === undefined) throw new Error(`trust: unknown settlement ${id}`)
  if (PUBLIC.has(e.act)) return e.t
  let known = false
  for (const w of e.witnesses) {
    const from = net.index.get(w.home)
    if (from === undefined) throw new Error(`trust: witness ${w.npc} lives at unknown settlement ${w.home}`)
    if (net.tied[from][to]) known = true
  }
  return known ? e.t : Infinity
}

/** The events settlement `id` has heard of by world minute `now`, in log order. */
export const heard = (log, id, now, net) => log.events.filter((e) => arrival(e, id, net) <= now)

/** What settlement `s` makes of event `e`: trust.md, Weights. */
export function weight(e, s, net) {
  const p = s.people
  let w
  if (e.act === 'show') {
    const out = e.subject ? e.subject.split(',') : []
    w = out.length * WEIGHTS.show[p]
    for (const el of out) {
      if (!ELEMENTS.includes(el)) throw new Error(`trust event ${eventId(e)}: unknown element ${el}`)
      if (STANCE[p].honours.includes(el)) w += HONOUR
      if (STANCE[p].hates.includes(el)) w += HATE
    }
  } else {
    const r = WEIGHTS[`${e.act}:${e.subject}`] ?? WEIGHTS[e.act]
    if (!r) throw new Error(`trust event ${eventId(e)}: no weight for ${e.act} ${e.subject}`)
    w = r[p] * (e.act === 'gift' && LIKES[p]?.includes(e.subject) ? 2 : 1)
  }
  if (e.place !== null) {
    const at = net.places[e.place]
    if (!at) throw new Error(`trust event ${eventId(e)}: unknown place ${e.place}`)
    if (at.people === p) w *= AT_HOME
  }
  return w
}

/**
 * A settlement's standing at `now`: its people's start plus the weight of everything it has heard, held to 0..TOP at
 * each step. Being seen with creatures out counts once per settlement visited per world day, so walking in and out
 * of an aerie earns nothing more.
 */
export function standing(log, id, now, net) {
  const s = net.places[id]
  if (!s) throw new Error(`trust: unknown settlement ${id}`)
  let v = START[s.people]
  const shown = new Set()
  for (const e of heard(log, id, now, net)) {
    if (e.act === 'show') {
      const key = `${e.place} ${Math.floor(e.t / DAY)}`
      if (shown.has(key)) continue
      shown.add(key)
    }
    const w = weight(e, s, net)
    v = MENDS.has(e.act) ? Math.max(v, Math.min(START[s.people], v + w)) : Math.max(0, Math.min(TOP, v + w))
  }
  return v
}

/** How a settlement treats you, by standing: trust.md, Treatment. `price` multiplies what you pay; null is no trade. */
export const BANDS = [
  { name: 'hostile', from: 0, price: null, posture: 'anger' },
  { name: 'cold', from: 25, price: 1.3, posture: 'anger' },
  { name: 'wary', from: 45, price: 1.1, posture: null },
  { name: 'warm', from: 55, price: 1, posture: 'welcome' },
  { name: 'trusted', from: 70, price: 0.85, posture: 'welcome' },
  { name: 'confidant', from: 80, price: 0.85, posture: 'welcome' },
  { name: 'sworn', from: 90, price: 0.85, posture: 'welcome' },
]

export const WARM = 55
export const CONFIDANT = 80
export const SWORN = 90

/** The band a standing falls in. */
export function band(v) {
  if (!(v >= 0 && v <= TOP)) throw new Error(`trust: standing ${v}`)
  return BANDS.findLast((b) => v >= b.from)
}

/** The band from which each kind of NPC will talk to you. A leader never talks by standing alone. */
export const TALKS = { stranger: 'hostile', trader: 'cold', folk: 'wary', guarded: 'warm', keeper: 'confidant', inner: 'sworn' }

export function talks(reserve, v) {
  const from = BANDS.find((b) => b.name === TALKS[reserve])
  if (!from) throw new Error(`trust: unknown reserve ${reserve}`)
  return band(v).from >= from.from
}

/** Seen doing at least this much harm inside a settlement, you're brought before its leader: the bad way in. */
export const BAD_WAY = -6

/**
 * How you can reach a leader by `now`: `sponsored` once one of their sponsors has vouched for you in front of them
 * (a `vouch` event whose subject is the sponsor, heard at the leader's home), `summoned` once their settlement has
 * heard of you doing it harm inside it. `leader` is { home, sponsors }.
 */
export function leaderAccess(log, leader, now, net) {
  const home = net.places[leader.home]
  if (!home) throw new Error(`trust: leader of unknown settlement ${leader.home}`)
  let sponsored = false, summoned = false
  for (const e of heard(log, leader.home, now, net)) {
    if (e.act === 'vouch' && leader.sponsors.includes(e.subject)) sponsored = true
    if (e.place === leader.home && weight(e, home, net) <= BAD_WAY) summoned = true
  }
  return { sponsored, summoned }
}
