// Holds src/pocket/combat.js to design/pocket/systems/combat.md and respect.md, with placeholder forest creatures.
//
//   node scripts/check-pocket-combat.mjs

import { ALERT_ROUNDS, BASIC, CHILL_X, CRIT_X, DOT, HITS, MARK_HITS, MARK_X, PLAYER_CAP, SLEEP_ROUNDS, SPAN, STAGE_CAP, SUNDER_X, WAKE_HIT, choose, giveAdvantage, pulledTo, redeploy, shrugChance, stageX, statusEdge, score, damage, resolveRound, startFight, statsAt } from '../src/pocket/combat.js'
import { picks } from '../src/pocket/sim/policy.js'
import { tameChance } from '../src/pocket/respect.js'
import { menu } from '../src/pocket/field.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => {
  try { fn() } catch { return true }
  return false
}

const MOVES = {
  bite: { name: 'bite', element: 'Sinew', power: BASIC, cost: 0, target: 'foe' },
  ember: { name: 'ember', element: 'Fire', power: BASIC, cost: 0, target: 'foe' },
  maul: { name: 'maul', element: 'Sinew', power: 110, cost: 30, slow: true, target: 'foe' },
  spores: { name: 'spores', element: 'Flora', power: 0, cost: 10, target: 'foe', effect: 'blind' },
  howl: { name: 'howl', element: 'Gloom', power: 20, cost: 10, target: 'foe', effect: 'fear', stage: { stat: 'atk', by: -1 } },
  brace: { name: 'brace', element: 'Stone', power: 0, cost: 10, target: 'self', effect: 'shield', amount: 0.7, stage: { stat: 'def', by: 1 } },
  scorch: { name: 'scorch', element: 'Fire', power: 60, cost: 10, target: 'foe', inflict: { status: 'burn', chance: 1 } },
  venom: { name: 'venom', element: 'Venom', power: 60, cost: 10, target: 'foe', inflict: { status: 'poison', chance: 1 } },
  frost: { name: 'frost', element: 'Frost', power: 60, cost: 10, target: 'foe', inflict: { status: 'chill', chance: 1 } },
  crack: { name: 'crack', element: 'Stone', power: 60, cost: 10, target: 'foe', inflict: { status: 'sunder', chance: 1 } },
  dart: { name: 'dart', element: 'Wind', power: 40, cost: 10, target: 'foe', prio: true },
  leech: { name: 'leech', element: 'Flora', power: 80, cost: 10, target: 'foe', drain: 0.5 },
  lunge: { name: 'lunge', element: 'Sinew', power: 80, cost: 10, target: 'foe', recoil: 0.25 },
  fury: { name: 'fury', element: 'Gloom', power: 40, cost: 10, target: 'foe', crit: 1 },
  flurry: { name: 'flurry', element: 'Wind', power: 30, cost: 10, target: 'foe', hits: 3 },
  wild: { name: 'wild', element: 'Stone', power: 80, cost: 10, target: 'foe', acc: 0.0001 },
  gamble: { name: 'gamble', element: 'Stone', power: 80, cost: 10, target: 'foe', acc: 0.5 },
  smash: { name: 'smash', element: 'Stone', power: 60, cost: 10, target: 'foe' },
  splash: { name: 'splash', element: 'Water', power: 40, cost: 10, target: 'foe' },
  gust: { name: 'gust', element: 'Wind', power: 40, cost: 10, target: 'foe' },
  frostwet: { name: 'frostwet', element: 'Frost', power: 40, cost: 10, target: 'foe', inflict: { status: 'chill', chance: 0.0001 } },
  tag: { name: 'tag', element: 'Sinew', power: 0, cost: 0, target: 'foe', effect: 'mark' },
  hush: { name: 'hush', element: 'Gloom', power: 0, cost: 0, target: 'foe', effect: 'sleep' },
  mend: { name: 'mend', element: 'Flora', power: 0, cost: 15, target: 'ally', effect: 'heal' },
}
const creature = (id, { level = 20, elements = ['Sinew'], moves = ['bite'], tier = 'C', respect = 60, speed = 1, temperament = 'cunning' } = {}) => {
  const s = statsAt(level, { hp: 1, might: 1, guard: 1, speed })
  return { id, form: id, tier, elements, level, hp: s.maxHp, ...s, moves: moves.map((m) => MOVES[m]), respect, wildness: 0, temperament }
}
const solo = (seed, me, wild, opts = {}) => startFight({ seed, players: [{ id: 'p', side: 'A', stance: opts.stance ?? 'ruthless', freeSlot: true, six: me, out: [me[0].id] }], wild })
// An order for `id` while it's out; once it's spent the player has nothing to order.
const order = (id, a, f) => new Map([['p', { actions: f && !f.creatures.get(id).out ? {} : { [id]: a } }]])
const bite = (target) => ({ kind: 'move', move: 'bite', target })

// Damage
const lv = (l) => creature('x', { level: l, elements: ['Wind'] })
const fractions = [10, 50, 90].map((l) => damage(lv(l), lv(l), MOVES.bite, { roll: 0.925 }) / lv(l).maxHp)
check(fractions.every((f) => Math.abs(f - 1 / HITS) < 0.02), 'a neutral basic hit between level-matched creatures takes about 1/HITS of HP, at 10, 50 and 90', fractions.map((f) => f.toFixed(3)).join(' '))
check(damage(lv(40), lv(30), MOVES.bite, { roll: 1 }) > damage(lv(30), lv(30), MOVES.bite, { roll: 1 }), 'a higher level hits harder')
// Level 100, where a hit is large enough that rounding doesn't blur the multipliers.
const plant = creature('plant', { level: 100, elements: ['Flora'] })
const fireling = creature('fire', { level: 100, elements: ['Fire'], moves: ['ember'] })
const plain = creature('plain', { level: 100, elements: ['Sinew'] })
check(Math.abs(damage(fireling, plant, MOVES.ember, { roll: 1 }) / damage(fireling, plain, MOVES.ember, { roll: 1 }) - 3) < 0.05, 'a strong element does 3x')
check(Math.abs(damage(fireling, plain, MOVES.ember, { roll: 1 }) / damage(plain, plain, MOVES.ember, { roll: 1 }) - 1.25) < 0.03, 'a move of its own element does 1.25x')
check(Math.abs(damage(plain, plant, MOVES.bite, { stance: 'noble', roll: 1 }) / damage(plain, plant, MOVES.bite, { roll: 1 }) - 0.5) < 0.05, 'noble halves damage')

// The round
const det = () => {
  const f = solo(7, [creature('a', { moves: ['bite', 'maul'] })], [creature('w', { temperament: 'fierce', moves: ['bite', 'maul'] })])
  for (let r = 0; r < 4 && !f.over; r++) resolveRound(f, order('a', bite('w'), f))
  return JSON.stringify(f.log)
}
check(det() === det(), 'the same fight and picks resolve the same rounds')

const race = solo(1, [creature('fast', { speed: 2 })], [creature('w', { speed: 0.5, temperament: 'fierce' })])
const ev = resolveRound(race, order('fast', bite('w'))).filter((e) => e.type === 'hit')
check(ev[0].id === 'fast', 'the faster creature acts first', ev.map((e) => e.id).join())
const slowF = solo(2, [creature('a', { speed: 2, moves: ['maul'] })], [creature('w', { speed: 0.5, temperament: 'fierce' })])
const slowEv = resolveRound(slowF, order('a', { kind: 'move', move: 'maul', target: 'w' })).filter((e) => e.type === 'hit')
check(slowEv.at(-1).id === 'a', 'a slow move lands after everything else, however fast its user')

const pack = solo(3, [creature('a')], [creature('w1'), creature('w2')])
check(throws(() => resolveRound(pack, new Map([['p', { tame: 'w1', actions: { a: bite('w2') } }]]))), 'a creature with a packmate still standing can\'t be tamed')
check(throws(() => resolveRound(solo(3, [creature('a')], [creature('w')]), new Map([['p', { actions: {} }]]))), 'a creature out with no order throws')

// Retarget: two players' creatures both bite the one weak wolf of two; the second bite goes to the other.
const weak = creature('w1')
weak.hp = 1
const re = startFight({ seed: 4, players: [{ id: 'p', side: 'A', stance: 'ruthless', freeSlot: true, six: [creature('a', { speed: 2 }), creature('b', { speed: 1.5 })], out: ['a', 'b'] }], wild: [weak, creature('w2', { speed: 0.5, temperament: 'fierce' })] })
const reEv = resolveRound(re, new Map([['p', { actions: { a: bite('w1'), b: bite('w1') } }]])).filter((e) => e.type === 'hit')
check(reEv[0].target === 'w1' && reEv[1].target === 'w2', 'a move whose foe is already spent goes to another standing foe', reEv.map((e) => `${e.id}>${e.target}`).join())

// Respect and taming: the tamer bites it below half health, Holds until its Respect tops out, bites again if it's still
// too healthy, and swaps in a fresh creature when the first is worn. It tries once the odds pass 80%.
const tameRun = (stance, seed) => {
  const f = startFight({ seed, players: [{ id: 'p', side: 'A', stance, freeSlot: true, six: [creature('a', { level: 27 }), creature('b', { level: 27 })], out: ['a'] }], wild: [creature('w', { temperament: 'fierce' })] })
  for (let r = 0; r < 30 && !f.over; r++) {
    const w = f.creatures.get('w')
    const R = f.wildRespect.get('w').get('p')
    const tryIt = tameChance(R, w.hp, w.maxHp, 0) > 0.8
    const [mine] = ['a', 'b'].map((id) => f.creatures.get(id)).filter((c) => c.out)
    const fresh = f.creatures.get('b')
    const a = !mine ? {} : mine.id === 'a' && mine.hp < 0.3 * mine.maxHp ? { a: { kind: 'swap', in: 'b' } }
      : { [mine.id]: tryIt || (w.hp < 0.45 * w.maxHp && R < 100) ? { kind: 'hold' } : bite('w') }
    if (!mine && !fresh.out && !fresh.fought) a.a = { kind: 'swap', in: 'b' }
    resolveRound(f, new Map([['p', tryIt ? { tame: 'w', actions: a } : { actions: a }]]))
  }
  return f
}
const nobles = Array.from({ length: 200 }, (_, i) => tameRun('noble', 100 + i))
const ruthless = Array.from({ length: 40 }, (_, i) => tameRun('ruthless', 100 + i))
const tries = nobles.map((f) => f.log.find((e) => e.type === 'tamed' || e.type === 'tame-failed'))
const tamedN = tries.filter((e) => e && e.type === 'tamed').length
const odds = tries.reduce((sum, e) => sum + (e ? e.chance : 0), 0)
check(tries.every((e) => e && e.chance > 0.8), 'fighting noble from seven levels up with one to swap in, the tamer always gets better than an 80% try')
check(tamedN >= 160 && tamedN < 200, 'and usually tames it, though not every time', `${tamedN} of 200, odds ${odds.toFixed(1)}`)
const aside = solo(12, [creature('a')], [creature('w')])
const asideEv = resolveRound(aside, new Map([['p', { tame: 'w', actions: { a: bite('w') } }]]))
check(asideEv.some((e) => e.type === 'hold' && e.id === 'a') && !asideEv.some((e) => e.type === 'hit' && e.id === 'a'), 'taming, your creature steps aside and Holds whatever it was told')
check(ruthless.every((f) => f.creatures.get('w').gone !== 'tamed'), 'fighting ruthless, it never can')

// Trust keeps a foe in the fight and never softens it: the same hurt cautious creature has less urge to flee at 80 Respect than at 20, and no more to Hold.
const wary = solo(13, [creature('a')], [creature('w', { temperament: 'cautious' })])
wary.creatures.get('w').hp = Math.round(wary.creatures.get('w').maxHp * 0.3)
const urge = (R) => {
  wary.wildRespect.get('w').set('p', R)
  const picks = score(wary, wary.creatures.get('w'))
  return { flee: picks.find((x) => x.action.kind === 'flee').score, hold: picks.find((x) => x.action.kind === 'hold').score }
}
check(urge(80).flee < urge(20).flee && urge(80).hold === urge(20).hold, 'a hurt cautious foe flees less at 80 Respect than at 20, and Holds no more', `flee ${urge(20).flee.toFixed(2)} -> ${urge(80).flee.toFixed(2)}`)
const fought = Array.from({ length: 200 }, (_, i) => {
  const f = solo(i + 1, [creature('a')], [creature('w')])
  f.wildRespect.get('w').set('p', 100)
  return resolveRound(f, new Map([['p', { stance: 'noble', actions: { a: { kind: 'hold' } } }]])).some((e) => e.id === 'w' && e.type === 'hold')
})
check(!fought.includes(true), 'a fresh wild creature attacks however much it respects you', `${fought.filter(Boolean).length} of 200 Held`)

const coop = startFight({ seed: 5, players: [{ id: 'p', side: 'A', stance: 'noble', freeSlot: true, six: [creature('a')], out: ['a'] }, { id: 'q', side: 'A', stance: 'ruthless', freeSlot: true, six: [creature('b')], out: ['b'] }], wild: [creature('w', { level: 20, temperament: 'fierce' }), creature('w2', { level: 60, temperament: 'fierce' })] })
resolveRound(coop, new Map([['p', { actions: { a: bite('w') } }], ['q', { actions: { b: bite('w') } }]]))
const r = coop.wildRespect.get('w')
check(r.get('p') === 25 && r.get('q') === 15, 'a wild creature\'s Respect is per player: noble raises it for one, ruthless lowers it for the other', `${r.get('p')} ${r.get('q')}`)

const refused = solo(6, [creature('a')], [creature('w')])
refused.players.get('p').freeSlot = false
check(resolveRound(refused, new Map([['p', { tame: 'w', actions: { a: { kind: 'hold' } } }]])).some((e) => e.type === 'tame-refused'), 'with no free slot, taming is refused before the roll')

const hexed = solo(6, [creature('a')], [creature('w')])
hexed.corrupt = true
const hexedEv = resolveRound(hexed, new Map([['p', { tame: 'w', actions: { a: { kind: 'hold' } } }]]))
check(hexedEv.some((e) => e.type === 'tame-refused' && e.why === 'corrupt') && menu(hexed, 'p').tame.legal === false && /corruption/.test(menu(hexed, 'p').tame.why), 'in a corrupt fight, taming is refused for the corruption even with a free slot')

// Obedience: at the starter's 10 Respect about 32% of its orders are its own.
let disobeyed = 0
for (let s = 0; s < 400; s++) {
  const f = solo(1000 + s, [creature('a', { respect: 10 })], [creature('w', { level: 60, temperament: 'fierce' })])
  if (resolveRound(f, order('a', bite('w'))).some((e) => e.type === 'disobey')) disobeyed++
}
check(Math.abs(disobeyed / 400 - 0.32) < 0.07, 'at 10 Respect it disobeys about 32% of orders', `${disobeyed} of 400`)

// The scorer
const chooser = solo(8, [creature('a', { elements: ['Flora'] })], [creature('w', { elements: ['Fire'], moves: ['bite', 'ember'], temperament: 'fierce' })])
check(choose(chooser, chooser.creatures.get('w')).move === 'ember', 'the wild scorer picks the strong-element move over a neutral one')
const tired = solo(9, [creature('a')], [creature('w', { moves: ['maul'], temperament: 'fierce' })])
tired.creatures.get('w').stamina = 10
check(choose(tired, tired.creatures.get('w')).kind === 'hold', 'with nothing it can afford, it Holds')

// You as the target, and fleeing
const bare = startFight({ seed: 10, players: [{ id: 'p', side: 'A', stance: 'ruthless', freeSlot: true, six: [], out: [] }], wild: [creature('w', { tier: 'A', level: 90, temperament: 'fierce' })] })
const hits = []
for (let i = 0; i < 4 && !bare.over; i++) hits.push(...resolveRound(bare, new Map([['p', { actions: {} }]])).filter((e) => e.type === 'hit-player'))
check(hits.length > 0 && hits.every((h) => h.damage <= PLAYER_CAP), 'with nothing out, the wild creature hits you, never more than 50 a blow', hits.map((h) => h.damage).join())
const run = solo(11, [creature('a')], [creature('w', { temperament: 'fierce' })])
resolveRound(run, new Map([['p', { flee: true, actions: {} }]]))
check(run.over && run.winner === 'wild' && !run.creatures.get('a').out, 'fleeing recalls your creatures and ends a lone player\'s fight')

// Length: between level-matched creatures with no own-element bonus, a ruthless player spends the wild one in about
// HITS rounds, a noble one in about twice that. Its HP is padded so it outlasts the count.
const length = (stance) => {
  let total = 0
  for (let s = 0; s < 60; s++) {
    const me = creature('a', { elements: ['Wind'] })
    me.hp = me.maxHp = 10000
    const f = solo(2000 + s, [me], [creature('w', { elements: ['Wind'], temperament: 'fierce' })], { stance })
    while (!f.over && f.round < 60) resolveRound(f, order('a', bite('w'), f))
    total += f.round
  }
  return total / 60
}
const lr = length('ruthless')
const ln = length('noble')
check(lr >= HITS * 2 / 3 && lr <= HITS * 7 / 6, 'a ruthless level-matched fight lasts about HITS rounds', lr.toFixed(1))
check(ln / lr > 1.5, 'a noble one lasts much longer', ln.toFixed(1))

// Riders: each is resolved once in combat.js and shows in the events.
{
  const big = (id, opts = {}) => { const c = creature(id, opts); c.hp = c.maxHp = 5000; return c }
  const one = (seed, mine, theirs, moves, rounds = 1, aHp = 5000) => {
    const me = big('a', { elements: ['Wind'], moves: mine, speed: 1.5 })
    me.hp = aHp
    const f = solo(seed, [me], [big('w', { elements: ['Wind'], temperament: 'fierce', moves: theirs })])
    const ev = []
    for (let r = 0; r < rounds && !f.over; r++) ev.push(...resolveRound(f, order('a', { kind: 'move', move: moves, target: 'w' }, f)))
    return { f, ev, w: f.creatures.get('w'), a: f.creatures.get('a') }
  }
  const dots = (r, st) => r.ev.filter((e) => e.type === 'dot' && e.id === 'w' && e.status === st)
  const b = one(21, ['scorch'], ['bite'], 'scorch', 3)
  check(dots(b, 'burn').length === SPAN.burn + 1 && dots(b, 'burn').every((e) => e.damage === Math.round(DOT.burn * b.w.maxHp)), 'burn costs its share of max HP at the end of the round it lands and each of the next two, then wears off', dots(b, 'burn').map((e) => e.damage).join())
  const v = one(22, ['venom'], ['bite'], 'venom', 4)
  check(dots(v, 'poison').length === SPAN.poison + 1, 'poison ticks the round it lands and each of the next three', `${dots(v, 'poison').length}`)
  const tiny = solo(23, [big('a', { elements: ['Wind'], moves: ['scorch'] })], [big('w', { elements: ['Wind'], temperament: 'cautious', moves: ['spores'] })])
  tiny.creatures.get('w').hp = 2
  tiny.creatures.get('w').status.burn = 9
  resolveRound(tiny, order('a', { kind: 'hold' }))
  check(tiny.creatures.get('w').hp === 1 && tiny.creatures.get('w').out, 'damage over time alone leaves a creature on 1 HP, never spent', `${tiny.creatures.get('w').hp}`)
  const chilled = one(24, ['frost'], ['bite'], 'frost', 1)
  check(chilled.w.status.chill >= 2 && SPAN.chill >= 2 && CHILL_X < 1, 'a chilling hit slows its target for two rounds', JSON.stringify(chilled.w.status))
  const s1 = one(25, ['bite'], ['bite'], 'bite', 1), s2 = one(25, ['crack', 'bite'], ['bite'], 'crack', 2)
  const hitOn = (r, mv) => r.ev.filter((e) => e.type === 'hit' && e.id === 'a' && e.move === mv).map((e) => e.damage)
  const sunderPair = [...hitOn(s2, 'crack')]
  check(s2.w.status.sunder >= 1 && SUNDER_X > 1 && s1.ev.length > 0 && sunderPair.length === 2, 'a sundering hit marks its target to take more', JSON.stringify(s2.w.status))
  const pr = solo(26, [big('a', { elements: ['Wind'], moves: ['dart'], speed: 0.5 })], [big('w', { elements: ['Wind'], temperament: 'fierce', speed: 3 })])
  const first = resolveRound(pr, order('a', { kind: 'move', move: 'dart', target: 'w' })).filter((e) => e.type === 'hit')
  check(first[0].id === 'a', 'a priority move lands before a much faster foe\'s attack', first.map((e) => e.id).join())
  const dr = one(27, ['leech'], ['bite'], 'leech', 1, 2500)
  const drained = dr.f.log.find((e) => e.type === 'hit' && e.id === 'a')
  check(drained && dr.a.hp > 2500 - dr.f.log.filter((e) => e.type === 'hit' && e.id === 'w').reduce((n, e) => n + e.damage, 0), 'a draining hit heals its user by a share of the damage', `${dr.a.hp}/${dr.a.maxHp}`)
  const rc = one(28, ['lunge'], ['bite'], 'lunge', 1)
  const dealtRc = rc.f.log.find((e) => e.type === 'hit' && e.id === 'a').damage, takenRc = rc.f.log.filter((e) => e.type === 'hit' && e.id === 'w').reduce((n, e) => n + e.damage, 0)
  check(rc.a.hp === rc.a.maxHp - takenRc - Math.round(0.25 * dealtRc), 'recoil costs the attacker a share of the damage it dealt', `${rc.a.hp}`)
  const cr = one(29, ['fury'], ['bite'], 'fury', 1), plainFury = { ...MOVES.fury, crit: 0 }
  const crit = cr.f.log.find((e) => e.type === 'hit' && e.id === 'a')
  check(crit.crit === true && crit.damage >= Math.round(damage(cr.a, cr.w, plainFury, { roll: 0.85 }) * CRIT_X) - 1, 'a sure crit hits 1.5x and is flagged for the client', `${crit.damage}`)
  const fl = one(30, ['flurry'], ['bite'], 'flurry', 1)
  check(fl.f.log.filter((e) => e.type === 'hit' && e.id === 'a').length === 3, 'a multi-hit move lands each of its hits')
  const ms = one(31, ['wild'], ['bite'], 'wild', 1)
  check(ms.f.log.some((e) => e.type === 'miss' && e.id === 'a') && !ms.f.log.some((e) => e.type === 'hit' && e.id === 'a'), 'a move that fails its accuracy roll misses and does no damage')
  // Interactions (combat.md Interactions): prime the foe's status, play one round, read the events.
  const primed = (seed, move, prime, mineElems = ['Wind']) => {
    const me = big('a', { elements: mineElems, moves: [move], speed: 1.5 })
    const f = solo(seed, [me], [big('w', { elements: ['Wind'], temperament: 'fierce', moves: ['bite'] })])
    prime(f.creatures.get('w'), me)
    const ev = resolveRound(f, order('a', { kind: 'move', move, target: 'w' }, f))
    return { f, ev, w: f.creatures.get('w'), a: f.creatures.get('a') }
  }
  const has = (r, type) => r.ev.some((e) => e.type === type)
  const sh = primed(40, 'smash', (w) => { w.status.chill = 9 })
  check(has(sh, 'shatter') && !sh.w.status.chill && sh.w.status.sunder > 0, 'a Stone hit on the chilled shatters the chill and sunders the target', JSON.stringify(sh.w.status))
  const dz = primed(41, 'splash', (w) => { w.status.burn = 9 })
  check(has(dz, 'douse') && !dz.w.status.burn && dz.w.status.soaked > 0, 'a Water move on a burning foe douses the burn and leaves it soaked', JSON.stringify(dz.w.status))
  const nb = primed(42, 'scorch', (w) => { w.status.soaked = 9 })
  check(!nb.w.status.burn, 'a soaked foe cannot be set burning', JSON.stringify(nb.w.status))
  const fc = primed(43, 'frostwet', (w) => { w.status.soaked = 9 })
  check(fc.w.status.chill > 0 && !fc.w.status.soaked, 'chill always lands on a soaked foe and spends the soaking', JSON.stringify(fc.w.status))
  const fn = primed(44, 'gust', (w) => { w.status.burn = 9 })
  const fanned = fn.ev.find((e) => e.type === 'fan')
  check(fanned && fanned.damage > 0, 'a Wind hit on a burning foe fans the burn for an extra tick', JSON.stringify(fanned))
  const ps = one(45, ['venom'], ['bite'], 'venom', 3)
  const ticks = dots(ps, 'poison').map((e) => e.damage)
  check(ps.ev.some((e) => e.type === 'status' && e.stacks === 3) && ticks[2] > ticks[0], 'repeat poison stacks and ticks harder', ticks.join())
  const ex = primed(46, 'maul', (w) => { w.status.mark = 9; w.marks = 1 })
  const exHit = ex.ev.find((e) => e.type === 'hit' && e.id === 'a')
  check(has(ex, 'exposed') && exHit.crit && !ex.w.status.mark, 'a heavy hit on a marked foe is a sure crit and spends the mark', JSON.stringify(exHit))
  const rf = primed(47, 'bite', (w) => { w.status.shield = 9; w.shieldX = 0.5; w.shieldReflect = 0.25 })
  const back = rf.ev.find((e) => e.type === 'reflect')
  check(back && back.damage > 0 && rf.a.hp < 5000 - rf.ev.filter((e) => e.type === 'hit' && e.id === 'w').reduce((n, e) => n + e.damage, 0), 'a reflecting shield returns a share of the blow to the attacker', JSON.stringify(back))
  const dd = primed(48, 'howl', (w) => { w.hp = Math.round(0.39 * w.maxHp); w.status.blind = 9 })
  const noDr = primed(48, 'howl', (w) => { w.hp = Math.round(0.39 * w.maxHp) })
  check(has(dd, 'dread') && has(dd, 'feared') && !has(noDr, 'feared'), 'fear routs a blinded foe at 40% HP that it would not rout unblinded', dd.ev.map((e) => e.type).join())
  const mk = primed(50, 'bite', (w) => { w.status.mark = 9; w.marks = MARK_HITS; w.status.shield = 9; w.shieldX = 0.5; w.shieldReflect = 0.5 })
  check(statusEdge(mk.a, MOVES.bite, { ...mk.w, marks: 2, status: { mark: 9, shield: 9 }, shieldX: 0.5 }).x === MARK_X && !has(mk, 'reflect') && mk.w.marks === MARK_HITS - 1 && mk.w.status.mark > 0, 'a marked hit ignores the shield and its reflect, and the mark outlasts it for the next hit', JSON.stringify(mk.w.status))
  const mk2 = primed(50, 'bite', (w) => { w.status.mark = 9; w.marks = 1 })
  check(!mk2.w.status.mark, 'the last marked hit spends the mark', JSON.stringify(mk2.w.status))
  const fr = primed(51, 'howl', () => {})
  check(fr.w.stages.atk === -1 && has(fr, 'stage') && !has(fr, 'feared') && statusEdge(fr.w, MOVES.bite, fr.a).x < 1, 'fear on a healthy foe lowers its attack for the fight', JSON.stringify(fr.w.stages))
  const cap = primed(52, 'howl', (w) => { w.stages.atk = -STAGE_CAP })
  check(cap.w.stages.atk === -STAGE_CAP && cap.ev.some((e) => e.type === 'stage' && e.from === e.to), 'a stage stops at the cap', JSON.stringify(cap.w.stages))
  check(stageX(2) - stageX(1) < stageX(1) - stageX(0) && stageX(3) - stageX(2) < stageX(2) - stageX(1) && Math.abs(stageX(-2) * stageX(2) - 1) < 1e-9, 'each stage step is worth less than the last and a drop mirrors a rise')
  const br = solo(54, [creature('a', { elements: ['Stone'], moves: ['brace'], speed: 0.5 })], [creature('w', { elements: ['Wind'], temperament: 'fierce', speed: 3, moves: ['smash'] })])
  resolveRound(br, order('a', { kind: 'move', move: 'brace', target: 'a' }))
  check(br.creatures.get('a').stages.def === 1 && br.creatures.get('a').status.shield > 0, 'a bracing move shields and raises defence for the fight', JSON.stringify(br.creatures.get('a').stages))
  const two = [creature('a'), creature('b')]
  const sw = solo(55, two, [creature('w', { temperament: 'fierce', moves: ['bite'] })])
  sw.creatures.get('a').stages.def = 2
  resolveRound(sw, order('a', { kind: 'swap', in: 'b' }))
  check(sw.creatures.get('a').stages.def === 0, 'a creature swapped out loses its stages')
  const pn = primed(49, 'wild', (w) => { w.status.root = 9 })
  check(has(pn, 'hit') && !pn.ev.some((e) => e.type === 'miss' && e.id === 'a'), 'a rooted foe cannot dodge: an accuracy-gated move lands', pn.ev.map((e) => e.type).join())
  const sf = solo(53, [creature('a', { elements: ['Wind'], moves: ['spores', 'smash'], speed: 0.5 })], [creature('w', { elements: ['Wind'], temperament: 'fierce', speed: 3, moves: ['smash'] })])
  sf.wildRespect.get('w').set('p', 0)
  const sfEv = resolveRound(sf, order('a', { kind: 'move', move: 'spores', target: 'w' }))
  check(sfEv.findIndex((e) => e.type === 'effect' && e.id === 'a') < sfEv.findIndex((e) => (e.type === 'hit' || e.type === 'miss') && e.id === 'w'), 'a support move lands before a much faster foe attacks (and its blind spoils the attack)', sfEv.map((e) => e.type).join())
  // Effects belong to the creature they are on: its caster swapping out changes nothing, only its own swap clears its stages.
  {
    const f = solo(60, [big('a', { elements: ['Wind'], moves: ['howl', 'tag'], speed: 2 }), big('b', { elements: ['Wind'], moves: ['bite'] })], [big('w', { elements: ['Wind'], temperament: 'fierce', moves: ['bite'], speed: 0.5 })])
    const w = f.creatures.get('w')
    const cast = (id, move) => resolveRound(f, new Map([['p', { actions: { [id]: { kind: 'move', move, target: 'w' } } }]]))
    cast('a', 'howl')
    cast('a', 'tag')
    resolveRound(f, new Map([['p', { actions: { a: { kind: 'swap', in: 'b' } } }]]))
    check(w.stages.atk === -1 && w.status.mark > f.round && w.marks === MARK_HITS && f.creatures.get('b').out && !f.creatures.get('a').out, 'a foe\'s lowered attack and mark outlast its caster being swapped out', JSON.stringify({ stages: w.stages, mark: w.status.mark, marks: w.marks }))
    const before = w.hp
    const ev = resolveRound(f, new Map([['p', { actions: { b: bite('w') } }]]))
    check(w.marks === MARK_HITS - 1 && ev.some((e) => e.type === 'hit' && e.id === 'b' && e.target === 'w') && w.hp < before, 'and the swapped-in creature\'s hit spends the mark the first one laid', `marks ${w.marks}`)
    const own = solo(61, [creature('a'), creature('b')], [creature('w', { temperament: 'fierce', moves: ['bite'] })])
    own.creatures.get('a').stages.atk = -2
    own.creatures.get('a').stages.def = 2
    resolveRound(own, order('a', { kind: 'swap', in: 'b' }))
    resolveRound(own, new Map([['p', { actions: { b: { kind: 'swap', in: 'a' } } }]]))
    check(own.creatures.get('a').out && own.creatures.get('a').stages.atk === 0 && own.creatures.get('a').stages.def === 0, 'a creature\'s own stages, lowered or raised, are gone once it has been swapped out and back in')
  }
  // Sleep (combat.md, Sleep): the sleeper skips turns for 1..SLEEP_ROUNDS rounds, a big hit wakes it, and waking leaves it alert.
  {
    const hushRun = (seed, rounds) => {
      const f = solo(seed, [big('a', { elements: ['Wind'], moves: ['hush', 'bite'] })], [big('w', { elements: ['Wind'], temperament: 'fierce', moves: ['bite'] })])
      const ev = []
      for (let r = 0; r < rounds; r++) ev.push(...resolveRound(f, order('a', r === 0 ? { kind: 'move', move: 'hush', target: 'w' } : { kind: 'hold' }, f)).map((e) => ({ ...e, round: f.round })))
      return { f, ev }
    }
    const lens = []
    let struck = 0
    for (let s = 0; s < 300; s++) {
      const { ev } = hushRun(5000 + s, 6)
      const slept = ev.filter((e) => e.type === 'asleep' && e.id === 'w').map((e) => e.round)
      const woke = ev.find((e) => e.type === 'wake' && e.id === 'w')
      lens.push(slept.length)
      if (!woke || woke.cause !== 'rested' || slept.some((r) => ev.some((e) => e.type === 'hit' && e.id === 'w' && e.round === r))) struck++
    }
    const seen = [1, 2, 3].map((n) => lens.filter((l) => l === n).length)
    check(Math.min(...lens) === 1 && Math.max(...lens) === SLEEP_ROUNDS && seen.every((n) => n > 40), 'a sleep skips the sleeper\'s turns for one to three rounds, the one it lands in first, each length common', seen.join(' '))
    check(struck === 0, 'a sleeper never acts while asleep and wakes by itself when the sleep runs out', `${struck} of 300 broke it`)
    const landed = hushRun(5001, 1).ev
    check(landed.findIndex((e) => e.type === 'sleep') < landed.findIndex((e) => e.type === 'asleep') && !landed.some((e) => e.type === 'hit' && e.id === 'w'), 'a sleep lands before a much faster foe\'s turn and costs it that turn', landed.map((e) => e.type).join())

    const sleeper = (seed, mine) => {
      const f = solo(seed, [creature('a', { elements: ['Wind'], moves: mine, speed: 0.5 })], [creature('w', { elements: ['Wind'], temperament: 'fierce', moves: ['bite'], speed: 3 })])
      f.wildRespect.get('w').set('p', 0)
      f.creatures.get('w').status.sleep = 99
      return f
    }
    const chip = sleeper(70, ['bite']), chipEv = resolveRound(chip, order('a', bite('w')))
    check(chipEv.some((e) => e.type === 'hit' && e.id === 'a') && chip.creatures.get('w').status.sleep === 99 && !chipEv.some((e) => e.type === 'wake'), 'a chip hit under a quarter of its HP leaves the sleeper asleep')
    const big1 = sleeper(71, ['maul']), bigEv = resolveRound(big1, order('a', { kind: 'move', move: 'maul', target: 'w' }))
    const bigHit = bigEv.find((e) => e.type === 'hit' && e.id === 'a')
    check(bigHit.damage >= WAKE_HIT * big1.creatures.get('w').maxHp && bigEv.some((e) => e.type === 'wake' && e.cause === 'hit') && !big1.creatures.get('w').status.sleep, 'a hit of a quarter of its HP wakes it', `${bigHit.damage} of ${big1.creatures.get('w').maxHp}`)
    const dotted = sleeper(72, ['bite'])
    dotted.creatures.get('w').status.burn = 9
    dotted.creatures.get('w').hp = dotted.creatures.get('w').maxHp
    resolveRound(dotted, order('a', { kind: 'hold' }))
    check(dotted.creatures.get('w').status.sleep === 99 && dotted.log.some((e) => e.type === 'dot'), 'damage over time does not wake a sleeper')

    // Anti-lock: wake immunity, and every sleep it has had shortens the longest next one.
    let worstShare = 0, lockBroken = 0
    for (let s = 0; s < 60; s++) {
      const f = solo(6000 + s, [big('a', { elements: ['Wind'], moves: ['hush'], speed: 0.5 })], [big('w', { elements: ['Wind'], temperament: 'fierce', moves: ['bite'], speed: 3 })])
      const ev = []
      for (let r = 0; r < 30; r++) ev.push(...resolveRound(f, order('a', { kind: 'move', move: 'hush', target: 'w' }, f)).map((e) => ({ ...e, round: f.round })))
      const sleeps = ev.filter((e) => e.type === 'sleep').map((e) => e.rounds)
      const asleepRounds = ev.filter((e) => e.type === 'asleep').length
      worstShare = Math.max(worstShare, asleepRounds / 30)
      if (sleeps.some((n, i) => n > Math.max(1, SLEEP_ROUNDS - i)) || !ev.some((e) => e.type === 'resist' && e.round > 3)) lockBroken++
      let lastWake = -Infinity
      for (const e of ev) {
        if (e.type === 'wake' && e.id === 'w') lastWake = e.round
        if (e.type === 'sleep' && e.round - lastWake <= ALERT_ROUNDS) lockBroken++
      }
    }
    check(lockBroken === 0, 'it cannot be chain-slept: it resists for a couple of rounds after waking, and each sleep it has had shortens the next', `${lockBroken} of 60 fights`)
    check(worstShare < 0.5, 'a caster who recasts every round keeps the foe asleep under half the fight', `worst ${(worstShare * 100).toFixed(0)}%`)

    // The sleep outlasts its caster being swapped out, and the sleeper's turns are skipped meanwhile.
    let found = null
    for (let s = 0; s < 60 && !found; s++) {
      const f = solo(7000 + s, [big('a', { elements: ['Wind'], moves: ['hush'], speed: 0.5 }), big('b', { elements: ['Wind'], moves: ['bite'] })], [big('w', { elements: ['Wind'], temperament: 'fierce', moves: ['bite'], speed: 3 })])
      const ev = resolveRound(f, order('a', { kind: 'move', move: 'hush', target: 'w' }))
      if (ev.some((e) => e.type === 'sleep' && e.rounds === 3)) found = f
    }
    const f3 = found
    const sw = resolveRound(f3, new Map([['p', { actions: { a: { kind: 'swap', in: 'b' } } }]]))
    const nx = resolveRound(f3, new Map([['p', { actions: { b: bite('w') } }]]))
    check(f3 && sw.some((e) => e.type === 'asleep' && e.id === 'w') && nx.some((e) => e.type === 'asleep' && e.id === 'w') && !nx.some((e) => e.type === 'hit' && e.id === 'w'), 'the foe stays asleep after its caster is swapped for another, who gets a free round', sw.map((e) => e.type).join() + ' | ' + nx.map((e) => e.type).join())

    // The scorer: a sleep is worth casting on an awake threat only, buildup beats a waking blow against a sleeper, and the sim player sends in a hitter.
    const sc = (mine, theirs, prime) => {
      const f = solo(80, [creature('a', { elements: ['Wind'], moves: mine, speed: 0.5 })], [creature('w', { elements: ['Wind'], temperament: 'fierce', moves: theirs, speed: 3 })])
      f.wildRespect.get('w').set('p', 0)
      prime(f, f.creatures.get('a'), f.creatures.get('w'))
      return f
    }
    const val = (f, c, name) => Math.max(...score(f, c).filter((x) => x.action.move === name).map((x) => x.score))
    const awake = sc(['bite'], ['hush', 'bite'], () => {}), already = sc(['bite'], ['hush', 'bite'], (f, a) => { a.status.sleep = f.round + 3 })
    check(val(awake, awake.creatures.get('w'), 'hush') > val(awake, awake.creatures.get('w'), 'bite') && val(already, already.creatures.get('w'), 'hush') < val(already, already.creatures.get('w'), 'bite'), 'the scorer casts sleep on an awake foe and not on one already asleep', `${val(awake, awake.creatures.get('w'), 'hush').toFixed(2)} vs ${val(already, already.creatures.get('w'), 'hush').toFixed(2)}`)
    const calm = sc(['bite'], ['brace', 'maul'], (f, a) => { a.status.sleep = f.round + 3 })
    check(val(calm, calm.creatures.get('w'), 'brace') > val(calm, calm.creatures.get('w'), 'maul'), 'against a foe asleep for rounds yet, the scorer builds up (brace) rather than wake it with a heavy blow', `brace ${val(calm, calm.creatures.get('w'), 'brace').toFixed(2)} maul ${val(calm, calm.creatures.get('w'), 'maul').toFixed(2)}`)
    const team = startFight({ seed: 81, players: [{ id: 'p', side: 'A', stance: 'ruthless', freeSlot: true, six: [creature('a', { level: 10, moves: ['bite'] }), creature('b', { level: 30, moves: ['maul'] })], out: ['a'] }], wild: [creature('w', { level: 20, temperament: 'fierce' })] })
    team.creatures.get('w').status.sleep = team.round + 4
    const plan = picks(team, 'p', 'ruthless')
    check(plan.actions.a && plan.actions.a.kind === 'swap' && plan.actions.a.in === 'b', 'the simulated player swaps a hitter in against a foe asleep for rounds yet', JSON.stringify(plan.actions))
  }
  const again = one(21, ['scorch'], ['bite'], 'scorch', 3)
  check(JSON.stringify(again.f.log) === JSON.stringify(b.f.log), 'a fight with riders resolves identically from the same seed and picks')
}

// Effect moves work by relative stats: a stronger foe has a chance to shrug one off and throws off sooner what lands; tier itself is never read.
{
  const scaled = (id, level, x, o = {}) => {
    const c = creature(id, { level, elements: ['Wind'], temperament: 'fierce', speed: 1, ...o })
    return { ...c, might: c.might * x, guard: c.guard * x, speed: c.speed * x, maxHp: Math.round(c.maxHp * x * 50), hp: Math.round(c.maxHp * x * 50) }
  }
  const near = (a, b, tol = 1e-3) => Math.abs(a - b) < tol
  check(shrugChance(scaled('a', 50, 1), scaled('b', 50, 1)) === 0, 'an equal never shrugs off an effect')
  check(shrugChance(scaled('a', 30, 1), scaled('b', 50, 1)) === 0, 'nor does a weaker creature')
  check(shrugChance(scaled('a', 50, 1, { tier: 'H' }), scaled('b', 50, 1, { tier: 'A' })) === 0, 'tier alone changes nothing: equal stats, no shrug')
  check(near(shrugChance(scaled('a', 50, 1.35), scaled('b', 50, 1)), 0.35 / 0.75, 0.01), 'stats 35% over the caster shrug off about 47%')
  check(shrugChance(scaled('a', 50, 1.75), scaled('b', 50, 1)) === 0.95, 'an apex of the same level over a hatchling is at the cap, never certain')
  check(shrugChance(scaled('a', 56, 1), scaled('b', 33, 1)) > shrugChance(scaled('a', 40, 1), scaled('b', 33, 1)), 'relative level counts too')
  const cast = (seed, move, x) => {
    const f = solo(seed, [scaled('a', 50, 1, { moves: [move] })], [scaled('w', 50, x, { moves: ['bite'] })])
    const ev = resolveRound(f, order('a', { kind: 'move', move, target: 'w' }, f))
    return { until: f.creatures.get('w').status[MOVES[move].effect], said: ev.some((e) => e.type === 'resist' && e.target === 'w') }
  }
  const runs = (x, move) => Array.from({ length: 400 }, (_, i) => cast(i + 1, move, x))
  for (const [move, status] of [['hush', 'sleep'], ['spores', 'blind']]) {
    check(runs(1, move).every((r) => !r.said), `${status} always lands on an equal`)
    const r = runs(1.35, move), shrugged = r.filter((x) => x.said).length / r.length
    check(near(shrugged, 0.467, 0.07), `a foe 35% stronger shrugs off ${status} about that often and the fight says so`, shrugged.toFixed(2))
    check(r.filter((x) => x.said).every((x) => x.until === undefined), `what it shrugs off leaves no ${status}`)
  }
  const span = (x) => Math.max(...runs(x, 'spores').map((r) => r.until ?? 0))
  check(span(1) === 1 + SPAN.blind && span(1.35) === 2, 'what lands on a stronger foe wears off sooner', `${span(1)} vs ${span(1.35)}`)
}

// The pulled blow (combat.md, Stance)
{
  const big = () => creature('a', { level: 60, moves: ['bite'] })
  const round = (f) => resolveRound(f, new Map([['p', { actions: { a: { kind: 'move', move: 'bite', target: 'w' } } }]]))
  const noble = solo(1, [big()], [creature('w', { level: 5 })], { stance: 'noble' })
  round(noble)
  const w = noble.creatures.get('w')
  check(w.hp === pulledTo(w) && w.gone === null, 'a noble blow that would kill a wild creature stops at the floor', `${w.hp} of ${w.maxHp}`)
  round(noble)
  check(w.gone === 'spent', 'a second noble blow on a creature at the floor spends it')
  const ruthless = solo(2, [big()], [creature('w', { level: 5 })])
  round(ruthless)
  check(ruthless.creatures.get('w').gone === 'spent', 'a ruthless blow is not pulled')
  const dirty = startFight({ seed: 3, players: [{ id: 'p', side: 'A', stance: 'noble', freeSlot: false, six: [big()], out: ['a'] }], wild: [creature('w', { level: 5 })], corrupt: true })
  round(dirty)
  check(dirty.creatures.get('w').gone === 'spent', 'a corrupted foe is not pulled')
  const full = startFight({ seed: 4, players: [{ id: 'p', side: 'A', stance: 'noble', freeSlot: false, six: [big()], out: ['a'] }], wild: [creature('w', { level: 5 })] })
  round(full)
  check(full.creatures.get('w').gone === 'spent', 'with a full Pocket there is no tame to save the blow for')
}

// Defend and the chaser's advantage (combat.md, The round and Fleeing)
{
  const near = (a, b, by) => Math.abs(a - b) <= by
  const pair = (seed, hers = {}, its = {}) => { const f = solo(seed, [creature('a', { level: 60, moves: ['bite'], ...hers })], [creature('w', { level: 60, temperament: 'fierce', ...its })]); f.wildRespect.get('w').set('p', 0); return f } // no trust, or it may Hold
  const blows = (f, id) => f.log.filter((e) => e.type === 'hit' && e.id === id).map((e) => e.damage)
  const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length
  const run = (action, its) => { const all = []; for (let s = 1; s <= 200; s++) { const f = pair(s, {}, its); resolveRound(f, order('a', action, f)); all.push(...blows(f, 'w')) } return all }
  const ratio = mean(run({ kind: 'hold' }, { speed: 3 })) / mean(run(bite('w'), { speed: 3 }))
  check(near(ratio, 0.5, 0.03), 'defending halves the blows taken, a faster foe\'s included', ratio.toFixed(3))
  const d = pair(1)
  d.creatures.get('a').stamina = 50
  resolveRound(d, order('a', { kind: 'hold' }))
  check(d.creatures.get('a').stamina === 70, 'defending restores 20 stamina')

  const wildMoves = { moves: ['gamble'], speed: 0.2 }
  let first = 0, sure = 0, after = 0, dealt = [], plain = []
  for (let s = 1; s <= 100; s++) {
    const f = pair(s, { moves: ['bite', 'dart'] }, wildMoves)
    giveAdvantage(f, 'w')
    const one = resolveRound(f, order('a', { kind: 'move', move: 'dart', target: 'w' })).filter((e) => ['hit', 'miss', 'hold'].includes(e.type))
    if (one[0].id === 'w') first++
    f.creatures.get('w').stamina = 100
    resolveRound(f, order('a', bite('w'))); f.creatures.get('w').stamina = 100
    if (blows(f, 'w').length === 2) sure++
    dealt.push(...blows(f, 'w'))
    const n = blows(f, 'w').length
    resolveRound(f, order('a', bite('w')))
    if (blows(f, 'w').length > n) after++
  }
  const w = pair(1, {}, wildMoves), a = w.creatures.get('a'), c = w.creatures.get('w')
  for (let i = 0; i < 100; i++) plain.push(damage(c, a, MOVES.gamble, { roll: 0.85 + 0.15 * (i / 99) }))
  check(first === 100, 'a creature with advantage acts first, ahead of a faster foe\'s priority move', `${first}/100`)
  check(sure === 100, 'its first two attacks land, even with a move that misses half the time', `${sure}/100`)
  check(near(mean(dealt) / mean(plain), 1.5, 0.05), 'they do 1.5x damage', (mean(dealt) / mean(plain)).toFixed(3))
  check(after > 25 && after < 75, 'the third misses as often as ever', `${after}/100 landed`)

  const r = startFight({ seed: 5, players: [{ id: 'p', side: 'A', stance: 'ruthless', freeSlot: true, six: [creature('a'), creature('b')], out: ['a'] }], wild: [creature('w')] })
  redeploy(r, 'p', ['b'])
  check(!r.creatures.get('a').out && r.creatures.get('b').out, 'a caught player may send out another creature')
  r.creatures.get('a').hp = 0
  check(throws(() => redeploy(r, 'p', ['a'])), 'but not a spent one')
}

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
