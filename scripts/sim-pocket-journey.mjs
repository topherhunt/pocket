// The difficulty gradient (design/pocket/systems/playtest-sim.md): headless playthroughs from the first minute, one table per question. Needs the baked island (npm run bake:v3).
//   node scripts/sim-pocket-journey.mjs [--minutes 240] [--seeds 12] [--style tamer|noble|ruthless|reckless|all] [--seed N --log] [--try OBJ.key=v ...]
// --try plays a pacing variant without touching the modules: PLAY.stint=12, XP.perWorth=4, DANGER.wildM=250, LEVELS.spread=0.1, START_RING.m=300, and so on.

import { DANGER, LEVELS, MIX, START_RING } from '../src/pocket/danger.js'
import { BAND_LABELS, GAPS, PLAY, journey } from '../src/pocket/sim/journey.js'
import { createWorld } from '../src/pocket/sim/world.js'
import { XP } from '../src/v2/fight/party.js'
import { OWN, START, WILD } from '../src/pocket/respect.js'
import { islandPlaces } from './lib/island-places.mjs'

const TUNABLE = { PLAY, XP, DANGER, LEVELS, START_RING, OWN, START, WILD, MIX }
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : process.argv[i + 1] }
process.argv.forEach((a, i) => {
  if (a !== '--try') return
  const [, obj, key, v] = process.argv[i + 1].match(/^(\w+)\.(\w+)=(-?[\d.]+)$/) || []
  if (!(obj in TUNABLE) || !(key in TUNABLE[obj])) throw new Error(`--try: no tunable ${process.argv[i + 1]}`)
  TUNABLE[obj][key] = Number(v)
})

export const median = (xs) => { const s = xs.filter((x) => x !== undefined).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : undefined }
const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '-')
const fmt = (x) => (x === undefined ? '-' : String(Math.round(x)))

/** The runs of `style` over `seeds` on `island`. */
export function runs(island, style, seeds, minutes) {
  return Array.from({ length: seeds }, (_, i) => journey({ seed: i + 1, minutes, style, world: createWorld(island, i + 1) }))
}

/** The level a run's best creature had at `min`: the last curve sample at or before it. */
export const levelAt = (r, min) => (r.curve.filter((c) => c.min <= min).at(-1) ?? { level: 0 }).level

function report(style, rs, minutes) {
  const all = rs.flatMap((r) => r.fights)
  const n = rs.length
  console.log(`\n== ${style}: ${n} runs of ${minutes} play-minutes (${minutes / 60 | 0}h ${minutes % 60}m = ${(minutes / 24).toFixed(1)} in-world days)`)
  console.log(`stranded ${rs.filter((r) => r.stranded).length}/${n}   fights ${(all.length / n).toFixed(0)}/run   blackouts ${(all.filter((f) => f.result === 'blackout').length / n).toFixed(1)}/run   tamed ${(rs.reduce((s, r) => s + r.tamed, 0) / n).toFixed(1)}   evolved ${(rs.reduce((s, r) => s + r.evolved.length, 0) / n).toFixed(1)}`)
  console.log(`median minute of first: ${['win', 'tame', 'town', 'evolution', 'level10', 'level20', 'level40'].map((k) => `${k} ${fmt(median(rs.map((r) => r.firsts[k])))} (${rs.filter((r) => k in r.firsts).length}/${n})`).join(', ')}`)
  console.log(`median top level at minute ${[15, 30, 60, 120, 240, 480].filter((m) => m <= minutes).map((m) => `${m}: ${fmt(median(rs.map((r) => levelAt(r, m))))}`).join(', ')}`)
  const mean = (fs) => (fs.length ? (fs.reduce((t, f) => t + f.danger, 0) / fs.length).toFixed(2) : '-')
  const row = (label, fs) => `  ${label.padEnd(8)} danger ${mean(fs)}  won ${pct(fs.filter((f) => f.result === 'won').length, fs.length).padStart(4)}  fled ${pct(fs.filter((f) => f.result === 'fled').length, fs.length).padStart(4)}  blackout ${pct(fs.filter((f) => f.result === 'blackout').length, fs.length).padStart(4)}  (${fs.length})`
  console.log('by play-hour:')
  for (let h = 0; h * 60 < minutes; h++) { const fs = all.filter((f) => f.hour === h); if (fs.length) console.log(row(`hour ${h}`, fs)) }
  console.log('by danger band:')
  BAND_LABELS.forEach((l, b) => { const fs = all.filter((f) => f.band === b); if (fs.length) console.log(row(l, fs)) })
  const sum = (f) => rs.reduce((s, r) => s + f(r), 0) / n
  console.log(`coin per run: won ${sum((r) => r.gold.win).toFixed(0)}, trainers ${sum((r) => r.gold.trainer).toFixed(0)}, sold ${sum((r) => r.gold.sold).toFixed(0)} | spent: ${Object.keys(rs[0].spent).map((k) => `${k} ${sum((r) => r.spent[k]).toFixed(0)}`).join(', ')} | ends with ${sum((r) => r.coinNow).toFixed(0)}`)
  const tot = (k) => { const m = {}; for (const r of rs) for (const [id, c] of Object.entries(r.potions[k])) m[id] = (m[id] ?? 0) + c / n; return Object.entries(m).map(([id, c]) => `${id} ${c.toFixed(1)}`).join(', ') || '-' }
  console.log(`potions per run: bought ${tot('bought')} | brewed ${tot('brewed')} | used ${tot('used')}`)
  console.log(`nights ${sum((r) => r.nights).toFixed(1)}, town trips ${sum((r) => r.trips).toFixed(1)}, forage stops ${sum((r) => r.forage).toFixed(0)}, slots ${sum((r) => r.slots).toFixed(1)}, eggs found/hatched ${sum((r) => r.eggs.found).toFixed(1)}/${sum((r) => r.eggs.hatched + r.eggs.swapped).toFixed(1)}, trainers met/won ${sum((r) => r.trainers.met).toFixed(1)}/${sum((r) => r.trainers.won).toFixed(1)}, avoided ${sum((r) => r.avoided).toFixed(0)}`)
}

if (process.argv[1].endsWith('sim-pocket-journey.mjs')) {
  const minutes = Number(arg('minutes', 240)), seeds = Number(arg('seeds', 12)), which = arg('style', 'all')
  const island = await islandPlaces()
  if (process.argv.includes('--log')) {
    const rep = journey({ seed: Number(arg('seed', 1)), minutes, style: which === 'all' ? 'tamer' : which, world: createWorld(island, Number(arg('seed', 1))) })
    for (const l of rep.log) console.log(l)
    const { log, fights, curve, ...rest } = rep
    console.log(JSON.stringify(rest))
  } else {
    for (const style of which === 'all' ? ['tamer', 'noble', 'ruthless', 'reckless'] : [which]) report(style, runs(island, style, seeds, minutes), minutes)
    console.log(`\nnot reached:\n${GAPS.map((g) => `  - ${g}`).join('\n')}`)
  }
}
