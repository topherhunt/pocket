// The ruling "Tier beats level; a party of low tiers plateaus" (design/pocket/00-requirements.md) on the real combat rules: one-on-one duels between every neutral pairing of two tiers, the scorer playing both sides. The bot's own hours are check-game-bot's.
//
//   node scripts/check-game-pacing.mjs

import { FORMS } from '../src/pocket/stats.js'
import { duel, neutral } from '../src/pocket/sim/duel.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }

const forms = (tier) => Object.keys(FORMS).filter((f) => FORMS[f].tier === tier)

/** How often tier `ta` at level `la` beats tier `tb` at level `lb`, over neutral pairings. */
function rate(ta, la, tb, lb) {
  let won = 0, n = 0
  for (const [i, a] of forms(ta).entries()) for (const [j, b] of forms(tb).entries()) {
    if (j % 3 !== 0 || !neutral(a, b)) continue
    won += duel(a, b, i * 7 + j, la, lb); n++
  }
  if (n === 0) throw new Error(`check-game-pacing: no neutral pairing of ${ta} and ${tb}`)
  return won / n
}

const claim = (ta, la, tb, lb, ok, what) => {
  const r = rate(ta, la, tb, lb)
  check(ok(r), what, `${ta} L${la} beats ${tb} L${lb} ${(r * 100).toFixed(0)}% of the time`)
}

claim('H', 40, 'S', 20, (r) => r >= 0.8, 'early on, a hatchling far over a tier S foe still wins: the plateau is not a wall at the start')
claim('H', 60, 'F', 50, (r) => r <= 0.05, 'a hatchling ten levels over a tier F foe loses')
claim('H', 80, 'F', 50, (r) => r <= 0.15, 'a hatchling thirty levels over a tier F foe still loses')
claim('H', 100, 'A', 60, (r) => r <= 0.05, 'a hatchling at the level cap loses to a tier A foe forty levels under it')
claim('F', 50, 'F', 50, (r) => r >= 0.4 && r <= 0.65, 'even tier and level is about even')
claim('F', 40, 'F', 50, (r) => r <= 0.2, 'within a tier, level still decides')
claim('S', 60, 'F', 50, (r) => r >= 0.4, 'one tier down, ten levels up is a fair fight: a higher tier trained up closes the gap')

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
