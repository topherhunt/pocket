// Holds the wildlife stream (design/pocket/workstreams/wildlife.md) to its docs: habitat.js against
// design/pocket/wildlife/habitats.md and the roster.
//
//   node scripts/check-wild-creatures.mjs

import { readFileSync } from 'node:fs'

import { ALL_DAY, GROUNDS, HABITATS, HOURS, REACTIONS, SURFACE, reactionOf } from '../src/pocket/habitat.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const doc = (p) => readFileSync(new URL(`../design/pocket/${p}`, import.meta.url), 'utf8')

// --- the roster: every family's forms by section
const roster = doc('creatures/roster.md')
const families = new Map()
for (const section of roster.split(/^## /m).slice(1)) {
  const biome = section.slice(0, section.indexOf('\n')).trim()
  for (const [, family, chain] of section.matchAll(/^\| (\w+) \| ([^|]+) \|/gm)) {
    if (family === 'Family') continue
    families.set(family, { biome, forms: [...chain.matchAll(/(\w+) \((\w), /g)].map((m) => m[1]) })
  }
}
check(families.size > 80, 'the roster parses', `${families.size} families`)

// --- habitat.js on its own terms and against the roster
for (const [family, H] of Object.entries(HABITATS)) {
  const R = families.get(family)
  check(!!R, `${family} is on the roster`)
  if (!R) continue
  const bad = [
    ...H.biomes.filter((b) => !SURFACE.includes(b)).map((b) => `biome ${b}`),
    ...H.ground.filter((g) => !(g in GROUNDS)).map((g) => `ground ${g}`),
    ...H.hours.filter((h) => !(h in HOURS)).map((h) => `hour ${h}`),
  ]
  if (!(Number.isInteger(H.group[0]) && H.group[0] >= 1 && H.group[1] >= H.group[0])) bad.push(`group ${H.group}`)
  if (H.led && !R.forms.includes(H.led)) bad.push(`leader ${H.led}`)
  if (typeof H.reacts === 'object') {
    const keys = Object.keys(H.reacts)
    if (keys.join() !== R.forms.join()) bad.push(`reacts names ${keys.join('/')} for ${R.forms.join('/')}`)
  }
  for (const form of R.forms) if (!REACTIONS.includes(reactionOf(family, form))) bad.push(`${form} reacts ${reactionOf(family, form)}`)
  check(bad.length === 0, `${family}'s habitat is well formed`, bad.join(', '))
  if (R.biome !== 'Waters') check(H.biomes.includes(R.biome.toLowerCase()), `${family} lives in its roster biome`, `${R.biome} vs ${H.biomes.join()}`)
}
const forest = [...families].filter(([, R]) => R.biome === 'Forest' || R.biome === 'Waters').map(([f]) => f)
const missing = forest.filter((f) => !HABITATS[f])
check(missing.length === 0, 'every forest and Waters family has a habitat', missing.join(', '))
const unused = Object.keys(GROUNDS).filter((g) => !Object.values(HABITATS).some((H) => H.ground.includes(g)))
check(unused.length === 0, 'every ground is somebody\'s', unused.join(', '))

// --- hours tile the day
const covered = new Array(24).fill(0)
for (const [a, b] of Object.values(HOURS)) for (let h = a; h !== b; h = (h + 1) % 24) covered[h]++
check(covered.every((n) => n === 1) && ALL_DAY.join() === Object.keys(HOURS).join(), 'the hours cover the day once', covered.join(''))

// --- habitats.md's table against the data
const table = doc('wildlife/habitats.md')
const rows = [...table.matchAll(/^\| (\w+) \| ([^|]+) \| ([^|]+) \| ([\d-]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].filter((m) => m[1] !== 'Family')
const list = (s) => s.split(',').map((x) => x.trim())
for (const [, family, biomes, ground, group, led, hours, reacts] of rows) {
  const H = HABITATS[family]
  if (!H) { check(false, `${family} in habitats.md has data`); continue }
  const docBiomes = biomes.trim() === 'surface' ? SURFACE : list(biomes)
  const docHours = hours.trim() === 'all' ? ALL_DAY : list(hours)
  const [lo, hi = lo] = group.split('-').map(Number)
  const docReacts = reacts.includes(' ') ? Object.fromEntries(list(reacts).map((r) => r.split(' '))) : reacts.trim()
  const same = docBiomes.join() === H.biomes.join() && list(ground).join() === H.ground.join() && lo === H.group[0] && hi === H.group[1] &&
    (led.trim() === '--' ? !H.led : led.trim() === H.led) && docHours.join() === H.hours.join() && JSON.stringify(docReacts) === JSON.stringify(H.reacts)
  check(same, `${family}'s row matches habitat.js`)
}
check(rows.length === Object.keys(HABITATS).length, 'every habitat has a row', `${rows.length} rows, ${Object.keys(HABITATS).length} habitats`)

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
