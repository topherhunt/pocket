// The wild fights a room holds, design/pocket/systems/netplay.md, Over the wire. The relay never plays a fight: it orders
// the clients' events (start, join, picks, kneel, lock, gather, leave, end) into one log per room, which every client applies in
// that order, and it keeps the claims that stop two players fighting one creature. Self-contained: server/ deploys alone.

// src/pocket/netplay.js PER_SIDE and DROP_S; src/pocket/gather.js SIDE_MAX.
export const PER_SIDE = 3
export const SIDE_MAX = 6
export const DROP_MS = 10_000
// Events a room keeps for late joiners.
export const EVENT_CAP = 2000

export function newFights() {
  return { seq: 0, nextId: 1, events: [], live: new Map(), claims: new Map() }
}

const FORM = /^[\w -]{1,40}$/
const CREATURE = /^[\w-]{1,16}$/
const WILD_ID = /^(?:[0-9,-]{1,48}|guardian:\d{1,4}(?::\d{1,2})?|trainer:\d{1,5}:\w{1,8})$/
const MOVE = /^[\w -]{1,40}$/
const PICK_MAX = 1500

const num = Number.isFinite
const int = Number.isInteger
const validWild = (w) => w && WILD_ID.test(w.id) && FORM.test(w.form) && int(w.level) && w.level >= 1 && w.level <= 100 && num(w.x) && num(w.z)
const validWilds = (list, min) => Array.isArray(list) && list.length >= min && list.length <= SIDE_MAX && list.every(validWild) && new Set(list.map((w) => w.id)).size === list.length

function validRoster(r) {
  return r && Array.isArray(r.six) && r.six.length >= 1 && r.six.length <= 6 &&
    r.six.every((c) => c && CREATURE.test(c.id) && FORM.test(c.form) && int(c.level) && c.level >= 1 && c.level <= 100 && int(c.hp) && c.hp >= 0 && num(c.respect) && Array.isArray(c.moves) && c.moves.length === 4 && c.moves.every((n) => MOVE.test(n))) &&
    new Set(r.six.map((c) => c.id)).size === r.six.length &&
    Array.isArray(r.out) && r.out.length <= SIDE_MAX && r.out.every((id) => r.six.some((c) => c.id === id)) &&
    typeof r.freeSlot === 'boolean' && int(r.hp) && r.hp >= 0 && r.hp <= 1000
}

// How a trainer's or a corrupted fight runs (shared-fight.js): who waits in reserve, who stands with the players, and the rules every client applies alike.
const validRules = (r) => r && validWilds(r.reserve, 0) && validWilds(r.allies, 0) && typeof r.sharp === 'boolean' && typeof r.pinned === 'boolean' && typeof r.corrupt === 'boolean' && int(r.potions) && r.potions >= 0 && r.potions <= 20

const validId = (id) => typeof id === 'string' && /^f\d{1,9}$/.test(id)

/** Whether `m` is a well-formed fight message: { kind, ... } by kind. Who may send it is applyFight's. */
export function validFight(m) {
  if (!m || typeof m !== 'object') return false
  switch (m.kind) {
    case 'start': return int(m.seed) && m.seed >= 0 && m.seed < 2 ** 32 && m.at && num(m.at.x) && num(m.at.z) && validWilds(m.wild, 1) && validRoster(m.roster) && validRules(m.rules)
    case 'join': return validId(m.fight) && validWilds(m.wild, 0) && validRoster(m.roster)
    case 'picks': return validId(m.fight) && int(m.round) && m.round >= 1 && m.pick && typeof m.pick === 'object' && JSON.stringify(m.pick).length <= PICK_MAX
    case 'lock': return validId(m.fight) && int(m.round) && m.round >= 1
    case 'gather': return validId(m.fight) && int(m.round) && m.round >= 1 && validWild(m.wild)
    case 'kneel': case 'unkneel': case 'leave': case 'end': return validId(m.fight)
    default: return false
  }
}

function push(fs, event) {
  event.seq = ++fs.seq
  fs.events.push(event)
}

const memberOf = (fs, client) => [...fs.live.values()].find((f) => f.members.has(client.n)) ?? null

function finish(fs, f) {
  for (const id of f.wild) fs.claims.delete(id)
  fs.live.delete(f.id)
  fs.events = fs.events.filter((e) => e.fight !== f.id)
  push(fs, { kind: 'end', fight: f.id })
}

function deny(fs, client, m, why, claimed = null) {
  push(fs, { kind: 'denied', fight: m.fight ?? null, why, claimed, only: client.id })
}

// The first fight already holding one of `wild`, or null.
const claimant = (fs, wild) => wild.map((w) => fs.claims.get(w.id)).find((id) => id !== undefined) ?? null

/** A validated message from `client` ({ id, n }): it becomes an event, or a denial for that client alone. */
export function applyFight(fs, client, m) {
  if (m.kind === 'start') {
    if (memberOf(fs, client)) return deny(fs, client, m, 'busy')
    const held = claimant(fs, m.wild)
    if (held !== null) return deny(fs, client, m, 'claimed', held)
    const f = { id: `f${fs.nextId++}`, members: new Map([[client.n, client.id]]), wild: new Set(m.wild.map((w) => w.id)) }
    fs.live.set(f.id, f)
    for (const id of f.wild) fs.claims.set(id, f.id)
    push(fs, { kind: 'start', fight: f.id, n: client.n, seed: m.seed, at: { x: m.at.x, z: m.at.z }, wild: m.wild, roster: m.roster, rules: m.rules })
  } else if (m.kind === 'join') {
    const f = fs.live.get(m.fight)
    if (!f) return deny(fs, client, m, 'over')
    if (f.members.has(client.n) || memberOf(fs, client)) return deny(fs, client, m, 'busy')
    if (f.members.size >= PER_SIDE) return deny(fs, client, m, 'full')
    const held = claimant(fs, m.wild)
    if (held !== null) return deny(fs, client, m, 'claimed', held)
    f.members.set(client.n, client.id)
    for (const w of m.wild) { f.wild.add(w.id); fs.claims.set(w.id, f.id) }
    push(fs, { kind: 'join', fight: f.id, n: client.n, roster: m.roster, wild: m.wild })
  } else {
    const f = fs.live.get(m.fight)
    if (!f || !f.members.has(client.n)) return
    if (m.kind === 'end') return finish(fs, f)
    if (m.kind === 'gather') {
      if (fs.claims.has(m.wild.id)) return
      f.wild.add(m.wild.id)
      fs.claims.set(m.wild.id, f.id)
      push(fs, { kind: 'gather', fight: f.id, n: client.n, round: m.round, wild: m.wild })
      return trim(fs)
    }
    push(fs, { kind: m.kind, fight: f.id, n: client.n, ...(m.kind === 'picks' ? { round: m.round, pick: m.pick } : m.kind === 'lock' ? { round: m.round } : {}) })
    if (m.kind === 'leave') {
      f.members.delete(client.n)
      if (f.members.size === 0) finish(fs, f)
    }
  }
  trim(fs)
}

// Over EVENT_CAP, the finished fights' end notices go first, then the oldest live fight is ended.
function trim(fs) {
  if (fs.events.length <= EVENT_CAP) return
  fs.events = fs.events.filter((e) => fs.live.has(e.fight))
  while (fs.events.length > EVENT_CAP) finish(fs, fs.live.values().next().value)
}

/** `client` is gone, or has said nothing for DROP_MS: it has fled every fight it was in (netplay.md, Leaving). */
export function dropClient(fs, client) {
  for (const f of [...fs.live.values()]) {
    if (!f.members.has(client.n)) continue
    f.members.delete(client.n)
    push(fs, { kind: 'drop', fight: f.id, n: client.n })
    if (f.members.size === 0) finish(fs, f)
  }
}

/** Every fight's players that have been silent past DROP_MS, dropped. `clients` is the room's. */
export function dropSilent(fs, clients, now) {
  for (const f of fs.live.values()) {
    for (const id of f.members.values()) {
      const c = clients.get(id)
      if (c && now - c.lastSeen > DROP_MS) dropClient(fs, c)
    }
  }
}

/** The events this client has not been told, in order, with the ones meant for another client left out; null when there are none. */
export function fightsFor(fs, client) {
  if (client.seenFseq === fs.seq) return null
  const out = []
  for (const e of fs.events) {
    if (e.seq <= client.seenFseq || (e.only !== undefined && e.only !== client.id)) continue
    const { only, ...event } = e
    out.push(event)
  }
  client.seenFseq = fs.seq
  return out.length ? out : null
}
