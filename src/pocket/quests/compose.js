// The side-quest composer (design/pocket/quests/engine.md): `composeQuest(facts, player, seed)` rolls a hook, a truth and its places from the world facts, builds leads (true, stale, lying, chaff), resolutions and endings, and fills every line. Pure and seeded: same facts, player and seed give the same quest. `step` plays a composed quest forward one event at a time.

import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'
import { CONFIDANT, SWORN, WARM } from '../trust.js'
import { PRONOUNS, dist, placeIndex } from './facts.js'
import { CAPTORS, CHILD_NAMES, CLAIMS, CLUE_THINGS, ENDINGS, GIVERS, HOOKS, KIN, LIAR_WARNING, MOTIVES, MOMENTS, REWARDS, TRUTHS, TWIST_TEXT } from './vocab.js'

const SALT = 7301
/** Standing a people's own folk need before they give a stranger a lead or a hearing. */
export const STAND_OK = WARM
/** The share of quests that cross to another people held behind a Confidant's or a Sworn's standing. */
const HELD_BACK = { confidant: 0.3, sworn: 0.1 }
/** Minutes a quest stays open before the world moves first: [min, max]. */
export const LIFE = [90, 360]
const DECOY_NOTE = {
  person: 'No sign of {subject} here, but a {clue} is half buried and the tracks lead on toward {target}.',
  thing: 'Nothing of {thing} here, but the marks on the ground point on toward {target}.',
  direct: 'Nothing to settle here, but a {clue} left on the road points on toward {target}.',
}
const REMIND = { person: 'Any word of {subject}?', thing: 'Have you found {thing} yet?', direct: 'Have you done what I asked?' }
const NO_MOTIVE_CONFESS = 'I was not telling you everything. I have my reasons.'

const pick = (rand, list) => list[(rand() * list.length) | 0]
function pickW(rand, items, weight) {
  let r = rand() * items.reduce((a, i) => a + weight(i), 0)
  for (const i of items) if ((r -= weight(i)) < 0) return i
  return items[items.length - 1]
}
/** Every item once, weighted-random order. */
function shuffleW(rand, items, weight) {
  const left = items.slice()
  const out = []
  while (left.length > 0) out.push(left.splice(left.indexOf(pickW(rand, left, weight)), 1)[0])
  return out
}

/** Fills `{name}` holes; a hole with no value throws, so no half-filled line reaches a player. */
export function fill(text, vars) {
  return text.replace(/\{(\w+)\}/g, (_, k) => {
    if (vars[k] === undefined || vars[k] === null) throw new Error(`quest line "${text}" has no value for {${k}}`)
    return vars[k]
  })
}

function candidates(places, spec, from, crossesAny) {
  return [...places.values()].filter((p) => {
    if (p.type !== spec.type || p.id === from.id) return false
    if (spec.kind !== undefined && p.kind !== spec.kind) return false
    if (spec.people !== undefined && p.people !== spec.people) return false
    if (crossesAny && p.people === 'humans') return false
    return spec.max === undefined || dist(p, from) <= spec.max
  })
}

const rolesOf = (s, roles, skip) => s.npcs.filter((n) => roles.includes(n.role) && !skip.has(n.id))

/**
 * One composed quest, or null when this seed finds no hook the world can host. `opts.hook` and `opts.town` (a settlement id) narrow the roll; `opts.skip` is a Set of npc ids that may not give it.
 * `opts.client` is what the host can play, `{ items: Set of item ids that exist, yields: Set of item ids she can gather in the world, fight: whether a fight can be staged, pace: metres walked per world minute }`: a resolution it cannot play is dropped, a quest left with fewer than three is not composed, and the world's deadline grows by three walks from the town to the target.
 */
export function composeQuest(facts, player, seed, opts = {}) {
  const rand = mulberry32(hash32(facts.seed, SALT, seed))
  const places = placeIndex(facts)
  const humans = facts.settlements.filter((s) => s.people === 'humans')
  const skip = opts.skip ?? new Set()
  const hookIds = shuffleW(rand, Object.keys(HOOKS).filter((h) => opts.hook === undefined || h === opts.hook), (h) => HOOKS[h].weight)
  for (const hookId of hookIds) {
    const hook = HOOKS[hookId]
    const towns = humans.filter((t) => (opts.town === undefined || t.id === opts.town) && rolesOf(t, hook.roles, skip).length > 0)
    if (towns.length === 0) continue
    const town = pick(rand, towns)
    for (const truthId of shuffleW(rand, hook.truths, (t) => TRUTHS[t].weight)) {
      const q = build(facts, player, places, rand, seed, hookId, truthId, town, skip, opts.client ?? null)
      if (q !== null) return q
    }
  }
  return null
}

function build(facts, player, places, rand, seed, hookId, truthId, town, skip, client) {
  const hook = HOOKS[hookId]
  const truth = TRUTHS[truthId]
  const giverNpc = pick(rand, rolesOf(town, hook.roles, skip))
  if ((truth.requires ?? []).some((r) => !facts.settlements.some((s) => s.people === r.people))) return null
  const crossesAny = truth.crossesPeople === 'any'
  const tcands = candidates(places, truth.target, town, crossesAny)
  if (tcands.length === 0) return null
  const target = pick(rand, tcands)
  const dcands = candidates(places, truth.decoy, town, crossesAny).filter((p) => p.id !== target.id).sort((a, b) => dist(a, town) - dist(b, town)).slice(0, 5)
  if (dcands.length === 0) return null
  const decoys = [dcands.splice((rand() * dcands.length) | 0, 1)[0]]
  if (dcands.length > 0 && rand() < 0.5) decoys.push(dcands.splice((rand() * dcands.length) | 0, 1)[0])
  const crosses = truth.crossesPeople === undefined ? null : crossesAny ? target.people : truth.crossesPeople

  // Who the quest is about.
  let subject = null
  if (hook.subject !== null) {
    const role = hook.subject === 'child' ? (n) => n.role === 'child' : (n) => n.role !== 'child' && n.role !== 'elder'
    const kin = town.npcs.filter((n) => n.id !== giverNpc.id && role(n))
    const npc = kin.length > 0 ? pick(rand, kin) : null
    const pronoun = npc !== null ? npc.pronoun : pick(rand, ['he', 'she', 'they'])
    subject = { name: npc !== null ? npc.name : pick(rand, CHILD_NAMES), pronoun, npc: npc !== null ? npc.id : null }
  }
  let other = null
  if (truth.other !== undefined) {
    const pool = target.type === 'settlement' ? target.npcs : []
    if (pool.length === 0) return null
    other = pick(rand, pool)
  }
  const creature = truth.creature === undefined ? null : pick(rand, truth.creature)
  let thing = truth.thing !== undefined ? pick(rand, truth.thing) : creature !== null ? `what ails the ${creature}` : null
  // A truth with `items` asks for one of them by name, one the client can yield; it is finished by handing it to the giver.
  let deliver = null
  if (truth.items !== undefined) {
    const open = truth.items.map((_, i) => i).filter((i) => client === null || client.yields.has(truth.items[i]))
    if (open.length === 0) return null
    const i = pick(rand, open)
    thing = truth.thing[i]
    deliver = { item: truth.items[i], n: 1 }
  }
  const family = subject !== null ? 'person' : truth.verb === 'carry' || truth.verb === 'broker' ? 'direct' : 'thing'
  const motive = subject !== null ? pick(rand, Object.keys(MOTIVES)) : null
  const pro = subject !== null ? PRONOUNS[subject.pronoun] : { he: undefined, him: undefined, his: undefined }
  const kinWord = hook.subject === null ? undefined : typeof KIN[hookId] === 'string' ? KIN[hookId] : KIN[hookId][subject.pronoun]
  const clue = pick(rand, CLUE_THINGS)
  const wild = facts.creatures.length > 0 ? pick(rand, facts.creatures).name : undefined
  const vars = {
    town: town.name, giver: giverNpc.name, subject: subject === null ? undefined : subject.name, he: pro.he, him: pro.him, his: pro.his, kin: kinWord,
    place: target.name, thing: thing === null ? undefined : thing, creature: creature === null ? undefined : creature, other: other === null ? undefined : other.name,
    captor: pick(rand, CAPTORS), clue, wild, target: target.name,
  }
  const say = (t, extra = {}) => fill(t, { ...vars, ...extra })
  const id = `q:${seed}`
  const needsStanding = crosses !== null && crosses !== 'humans' ? { standing: { people: crosses, min: reserveOf(rand()) } } : null

  // Complications.
  const complications = []
  const conflicting = rand() < 0.7
  if (conflicting) complications.push('conflicting')
  const liar = rand() < 0.35
  if (liar) complications.push('liar')
  if (rand() < 0.5) complications.push('stale')
  if (rand() < 0.25) complications.push('rival')
  const deadline = rand() < 0.5
  if (deadline) complications.push('deadline')
  if (crosses !== null && crosses !== 'humans') complications.push(player.languages[crosses] === null ? 'unspoken' : 'wary')
  complications.sort()

  // Leads: every holder is someone in the giver's town, bar the bonus lead which comes from the crossed people.
  const pool = town.npcs.filter((n) => n.id !== giverNpc.id && (subject === null || n.id !== subject.npc))
  if (pool.length === 0) return null
  const holder = () => pool.length > 1 ? pool.splice((rand() * pool.length) | 0, 1)[0] : pool[0]
  const claim = (kind, place, extra = {}) => say(pick(rand, CLAIMS[family][kind]), { place: place === null ? '' : place.name, ...extra })
  const leads = []
  const addLead = (h, kind, reliability, place, extra = {}) => {
    leads.push({ id: `${id}.L${leads.length}`, holder: h.id, holderName: h.name, kind, reliability, place: place === null ? null : place.id, requires: null, text: claim(kind, place), moment: kind === 'chaff' ? 'answer.unknown' : kind === 'belief' ? 'answer.hedge' : 'witness.lead', ...extra.lead })
  }
  addLead(giverNpc, 'belief', conflicting ? 'wrong' : 'true', conflicting ? decoys[0] : target)
  addLead(holder(), pick(rand, ['saw', 'found', 'heard']), 'true', target)
  if (complications.includes('stale')) addLead(holder(), 'stale', 'stale', decoys[decoys.length - 1])
  if (liar) {
    const m = motive === null ? null : MOTIVES[pick(rand, Object.keys(MOTIVES))]
    addLead(holder(), 'lie', 'lie', decoys[0], { lead: { confess: m === null ? NO_MOTIVE_CONFESS : say(m.confess) } })
  }
  addLead(holder(), 'chaff', 'chaff', null)
  if (complications.includes('rival')) addLead(holder(), 'chaff', 'chaff', null, { lead: { text: 'Someone else has been asking after this. Do not dawdle.' } })
  if (needsStanding !== null) {
    const speakers = facts.settlements.filter((s) => s.people === crosses).flatMap((s) => s.npcs)
    if (speakers.length > 0) addLead(pick(rand, speakers), 'saw', 'true', target, { lead: { requires: { ...needsStanding, language: crosses }, moment: 'witness.lead' } })
  }

  // The world around the truth.
  const clueVars = {}
  const decoyNotes = Object.fromEntries(decoys.map((d) => [d.id, say(DECOY_NOTE[family], clueVars)]))
  const playable = (r) => client === null || ((r.fight !== true || client.fight) && (r.needs?.item === undefined || client.items.has(r.needs.item)))
  const resolutions = truth.resolutions.filter(playable).map((r) => ({ id: r.id, label: say(r.label), fight: r.fight === true, needs: r.needs ?? null, ending: r.ending }))
  if (resolutions.length < 3) return null
  if (needsStanding !== null) resolutions[0] = { ...resolutions[0], needs: resolutions[0].needs ?? needsStanding }
  const endings = {}
  for (const r of resolutions) endings[r.ending] = ending(rand, say, r.ending)
  endings.world = ending(rand, say, 'world')
  const twist = pickTwist(rand, truthId, subject, other, wild)
  const reward = pickReward(rand, giverNpc.role)
  const afterMin = LIFE[0] + ((rand() * (LIFE[1] - LIFE[0] + 1)) | 0) - (deadline ? 60 : 0) + (client === null ? 0 : Math.ceil((3 * dist(town, target)) / client.pace))

  const q = {
    id, seed, hook: hookId, truth: truthId, family, verb: truth.verb, motive, complications, twist, crosses,
    town: { id: town.id, name: town.name },
    giver: { id: giverNpc.id, name: giverNpc.name, role: giverNpc.role, pronoun: giverNpc.pronoun },
    subject, other: other === null ? null : { id: other.id, name: other.name }, thing, deliver, creature,
    target: target.id, decoys: decoys.map((d) => d.id), decoyNotes, leads,
    title: say(hook.title),
    remind: say(REMIND[family]),
    offer: [{ text: say(pick(rand, hook.plea)), mood: GIVERS[hook.giver].mood, moment: GIVERS[hook.giver].moment }, ...(motive === null ? [] : [{ text: say(pick(rand, MOTIVES[motive].plea)), mood: GIVERS[hook.giver].mood, moment: 'missing.worry' }])],
    foundText: say(truth.followsFound),
    storyText: say(pick(rand, truth.story)),
    twistText: twist === null ? null : say(pick(rand, TWIST_TEXT[twist])),
    hint: truth.itemGate === undefined ? null : truth.itemGate,
    resolutions, endings,
    exit: { id: 'world', afterMin },
    reward,
  }
  if (liar) q.offer.push({ text: say(pick(rand, LIAR_WARNING[family])), mood: GIVERS[hook.giver].mood, moment: 'answer.hedge' })
  q.signature = signature(q)
  return q
}

function ending(rand, say, endingId) {
  const e = ENDINGS[endingId]
  return { id: endingId, outcome: e.outcome, mood: e.mood, moment: e.moment, text: say(pick(rand, e.text)), writes: e.writes.map((w) => ({ ...w })) }
}

function pickTwist(rand, truthId, subject, other, wild) {
  if (truthId === 'cave-unlit') return 'unlit-story'
  if (truthId === 'leafkin-glade') return 'charm-left'
  const open = ['none']
  if (subject !== null) open.push('map-scrap')
  if (other !== null) open.push('secret-oath')
  if (wild !== undefined) open.push('grateful-creature')
  const t = pick(rand, open)
  return t === 'none' ? null : t
}

function pickReward(rand, role) {
  const r = pickW(rand, REWARDS.filter((x) => x.roles === null || x.roles.includes(role)), (x) => x.weight)
  const out = { id: r.id, kind: r.kind }
  if (r.amount !== undefined) out.amount = r.amount[0] + ((rand() * (r.amount[1] - r.amount[0] + 1)) | 0)
  if (r.item !== undefined) out.item = r.item
  if (r.flag !== undefined) out.flag = r.flag
  return out
}

const signature = (q) => [q.hook, q.truth, q.verb, q.complications.join('+'), q.twist ?? '-', q.resolutions.map((r) => r.ending).sort().join(',')].join('|')

/** Throws unless `q` is whole against `facts`: every place and holder resolves, a free lead names the target, every verb has at least three ways out with at most one fight, every ending is filled. */
export function validateQuest(q, facts) {
  const bad = (why) => { throw new Error(`quest ${q.id} (${q.signature}): ${why}`) }
  const places = placeIndex(facts)
  const npcs = new Map(facts.settlements.flatMap((s) => s.npcs.map((n) => [n.id, n])))
  for (const p of [q.target, ...q.decoys]) if (!places.has(p)) bad(`place ${p} is not in the facts`)
  if (q.decoys.includes(q.target)) bad('target is also a decoy')
  if (!npcs.has(q.giver.id)) bad('giver is not in the facts')
  if (q.subject !== null && q.subject.npc !== null && !npcs.has(q.subject.npc)) bad('subject npc is not in the facts')
  if (q.other !== null && !npcs.has(q.other.id)) bad('other is not in the facts')
  const ids = new Set()
  for (const l of q.leads) {
    if (ids.has(l.id)) bad(`duplicate lead ${l.id}`)
    ids.add(l.id)
    if (!npcs.has(l.holder)) bad(`lead ${l.id} holder ${l.holder} is not in the facts`)
    if (l.place !== null && !places.has(l.place)) bad(`lead ${l.id} names unknown place ${l.place}`)
    if (l.reliability === 'true' && l.place !== q.target) bad(`true lead ${l.id} does not name the target`)
    if (l.reliability !== 'true' && l.place === q.target) bad(`${l.reliability} lead ${l.id} names the target`)
    if (!MOMENTS.has(l.moment)) bad(`lead ${l.id} has unknown moment ${l.moment}`)
    if (l.reliability === 'lie' && typeof l.confess !== 'string') bad(`lying lead ${l.id} cannot confess`)
  }
  if (!q.leads.some((l) => l.requires === null && l.place === q.target)) bad('no free lead names the target')
  for (const d of q.decoys) if (typeof q.decoyNotes[d] !== 'string' || !q.decoyNotes[d].includes(places.get(q.target).name)) bad(`decoy ${d} does not point on to the target`)
  if (q.resolutions.length < 3) bad('fewer than three resolutions')
  if (q.resolutions.filter((r) => r.fight).length > 1) bad('more than one fight resolution')
  if (!q.resolutions.some((r) => r.needs === null && !r.fight)) bad('every peaceful resolution is gated')
  for (const r of q.resolutions) if (!(r.ending in q.endings)) bad(`resolution ${r.id} ends in unknown ${r.ending}`)
  for (const e of Object.values(q.endings)) if (!MOMENTS.has(e.moment) || /[{}]/.test(e.text)) bad(`ending ${e.id} is unfilled or has an unknown moment`)
  for (const t of [q.title, q.remind, q.foundText, q.storyText, ...q.offer.map((o) => o.text), ...q.leads.map((l) => l.text)]) if (/[{}]/.test(t)) bad(`unfilled line "${t}"`)
  if (!Number.isInteger(q.exit.afterMin) || q.exit.afterMin <= 0) bad('world exit has no whole-minute deadline')
}

// How much of a people's trust a quest crossing to them asks for.
function reserveOf(roll) {
  if (roll < HELD_BACK.sworn) return SWORN
  return roll < HELD_BACK.sworn + HELD_BACK.confidant ? CONFIDANT : STAND_OK
}

const meets = (needs, player) => needs === null || (
  (needs.item === undefined || player.items.includes(needs.item)) &&
  (needs.standing === undefined || player.standing[needs.standing.people] >= needs.standing.min) &&
  (needs.language === undefined || player.languages[needs.language] !== null)
)
/** The resolutions this player may take now; a `needs.slot` (a free Pocket slot) is the host's to check. */
export const available = (q, player) => q.resolutions.filter((r) => meets(r.needs, player))
/** Whether this player can get `lead` out of its holder now. */
export const leadOpen = (lead, player) => lead.requires === null || meets(lead.requires, player)

export const newRun = (q, minute) => ({ id: q.id, stage: 'offered', born: minute, heard: [], visited: [], resolution: null, ending: null })

/**
 * Plays one event into a run. Events: `{type:'accept'}`, `{type:'hear', lead}`, `{type:'press', lead}`, `{type:'visit', place}`, `{type:'resolve', id}`, `{type:'return'}`, `{type:'tick', minute}`. Returns `{ run, say: [{text, mood, moment}], effects: [{kind:'trust', act, subject} | {kind:'reward', reward}] }`; a run is never mutated. Stages: offered, accepted, found, resolved, done, lapsed.
 */
export function step(q, run, ev, player) {
  const bad = (why) => { throw new Error(`quest ${q.id}: ${ev.type} ${why} (stage ${run.stage})`) }
  const out = (patch, say = [], effects = []) => ({ run: { ...run, ...patch }, say, effects })
  const line = (text, moment, mood = 'neutral') => ({ text, moment, mood })
  if (ev.type === 'tick') {
    if ((run.stage === 'accepted' || run.stage === 'found') && ev.minute - run.born >= q.exit.afterMin) return out({ stage: 'lapsed', ending: 'world' })
    return out({})
  }
  switch (ev.type) {
    case 'accept':
      if (run.stage !== 'offered') bad('needs an offered quest')
      return out({ stage: 'accepted' })
    case 'hear': {
      if (run.stage !== 'accepted' && run.stage !== 'found') bad('needs an open quest')
      const lead = q.leads.find((l) => l.id === ev.lead)
      if (lead === undefined) bad(`names unknown lead ${ev.lead}`)
      if (!leadOpen(lead, player)) bad(`lead ${lead.id} is not open to this player`)
      return out({ heard: run.heard.includes(lead.id) ? run.heard : [...run.heard, lead.id] }, [line(lead.text, lead.moment)])
    }
    case 'press': {
      const lead = q.leads.find((l) => l.id === ev.lead)
      if (lead === undefined || lead.reliability !== 'lie') bad('presses a lead that is not a lie')
      const contradicted = run.heard.some((id) => { const l = q.leads.find((x) => x.id === id); return l.place !== null && l.place !== lead.place })
      if (!run.heard.includes(lead.id) || !contradicted) bad('presses a lie before it is contradicted')
      return out({}, [line(lead.confess, 'answer.nervous', 'distress')])
    }
    case 'visit': {
      if (run.stage !== 'accepted' && run.stage !== 'found') bad('needs an open quest')
      const visited = run.visited.includes(ev.place) ? run.visited : [...run.visited, ev.place]
      if (ev.place === q.target) return out({ visited, stage: 'found' }, [line(q.foundText, 'missing.found'), line(q.storyText, 'answer.sure'), ...(q.twistText === null ? [] : [line(q.twistText, 'fear.uneasy')])])
      if (q.decoys.includes(ev.place)) return out({ visited }, [line(q.decoyNotes[ev.place], 'answer.hedge')])
      return out({ visited })
    }
    case 'resolve': {
      if (run.stage !== 'found' && !(run.stage === 'accepted' && q.deliver !== null)) bad('needs the target found first')
      const r = available(q, player).find((x) => x.id === ev.id)
      if (r === undefined) bad(`takes resolution ${ev.id}, which is not open to this player`)
      return out({ stage: 'resolved', resolution: r.id, ending: r.ending })
    }
    case 'return': {
      if (run.stage === 'lapsed') return out({ stage: 'done' }, [line(q.endings.world.text, q.endings.world.moment, q.endings.world.mood)])
      if (run.stage !== 'resolved') bad('needs a resolved quest')
      const e = q.endings[run.ending]
      const subject = q.subject === null ? q.giver.name : q.subject.name
      const effects = e.writes.map((w) => ({ kind: 'trust', act: w.act, subject: w.subject === undefined ? subject : w.subject }))
      if (e.outcome !== 'betrayal') effects.push({ kind: 'reward', reward: q.reward })
      return out({ stage: 'done' }, [line(e.text, e.moment, e.mood)], effects)
    }
    default:
      return bad('is not a known event')
  }
}
