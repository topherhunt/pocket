// Holds src/pocket/respect.js to design/pocket/systems/respect.md and to the taming points TASKS fixes.
//
//   node scripts/check-pocket-respect.mjs

import { FOLD, OBEY, START, WILD, afterFold, bound, obeyChance, tameChance } from '../src/pocket/respect.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const near = (a, b) => Math.abs(a - b) < 1e-9

// HP 51 of 101 is exactly half health on the (hp - 1) / (maxHp - 1) reading.
check(near(tameChance(50, 51, 101), 0), 'TASKS: 50 Respect at half health never joins')
check(near(tameChance(100, 1, 101), 0.95), 'Topher: even 100 Respect at 1 HP refuses one time in twenty, since it has its own will')
check(near(tameChance(100, 51, 101), 0), 'both gates: full Respect at half health never joins')
check(near(tameChance(90, 11, 101), 0.95), 'Topher: 90 Respect under 10% health is 95%', `${tameChance(90, 11, 101)}`)
check(near(tameChance(70, 31, 101), 0.95 * 0.25), '70 Respect at 30% health is about 24%', `${tameChance(70, 31, 101)}`)
check(near(tameChance(40, 1, 101), 0), 'under 50 Respect never joins, however worn down')
check(near(tameChance(75, 1, 101, 25), 0), 'a strider (wildness 25) at 75 Respect has no chance yet')
check(near(tameChance(100, 1, 101, 25), 0.95 * 0.625), 'a strider at 100 Respect and 1 HP is about 59%')
let threw = false
try { tameChance(80, 0, 100) } catch { threw = true }
check(threw, 'taming a spent creature throws: it has already fled')

const noble10 = START.wild + 10 * WILD.noble
check(noble10 === 70, 'ten noble rounds take a wild creature from 20 to 70', `${noble10}`)
check(START.wild + 20 * WILD.ruthless < 50 && bound(START.wild + 20 * WILD.ruthless) === 0, 'ruthless all the way bottoms out at 0')

check(near(obeyChance(START.starter), 0.68), 'the starter at 10 obeys 68% of the time', `${obeyChance(START.starter)}`)
check(obeyChance(0) === OBEY.base && OBEY.base >= 0.5, 'at 0 Respect it still obeys 60% of the time: a creature sometimes disobeys, never always', `${obeyChance(0)}`)
check(Array.from({ length: 101 }, (_, r) => obeyChance(r)).every((p, r, a) => p >= OBEY.base && p <= 1 && (r === 0 || p >= a[r - 1])), 'obedience never falls below the floor and never falls as Respect rises')
check(obeyChance(OBEY.certainAt) === 1 && obeyChance(100) === 1, 'obedience is certain from 50 up')

check(afterFold(80, 10) === 70, 'ten days sealed costs 10')
check(afterFold(80, 1000) === FOLD.floor, 'the Fold never takes it below 25')
check(afterFold(10, 30) === 10, 'the Fold never raises one already under the floor')

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
