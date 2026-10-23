// Gate for the creature sound set (tools/sfx/, public/sounds/creatures/).
//
//   node scripts/check-creature-sfx.mjs
//
// Every roster form has a hero clip in index.json that exists and is non-empty, every
// shared clip the index names exists, and the folder stays under 6 MB.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = resolve(ROOT, 'public')
const DIR = resolve(PUBLIC, 'sounds/creatures')
const MAX_BYTES = 6 * 1024 * 1024

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// Stage names in the roster's Stages column, lowercased: the creature ids.
const roster = []
for (const line of readFileSync(resolve(ROOT, 'design/pocket/creatures/roster.md'), 'utf8').split('\n')) {
  if (!line.startsWith('| ') || line.startsWith('| Family') || line.startsWith('|---')) continue
  const stages = line.slice(2, -2).split(' | ')[1]
  for (const s of stages.split(' → ')) roster.push(s.match(/^(\w+)/)[1].toLowerCase())
}

const indexPath = resolve(DIR, 'index.json')
if (!existsSync(indexPath)) {
  console.log(' FAIL  public/sounds/creatures/index.json missing; run tools/sfx/generate.mjs then tools/sfx/postprocess.mjs')
  process.exit(1)
}
const index = JSON.parse(readFileSync(indexPath, 'utf8'))
const nonEmpty = (rel) => {
  const path = resolve(PUBLIC, rel)
  return existsSync(path) && statSync(path).size > 0
}

check(roster.length === 150, 'roster has 150 forms', String(roster.length))
const unindexed = roster.filter((id) => !index[id])
check(unindexed.length === 0, 'every roster creature is in index.json', unindexed.join(' '))
const noHero = roster.filter((id) => index[id] && !nonEmpty(index[id].hero))
check(noHero.length === 0, 'every roster creature has a non-empty hero clip', noHero.join(' '))

const sharedRefs = new Set(Object.values(index).flatMap((entry) => entry.shared))
const badShared = [...sharedRefs].filter((rel) => !nonEmpty(rel))
check(badShared.length === 0, 'every shared clip the index names exists and is non-empty', badShared.join(' '))

const total = readdirSync(DIR).reduce((sum, f) => sum + statSync(resolve(DIR, f)).size, 0)
check(total < MAX_BYTES, 'public/sounds/creatures is under 6 MB', `${(total / 1e6).toFixed(2)} MB`)

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED')
if (failures) process.exit(1)
