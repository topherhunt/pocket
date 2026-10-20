// Holds src/pocket/elements.js to the chart in bible §3 (design/pocket/03-elements.md), read from the markdown itself.
//
//   node scripts/check-pocket-elements.mjs

import { readFileSync } from 'node:fs'

import { ELEMENTS, RESISTS, STRONG, matchup } from '../src/pocket/elements.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const bible = readFileSync(new URL('../design/pocket/03-elements.md', import.meta.url), 'utf8')
const names = ELEMENTS.join('|')

const strengths = [...bible.matchAll(new RegExp(`^\\| (${names}) \\| (${names}) \\| [^|]+\\|$`, 'gm'))].map((m) => `${m[1]}>${m[2]}`)
const resists = [...bible.matchAll(new RegExp(`(${names}) resists (${names})`, 'g'))].map((m) => `${m[1]}<${m[2]}`)
const ours = (table, sep) => Object.entries(table).flatMap(([a, bs]) => bs.map((b) => `${a}${sep}${b}`))

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x))
check(strengths.length === 21, 'the bible lists 21 strengths', `${strengths.length}`)
check(sameSet(ours(STRONG, '>'), strengths), 'STRONG is exactly the bible strengths', ours(STRONG, '>').filter((s) => !strengths.includes(s)).join(' '))
check(resists.length === 6, 'the bible lists 6 resists', `${resists.length}`)
check(sameSet(ours(RESISTS, '<'), resists), 'RESISTS is exactly the bible resists', ours(RESISTS, '<').filter((s) => !resists.includes(s)).join(' '))

for (const e of ELEMENTS) {
  const n = STRONG[e].length
  check(n >= 2 && n <= 3, `${e} has two or three strengths`, `${n}`)
}

check(matchup('Fire', ['Flora']) === 2, 'Fire burns Flora: 2x')
check(matchup('Fire', ['Water']) === 0.5, 'Water resists Fire: 0.5x')
check(matchup('Fire', ['Flora', 'Frost']) === 4, 'a dual weak twice takes 4x')
check(matchup('Venom', ['Stone', 'Frost']) === 0.25, 'a dual resisting twice takes 0.25x')
check(matchup('Frost', ['Water', 'Fire']) === 1, 'strong and resisted cancel: 1x')
check(matchup('Sinew', ['Sinew']) === 1, 'a bear on a bear is neutral')
let threw = false
try { matchup('Storm', ['Fire']) } catch { threw = true }
check(threw, 'an element outside the nine throws')

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
