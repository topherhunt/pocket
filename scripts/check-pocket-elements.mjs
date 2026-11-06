// Holds src/pocket/elements.js to the chart in bible §3 (design/pocket/03-elements.md), read from the markdown itself.
//
//   node scripts/check-pocket-elements.mjs

import { readFileSync } from 'node:fs'

import { ELEMENTS, EXTREME, EXTREME_X, STRONG, STRONG_X, matchup } from '../src/pocket/elements.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const bible = readFileSync(new URL('../design/pocket/03-elements.md', import.meta.url), 'utf8')
const names = ELEMENTS.join('|')

const strengths = [...bible.matchAll(new RegExp(`^\\| (${names}) \\| (${names}) \\| [^|]+\\|$`, 'gm'))].map((m) => `${m[1]}>${m[2]}`)
const extremes = [...bible.matchAll(new RegExp(`(${names}) on (${names})`, 'g'))].map((m) => `${m[1]}>${m[2]}`)
const ours = (table, sep) => Object.entries(table).flatMap(([a, bs]) => bs.map((b) => `${a}${sep}${b}`))

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x))
check(strengths.length === 21, 'the bible lists 21 strengths', `${strengths.length}`)
check(sameSet(ours(STRONG, '>'), strengths), 'STRONG is exactly the bible strengths', ours(STRONG, '>').filter((s) => !strengths.includes(s)).join(' '))
check(sameSet(ours(EXTREME, '>'), extremes), 'EXTREME is exactly the bible extreme pairs', extremes.join(' '))
check(ours(EXTREME, '>').every((p) => ours(STRONG, '>').includes(p)), 'every extreme pair is a strength')
check(ours(STRONG, '>').every((p) => !ours(STRONG, '>').includes(p.split('>').reverse().join('>'))), 'no pair is strong both ways, so strength and resistance never clash')

for (const e of ELEMENTS) {
  const n = STRONG[e].length, weak = ELEMENTS.filter((a) => STRONG[a].includes(e)).length
  check(e === 'Sinew' ? n === 1 : n >= 2 && n <= 3, `${e} has ${e === 'Sinew' ? 'only Frost' : 'two or three strengths'}`, `${n}`)
  check(weak >= 2 && weak <= 3, `${e} has two or three weaknesses`, `${weak}`)
}

check(STRONG_X === 3 && EXTREME_X === 5, 'pairs hit x3, extreme pairs x5')
check(matchup('Fire', ['Flora']) === 3, 'Fire burns Flora: x3')
check(matchup('Fire', ['Frost']) === 5, 'Fire melts Frost: x5')
check(Math.abs(matchup('Flora', ['Fire']) - 1 / 3) < 1e-9, 'what Fire is strong against, it resists: a third')
check(Math.abs(matchup('Fire', ['Water']) - 1 / 5) < 1e-9, 'Water takes a fifth from Fire, the extreme pair seen from the other side')
check(matchup('Fire', ['Flora', 'Frost']) === 5, 'a dual weak twice takes only its worse weakness')
check(Math.abs(matchup('Fire', ['Water', 'Stone']) - 1 / 5) < 1e-9, 'a dual resisting twice takes only its better resistance')
check(matchup('Fire', ['Flora', 'Fire']) === 3, 'a dual weak one way and neutral the other takes the weakness')
check(Math.abs(matchup('Frost', ['Water', 'Fire']) - 3 / 5) < 1e-9, 'a weakness and a resistance multiply: x3 and a fifth')
check(matchup('Sinew', ['Sinew']) === 1, 'a bear on a bear is neutral')
let threw = false
try { matchup('Storm', ['Fire']) } catch { threw = true }
check(threw, 'an element outside the nine throws')

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
