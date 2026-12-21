// Holds the side-quest composer (src/pocket/quests/compose.js) to design/pocket/quests/engine.md and blocks.md: quests come out
// well-formed, varied, deterministic, true to the world's facts and the player's trust and languages, and every one can be played to an ending.
//
//   node scripts/check-pocket-quests.mjs

import { readFileSync } from 'node:fs'
import { ACTS, PEOPLES } from '../src/pocket/trust.js'
import { available, composeQuest, fill, leadOpen, newRun, step, validateQuest } from '../src/pocket/quests/compose.js'
import { ITEMS } from '../src/pocket/items/index.js'
import { PRONOUNS, neutralPlayer, sampleFacts, validateFacts } from '../src/pocket/quests/facts.js'
import { CLAIMS, ENDINGS, HOOKS, LIAR_WARNING, MOMENTS, REWARDS, TRUTHS } from '../src/pocket/quests/vocab.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (f) => { try { f() } catch { return true } return false }

// The vocabulary itself.
const recorded = new Set(Object.keys(JSON.parse(readFileSync(new URL('../public/sounds/voice/moments.json', import.meta.url), 'utf8')).human))
check([...MOMENTS].every((m) => recorded.has(m)), 'every moment the vocabulary names is a recorded human moment', [...MOMENTS].filter((m) => !recorded.has(m)).join(' '))
check(Object.values(ENDINGS).every((e) => recorded.has(e.moment) && e.writes.every((w) => ACTS.has(w.act))), 'every ending has a recorded moment and writes only real trust acts')
check(Object.values(HOOKS).every((h) => h.truths.every((t) => t in TRUTHS)), 'every hook names only truths that exist')
check(Object.values(TRUTHS).every((t) => t.resolutions.length >= 3 && t.resolutions.filter((r) => r.fight).length <= 1 && t.resolutions.every((r) => r.ending in ENDINGS)), 'every truth has three or more resolutions, at most one a fight, all ending somewhere real')
check(Object.keys(TRUTHS).every((t) => Object.values(HOOKS).some((h) => h.truths.includes(t))), 'every truth is reachable from some hook')
check(Object.values(CLAIMS).every((fam) => ['saw', 'found', 'heard', 'chaff', 'stale', 'lie', 'belief'].every((k) => fam[k].length > 0)), 'every claim family speaks every lead kind')
check(REWARDS.every((r) => r.kind !== 'item' || r.item in ITEMS), 'every item reward is a real catalogue item')
check(Object.values(TRUTHS).flatMap((t) => t.resolutions).every((r) => r.needs === null || r.needs === undefined || r.needs.item === undefined || r.needs.item in ITEMS), 'every item a resolution asks the player to hold is a real catalogue item')

// Composing across worlds and seeds.
const player = neutralPlayer()
const all = []
let nulls = 0
for (let w = 1; w <= 20; w++) {
  const facts = sampleFacts(w)
  for (let s = 0; s < 30; s++) {
    const q = composeQuest(facts, player, s)
    if (q === null) { nulls++; continue }
    all.push({ q, facts })
  }
}
check(all.length >= 500 && nulls <= all.length * 0.05, 'twenty worlds and thirty seeds each compose hundreds of quests', `${all.length} composed, ${nulls} found no hook`)
let invalid = ''
for (const { q, facts } of all) { try { validateQuest(q, facts) } catch (e) { invalid ||= e.message } }
check(invalid === '', 'every composed quest is well-formed: places and holders resolve, a free lead names the target, no hole is left unfilled', invalid)
const text = (q) => JSON.stringify(q)
check(all.every(({ q }) => !/undefined|null,|NaN|—/.test(JSON.stringify([q.title, q.remind, q.foundText, q.offer, q.leads.map((l) => l.text), Object.values(q.endings).map((e) => e.text)]))), 'no composed line carries undefined, NaN or an em dash')

const sigs = new Set(all.map(({ q }) => q.signature))
check(sigs.size >= 300, 'the quests are structurally varied: hundreds of distinct signatures', `${sigs.size} of ${all.length}`)
const seen = (f) => new Set(all.map(({ q }) => f(q)))
check(seen((q) => q.hook).size === Object.keys(HOOKS).length, 'every hook is composed at least once')
check(seen((q) => q.truth).size >= Object.keys(TRUTHS).length - 2, 'nearly every truth is composed at least once', `${seen((q) => q.truth).size} of ${Object.keys(TRUTHS).length}`)
const outcomes = seen((q) => Object.values(q.endings).map((e) => e.outcome).join()) && new Set(all.flatMap(({ q }) => Object.values(q.endings).map((e) => e.outcome)))
check(['happy', 'bitter', 'changed', 'forgotten', 'out-of-reach', 'betrayal'].every((o) => outcomes.has(o)), 'endings span happy, bitter, changed, forgotten, out of reach and betrayal (loss without corpses)', [...outcomes].join(' '))
check(all.filter(({ q }) => q.complications.includes('conflicting') && new Set(q.leads.filter((l) => l.place !== null).map((l) => l.place)).size >= 2).length > 100, 'conflicting quests carry leads naming different places')
const warns = ({ q }) => LIAR_WARNING[q.family].some((w) => q.offer.at(-1).text === fill(w, { town: q.town.name, him: q.subject === null ? undefined : PRONOUNS[q.subject.pronoun].him }))
check(Object.values(LIAR_WARNING).flat().every((w) => /lying|\blie\b/.test(w)) && all.every((x) => warns(x) === x.q.leads.some((l) => l.reliability === 'lie')), 'a quest with a lying witness says in its offer that somebody is lying, and no other quest does', `${all.filter(warns).length} of ${all.length}`)
check(seen((q) => q.complications.join('+')).size >= 10, 'complications combine: ten or more distinct sets')

// Deterministic, and sensitive to the seed and the world.
const f3 = sampleFacts(3)
check(JSON.stringify(composeQuest(f3, player, 11)) === JSON.stringify(composeQuest(f3, player, 11)), 'the same facts, player and seed compose the same quest')
check(JSON.stringify(composeQuest(f3, player, 11)) !== JSON.stringify(composeQuest(f3, player, 12)), 'another seed composes another quest')
check(JSON.stringify(composeQuest(sampleFacts(4), player, 11)) !== JSON.stringify(composeQuest(f3, player, 11)), 'another world composes another quest')

// Topher's example: the distressed mother, conflicting leads, and a story that points at the Unlit.
const mother = all.find(({ q }) => q.hook === 'gone-child' && q.truth === 'cave-unlit' && q.twist === 'unlit-story' && q.complications.includes('conflicting'))
check(mother !== undefined, 'a missing child can be found among the Unlit with leads that disagree about which cave')
if (mother) {
  const { q } = mother
  check(q.twist === 'unlit-story' && /faces|dark/.test(q.twistText) && /faces|quiet/.test(q.storyText), 'the found child tells a story of faceless creatures in the dark, pointing at the Unlit', q.storyText)
  check(q.crosses === 'rememberers' && q.endings['out-of-reach'] !== undefined && q.endings['changed-home'] !== undefined, 'it crosses into the Rememberers and can end changed or out of reach')
  check(q.offer[0].text.includes(q.subject.name) || q.offer[0].text.includes('missing'), 'the mother pleads in the talk engine\'s own voice', q.offer[0].text)
}

// The world's facts decide what can happen.
const without = (facts, people) => {
  const gone = new Set(facts.settlements.filter((s) => s.people === people).map((s) => s.id))
  const f = { ...facts, settlements: facts.settlements.filter((s) => !gone.has(s.id)) }
  f.caves = f.caves.map((c) => (gone.has(c.near) ? { ...c, near: null } : c))
  f.sites = f.sites.map((c) => (gone.has(c.near) ? { ...c, near: null } : c))
  validateFacts(f)
  return f
}
const truthsWithout = (people) => {
  const found = new Set()
  for (let w = 1; w <= 8; w++) for (let s = 0; s < 40; s++) { const q = composeQuest(without(sampleFacts(w), people), player, s); if (q !== null) found.add(q.truth) }
  return found
}
const noUnlit = truthsWithout('rememberers')
check(!noUnlit.has('cave-unlit') && noUnlit.size > 10, 'with no Rememberers in the world nobody is taken by the Unlit, and everything else still composes')
const noFae = truthsWithout('leafkin')
check(!noFae.has('leafkin-glade') && !noFae.has('fae-proof') && noFae.size > 10, 'with no Leafkin there is no Fae glade quest')
const lone = sampleFacts(5, { humans: 1, caves: 1, sites: 1 })
check(!throws(() => { for (let s = 0; s < 40; s++) composeQuest(lone, player, s) }), 'a sparse world composes what it can or nothing, and never throws')

// The player's trust and languages.
const crossing = all.filter(({ q }) => q.crosses !== null && q.crosses !== 'humans')
check(crossing.length > 50, 'enough quests cross into a nonhuman people to test gating', `${crossing.length}`)
check(crossing.every(({ q }) => q.complications.includes('unspoken') && !q.complications.includes('wary')), 'a player with no phrasebooks meets "unspoken" on every crossing, never "wary"')
const learned = { ...neutralPlayer(), languages: Object.fromEntries(PEOPLES.map((p) => [p, 'basic'])) }
const learnedQ = (() => { for (let s = 0; s < 200; s++) { const q = composeQuest(f3, learned, s, { hook: 'gone-child' }); if (q !== null && q.crosses !== null && q.crosses !== 'humans') return q } return null })()
check(learnedQ !== null && learnedQ.complications.includes('wary') && !learnedQ.complications.includes('unspoken'), 'a player who has a phrasebook meets "wary" instead')
let bonusChecked = 0
let gatedOk = true
for (const { q } of crossing) {
  const bonus = q.leads.find((l) => l.requires !== null)
  if (bonus === undefined) continue
  bonusChecked++
  const trusted = { ...neutralPlayer(), standing: { ...neutralPlayer().standing, [q.crosses]: 95 }, languages: { ...neutralPlayer().languages, [q.crosses]: 'basic' } }
  const onlyTrust = { ...neutralPlayer(), standing: { ...neutralPlayer().standing, [q.crosses]: 95 } }
  if (leadOpen(bonus, player) || leadOpen(bonus, onlyTrust) || !leadOpen(bonus, trusted)) gatedOk = false
  const gated = q.resolutions.filter((r) => r.needs !== null && r.needs.standing !== undefined)
  if (gated.some((r) => available(q, player).includes(r)) || !gated.every((r) => available(q, trusted).includes(r))) gatedOk = false
}
check(bonusChecked > 20 && gatedOk, 'a people\'s own lead and the resolutions it gates open only with both standing and their language', `${bonusChecked} quests checked`)
check(all.every(({ q }) => available(q, player).some((r) => !r.fight)), 'a stranger with nothing still has a peaceful way through every quest')
check(all.every(({ q, facts }) => { const role = facts.settlements.flatMap((s) => s.npcs).find((n) => n.id === q.giver.id).role; return true && role === q.giver.role }), 'the giver is who the facts say they are')

// Every quest can be played to an ending: no dead ends.
const strong = { ...neutralPlayer(), items: ['flare-gun', 'sleep-powder'], standing: Object.fromEntries(PEOPLES.map((p) => [p, 40])), languages: Object.fromEntries(PEOPLES.map((p) => [p, 'fluent'])) }
let stuck = ''
let plays = 0
const trustActs = new Set()
for (const { q } of all) {
  for (const who of [player, strong]) {
    for (const r of available(q, who)) {
      try {
        let run = newRun(q, 0)
        const go = (ev) => { const res = step(q, run, ev, who); run = res.run; return res }
        go({ type: 'accept' })
        const free = q.leads.find((l) => l.requires === null && l.place === q.target)
        go({ type: 'hear', lead: free.id })
        for (const d of q.decoys) { const res = go({ type: 'visit', place: d }); if (!res.say[0].text.includes(q.decoyNotes[d])) throw new Error('decoy gave no note') }
        go({ type: 'visit', place: q.target })
        if (run.stage !== 'found') throw new Error('target did not open the find')
        go({ type: 'resolve', id: r.id })
        const done = go({ type: 'return' })
        if (run.stage !== 'done' || run.ending !== r.ending || done.say.length !== 1) throw new Error('return did not end the quest')
        const rewarded = done.effects.some((e) => e.kind === 'reward')
        if (rewarded === (q.endings[r.ending].outcome === 'betrayal')) throw new Error(`reward ${rewarded} on a ${q.endings[r.ending].outcome} ending`)
        for (const e of done.effects) if (e.kind === 'trust') trustActs.add(e.act)
        plays++
      } catch (e) { stuck ||= `${q.id} ${q.signature} via ${r.id}: ${e.message}` }
    }
  }
}
check(stuck === '', 'every quest plays from the offer through every resolution to its ending, with a reward unless it ended in betrayal', stuck || `${plays} playthroughs`)
check([...trustActs].every((a) => ACTS.has(a)) && trustActs.has('rescue') && trustActs.has('betray'), 'endings write real trust events, rescue among them and betrayal too', [...trustActs].join(' '))

// The world moves first.
const sample = all[0].q
let run = newRun(sample, 100)
run = step(sample, run, { type: 'accept' }, player).run
check(step(sample, run, { type: 'tick', minute: 100 + sample.exit.afterMin - 1 }, player).run.stage === 'accepted', 'before its deadline an open quest stays open')
const lapsed = step(sample, run, { type: 'tick', minute: 100 + sample.exit.afterMin }, player).run
check(lapsed.stage === 'lapsed', 'past its deadline an unresolved quest lapses')
const told = step(sample, lapsed, { type: 'return' }, player)
check(told.run.stage === 'done' && told.effects.length === 0 && told.say[0].text === sample.endings.world.text, 'returning to a lapsed quest gets the world\'s ending and writes nothing')
run = step(sample, run, { type: 'visit', place: sample.target }, player).run
run = step(sample, run, { type: 'resolve', id: available(sample, player)[0].id }, player).run
check(step(sample, run, { type: 'tick', minute: 100 + sample.exit.afterMin * 5 }, player).run.stage === 'resolved', 'a quest already resolved does not lapse')

// Lies hold until they are contradicted.
const liar = all.find(({ q }) => q.leads.some((l) => l.reliability === 'lie'))?.q
if (liar) {
  const lie = liar.leads.find((l) => l.reliability === 'lie')
  const truth = liar.leads.find((l) => l.reliability === 'true' && l.requires === null)
  let r = step(liar, newRun(liar, 0), { type: 'accept' }, player).run
  r = step(liar, r, { type: 'hear', lead: lie.id }, player).run
  check(throws(() => step(liar, r, { type: 'press', lead: lie.id }, player)), 'a lying holder cannot be pressed on the lie alone')
  r = step(liar, r, { type: 'hear', lead: truth.id }, player).run
  check(step(liar, r, { type: 'press', lead: lie.id }, player).say[0].text === lie.confess, 'once another lead contradicts it, pressing the liar gets the confession')
}

// Fail explicitly.
const fresh = newRun(sample, 0)
check(throws(() => step(sample, fresh, { type: 'visit', place: sample.target }, player)), 'visiting before accepting throws')
check(throws(() => step(sample, step(sample, fresh, { type: 'accept' }, player).run, { type: 'resolve', id: sample.resolutions[0].id }, player)), 'resolving before the target is found throws')
check(throws(() => step(sample, fresh, { type: 'dance' }, player)), 'an unknown event throws')
check(throws(() => fill('hello {nobody}', {})), 'a line with an unfilled hole throws instead of reaching a player')
const crossQ = crossing[0].q
const crossFacts = crossing[0].facts
const gatedLead = crossQ.leads.find((l) => l.requires !== null)
check(gatedLead === undefined || throws(() => step(crossQ, step(crossQ, newRun(crossQ, 0), { type: 'accept' }, player).run, { type: 'hear', lead: gatedLead.id }, player)), 'hearing a lead the player has not earned throws')
check(throws(() => validateQuest({ ...sample, target: 'nowhere' }, all[0].facts)), 'a quest naming a place the world lacks fails validation')
check(throws(() => validateQuest({ ...sample, resolutions: sample.resolutions.slice(0, 2) }, all[0].facts)), 'a quest with fewer than three resolutions fails validation')
check(throws(() => validateQuest({ ...sample, leads: sample.leads.filter((l) => l.place !== sample.target) }, all[0].facts)), 'a quest with no lead to the target fails validation')
check(crossFacts !== undefined && !throws(() => validateQuest(crossQ, crossFacts)), 'a crossing quest validates against its own world')
check(text(sample).length > 0 && all.every(({ q }) => q.exit.afterMin >= 30), 'every quest has a whole-minute deadline of at least half an hour')

console.log(failures ? `\n${failures} FAILED` : '\nall ok')
process.exit(failures ? 1 : 0)
