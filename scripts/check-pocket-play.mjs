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
import { BEAT_IDS } from '../src/pocket/quests/main.js'
import { GAPS, journey } from '../src/pocket/sim/journey.js'
import { playOut } from '../src/pocket/sim/policy.js'
import { createWorld } from '../src/pocket/sim/world.js'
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
check(chases({ temperament: 'fierce', groundSpeed: 6 }, 5, 0.7) && !chases({ temperament: 'fierce', groundSpeed: 6 }, 5, 0.8) && chases({ temperament: 'cautious', groundSpeed: 6 }, 5, 0.2) && !chases({ temperament: 'fierce', groundSpeed: 4 }, 5, 0), 'a faster creature chases when its seeded roll is under its temperament chance, wounded or not')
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

// --- journeys on the island: invariants, then the difficulty bands (playtest-sim.md, Gates)
const island = await islandPlaces()
const MIN = 240, SEEDS = 10
const play = (seed, style, minutes = MIN) => journey({ seed, minutes, style, world: createWorld(island, seed) })
const byStyle = {}
for (const style of ['tamer', 'noble', 'ruthless', 'reckless']) {
  byStyle[style] = Array.from({ length: SEEDS }, (_, i) => play(i + 1, style))
  const bad = []
  for (const r of byStyle[style]) {
    const e = r.eggs, seed = r.seed
    if (r.creatures.some((c) => c.respect < 0 || c.respect > 100)) bad.push(`${seed}: Respect out of range`)
    if (r.creatures.length > r.slots) bad.push(`${seed}: ${r.creatures.length} creatures in ${r.slots} slots`)
    if (e.hatched + e.swapped + e.kept + e.failed > e.left || e.left > e.found) bad.push(`${seed}: egg counts`)
    if (r.fights.some((f) => !['won', 'fled', 'blackout'].includes(f.result)) || r.tamed > r.tameTries) bad.push(`${seed}: fight counts`)
    if ((style === 'ruthless' || style === 'reckless') && r.tameTries > 0) bad.push(`${seed}: a ruthless player tried to tame`)
    if (r.stranded && style !== 'reckless') bad.push(`${seed}: stranded at ${r.stranded}`)
  }
  check(bad.length === 0, `${SEEDS} ${style} journeys of ${MIN} play-minutes keep their invariants`, bad.join('; '))
  check(JSON.stringify(play(1, style).creatures) === JSON.stringify(byStyle[style][0].creatures), `a ${style} journey replays identically from its seed`)
}

const careful = [...byStyle.tamer, ...byStyle.noble, ...byStyle.ruthless]
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
const levelAt = (r, min) => (r.curve.filter((c) => c.min <= min).at(-1) ?? { level: 0 }).level
const fights = (rs, pick = () => true) => rs.flatMap((r) => r.fights).filter(pick)
const share = (fs, result) => fs.filter((f) => f.result === result).length / fs.length
const meanDanger = (fs) => fs.reduce((t, f) => t + f.danger, 0) / fs.length
const firstWin = careful.map((r) => r.firsts.win ?? Infinity)

check(firstWin.filter((m) => m <= 25).length >= 0.9 * firstWin.length && median(firstWin) <= 10, 'nine careful newcomers in ten win a fight within 25 play-minutes, half of them within 10: the Pocket has room from the start, so a newcomer with a frail starter can spend those tries on failed tames', `first wins ${firstWin.map((m) => m.toFixed(0)).join(' ')}`)
const hour0 = fights(careful, (f) => f.hour === 0)
check(share(hour0, 'won') >= 0.5 && share(hour0, 'blackout') === 0, 'in the first hour careful play wins at least half its fights and never blacks out', `${(100 * share(hour0, 'won')).toFixed(0)}% won, ${(100 * share(hour0, 'fled')).toFixed(0)}% fled, ${hour0.length} fights`)
check(careful.every((r) => r.firsts.town <= 30), 'every careful newcomer reaches the first town within 30 play-minutes', careful.map((r) => r.firsts.town?.toFixed(0)).join(' '))
const dark = fights(careful, (f) => f.result === 'blackout').length / careful.length
check(dark <= 0.3, 'a blackout is rare for careful play: at most 0.3 a run', `${dark.toFixed(2)} per run`)
check(median(careful.map((r) => levelAt(r, 60))) >= 6 && median(careful.map((r) => levelAt(r, MIN))) >= median(careful.map((r) => levelAt(r, 60))) + 3, 'level keeps climbing: level 6+ at the first hour, 3+ more by the fourth', `${median(careful.map((r) => levelAt(r, 60)))} -> ${median(careful.map((r) => levelAt(r, MIN)))}`)
const early = fights(careful, (f) => f.hour <= 1), late = fights(careful, (f) => f.hour >= 3)
check(meanDanger(late) > meanDanger(early) + 0.02, 'the ground a careful player fights on gets more dangerous as the hours pass', `${meanDanger(early).toFixed(2)} in hours 0-1 -> ${meanDanger(late).toFixed(2)} from hour 3`)
const deep = fights(careful, (f) => f.band >= 1), shallow = fights(careful, (f) => f.band === 0)
check(share(deep, 'won') < share(shallow, 'won') - 0.1, 'foes past danger 0.2 are won less often than the shallow ones', `${(100 * share(deep, 'won')).toFixed(0)}% vs ${(100 * share(shallow, 'won')).toFixed(0)}%`)

const reck = byStyle.reckless
check(median(reck.map((r) => levelAt(r, MIN))) + 2 <= median(careful.map((r) => levelAt(r, MIN))), 'reckless play ends 2+ levels behind careful play', `${median(reck.map((r) => levelAt(r, MIN)))} vs ${median(careful.map((r) => levelAt(r, MIN)))}`)
const rf = fights(reck, (f) => f.hour >= 1)
check(share(rf, 'won') < 0.2 && share(rf, 'won') + share(rf, 'fled') + share(rf, 'blackout') === 1, 'after the first hour a reckless player wins under a fifth of its fights', `${(100 * share(rf, 'won')).toFixed(0)}% won, ${(100 * share(rf, 'blackout')).toFixed(0)}% blackout`)

const sum = (rs, f) => rs.reduce((t, r) => t + f(r), 0)
const potionsUsed = sum(careful, (r) => Object.values(r.potions.used).reduce((a, b) => a + b, 0)) / careful.length
check(potionsUsed >= 3 && sum(careful, (r) => r.potions.bought['potion-lesser'] ?? 0) > 0, 'careful players buy and drink potions: three or more a run', `${potionsUsed.toFixed(1)} per run`)
const income = sum(careful, (r) => r.gold.win + r.gold.trainer + r.gold.sold), healing = sum(careful, (r) => r.spent.tend + r.spent.inn + r.spent.potion)
check(healing / income >= 0.25 && healing / income <= 0.8, 'healing is a real cost but not the whole income: tend fees, inn rooms and potions take 25-80% of what a careful player earns', `${(100 * healing / income).toFixed(0)}% of ${(income / careful.length).toFixed(0)} coin a run`)
// The median run, not the sum: forage is keyed on (seed, site, day), so a rare high-value find in one or two runs swamps a sum.
const soldRatios = careful.filter((r) => r.gold.win > 0).map((r) => r.gold.sold / r.gold.win).sort((a, b) => a - b)
const soldRatio = soldRatios[soldRatios.length >> 1]
check(soldRatios.length >= careful.length / 2 && soldRatio >= 0.6 && soldRatio <= 1.5, 'in the median journey foraged goods sell for between 0.6 and 1.5 times what fight wins pay', `median ${soldRatio?.toFixed(2)} over ${soldRatios.length} runs that won coin`)
check(sum(careful, (r) => r.forage) > 0 && sum(careful, (r) => r.gold.sold) > 0 && sum(careful, (r) => r.slotsBought) >= careful.length && sum(careful, (r) => r.eggs.found) > 0 && sum(careful, (r) => r.trainers.met) > 0, 'the journeys forage, sell, buy a slot, find eggs and meet trainers', `forage ${sum(careful, (r) => r.forage)}, sold ${sum(careful, (r) => r.gold.sold)}, slots ${sum(careful, (r) => r.slotsBought)}, eggs ${sum(careful, (r) => r.eggs.found)}, trainers ${sum(careful, (r) => r.trainers.met)}`)
const tames = byStyle.tamer.filter((r) => r.firsts.tame <= MIN).length
check(tames >= SEEDS / 2, 'a tamer tames something within four play-hours in half its journeys', `${tames}/${SEEDS}`)
const long = Array.from({ length: 8 }, (_, i) => play(i + 1, 'tamer', 480))
const longLate = fights(long, (f) => f.hour >= 4)
check(meanDanger(longLate) >= 0.1, 'a careful player is fighting on ground of danger 0.1 or more from hour 4', `${meanDanger(longLate).toFixed(2)} over ${longLate.length} fights`)
check(long.every((r) => !r.stranded && levelAt(r, 480) >= 10), 'a tamer journey of eight play-hours reaches level 10', long.map((r) => `${levelAt(r, 480)} ${r.evolved.join()}`).join(' | '))

// --- the opening hour: a level-3 starter against the starting ring's level-1 hatchlings (danger.md, The starting ring)
const ringFoes = Object.values(FORMS).filter((F) => F.tier === 'H' && F.biome === 'forest')
const tally = (level) => {
  const out = { wins: 0, total: 0, worst: 1 }
  for (const S of STARTERS.map((n) => FORMS[n])) {
    let w = 0, t = 0
    for (const foe of ringFoes) for (let s = 1; s <= 8; s++) {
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
check(ring.wins / ring.total >= 0.85, 'a level-2 starter at starting Respect beats the ring\'s level-1 forest hatchlings at least 85% of the time', `${ring.wins}/${ring.total}`)
check(ring.worst >= 0.7, 'and no single starter loses more than 30% of them', `worst starter ${(ring.worst * 100).toFixed(0)}%`)
const past = tally(START_RING.level + 6)
check(past.wins / past.total < ring.wins / ring.total, 'the same starter does worse against level-7 hatchlings, so the ring is the safe ground and the danger rises past it', `${past.wins}/${past.total}`)

// --- the finale: a start-to-finish journey reaches the ending (corruption.md, ending.md)
const finales = [1, 2, 3].map((seed) => journey({ seed, minutes: 120, style: 'tamer', world: createWorld(island, seed), finale: true }))
const missing = (r) => BEAT_IDS.filter((b) => !r.main.includes(b) && b !== 'flare')
check(finales.every((r) => missing(r).length === 0 && r.main.includes('end')), 'a tamer journey played through the finale ends the main line, every beat but the flare gun done', finales.map((r) => missing(r).join(',') || 'end').join(' | '))
check(finales.every((r) => r.finale.zones > 0 && r.finale.guardians === r.finale.zones && r.finale.healed === r.finale.zones), 'the finale beats every Guardian, carries every seed to the Vault and heals every zone', finales.map((r) => `${r.finale.healed}/${r.finale.zones}`).join(' '))
check(finales.every((r) => r.main.indexOf('keystone') < r.main.indexOf('heal.first') && r.main.indexOf('door.open') < r.main.indexOf('keystone') && r.main.indexOf('clean') < r.main.indexOf('end')), 'the Vault opens and the keystone speaks before any zone is healed, and the ending follows the last clean zone')
check(JSON.stringify(journey({ seed: 1, minutes: 120, style: 'tamer', world: createWorld(island, 1), finale: true }).log) === JSON.stringify(finales[0].log), 'a finale journey replays identically from its seed')
check(GAPS.every((g) => !/corruption|keystone|ending/.test(g) || /finale/.test(g)), 'the sim\'s listed gaps no longer claim corruption, the keystone or the ending are unplayed')

console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
