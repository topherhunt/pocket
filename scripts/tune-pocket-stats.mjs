// Moves every form's balance factor (scripts/lib/pocket-stat-tune.mjs TUNE) toward its target win rate (50% unless TARGET lists
// it) over its neutral same-tier matchups, regenerating src/pocket/stats-data.js each round. A factor that hits its clamp means the form's archetype
// or kit is off, not its numbers: fix that in scripts/gen-pocket-stats.mjs.
// Run: node scripts/tune-pocket-stats.mjs [--rounds 60] [--seeds 24]

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

import { TARGET, TUNE as START } from './lib/pocket-stat-tune.mjs'

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : Number(process.argv[i + 1]) }
const rounds = arg('rounds', 60), seeds = arg('seeds', 24), polish = arg('polish', 30)
const CLAMP = [0.5, 1.7]
const tune = { ...START }
const run = (file, args = []) => execFileSync('node', [new URL(file, import.meta.url).pathname, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 })
const TUNE_FILE = new URL('./lib/pocket-stat-tune.mjs', import.meta.url)
const save = () => writeFileSync(TUNE_FILE, readFileSync(TUNE_FILE, 'utf8').replace(/^export const TUNE = .*$/m, `export const TUNE = ${JSON.stringify(Object.fromEntries(Object.entries(tune).sort()), null, 1).replace(/\n\s*/g, ' ')}`))

// Rounds follow the smooth score (half win, half HP kept) with a firm gain, then `polish` rounds follow the plain win rate gently.
for (let r = 1; r <= rounds + polish; r++) {
  const smooth = r <= rounds, GAIN = smooth ? 0.3 : 0.1
  save()
  run('gen-pocket-stats.mjs')
  const report = JSON.parse(run('sim-pocket-balance.mjs', ['--json', ...(smooth ? ['--smooth'] : []), '--seeds', String(seeds * (smooth ? 1 : 3))]))
  let worst = 0, clamped = []
  for (const tier of Object.values(report)) for (const [f, wr] of Object.entries(tier.rates)) {
    const aim = TARGET[f] ?? 0.5
    worst = Math.max(worst, Math.abs(wr - aim))
    const t = (tune[f] ?? 1) * (1 + GAIN * (aim - wr))
    tune[f] = Math.min(CLAMP[1], Math.max(CLAMP[0], t))
    if (tune[f] === CLAMP[0] || tune[f] === CLAMP[1]) clamped.push(f)
  }
  // Win rates are relative within a tier, so a whole tier can drift and silently wreck the level gaps between tiers: hold each tier's mean.
  for (const tier of Object.values(report)) {
    const forms = Object.keys(tier.rates), logMean = (of) => forms.reduce((s, f) => s + Math.log(of[f] ?? 1), 0) / forms.length
    const back = Math.exp(logMean(START) - logMean(tune))
    for (const f of forms) tune[f] = Math.min(CLAMP[1], Math.max(CLAMP[0], (tune[f] ?? 1) * back))
  }
  console.log(`round ${r}: worst deviation ${worst.toFixed(3)}, clamped ${clamped.length}${clamped.length ? ` (${clamped.join(', ')})` : ''}`)
  if (smooth && worst < 0.04) r = rounds
}
save()
run('gen-pocket-stats.mjs')
