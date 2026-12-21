// A headless playthrough from the first minute (design/pocket/systems/playtest-sim.md): the opening at the cove, the starting ring, the road to the first town, then ground after ground up the danger ladder, on the real rules modules (Party, FieldFight, spawn, the shops' economy, the egg book, the main quest) at real island places (sim/world.js). One play-minute is one in-world hour (src/clock.js). scripts/check-pocket-play.mjs asserts the difficulty bands on it; scripts/sim-pocket-journey.mjs prints one.

import { PLAYER_HIT, PLAYER_HP, startFight } from '../combat.js'
import { levelAt, mixAt } from '../danger.js'
import { eggAt, collect, deposit, emptyBook, HUNTS, pickUp, reactionOf } from '../egg-book.js'
import { createClearing, defeatGuardian, deposit as pourSeed, guardianOf, pressure, takeSeed } from '../clearing.js'
import { packFor } from '../encounter.js'
import { evolvesNow } from '../evolution.js'
import { FieldFight } from '../field.js'
import { INN, SLOT_RELIC } from '../items/index.js'
import { KEEP_RESPECT, PIECE_TIER, createMain, record } from '../quests/main.js'
import { BONDED, START } from '../respect.js'
import { FORMS, fighter, formStats } from '../stats.js'
import { reactionOf as reactsTo } from '../habitat.js'
import { SPAWN } from '../spawn.js'
import { afterWin, partyOf, spoilsOf } from '../trainers.js'
import { WARM } from '../trust.js'
import { CLOCK, celestial } from '../../clock.js'
import { mulberry32 } from '../../sim/mathx.js'
import { COIN_PER_WIN } from '../../v2/fight/session.js'
import { Party, STARTER_LEVEL, STARTER_RESPECT, starterForm } from '../../v2/fight/party.js'
import { EAT } from '../../v2/eating.js'
import { TEND_FEE, buySlot, createPurse, give, openShop, receive, rest, slotOffer, tend } from '../../v2/shops/economy.js'
import { rolesOf } from '../../v2/shops/roles.js'
import { SLEEP } from '../../v2/vitals.js'
import { STOCK, brewBench, forage, sellSpare, startKit, stockUp } from './kit.js'
import { TAME_ABOVE, playField } from './policy.js'

// The pacing of a playthrough, in play-minutes and metres. These are the sim's own: how a player spends a minute, not the game's rules.
export const PLAY = {
  speed: 5, stepMin: 0.2, setupMin: 0.4, roundMin: 0.12, gatherMin: 0.3, wakeMin: 1, restMin: 0.5, hermitMin: 4,
  cellR: 192, stint: 10, reachM: 2500, townEveryMin: 30, hpTown: 35, forageShare: 0.25, bite: EAT.heal, chaseHits: 1,
  trainerPerM: 0.5 / 1500, trainerMax: 3, recklessDanger: [0.4, 0.9], avoidAbove: 3, dareBelow: 1, dareShare: 0.5, reach: 0.1, ambush: 0.3,
  finaleLevel: 100, finaleTries: 40, seedsPerTrip: 5,
  skirtMin: 0.1, hurtBelow: 0.6, ringLevel: 5, ringMax: 15, hermitAt: 60, condition: 0.2, eggCap: 3, sampleMin: 5, reserveCoin: INN.room,
}

const BANDS = [0.2, 0.4, 0.6]
export const bandOf = (danger) => BANDS.findIndex((b) => danger < b) < 0 ? BANDS.length : BANDS.findIndex((b) => danger < b)
export const BAND_LABELS = ['0-.2', '.2-.4', '.4-.6', '.6-1']

// What the sim cannot reach, so the report says so instead of the numbers implying it did.
export const GAPS = [
  'swimmers: the sim has no water, so water families never spawn',
  'cover, slope and snow line are stand-ins from 100 m hash noise (world.js), not the bake',
  'the ladder steers clear of apexes; the finale (journey option `finale`) fires the six apex-tamed events without playing the apex quests, and starts from a stand-in party (six top-tier forms at PLAY.finaleLevel, fully evolved), since the ladder does not reach it',
  'peoples, language, phrasebooks, side quests and the Rememberers are not played: the finale fires their quest events',
  'labyrinth and plinth loot, wreck salvage and the Fold swap menu are not played',
  'treasure chests are not on its map: she finds a ground\'s builder relic on her first stint there, and none of what else its chests hold',
  'the finale plays Guardian fights and seed trips on the real rules but not the zone strain, the wild creatures hostile inside a zone, or peers',
  'the flare gun is not crafted, so the flare beat stays open',
  'recipes taught by peoples are not learned: only the start recipes and experiments',
  'the enchanter retune fee and the inn meal are not bought',
  'trainers fight on the straight line between towns, not on roads',
]

const BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const TIERS = 'HCSFA'

/**
 * Play `minutes` play-minutes on `world` (sim/world.js). `style` is 'tamer' (noble while taming what it can, else ruthless), 'noble' (noble, tames what it can), 'ruthless' (never tames) or 'reckless' (ruthless, walks danger PLAY.recklessDanger whatever its level, avoids nothing, uses no potions, only runs when a fight stalls). Returns the report; throws on any broken invariant.
 */
export function journey({ seed, minutes, style = 'tamer', world, finale = false }) {
  const r = mulberry32(seed)
  const CELL = 'cell' in world ? world.cell : SPAWN.cell
  const pick = (list) => list[Math.floor(r() * list.length)]
  const party = new Party()
  const S = startKit(createPurse())
  const book = { v: emptyBook() }
  const searched = new Set() // the grounds whose builder relic she has found
  const reserve = style === 'tamer' ? 1 : 0
  const rep = {
    seed, style, minutes, firsts: {}, curve: [], fights: [], gold: { win: 0, trainer: 0, sold: 0, found: 0 }, spent: { potion: 0, flask: 0, tend: 0, inn: 0, slot: 0, egg: 0 },
    potions: { bought: {}, brewed: {}, used: {} }, forage: 0, bites: 0, nights: 0, trips: 0, avoided: 0, skirted: 0, skipped: 0, tamed: 0, tameTries: 0, evolved: [], slotsBought: 0,
    trainers: { met: 0, won: 0 }, seek: { steps: 0, groups: 0, resting: 0 }, eggs: { found: 0, left: 0, hatched: 0, swapped: 0, kept: 0, failed: 0 }, log: [],
  }
  const T = { play: 0, hours: CLOCK.startHour }
  let hp = PLAYER_HP, standing = 0, fightSeed = seed * 1000, main = createMain(), restTown = null, lastTown = 0, ids = 0
  let pos = { ...world.opening }
  const visited = new Set()
  const day = () => Math.floor(T.hours / 24)
  const time = () => ({ day: day(), hour: T.hours % 24 })
  const isNight = () => celestial(T.hours, CLOCK.latitude, CLOCK.declination).elevDeg <= 0
  // Sleep skips 8 h, which can leave the sun still down; a night is slept through once (night n runs from noon n to noon n+1).
  let sleptNight = null
  const needsBed = () => isNight() && Math.floor((T.hours - 12) / 24) !== sleptNight
  const note = (s) => rep.log.push(`${T.play.toFixed(1).padStart(6)}m d${day()}: ${s}`)
  const first = (k) => { if (!(k in rep.firsts)) rep.firsts[k] = +T.play.toFixed(2) }
  const quest = (ev) => { main = record(main, { ...ev, minute: Math.floor(T.play) }).main }
  const topLevel = () => Math.max(0, ...[...party.creatures.values()].map((c) => c.level))
  const partyLevel = () => Math.max(0, ...[...party.pocket.six].map((id) => party.get(id).level))
  let nextSample = 0
  const sample = () => {
    if (T.play < nextSample) return
    nextSample = T.play + PLAY.sampleMin
    rep.curve.push({ min: +T.play.toFixed(1), level: topLevel(), hp, coin: S.purse.coins, held: party.creatures.size })
  }
  const spend = (min) => {
    T.play += min
    T.hours += min
    party.tick(T.hours)
    for (const l of [5, 10, 20, 30, 40, 60]) if (topLevel() >= l) first(`level${l}`)
    sample()
  }
  const kit = { count: (id) => S.purse.items[id] ?? 0, take: (id) => { S.purse = give(S.purse, { [id]: -1 }); rep.potions.used[id] = (rep.potions.used[id] ?? 0) + 1 } }
  const earn = (k, n) => { S.purse = give(S.purse, {}, n); rep.gold[k] += n }
  const pay = (k, n) => { S.purse = give(S.purse, {}, -n); rep.spent[k] += n }

  // Travel `to` over `legs`: time at PLAY.speed, and the wild groups and trainers on the way, cell by cell along the line.
  // A world with `legs` (sim/room-world.js) routes the walk door to door through its rooms, a leg's `door` is a Guardian to beat to pass and its `room` is announced to the world on arrival; returns false when a Guardian stops her.
  const travel = (to, opts = {}) => {
    for (const leg of world.legs ? world.legs(pos, to) : [to]) if (!walk(leg, opts)) return false
    return true
  }
  const gate = (door) => {
    if (world.beaten(door.id)) return true
    const out = fightOver([door.member], { danger: Math.min(1, door.member.level / 60), untameable: true, why: `Guardian ${door.id}`, at: door.at })
    if (out.result !== 'won') { world.failed(door.id); return false }
    world.beat(door.id)
    first(`guardian:${door.id}`)
    return true
  }
  const walk = (to, { road = false }) => {
    const from = pos, d = dist(from, to), n = Math.max(1, Math.ceil(d / CELL))
    const dang = road ? world.roadDanger(from, to) : null
    let trainers = 0
    if (road) for (let u = r(); trainers < PLAY.trainerMax && u < 1 - Math.exp(-PLAY.trainerPerM * d); u = 1) trainers++
    for (let k = 1; k <= n; k++) {
      pos = { x: from.x + ((to.x - from.x) * k) / n, z: from.z + ((to.z - from.z) * k) / n }
      spend(d / n / PLAY.speed / 60)
      const i = Math.floor(pos.x / CELL), j = Math.floor(pos.z / CELL)
      const g = world.surfaceGroup(i, j, time(), road)
      if (g) rep.seek.groups++
      if (g && g.active) meet(g, i, j, `${i},${j},${day()}`, false)
    }
    for (let t = 0; t < trainers; t++) trainerFight(dang)
    if (to.door && !gate(to.door)) return false
    if (to.room !== undefined) for (const ev of world.arrive(to.room, to)) first(ev)
    return true
  }

  // A fight over `members` (wild [{ form, level }]). Returns { result: 'won' | 'fled' | 'blackout' | 'stalled' | 'nobody', tamed, fight }.
  const fightOver = (members, { danger, trainer = false, untameable = false, why, at }) => {
    const out = party.out(Math.min(members.length, 3))
    if (out.length === 0) { rep.skipped++; return { result: 'nobody', tamed: null } }
    party.rotate(day())
    const lone = members.length === 1
    const intent = style === 'reckless' ? 'reckless' : !trainer && !untameable && style !== 'ruthless' && lone && party.free > 0 && !party.pocket.held().has(members[0].form) && members[0].level <= topLevel() + TAME_ABOVE ? 'tame' : style === 'noble' ? 'noble' : 'ruthless'
    const wild = members.map((m, i) => fighter(`w${i}`, m.form, m.level))
    const f = startFight({ seed: fightSeed++, players: [{ id: 'you', side: 'A', stance: intent === 'ruthless' || intent === 'reckless' ? 'ruthless' : 'noble', freeSlot: party.free > 0 && !trainer && !untameable, six: party.six(), out }], wild, corrupt: untameable })
    f.players.get('you').hp = hp
    const ff = new FieldFight({ fight: f, pid: 'you', at })
    const hpBefore = hp
    const chasers = playField(ff, intent, style === 'reckless' ? null : kit)
    const res = ff.result()
    const settled = party.settle(f, res, wild, 'you')
    spend(PLAY.setupMin + f.round * PLAY.roundMin)
    hp = f.players.get('you').hp
    for (const c of chasers) hp = Math.max(1, hp - PLAY.chaseHits * PLAYER_HIT[c.tier])
    let result = 'stalled'
    if (settled.blackout) {
      result = 'blackout'
      hp = PLAYER_HP
      const t = restTown ?? world.nearestTown(pos)
      pos = { x: t.x, z: t.z }
      spend(PLAY.wakeMin)
      note(`blacked out to ${members.map((m) => `L${m.level} ${m.form}`).join(', ')} (${why}); woke in ${t.id}`)
    } else if (res.fled) result = 'fled'
    else if (res.winner === 'players') {
      result = 'won'
      first(trainer ? 'trainerWin' : 'win')
      const coins = Math.round(COIN_PER_WIN * (1 + 1.5 * danger))
      earn(trainer ? 'trainer' : 'win', coins)
    }
    if (intent === 'tame') rep.tameTries++
    if (settled.tamed !== null) {
      rep.tamed++
      first('tame')
      note(`tamed a level-${party.get(settled.tamed).level} ${party.get(settled.tamed).form} at ${Math.round(party.get(settled.tamed).respect)} Respect`)
    }
    rep.fights.push({ min: +T.play.toFixed(2), hour: Math.floor(T.play / 60), band: bandOf(danger), danger: +danger.toFixed(2), tier: members[0].tier ?? FORMS[members[0].form].tier, level: members[0].level, size: members.length, result, tame: intent === 'tame', tamed: settled.tamed !== null, trainer, rounds: f.round, hpBefore, hpAfter: hp, mine: topLevel() })
    sample()
    return { result, tamed: settled.tamed, fight: f }
  }

  // A wild group met in cell (i, j) (wild-world.js reactions): a `stalk` predator that notices her forces the fight; prey (`flee`) and `ignore`/`display` groups she can walk around; `defend` holds its ground unless she walks up to it (`seeking`). A fight she can skirt she takes only when fit and funded, and only to tame (a lone unheld form) or, while seeking, to level.
  const meet = (g, i, j, key, seeking) => {
    if (visited.has(key)) return
    visited.add(key)
    const lead = g.members[0], lf = FORMS[lead.form]
    const reaction = reactsTo(g.family, lead.form)
    const hunted = g.nest?.egg && g.nest.guarded === false && HUNTS.has(reactionOf(g.family))
    const wantsEgg = g.nest?.egg && book.v.carried.length + book.v.left.length < PLAY.eggCap && style !== 'reckless'
    if (style !== 'reckless') {
      const big = lead.tier === 'A' || lead.level > partyLevel() + PLAY.avoidAbove
      if (big && !(lf.temperament === 'fierce' && r() < PLAY.ambush)) { rep.avoided++; return }
      const forced = reaction === 'stalk' || (reaction === 'defend' && seeking)
      const tames = style !== 'ruthless' && g.members.length === 1 && party.free > 0 && !party.pocket.held().has(lead.form)
      const fit = hp >= PLAYER_HP * PLAY.hurtBelow && party.out(1).length > 0
      if (!forced && !wantsEgg && !(fit && (tames || seeking))) { rep.skirted++; spend(PLAY.skirtMin); return }
    }
    const members = packOf(g)
    const at = { x: lead.x, z: lead.z }
    if (wantsEgg && !g.nest.guarded) {
      takeEgg(g, i, j)
      if (hunted) fightOver(members, { danger: g.danger, why: 'a taken egg', at })
      return
    }
    const out = fightOver(members, { danger: g.danger, why: 'wild', at })
    if (wantsEgg && g.nest.guarded && out.result === 'won') takeEgg(g, i, j)
  }
  const packOf = (g) => {
    const you = { x: g.members[0].x + 12, z: g.members[0].z }
    const near = g.members.slice(1).map((m, k) => ({ id: `n${k + 1}`, family: g.family, x: m.x, z: m.z }))
    return packFor({ id: 'n0', family: g.family, x: g.members[0].x, z: g.members[0].z }, near, you).map((p) => g.members[Number(p.id.slice(1))])
  }
  const takeEgg = (g, i, j) => {
    book.v = pickUp(book.v, eggAt(seed, i, j, day(), g.nest))
    rep.eggs.found++
    note(`took a ${g.nest.form} egg`)
  }

  const trainerFight = (dang) => {
    rep.trainers.met++
    const party3 = partyOf(r, dang)
    const topTier = party3.reduce((t, p) => (TIERS.indexOf(p.tier) > TIERS.indexOf(t) ? p.tier : t), 'H')
    const lead = { x: pos.x, z: pos.z }
    if (style !== 'reckless' && party3.some((p) => p.level > partyLevel() + PLAY.avoidAbove + 2)) { rep.avoided++; return }
    const out = fightOver(party3, { danger: dang.danger, trainer: true, why: 'a trainer', at: lead })
    if (out.result !== 'won') return
    rep.trainers.won++
    standing = afterWin(standing, style === 'ruthless' || style === 'reckless' ? 'ruthless' : 'noble')
    S.purse = receive(S.purse, spoilsOf(seed, { id: `sim${ids++}`, topTier }, day()))
  }

  // Seek `ground` for a stint: cells near its centre, one step each, a forage stop now and then.
  const hunt = (ground) => {
    const spot = `${ground.x},${ground.z}`
    if (!searched.has(spot)) {
      searched.add(spot)
      S.purse = receive(S.purse, [{ item: SLOT_RELIC, n: 1 }])
    }
    for (let k = 0; k < PLAY.stint && T.play < minutes; k++) {
      spend(PLAY.stepMin)
      rep.seek.steps++
      let g, key
      if (ground.cave) {
        const c = Math.floor(r() * 16)
        g = world.caveGroup(ground, c, time())
        key = `c${ground.index},${c},${day()}`
      } else {
        const x = ground.x + (r() * 2 - 1) * PLAY.cellR, z = ground.z + (r() * 2 - 1) * PLAY.cellR
        const i = Math.floor(x / CELL), j = Math.floor(z / CELL)
        g = world.surfaceGroup(i, j, time())
        key = `${i},${j},${day()}`
        if (g) { g.i = i; g.j = j }
      }
      if (g) rep.seek.groups++
      if (g && g.active) meet(g, g.i ?? 0, g.j ?? 0, key, true)
      else if (r() < PLAY.forageShare) gather(ground)
      if (needTown()) return
    }
  }
  const gather = (ground) => {
    spend(PLAY.gatherMin)
    forage(S, { seed, ground: { ...ground, biome: ground.biome, coastM: ground.coastM ?? Infinity }, day: day(), rand: r, key: [Math.floor(pos.x / 8), Math.floor(pos.z / 8)] })
    rep.forage++
    if (hp < PLAYER_HP) { hp = Math.min(PLAYER_HP, hp + PLAY.bite); rep.bites++ }
  }

  const needTown = () => hp < PLAY.hpTown || party.out(1).length === 0 || (T.play - lastTown >= PLAY.townEveryMin && S.purse.coins >= 20)
  const townsWith = (role) => world.towns.filter((t) => role in rolesOf(t))
  const nearest = (list) => list.reduce((b, t) => (dist(t, pos) < dist(b, pos) ? t : b), list[0])

  // A town's shops: sell what she does not want, brew, stock potions, tend and house her party, buy slots, leave and collect eggs, and sleep when it is night.
  const visitTown = (town) => {
    travel(town, { road: true })
    rep.trips++
    lastTown = T.play
    first('town')
    if (town === world.near[0]) quest({ type: 'village-reached' })
    if (town === world.near[1]) quest({ type: 'maker-village-reached' })
    const roles = rolesOf(town)
    const open = (role) => (role in roles ? openShop(role, { seed: (seed * 131 + Number(town.id.slice(4)) * 17 + roles[role]) >>> 0, day: day(), trust: standing, biome: town.biome }) : null)
    const trader = open('trader'), alch = open('alchemist')
    if (alch) {
      for (const p of brewBench(S, trader).brewed) rep.potions.brewed[p] = (rep.potions.brewed[p] ?? 0) + 1
      rep.spent.flask += S.flasks
      S.flasks = 0
    }
    for (const shop of [alch, trader]) if (shop) rep.gold.sold += sellSpare(S, shop).coin
    if ('handler' in roles && S.purse.coins >= TEND_FEE && [...party.creatures.values()].some((c) => c.hp < c.maxHp * 0.7)) {
      S.purse = tend(S.purse)
      rep.spent.tend += TEND_FEE
      party.healAll()
    }
    if ('enchanter' in roles) {
      for (;;) {
        const o = slotOffer(S.purse, party.pocket)
        if (party.free > 1 || !o.relic || S.purse.coins - o.fee < PLAY.reserveCoin) break // one spare, so the next tame needs no walk back
        S.purse = buySlot(S.purse, party.pocket)
        rep.spent.slot += o.fee
        rep.slotsBought++
        quest({ type: 'slot-bought' })
      }
      party.retuneBest()
    }
    if (alch) {
      const before = S.purse.coins
      for (const [id, n] of Object.entries(stockUp(S, alch, PLAY.reserveCoin).bought)) rep.potions.bought[id] = (rep.potions.bought[id] ?? 0) + n
      rep.spent.potion += before - S.purse.coins
    }
    eggsAt(town, roles)
    if (needsBed() && 'innkeeper' in roles && S.purse.coins >= INN.room) sleep(town)
  }

  const eggsAt = (town, roles) => {
    const b = book.v
    for (let k = b.left.length - 1; k >= 0; k--) {
      const l = b.left[k]
      if (l.keeper !== town.id || l.due > day()) continue
      if (party.free <= reserve && (l.outcome === 'hatched' || l.outcome === 'swapped')) continue
      const c = collect(book.v, k, day())
      book.v = c.book
      rep.eggs[c.outcome]++
      if (c.hatchling !== null) party.add(c.hatchling, 1, START.hatchling)
      note(`egg ${c.outcome}${c.hatchling ? `: a ${c.hatchling} hatchling` : ''}`)
    }
    while (book.v.carried.length > 0) {
      const kind = 'alchemist' in roles ? 'alchemist' : 'villager'
      const d = deposit(book.v, 0, { key: town.id, kind, seed: (seed * 31 + day()) >>> 0 }, 50, day())
      if (d.left.fee > S.purse.coins) break
      book.v = d.book
      pay('egg', d.left.fee)
      rep.eggs.left++
    }
  }

  const sleep = (town) => {
    S.purse = rest(S.purse, { dead: false, heal: () => { hp = PLAYER_HP } })
    rep.spent.inn += INN.room
    rep.nights++
    restTown = town
    sleptNight = Math.floor((T.hours - 12) / 24)
    T.hours += SLEEP.hours
    party.tick(T.hours)
    spend(PLAY.restMin)
  }

  const heal = () => {
    const tendTown = S.purse.coins >= TEND_FEE && [...party.creatures.values()].some((c) => c.hp < c.maxHp * 0.7) ? nearest(townsWith('handler')) : null
    visitTown(tendTown ?? nearest(world.towns))
    // Broke and still hurt: forage for bites and for stock to sell to the next town visit's tend fee; the Fold heals the benched.
    const here = world.site(pos.x, pos.z)
    for (let k = 0; k < 30 && T.play < minutes && (hp < PLAY.hpTown || party.out(1).length === 0); k++) gather(here)
  }

  const evolve = () => {
    for (const c of party.creatures.values()) {
      const F = FORMS[c.form]
      if (!F.into || FORMS[F.into].tier === 'A' || c.evoDay === day()) continue
      c.evoDay = day()
      if (!evolvesNow({ level: c.level, into: FORMS[F.into].tier, out: party.pocket.walking.has(c.id), fighting: false, condition: F.by === 'bonded' ? c.respect >= BONDED : r() < PLAY.condition })) continue
      rep.evolved.push(`${c.form} -> ${F.into}`)
      first('evolution')
      note(`${c.form} evolved into ${F.into} at level ${c.level}`)
      c.form = F.into
      party.pocket.evolved(c.id, c.form)
      c.maxHp = formStats(c.form, c.level).maxHp
      c.hp = c.maxHp
    }
  }

  // The ground for this stint: within reach, under the most danger the party dares (DAY.dareShare of what turns up sits dareBelow or more under its level).
  const groundNow = () => {
    const { goals, ladder } = world.grounds ? world.grounds(partyLevel()) : { goals: [], ladder: world.byDanger }
    if (goals.length && style !== 'reckless') return nearest(goals)
    if (style === 'reckless') return pick(world.byDanger.filter((p) => p.danger >= PLAY.recklessDanger[0] && p.danger <= PLAY.recklessDanger[1]))
    const easy = (d) => Object.entries(mixAt(d)).reduce((s, [t, w]) => s + (t !== 'A' && levelAt(t, d) <= partyLevel() - PLAY.dareBelow ? w : 0), 0)
    let dare = 0
    for (let d = 0.01; d <= 1; d += 0.01) if (easy(d) >= PLAY.dareShare) dare = d
    const under = ladder.filter((p) => p.danger <= dare)
    const near = under.filter((p) => p.danger >= dare - PLAY.reach && dist(p, pos) <= PLAY.reachM)
    return near.length ? pick(near) : under.length ? nearest(under.slice(-60)) : ladder[0]
  }

  // --- the finale: the six apexes, the Guardians and their seeds, the Vault, the keystone (design/pocket/quests/ending.md). Peoples are fired as quest events, not played.
  const walkPeople = (p, tier) => {
    for (const ev of [{ type: 'people-met', people: p }, { type: 'language-gap', people: p }, { type: 'phrasebook-found', people: p, tier: 'basic' }, { type: 'befriended', people: p }, { type: 'standing', people: p, value: WARM }, { type: 'leader-met', people: p }]) quest(ev)
    if (p !== 'bonewardens') quest({ type: 'crisis-solved', people: p })
    if (p !== 'bonewardens') quest({ type: 'piece', people: p, tier })
  }
  const restore = () => { party.healAll(); hp = PLAYER_HP; spend(PLAY.restMin) }
  // Fights `members` until won, resting between tries; throws when the party cannot win.
  const winOver = (members, opts) => {
    for (let k = 0; k < PLAY.finaleTries; k++) {
      const out = fightOver(members, { danger: 1, ...opts })
      if (out.result === 'won') return out
      restore()
    }
    throw new Error(`journey: lost ${PLAY.finaleTries} fights to ${opts.why}; last fight ${JSON.stringify(rep.fights.at(-1))}`)
  }
  const runFinale = () => {
    if (!('ship.village' in main.done)) quest({ type: 'maker-village-reached' })
    if (!hermitDone) { quest({ type: 'hermit-met' }); quest({ type: 'creature-chose', respect: KEEP_RESPECT }) }
    quest({ type: 'letter-given' })
    quest({ type: 'leader-met', people: 'humans' })
    quest({ type: 'piece', people: 'humans', tier: 'basic' })
    for (const p of ['leafkin', 'windsworn', 'mirefolk']) walkPeople(p, PIECE_TIER[p])
    walkPeople('bonewardens', 'basic')
    quest({ type: 'piece', people: 'bonewardens', tier: 'basic' })
    quest({ type: 'testimony' })
    for (const c of [...party.creatures.values()]) if (!c.starter) party.release(c.id)
    party.syncSlots(Math.max(party.pocket.slots, 6))
    const top = Object.values(FORMS).filter((F) => F.tier === 'A')
    while (party.creatures.size < 6) party.add(top.splice(Math.floor(r() * top.length), 1)[0].form, PLAY.finaleLevel, 80)
    for (const c of party.creatures.values()) {
      while (FORMS[c.form].into && FORMS[FORMS[c.form].into].tier !== 'A') c.form = FORMS[c.form].into
      party.pocket.evolved(c.id, c.form)
      c.level = Math.max(c.level, PLAY.finaleLevel)
      c.maxHp = formStats(c.form, c.level).maxHp
      c.hp = c.maxHp
    }
    party.retuneBest()
    note(`the finale: a party of ${party.creatures.size} at level ${PLAY.finaleLevel}, fully evolved`)
    for (const b of BIOMES) quest({ type: 'apex-tamed', biome: b })
    note('the six apexes are tamed (fired as events: their quests are not played)')
    if (world.finale) world.finale()
    const clr = createClearing(), vault = world.vault
    // The mid-game turn: the six apexes open the door, and the keystone says opening it was only the beginning.
    travel(vault)
    first('vault')
    quest({ type: 'vault-reached' })
    quest({ type: 'door-opened' })
    quest({ type: 'keystone-found' })
    note('the Vault is open; the hall says the zones must be healed')
    let carried = 0
    rep.finale = { zones: world.zones.length, guardians: 0, healed: 0 }
    const pourAll = () => {
      travel(vault)
      for (const id of [...clr.carried]) {
        pourSeed(clr, id)
        rep.finale.healed++
        quest({ type: 'zone-healed', zone: id, left: world.zones.length - clr.cleared.length })
      }
      carried = 0
    }
    for (const z of world.zones) {
      travel(z.seed)
      quest({ type: 'zone-entered' })
      const g = guardianOf(z, pressure(clr, z.id, T.play, false))
      winOver([{ form: g.form, level: g.level, tier: g.tier }], { untameable: true, why: `${z.id}'s Guardian`, at: z.seed })
      defeatGuardian(clr, world.zones, z.id)
      rep.finale.guardians++
      quest({ type: 'guardian-defeated', zone: z.id })
      takeSeed(clr, world.zones, z.id)
      quest({ type: 'seed-taken', zone: z.id })
      if (++carried >= PLAY.seedsPerTrip) pourAll()
    }
    if (carried > 0) pourAll()
    note(`healed ${rep.finale.healed} zones`)
    walkPeople('rememberers', 'fluent')
    quest({ type: 'piece', people: 'rememberers', tier: PIECE_TIER.rememberers })
    quest({ type: 'mended', apex: BIOMES[0] })
  }

  // --- the opening: the cove, the starter, the beast, the ring
  const starter = starterForm(seed)
  quest({ type: 'woke' })
  spend(1)
  quest({ type: 'survivor-met' })
  quest({ type: 'pocket-answered', choice: 'come' })
  party.add(starter, STARTER_LEVEL, STARTER_RESPECT, null, true)
  quest({ type: 'pocket-opened' })
  spend(1)
  quest({ type: 'beast-resolved', how: 'retreat' })
  quest({ type: 'chest-searched' })
  quest({ type: 'mark-read' })
  note(`set out with a ${starter} at level ${STARTER_LEVEL}`)
  while (T.play < PLAY.ringMax && T.play < minutes && partyLevel() < PLAY.ringLevel) {
    hunt(world.ring)
    if (needTown()) break
  }
  let hermitDone = false
  const hermit = () => {
    if (hermitDone || T.play < PLAY.hermitAt || (world.walkable && !world.walkable(world.near[1])) || !(party.creatures.size > 1 || [...party.creatures.values()].some((c) => c.starter && c.respect >= KEEP_RESPECT && party.pocket.walking.has(c.id)))) return
    hermitDone = true
    visitTown(world.near[1])
    spend(PLAY.hermitMin)
    quest({ type: 'hermit-met' })
    const k = party.resolveStarter(KEEP_RESPECT)
    quest({ type: 'creature-chose', respect: k.respect })
    note(`the hermit's night: the starter ${k.kept ? 'stays' : 'stays with him'} at ${Math.round(k.respect)} Respect`)
  }

  // --- the road to the first town, then the ladder
  if (T.play < minutes) visitTown(world.near[0])
  for (let turn = 0; T.play < minutes && party.creatures.size > 0 && !(world.complete && world.complete()); turn++) {
    if (turn > 20000) throw new Error(`journey: ${turn} turns by minute ${T.play.toFixed(1)}, time is not advancing`)
    if (needTown()) heal()
    else if (needsBed() && S.purse.coins >= INN.room + 5) visitTown(nearest(townsWith('innkeeper')))
    else {
      const g = groundNow()
      note(`to a ${g.cave ? 'cave' : g.biome} ground at danger ${g.danger.toFixed(2)}, ${Math.round(dist(pos, g))} m`)
      if (travel(g)) hunt(g)
    }
    evolve()
    hermit()
  }
  if (world.complete && world.complete()) first('mainline')
  if (finale && party.creatures.size > 0) runFinale()
  if (party.creatures.size === 0) rep.stranded = +T.play.toFixed(1)
  rep.hours = +(T.hours - CLOCK.startHour).toFixed(1)
  rep.play = +T.play.toFixed(1)
  rep.coinNow = S.purse.coins
  rep.items = { ...S.purse.items }
  rep.slots = party.pocket.slots
  rep.held = [...party.pocket.held()].sort()
  rep.creatures = [...party.creatures.values()].map((c) => ({ form: c.form, level: c.level, respect: c.respect }))
  rep.main = Object.keys(main.done)
  rep.stock = STOCK
  return rep
}
