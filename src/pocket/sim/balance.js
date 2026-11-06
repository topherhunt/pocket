// The balance sim, design/pocket/systems/playtest-sim.md (Balance): every roster form against every same-tier form,
// level-matched, one-on-one, on the real combat rules. Deterministic: the same data and seeds give the same rates.

import { duel, edge, neutral, observed } from './duel.js'
import { FORMS } from '../stats.js'

export const TIERS = ['H', 'C', 'S', 'F', 'A']
export const formsOf = (tier) => Object.values(FORMS).filter((F) => F.tier === tier).map((F) => F.form)

/** `pair(a, b)` picks which same-tier pairs to fight. Returns Map form -> { won, n } counted over seeded fights scored by `score` (duel's win, or margin's smooth version); `salt` shifts the seeds so a check can use fights the tuner never saw. */
export function rates(tier, pair, seeds, score = duel, salt = 0) {
  const fs = formsOf(tier)
  const out = new Map(fs.map((f) => [f, { won: 0, n: 0 }]))
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
    if (!pair(fs[i], fs[j])) continue
    let w = 0
    for (let s = 0; s < seeds; s++) w += score(fs[i], fs[j], ((s + salt) * 7919 + i * 31 + j) >>> 0)
    out.get(fs[i]).won += w; out.get(fs[i]).n += seeds
    out.get(fs[j]).won += seeds - w; out.get(fs[j]).n += seeds
  }
  return out
}

/** Each form's win rate over its neutral same-tier matchups (no element advantage either way); forms with none are left out. */
export function neutralRates(tier, seeds, score = duel, salt = 0) {
  return new Map([...rates(tier, neutral, seeds, score, salt)].filter(([, v]) => v.n).map(([f, v]) => [f, v.won / v.n]))
}

/** The win rate of the side with a one-sided element edge (x3 against x1), over every such same-tier pair: { n pairs, mean, over50 }. */
export function advantageRate(tier, seeds) {
  const fs = formsOf(tier)
  let pairs = 0, sum = 0, over = 0
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
    const ab = edge(fs[i], fs[j]), ba = edge(fs[j], fs[i])
    if (!((ab === 3 && ba === 1) || (ab === 1 && ba === 3))) continue
    const [a, b] = ab > ba ? [fs[i], fs[j]] : [fs[j], fs[i]]
    let w = 0
    for (let s = 0; s < seeds; s++) w += duel(a, b, (s * 104729 + i * 31 + j) >>> 0)
    pairs++; sum += w / seeds; if (w / seeds > 0.5) over++
  }
  return { pairs, mean: sum / pairs, over50: over / pairs }
}

/** Archetype against archetype: the mean win rate of the row archetype over every neutral same-tier pairing with the column one. Returns { names, win: Map `row|col` -> rate, n: Map `row|col` -> fights }. */
export function archetypeMatrix(seeds, salt = 0) {
  const sum = new Map(), n = new Map()
  for (const tier of TIERS) {
    const fs = formsOf(tier)
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
      if (!neutral(fs[i], fs[j])) continue
      const ra = FORMS[fs[i]].archetype, rb = FORMS[fs[j]].archetype
      let w = 0
      for (let s = 0; s < seeds; s++) w += duel(fs[i], fs[j], ((s + salt) * 7919 + i * 31 + j) >>> 0)
      for (const [k, x] of [[`${ra}|${rb}`, w], [`${rb}|${ra}`, seeds - w]]) { sum.set(k, (sum.get(k) || 0) + x); n.set(k, (n.get(k) || 0) + seeds) }
    }
  }
  const names = [...new Set(Object.values(FORMS).map((F) => F.archetype))].sort()
  return { names, win: new Map([...sum].map(([k, v]) => [k, v / n.get(k)])), n }
}

/** How uneven a matrix is: the largest distance from 50% among pairs with at least `minFights` fights, and how many ordered pairs stray more than `band`. */
export function matrixSpread(mx, band = 0.08, minFights = 300) {
  let max = 0, beyond = 0, pairs = 0
  for (const [k, w] of mx.win) {
    const [a, b] = k.split('|')
    if (a >= b || mx.n.get(k) < minFights) continue
    pairs++
    max = Math.max(max, Math.abs(w - 0.5))
    if (Math.abs(w - 0.5) > band) beyond++
  }
  return { max, beyond, pairs }
}

/**
 * Every move across every biome: all same-tier pairs, `seeds` fights each, the scorer on both sides. Per move name:
 * { holders, legal (creature-rounds it was affordable), picked, used (fights it was picked in), won (of those, won by its user), idle, idleWon (fights a holder never picked it in), perHolder: Map form -> pick rate }.
 * Also fight lengths: { fights, rounds (sum), stalled (still going at MAX_ROUNDS) }.
 */
export function moveStats(seeds) {
  const mv = new Map(), len = { fights: 0, rounds: 0, stalled: 0 }
  const get = (n) => { if (!mv.has(n)) mv.set(n, { holders: new Set(), legal: 0, picked: 0, used: 0, won: 0, idle: 0, idleWon: 0, forms: new Map() }); return mv.get(n) }
  for (const tier of TIERS) {
    const fs = formsOf(tier)
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) for (let s = 0; s < seeds; s++) {
      const used = { a: new Set(), b: new Set() }
      const form = { a: fs[i], b: fs[j] }
      const r = observed(fs[i], fs[j], (s * 7919 + i * 31 + j) >>> 0, (f, id, act) => {
        const c = f.creatures.get(id)
        for (const m of c.moves) if (m.cost <= c.stamina) { const e = get(m.name); e.legal++; const h = e.forms.get(c.form) || { legal: 0, picked: 0 }; h.legal++; e.forms.set(c.form, h) }
        if (act.kind === 'move') { used[id].add(act.move); get(act.move).picked++; get(act.move).forms.get(c.form).picked++ }
      })
      len.fights++; len.rounds += r.rounds; if (!r.over) len.stalled++
      for (const id of ['a', 'b']) {
        const won = r.over && r.winner === (id === 'a' ? 'A' : 'B')
        for (const n of FORMS[form[id]].moves) {
          const e = get(n)
          e.holders.add(form[id])
          if (used[id].has(n)) { e.used++; if (won) e.won++ } else { e.idle++; if (won) e.idleWon++ }
        }
      }
    }
  }
  return { moves: mv, len }
}

/**
 * What each move is worth to the forms that carry it: a form's win rate over its whole same-tier field (every pairing,
 * element edges included) with the move, minus the rate with it struck from the kit. Returns Map move -> { holders, mean, min, max }
 * (deltas in win-rate points, 0.1 = ten points) and Map form -> its full-kit win rate.
 */
export function ablation(seeds) {
  const deltas = new Map(), base = new Map()
  const rateOf = (form, fs) => {
    let w = 0, n = 0
    for (const o of fs) if (o !== form) for (let s = 0; s < seeds; s++) { w += duel(form, o, (s * 6151 + (form.length + o.length) * 17 + s) >>> 0); n++ }
    return w / n
  }
  for (const tier of TIERS) {
    const fs = formsOf(tier)
    for (const f of fs) {
      const F = FORMS[f], kit = F.moves
      const full = rateOf(f, fs)
      base.set(f, full)
      for (const m of kit) {
        F.moves = kit.filter((x) => x !== m)
        const without = rateOf(f, fs)
        F.moves = kit
        if (!deltas.has(m)) deltas.set(m, [])
        deltas.get(m).push(full - without)
      }
    }
  }
  const out = new Map()
  for (const [m, d] of deltas) out.set(m, { holders: d.length, mean: d.reduce((a, b) => a + b, 0) / d.length, min: Math.min(...d), max: Math.max(...d) })
  return { moves: out, base }
}
