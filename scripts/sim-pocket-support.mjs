// Stock kits against the same forms with their power-0 moves struck (design/pocket/systems/combat.md, Strong and weak): the stock win rate, how often a power-0 move is picked, fight length and stalls.
// Run: node scripts/sim-pocket-support.mjs
import { duel, observed } from '../src/pocket/sim/duel.js'
import { FORMS, MOVES } from '../src/pocket/stats.js'
import { TIERS, formsOf, moveStats } from '../src/pocket/sim/balance.js'
const seeds = 3
let won = 0, n = 0, picks = 0, rounds = 0, supportPicks = 0, stalled = 0, fights = 0
for (const tier of TIERS) {
  const fs = formsOf(tier)
  for (let i = 0; i < fs.length; i++) for (let j = 0; j < fs.length; j++) {
    if (i === j) continue
    const A = FORMS[fs[i]], B = FORMS[fs[j]]
    const kit = B.moves
    const atk = kit.filter((m) => MOVES[m].power > 0)
    B.moves = atk.length ? atk : kit
    for (let s = 0; s < seeds; s++) {
      const seed = (s * 7919 + i * 31 + j) >>> 0
      won += duel(fs[i], fs[j], seed); n++
      const r = observed(fs[i], fs[j], seed, (f, id, act) => { if (id === 'a' && act.kind === 'move') { picks++; if (MOVES[act.move].power === 0) supportPicks++ } })
      fights++; rounds += r.rounds; if (!r.over) stalled++
    }
    B.moves = kit
  }
}
console.log(`stock vs all-attack: ${(100 * won / n).toFixed(1)}% over ${n}; stock picks power-0 move ${(100 * supportPicks / picks).toFixed(1)}% of move picks; mean ${(rounds / fights).toFixed(2)} rounds; stalled ${stalled}`)
const { len } = moveStats(3)
console.log(`all duels: ${(len.rounds / len.fights).toFixed(2)} rounds, stalled ${len.stalled}/${len.fights}`)
