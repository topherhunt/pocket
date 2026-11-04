// The v5 game's party management and notices (design/pocket/systems/evolution.md, respect.md Your creatures, tips.md, v5-client.md §C): the evolve notice, four moves carried through evolution, the lead / release / retune offers, the evolution-condition tips, and a quest resolution that turns into a fight.
//
//   node scripts/check-game-party.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { careOffers } from '../src/game/play/care.js'
import { townStations } from '../src/game/play/town.js'
import { waitingKinds } from '../src/game/play/evolve.js'
import { Notices, NOTICE_S } from '../src/game/play/notices.js'
import { questEncounter } from '../src/game/play/quest-fight.js'
import { FORMS, MOVES, formStats, worth } from '../src/pocket/stats.js'
import { evolveLevel } from '../src/pocket/evolution.js'
import { TIPS } from '../src/v2/talk/tips.js'
import { Party } from '../src/v2/fight/party.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const throws = (fn) => { try { fn() } catch { return true } return false }

const pkg = readPackage()
const { world: pworld } = pkg
const ground = worldGround(pkg)
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const newGame = () => {
  let text = null
  return new PocketGame({ world: { ...pworld, seed: 1 }, ground, rule, clock: new WorldClock(), save: { read: () => text, write: (s) => { text = s } }, bodies, cover: null })
}
const bonded = Object.keys(FORMS).find((f) => FORMS[f].by === 'bonded' && FORMS[f].into !== null && FORMS[FORMS[f].into].tier !== 'A')
const into = FORMS[bonded].into

// ---- Notices
{
  const n = new Notices()
  check(n.current(0) === null, 'no notice queued shows nothing')
  n.add('a'); n.add('b')
  check(n.current(10) === 'a' && n.current(10 + NOTICE_S - 1) === 'a', 'the first notice stays up for its seconds')
  check(n.current(10 + NOTICE_S) === 'b', 'it expires after NOTICE_S and the next one shows')
  n.dismiss()
  check(n.current(100) === null, 'dismissing the shown notice clears it')
}

// ---- Evolving: notice, four moves
{
  const game = newGame()
  game.slots(4)
  const id = game.party.add(bonded, evolveLevel(FORMS[into].tier), 100)
  game.apply({ type: 'creature-lead', ids: [id] })
  const movesBefore = [...game.party.get(id).moves]
  check(movesBefore.length === 4 && movesBefore.every((m) => m in MOVES), 'a new creature stores four moves from its form', movesBefore.join())
  game.apply({ type: 'tick', dt: 0.1 })
  check(game.party.get(id).form === into, 'a bonded walker at its evolve level evolves on a tick')
  const notes = game.takeNotices()
  check(notes.length === 1 && notes[0].includes(into), 'the evolution is one notice naming the new form', notes.join(' | '))
  check(game.takeNotices().length === 0, 'taking notices drains them')
  check(game.party.get(id).moves.join() === movesBefore.join(), 'evolving keeps the four moves')
  const fighter = game.party.six().find((f) => f.id === id)
  check(fighter !== undefined && movesBefore.every((m) => fighter.moves.includes(MOVES[m])), 'the fighter built for combat carries the pre-evolution moves')
  game.save?.write?.(null)
  const round = Party.load(JSON.parse(JSON.stringify(game.party.save())))
  check(round.get(id).moves.join() === movesBefore.join(), 'the moves survive a save and load')
  const old = JSON.parse(JSON.stringify(game.party.save()))
  old.creatures.forEach((c) => { delete c.moves })
  check(throws(() => Party.load(old)), 'a save with no moves throws on load')
}

// ---- Lead, release, retune
{
  const game = newGame()
  game.slots(10)
  const extra = []
  for (let i = 0; i < 7; i++) extra.push(game.party.add(bonded, 5 + i, 50))
  const offers = () => careOffers(game)
  const leadOffer = offers().find((o) => o.id.startsWith('lead:'))
  check(leadOffer !== undefined && typeof leadOffer.say({}) === 'string' && !leadOffer.say({}).includes('undefined'), 'a lead offer exists with a say line')
  check(offers().every((o) => !o.id.startsWith('retune:')), 'no retune offers away from the enchanter')
  check(offers().some((o) => o.id.startsWith('release:')), 'release offers exist while she holds more than one creature')
  const victim = extra[extra.length - 1]
  const rel = offers().find((o) => o.id === `release:${victim}`)
  game.apply(rel.event)
  check(!game.party.creatures.has(victim) && rel.say().includes('free'), 'releasing a creature frees it and says so')
  // at the enchanter
  const ench = townStations(game).find((s) => s.id === 'enchanter')
  game.player.x = ench.x; game.player.z = ench.z
  const retunes = offers().filter((o) => o.id.startsWith('retune:'))
  check(retunes.length >= 2, 'at the enchanter with more creatures than six, retune offers appear', retunes.map((o) => o.id).join())
  const best = retunes.find((o) => o.id === 'retune:best')
  const fee = Number.parseInt(best.detail, 10) || 0
  if (fee > 0) {
    game.purse = { ...game.purse, coins: fee - 1 }
    const poor = careOffers(game).find((o) => o.id === 'retune:best')
    check(!poor.enabled, 'without the coins the retune is disabled')
    check(throws(() => game.apply(best.event)), 'applying a retune without the coins throws')
    game.purse = { ...game.purse, coins: fee }
  }
  const coins = game.purse.coins
  game.apply(best.event)
  const levels = [...game.party.creatures.values()].map((c) => c.level).sort((a, b) => b - a)
  const six = [...game.party.pocket.six].map((id) => game.party.get(id).level).sort((a, b) => b - a)
  check(six.join() === levels.slice(0, six.length).join(), 'retune to my best six puts the highest levels in the six', six.join())
  check(game.purse.coins === coins - fee, 'the retune fee is charged', `${coins} -> ${game.purse.coins} (fee ${fee})`)
  game.player.x = ench.x + 500
  check(throws(() => game.apply(best.event)), 'retuning away from the enchanter throws')
}

// ---- Evolution hints
{
  const game = newGame()
  game.slots(4)
  const id = game.party.add(bonded, evolveLevel(FORMS[into].tier), 100)
  game.apply({ type: 'creature-lead', ids: [id] })
  check(waitingKinds(game).length === 0, 'a bonded walker at its level waits on nothing')
  game.party.get(id).respect = 0
  const kinds = waitingKinds(game)
  check(kinds.includes('bonded'), 'a walker at its level without the bond waits on "bonded"', kinds.join())
  const live = game.host._tipState()
  const fires = TIPS.filter((t) => ['evolve-bonded', 'evolve-dawn', 'evolve-home', 'evolve-sleep'].includes(t.id) && t.raise?.some(([, when]) => when(live))).map((t) => t.id)
  check(live.waiting.includes('bonded') && fires.join() === 'evolve-bonded', 'the game feeds the tips its waiting state, so the bonded hint fires', `${live.waiting} -> ${fires}`)
}

// ---- Quest fight
{
  const spec = { id: 'quest:probe', biome: 'forest' }
  const enc = questEncounter(spec, { seed: 1, level: 12, x: 5, z: 6 })
  check(enc.quest === 'quest:probe' && enc.pack.length === 1 && enc.level <= 12 + 5, 'a quest encounter is a one-foe pack tagged with its quest', `${enc.form} L${enc.level}`)
  check(throws(() => questEncounter({ id: 'quest:probe', biome: 'nowhere' }, { seed: 1, level: 12, x: 0, z: 0 })), 'a quest in an unknown biome throws')
}

// ---- A quest resolution that is a fight, through the game
{
  const game = newGame()
  game.slots(4)
  const top = Object.keys(FORMS).filter((f) => FORMS[f].tier !== 'A').sort((a, b) => worth(formStats(b, 100)) - worth(formStats(a, 100)))[0]
  const strong = [1, 2, 3].map(() => game.party.add(top, 100, 50))
  game.apply({ type: 'creature-lead', ids: strong })
  const h = game.host
  let probe = null
  for (let e = 0; e < 12 && probe === null; e++) for (const t of h.facts.settlements.filter((x) => x.people === 'humans')) {
    const q = h.quests.questsFor(t.id, e).find((x) => x.resolutions.some((r) => r.fight))
    if (q !== undefined) { probe = { q, t, e }; break }
  }
  check(probe !== null, 'the game offers a quest with a fight resolution')
  const { q, t, e } = probe
  game.clock.seconds = e * 1800 + 5
  const now = () => game.clock.seconds
  game.teleport(t.x, 0, t.z)
  game.apply({ type: 'tick', dt: 1 })
  h.lines(q.giver.id, now(), 0)
  const place = h.quests.places.get(q.target)
  for (const holder of q.leads.filter((l) => l.requires === null && l.place === q.target).map((l) => l.holder)) h.lines(holder, now(), 0)
  game.teleport(99999, 0, 99999)
  game.apply({ type: 'tick', dt: 1 })
  game.teleport(place.x, 0, place.z)
  game.apply({ type: 'tick', dt: 1 })
  const scene = h.scenes().find((s) => s.id === `quest:${q.id}`)
  check(h.quests.runs.get(q.id).stage === 'found' && scene !== undefined, 'arriving at the target finds the quest and opens its scene', h.quests.runs.get(q.id).stage)
  if (scene === undefined) process.exit(1)
  game.teleport(scene.x, 0, scene.z)
  const fightId = q.resolutions.find((r) => r.fight).id
  const begin = () => game.apply({ type: 'choose', id: scene.id, option: fightId })
  begin()
  check(game.fight.on && game.fight.enc.quest === scene.id && game.fight.enc.pack.length === 1, 'choosing the fight resolution begins a fight with one foe', game.fight.enc?.pack[0]?.form)
  const you = () => ({ x: game.player.x, z: game.player.z, headY: 1.7, standY: 1.7 })
  game.press('flee')
  for (let n = 0; n < 200 && game.fight.on; n++) {
    if (game.fight.session.mode === 'over') game.press('done')
    else game.fight.update(0.1, you())
  }
  check(!game.fight.on && h.quests.runs.get(q.id).stage === 'found', 'fleeing the quest fight leaves the quest found')
  game.party.healAll()
  begin()
  const session = game.fight.session
  session.fight.creatures.get(game.fight.enc.pack[0].id).hp = 1
  for (let n = 0; n < 400 && game.fight.on; n++) {
    const buttons = session.view().buttons.filter((b) => b.enabled)
    const pick = session.mode === 'over' ? buttons.find((b) => b.id === 'done') : buttons.find((b) => b.id.startsWith('tgt:')) ?? buttons.find((b) => b.id.startsWith('move:')) ?? buttons.find((b) => b.id === 'hold')
    if (pick === undefined) throw new Error(`stuck in mode ${session.mode}: ${JSON.stringify(session.view().buttons)}`)
    game.press(pick.id)
  }
  check(session.result.winner === 'players' && h.quests.runs.get(q.id).stage === 'resolved', 'winning the quest fight resolves the quest', h.quests.runs.get(q.id).stage)
}

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
