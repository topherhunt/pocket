// The tuning simulator, design/pocket/systems/combat.md (Tuning against the AI): seeded one-on-one fights across every
// forest pairing, the scorer on both sides, reporting each move's pick rate out of the rounds it was legal, dominant
// and neglected moves, and pairings one side always wins. Run: node scripts/sim-pocket-moves.mjs [fightsPerPairing] [--all]

import { choose, resolveRound, startFight } from '../src/pocket/combat.js'
import { FORMS, fighter } from '../src/pocket/sim/forest.js'

const N = Number(process.argv.find((a, i) => i > 1 && /^\d+$/.test(a)) || 6)
const LEVEL = 30
const forms = Object.keys(FORMS)
const legal = new Map() // `form:move` -> rounds it was affordable
const picked = new Map()
const wins = new Map() // `a vs b` -> a's wins
const tally = (m, k) => m.set(k, (m.get(k) || 0) + 1)

let seed = 1
for (const a of forms) for (const b of forms) {
  if (a === b) continue
  for (let i = 0; i < N; i++) {
    const mine = fighter('a', a, LEVEL, { respect: 100 })
    const fight = startFight({ seed: seed++, players: [{ id: 'p', side: 'A', stance: 'ruthless', freeSlot: false, six: [mine], out: ['a'] }], wild: [fighter('b', b, LEVEL)] })
    while (!fight.over && fight.round < 60) {
      const round = new Map()
      const c = fight.creatures.get('a')
      if (!c.out) { round.set('p', { flee: true, actions: {} }); resolveRound(fight, round); break }
      for (const x of fight.creatures.values()) if (x.out) for (const m of x.moves) if (m.cost <= x.stamina) tally(legal, `${x.form}:${m.name}`)
      const act = choose(fight, c)
      if (act.kind === 'move') tally(picked, `${a}:${act.move}`)
      round.set('p', { actions: { a: act.kind === 'flee' ? { kind: 'hold' } : act } })
      const before = fight.log.length
      resolveRound(fight, round)
      const used = fight.log.slice(before).find((e) => e.id === 'b' && e.move)
      if (used) tally(picked, `${b}:${used.move}`)
    }
    if (fight.over && fight.winner === 'players') tally(wins, `${a} vs ${b}`)
  }
}

const rows = []
for (const [k, n] of legal) rows.push({ k, rate: (picked.get(k) || 0) / n, n })
rows.sort((x, y) => x.rate - y.rate)
const pct = (x) => `${Math.round(100 * x)}%`.padStart(4)
console.log(`moves at level ${LEVEL}, ${N} fights a pairing (picked / rounds legal):`)
for (const r of rows) console.log(`  ${pct(r.rate)}  ${r.k}  (${r.n} rounds)`)
const byMove = new Map()
for (const r of rows) { const m = r.k.split(':')[1]; byMove.set(m, [...(byMove.get(m) || []), r.rate]) }
console.log('\nneglected (under 5% wherever it is legal):', [...byMove].filter(([, v]) => v.every((x) => x < 0.05)).map(([m]) => m).join(', ') || 'none')
console.log('dominant (over 80% somewhere):', rows.filter((r) => r.rate > 0.8).map((r) => r.k).join(', ') || 'none')
const lopsided = []
for (const a of forms) for (const b of forms) if (a < b) {
  const w = wins.get(`${a} vs ${b}`) || 0, l = wins.get(`${b} vs ${a}`) || 0
  if (w + l === 0 || w + l === 2 * N) continue
  if (w === N && l === 0) lopsided.push(`${a} beats ${b}`)
  if (l === N && w === 0) lopsided.push(`${b} beats ${a}`)
}
console.log(`\npairings one side always wins, either way round: ${lopsided.length} of ${(forms.length * (forms.length - 1)) / 2}`)
if (process.argv.includes('--all')) for (const s of lopsided) console.log('  ' + s)
