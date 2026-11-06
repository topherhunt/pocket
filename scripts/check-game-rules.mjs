// The v5 game rules (design/pocket/systems/danger.md XP and Doors, respect.md Your creatures, combat.md Fleeing): XP relative to the foe, Respect from feeding and talking on the world clock, the seeded chase, and the town-door level cut.
//
//   node scripts/check-game-rules.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { Stock } from '../src/pocket/stock.js'
import { Memory } from '../src/game/bot/memory.js'
import { wayField } from '../src/game/play/sites.js'
import { wildSource, DOORS, doorCut } from '../src/game/play/wild-source.js'
import { SPAWN } from '../src/pocket/spawn.js'
import { roomWild, spanAt, WILD } from '../src/v5/wild.js'
import { rasterAt } from '../src/world/raster.js'
import { CHASE_CHANCE, chaseRoll, chases } from '../src/pocket/encounter.js'
import { FORMS, fighter, formStats, worth } from '../src/pocket/stats.js'
import { evolveLevel } from '../src/pocket/evolution.js'
import { OWN } from '../src/pocket/respect.js'
import { Party, XP, packXp, starterForm, winXp } from '../src/v2/fight/party.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }

// ---- XP relative to the foe
const form = starterForm(7)
const at = (level) => ({ form, level })
const foeAt = (level, f = form) => fighter('w', f, level)
{
  // Bug first: a creature felled during a won fight shared the XP, and a level brought it back at full health.
  const p = new Party()
  const felled = p.add(form, 5, 50, 20), stood = p.add(form, 5, 50, 20)
  const foe = foeAt(5), pay = packXp(p.get(stood), [foe])
  const mine = [{ id: felled, hp: 0, respect: 50 }, { id: stood, hp: 9, respect: 50 }]
  const creatures = new Map(mine.map((m) => [m.id, { id: m.id, hp: m.hp, owner: 'you', fought: true }]))
  const fight = { creatures, players: new Map([['you', { hp: 1 }]]) }
  p.get(felled).xp = XP.toNext(5) - 1
  const { levels } = p.settle(fight, { winner: 'players', fled: false, mine }, [foe])
  check(p.get(felled).xp === XP.toNext(5) - 1 && p.get(felled).level === 5 && p.get(felled).hp === 0, 'a creature knocked out in a won fight earns no XP and stays down', `xp ${p.get(felled).xp}, L${p.get(felled).level}, hp ${p.get(felled).hp}`)
  check(p.get(stood).xp === pay && levels.length === 0, 'the survivors split the whole win', `${p.get(stood).xp} of ${pay}`)
}
{
  // Bug first: a flat per-foe XP let a level-30 creature keep levelling on level-5 foes.
  const per = winXp(at(30), foeAt(5))
  check(per < XP.toNext(30) / 500, 'a level-30 creature gains under 0.2% of a level from a level-5 foe', `${per.toFixed(2)} of ${XP.toNext(30)}`)
  const c = { ...at(5), xp: 0 }
  const p = new Party()
  let wins = 0
  while (c.level < 30 && wins < 1e6) { p.gainXp(c, winXp(c, foeAt(5))); wins++ }
  check(wins > 2000, 'level 5 to level 30 on level-5 foes takes thousands of wins', `${wins} wins`)
  for (const l of [20, 35, 50]) check(Math.round(XP.toNext(l) / winXp(at(l), foeAt(l))) === XP.fights, `past the first levels an equal fight is ${XP.fights}th of a level, at L${l}`)
  const under = (d) => winXp(at(30), foeAt(30 - d)) / winXp(at(30), foeAt(30))
  check(Math.abs(under(5) - 0.19) < 0.02 && under(10) < 0.04, 'XP falls steeply below you: 5 under pays a fifth, 10 under almost nothing', `${under(5).toFixed(2)} ${under(10).toFixed(2)}`)
  check(winXp(at(5), foeAt(40)) === winXp(at(5), foeAt(60)) && winXp(at(5), foeAt(40)) === 5 * winXp(at(5), foeAt(5)), 'a foe far above you pays five times an equal one, and no more')
  const strong = Object.keys(FORMS).find((f) => FORMS[f].tier === 'F'), low = Object.keys(FORMS).find((f) => FORMS[f].tier === 'H')
  check(winXp(at(30), foeAt(30, strong)) > winXp(at(30), foeAt(30, low)), 'at one level a higher tier pays more')
  const pack = [foeAt(30), foeAt(30), foeAt(30)]
  check(Math.abs(packXp(at(30), pack) - 3 * winXp(at(30), foeAt(30))) < 1e-9, 'a pack pays for every creature beaten')
  let convex = true
  for (let l = 1; l < 99; l++) convex &&= XP.toNext(l + 2) - XP.toNext(l + 1) > XP.toNext(l + 1) - XP.toNext(l)
  check(convex, 'each level costs more than the last, faster than linear')
  const walker = new Party(), first = walker.get(walker.add(strong, 2, 50, null))
  const before = first.xp
  walker.tick(0); walker.tick(1000)
  check(first.xp === before && first.level === 2, 'walking earns no XP, only fights do', `${first.xp - before} XP in 1000 hours`)
  const split = (ids) => {
    const q = new Party(); q.syncSlots(6)
    const cs = ids.map(() => q.get(q.add(strong, 20, 50, null)))
    const fight = { creatures: new Map(cs.map((k) => [k.id, { id: k.id, owner: 'you', fought: true, gone: null }])), players: new Map([['you', { hp: 100 }]]) }
    q.settle(fight, { winner: 'players', fled: false, mine: [] }, [foeAt(20, strong)])
    return cs[0].xp
  }
  check(split([1]) > 0 && Math.abs(split([1, 2]) - split([1]) / 2) < 1e-6 && Math.abs(split([1, 2, 3]) - split([1]) / 3) < 1e-6, 'creatures that fought split a win equally', `${split([1]).toFixed(1)} alone, ${split([1, 2]).toFixed(1)} each of two`)
}

// ---- Respect: feeding every time, talking once per in-world hour
{
  const p = new Party()
  const id = p.add(form, 3, 50)
  p.feed(id); p.feed(id)
  check(p.get(id).respect === 50 + 2 * OWN.food, 'feeding pays Respect every time', `${p.get(id).respect}`)
  p.talk(id, 10)
  let threw = false
  try { p.talk(id, 10 + OWN.talkEveryH - 0.01) } catch { threw = true }
  check(threw && p.get(id).respect === 50 + 2 * OWN.food + OWN.talk, 'a second talk inside the hour is refused and pays nothing')
  p.talk(id, 10 + OWN.talkEveryH)
  check(p.get(id).respect === 50 + 2 * OWN.food + 2 * OWN.talk, 'talking pays again an in-world hour later')
}

// ---- the seeded chase
{
  const N = 4000
  const rate = (t) => { let k = 0; for (let i = 0; i < N; i++) if (chases({ temperament: t, groundSpeed: 9 }, 5, chaseRoll(7, `w${i}`))) k++; return k / N }
  const near = (t) => Math.abs(rate(t) - CHASE_CHANCE[t]) < 0.03
  check(near('cautious') && near('cunning') && near('fierce'), 'a faster wild creature chases about 25% / 50% / 75% of the time by temperament', `${rate('cautious').toFixed(2)} ${rate('cunning').toFixed(2)} ${rate('fierce').toFixed(2)}`)
  check(chaseRoll(3, 'w1') === chaseRoll(3, 'w1') && chaseRoll(3, 'w1') !== chaseRoll(4, 'w1'), 'the chase roll is a pure function of the fight seed and the creature')
  check(!chases({ temperament: 'fierce', groundSpeed: 4 }, 5, 0), 'a slower creature never chases')
  check(CHASE_CHANCE.cautious >= 0.25 && CHASE_CHANCE.fierce <= 0.75, 'no temperament is a sure escape or a sure chase')
}

// ---- over the baked package: care events and the town-door cut
const pkg = readPackage()
const { world: pworld } = pkg
const ground = worldGround(pkg)
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
{
  const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
  const game = new PocketGame({ world: { ...pworld, seed: 1 }, ground, rule, clock: new WorldClock(), save: memory(), bodies, cover: null })
  game.slots(2)
  const id = [...game.party.pocket.walking][0]
  check(id !== undefined, 'the starter walks beside her from the start')
  const before = game.party.get(id).respect
  game.apply({ type: 'creature-talk', id })
  check(game.party.get(id).respect === before + OWN.talk, 'creature-talk raises Respect from the start of the game')
  let threw = false
  try { game.apply({ type: 'creature-talk', id }) } catch { threw = true }
  check(threw, 'a second creature-talk in the same hour throws and is not logged', `${game.log.filter((e) => e.type === 'creature-talk').length} logged`)
  game.apply({ type: 'tick', dt: 0.5 })
  check(!game.party.canTalk(id, game.clock.elapsed), 'half a minute of play is not an in-world hour: it will not hear another word')
  for (let i = 0; i < 61; i++) game.apply({ type: 'tick', dt: 1 })
  game.apply({ type: 'creature-talk', id })
  check(game.party.get(id).respect >= before + 2 * OWN.talk, 'a minute of play later (an in-world hour on the clock) it hears another word')
  threw = false
  try { game.apply({ type: 'creature-feed', id, item: 'ration' }) } catch { threw = true }
  check(threw, 'feeding without the food held throws')
}
// ---- Forms evolve, and she chooses who walks
{
  const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
  const game = new PocketGame({ world: { ...pworld, seed: 1 }, ground, rule, clock: new WorldClock(), save: memory(), bodies, cover: null })
  game.slots(4)
  const bonded = Object.keys(FORMS).find((f) => FORMS[f].by === 'bonded' && FORMS[f].into !== null && FORMS[FORMS[f].into].tier !== 'A')
  const into = FORMS[bonded].into
  const walker = [...game.party.pocket.walking][0]
  const level = evolveLevel(FORMS[into].tier)
  const under = game.party.add(bonded, level - 1, 100)
  const ready = game.party.add(bonded, level, 100)
  game.apply({ type: 'creature-lead', ids: [ready, under, walker] })
  check(game.party.lead[0] === ready && game.party.pocket.walking.has(ready), 'creature-lead puts the creature she names first and walking', game.party.lead.join())
  game.apply({ type: 'tick', dt: 0.1 })
  check(game.party.get(ready).form === into, `a walking ${bonded} at its level evolves into ${into} with the condition met`, game.party.get(ready).form)
  check(game.party.get(under).form === bonded, 'one level short it stays as it is', game.party.get(under).form)
  const benched = game.party.add(bonded, level + 5, 100)
  check(!game.party.pocket.walking.has(benched), 'a fourth creature stays in the Fold')
  game.apply({ type: 'tick', dt: 0.1 })
  check(game.party.get(benched).form === bonded, 'a creature in the Fold does not evolve', game.party.get(benched).form)
  game.apply({ type: 'creature-release', id: benched })
  check(!game.party.creatures.has(benched) && !game.party.pocket.six.has(benched) && !game.party.pocket.walking.has(benched), 'creature-release frees it from the party, the six and the walkers')
  for (const c of [...game.party.creatures.values()].slice(1)) game.apply({ type: 'creature-release', id: c.id })
  let threw = false
  try { game.apply({ type: 'creature-release', id: [...game.party.creatures.keys()][0] }) } catch { threw = true }
  check(threw && game.party.creatures.size === 1, 'she will not release her last creature')
}
{
  const towns = Object.values(pworld.places.safe).flat().filter((d) => d.kind in DOORS), cutAt = doorCut(pworld)
  const bare = { ...pworld, places: { ...pworld.places, safe: Object.fromEntries(Object.entries(pworld.places.safe).map(([k, v]) => [k, v.filter((d) => !towns.includes(d))])) } }
  const withTowns = wildSource({ world: { ...pworld, seed: 1 }, ground, cover: null, woken: () => false, stock: new Stock() })
  const without = wildSource({ world: { ...bare, seed: 1 }, ground, cover: null, woken: () => false, stock: new Stock() })
  const time = { day: 1, hour: 12 }
  const C = withTowns.cell
  let near = 0, cut = 0, bad = 0, far = 0, farSame = 0
  for (const t of towns) {
    for (let i = Math.floor((t.x - 400) / C); i <= Math.floor((t.x + 400) / C); i++) {
      for (let j = Math.floor((t.z - 400) / C); j <= Math.floor((t.z + 400) / C); j++) {
        const a = withTowns.groups(i, j, time), b = without.groups(i, j, time)
        for (const g of a) {
          const o = b.find((h) => h.x === g.x && h.z === g.z)
          if (o === undefined || g.blocker) continue // a path blocker keeps its level at any door
          const door = cutAt(g.x, g.z)
          if (door > 0) {
            near++
            const ok = g.members.every((m, k) => m.level === Math.max(1, Math.round(o.members[k].level * (1 - door))))
            if (ok) cut++; else bad++
          } else { far++; if (g.members.every((m, k) => m.level === o.members[k].level)) farSame++ }
        }
      }
    }
  }
  check(near > 0 && bad === 0, 'wild groups within a town or hut door stand lower by that door\'s cut', `${cut}/${near} groups cut`)
  check(far === farSame, 'groups beyond the door radius keep their level', `${farSame}/${far}`)
}
{
  const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
  const doorsOf = (id) => pworld.places.guardians.filter((g) => g.room === id).map((g) => ({ to: pworld.content.guardians.find((c) => c.id === g.id).beyond, at: [g.door.x, g.door.z], y: g.door.y }))
  const over = []
  let seen = 0
  for (const r of pworld.content.rooms.filter((q) => !q.hard)) {
    for (const day of [0, 1, 2]) for (let hour = 0; hour < 24; hour += 3) {
      const { groups } = roomWild({ content: pworld.content, roomId: r.id, seed: pworld.seed, day, hour, field: wayField(pworld, r.id), standable: ground.standable(r.id), bounds: ground.bounds(r.id), safe: pworld.places.safe[r.id] ?? [], cover, doors: doorsOf(r.id) })
      for (const m of groups.flatMap((g) => g.members)) { seen++; if (m.level > r.level.hi + spanAt(r.level.hi) + SPAWN.nightLift) over.push(`room ${r.id} L${r.level.hi}: ${m.form} L${m.level} day ${day} hour ${hour}`) }
    }
  }
  check(seen > 0 && over.length === 0, 'on the bake, no creature in an ordinary room stands over its band by more than its dice and the night lift, any hour', `${over.length}/${seen} ${over.slice(0, 3).join('; ')}`)
}

{
  const m = new Memory()
  m.meet(37, [{ form: 'Coilet', level: 84 }])
  for (let i = 0; i < 40; i++) m.meet(37, [{ form: 'Coilet', level: 9 + (i % 5) }])
  const b = m.band(37, { lo: 0, hi: 0 })
  check(b.lo === 9 && b.hi === 13, 'one stray L84 among forty room creatures leaves the band she reads a room by at L9-13', `${b.lo}-${b.hi}`)
}

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
