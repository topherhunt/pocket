// What one level and one tier are worth (design/pocket/systems/progression.md): mirrored duels through the real rules on neutral-element matchups, each from both seats, so equal level must read 50% and +d plus -d must read 100%.
import { LEVEL_GAP, startFight } from '../src/pocket/combat.js'
import { playOut } from '../src/pocket/sim/policy.js'
import { FORMS, fighter } from '../src/pocket/stats.js'
import { STRONG } from '../src/pocket/elements.js'

let failed = 0
const check = (ok, what, detail = '') => {
  if (!ok) failed++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail === '' ? '' : ` (${detail})`}`)
}

const SEEDS = 80
const pool = (t) => Object.keys(FORMS).filter((f) => FORMS[f].tier === t)
const edge = (a, b) => FORMS[a].elements.some((x) => FORMS[b].elements.some((y) => STRONG[x].includes(y)))
// The level rules are ruled for neutral elements: an element edge is worth several levels on its own.
const neutral = (ta, tb) => pool(ta).flatMap((a) => pool(tb).filter((b) => !edge(a, b) && !edge(b, a)).map((b) => [a, b]))
function duel(s, fa, la, fb, lb) {
  const a = fighter('a', fa, la, { respect: 70 }), b = fighter('b', fb, lb, { respect: 70 })
  const fight = startFight({ seed: s, kind: 'challenge', players: [{ id: 'p', side: 'A', stance: 'ruthless', freeSlot: false, six: [a], out: ['a'] }, { id: 'q', side: 'B', stance: 'ruthless', freeSlot: false, six: [b], out: ['b'] }] })
  playOut(fight, new Map([['p', 'ruthless'], ['q', 'ruthless']]))
  return fight.winner
}
// The chance a `ta` at L + gap beats a `tb` at L.
function rate(gap, ta, tb, L) {
  const pairs = neutral(ta, tb)
  let won = 0, of = 0
  for (let s = 1; s <= SEEDS; s++) {
    const [fa, fb] = pairs[(s * 7) % pairs.length]
    if (duel(s, fa, L + gap, fb, L) === 'A') won++
    if (duel(s + 9000, fb, L, fa, L + gap) === 'B') won++
    of += 2
  }
  return won / of
}
const even = (ta, tb, L) => {
  let lo = 0, hi = 30
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (rate(m, ta, tb, L) < 0.5) lo = m
    else hi = m
  }
  return hi
}
const pc = (x) => `${Math.round(100 * x)}%`

console.log('a level means the same at every stage')
check(LEVEL_GAP.per === 1.12, 'a level of gap is worth 1.12 in damage, each way', LEVEL_GAP.per)
for (const L of [15, 30, 50]) {
  const at = rate(0, 'S', 'S', L), up = rate(3, 'S', 'S', L), down = rate(-3, 'S', 'S', L)
  check(Math.abs(at - 0.5) < 0.04, `equal levels read about even at L${L}`, pc(at))
  check(Math.abs(up + down - 1) < 0.04, `+3 and -3 sum to about 100% at L${L}`, `${pc(up)} ${pc(down)}`)
  check(up >= 0.82, `three levels up wins most fights at L${L}`, pc(up))
}

console.log('a tier is worth about seven or eight levels')
const hf = even('H', 'F', 40), fa = even('F', 'A', 40), ha = even('H', 'A', 40)
check(hf >= 6 && hf <= 10, 'a hatchling needs about 8 levels on a formidable', hf)
check(fa >= 5 && fa <= 9, 'a formidable needs about 7 levels on an apex', fa)
check(ha >= 12 && ha <= 18, 'a hatchling needs about 15 levels on an apex', ha)

console.log(failed === 0 ? 'level gap OK' : `level gap: ${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
