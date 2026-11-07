// Shared fights in a room (design/pocket/systems/v5-client.md Netplay step 4, netplay.md Over the wire): two PocketGames on one real relay, each with its FightShare, fight a wild creature and a guardian together. A starts, B (a peer who never struck anything) sees the foe held where A's fight has it, is invited, joins, and rounds played from each game's own panel end in equal fight logs; each creature fights with the moves its owner's party gives it; a second start on a held creature joins the fight that holds it; the foes are let go when the fight ends; a game with no share fights locally as before.
//
//   node scripts/check-game-fights.mjs

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readPackage } from './lib/world-package.mjs'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { Netplay } from '../src/net.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { FightShare } from '../src/game/play/fight-share.js'
import { DRAW_CHANCE, DRAW_M, INVITE_M, drawRoll } from '../src/pocket/netplay.js'
import { decodeRaster, rasterAt } from '../src/world/raster.js'

globalThis.location = { protocol: 'ws:', host: '127.0.0.1' }
let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const ROOT = resolve(import.meta.dirname, '..')
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'public/creatures/roster/roster.json'), 'utf8')).forms
const ANCHOR_MS = 1_000_000
const PORT = 34233
const DT = 0.1

const pkg = readPackage()
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const ground = worldGround(pkg)
const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const server = spawn(process.execPath, ['server/src/main.js'], { cwd: ROOT, env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT) }, stdio: ['ignore', 'ignore', 'inherit'] })
const wire = { at: ANCHOR_MS }
const nets = []

/** A game in the room; `shared` false leaves it with no relay (the solo game). */
function player(room, { shared = true } = {}) {
  const g = new PocketGame({ world: { ...pkg.world, seed: 1 }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save: memory(), bodies, cover, corrupt })
  g.room = { live: () => true, now: () => wire.at }
  g.apply({ type: 'room-clock', anchorMs: ANCHOR_MS, skipHours: 0 })
  // A natural strike would start a fight of its own; the gate starts them.
  g.wild.encounterCbs.length = 0
  g.health.hp = g.health.max ?? g.health.hp
  const out = { g }
  if (shared) {
    const netplay = new Netplay({ room, url: `ws://127.0.0.1:${PORT}/ws`, onState: () => {} })
    nets.push(netplay)
    out.share = g.fight.share = new FightShare({ netplay, host: g.fight, real: g.wild, standingEnc: (id) => g.guardians.encounterOfFighter(id) ?? g.trainers.encounterOfFighter(id), refused: (enc) => g.guardians.refused(enc) })
    out.netplay = netplay
  }
  return out
}

/** Frames of DT until `done()`, every game stepped on the room's clock and the relay's events pumped between them. */
async function until(players, done, what, ms = 8000) {
  const end = Date.now() + ms
  while (!done()) {
    if (Date.now() > end) { check(false, `${what} (timed out)`); return false }
    wire.at += DT * 1000
    for (const p of players) {
      p.g.update(DT)
      if (p.share) p.share.update(DT)
    }
    await wait(10)
  }
  return true
}

const logOf = (share) => JSON.stringify([...share.fn.fights.values()].map((sf) => sf.fight.log))

/** Her next order from her own panel: the first move (and target) on offer, until the session is waiting on the room. */
function order(g) {
  const s = g.fight.session
  for (let k = 0; k < 24 && (s.mode === 'root' || s.mode === 'target'); k++) {
    const v = s.view()
    const pickTarget = s.mode === 'target' ? v.buttons.find((b) => b.id.startsWith('tgt:')) : null
    const b = pickTarget ?? v.buttons.find((b) => b.enabled && b.id.startsWith('move:')) ?? v.buttons.find((b) => b.id === 'hold')
    g.press(b.id)
  }
}

const encOf = (c, rest = []) => ({
  id: c.id, family: c.family, form: c.form, tier: c.tier, level: c.level, danger: c.danger, roadM: c.roadM, rewardMul: c.rewardMul, reaction: c.reaction, x: c.x, z: c.z, corrupt: c.corrupt,
  pack: [c, ...rest].map((p) => ({ id: p.id, form: p.form, tier: p.tier, level: p.level })),
})

try {
  await wait(300)

  // ---- a peer fight: A starts, B watches, is invited, joins
  const A = player('gf-1'), B = player('gf-1')
  const spot = pkg.world.places.wreck
  const warmAt = (g, x, z) => { g.teleport(x, ground.surface(x, z), z); g.warm() }
  warmAt(A.g, spot.x, spot.z); warmAt(B.g, spot.x, spot.z)
  await until([A, B], () => A.netplay.n !== null && B.netplay.n !== null, 'both games are welcomed by the relay')
  const lowest = [...A.g.wild.list].sort((p, q) => p.level - q.level || (p.id < q.id ? -1 : 1))
  const foe = lowest.find((c) => lowest.some((o) => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 25)) ?? lowest[0]
  check(foe !== undefined, 'the wreck has wild creatures to fight', `${A.g.wild.list.length} streamed`)
  // The players stand 20 m from the foe, 3 m from each other: past a strike, inside the invitation.
  const away = (dx) => ({ x: foe.x + 20 + dx, z: foe.z })
  A.g.teleport(away(0).x, ground.surface(away(0).x, away(0).z), away(0).z)
  B.g.teleport(away(3).x, ground.surface(away(3).x, away(3).z), away(3).z)
  await until([A, B], () => true, '')

  A.g.wild.freeze([foe.id])
  const enc = encOf(foe)
  check(A.g.fight.begin(enc, A.g.player) === null && A.g.fight.busy && !A.g.fight.on, 'in a room a fight begins by asking the relay: no session yet, the game is busy')
  await until([A, B], () => A.g.fight.on, 'the relay seats A in her fight')
  const sf = A.share.mine
  check(sf !== null && sf.present.length === 1 && A.g.fight.session.shared.sf === sf, 'A plays the shared fight')
  await until([A, B], () => B.share.fn.fights.size === 1, 'B hears of it')
  check(!B.g.fight.on && B.share.fn.fights.get(sf.id).fight.seed === sf.fight.seed, 'B holds the same fight and plays none')

  await until([A, B], () => B.g.wild.byId.get(foe.id).mode === 'engaged' && B.g.wild.pins.has(foe.id), 'B holds the foe')
  const bFoe = B.g.wild.byId.get(foe.id)
  check(Math.hypot(bFoe.x - foe.x, bFoe.z - foe.z) < 0.05, 'B draws the foe where A has it', `${Math.hypot(bFoe.x - foe.x, bFoe.z - foe.z).toFixed(3)} m`)
  check(B.g.guardians.due() === null && B.share.invitation(B.g.player)?.id === sf.id, `B is invited to the fight (within ${INVITE_M} m)`)

  B.g.apply({ type: 'join-fight', id: sf.id })
  check(B.g.fight.busy && !B.g.fight.on, 'a join asks the relay first')
  await until([A, B], () => B.g.fight.on && A.share.mine.present.length === 2, 'B joins')
  const roll = drawRoll(sf.fight.seed, 1)
  const wantMate = roll < DRAW_CHANCE && lowest.some((o) => o !== foe && Math.hypot(o.x - sf.at.x, o.z - sf.at.z) <= DRAW_M)
  check(sf.wild.size === (wantMate ? 2 : 1) && B.share.fn.fights.get(sf.id).wild.size === sf.wild.size, `the seeded roll ${roll.toFixed(2)} ${wantMate ? 'draws a second creature in' : 'draws no one in'}`, `${sf.wild.size} wild`)
  check(B.g.fight.session.shared.pid !== A.g.fight.session.shared.pid, 'each player has her own id in the fight')

  // Each creature fights with the moves its owner's party gave it.
  for (const [p, who] of [[A, 'A'], [B, 'B']]) {
    const pid = p.share.fn.pid
    const mine = [...sf.fight.creatures.values()].filter((c) => c.owner === pid)
    const ok = mine.length > 0 && mine.every((c) => JSON.stringify(c.moves.map((m) => m.name)) === JSON.stringify(p.g.party.get(c.id.slice(pid.length + 1)).moves))
    check(ok, `${who}'s creatures fight with their own moves`, mine.map((c) => c.moves.map((m) => m.name).join('/')).join(' | '))
  }

  // Rounds from each panel.
  let rounds = 0
  for (let k = 0; k < 3 && !sf.over; k++) {
    const r = sf.round
    order(A.g)
    check(A.g.fight.session.mode === 'wait', `round ${r}: A has ordered and waits on B`)
    order(B.g)
    await until([A, B], () => sf.round > r || sf.over, `round ${r} resolves`)
    rounds++
    await until([A, B], () => A.share.fn.fights.size === 0 || JSON.stringify([...A.share.fn.fights.values()].map((x) => x.fight.log)) === JSON.stringify([...B.share.fn.fights.values()].map((x) => x.fight.log)), 'logs agree')
    if (A.share.fn.fights.size > 0 && B.share.fn.fights.size > 0) check(logOf(A.share) === logOf(B.share), `round ${r}: both clients hold the same fight log`, `${sf.fight.log.length} events`)
  }
  check(rounds >= 1, `${rounds} round${rounds === 1 ? '' : 's'} played from the two panels`)

  // Finish: everyone flees (or the fight ended on its own), sessions are collected, the foes go back to their day.
  const finish = async (ps) => {
    for (let k = 0; k < 400 && ps.some((p) => p.g.fight.busy); k++) {
      for (const p of ps) {
        const s = p.g.fight.session
        if (s === null) continue
        const v = s.view()
        const b = v.buttons.find((x) => x.id === 'done') ?? (s.mode === 'root' || s.mode === 'target' ? v.buttons.find((x) => x.id === 'flee' && x.enabled) : null)
        if (b) p.g.press(b.id)
        else if (s.mode === 'root') order(p.g)
      }
      let ticked = false // until ticks nothing once its test holds
      await until(ps, () => { const t = ticked; ticked = true; return t }, '')
    }
  }
  await finish([A, B])
  await until([A, B], () => A.share.fn.fights.size === 0 && B.share.fn.fights.size === 0, 'the relay ends the fight on both clients')
  check(!A.g.fight.busy && !B.g.fight.busy, 'both games are free of the fight', `A ${A.g.fight.busy} B ${B.g.fight.busy}`)
  const held = (g) => [...g.wild.list].filter((c) => c.mode === 'engaged' && g.wild.pins.has(c.id)).map((c) => c.id)
  check(held(A.g).length === 0 && held(B.g).length === 0, 'no foe stays held on either client after the fight')
  const stateOf = (g, id) => { const c = g.wild.byId.get(id); return c === undefined ? 'absent' : g.wild.gone.has(id) ? 'gone' : c.mode }
  check(stateOf(A.g, foe.id) === stateOf(B.g, foe.id), 'the foe ends in the same state on both clients', `${stateOf(A.g, foe.id)} / ${stateOf(B.g, foe.id)}`)

  // ---- a second start on a held creature joins the fight that holds it
  const C = player('gf-2'), D = player('gf-2')
  for (const p of [C, D]) warmAt(p.g, spot.x, spot.z)
  await until([C, D], () => C.netplay.n !== null && D.netplay.n !== null, 'two more games are welcomed')
  const prey = [...C.g.wild.list].sort((p, q) => p.level - q.level)[0]
  for (const p of [C, D]) p.g.teleport(prey.x + 20, ground.surface(prey.x + 20, prey.z), prey.z)
  C.g.wild.freeze([prey.id])
  C.g.fight.begin(encOf(prey), C.g.player)
  await until([C, D], () => C.g.fight.on, 'C is seated')
  D.g.wild.freeze([prey.id])
  D.g.fight.begin(encOf(prey), D.g.player)
  await until([C, D], () => D.g.fight.on, 'D, whose start was refused, is seated in the fight that holds the creature')
  check(C.share.mine !== null && C.share.mine.present.length === 2 && D.share.mine?.id === C.share.mine.id,'a second start on a held creature joins that fight instead', `${C.share.mine?.present.length} in it`)
  await finish([C, D])
  await until([C, D], () => C.share.fn.fights.size === 0 && D.share.fn.fights.size === 0, 'the fight ends')

  // ---- a guardian fight is shared like any wild creature
  const E = player('gf-3'), F = player('gf-3')
  const guard = E.g.guardians.roster[0]
  for (const [p, dx] of [[E, 0], [F, 2]]) p.g.teleport(guard.x + dx, ground.surface(guard.x + dx, guard.z), guard.z)
  await until([E, F], () => E.netplay.n !== null && F.netplay.n !== null, 'two more games are welcomed')
  E.g.challenge(guard.id)
  await until([E, F], () => E.g.fight.on, 'the guardian challenges E through the relay')
  await until([E, F], () => F.share.invitation(F.g.player) !== null, 'F is invited to the guardian fight')
  F.g.apply({ type: 'join-fight', id: F.share.invitation(F.g.player).id })
  await until([E, F], () => F.g.fight.on && E.share.mine.present.length === 2, 'F joins the guardian fight')
  check(F.g.fight.enc.guardian === guard.id, 'the joiner holds the guardian encounter', `guardian ${guard.id}`)
  await finish([E, F])
  await until([E, F], () => E.share.fn.fights.size === 0, 'the guardian fight ends')
  check(!E.g.guardians.beaten(guard.id) || E.g.progress.guardians.has(guard.id), 'the guardian fight settles through the game as a guardian fight')

  // ---- a trainer's fight, and a keeper's, go through the relay and take a friend
  const G = player('gf-5'), H = player('gf-5')
  await until([G, H], () => G.netplay.n !== null && H.netplay.n !== null, 'two games for the trainer fight are welcomed')
  const t = G.g.trainers.roster.find((c) => c.role === 'challenger' && c.party.length > 1)
  for (const [p, dx] of [[G, 0], [H, 2]]) p.g.teleport(t.x + dx, ground.surface(t.x + dx, t.z), t.z)
  G.g.fight.begin(G.g.trainers.encounter(t), G.g.player)
  await until([G, H], () => G.g.fight.on, 'the trainer fight opens through the relay')
  check(G.g.fight.session.shared !== null && G.share.mine.fight.sharp, 'a trainer fight is held by the room, sharp')
  await until([G, H], () => H.share.invitation(H.g.player) !== null, 'the friend is invited to the trainer fight')
  H.g.apply({ type: 'join-fight', id: H.share.invitation(H.g.player).id })
  await until([G, H], () => H.g.fight.on, 'the friend joins the trainer fight')
  check(H.g.fight.enc.trainerN === t.n, 'the joiner holds the trainer encounter', `trainer ${t.n}`)
  await finish([G, H])
  await until([G, H], () => G.share.fn.fights.size === 0, 'the trainer fight ends')
  check(!G.g.fight.on && !H.g.fight.on, 'both players are out of the trainer fight')

  const I = player('gf-6'), J = player('gf-6')
  await until([I, J], () => I.netplay.n !== null && J.netplay.n !== null, 'two games for the keeper fight are welcomed')
  const door = I.g.guardians.roster.find((d) => d.keeper !== null)
  for (const [p, dx] of [[I, 0], [J, 2]]) p.g.teleport(door.x + dx, ground.surface(door.x + dx, door.z), door.z)
  for (const s of I.g.medals.plan.sources) I.g.progress.medals.add(s.id)
  I.g.challenge(door.id)
  await until([I, J], () => I.g.fight.on, 'the keeper fight opens through the relay')
  check(I.share.mine.fight.sharp && I.share.mine.potions === door.keeper.potions, 'a keeper fight is held by the room, potions and all')
  await until([I, J], () => J.share.invitation(J.g.player) !== null, 'the friend is invited to the keeper fight')
  J.g.apply({ type: 'join-fight', id: J.share.invitation(J.g.player).id })
  await until([I, J], () => J.g.fight.on, 'the friend joins the keeper fight')
  check(J.g.fight.enc.gate === true, 'the joiner holds the keeper encounter')
  await finish([I, J])
  await until([I, J], () => I.share.fn.fights.size === 0, 'the keeper fight ends')

  // ---- nothing left to send: home at once, in a room as alone
  const K = player('gf-7'), L = player('gf-7')
  await until([K, L], () => K.netplay.n !== null && L.netplay.n !== null, 'two games for the spent rule are welcomed')
  for (const c of K.g.party.creatures.values()) c.hp = 0
  check(K.g.fight.spent, 'a party all fainted is spent')
  const [hers, his] = L.g.trainers.roster
  for (const p of [K, L]) p.g.teleport(hers.x, ground.surface(hers.x, hers.z), hers.z)
  L.g.fight.begin(L.g.trainers.encounter(hers), L.g.player)
  await until([K, L], () => K.share.fn.fights.size === 1, 'the spent player hears a fight')
  check(K.share.invitation(K.g.player) === null, 'a spent player is invited to no fight')
  const home = K.g.fight.begin(K.g.trainers.encounter(his), K.g.player)
  check(home !== null && home.shared === null && K.share.pending === null, 'a spent player is sent home without asking the relay')

  // ---- no share: the game fights locally
  const S = player('gf-4', { shared: false })
  warmAt(S.g, spot.x, spot.z)
  const solo = [...S.g.wild.list].sort((p, q) => p.level - q.level)[0]
  S.g.teleport(solo.x + 20, ground.surface(solo.x + 20, solo.z), solo.z)
  S.g.wild.freeze([solo.id])
  const session = S.g.fight.begin(encOf(solo), S.g.player)
  check(session !== null && S.g.fight.on && session.shared === null, 'with no relay the fight is local and opens at once')
} finally {
  for (const n of nets) { n.closed = true; try { n.socket.close() } catch {} }
  server.kill()
}

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
