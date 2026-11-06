// Gathering: who else comes to a wild fight, and the creatures she calls out (design/pocket/systems/combat.md, Who fights).
//
//   node scripts/check-game-gather.mjs

import { joinWild, resolveRound, score, sendNext, startFight } from '../src/pocket/combat.js'
import { menu } from '../src/pocket/field.js'
import { ABOVE_MOST, GATHER_M, OPEN_MOST, ROUND_MOST, SIDE_MAX, STANDS_ABOVE, gatherRoll, joiner, openChance, openers, roundChance } from '../src/pocket/gather.js'
import { fighter } from '../src/pocket/stats.js'
import { WildWorld } from '../src/pocket/wild-world.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { Netplay } from '../src/net.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { FightShare } from '../src/game/play/fight-share.js'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { readPackage } from './lib/world-package.mjs'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const refused = (fn, re) => { try { fn() } catch (e) { return re.test(e.message) } return false }

const mine = (n, level) => Array.from({ length: n }, (_, k) => fighter(`m${k}`, 'Coilet', level, { respect: 60 }))
const fightOf = ({ six, out, wild, reserve = [], seed = 7 }) => startFight({ seed, players: [{ id: 'p', side: 'players', stance: 'ruthless', freeSlot: false, six, out }], wild, reserve })
const holdAll = (f, extra = {}) => new Map([['p', { stance: 'noble', actions: Object.fromEntries([...f.creatures.values()].filter((c) => c.owner === 'p' && c.out).map((c) => [c.id, { kind: 'hold' }])), ...extra }]])

// ---- the chances
check(openChance(0) === 0 && openChance(-5) === 0, 'nothing gangs up on a party that does not outlevel it')
check(openChance(2) < openChance(10) && openChance(40) === OPEN_MOST, 'the further she outlevels them, the readier they gang up, to a cap', `${openChance(2)} ${openChance(10)} ${openChance(40)}`)
check(Math.abs(roundChance(40, 0) - ROUND_MOST) < 1e-9, 'on even numbers a round draws no one past the level cap')
check(roundChance(5, 0) < 0.1 && roundChance(5, 1) >= 0.3 && roundChance(5, 3) >= 0.65, 'outnumbering the wild makes a joiner much more likely', `${roundChance(5, 0).toFixed(2)} ${roundChance(5, 1).toFixed(2)} ${roundChance(5, 3).toFixed(2)}`)

// ---- who comes
const rolls = Array.from({ length: 2000 }, (_, k) => gatherRoll(k * 31, k % 9, 0))
check(rolls.every((r) => r >= 0 && r < 1) && Math.abs(rolls.reduce((a, b) => a + b, 0) / rolls.length - 0.5) < 0.03, 'the roll is uniform in [0, 1)')
check(gatherRoll(5, 2, 0) === gatherRoll(5, 2, 0) && gatherRoll(5, 2, 0) !== gatherRoll(5, 3, 0) && gatherRoll(5, 2, 0) !== gatherRoll(5, 2, 1), 'the roll is seeded by the fight, the round and the slot')
const crowd = Array.from({ length: 30 }, (_, k) => ({ id: `s${k}`, level: 1 }))
const opened = Array.from({ length: 200 }, (_, s) => openers(s, crowd, 40, 2).length)
check(Math.max(...opened) === SIDE_MAX - 2, `a gang tops the wild up to ${SIDE_MAX}, no further`, `largest added ${Math.max(...opened)}`)
check(openers(3, crowd, 1, 1).length === 0, 'a level-1 party draws no gang from level 1s')
const never = Array.from({ length: 300 }, (_, s) => joiner(s, 1, [{ id: 'big', level: 20 + ABOVE_MOST + 1 }], 20, 6, 1))
check(never.every((c) => c === null), `no stranger more than ${ABOVE_MOST} levels over her best joins`)
const often = Array.from({ length: 400 }, (_, s) => joiner(s, 1, [{ id: 'x', level: 20 }], 20, 4, 1)).filter(Boolean).length
check(often > 400 * 0.55 && often < 400 * 0.75, 'three extra creatures draw a joiner about 65% of rounds', `${often} of 400`)
check(joiner(1, 1, [{ id: 'x', level: 1 }], 40, 6, SIDE_MAX) === null, 'a full wild side draws no one')

// ---- fleeing
function mayFlee(levelGap) {
  const f = fightOf({ six: mine(2, 10 + levelGap), out: ['m0', 'm1'], wild: [fighter('w1', 'Coilet', 10)] })
  const w = f.creatures.get('w1')
  w.hp = Math.max(1, Math.floor(w.maxHp * 0.1))
  return score(f, w).some((o) => o.action.kind === 'flee')
}
check(!mayFlee(STANDS_ABOVE + 1), `no wild creature will flee a foe more than ${STANDS_ABOVE} levels over it`)
check(mayFlee(STANDS_ABOVE), `at exactly ${STANDS_ABOVE} levels over it, it still may`)
const worldText = readFileSync(new URL('../src/pocket/wild-world.js', import.meta.url), 'utf8')
check(worldText.includes("c.reaction === 'flee' && you.top - c.level > STANDS_ABOVE") && typeof WildWorld.prototype.strangers === 'function', 'on the map a shy creature outlevelled past that stalks her instead of backing off')

// ---- calling out
const six = mine(6, 20)
const f = fightOf({ six, out: ['m0'], wild: [fighter('w1', 'Coilet', 20)] })
check(menu(f, 'p').call.join() === 'm1,m2,m3,m4,m5', 'the bench is on offer to call out')
resolveRound(f, holdAll(f, { calls: ['m1', 'm2'] }))
check(['m0', 'm1', 'm2'].every((id) => f.creatures.get(id).out && f.creatures.get(id).fought), 'called creatures come out, more than the wild have, and earn from the fight')
check(f.log.filter((e) => e.type === 'called').length === 2, 'the fight says so')
check(refused(() => resolveRound(f, holdAll(f, { calls: ['w1'] })), /can't call/), 'a creature not hers cannot be called')
const full = fightOf({ six: mine(6, 20), out: ['m0', 'm1', 'm2'], wild: [fighter('w1', 'Coilet', 20)] })
resolveRound(full, holdAll(full, { calls: ['m3', 'm4', 'm5'] }))
const called = [...full.creatures.values()].filter((c) => c.owner === 'p' && c.out).length
check(called === SIDE_MAX, `all ${SIDE_MAX} can stand out at once`, `${called} out`)

// ---- joining
const j = fightOf({ six: mine(1, 20), out: ['m0'], wild: [fighter('w1', 'Coilet', 20)] })
const ev = joinWild(j, fighter('w2', 'Coilet', 18))
check(ev.type === 'joined' && j.creatures.get('w2').out && j.creatures.get('w2').side === 'wild', 'a joiner is out at once')
check(menu(j, 'p').tame.legal === false, 'with a joiner there she cannot tame: she is no longer alone with it')

// ---- a trainer's next
const t = fightOf({ six: mine(3, 20), out: ['m0', 'm1'], wild: [fighter('w1', 'Coilet', 20)], reserve: [fighter('w2', 'Coilet', 20)] })
check(sendNext(t).id === 'w2' && t.creatures.get('w2').out, 'a trainer sends their next to a field they are outnumbered on')
check(sendNext(t) === null, 'with no one waiting, no one comes')

// ---- through the real game
globalThis.location = { protocol: 'ws:', host: '127.0.0.1' }
const ROOT = resolve(import.meta.dirname, '..')
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'public/creatures/roster/roster.json'), 'utf8')).forms
const pkg = readPackage()
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const ground = worldGround(pkg)
const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
const memory = () => { let text = null; return { read: () => text, write: (t) => { text = t } } }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const PORT = 34244, DT = 0.1, ANCHOR_MS = 1_000_000
const wire = { at: ANCHOR_MS }

function player(room = null) {
  const g = new PocketGame({ world: { ...pkg.world, seed: 1 }, ground, rule, clock: new WorldClock({ anchorMs: room === null ? 1 : 0 }), save: memory(), bodies, cover, corrupt })
  if (room !== null) {
    g.room = { live: () => true, now: () => wire.at }
    g.apply({ type: 'room-clock', anchorMs: ANCHOR_MS, skipHours: 0 })
  }
  g.wild.encounterCbs.length = 0
  g.party.pocket.slots = 6
  for (const k of [0, 1, 2, 3]) g.party.add('Saltdromad', 40 - k, 60)
  const spot = pkg.world.places.wreck
  g.teleport(spot.x, ground.surface(spot.x, spot.z), spot.z)
  g.warm()
  return g
}
const encOf = (c) => ({ id: c.id, family: c.family, form: c.form, tier: c.tier, level: c.level, danger: c.danger, roadM: c.roadM, rewardMul: c.rewardMul, reaction: c.reaction, x: c.x, z: c.z, corrupt: c.corrupt, pack: [{ id: c.id, form: c.form, tier: c.tier, level: c.level }] })
// Beside a creature with strangers in reach, and an encounter on it whose seed opens a gang. A fight's seed mixes the clock, so the host's seconds are pinned to a moment that rolls one.
function gangAt(g, spare = 0) {
  for (let second = 0; second < 2000; second++) {
    g.fight.seconds = () => second
    for (const c of g.wild.list) {
      const near = g.wild.strangers(c.x, c.z, GATHER_M).filter((o) => o.id !== c.id)
      const enc = encOf(c)
      const came = openers(g.fight.seedOf(enc), near, g.party.top(), 1).length
      if (came > 0 && near.length - came >= spare) {
        g.teleport(c.x, ground.surface(c.x, c.z), c.z)
        return { enc, near }
      }
    }
  }
  throw new Error(`no creature near the player opens a gang with ${spare} strangers to spare`)
}
// Orders every creature to hold, calling out the first of the bench.
function holdRound(g) {
  const s = g.fight.session
  for (let k = 0; k < 24 && s.mode === 'root'; k++) {
    const b = s.view().buttons
    if (b.some((o) => o.id === 'call' && o.enabled) && s.calls.length === 0) { g.press('call'); g.press(s.view().buttons[0].id); continue }
    g.press('hold')
  }
}

const solo = player()
const { enc } = gangAt(solo)
const opener = enc.id
solo.fight.begin(enc, solo.player)
check(enc.pack.length >= 2 && enc.pack.length <= SIDE_MAX, 'strangers gang up as a wild fight opens, in the real game', `${enc.pack.length} wild`)
const inFight = [...solo.fight.session.fight.creatures.values()].filter((c) => c.side === 'wild').map((c) => c.id)
check(enc.pack.every((p) => inFight.includes(p.id)), 'every one of the gang is in the fight')
check(enc.pack.slice(1).every((p) => solo.wild.byId.get(p.id).mode === 'engaged'), 'and on the map every stranger is held', opener)

const lone = player(), ids = [...lone.party.creatures.keys()]
const tr = lone.trainers.encounter(lone.trainers.roster[0])
const trainerPack = tr.pack.length
lone.fight.begin(tr, lone.player)
check(tr.pack.length === trainerPack, "no stranger joins a trainer's fight as it opens", `${trainerPack} on their side, ${ids.length} hers`)

const server = spawn(process.execPath, ['server/src/main.js'], { cwd: ROOT, env: { ...process.env, HOST: '127.0.0.1', PORT: String(PORT) }, stdio: ['ignore', 'ignore', 'inherit'] })
const nets = []
try {
  await wait(300)
  const seat = (g) => {
    const netplay = new Netplay({ room: 'gather-1', url: `ws://127.0.0.1:${PORT}/ws`, onState: () => {} })
    nets.push(netplay)
    return { g, netplay, share: g.fight.share = new FightShare({ netplay, host: g.fight, real: g.wild, standingEnc: (id) => g.guardians.encounterOfFighter(id) ?? g.trainers.encounterOfFighter(id), refused: (e) => g.guardians.refused(e) }) }
  }
  const A = seat(player('gather-1')), B = seat(player('gather-1'))
  const step = async (done, what, ms = 8000) => {
    const end = Date.now() + ms
    while (!done()) {
      if (Date.now() > end) { check(false, `${what} (timed out)`); return false }
      wire.at += DT * 1000
      for (const p of [A, B]) { p.g.update(DT); p.share.update(DT) }
      await wait(10)
    }
    return true
  }
  await step(() => A.netplay.n !== null && B.netplay.n !== null, 'both are welcomed')
  const glades = A.g.world.walk.nodes.filter((n) => n.kind === 'glade')
  let shared = null
  for (let k = 0; shared === null; k++) {
    if (k === glades.length) throw new Error('no glade has a gang with a stranger to spare')
    const n = glades[k]
    for (const g of [A.g, B.g]) { g.teleport(n.x, ground.surface(n.x, n.z), n.z); g.warm() }
    try { shared = gangAt(A.g, 1).enc } catch (e) { if (!/to spare/.test(e.message)) throw e }
  }
  B.g.teleport(A.g.player.x, ground.surface(A.g.player.x, A.g.player.z), A.g.player.z)
  const size = () => [...A.share.fn.fights.values()][0]?.wild.size ?? 0
  A.g.fight.begin(shared, A.g.player)
  await step(() => A.g.fight.on, 'the relay seats her')
  await step(() => B.share.fn.fights.size === 1, 'the peer hears of the fight')
  const opened = size()
  check(opened === shared.pack.length, 'the relay takes a gang as the fight opens', `${opened} wild`)
  const sf = A.share.mine
  let grew = false
  for (let r = 0; r < 14 && !grew && A.g.fight.on && !sf.over; r++) {
    holdRound(A.g)
    const was = sf.fight.round
    await step(() => sf.fight.round > was || sf.over, 'the round resolves')
    await step(() => A.g.fight.session.mode !== 'wait' || sf.over, 'the panel returns', 4000)
    grew = size() > opened
  }
  check(grew, 'a stranger joins a shared fight after a round', `${size()} wild`)
  const bf = B.share.fn.fights.get(sf.id)
  await step(() => bf.wild.size === sf.wild.size, 'the peer takes the joiner')
  check(JSON.stringify(bf.fight.log) === JSON.stringify(sf.fight.log), 'both clients hold the same fight log after a join')
} finally {
  for (const n of nets) n.close?.()
  server.kill()
}

console.log(failed === 0 ? '\nall ok' : `\n${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
