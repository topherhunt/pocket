// One-on-one fights between roster forms on the real combat rules, the scorer playing both sides: the balance sim
// (design/pocket/systems/playtest-sim.md, Balance). Seeded and headless.

import { MAX_ROUNDS } from './policy.js'
import { OWN_ELEMENT, choose, resolveRound, startFight } from '../combat.js'
import { matchup } from '../elements.js'
import { FORMS, MOVES, fighter } from '../stats.js'

// The level each tier is compared at: low in its wild band, where its stats are most itself.
export const DUEL_LEVEL = { H: 8, C: 26, S: 46, F: 68, A: 90 }

// Opponents are never exactly level-matched: half the time `b` sits a level above or below `a`, seeded. Without it a fight is 2-3 hits, every win rate is a cliff, and no balance factor can settle on 50%. Keep it in levels: a span in stats grows with level, and at L68 a 6-level gap (LEVEL_GAP, 2x damage) drowns the element chart.
const jitter = (seed) => [-1, 0, 0, 1][(Math.imul(seed + 1, 2654435761) >>> 8) % 4]

function play(a, b, seed, level, levelB, observe) {
  const fa = fighter('a', a, level, { respect: 100 }), fb = fighter('b', b, levelB, { respect: 100 })
  const f = startFight({
    seed, kind: 'challenge',
    players: [{ id: 'pa', side: 'A', stance: 'ruthless', freeSlot: false, six: [fa], out: ['a'] }, { id: 'pb', side: 'B', stance: 'ruthless', freeSlot: false, six: [fb], out: ['b'] }],
  })
  while (!f.over && f.round < MAX_ROUNDS) {
    const pa = choose(f, f.creatures.get('a')), pb = choose(f, f.creatures.get('b'))
    if (observe) { observe(f, 'a', pa); observe(f, 'b', pb) }
    resolveRound(f, new Map([['pa', { actions: { a: pa } }], ['pb', { actions: { b: pb } }]]))
  }
  const ca = f.creatures.get('a'), cb = f.creatures.get('b')
  return { over: f.over, winner: f.winner, rounds: f.round, share: ca.hp / ca.maxHp, other: cb.hp / cb.maxHp }
}

/** One duel as `duel` plays it, reporting every pick through `observe(fight, 'a' | 'b', action)` before the round resolves. Returns { over, winner: 'A' | 'B', rounds, share, other }. */
export function observed(a, b, seed, observe, level = DUEL_LEVEL[FORMS[a].tier], levelB = level + jitter(seed)) {
  return play(a, b, seed, level, levelB, observe)
}

/** Who wins a one-on-one at matched levels (`b` jittered, above) between two forms: 1 for `a`, 0 for `b`, a fight still going after MAX_ROUNDS counts as its HP share. */
export function duel(a, b, seed, level = DUEL_LEVEL[FORMS[a].tier], levelB = level + jitter(seed)) {
  const r = play(a, b, seed, level, levelB)
  if (r.over) return r.winner === 'A' ? 1 : 0
  return r.share / (r.share + r.other)
}

/** A smoother stand-in for `duel` that the tuner follows: half the win, half how much HP each side kept, 0..1 for `a`. */
export function margin(a, b, seed, level = DUEL_LEVEL[FORMS[a].tier], levelB = level + jitter(seed)) {
  const r = play(a, b, seed, level, levelB)
  const kept = 0.5 + 0.5 * (r.share - r.other)
  return 0.5 * kept + 0.5 * (r.over ? (r.winner === 'A' ? 1 : 0) : r.share / (r.share + r.other))
}

/** The best element multiplier any damaging move of `a`'s kit has against `b`. */
export const edge = (a, b) => Math.max(...FORMS[a].moves.map((n) => MOVES[n]).filter((m) => m.power > 0).map((m) => matchup(m.element, FORMS[b].elements)))

/** The hardest `a`'s kit can hit `b`, in power: a matching multiplier on a scratch and on a strike are not the same edge. */
const reach = (a, b) => Math.max(...FORMS[a].moves.map((n) => MOVES[n]).filter((m) => m.power > 0).map((m) => m.power * matchup(m.element, FORMS[b].elements) * (FORMS[a].elements.includes(m.element) ? OWN_ELEMENT : 1)))

/** How far apart two kits' reach may be and still count as even. */
const EVEN_REACH = 1.3

/** Whether the element chart favours neither form: each kit reaches the other about as hard. */
export const neutral = (a, b) => {
  const r = reach(a, b) / reach(b, a)
  return r <= EVEN_REACH && r >= 1 / EVEN_REACH
}
