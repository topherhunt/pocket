// Holds src/pocket/field.js to combat.md (Where a fight happens, Fleeing) by walking a player through it headless:
// the face-off, the wrist menu, kneeling to tame, and running from a pack.
//
//   node scripts/check-pocket-field.mjs

import { PLAYER_CAP, startFight } from '../src/pocket/combat.js'
import { HUNTER_LEASH_M, UNSEEN_S, packFor } from '../src/pocket/encounter.js'
import { FieldFight, KNEEL, STAGE, menu, stage } from '../src/pocket/field.js'
import { Pocket } from '../src/pocket/pocket.js'
import { START } from '../src/pocket/respect.js'
import { fighter } from '../src/pocket/stats.js'
import { picks } from '../src/pocket/sim/policy.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const STAND = 1.7

// --- the face-off
const lead = { id: 'w0', x: 0, z: 0 }
const at = stage({ x: 0, z: 12 }, [lead, { id: 'w1', x: 2, z: -1 }], ['m0', 'm1'])
const mid = { x: (at.get('m0').x + at.get('m1').x) / 2, z: (at.get('m0').z + at.get('m1').z) / 2 }
check(Math.abs(dist(mid, lead) - STAGE.gapM) < 1e-9 && Math.abs(dist(at.get('m0'), at.get('m1')) - STAGE.spreadM) < 1e-9, 'your creatures line up between you and the lead', `${dist(mid, lead).toFixed(2)} m out`)
check(Math.abs(dist(at.get('you'), lead) - STAGE.gapM - STAGE.behindM) < 1e-9 && at.get('w1').x === 2, 'you stand behind them; the wild stay where they met')
const sized = stage({ x: 0, z: 60 }, [lead], ['m0', 'm1'], { sizes: new Map([['w0', 50], ['m0', 4], ['m1', 4]]) })
check(dist(sized.get('m0'), lead) >= 25 + 2 + 1.5 - 1e-9 && dist(sized.get('m0'), sized.get('m1')) >= 3.2 - 1e-9, 'a 50 m foe is faced from past its half-length, and big creatures of yours stand apart')
const small = stage({ x: 0, z: 12 }, [lead], ['m0', 'm1'], { sizes: new Map([['w0', 1.8], ['m0', 1], ['m1', 1]]) })
check(Math.abs(dist(small.get('m0'), lead) - STAGE.gapM) < 0.2 && Math.abs(dist(small.get('m0'), small.get('m1')) - STAGE.spreadM) < 1e-9, 'small bodies keep the usual stage')
const aside = stage({ x: 0, z: 12 }, [lead], ['m0'], { aside: true })
check(Math.abs(aside.get('m0').x) >= STAGE.asideM - 1e-9, 'taming, your creature steps off the line')

// --- a lone Puffcap, worn down from the wrist and tamed on your knees
const six = (level, forms) => forms.map((form, i) => fighter(`m${i}`, form, level, { respect: 60 }))
const you = (x, z, kneel = false) => ({ x, z, headY: kneel ? STAND - KNEEL.dropM - 0.05 : STAND, standY: STAND })
let walked = null
for (let seed = 1; seed <= 200 && !walked; seed++) {
  const fight = startFight({ seed, players: [{ id: 'you', side: 'A', stance: 'noble', freeSlot: true, six: six(15, ['Bristlet', 'Sproutfawn', 'Greypup']), out: ['m0'] }], wild: [fighter('w0', 'Puffcap', 10)] })
  const ff = new FieldFight({ fight, pid: 'you', at: { x: 0, z: 0 } })
  const w = { x: 0, z: 0 }
  const trace = { standingInReach: false, farKneel: false }
  while (ff.phase === 'pick') {
    const pk = picks(fight, 'you', 'tame')
    if (pk.flee) break
    ff.choose(pk.tame ? { tame: pk.tame } : pk)
    if (ff.phase !== 'kneel') continue
    const step = (y) => ff.update(0.1, { you: y, wildAt: new Map([['w0', w]]), sees: () => true, groundSpeed: () => 0, yourSpeed: 5 })
    trace.farKneel ||= step(you(0, 8, true)).length > 0
    trace.standingInReach ||= step(you(0, 1)).length > 0
    step(you(0, 1, true))
  }
  if (ff.phase === 'over' && ff.result().tamed) walked = { ff, trace }
}
check(walked, 'a tamer wears a lone Puffcap down from the wrist and tames it within 200 seeds')
if (walked) {
  const { ff, trace } = walked
  check(!trace.farKneel && !trace.standingInReach, 'the Tame waits until you are both in reach and kneeling')
  const r = ff.result()
  check(r.tamed.respect > START.wild && r.mine.some((c) => c.respect !== 60), 'Respect moved on both sides', `its ${r.tamed.respect}, yours ${r.mine.map((c) => c.respect).join('/')}`)
  const pocket = new Pocket()
  pocket.buySlot({ sold: 0, relics: 0 })
  pocket.seal('m0', 'Bristlet')
  const free = pocket.free
  pocket.seal('t', r.tamed.form)
  check(pocket.free === free - 1 && pocket.held().has('Puffcap'), 'the tamed creature seals into the Pocket')
}

// --- the menu against a pack
const kinOf = (corrupt) => packFor({ id: 'c0', family: 'Greymane', x: 0, z: 0, corrupt }, [1, 2, 3, 4].map((n) => ({ id: `c${n}`, family: 'Greymane', x: n, z: 0 })), { x: 0, z: 0 }).length
check(kinOf(true) === 2 && kinOf(false) > 2, 'corrupted creatures come in twos at most, plain kin as a pack', `${kinOf(true)} v ${kinOf(false)}`)
const pack = packFor({ id: 'w0', family: 'Greymane', x: 0, z: 0 }, [{ id: 'w1', family: 'Greymane', x: 3, z: 2 }, { id: 'w2', family: 'Greymane', x: 0, z: 40 }], { x: 0, z: 12 })
const runFight = (forms, wildForm, level, ids) => startFight({ seed: 5, players: [{ id: 'you', side: 'A', stance: 'ruthless', freeSlot: true, six: six(5, forms), out: ['m0'] }], wild: ids.map((id) => fighter(id, wildForm, level)) })
const f = runFight(['Bristlet', 'Downling'], 'Greypup', 20, pack.map((c) => c.id))
const m = menu(f, 'you')
check(pack.length === 2 && m.foes.length === 2, 'the near packmate joins; the far one does not', pack.map((c) => c.id).join())
check(!m.tame.legal && m.tame.why === 'packmates still stand' && m.flee.legal, 'no Tame while packmates stand; Flee is open')
check(m.creatures[0].moves.every((x) => x.legal === (x.cost <= 100)) && m.creatures[0].swap.join() === 'm1', 'the wrist lists each move as affordable or not, and who can swap in')

// --- running from the pack: they chase, hit, and give up past the hunter's leash
const ff = new FieldFight({ fight: f, pid: 'you', at: { x: 0, z: 0 } })
ff.choose({ flee: true })
const chase = (fight, run, { sees = () => true, speed = 7 } = {}) => {
  const ff2 = fight
  let p = { x: 0, z: 12 }
  const wildAt = new Map([['w0', { x: 0, z: 0 }], ['w1', { x: 3, z: 2 }]])
  const hits = [], gone = []
  for (let t = 0; t < 60 && ff2.phase === 'chase'; t += 0.1) {
    p = run(p, t)
    for (const e of ff2.update(0.1, { you: you(p.x, p.z), wildAt, sees: (id) => sees(id, t), groundSpeed: () => speed, yourSpeed: 5 })) (e.type === 'hit-you' ? hits : gone).push({ ...e, t, fromFight: Math.hypot(p.x, p.z) })
    for (const id of ff2.chasing) {
      const w = wildAt.get(id), d = Math.hypot(p.x - w.x, p.z - w.z)
      if (d > 0.5) wildAt.set(id, { x: w.x + ((p.x - w.x) / d) * speed * 0.1, z: w.z + ((p.z - w.z) / d) * speed * 0.1 })
    }
  }
  return { hits, gone, ff: ff2 }
}
check(ff.phase === 'chase', 'fleeing puts you on foot with the pack behind you')
const run = chase(ff, (p) => ({ x: p.x, z: p.z + 0.5 }))
check(run.hits.length > 0 && run.hits.every((h) => h.damage > 0 && h.damage <= PLAYER_CAP), 'faster wolves catch and hit you, capped', `${run.hits.length} hits: ${run.hits.map((h) => h.damage).join(', ')}`)
check(run.gone.length === 2 && run.gone.every((g) => g.fromFight > HUNTER_LEASH_M) && run.ff.phase === 'over', 'Greymane give up only past the hunter leash', run.gone.map((g) => g.fromFight.toFixed(0)).join(', '))
check(run.ff.result().fled && run.ff.result().winner === 'wild', 'the fight records that you fled')

const f2 = runFight(['Bristlet'], 'Greypup', 20, ['w0', 'w1'])
const ff2 = new FieldFight({ fight: f2, pid: 'you', at: { x: 0, z: 0 } })
ff2.choose({ flee: true })
const hid = chase(ff2, (p) => ({ x: p.x, z: p.z + 0.5 }), { sees: (id, t) => t < 0.5 })
check(hid.gone.length === 2 && hid.gone.every((g) => g.t >= UNSEEN_S && g.fromFight < HUNTER_LEASH_M), 'out of sight for 5 s, they lose you inside the leash', hid.gone.map((g) => g.t.toFixed(1)).join(', '))

const f3 = runFight(['Bristlet'], 'Puffcap', 20, ['w0'])
const ff3 = new FieldFight({ fight: f3, pid: 'you', at: { x: 0, z: 0 } })
ff3.choose({ flee: true })
const slow = chase(ff3, (p) => p)
check(slow.hits.length === 0 && ff3.phase === 'over', 'a cautious creature lets you go', slow.hits.length + ' ' + ff3.phase)

console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
