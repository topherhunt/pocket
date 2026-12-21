// How taming plays on the real combat rules with the real tamer policy: rounds, level differential and tries (design/pocket/systems/respect.md, Taming; 00-requirements "No taming far above you"). Prints the table whatever the result.
//
//   node scripts/check-pocket-taming.mjs

import { damage, shrugChance, resolveRound, startFight } from '../src/pocket/combat.js'
import { matchup } from '../src/pocket/elements.js'
import { playOut } from '../src/pocket/sim/policy.js'
import { FORMS, MOVES, fighter } from '../src/pocket/stats.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }

const SEEDS = 300
const forms = (tier) => Object.keys(FORMS).filter((f) => FORMS[f].tier === tier)

// A duel: one creature out at a time, the rest waiting on the bench.
function attempt(six, wild, seed, intent = 'tame') {
  const fight = startFight({ seed, players: [{ id: 'p', side: 'A', stance: intent === 'ruthless' ? 'ruthless' : 'noble', freeSlot: true, six, out: [six[0].id] }], wild: [wild] })
  playOut(fight, new Map([['p', intent]]))
  const lost = [...fight.creatures.values()].filter((c) => c.owner === 'p' && c.gone === 'spent').length
  const w = fight.creatures.get(wild.id)
  return { tamed: fight.log.some((e) => e.type === 'tamed'), rounds: fight.round, lost, killed: w.gone === 'spent' && fight.players.get('p').stance === 'noble', finished: w.gone === 'spent' && fight.players.get('p').stance === 'ruthless', hpLeft: w.hp / w.maxHp }
}

/** `n` level-`lp` tier `tp` creatures against one tier `tw` creature `gap` levels above them, over SEEDS seeded pairings. */
function measure(tp, tw, gap, { n = 3, lp = 33, intent = 'tame' } = {}) {
  const P = forms(tp), W = forms(tw)
  const runs = Array.from({ length: SEEDS }, (_, i) => {
    const s = i + 1
    return attempt(Array.from({ length: n }, (_, k) => fighter(`c${k}`, P[(s * 3 + k * 5) % P.length], lp, { respect: 70 })), fighter('w', W[(s * 7) % W.length], lp + gap, {}), s, intent)
  })
  const won = runs.filter((r) => r.tamed)
  const rate = won.length / SEEDS
  return { rate, tries: rate === 0 ? Infinity : 1 / rate, rounds: won.length === 0 ? NaN : won.reduce((t, r) => t + r.rounds, 0) / won.length, lost: runs.reduce((t, r) => t + r.lost, 0) / SEEDS, allRounds: runs.reduce((t, r) => t + r.rounds, 0) / SEEDS, killed: runs.filter((r) => r.killed).length / SEEDS, finished: runs.filter((r) => r.finished).length / SEEDS, hpLeft: won.length === 0 ? NaN : won.reduce((t, r) => t + r.hpLeft, 0) / won.length }
}

// How hard `a`'s best element hits `b`, over how hard `b`'s hits back: above 1 it has the edge, at 1 they are even.
const reach = (a, b) => Math.max(...FORMS[a].elements.map((e) => matchup(e, FORMS[b].elements)))
const edge = (a, b) => reach(a, b) / reach(b, a)

/** Topher's benchmark for an apex (00-requirements "Taming an apex is a team effort"): `team` non-apexes averaging `gap` levels over it, noble, `strong` of them with the elemental edge and sent first, the rest even with it. */
function apexTries(gap, { team = 6, strong = 3, out = 3, L = 50, seeds = 420 } = {}) {
  const A = forms('A'), P = [...forms('F'), ...forms('S')], spread = [2, 1, 0, 0, -1, -2]
  let tamed = 0, lost = 0
  for (let s = 1; s <= seeds; s++) {
    const w = A[s % A.length], better = P.filter((f) => edge(f, w) > 1.01), even = P.filter((f) => Math.abs(edge(f, w) - 1) < 0.01)
    const six = Array.from({ length: team }, (_, k) => { const from = k < strong ? better : even; return fighter(`c${k}`, from[(s * 3 + k * 5) % from.length], L + gap + (team === 6 ? spread[(k + s) % 6] : 0), { respect: 70 }) })
    const fight = startFight({ seed: s, players: [{ id: 'p', side: 'A', stance: 'noble', freeSlot: true, six, out: six.slice(0, out).map((c) => c.id) }], wild: [fighter('w', w, L, {})] })
    playOut(fight, new Map([['p', 'tame']]))
    tamed += fight.log.some((e) => e.type === 'tamed') ? 1 : 0
    lost += [...fight.creatures.values()].filter((c) => c.owner === 'p' && c.gone === 'spent').length
  }
  return { tries: seeds / Math.max(1, tamed), lost: lost / seeds }
}

console.log('one attempt, party of 3 at L33 with one out, same tier (S), one wild creature, no potions')
console.log('  gap   tamed  mean tries  rounds to tame  foe HP at tame  killed  gave up, finished  creatures lost  rounds')
const table = new Map()
for (const gap of [-15, -10, -8, -4, -1, 0, 4, 8, 12, 16, 23]) {
  const m = measure('S', 'S', gap)
  table.set(gap, m)
  console.log(`  ${String(gap).padStart(3)}   ${(m.rate * 100).toFixed(0).padStart(3)}%   ${m.tries === Infinity ? 'never'.padStart(10) : m.tries.toFixed(1).padStart(10)}  ${m.rounds.toFixed(1).padStart(14)}  ${(m.hpLeft * 100).toFixed(0).padStart(13)}%  ${(m.killed * 100).toFixed(0).padStart(5)}%  ${(m.finished * 100).toFixed(0).padStart(16)}%  ${m.lost.toFixed(1).padStart(14)}  ${m.allRounds.toFixed(1).padStart(6)}`)
}
const at = (gap) => table.get(gap)

check(at(-8).rate >= 0.35 && at(-8).tries <= 3, 'a foe well under you is the easy tame: at most 3 tries', `${at(-8).tries.toFixed(1)} tries`)
check(at(0).rate >= 0.2 && at(0).tries <= 5, 'an equal foe is a real gamble you can still win in a few tries', `${at(0).tries.toFixed(1)} tries`)
check(at(0).rounds >= 8 && at(0).rounds <= 18, 'an equal tame takes a real fight, not one round', `${at(0).rounds.toFixed(1)} rounds`)
const under = [-1, -4, -8, -10, -15].map(at)
check(under.every((m) => m.killed <= 0.02), 'fighting noble, a foe 1-15 levels under you is never accidentally killed', `${under.map((m) => `${(m.killed * 100).toFixed(0)}%`).join(' ')}`)
check(under.every((m) => m.hpLeft >= 0.05 && m.hpLeft <= 0.2) && at(-8).hpLeft <= 0.15, 'and it comes to you at 5-15% of its HP, or under 20% when near your level and hurting you', `${under.map((m) => `${(m.hpLeft * 100).toFixed(0)}%`).join(' ')}`)
check(at(-8).rate > at(0).rate && at(0).rate > at(4).rate && at(4).rate > at(8).rate && at(8).rate >= at(16).rate, 'the higher the foe, the less often it comes to you')
check(at(12).rate <= 0.05 && at(12).lost >= 1.5, 'twelve levels over you is a long shot that costs you creatures', `${(at(12).rate * 100).toFixed(0)}% tamed, ${at(12).lost.toFixed(1)} of 3 lost`)
check(at(16).rate <= 0.06, 'sixteen levels over you is all but impossible', `${(at(16).rate * 100).toFixed(1)}%`)
check(at(23).rate === 0 && at(23).lost >= 1.9 && at(23).allRounds <= 6, 'L56 against L33 of the same tier never tames and fast costs most of the party', `${at(23).lost.toFixed(1)} of 3 lost in ${at(23).allRounds.toFixed(1)} rounds`)
check(measure('S', 'S', 23, { n: 6 }).rate === 0, 'a full six at L33 cannot tame an L56 either')
check(measure('C', 'F', 0).rate <= 0.02, 'a humble party cannot tame a tier F foe of its own level: its stats fall short', `${(measure('C', 'F', 0).rate * 100).toFixed(1)}%`)
check(measure('S', 'S', -8, { intent: 'ruthless' }).rate === 0, 'fighting ruthless never tames')

console.log('an apex at L50: a noble team of six, three of them with the elemental edge, three out')
const apexAt = new Map([-2, 0, 2, 4, 8].map((g) => [g, apexTries(g)]))
for (const [gap, r] of apexAt) console.log(`  ${String(gap).padStart(3)} levels over it: ${r.tries.toFixed(1)} tries, ${r.lost.toFixed(1)} creatures lost a try`)
const bench = apexAt.get(2), even = apexTries(2, { strong: 0 }), alone = apexTries(2, { team: 1, strong: 1, out: 1 }), far = apexTries(-16)
check(bench.tries >= 1.7 && bench.tries <= 2.7, 'a team of six, two levels over an apex and half with the edge, tames it in about 2 tries', `${bench.tries.toFixed(1)} tries`)
check(bench.lost >= 0.5 && apexAt.get(8).lost < 0.2, 'which costs it creatures, unless it is far over the apex', `${bench.lost.toFixed(1)} lost, ${apexAt.get(8).lost.toFixed(1)} at eight over`)
check(even.tries > bench.tries * 1.2 && even.lost > bench.lost * 2, 'a team with no elemental edge has it harder', `${even.tries.toFixed(1)} tries, ${even.lost.toFixed(1)} lost`)
check(alone.tries > 20, 'one creature alone, edge and all, is no match for it', `${alone.tries.toFixed(0)} tries`)
check(apexAt.get(-2).tries > apexAt.get(0).tries && apexAt.get(0).tries > bench.tries, 'the higher the apex, the harder', `${apexAt.get(-2).tries.toFixed(1)}, ${apexAt.get(0).tries.toFixed(1)}, ${bench.tries.toFixed(1)}`)
check(far.tries > 50, 'an apex sixteen levels over the team stays out of reach', `${far.tries.toFixed(0)} tries`)

// The party that tamed one in a playthrough, with the kit that blinded, rooted and slept it for 28 turns.
const party = () => [['Sproutfawn', 28], ['Mirenymph', 37], ['Kindlekit', 33], ['Ashwing', 25], ['Cliffscuttle', 28]].map(([form, level], i) => fighter(`c${i}`, form, level, { respect: 70 }))
const real = Array.from({ length: SEEDS }, (_, i) => attempt(party(), fighter('w', 'Sandhydra', 56, {}), i + 1))
check(real.every((r) => !r.tamed), 'the Sandhydra L56 never joins the party of L25-37 that once locked it down', `${real.filter((r) => r.tamed).length} of ${SEEDS}`)

// "A level 56 creature should one-shot each of your level 33 creatures, ignoring extreme tier imbalances."
let oneShots = 0, pairs = 0
for (const tier of ['S', 'F']) for (const [i, a] of forms(tier).entries()) {
  const b = forms(tier)[(i * 11 + 3) % forms(tier).length]
  const big = fighter('a', a, 56, {}), small = fighter('b', b, 33, {})
  const hits = big.moves.filter((m) => m.power > 0)
  if (hits.length === 0) throw new Error(`check-pocket-taming: ${a} has no attack`)
  const best = Math.max(...hits.map((m) => damage(big, small, m, { roll: 1 })))
  pairs++
  if (best >= small.maxHp) oneShots++
}
check(oneShots / pairs >= 0.8, 'an L56 best hit one-shots an L33 of its own tier at the mean roll', `${oneShots} of ${pairs}`)

// Respect is earned in proportion to how little the foe stands above you.
function roundRespect(gap) {
  const c = fighter('a', forms('S')[0], 33, { respect: 70 }), w = fighter('w', forms('S')[0], 33 + gap, {})
  const f = startFight({ seed: 5, players: [{ id: 'p', side: 'A', stance: 'noble', freeSlot: true, six: [c], out: ['a'] }], wild: [w] })
  const before = f.wildRespect.get('w').get('p')
  resolveRound(f, new Map([['p', { stance: 'noble', actions: { a: { kind: 'hold' } } }]]))
  return { gain: f.wildRespect.get('w').get('p') - before, shrug: shrugChance(w, c) }
}
check(roundRespect(0).gain === 10, 'an equal foe gives the full +5 noble and +5 Hold', `${roundRespect(0).gain}`)
check(roundRespect(-10).gain > 10 && roundRespect(-30).gain === 20, 'a foe under her heeds her more, up to twice over', `${roundRespect(-10).gain.toFixed(2)} at -10, ${roundRespect(-30).gain} at -30`)
check(roundRespect(23).gain <= 10 * (1 - roundRespect(23).shrug) + 1e-9 && roundRespect(23).gain < 2, 'a foe far above her gives almost none', `${roundRespect(23).gain.toFixed(2)}`)

if (failed) { console.log(`check-pocket-taming: ${failed} FAILED`); process.exit(1) }
console.log('check-pocket-taming: all ok')
