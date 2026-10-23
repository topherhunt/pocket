// The balance sim, design/pocket/systems/playtest-sim.md (Balance): every roster form against every same-tier form,
// level-matched, one-on-one, on the real combat rules. Deterministic: the same data and seeds give the same rates.

import { duel, edge, margin, neutral } from './duel.js'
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

/** The win rate of the side with a one-sided element edge (2x against 1x), over every such same-tier pair: { n pairs, mean, over50 }. */
export function advantageRate(tier, seeds) {
  const fs = formsOf(tier)
  let pairs = 0, sum = 0, over = 0
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
    const ab = edge(fs[i], fs[j]), ba = edge(fs[j], fs[i])
    if (!((ab === 2 && ba === 1) || (ab === 1 && ba === 2))) continue
    const [a, b] = ab > ba ? [fs[i], fs[j]] : [fs[j], fs[i]]
    let w = 0
    for (let s = 0; s < seeds; s++) w += duel(a, b, (s * 104729 + i * 31 + j) >>> 0)
    pairs++; sum += w / seeds; if (w / seeds > 0.5) over++
  }
  return { pairs, mean: sum / pairs, over50: over / pairs }
}
