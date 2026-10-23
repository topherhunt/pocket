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
import { START_RING } from '../src/pocket/danger.js'
import { STARTERS, STARTER_LEVEL } from '../src/v2/fight/party.js'
import { FORMS, MOVES, fighter } from '../src/pocket/stats.js'
import { journey } from '../src/pocket/sim/journey.js'
import { playOut } from '../src/pocket/sim/policy.js'
import { islandPlaces } from './lib/island-places.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const doc = (p) => readFileSync(new URL(`../design/pocket/${p}`, import.meta.url), 'utf8')

// --- stats.js against the roster's tables
const roster = doc('creatures/roster.md')
const rows = [...roster.matchAll(/^\| (\w+) \| ([^|]+) \|(?:[^|]*\|){4} ([^|]+) \|$/gm)].filter((m) => m[1] !== 'Family')
const stages = new Map()
for (const [, family, chain, egg] of rows) {
  for (const [, form, tier, els] of chain.matchAll(/(\w+) \((\w), ([\w/]+)\)/g)) stages.set(form, { family, tier, elements: els.split('/'), egg: egg.trim() === 'live young' ? null : egg.split(';')[0].trim() })
}
for (const [form, R] of stages) {
  const F = FORMS[form]
  check(F && F.family === R.family && F.tier === R.tier && F.elements.join('/') === R.elements.join('/') && F.egg === R.egg, `${form} matches the roster`, F ? `${F.family} ${F.tier} ${F.elements.join('/')} ${F.egg}` : 'missing')
}
check(Object.keys(FORMS).every((f) => stages.has(f)) && stages.size === Object.keys(FORMS).length, 'every sim form is on the roster, and every roster form in the sim', Object.keys(FORMS).filter((f) => !stages.has(f)).join() || '')

// --- moves
for (const F of Object.values(FORMS)) {
  const ok = F.moves.every((n) => MOVES[n] && ELEMENTS.includes(MOVES[n].element))
  check(ok && F.moves.some((n) => MOVES[n].cost === 0), `${F.form}'s moves exist, with a free one`, F.moves.join(', '))
}

// --- the forest's evolutions against evolution.md's table
const evo = [...doc('systems/evolution.md').matchAll(/^\| (\w+) \| (\w+) \| \d+ \| (\w+):/gm)]
const KIND = { Weather: 'time' }
for (const [, from, into, kind] of evo) {
  const F = FORMS[from]
  const by = KIND[kind] || kind.toLowerCase()
  check(F && F.into === into && F.by === by && KINDS.includes(by), `${from} -> ${into} by ${by}`, F ? `${F.into} by ${F.by}` : 'missing')
}
check(Object.values(FORMS).filter((F) => F.into && F.biome === 'forest').length === evo.length, 'every forest evolution is in the doc', `${evo.length}`)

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
for (const style of ['tamer', 'noble', 'ruthless', 'reckless']) {
  const bad = []
  for (let seed = 1; seed <= 8; seed++) {
    const r = journey({ seed, days: 30, style, places })
    const e = r.eggs
    if (r.creatures.some((c) => c.respect < 0 || c.respect > 100)) bad.push(`${seed}: Respect out of range`)
    if (r.creatures.length > r.slots) bad.push(`${seed}: ${r.creatures.length} creatures in ${r.slots} slots`)
    if (e.hatched + e.swapped + e.kept + e.failed > e.left || e.left > e.found) bad.push(`${seed}: egg counts`)
    if (r.won + r.fled + r.blackouts > r.fights || r.tamed > r.tameTries) bad.push(`${seed}: fight counts`)
    if ((style === 'ruthless' || style === 'reckless') && r.tameTries > 0) bad.push(`${seed}: a ruthless player tried to tame`)
    if (JSON.stringify(journey({ seed, days: 30, style, places }).creatures) !== JSON.stringify(r.creatures)) bad.push(`${seed}: not deterministic`)
  }
  check(bad.length === 0, `8 ${style} journeys of 30 days keep their invariants`, bad.join('; '))
}

// --- difficulty: a sensible player progresses and is never stranded, a reckless one struggles
const topLevel = (r) => Math.max(...r.creatures.map((c) => c.level))
const runs = (style) => Array.from({ length: 8 }, (_, i) => journey({ seed: i + 1, days: 40, style, places }))
const reckless = runs('reckless')
// Taming is within reach of a tamer: several creatures by day 40, early-tier, with a six that is already full (the Pocket takes the overflow).
const tamers = runs('tamer')
const tames = tamers.reduce((n, r) => n + r.tamed, 0) / tamers.length
check(tames >= 3 && tamers.some((r) => r.creatures.length > 6), '8 tamer journeys tame 3+ creatures each on average, some with more than six held', `${tames.toFixed(1)} tamed, ${tamers.map((r) => r.creatures.length).join('/')} held`)
// A tamer pays pace for its tames (long fights over weak foes), so its floor is lower.
for (const [style, floor] of [['tamer', 12], ['noble', 15], ['ruthless', 15]]) {
  const rs = runs(style)
  check(rs.every((r) => !r.stranded && r.blackouts === 0 && r.reached[10] <= 30 && topLevel(r) >= floor), `8 ${style} journeys reach level 10 by day 30 and level ${floor} by day 40, no blackouts`, rs.map((r) => `${r.reached[10]}/${topLevel(r)}`).join(' '))
  check(rs.every((r, i) => topLevel(r) >= topLevel(reckless[i]) + floor - 5), `every ${style} journey ends ${floor - 5}+ levels above the reckless one on the same seed`)
}
check(reckless.every((r) => topLevel(r) < 15 && r.won <= r.fled), 'a reckless player stays under level 15 and flees more than it wins', reckless.map(topLevel).join(' '))

// --- the opening hour: a level-2 starter against the starting ring's level-1 hatchlings (danger.md, The starting ring)
const ringFoes = Object.values(FORMS).filter((F) => F.tier === 'H' && F.biome === 'forest')
const tally = (level) => {
  const out = { wins: 0, total: 0, worst: 1 }
  for (const S of STARTERS.map((n) => FORMS[n])) {
    let w = 0, t = 0
    for (const foe of ringFoes) for (let s = 1; s <= 3; s++) {
      const f = fightOf(s, [fighter('w0', foe.form, level)], [fighter('m0', S.form, STARTER_LEVEL, { respect: START.starter })], false)
      playOut(f, new Map([['you', 'noble']]))
      t++; if (f.winner === 'players') w++
    }
    out.wins += w; out.total += t; out.worst = Math.min(out.worst, w / t)
  }
  return out
}
const ring = tally(START_RING.level)
check(STARTERS.every((n) => FORMS[n].tier === 'H') && STARTER_LEVEL === 2, 'every offered starter is a hatchling at level 2', `${STARTERS.length} starters`)
check(ring.wins / ring.total >= 0.65, 'a level-2 starter at starting Respect beats the ring\'s level-1 forest hatchlings at least 65% of the time', `${ring.wins}/${ring.total}`)
check(ring.worst >= 0.45, 'and no single starter loses more than 55% of them', `worst starter ${(ring.worst * 100).toFixed(0)}%`)
const past = tally(START_RING.level + 6)
check(past.wins / past.total < ring.wins / ring.total, 'the same starter does worse against level-7 hatchlings, so the ring is the safe ground and the danger rises past it', `${past.wins}/${past.total}`)

console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
