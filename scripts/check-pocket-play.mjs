// Holds the playtest sim (design/pocket/systems/playtest-sim.md) to the roster and the rules, and plays the
// combat-taming brief's Done-when headless: encounter, battle, taming or fleeing, Respect changing, an egg hatched.
//
//   node scripts/check-pocket-play.mjs     (journeys walk the baked island: npm run bake:v3)

import { readFileSync } from 'node:fs'

import { startFight } from '../src/pocket/combat.js'
import { HATCH_DAYS, caretaker, leaveEgg } from '../src/pocket/eggs.js'
import { DETECT_M, PACK_MAX, chases, escaped, packFor } from '../src/pocket/encounter.js'
import { ELEMENTS } from '../src/pocket/elements.js'
import { KINDS } from '../src/pocket/evolution.js'
import { START } from '../src/pocket/respect.js'
import { FORMS, MOVES, fighter } from '../src/pocket/sim/forest.js'
import { journey } from '../src/pocket/sim/journey.js'
import { playOut } from '../src/pocket/sim/policy.js'
import { islandPlaces } from './lib/island-places.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const doc = (p) => readFileSync(new URL(`../design/pocket/${p}`, import.meta.url), 'utf8')

// --- forest.js against the roster's Forest table
const roster = doc('creatures/roster.md')
const forest = roster.slice(roster.indexOf('## Forest'), roster.indexOf('\n## ', roster.indexOf('## Forest') + 1))
const rows = [...forest.matchAll(/^\| (\w+) \| ([^|]+) \|(?:[^|]*\|){4} ([^|]+) \|$/gm)].filter((m) => m[1] !== 'Family')
const stages = new Map()
for (const [, family, chain, egg] of rows) {
  for (const [, form, tier, els] of chain.matchAll(/(\w+) \((\w), ([\w/]+)\)/g)) stages.set(form, { family, tier, elements: els.split('/'), egg: egg.trim() === 'live young' ? null : egg.split(';')[0].trim() })
}
for (const [form, R] of stages) {
  const F = FORMS[form]
  if (R.tier === 'A') { check(!F, `${form} (apex) stays out of the forest sim`); continue }
  check(F && F.family === R.family && F.tier === R.tier && F.elements.join('/') === R.elements.join('/') && F.egg === R.egg, `${form} matches the roster`, F ? `${F.family} ${F.tier} ${F.elements.join('/')} ${F.egg}` : 'missing')
}
check(Object.keys(FORMS).every((f) => stages.has(f)), 'every sim form is on the roster', Object.keys(FORMS).filter((f) => !stages.has(f)).join() || '')

// --- moves
for (const F of Object.values(FORMS)) {
  const ok = F.moves.every((n) => MOVES[n] && ELEMENTS.includes(MOVES[n].element))
  check(ok && F.moves.some((n) => MOVES[n].cost === 0), `${F.form}'s moves exist, with a free one`, F.moves.join(', '))
}

// --- evolution against evolution.md's forest table
const evo = [...doc('systems/evolution.md').matchAll(/^\| (\w+) \| (\w+) \| \d+ \| (\w+):/gm)]
const KIND = { Weather: 'time' }
for (const [, from, into, kind] of evo) {
  const F = FORMS[from]
  const by = KIND[kind] || kind.toLowerCase()
  check(F && F.into === into && F.by === by && KINDS.includes(by), `${from} -> ${into} by ${by}`, F ? `${F.into} by ${F.by}` : 'missing')
}
check(Object.values(FORMS).filter((F) => F.into).length === evo.length, 'every sim evolution is in the doc', `${evo.length}`)

// --- encounter: a pack joins, and who chases
const you = { x: 0, z: 0 }
const near = [{ id: 'a', family: 'Greymane', x: 5, z: 0 }, { id: 'b', family: 'Greymane', x: 15, z: 0 }, { id: 'c', family: 'Greymane', x: 10, z: 0 }, { id: 'd', family: 'Bowerstag', x: 2, z: 0 }, { id: 'e', family: 'Greymane', x: DETECT_M + 1, z: 0 }]
const pack = packFor({ id: 'lead', family: 'Greymane', x: 0, z: 0 }, near, you)
check(pack.map((c) => c.id).join() === 'lead,a,c' && pack.length === PACK_MAX, 'the nearest kin in range join, up to the pack cap', pack.map((c) => c.id).join())
check(chases({ temperament: 'fierce', hp: 10, maxHp: 10, groundSpeed: 6 }, 5) && !chases({ temperament: 'cautious', hp: 10, maxHp: 10, groundSpeed: 6 }, 5) && !chases({ temperament: 'fierce', hp: 4, maxHp: 10, groundSpeed: 6 }, 5), 'only a faster, unhurt, uncautious creature chases')
check(escaped({ family: 'Bowerstag', fromFight: 41, unseenS: 0 }) && !escaped({ family: 'Greymane', fromFight: 41, unseenS: 0 }) && escaped({ family: 'Greymane', fromFight: 0, unseenS: 5 }), 'leashes and line of sight end a chase')

// --- Done when: a forest fight played end to end
const six = (level, n) => ['Bristlet', 'Sproutfawn', 'Greypup'].slice(0, n).map((form, i) => fighter(`m${i}`, form, level, { respect: 60 }))
const fightOf = (seed, wild, mine, freeSlot = true) => startFight({ seed, players: [{ id: 'you', side: 'A', stance: 'noble', freeSlot, six: mine, out: [mine[0].id] }], wild })
let tamed = null
for (let seed = 1; seed <= 200 && !tamed; seed++) {
  const f = fightOf(seed, [fighter('w0', 'Puffcap', 10)], six(15, 3))
  playOut(f, new Map([['you', 'tame']]))
  if ([...f.creatures.values()].some((c) => c.gone === 'tamed')) tamed = f
}
check(tamed, 'a tamer wears down and tames a lone Puffcap within 200 seeds')
if (tamed) {
  const R = tamed.wildRespect.get('w0').get('you')
  check(R > START.wild, 'its Respect for you rose from the wild start before it came', `${START.wild} -> ${R}`)
  check(tamed.log.some((e) => e.type === 'tamed') && tamed.over, 'the fight ends on the tame')
}
const fled = fightOf(7, ['w0', 'w1', 'w2'].map((id) => fighter(id, 'Greypup', 20)), six(5, 1), false)
playOut(fled, new Map([['you', 'ruthless']]))
check(fled.players.get('you').fled || fled.players.get('you').hp === 0, 'a lone level-5 creature runs from a pack of three, or the player blacks out', fled.log.at(-1).type)

let egg = null
for (let s = 1; s <= 50 && !egg; s++) if (leaveEgg(caretaker('villager', s), 50, s * 7) === 'hatched') egg = s
check(egg && HATCH_DAYS[FORMS.Puffcap.tier] === 1, 'an egg left with a villager hatches', `seed ${egg}`)

// --- the policy ends every fight
let ended = 0, threw = ''
const forms = Object.keys(FORMS)
for (let i = 0; i < 400; i++) {
  const lv = 10 + (i % 40), n = 1 + (i % 3), intent = ['tame', 'noble', 'ruthless'][i % 3]
  const mine = Array.from({ length: n }, (_, k) => fighter(`m${k}`, forms[(i + k * 7) % forms.length], lv + (i % 11) - 5, { respect: (i * 13) % 101 }))
  const wild = Array.from({ length: 1 + (i % 2) }, (_, k) => fighter(`w${k}`, forms[(i * 3 + k) % forms.length], lv))
  try { playOut(fightOf(i + 1, wild, mine, intent === 'tame'), new Map([['you', intent]])); ended++ } catch (e) { threw ||= `fight ${i}: ${e.message}` }
}
check(ended === 400, 'the policy ends 400 mixed fights', threw)

// --- journeys on the island keep their invariants
const { places } = await islandPlaces()
for (const style of ['tamer', 'noble', 'ruthless']) {
  const bad = []
  for (let seed = 1; seed <= 8; seed++) {
    const r = journey({ seed, days: 30, style, places })
    const e = r.eggs
    if (r.creatures.some((c) => c.respect < 0 || c.respect > 100)) bad.push(`${seed}: Respect out of range`)
    if (r.creatures.length > r.slots) bad.push(`${seed}: ${r.creatures.length} creatures in ${r.slots} slots`)
    if (e.hatched + e.swapped + e.kept + e.failed > e.left || e.left > e.found) bad.push(`${seed}: egg counts`)
    if (r.won + r.fled + r.blackouts > r.fights || r.tamed > r.tameTries) bad.push(`${seed}: fight counts`)
    if (style === 'ruthless' && r.tameTries > 0) bad.push(`${seed}: a ruthless player tried to tame`)
    if (JSON.stringify(journey({ seed, days: 30, style, places }).creatures) !== JSON.stringify(r.creatures)) bad.push(`${seed}: not deterministic`)
  }
  check(bad.length === 0, `8 ${style} journeys of 30 days keep their invariants`, bad.join('; '))
}

console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
