// Holds the roster's stats (src/pocket/stats.js) to design/pocket/creatures/roster.md (Stats) and the balance sim to its target:
// within a tier, no form wins more than ~65% or less than ~35% of its neutral-element duels (the deliberate outliers in
// TARGET get 30-70%), the archetype matrix has texture, nothing dominates (form, move) or stalls, and an element edge
// matters clearly without being absolute.
//
//   node scripts/check-pocket-stats.mjs

import { readFileSync } from 'node:fs'

import { LEVEL_BASE } from '../src/pocket/combat.js'
import { SLOTS } from '../src/pocket/moves.js'
import { FORMS, MOVES, TIER_STATS, fighter } from '../src/pocket/stats.js'
import { edge, duel, DUEL_LEVEL } from '../src/pocket/sim/duel.js'
import { TIERS, advantageRate, archetypeMatrix, formsOf, matrixSpread, moveStats, neutralRates, rates } from '../src/pocket/sim/balance.js'
import { TARGET } from './lib/pocket-stat-tune.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// Every roster form has stats.
const roster = readFileSync(new URL('../design/pocket/creatures/roster.md', import.meta.url), 'utf8')
const names = new Set([...roster.matchAll(/([A-Z][a-z]+) \((?:H|C|S|F|A),/g)].map((m) => m[1]))
const forms = Object.values(FORMS)
check(forms.length === 150 && names.size === 150, 'all 150 roster forms have stats', `${forms.length} forms, ${names.size} in the roster`)
check([...names].every((n) => FORMS[n]) && forms.every((F) => names.has(F.form)), 'the stats and the roster name the same forms')
check(forms.every((F) => F.moves.length === 4 && F.moves.every((m) => MOVES[m])), 'every form carries four moves from the catalogue')
check(forms.every((F) => F.moves.some((m) => MOVES[m].cost === 0 && MOVES[m].power > 0)), 'every form has a free attack, so an empty tank never leaves it helpless')
check(forms.every((F) => F.moves.some((m) => MOVES[m].power > 0 && F.elements.includes(MOVES[m].element))), 'every form attacks in at least one of its own elements')
check(forms.every((F) => Object.values(F.profile).every((x) => x >= 0.35 && x <= 2.4)), 'profiles stay within 0.35..2.4 of a baseline creature')
check(SLOTS.length >= 4, 'the move catalogue has attack and effect slots', SLOTS.join(','))

// Stats follow the tiers.
for (const tier of TIERS) check(formsOf(tier).length > 0, `tier ${tier} has forms`, `${formsOf(tier).length}`)
check(fighter('x', 'Grovebearer', 90).maxHp > fighter('x', 'Sproutfawn', 90).maxHp, 'an apex outlasts a hatchling at the same level')
check(TIER_STATS.A > TIER_STATS.H, 'tier stat multipliers rise from hatchling to apex')

// Same-tier balance on neutral matchups.
const SEEDS = 60
const TUNER_SEEDS = 1000 // the tuner's fights use seeds 0..; the gate judges on fights it never saw
const lo = 0.35, hi = 0.65
const lines = []
for (const tier of TIERS) {
  const r = [...neutralRates(tier, SEEDS, undefined, TUNER_SEEDS)].sort((a, b) => a[1] - b[1])
  const [minF, minR] = r[0], [maxF, maxR] = r.at(-1)
  lines.push(`${tier}: ${r.length} forms, ${minR.toFixed(2)} (${minF}) to ${maxR.toFixed(2)} (${maxF})`)
  check(r.length >= 5, `tier ${tier}: enough neutral matchups to judge`, `${r.length} forms`)
  const out = r.filter(([f, x]) => (x < lo || x > hi) && !(f in TARGET && x >= 0.3 && x <= 0.7))
  check(out.length === 0, `tier ${tier}: every form wins ${lo * 100}-${hi * 100}% of its neutral duels (30-70% for the deliberate outliers)`, out.map(([f, x]) => `${f} ${x.toFixed(2)}`).join(', ') || `${minR.toFixed(2)} (${minF}) to ${maxR.toFixed(2)} (${maxF})`)
  const all = [...rates(tier, () => true, 20, undefined, TUNER_SEEDS)].map(([f, v]) => [f, v.won / v.n]).sort((a, b) => b[1] - a[1])
  check(all[0][1] <= 0.75, `tier ${tier}: no form beats its whole tier above 75% (element edges included)`, `${all[0][0]} ${all[0][1].toFixed(2)}`)
}

// The archetype matrix has texture: archetypes beat and lose to each other, not every pairing near 50%.
const mx = archetypeMatrix(40, TUNER_SEEDS), spread = matrixSpread(mx)
check(spread.max >= 0.1 && spread.beyond >= 8, 'the archetype matrix is not flat: some archetypes clearly beat others', `widest pair ${(spread.max * 100).toFixed(0)} points from even, ${spread.beyond} of ${spread.pairs} pairs beyond 8 points`)
check(spread.max <= 0.35, 'no archetype pairing is a wipe-out (every pair within 35 points of even)', `${(spread.max * 100).toFixed(0)}`)

// Moves: no stalls, no move every holder always picks, none that carries or harms its holders.
const { moves: ms, len } = moveStats(3)
check(len.stalled === 0, 'no fight stalls to the round cap', `${len.stalled} of ${len.fights}`)
const meanRounds = len.rounds / len.fights
check(meanRounds >= 1.5 && meanRounds <= 8, 'fights run a few rounds, neither one-shot nor drawn out', `${meanRounds.toFixed(1)} rounds`)
const always = [...ms].filter(([n, e]) => MOVES[n].cost > 0 && e.holders.size >= 3 && [...e.forms.values()].filter((h) => h.legal >= 5).every((h) => h.picked / h.legal > 0.9)).map(([n]) => n)
check(always.length === 0, 'no paid move is picked above 90% of the time by every holder', always.join(', '))
const held = [...ms].filter(([, e]) => e.holders.size > 0), dead = held.filter(([, e]) => e.picked === 0).map(([n]) => n)
check(held.length >= 80 && dead.length <= 5, 'the kits use most of the catalogue, and nearly every carried move is picked somewhere', `${held.length} of ${Object.keys(MOVES).length} carried, never picked: ${dead.join(', ') || 'none'}`)

// Apexes still apex: an apex beats the tier below at its own level.
{
  let w = 0, n = 0
  for (const a of formsOf('A')) for (const b of formsOf('F')) for (let s = 0; s < 4; s++) { w += duel(a, b, s * 17 + 3, DUEL_LEVEL.A, DUEL_LEVEL.A); n++ }
  check(w / n >= 0.6, 'an apex beats a fierce form at the same level', `${(w / n * 100).toFixed(0)}% over ${n} fights`)
}
console.log(`       distribution at ${SEEDS} seeds, one-on-one, level-matched:\n       ${lines.join('\n       ')}`)

// An element edge matters clearly, and a level lead overturns it.
for (const tier of TIERS) {
  const a = advantageRate(tier, 20)
  check(a.mean >= 0.8 && a.mean <= 0.99, `tier ${tier}: a one-sided 2x edge wins 80-99% of duels`, `${(a.mean * 100).toFixed(0)}% over ${a.pairs} pairs`)
}
for (const tier of TIERS) {
  const L = DUEL_LEVEL[tier], pairs = []
  const fs = formsOf(tier)
  for (const a of fs) for (const b of fs) if (a < b) {
    const x = edge(a, b), y = edge(b, a)
    if (x === 2 && y === 1) pairs.push([a, b]); else if (x === 1 && y === 2) pairs.push([b, a])
  }
  const lead = (frac) => {
    const la = L - Math.round(frac * (LEVEL_BASE + L))
    let w = 0, n = 0
    for (const [a, b] of pairs) for (let s = 0; s < 6; s++) { w += duel(a, b, s * 31 + 7, la, L); n++ }
    return w / n
  }
  const even = lead(0), ahead = lead(0.2)
  check(pairs.length < 3 || (even >= 0.8 && ahead <= 0.5), `tier ${tier}: a foe 20% ahead in stats beats the 2x edge`, `edge wins ${(even * 100).toFixed(0)}% level-matched, ${(ahead * 100).toFixed(0)}% against a 20% lead (${pairs.length} pairs)`)
}

if (failures) { console.log(`\n${failures} failed`); process.exit(1) }
console.log('\nall ok')
