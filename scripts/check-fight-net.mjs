// Holds the shared wild fight to design/pocket/systems/netplay.md: several clients on the real relay (server/src/main.js), each applying the relay's ordered
// fight events to its own SharedFight. Claims, a shared seed, spectating, joining, the round clock, a mid-fight drop, a late joiner and identical fight logs.
//
//   node scripts/check-fight-net.mjs

import { spawn } from 'node:child_process'

import { menu, stage } from '../src/pocket/field.js'
import { MOVES } from '../src/pocket/moves.js'
import { fightId } from '../src/pocket/shared-fight.js'
import { DRAW_CHANCE, PER_SIDE, ROUND_S, drawRoll } from '../src/pocket/netplay.js'
import { Netplay } from '../src/net.js'
import { FightNet } from '../src/v2/fight/net.js'
import { Party, STARTERS } from '../src/v2/fight/party.js'
import { fighter } from '../src/pocket/stats.js'
import { rosterOf } from '../src/v2/fight/session.js'

globalThis.location = { protocol: 'ws:', host: '127.0.0.1' }

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const port = 34131
const server = spawn(process.execPath, ['server/src/main.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'] })
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const peers = []

class Peer {
  constructor(room) {
    this.seen = { start: [], join: [], round: [], end: [], denied: [] }
    this.net = new Netplay({ room, url: `ws://127.0.0.1:${port}/ws`, onState: () => {} })
    this.fn = new FightNet(this.net, {
      start: (sf, mine) => this.seen.start.push({ sf, mine }),
      join: (sf, n) => this.seen.join.push({ sf, n }),
      round: (sf, r) => this.seen.round.push({ sf, ...r }),
      end: (sf) => this.seen.end.push(sf),
      gather: () => {},
      denied: (ev, sf) => this.seen.denied.push({ ev, sf }),
    })
    this.party = new Party()
    this.party.syncSlots(3)
    this.party.add(STARTERS[0], 6, 50)
    this.party.add(STARTERS[1], 6, 50)
    peers.push(this)
  }

  get sf() { return this.fn.fights.values().next().value }
  roster(cap = 3) { return rosterOf(this.party, 100, cap) }
  close() { this.net.closed = true; this.net.socket.close() }
}

/** Steps every peer's FightNet until `done()`; `dt` is the fake seconds each step adds to the round clocks. */
async function until(done, label, dt = 0.02, ms = 3000) {
  const end = Date.now() + ms
  while (!done()) {
    if (Date.now() > end) { check(false, `${label} (timed out)`); return false }
    for (const p of peers) if (p.net.socket.readyState === WebSocket.OPEN) p.fn.update(dt)
    await wait(20)
  }
  return true
}
const connected = (p) => until(() => p.net.n !== null, 'a client is welcomed with its number')

// Seeds whose first joiner's roll draws a stranger in, and one whose roll does not.
const HIT = [...Array(200).keys()].find((k) => drawRoll(k, 1) < DRAW_CHANCE)
const MISS = [...Array(200).keys()].find((k) => drawRoll(k, 1) >= DRAW_CHANCE)
const wild = (id, x = 0) => ({ id, form: STARTERS[2], level: 5, x, z: 0 })
// The first legal single-foe move of player `pid`'s first creature, as a pick.
function attackPick(sf, pid) {
  const m = menu(sf.fight, pid)
  const cur = m.creatures[0]
  const mv = cur.moves.find((x) => x.legal && x.target === 'foe')
  return { stance: 'noble', actions: { [cur.id]: { kind: 'move', move: mv.name, target: m.foes[0] } } }
}
const flee = { stance: 'noble', flee: true, actions: {} }
const logOf = (sf) => JSON.stringify(sf.fight.log)
const fighterHp = (id) => fighter(id, STARTERS[2], 5).maxHp

try {
  await wait(300)

  // --- a fight is a shared object -------------------------------------------------------------------------------------
  const A = new Peer('fights-1'), B = new Peer('fights-1')
  await connected(A); await connected(B)
  check(A.net.n !== B.net.n && Number.isInteger(A.net.n) && Number.isInteger(B.net.n), 'each client is given its own number by the relay')

  check(A.fn.start({ seed: HIT, at: { x: 0, z: 10 }, wild: [wild('5,6,1,0')], roster: A.roster() }) === true, 'starting a fight is sent')
  await until(() => A.seen.start.length > 0 && B.seen.start.length > 0, 'both clients hear the fight begin')
  check(A.seen.start[0].mine === true && B.seen.start[0].mine === false, 'the start is flagged as hers only for the client that began it')
  check(A.sf.id === B.sf.id && A.sf.fight.seed === HIT && B.sf.fight.seed === HIT, 'the fight and its seed are shared')
  check([...B.sf.fight.creatures.values()].filter((c) => c.side === 'wild').length === 1, 'the watcher holds the wild creature')

  B.fn.start({ seed: 5, at: { x: 1, z: 11 }, wild: [wild('5,6,1,0')], roster: B.roster() })
  await until(() => B.seen.denied.length > 0, 'a second start on a claimed creature is answered')
  const den = B.seen.denied[0]
  check(den.ev.why === 'claimed' && den.sf === B.sf && B.fn.claimOf('5,6,1,0') === B.sf, 'a wild creature in a fight cannot be fought separately: the claim names that fight')

  A.fn.start({ seed: 9, at: { x: 0, z: 0 }, wild: [wild('9,9,1,0')], roster: A.roster() })
  await until(() => A.seen.denied.length > 0, 'a second start by a fighter is answered')
  check(A.seen.denied[0].ev.why === 'busy', 'a player already in a fight cannot start another')

  // --- spectating: every client resolves the same round from the picks message -------------------------------------------
  const pa = A.fn.pid
  A.fn.publish(A.sf, attackPick(A.sf, pa))
  await until(() => A.seen.round.some((r) => r.resolved), 'the round resolves once the lone player has picked')
  await until(() => B.seen.round.some((r) => r.resolved), 'the watcher resolves it too')
  const ra = A.seen.round.find((r) => r.resolved), rb = B.seen.round.find((r) => r.resolved)
  check(ra.events.length > 0 && JSON.stringify(ra.events) === JSON.stringify(rb.events), 'the watcher sees the same events the fighter does', `${ra.events.length} events`)
  check(logOf(A.sf) === logOf(B.sf) && A.sf.fight.draws === B.sf.fight.draws, 'after a round the fight logs and draw counters are identical')

  // --- joining -----------------------------------------------------------------------------------------------------------
  const pb = B.fn.pid
  const near = [wild('5,6,1,2', 4)]
  check(A.sf.drawnIn(near).length === 1 && A.sf.drawnIn([wild('5,6,1,3', 31)]).length === 0, 'a joiner whose roll hits draws in a wild creature within 30 m, not one beyond it')
  B.fn.join(B.sf, B.roster(A.sf.outFor(3)), A.sf.drawnIn(near))
  await until(() => B.seen.join.some((j) => j.n === B.net.n) && A.seen.join.some((j) => j.n === B.net.n), 'both clients hear the join')
  check(A.sf.present.length === 2 && B.sf.present.length === 2, 'the joiner is in the fight on both clients')
  check([...A.sf.fight.creatures.values()].filter((c) => c.side === 'wild').length === 2, 'joining drew a second wild creature in')
  check(logOf(A.sf) === logOf(B.sf), 'the logs still match after a join')
  const respectOf = (sf, id, p) => sf.fight.wildRespect.get(id).get(p)
  check(respectOf(A.sf, '5,6,1,0', pb) !== undefined && respectOf(B.sf, '5,6,1,0', pa) !== undefined, 'Respect is kept per player for every wild creature')

  // --- ROUND clock: a missing player Holds ------------------------------------------------------------------------------
  A.fn.publish(A.sf, attackPick(A.sf, pa))
  await until(() => A.sf.picks.has(pa) && B.sf.picks.has(pa), 'the pick reaches both clients')
  check(A.sf.round === B.sf.round && A.sf.due() === null, 'with a player yet to pick, the round waits inside its clock')
  const rounds = A.seen.round.filter((r) => r.resolved).length
  await until(() => A.seen.round.filter((r) => r.resolved).length > rounds && B.seen.round.filter((r) => r.resolved).length > rounds, 'the round locks once the clock runs out', ROUND_S + 1)
  check(logOf(A.sf) === logOf(B.sf), 'the locked round is identical on both clients')
  check(A.sf.fight.log.some((e) => e.type === 'hold' && A.sf.fight.creatures.get(e.id).owner === pb), 'the player who did not pick had their creatures Hold')

  // --- a client whose area streams in mid-fight draws the fight as it stands -----------------------------------------------
  // Events reach every client in the room whatever its distance, so a client far off holds the same fight; what it draws on arrival is scene().
  {
    const sc = A.sf.scene(), sb = B.sf.scene()
    check(sc.standing.length === 2 && sc.standing.every((w) => Number.isFinite(w.x) && Number.isFinite(w.z) && w.form), 'the scene a late-arriving client draws has every standing foe with its place')
    check(JSON.stringify(sc) === JSON.stringify(sb), 'the scene is the same for every client')
    check(sc.standing.find((w) => w.id === '5,6,1,0').x === 0 && sc.standing.find((w) => w.id === '5,6,1,2').x === 4, 'the foes stand where the fight began')
    check(sc.players.every((c) => c.hp > 0 && c.hp <= c.maxHp) && sc.players.length >= 2, 'the players\' creatures are drawn with their current HP')
    // The face-off a client draws is stage() over the fight's own start point and lineup, so every client puts every player's creatures on the same spots, none on another's.
    const lay = (sf) => { const sn = sf.scene(); return stage(sf.at, sn.standing, sn.players.map((c) => c.id)) }
    const la = lay(A.sf), lb = lay(B.sf)
    const spots = sc.players.map((c) => la.get(c.id))
    check(JSON.stringify([...la]) === JSON.stringify([...lb]), 'every client stages the creatures on the same spots')
    check(spots.every((p, i) => spots.every((q, j) => i === j || Math.hypot(p.x - q.x, p.z - q.z) > 0.5)), 'no two of the players\' creatures share a spot')
  }

  // --- a pick the rules refuse does not stop anyone's fight ----------------------------------------------------------------
  {
    const before = A.sf.round
    A.fn.publish(A.sf, { stance: 'noble', actions: { [`${pb}/nope`]: { kind: 'hold' } } })
    B.fn.publish(B.sf, attackPick(B.sf, pb))
    await until(() => A.sf.round > before && B.sf.round > before, 'a round with a forged pick still resolves')
    check(logOf(A.sf) === logOf(B.sf), 'a forged pick becomes a Hold the same way on every client')
  }

  // --- a mid-fight disconnect: the player's side flees, the fight goes on --------------------------------------------------
  const C = new Peer('fights-1')
  await connected(C)
  await until(() => C.fn.fights.size > 0, 'a third client is told of the fight')
  C.fn.join(C.sf, C.roster(1), [])
  await until(() => C.seen.join.some((j) => j.n === C.net.n), 'the third player joins')
  check(A.sf.present.length === 3, 'three players are in the fight', `${A.sf.present.length}`)
  B.close()
  await until(() => A.sf.present.length === 2, 'the others hear that a player dropped')
  check(!A.sf.present.includes(B.net.n) && A.sf.fight.log.some((e) => e.type === 'player-fled' && e.player === pb), 'a dropped player has fled and their creatures are out of it')
  check(!A.sf.over, 'the fight goes on without the dropped player')

  // --- a late joiner sees the current state; every client agrees ------------------------------------------------------------
  const D = new Peer('fights-1')
  await connected(D)
  await until(() => D.fn.fights.size > 0, 'a late client is told of the fight in progress')
  check(logOf(D.sf) === logOf(A.sf) && D.sf.round === A.sf.round, 'the late joiner replays to the same fight state', `round ${D.sf.round}`)
  check(D.seen.start[0].mine === false, 'the late client is a spectator of it')

  // --- the end: claims are released and the fight is forgotten ----------------------------------------------------------------
  for (let i = 0; i < 12 && A.seen.end.length === 0; i++) {
    const sf = A.sf
    const round = sf.round
    for (const p of [A, C]) {
      if (!sf.present.includes(p.net.n)) continue
      const pid = p.fn.pid
      p.fn.publish(p.sf, menu(sf.fight, pid).flee.legal ? flee : { stance: 'noble', actions: {} })
    }
    await until(() => A.seen.end.length > 0 || A.sf.round > round, 'a round resolves')
  }
  await until(() => A.seen.end.length > 0 && D.seen.end.length > 0, 'the fight ends once everyone has fled')
  check(A.fn.fights.size === 0 && D.fn.fights.size === 0, 'every client forgets a finished fight')
  A.fn.start({ seed: 3, at: { x: 0, z: 0 }, wild: [wild('5,6,1,0')], roster: A.roster() })
  await until(() => A.seen.start.length > 1, 'its creatures can be fought again')
  check(A.seen.start.at(-1).mine === true, 'the claim on a finished fight\'s creatures is released')

  // --- the roll that misses draws no one --------------------------------------------------------------------------------------
  {
    const [P, Q] = [new Peer('fights-3'), new Peer('fights-3')]
    await connected(P); await connected(Q)
    const own = P.party.six()[0]
    const taught = Object.keys(MOVES).slice(-4)
    P.party.get(own.id).moves = taught
    P.fn.start({ seed: MISS, at: { x: 0, z: 10 }, wild: [wild('7,7,1,0')], roster: P.roster() })
    await until(() => Q.fn.fights.size === 1, 'the second client hears the fight')
    check(Q.sf.drawnIn([wild('7,7,1,2', 4)]).length === 0, 'a joiner whose roll misses draws in nothing, however near a stranger stands')
    const theirs = Q.sf.fight.creatures.get(fightId(P.fn.pid, own.id))
    check(JSON.stringify(theirs.moves.map((m) => m.name)) === JSON.stringify(taught) && JSON.stringify(theirs.moves.map((m) => m.name)) !== JSON.stringify(own.moves.map((m) => m.name)), 'a creature fights with the moves it carries, on every client, not its form\'s default four')
  }

  // --- full side ------------------------------------------------------------------------------------------------------------
  const R = 'fights-2'
  const F = [new Peer(R), new Peer(R), new Peer(R), new Peer(R)]
  for (const p of F) await connected(p)
  F[0].fn.start({ seed: 1, at: { x: 0, z: 0 }, wild: [wild('1,1,1,0')], roster: F[0].roster() })
  await until(() => F.every((p) => p.fn.fights.size === 1), 'everyone in the room hears the fight')
  for (const p of F.slice(1, 3)) {
    p.fn.join(p.sf, p.roster(1), [])
    await until(() => p.seen.join.some((j) => j.n === p.net.n), 'a player joins')
  }
  F[3].fn.join(F[3].sf, F[3].roster(1), [])
  await until(() => F[3].seen.denied.length > 0, 'the fourth player asks to join')
  const seated = F[0].sf.present.length
  check(PER_SIDE === 3 && seated === 3 && F[3].seen.denied.at(-1).ev.why === 'full', `up to ${PER_SIDE} players a side: the fourth is refused`, `seated ${seated}`)
  const logs = new Set(F.map((p) => logOf(p.sf)))
  check(logs.size === 1, 'all four clients hold the same fight log')

  // --- what a real party and a trainer put on the wire ---------------------------------------------------------------
  const RULES = { reserve: [], allies: [], sharp: false, pinned: false, corrupt: false, potions: 0 }
  const T = [new Peer('fights-t'), new Peer('fights-t')]
  for (const p of T) await connected(p)
  const [host, friend] = T
  const lead = host.party.get(host.party.out(1)[0])
  lead.hp = 5.292
  host.party.syncSlots(6)
  for (let k = 2; k < 6; k++) host.party.add(STARTERS[k % STARTERS.length], 6, 50)
  const foes = (ids) => ids.map((id) => ({ ...wild(id), level: 5 }))
  host.fn.start({ seed: 21, at: { x: 0, z: 0 }, wild: foes(['trainer:3:0', 'guardian:7:1', 'guardian:7:2', 'guardian:7', 'trainer:3:1', 'trainer:3:w2']), roster: host.roster(6) })
  await until(() => friend.fn.fights.size === 1, 'a party with hurt creatures, six out, against trainer and keeper ids is held by the relay')
  check(host.sf.fight.creatures.get(fightId(host.fn.pid, lead.id))?.hp === 5, 'a hurt creature keeps its HP, whole points, on the wire', String([...host.sf.fight.creatures.keys()]))
  host.fn.leave(host.sf)
  await until(() => friend.fn.fights.size === 0, 'the first trainer fight closes')
  lead.hp = lead.maxHp

  host.fn.start({ seed: 22, at: { x: 0, z: 0 }, wild: foes(['trainer:4:0']), roster: host.roster(2), rules: { ...RULES, reserve: foes(['trainer:4:1', 'trainer:4:2']), sharp: true, pinned: true, potions: 2 } })
  await until(() => friend.fn.fights.size === 1 && host.sf !== undefined, 'a trainer fight starts')
  const wildOut = (sf) => [...sf.fight.creatures.values()].filter((c) => c.side === 'wild' && c.out).length
  const tf = host.sf
  check(wildOut(tf) === 1 && wildOut(friend.sf) === 1, 'a trainer begins with one creature out, on every client')
  check(tf.gathering([{ ...wild('1,2,3,4'), x: 1, z: 0 }]) === null && tf.drawnIn([{ ...wild('1,2,3,4'), x: 1, z: 0 }]).length === 0, 'no stranger comes to a trainer fight')
  check(menu(tf.fight, host.fn.pid).flee.legal === false, 'a cornered player is told she cannot flee')
  host.fn.publish(tf, { ...attackPick(tf, host.fn.pid), flee: true })
  await until(() => tf.fight.round === 1, 'a round of the trainer fight resolves')
  check(tf.fight.players.get(host.fn.pid).present && !tf.over, 'a Run from a cornered fight does not happen')
  check(wildOut(tf) === 2 && wildOut(friend.sf) === 2, 'outnumbered, the trainer sends the next out, on every client')
  const hurt = tf.fight.creatures.get('trainer:4:0')
  check(logOf(tf) === logOf(friend.sf), 'the trainer fight log is the same on both clients', `foe at ${hurt.hp.toFixed(0)}/${hurt.maxHp}`)
  host.fn.leave(tf)
  await until(() => friend.fn.fights.size === 0, 'the trainer fight closes')

  host.fn.start({ seed: 23, at: { x: 0, z: 0 }, wild: foes(['trainer:5:w0']), roster: host.roster(2), rules: { ...RULES, allies: foes(['trainer:5:0']), sharp: true } })
  await until(() => friend.fn.fights.size === 1 && host.sf !== undefined, 'a help fight starts')
  const ally = friend.sf.fight.creatures.get('trainer:5:0')
  check(ally.side === 'A' && ally.owner === null && ally.out, 'the trainer in trouble fights on the players\' side, on every client')
  host.fn.publish(host.sf, attackPick(host.sf, host.fn.pid))
  await until(() => host.sf.fight.round === 1, 'a round of the help fight resolves')
  check(logOf(host.sf).includes('trainer:5:0') && logOf(host.sf) === logOf(friend.sf), 'the ally acts in the round, the same on both clients')
  host.fn.leave(host.sf)
  await until(() => friend.fn.fights.size === 0, 'the help fight closes')

  host.fn.start({ seed: 24, at: { x: 0, z: 0 }, wild: [{ ...wild('8,8,8,8'), corrupt: true }], roster: host.roster(1), rules: { ...RULES, corrupt: true } })
  await until(() => friend.fn.fights.size === 1 && host.sf !== undefined, 'a corrupted fight starts')
  check(menu(friend.sf.fight, `p${host.net.n}`).tame.legal === false, 'a corrupted shared fight cannot be tamed from')
  check(friend.sf.fight.creatures.get('8,8,8,8').maxHp === fighterHp('8,8,8,8') * 2, 'a corrupted foe has its doubled stats on every client')
} finally {
  for (const p of peers) { p.net.closed = true; try { p.net.socket.close() } catch {} }
  server.kill()
}

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
