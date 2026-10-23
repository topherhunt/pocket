// The move simulator, design/pocket/systems/combat.md (Tuning against the AI): what every move in the catalogue is
// worth, across every biome. Same-tier duels of all 150 forms, the scorer on both sides, report per move:
//   pick  how often it was picked out of the creature-rounds it was affordable
//   worth the win-rate points its holders lose when it is struck from their kit (full-kit rate minus rate without it)
// then the moves nobody picks, the ones that carry their holders, and fight length (stalls).
// Run: node scripts/sim-pocket-moves.mjs [--seeds 6] [--json]

import { ablation, moveStats } from '../src/pocket/sim/balance.js'

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : Number(process.argv[i + 1]) }
const seeds = arg('seeds', 6)
const { moves, len } = moveStats(seeds)
const { moves: worth } = ablation(seeds)
const rows = [...moves].map(([name, e]) => ({ name, holders: e.holders.size, pick: e.picked / e.legal, worth: worth.get(name).mean, worthMax: worth.get(name).max, worthMin: worth.get(name).min }))
  .sort((a, b) => b.worth - a.worth)
if (process.argv.includes('--json')) { console.log(JSON.stringify({ rows, len })); process.exit(0) }
const pct = (x) => `${Math.round(100 * x)}%`.padStart(4)
const pts = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(0)}`.padStart(4)
console.log(`${rows.length} moves, ${len.fights} fights (${seeds} per pairing), mean length ${(len.rounds / len.fights).toFixed(1)} rounds, ${len.stalled} still going at the round cap\n`)
console.log('move'.padEnd(16) + 'holders  pick  worth (min..max)')
for (const r of rows) console.log(`${r.name.padEnd(16)}${String(r.holders).padStart(5)} ${pct(r.pick)}  ${pts(r.worth)} (${pts(r.worthMin)}..${pts(r.worthMax)})`)
console.log('\nunpicked (under 5% wherever affordable):', rows.filter((r) => r.pick < 0.05).map((r) => r.name).join(', ') || 'none')
console.log('worthless (under 1 point to every holder):', rows.filter((r) => r.worthMax < 0.01).map((r) => r.name).join(', ') || 'none')
console.log('carries (worth over 15 points on average):', rows.filter((r) => r.worth > 0.15).map((r) => `${r.name} ${pts(r.worth)}`).join(', ') || 'none')
