// Headless playthroughs at real island places (src/pocket/sim/journey.js, scripts/lib/island-places.mjs; needs npm run bake:v3). One seed prints its log; --seeds N summarises N of them.
// --try OWN.spent=-2 (repeatable) plays a rule variant without touching the rules modules.
// Run: node scripts/sim-pocket-journey.mjs [--days 30] [--seed 1 | --seeds 20] [--style tamer|noble|ruthless|reckless] [--try X.y=v]

import { DAY, XP, journey } from '../src/pocket/sim/journey.js'
import { OWN, START, WILD } from '../src/pocket/respect.js'
import { DANGER, LEVELS } from '../src/pocket/danger.js'
import { TIER_STATS } from '../src/pocket/stats.js'
import { islandPlaces } from './lib/island-places.mjs'

const TUNABLE = { DAY, XP, OWN, START, WILD, DANGER, LEVELS, TIER_STATS }
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : process.argv[i + 1] }
process.argv.forEach((a, i) => {
  if (a !== '--try') return
  const [, obj, key, v] = process.argv[i + 1].match(/^(\w+)\.(\w+)=(-?[\d.]+)$/) || []
  if (!(obj in TUNABLE) || !(key in TUNABLE[obj])) throw new Error(`--try: no tunable ${process.argv[i + 1]}`)
  TUNABLE[obj][key] = Number(v)
})
const days = Number(arg('days', 30)), style = arg('style', 'tamer')
const { places } = await islandPlaces()

if (arg('seeds')) {
  const runs = Array.from({ length: Number(arg('seeds')) }, (_, i) => journey({ seed: i + 1, days, style, places }))
  const mean = (f) => (runs.reduce((s, r) => s + f(r), 0) / runs.length).toFixed(1)
  const top = (r) => Math.max(0, ...r.creatures.map((c) => c.level))
  console.log(`${runs.length} ${style} playthroughs of ${days} days`)
  console.log(`  kept going to the end   ${runs.filter((r) => !r.stranded).length}/${runs.length} (the rest lost every creature, day ${runs.filter((r) => r.stranded).map((r) => r.stranded).join(', ') || '-'})`)
  const reached = (L) => { const d = runs.filter((r) => L in r.reached).map((r) => r.reached[L]); return d.length ? `${(d.reduce((s, x) => s + x, 0) / d.length).toFixed(0)} (${d.length}/${runs.length})` : '-' }
  console.log(`  first day at level 10/20/30/40  ${[10, 20, 30, 40].map(reached).join(' / ')}   encounters skipped, nobody fit ${mean((r) => r.skipped)}`)
  console.log(`  avoided / packs fought  ${mean((r) => r.avoided)} / ${mean((r) => r.packs)}   fights aiming to tame ${mean((r) => r.tameFights)}`)
  console.log(`  fights / won / fled     ${mean((r) => r.fights)} / ${mean((r) => r.won)} / ${mean((r) => r.fled)}   blackouts ${mean((r) => r.blackouts)}`)
  const ends = (k) => mean((r) => r.tameEnds[k])
  console.log(`  tame fights ended       tamed ${ends('tamed')}, it fled ${ends('wildFled')}, spent ${ends('spent')}, you fled ${ends('youFled')}, blackout ${ends('blackout')}, other ${ends('other')}`)
  console.log(`  tamed / tries           ${mean((r) => r.tamed)} / ${mean((r) => r.tameTries)}   slots ${mean((r) => r.slots)}`)
  console.log(`  creatures / top level   ${mean((r) => r.creatures.length)} / ${mean(top)}   forms held ${mean((r) => r.held.length)}`)
  console.log(`  evolved                 ${mean((r) => r.evolved.length)}   disobeyed ${mean((r) => r.disobeyed)}`)
  const dangerOn = (i) => (runs.reduce((s, r) => s + r.dangers[Math.min(i, r.dangers.length - 1)], 0) / runs.length).toFixed(2)
  console.log(`  danger on day 1/10/30/last ${dangerOn(0)} / ${dangerOn(9)} / ${dangerOn(29)} / ${dangerOn(days - 1)}`)
  console.log(`  eggs found/left/hatched ${mean((r) => r.eggs.found)} / ${mean((r) => r.eggs.left)} / ${mean((r) => r.eggs.hatched)}   swapped ${mean((r) => r.eggs.swapped)}`)
} else {
  const rep = journey({ seed: Number(arg('seed', 1)), days, style, places })
  for (const line of rep.log) console.log(line)
  const { log, ...rest } = rep
  console.log(JSON.stringify(rest))
}
