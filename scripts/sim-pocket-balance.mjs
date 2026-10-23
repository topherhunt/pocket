// The creature balance report (src/pocket/sim/balance.js): per tier, how far each form's win rate over its neutral
// same-tier matchups strays from 50%, and how much a one-sided element edge is worth.
// --matrix prints the archetype-vs-archetype win matrix instead (row's win rate over the column, neutral same-tier pairs).
// Run: node scripts/sim-pocket-balance.mjs [--seeds 40] [--json] [--all] [--smooth] [--matrix]

import { margin } from '../src/pocket/sim/duel.js'
import { TIERS, advantageRate, archetypeMatrix, matrixSpread, neutralRates } from '../src/pocket/sim/balance.js'

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : process.argv[i + 1] }
const seeds = Number(arg('seeds', 40))
const json = process.argv.includes('--json')
if (process.argv.includes('--matrix')) {
  const mx = archetypeMatrix(seeds)
  const short = (x) => x.slice(0, 5).padEnd(5)
  console.log(`${''.padEnd(12)}${mx.names.map(short).join(' ')}   mean`)
  for (const r of mx.names) {
    const row = mx.names.map((c) => (mx.win.has(`${r}|${c}`) ? mx.win.get(`${r}|${c}`) : null))
    const vals = row.filter((x) => x !== null)
    console.log(`${r.padEnd(12)}${row.map((x) => (x === null ? '  -  ' : x.toFixed(2).padStart(5))).join(' ')}   ${(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)}`)
  }
  const sp = matrixSpread(mx)
  console.log(`widest pair ${(sp.max * 100).toFixed(0)} points from even; ${sp.beyond} of ${sp.pairs} pairs more than 8 points from even`)
  process.exit(0)
}
const report = {}
for (const tier of TIERS) {
  const r = neutralRates(tier, seeds, process.argv.includes('--smooth') ? margin : undefined)
  report[tier] = { rates: Object.fromEntries(r), advantage: advantageRate(tier, seeds) }
}
if (json) console.log(JSON.stringify(report))
else for (const tier of TIERS) {
  const r = Object.entries(report[tier].rates).sort((a, b) => a[1] - b[1])
  const a = report[tier].advantage
  console.log(`${tier}: ${r.length} forms, neutral win rate ${r[0][1].toFixed(2)} (${r[0][0]}) to ${r.at(-1)[1].toFixed(2)} (${r.at(-1)[0]}); element edge wins ${(a.mean * 100).toFixed(0)}% over ${a.pairs} pairs, ${(a.over50 * 100).toFixed(0)}% of them favour the edge`)
  if (process.argv.includes('--all')) for (const [f, x] of r) console.log(`   ${f.padEnd(14)} ${x.toFixed(2)}`)
}
