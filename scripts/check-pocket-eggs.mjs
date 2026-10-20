// Holds src/pocket/eggs.js to design/pocket/systems/eggs.md.
//
//   node scripts/check-pocket-eggs.mjs

import { readFileSync } from 'node:fs'

import { HATCH_DAYS, KEEPERS, LENGTH_CM, SPOTS, caretaker, leaveEgg } from '../src/pocket/eggs.js'
import { START } from '../src/pocket/respect.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => {
  try { fn() } catch { return true }
  return false
}

const doc = readFileSync(new URL('../design/pocket/systems/eggs.md', import.meta.url), 'utf8')
const rows = [...doc.matchAll(/^\| (\w+) \| ([\d-]+) \| ([\d.]+) \| ([\d.]+) \| ([\d.]+) \| (yes|no) \|$/gm)]
check(rows.length === Object.keys(KEEPERS).length, 'the doc\'s keeper table has every keeper kind', `${rows.length}`)
for (const [, kind, fee, swap, keep, fail, reads] of rows) {
  const k = KEEPERS[kind]
  const [lo, hi = lo] = fee.split('-').map(Number)
  check(k && k.fee[0] === lo && k.fee[1] === hi && k.swap === +swap && k.keep === +keep && k.fail === +fail && k.reads === (reads === 'yes'), `${kind} matches the doc`)
}
const days = Object.entries(HATCH_DAYS).map(([t, d]) => `${t}${d}`).join()
check(days === 'H1,C2,S3,F4,A7' && doc.includes('hatchling 1 in-game day, common 2, seasoned 3, formidable 4, apex 7'), 'hatch time by tier matches the doc', days)
const spots = [...doc.matchAll(/^\| ([a-z]+) \| ([^|]+) \|$/gm)]
check(spots.length === Object.keys(SPOTS).length && spots.every(([, c, kind]) => SPOTS[c] === kind.trim()), 'the spot colours match the doc', `${spots.length}`)
check(doc.includes(`hatchling ${LENGTH_CM.H} cm, common ${LENGTH_CM.C}, seasoned ${LENGTH_CM.S}, formidable ${LENGTH_CM.F}, apex ${LENGTH_CM.A}`), 'egg length by tier matches the doc')
check(START.hatchling === 50 && doc.includes('50 Respect'), 'a hatchling comes to you at 50 Respect')

// Outcome rates over many caretakers and eggs.
const rates = (kind, trust) => {
  const n = { hatched: 0, swapped: 0, kept: 0, failed: 0 }
  for (let c = 0; c < 200; c++) {
    const keeper = caretaker(kind, c * 7919 + 1)
    for (let e = 0; e < 50; e++) n[leaveEgg(keeper, trust, e * 104729 + 3)]++
  }
  for (const o in n) n[o] /= 10000
  return n
}
const near = (a, b) => Math.abs(a - b) < 0.02
for (const kind in KEEPERS) {
  const k = KEEPERS[kind]
  const r = rates(kind, 50)
  check(near(r.swapped, k.swap) && near(r.kept, k.keep) && near(r.failed, k.fail), `${kind} at 50 trust swaps, keeps and fails at its kind's rates`, `${r.swapped.toFixed(3)} ${r.kept.toFixed(3)} ${r.failed.toFixed(3)}`)
  const t = rates(kind, 100)
  check(t.swapped === 0 && t.kept === 0 && near(t.failed, k.fail), `${kind} at 100 trust never cheats you, and fails just as often`)
}
const low = rates('breeder', 0)
check(near(low.swapped, 0.6), 'a breeder at 0 trust swaps twice as often', low.swapped.toFixed(3))

const vary = Array.from({ length: 500 }, (_, i) => caretaker('villager', i).keep / KEEPERS.villager.keep)
check(Math.min(...vary) >= 0.5 && Math.max(...vary) < 1.5 && Math.max(...vary) - Math.min(...vary) > 0.9, 'individual caretakers vary from 0.5x to 1.5x their kind\'s risk')
const fees = Array.from({ length: 500 }, (_, i) => caretaker('alchemist', i).fee)
check(Math.min(...fees) === 15 && Math.max(...fees) === 30 && fees.every(Number.isInteger), 'an alchemist asks 15-30 coin')
check(caretaker('villager', 9).fee === 0, 'a villager asks nothing')

const keeper = caretaker('leafkin', 77)
check(leaveEgg(keeper, 40, 5) === leaveEgg(keeper, 40, 5), 'the outcome is fixed by the caretaker and the egg')
check(throws(() => caretaker('dragon', 1)) && throws(() => leaveEgg(keeper, 101, 1)) && throws(() => leaveEgg(keeper, 50, -1)), 'an unknown keeper, trust past 100 or a bad seed throws')

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
