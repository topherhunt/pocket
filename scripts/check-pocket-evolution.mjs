// Holds src/pocket/evolution.js to design/pocket/systems/evolution.md, and its forest table to the roster's tiers.
//
//   node scripts/check-pocket-evolution.mjs

import { readFileSync } from 'node:fs'

import { KINDS, TIERS, evolveLevel, evolvesNow } from '../src/pocket/evolution.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => {
  try { fn() } catch { return true }
  return false
}

check(evolveLevel('C') === 16 && evolveLevel('S') === 36 && evolveLevel('F') === 56, 'stages evolve into common, seasoned and formidable at 16, 36 and 56')
check(throws(() => evolveLevel('A')) && throws(() => evolveLevel('H')), 'nothing evolves into an apex by level, or into a hatchling')
const order = Object.values(TIERS)
check(order.every((t, i) => i === 0 || (t.levels[0] < order[i - 1].levels[1] && t.wild[0] === t.levels[0])), 'each band overlaps the one below, and wild ones start at its foot')

const ready = { level: 40, into: 'S', out: true, fighting: false, condition: true }
check(evolvesNow(ready), 'at level, out, between fights, condition holding: it evolves')
check(!evolvesNow({ ...ready, out: false }), 'sealed in the Fold, it never evolves')
check(!evolvesNow({ ...ready, fighting: true }), 'never mid-fight')
check(!evolvesNow({ ...ready, condition: false }), 'never without its condition')
check(!evolvesNow({ ...ready, level: 35 }), 'never below its level')

// Every forest row's level must match the tier its target form has in the roster, and its kind must be one of the five.
const doc = readFileSync(new URL('../design/pocket/systems/evolution.md', import.meta.url), 'utf8')
const roster = readFileSync(new URL('../design/pocket/creatures/roster.md', import.meta.url), 'utf8')
const tierOf = new Map([...roster.matchAll(/([A-Z][a-z]+) \(([HCSFA]), /g)].map((m) => [m[1], m[2]]))
const forest = doc.slice(doc.indexOf('## Forest conditions'))
const rows = [...forest.matchAll(/^\| ([A-Z][a-z]+) \| ([A-Z][a-z]+) \| (\d+) \| ([A-Za-z]+):/gm)]
check(rows.length === 9, 'the forest table has nine evolutions', `${rows.length}`)
for (const [, from, into, level, kind] of rows) {
  const tier = tierOf.get(into)
  check(tier && evolveLevel(tier) === Number(level), `${from} -> ${into} at ${level} matches ${into}'s tier`, `${tier}`)
  check(KINDS.includes(kind.toLowerCase().replace('weather', 'time')), `${from}'s condition kind is one of the five`, kind)
  check(roster.includes(`${from} (`) && roster.includes(`→ ${into} (`), `${from} -> ${into} is a stage pair in the roster`)
}

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
