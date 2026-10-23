// A headless playthrough on the island: days out at real places (scripts/lib/island-places.mjs), fights, taming,
// levels, evolution, the Fold, towns, nests and caretakers, on the real rules modules and the roster's stats (stats.js). scripts/check-pocket-play.mjs
// asserts the game stays playable on it; scripts/sim-pocket-journey.mjs prints one.

import { PLAYER_HIT, startFight } from '../combat.js'
import { HATCH_DAYS, caretaker, leaveEgg } from '../eggs.js'
import { levelAt, mixAt, wildRoll } from '../danger.js'
import { packFor, chases } from '../encounter.js'
import { evolvesNow } from '../evolution.js'
import { Pocket, WALKING, enchanterCap, foldHeal, slotPrice } from '../pocket.js'
import { BONDED, OWN, ROTATION, START, afterFold, bound } from '../respect.js'
import { FORMS, fighter, formStats, worth } from '../stats.js'
import { playOut } from './policy.js'

// Placeholders, all open questions in evolution.md and pocket.md until tuned.
export const XP = { toNext: (level) => 8 * level, perWorth: 3, perWalkHour: 2 }
export const DAY = { recklessDanger: [0.4, 0.9], starterLevel: 5, avoidAbove: 3, dareBelow: 2, dareShare: 0.6, reach: 0.1, ambush: 0.3, encounters: 4, walkHours: 4, townEvery: 3, enchanterEvery: 10, nest: 0.7, egg: 0.75, guarded: 0.3, guardedPerTier: 0.15, condition: 0.2, coinPerWin: 6, yourSpeed: 5 }
const SHORE_M = 150 // within this of the coast the waters' forms join the land's
const REACH = [10, 20, 30, 40] // levels whose first day is reported
const HUNTS = new Set(['Hunt', 'Rage', 'Siege']) // reactions that come after you the day you take the egg

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

const FIRST = Object.values(FORMS).filter((f) => !Object.values(FORMS).some((g) => g.into === f.form))
// The forms that turn up at `place`: its biome's (the caverns' under a cave mouth), the waters' on the shore.
const formsAt = (place, tier) => {
  const biomes = new Set([place.cave ? 'caverns' : place.biome])
  if (place.coastM < SHORE_M) biomes.add('waters')
  return Object.values(FORMS).filter((F) => F.tier === tier && biomes.has(F.biome))
}
const firstOf = (family) => FIRST.find((f) => f.family === family)

/**
 * Play `days` in-game days at `places` (each with a `danger`). `style` is 'tamer' (noble while taming what it can,
 * else ruthless), 'noble' (always), 'ruthless' (never tames) or 'reckless' (ruthless, walks DAY.recklessDanger ground
 * whatever its level, avoids nothing, and only retreats when a fight stalls).
 * Returns the report; throws on any broken invariant.
 */
export function journey({ seed, days, style = 'tamer', places }) {
  if (!places.length) throw new Error('journey: no places')
  const byDanger = [...places].sort((a, b) => a.danger - b.danger)
  const r = rng(seed)
  const pick = (list) => list[Math.floor(r() * list.length)]
  const pocket = new Pocket()
  const mine = new Map()
  const reserve = style === 'tamer' ? 1 : 0 // a tamer keeps a slot open to tame into; hatchlings wait with their keeper for the next
  const enchanters = [] // one more town's enchanter met every DAY.enchanterEvery days
  let ids = 0, coin = 0, day = 0, fightSeed = seed * 1000
  const carried = [], left = []
  const rep = { days, style, dangers: [], fights: 0, packs: 0, avoided: 0, won: 0, fled: 0, blackouts: 0, chaseHits: 0, skipped: 0, reached: {}, tameFights: 0, tameEnds: { tamed: 0, wildFled: 0, spent: 0, youFled: 0, blackout: 0, other: 0 }, tameTries: 0, tamed: 0, tameFailed: 0, disobeyed: 0, evolved: [], slotsBought: 0, eggs: { found: 0, left: 0, hatched: 0, swapped: 0, kept: 0, failed: 0 }, log: [] }
  const note = (s) => rep.log.push(`day ${day}: ${s}`)

  const add = (form, level, respect) => {
    const id = `m${++ids}`
    const s = formStats(form, level)
    mine.set(id, { id, form, level, xp: 0, maxHp: s.maxHp, hp: s.maxHp, respect, lastWith: day })
    pocket.seal(id, form)
    if (pocket.six.has(id) && pocket.walking.size < WALKING) pocket.callOut(id)
    return id
  }
  const restat = (c, heal) => {
    c.maxHp = formStats(c.form, c.level).maxHp
    if (heal) c.hp = c.maxHp
  }
  const gainXp = (c, xp) => {
    c.xp += xp
    while (c.level < 100 && c.xp >= XP.toNext(c.level)) { c.xp -= XP.toNext(c.level); c.level++; restat(c, true) }
    for (const L of REACH) if (c.level >= L && !(L in rep.reached)) rep.reached[L] = day
  }
  const partyLevel = () => Math.max(...[...pocket.six].map((id) => mine.get(id).level))
  const fit = (c) => c.hp >= c.maxHp / 2

  // Who walks beside you: the three healthiest-levelled of the six; the hurt rest in the Fold.
  const rewalk = () => {
    for (const id of [...pocket.walking]) pocket.recall(id)
    const ready = [...pocket.six].map((id) => mine.get(id)).filter(fit).sort((a, b) => b.level - a.level)
    for (const c of ready.slice(0, WALKING)) pocket.callOut(c.id)
  }

  const fight = (wildForms, why) => {
    const out = [...pocket.walking].map((id) => mine.get(id)).filter((c) => c.hp > 0 && fit(c)).slice(0, wildForms.length)
    if (out.length === 0) { rep.skipped++; return null }
    rep.fights++
    for (const id of pocket.six) {
      const c = mine.get(id)
      if (day - c.lastWith >= ROTATION.unseenDays) for (const o of mine.values()) o.respect = bound(o.respect + ROTATION.gain)
      c.lastWith = day
    }
    const lone = wildForms.length === 1
    if (!lone) rep.packs++
    const intent = style === 'reckless' ? 'reckless' : style !== 'ruthless' && lone && pocket.free > 0 && !pocket.held().has(wildForms[0].form) ? 'tame' : style === 'noble' ? 'noble' : 'ruthless'
    const six = [...pocket.six].map((id) => mine.get(id)).map((c) => fighter(c.id, c.form, c.level, { hp: c.hp, respect: c.respect }))
    const wild = wildForms.map((w, i) => fighter(`w${i}`, w.form, w.level))
    const f = startFight({
      seed: fightSeed++,
      players: [{ id: 'you', side: 'A', stance: intent === 'ruthless' || intent === 'reckless' ? 'ruthless' : 'noble', freeSlot: pocket.free > 0, six, out: out.map((c) => c.id) }],
      wild,
    })
    playOut(f, new Map([['you', intent]]))
    if (intent === 'tame') {
      rep.tameFights++
      const w = f.creatures.get('w0')
      const end = f.players.get('you').hp === 0 ? 'blackout' : w.gone === 'tamed' ? 'tamed' : f.players.get('you').fled ? 'youFled' : w.gone === 'fled' ? 'wildFled' : w.gone === 'spent' ? 'spent' : 'other'
      rep.tameEnds[end]++
      note(`tame try on a level-${w.level} ${w.form} with ${out.map((c) => `L${c.level} ${c.hp}/${c.maxHp}`).join('/')} out: ${end} in ${f.round} rounds`)
    }
    for (const e of f.log) {
      if (e.type === 'disobey') rep.disobeyed++
      if (e.type === 'tamed' || e.type === 'tame-failed') rep.tameTries++
      if (e.type === 'tame-failed') rep.tameFailed++
    }
    for (const fc of f.creatures.values()) if (fc.owner === 'you') Object.assign(mine.get(fc.id), { hp: fc.hp, respect: fc.respect })
    const you = f.players.get('you')
    if (you.hp === 0) {
      rep.blackouts++
      note(`blacked out to ${wildForms.map((w) => w.form).join(', ')} (${why}); woke in town`)
      for (const c of mine.values()) c.hp = c.maxHp
    } else if (you.fled) {
      rep.fled++
      for (const w of f.creatures.values()) if (w.side === 'wild' && w.hp > 0 && chases({ ...w, groundSpeed: w.speed / 8 }, DAY.yourSpeed)) rep.chaseHits += PLAYER_HIT[w.tier]
    } else if (f.winner === 'players') {
      rep.won++
      coin += DAY.coinPerWin
      const fought = [...f.creatures.values()].filter((c) => c.owner === 'you' && c.fought && c.gone !== 'spent')
      const xp = wild.reduce((s, w) => s + worth(w) * XP.perWorth, 0)
      for (const c of fought) gainXp(mine.get(c.id), Math.ceil(xp / fought.length))
    }
    const t = [...f.creatures.values()].find((c) => c.gone === 'tamed')
    if (t) {
      rep.tamed++
      const id = add(t.form, t.level, f.wildRespect.get(t.id).get('you'))
      mine.get(id).hp = t.hp
      note(`tamed a level-${t.level} ${t.form} at ${mine.get(id).respect} Respect`)
    }
    rewalk()
    return f
  }

  // The day's ground: a place within DAY.reach under the most danger the party dares, where DAY.dareShare of what turns
  // up sits DAY.dareBelow or more under its level; the safest places when nothing is that tame.
  const ground = () => {
    if (style === 'reckless') return pick(byDanger.filter((p) => p.danger >= DAY.recklessDanger[0] && p.danger <= DAY.recklessDanger[1]))
    const easy = (d) => Object.entries(mixAt(d)).reduce((s, [t, w]) => s + (t !== 'A' && levelAt(t, d) <= partyLevel() - DAY.dareBelow ? w : 0), 0)
    let dare = 0
    for (let d = 0.01; d <= 1; d += 0.01) if (easy(d) >= DAY.dareShare) dare = d
    const fits = byDanger.filter((p) => p.danger <= dare && p.danger >= dare - DAY.reach)
    return pick(fits.length ? fits : byDanger.slice(0, 50))
  }

  // What turns up is the place's roll, not your level: you steer clear of what looks too big, unless it's fierce and
  // finds you first. The sim has no apexes, so a careful player counts one as steered clear of.
  const encounter = (place) => {
    const { tier, level } = wildRoll(place.danger, r)
    if (tier === 'A' && style !== 'reckless') { rep.avoided++; return null }
    const lead = pick(formsAt(place, tier))
    if (style !== 'reckless' && level > partyLevel() + DAY.avoidAbove && !(lead.temperament === 'fierce' && r() < DAY.ambush)) { rep.avoided++; return null }
    const near = []
    for (let i = 1; i < lead.pack; i++) if (r() < 0.4) near.push({ id: `n${i}`, family: lead.family, x: r() * 30 - 15, z: r() * 30 - 15 })
    const pack = packFor({ id: 'lead', family: lead.family, x: 0, z: 0 }, near, { x: 0, z: 0 })
    return fight(pack.map(() => ({ form: lead.form, level })), 'wild')
  }

  const nest = (place) => {
    const { tier, level } = wildRoll(place.danger, r)
    const parents = formsAt(place, tier).filter((F) => F.egg)
    if (!parents.length || level > partyLevel() + 10) return // none of that tier lays here, or too strong to go near
    const parent = pick(parents)
    const egg = firstOf(parent.family)
    if (r() >= DAY.egg) return // an empty nest
    rep.eggs.found++
    if (r() < DAY.guarded + DAY.guardedPerTier * tierRank(tier)) {
      const f = fight([{ form: parent.form, level }], 'a guarded nest')
      if (!f || f.winner !== 'players') return
    } else if (HUNTS.has(parent.egg)) fight([{ form: parent.form, level }], `${parent.egg} for a taken egg`)
    carried.push({ form: egg.form, seed: Math.floor(r() * 2 ** 32) })
    note(`took a ${egg.form} egg`)
  }

  const town = () => {
    for (const c of mine.values()) c.hp = c.maxHp
    for (const e of [...left]) {
      if (e.due > day) continue
      if (e.outcome === 'hatched' || e.outcome === 'swapped') {
        if (pocket.free <= reserve) continue // it waits with the keeper until you have a slot
        const form = e.outcome === 'swapped' ? pick(FIRST.filter((f) => f.egg && tierRank(f.tier) <= tierRank(FORMS[e.form].tier) && f.form !== e.form)).form : e.form
        add(form, 1, START.hatchling)
        note(`collected a ${form} hatchling${e.outcome === 'swapped' ? ` (swapped for the ${e.form})` : ''}`)
      } else note(`the ${e.form} egg ${e.outcome === 'kept' ? 'was kept from you' : 'never hatched'}`)
      rep.eggs[e.outcome]++
      left.splice(left.indexOf(e), 1)
    }
    while (carried.length) {
      const egg = carried.shift()
      const k = caretaker(coin >= 30 ? 'alchemist' : 'villager', (seed * 31 + day) >>> 0)
      coin -= k.fee
      left.push({ ...egg, due: day + HATCH_DAYS[FORMS[egg.form].tier], outcome: leaveEgg(k, 50, egg.seed) })
      rep.eggs.left++
    }
    while (enchanters.length < 1 + Math.floor(day / DAY.enchanterEvery)) enchanters.push({ sold: 0, relics: 0 })
    for (const e of enchanters) while (pocket.free <= reserve && e.sold < enchanterCap(e.relics) && coin >= slotPrice(pocket.slots + 1)) { coin -= pocket.buySlot(e); rep.slotsBought++ }
    pocket.retune([...mine.values()].sort((a, b) => b.level - a.level).slice(0, 6).map((c) => c.id))
    rewalk()
  }

  const starter = pick(FIRST.filter((f) => f.biome === 'forest' && (f.tier === 'H' || f.tier === 'C')))
  add(starter.form, DAY.starterLevel, START.starter)
  note(`set out with a ${starter.form}`)

  for (day = 1; day <= days && mine.size > 0; day++) {
    const place = ground()
    rep.dangers.push(place.danger)
    for (let i = 0; i < DAY.encounters && mine.size > 0; i++) encounter(place)
    if (mine.size > 0 && r() < DAY.nest) nest(place)
    for (const c of mine.values()) {
      if (pocket.walking.has(c.id)) {
        c.respect = bound(c.respect + OWN.walkPerDay + OWN.talk)
        gainXp(c, DAY.walkHours * XP.perWalkHour)
        const F = FORMS[c.form]
        if (F.into && evolvesNow({ level: c.level, into: FORMS[F.into].tier, out: true, fighting: false, condition: F.by === 'bonded' ? c.respect >= BONDED : r() < DAY.condition })) {
          rep.evolved.push(`${c.form} -> ${F.into}`)
          note(`${c.form} evolved into ${F.into} at level ${c.level}`)
          c.form = F.into
          pocket.evolved(c.id, c.form)
          restat(c, true)
        }
      } else {
        c.respect = afterFold(c.respect, 1)
        c.hp = foldHeal(c.hp, c.maxHp, 24)
      }
    }
    if (day % DAY.townEvery === 0) town()
    else rewalk()
  }
  if (mine.size === 0) rep.stranded = day
  rep.coin = coin
  rep.slots = pocket.slots
  rep.held = [...pocket.held()].sort()
  rep.creatures = [...mine.values()].map((c) => ({ form: c.form, level: c.level, respect: c.respect }))
  return rep
}

const tierRank = (t) => 'HCSFA'.indexOf(t)
