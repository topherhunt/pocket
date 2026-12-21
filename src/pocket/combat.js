// A fight's rules, design/pocket/systems/combat.md: the round, damage, the wild scorer and how a fight ends.
// Pure and seeded: every client that holds the same fight and the same picks resolves the same round (netplay.md).
// scripts/check-pocket-combat.mjs holds it to the doc.

import { matchup } from './elements.js'
import { SIDE_MAX, STANDS_ABOVE } from './gather.js'
import { tameOrder } from './netplay.js'
import { POTIONS } from './items/data.js'
import { MAX, OBEY, OWN, START, WILD, bound, obeyChance, tameChance } from './respect.js'

export const STAMINA = 100
export const HOLD_STAMINA = 20
export const DEFEND_X = 0.5 // what a player's creature that Holds (Defend, on the panel) takes of every blow that round
export const ADVANTAGE_X = 1.5 // a chaser's blows once it has caught her
export const ADVANTAGE_HITS = 2
export const OWN_ELEMENT = 1.25
export const SPREAD = 0.75
export const NOBLE = 0.5
export const NOBLE_FLOOR = 0.08 // a noble blow from above this share of a wild creature's HP stops here (combat.md, The pulled blow)
export const pulledTo = (w) => Math.ceil(NOBLE_FLOOR * w.maxHp)
export const ROLL = [0.85, 1]
export const BLIND_MISS = 0.35
export const MARK_X = 1.6 // a marked foe takes this from each of the next MARK_HITS moves, through its shield
export const MARK_HITS = 2
export const SHIELD_X = 0.65
export const HEAL = 0.25 // of max HP
export const FEAR_BELOW = 0.25
export const WEARY = 0.75 // each heal or shield a creature has already cast in the fight is this much of the last one, so heal-and-shield stalls wind down
export const CRIT_X = 1.5
export const SUNDER_X = 1.25 // damage a sundered creature takes
export const ROOT_X = 0.65 // damage a rooted creature deals
export const CHILL_X = 0.7 // speed of a chilled creature
export const DOT = { burn: 0.06, poison: 0.05 } // max-HP share lost at the end of each round it lasts; never spends a creature
// A status set in round r lasts through round r + span (a dot ticks at the end of each of them). Sleep is rolled instead (SLEEP_ROUNDS).
// Every status, stage and mark belongs to the creature it is on: casting it ties it to nothing, so it outlasts a swap of the caster and ends only with its span or its own cure.
export const SPAN = { blind: 2, mark: 3, root: 2, shield: 2, chill: 2, sunder: 2, soaked: 2, burn: 2, poison: 3 }
// Sleep: the target skips its turns for 1..SLEEP_ROUNDS rounds counting the one it lands in, and wakes early from one hit of WAKE_HIT of its max HP (a dot never wakes it).
// Waking leaves it alert for ALERT_ROUNDS, immune to sleep; each sleep it has had that fight lowers the next one's longest roll by a round, to one.
export const SLEEP_ROUNDS = 3
export const WAKE_HIT = 0.25
export const ALERT_ROUNDS = 2
// Interactions between statuses and elements (combat.md, Interactions).
export const HEAVY = 90 // power from which a hit is a heavy: a heavy on a marked foe is a sure crit
export const SHATTER_X = 1.4 // a Stone hit on a chilled foe
// Stat stages last the fight (reset when a creature is swapped out): attack and defence each run -STAGE_CAP..STAGE_CAP, every step worth less than the last.
export const STAGE_CAP = 3
export const STAGE = [1, 1.3, 1.55, 1.75]
export const STAGE_ROUNDS = 3 // the rounds the scorer counts a stage will pay for
export const stageX = (n) => (n >= 0 ? STAGE[n] : 1 / STAGE[-n])
export const DREAD_BELOW = 0.4 // fear's HP threshold against a blinded foe
export const STACKS = 3 // poison stacks this deep, each adding STACK_DOT of the base tick
export const STACK_DOT = 0.5
/** The mean of a fighter's stats, HP in stat units: level and form together. */
export const worth = (f) => (f.might + f.guard + f.speed + f.maxHp / HP_PER_STAT) / 4
// Effect moves work by relative stats, so a stronger creature can shrug them off and throws off sooner what lands (combat.md, Shrugging off). Rules read worth, never tier.
export const SHRUG = { span: 0.75, most: 0.95 }
/** The chance `t` shrugs off an effect from `by`, which is also the share cut from the span of one that lands: 0 at or below its equal, SHRUG.most at span above it. */
export const HEEDS_MOST = 2 // a foe heeds a stronger creature in proportion to the gap, up to this many times over (respect.md, Wild creatures)
export const shrugChance = (t, by) => Math.min(SHRUG.most, Math.max(0, (worth(t) / worth(by) - 1) / SHRUG.span))
const shrugged = (fight, t, by) => { const p = shrugChance(t, by); return p > 0 && draw(fight) < p }
const shortened = (rounds, t, by) => Math.max(1, Math.round(rounds * (1 - shrugChance(t, by))))
const CURABLE = ['burn', 'poison', 'chill', 'sunder', 'blind']
export const NEAR_BEST = 0.1
export const TEMPERAMENT_FLEE = { cautious: 1.2, cunning: 0.7, fierce: 0.3 }
const POTION_BELOW = 0.35
const POTION_HEALS = 0.5
export const TRUST_STAYS = 1 // a foe at full Respect for a player has this much less urge to flee, and this much more to Hold (combat.md, Wild AI)
export const TRUST_HOLDS = 1
export const PLAYER_HP = 100 // src/v2/vitals.js MAX_HP
export const PLAYER_HIT = { H: 5, C: 10, S: 20, F: 35, A: 50 }
export const PLAYER_CAP = 50
export const PLAYER_SPREAD = 0.2
// A neutral basic hit (power 40, mean roll) between level-matched creatures takes 1/HITS of the target's HP.
export const BASIC = 40
const MEAN_ROLL = (ROLL[0] + ROLL[1]) / 2
export const HP_PER_STAT = 3
export const LEVEL_BASE = 4.5 // stats at level L are (LEVEL_BASE + L) units; lower, and one level early decides a fight outright
export const HITS = 10 // basic hits to down an equal: at 6 a party does not survive the walk between beds on the ruled density (progression.md)
export const K = HP_PER_STAT / HITS / (BASIC * MEAN_ROLL)
const HIT_WORTH = HITS / 6 // the scorer's fixed terms (hold, stamina, flee) assume an equal's basic hit scores 1/6: without this, foes hold instead of attacking

/** The level curve: every stat grows with level, scaled by the form's profile (stats.js holds the roster's). */
export function statsAt(level, profile = { hp: 1, might: 1, guard: 1, speed: 1 }) {
  if (!(Number.isInteger(level) && level >= 1 && level <= 100)) throw new Error(`statsAt: level ${level}`)
  const base = LEVEL_BASE + level
  return {
    maxHp: Math.round(HP_PER_STAT * base * profile.hp),
    might: base * profile.might,
    guard: base * profile.guard,
    speed: base * profile.speed,
  }
}

// What one level of gap is worth in damage, either way, so a level means as much at L50 as at L8 (systems/progression.md, Making one level matter).
export const LEVEL_GAP = { per: 1.12, clamp: 16 }
const gapOf = (attacker, defender) => {
  if (!Number.isFinite(attacker.level) || !Number.isFinite(defender.level)) throw new Error(`damage: a fighter without a level (${attacker.level}, ${defender.level})`)
  return LEVEL_GAP.per ** Math.max(-LEVEL_GAP.clamp, Math.min(LEVEL_GAP.clamp, attacker.level - defender.level))
}

// Wild creatures wear you down and trainers are the tricky spots: an untrained creature hits at this share, save corrupted ones and apexes.
export const WILD_HIT = 0.6

/**
 * Might counts twice, once against Guard and once as the attacker's strength, because HP grows with level: with Might
 * alone over Guard, two level-90 creatures would trade the same hits as two level-10s and fight nine times as long.
 */
export function damage(attacker, defender, move, { stance = 'ruthless', spread = 1, roll }) {
  const element = matchup(move.element, defender.elements)
  const own = attacker.elements.includes(move.element) ? OWN_ELEMENT : 1
  const st = stance === 'noble' ? NOBLE : 1
  return Math.max(1, Math.round(K * move.power * attacker.might * (attacker.might / defender.guard) * gapOf(attacker, defender) * element * own * spread * st * roll * (attacker.attrition ? WILD_HIT : 1)))
}

// A wild apex is testing you, not hunting you: it pulls its blows at a side fighting noble, and hits with everything once you stop (combat.md, Apexes).
const blowStance = (fight, c, t) => (c.owner ? fight.players.get(c.owner).stance : c.tier === 'A' && t.owner ? fight.players.get(t.owner).stance : 'ruthless')

// Counter-based seeded draws: the n-th draw of a fight is a pure function of its seed and n.
function draw(fight) {
  const n = fight.draws++
  let h = Math.imul((fight.seed ^ Math.imul(n + 1, 0x9e3779b9)) >>> 0, 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}
const pick = (fight, list) => list[Math.floor(draw(fight) * list.length)]

/**
 * A fight; `corrupt` makes every wild creature in it untameable. `players`: [{ id, side, stance, freeSlot, six: [fighter], out: [fighter ids] }]; `wild`: [fighter]. A
 * fighter is { id, form, tier, elements, level, maxHp, hp, might, guard, speed, moves, respect?, wildness?, temperament? }.
 */
export function startFight({ seed, kind = 'wild', players, wild = [], reserve = [], allies = [], corrupt = false, sharp = false, pinned = false }) {
  if (!Number.isInteger(seed) || seed < 0) throw new Error(`startFight: seed ${seed}`)
  if (kind === 'wild' && wild.length === 0) throw new Error('startFight: a wild fight with no wild creatures')
  const fight = { seed, kind, corrupt, sharp, pinned, draws: 0, round: 0, picking: false, over: false, players: new Map(), creatures: new Map(), wildRespect: new Map(), log: [] }
  for (const p of players) enroll(fight, p)
  for (const c of wild) enrollWild(fight, c)
  for (const c of reserve) enrollWild(fight, c, false)
  for (const c of allies) enrollCreature(fight, c, 'A', null, true) // a trainer fighting beside her: no player's, they pick as the wild do
  return fight
}

function enrollCreature(fight, c, side, owner, out) {
  if (typeof c.id !== 'string') throw new Error(`startFight: an id is a string, got ${c.id}`)
  if (fight.creatures.has(c.id)) throw new Error(`startFight: ${c.id} twice`)
  fight.creatures.set(c.id, { ...c, side, owner, out, attrition: side === 'wild' && !fight.sharp && !fight.corrupt && c.tier !== 'A', stamina: STAMINA, status: {}, poisonStacks: 0, marks: 0, stages: { atk: 0, def: 0 }, sleeps: 0, alert: 0, defends: 0, advantage: null, fought: out, gone: null })
}

function enroll(fight, p) {
  fight.players.set(p.id, { id: p.id, side: p.side, stance: p.stance, freeSlot: p.freeSlot, hp: PLAYER_HP, fled: false, present: true })
  for (const c of p.six) {
    if (!Number.isFinite(c.respect)) throw new Error(`startFight: ${c.id} needs its Respect`)
    enrollCreature(fight, c, p.side, p.id, p.out.includes(c.id))
  }
  for (const id of p.out) if (!p.six.some((c) => c.id === id)) throw new Error(`startFight: ${id} isn't in ${p.id}'s six`)
}

// A wild creature starts at START.wild Respect for every player in the fight. A reserve one (a trainer's next) waits with `out` false until its side's field is empty.
function enrollWild(fight, c, out = true) {
  if (!Number.isFinite(c.wildness) || !(c.temperament in TEMPERAMENT_FLEE)) throw new Error(`startFight: wild ${c.id} needs its wildness and temperament`)
  enrollCreature(fight, c, 'wild', null, out)
  fight.wildRespect.set(c.id, new Map([...fight.players.keys()].map((id) => [id, START.wild])))
}

/** A player joins a wild fight between rounds (netplay.md, Joining a fight), with the wild creatures their joining draws in. */
export function addPlayer(fight, p, wild = []) {
  if (fight.over) throw new Error('addPlayer: the fight is over')
  if (fight.kind !== 'wild') throw new Error('addPlayer: only a wild fight takes a joiner')
  if (fight.players.has(p.id)) throw new Error(`addPlayer: ${p.id} is already in`)
  enroll(fight, p)
  for (const r of fight.wildRespect.values()) r.set(p.id, START.wild)
  for (const c of wild) enrollWild(fight, c)
}

/** A wild creature comes to the fight between rounds, out at once (gather.js). */
export function joinWild(fight, c) {
  if (fight.over) throw new Error('joinWild: the fight is over')
  enrollWild(fight, c)
  return { type: 'joined', id: c.id }
}

/** A wild creature that caught her as she fled (combat.md, Fleeing): it acts first next round, and its next ADVANTAGE_HITS attacks land without fail at ADVANTAGE_X. */
export function giveAdvantage(fight, id) {
  const c = fight.creatures.get(id)
  if (!c || !c.out) throw new Error(`giveAdvantage: ${id} isn't out`)
  c.advantage = { first: true, attacks: ADVANTAGE_HITS }
}

/** `playerId` takes everything back in and sends out `ids` instead, between rounds: what she picks when a chaser catches her. */
export function redeploy(fight, playerId, ids) {
  if (fight.over) throw new Error('redeploy: the fight is over')
  const mine = [...fight.creatures.values()].filter((c) => c.owner === playerId)
  for (const id of ids) if (!mine.some((c) => c.id === id && c.hp > 0)) throw new Error(`redeploy: ${playerId} can't send ${id}`)
  for (const c of mine) {
    const out = ids.includes(c.id)
    if (c.out && !out) c.stages = { atk: 0, def: 0 }
    c.out = out
    c.fought ||= out
  }
}

/** A trainer sends their next creature to a field they are outnumbered on, or null with none waiting. */
export function sendNext(fight) {
  const next = [...fight.creatures.values()].find((c) => c.side === 'wild' && !c.fought && !c.gone)
  if (next === undefined) return null
  next.out = next.fought = true
  return { type: 'sent-out', id: next.id }
}

/** A player is gone (dropped or left the place): as if they fled, their creatures back in the Pocket. Returns the events. */
export function dropPlayer(fight, id) {
  const p = fight.players.get(id)
  if (!p) throw new Error(`dropPlayer: ${id} isn't in the fight`)
  if (fight.over || !p.present) return []
  const events = []
  const say = (e) => { events.push(e); fight.log.push({ round: fight.round, ...e }) }
  for (const c of field(fight)) if (c.owner === id) c.out = false
  p.present = false
  p.fled = true
  say({ type: 'player-fled', player: id })
  end(fight, say)
  return events
}

const field = (fight) => [...fight.creatures.values()].filter((c) => c.out)
const foesOf = (fight, c) => field(fight).filter((f) => f.side !== c.side)
const alliesOf = (fight, c) => field(fight).filter((f) => f.side === c.side && f !== c)
const standing = (fight, side) => field(fight).filter((c) => c.side === side)
// A player with nothing out in a wild fight is the wild creatures' target.
const exposed = (fight) => (fight.kind === 'wild' ? [...fight.players.values()].filter((p) => p.present && !field(fight).some((c) => c.owner === p.id)) : [])

function legalMoves(c) {
  return c.moves.filter((m) => m.cost <= c.stamina)
}

function targetsFor(fight, c, move) {
  if (move.target === 'self') return [c.id]
  if (move.target === 'ally') return alliesOf(fight, c).map((a) => a.id)
  if (move.target === 'foes') return ['foes']
  const foes = foesOf(fight, c).map((f) => f.id)
  if (c.side === 'wild' && move.power > 0) for (const p of exposed(fight)) foes.push(`player:${p.id}`)
  return foes
}

/**
 * What stages and `t`'s statuses do to a hit of `move` from `a`: the damage multiplier and whether the hit is a sure crit. Mark and shatter
 * are spent by the first hit of a move, so only `first` carries them; a marked hit ignores the shield.
 */
export function statusEdge(a, move, t, first = true) {
  let x = stageX(a.stages.atk) / stageX(t.stages.def), crit = false
  const marked = first && t.status.mark
  if (marked) { x *= MARK_X; crit = move.power >= HEAVY }
  if (t.status.shield && !marked) x *= t.shieldX
  if (t.status.sunder) x *= SUNDER_X
  if (move.element === 'Stone' && t.status.chill && first) x *= SHATTER_X
  return { x, crit, marked: !!marked }
}

// The damage a hit of `move` is expected to do to `f`, statuses and all (a rooted foe can't be dodged, nor does blindness fumble the blow).
function expected(fight, c, f, move) {
  const spread = move.target === 'foes' ? SPREAD : 1
  const base = damage(c, f, move, { stance: blowStance(fight, c, f), spread, roll: MEAN_ROLL })
  let total = 0
  for (let h = 0; h < (move.hits || 1); h++) {
    const { x, crit } = statusEdge(c, move, f, h === 0)
    total += base * x * (1 + (crit ? 1 : move.crit || 0) * (CRIT_X - 1))
  }
  total *= c.status.root ? ROOT_X : 1
  const pinned = f.status.root
  return total * (pinned ? 1 : move.acc || 1) * (c.status.blind && !pinned ? 1 - BLIND_MISS : 1)
}

// The most damage `f` could do to `c`'s side next round: what makes a target worth hurting, or worth blinding.
function threat(fight, f, side) {
  if (asleep(fight, f)) return 0
  let worst = 0
  for (const m of legalMoves(f)) if (m.power > 0) for (const t of field(fight)) if (t.side === side) worst = Math.max(worst, expected(fight, f, t, m) / t.hp)
  return Math.min(1, HIT_WORTH * worst)
}

// How far a wild creature trusts the player it trusts most, 0-1.
const trustOf = (fight, c) => Math.max(...fight.wildRespect.get(c.id).values()) / MAX

/** The scorer's best picks for creature `c`, each { action, score }: as well as it cheaply can (combat.md). */
export function score(fight, c) {
  const out = []
  const foes = foesOf(fight, c)
  const threats = new Map(foes.map((f) => [f.id, threat(fight, f, c.side)]))
  const worstThreat = Math.max(0, ...threats.values())
  for (const move of legalMoves(c)) {
    const left = c.stamina - move.cost
    const cost = (move.cost / STAMINA) * (1 + (STAMINA - left) / STAMINA) * 0.3
    for (const target of targetsFor(fight, c, move)) {
      let v = 0
      if (target.startsWith('player:')) v = 0.6
      else if (target === 'foes') for (const f of foes) v += hitValue(fight, c, f, move, threats.get(f.id))
      else {
        const t = fight.creatures.get(target)
        if (t.side !== c.side) v = hitValue(fight, c, t, move, threats.get(t.id))
        // HP back as a share of what it has, as a hit's worth is HP taken as a share of what the foe has.
        else if (move.effect === 'heal') v = Math.min(1, Math.min(healAmount(t, move) * t.maxHp, t.maxHp - t.hp) / t.hp) * (0.5 + worstThreat) + (move.cure ? 0.1 * CURABLE.filter((k) => t.status[k]).length : 0)
        else if (move.effect === 'shield') v = (t.status.shield ? 0 : ((1 - shieldAmount(t, move)) + (move.reflect || 0) * shieldAmount(t, move)) * worstThreat * turns(c, foes, move)) + (move.stage ? stageValue(fight, c, t, move, foes, worstThreat) : 0)
      }
      out.push({ action: { kind: 'move', move: move.name, target }, score: v - cost })
    }
  }
  out.push({ action: { kind: 'hold' }, score: (Math.min(HOLD_STAMINA, STAMINA - c.stamina) / STAMINA) * (legalMoves(c).some((m) => m.power > 0) ? 0.5 : 3) + (c.side === 'wild' ? trustOf(fight, c) * TRUST_HOLDS : 0) })
  if (c.side === 'wild') {
    const mine = standing(fight, 'wild').reduce((s, f) => s + f.hp / f.maxHp, 0) / standing(fight, 'wild').length
    const theirs = foes.length ? foes.reduce((s, f) => s + f.hp / f.maxHp, 0) / foes.length : 0
    const trust = trustOf(fight, c)
    if (mine < theirs && !c.status.root && !foes.some((f) => f.level - c.level > STANDS_ABOVE)) out.push({ action: { kind: 'flee' }, score: (1 - c.hp / c.maxHp) * TEMPERAMENT_FLEE[c.temperament] - 0.3 - trust * TRUST_STAYS })
  }
  return out
}

function hitValue(fight, c, f, move, threatOf) {
  let v = 0
  if (move.power > 0) {
    const e = expected(fight, c, f, move)
    v += Math.min(1, HIT_WORTH * e / f.hp) + (e >= f.hp ? 0.5 : 0)
    if (move.prio && e >= f.hp) v += 0.4
    if (move.drain) v += move.drain * Math.min(e, f.hp) / c.maxHp * Math.min(1, 1 - c.hp / c.maxHp + 0.2)
    if (move.recoil) v -= move.recoil * Math.min(e, f.hp) / c.hp
    if (move.element === 'Wind' && f.status.burn) v += (DOT.burn * f.maxHp * (1 + SPAN.burn)) / f.hp
  }
  if (move.element === 'Water' && f.status.burn) v -= (DOT.burn * f.maxHp * (f.status.burn - fight.round)) / f.hp
  const lands = 1 - shrugChance(f, c)
  if (move.inflict && !f.status[move.inflict.status]) v += lands * inflictChance(move.inflict, f) * inflictValue(fight, c, move, move.inflict.status, f, threatOf)
  if (move.effect === 'blind' && !f.status.blind) v += lands * (BLIND_MISS * threatOf * turns(c, [f], move) + dreadValue(fight, c, f))
  if (move.effect === 'mark' && !f.status.mark) v += lands * leverage(fight, c, f, 'mark') * 0.85 * MARK_HITS * 0.8
  if (move.effect === 'root' && !f.status.root) v += lands * ((f.side === 'wild' || fight.kind === 'challenge' ? 0.2 : 0.4) + leverage(fight, c, f, 'root') * 0.85 + (1 - ROOT_X) * threatOf * turns(c, [f], move))
  if (move.stage) v += stageValue(fight, c, f, move, [f], threatOf)
  if (move.effect === 'sleep' && canSleep(fight, f)) v += lands * (move.acc || 1) * threatOf * (1 + (sleepMean(f) - 1) * SLEEP_PAYS)
  if (move.power > 0 && asleep(fight, f) && sleepLeft(fight, f) > 0 && expectedHit(fight, c, f, move) >= WAKE_HIT * f.maxHp && expected(fight, c, f, move) < f.hp) v -= sleepLeft(fight, f) * WAKE_COST
  if (move.effect === 'fear' && f.hp - (move.power > 0 ? expected(fight, c, f, move) : 0) < fearBelow(f) * f.maxHp) v += lands * (0.5 + threatOf)
  return v * (0.5 + threatOf)
}

// What a sleeping foe is worth to leave asleep: the rest of its sleep is free turns for my buildup, and a hit big enough to wake it spends them.
const SLEEP_PAYS = 0.6
const WAKE_COST = 0.5
const SLEEPER_THREAT = 0.4 // the threat a sleeper is counted at when valuing buildup against its waking
// The round a pick is for: resolveRound has already counted it while the wild side and the disobedient choose, a player's picks come before it.
const upcoming = (fight) => fight.round + (fight.picking ? 0 : 1)
const asleep = (fight, f) => f.status.sleep >= upcoming(fight)
const sleepLeft = (fight, f) => f.status.sleep - upcoming(fight)
const canSleep = (fight, f) => !f.status.sleep && f.alert < upcoming(fight)
const sleepCap = (f) => Math.max(1, SLEEP_ROUNDS - f.sleeps)
const sleepMean = (f) => (1 + sleepCap(f)) / 2
// One hit of `move` at its mean roll, statuses and all: what wakes a sleeper.
const expectedHit = (fight, c, f, move) => {
  const spread = move.target === 'foes' ? SPREAD : 1
  return damage(c, f, move, { stance: blowStance(fight, c, f), spread, roll: MEAN_ROLL }) * statusEdge(c, move, f, true).x
}

// Foe rounds a two-round blind or shield covers: both if `c` acts before every foe in `foes` this round, else only the next.
const turns = (c, foes, move) => (foes.every((f) => goesFirst(c, f, move)) ? 2 : 1)
const goesFirst = (c, f, move) => { const p = phaseOf(c, { kind: 'move', move: move.name }); return p < 1 || (p === 1 && speedOf(c) >= speedOf(f)) }

// The fraction of max HP `move` heals `t` for now.
const healAmount = (t, move) => (move.amount || HEAL) * WEARY ** (t.heals || 0)
// The damage multiplier `move` would leave on `t` as a shield now: each shield `t` has cast leaves less.
const shieldAmount = (t, move) => 1 - (1 - (move.amount || SHIELD_X)) * WEARY ** (t.shields || 0)
// What `move`'s stage rider is worth on `t` over STAGE_ROUNDS: the foe's hits cut, or `c`'s own hits (or defence) raised; nothing at the cap.
function stageValue(fight, c, t, move, foes, threatOf) {
  const { stat, by } = move.stage
  const was = t.stages[stat], now = Math.max(-STAGE_CAP, Math.min(STAGE_CAP, was + by))
  if (now === was) return 0
  const ratio = stageX(now) / stageX(was)
  if (t.side !== c.side) return (1 - shrugChance(t, c)) * (stat === 'atk' ? (1 - ratio) * threatOf * STAGE_ROUNDS : (1 / ratio - 1) * bestShare(fight, c, t) * STAGE_ROUNDS)
  // Against sleepers the foes' threat is nil now but returns when they wake: buildup is worth the threat they'll pose, and more the longer it stays free.
  const sleepers = foes.length > 0 && foes.every((f) => asleep(fight, f))
  const free = sleepers ? 1 + SLEEP_PAYS * Math.min(...foes.map((f) => sleepLeft(fight, f))) : 1
  const danger = sleepers ? Math.max(threatOf, SLEEPER_THREAT) : threatOf
  if (stat === 'def') return (1 - 1 / ratio) * danger * STAGE_ROUNDS * free
  return (ratio - 1) * Math.max(0, ...foes.map((f) => bestShare(fight, c, f))) * STAGE_ROUNDS * (0.5 + danger) * free
}
const fearBelow = (f) => (f.status.blind ? DREAD_BELOW : FEAR_BELOW)
// A status that can't land: the soaked don't catch fire; chill always lands on the soaked.
const inflictChance = (inf, f) => (inf.status === 'burn' && f.status.soaked ? 0 : inf.status === 'chill' && f.status.soaked ? 1 : inf.chance)

// What blinding `f` is worth beyond the misses: a fear move of mine that its low HP would then scare off.
function dreadValue(fight, c, f) {
  const fears = legalMoves(c).some((m) => m.effect === 'fear')
  return fears && f.hp / f.maxHp < DREAD_BELOW && f.hp / f.maxHp >= FEAR_BELOW ? 0.5 : 0
}

// What `c`'s hardest affordable hit is worth against `f`: its share of `f`'s HP, by HIT_WORTH.
function bestShare(fight, c, f) {
  let best = 0
  for (const m of legalMoves(c)) if (m.power > 0 && m.target !== 'foes') best = Math.max(best, HIT_WORTH * expected(fight, c, f, m) / f.hp)
  return Math.min(1, best)
}

// How much more of `f`'s HP `c`'s best affordable hit takes while `f` carries `status`.
function leverage(fight, c, f, status) {
  return bestShare(fight, c, { ...f, status: { ...f.status, [status]: Infinity } }) - bestShare(fight, c, f)
}

// What landing `status` on `f` is worth, in the units of a hit's share of the foe's HP.
function inflictValue(fight, c, move, status, f, threatOf) {
  if (status === 'poison') {
    const next = Math.min(STACKS, (f.poisonStacks || 0) + 1)
    return Math.min(1, (DOT.poison * (1 + STACK_DOT * (next - 1)) * (SPAN.poison + 1) * f.maxHp) / f.hp) * 0.8
  }
  if (status in DOT) return Math.min(1, (DOT[status] * (SPAN[status] + 1) * f.maxHp) / f.hp) * 0.8
  if (status === 'chill') return 0.12 + leverage(fight, c, f, 'chill')
  if (status === 'sunder') return leverage(fight, c, f, 'sunder') * 1.6
  if (status === 'soaked') return legalMoves(c).some((m) => m.inflict && m.inflict.status === 'chill') ? 0.12 : 0.04
  if (status === 'blind') return BLIND_MISS * threatOf * turns(c, [f], move)
  if (status === 'root') return (f.side === 'wild' ? 0.2 : 0.4) + leverage(fight, c, f, 'root') * 0.85 + (1 - ROOT_X) * threatOf * turns(c, [f], move)
  throw new Error(`inflictValue: ${status}`)
}

/** What the scorer plays: the best pick, or one within NEAR_BEST of it on the seeded roll. A trainer's creature in a `sharp` fight never settles. */
export function choose(fight, c) {
  const scored = score(fight, c)
  const best = Math.max(...scored.map((s) => s.score))
  if (fight.sharp && c.side === 'wild') return scored.find((s) => s.score === best).action
  return pick(fight, scored.filter((s) => s.score >= best - NEAR_BEST * Math.abs(best))).action
}

/** A trainer gives a potion to their worst-hurt creature out under POTION_BELOW of its HP: the { type: 'potion' } event, or null when none needs it. */
export function trainerPotion(fight) {
  const hurt = field(fight).filter((c) => c.side === 'wild' && c.hp / c.maxHp < POTION_BELOW).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
  if (hurt === undefined) return null
  const hp = Math.min(hurt.maxHp - hurt.hp, Math.ceil(hurt.maxHp * POTION_HEALS))
  hurt.hp += hp
  const e = { type: 'potion', id: hurt.id, hp }
  fight.log.push({ round: fight.round, ...e })
  return e
}

/**
 * Resolve one round. `picks` maps player id to { stance?, flee?, tame?, actions: { [creatureId]: action } }, an action
 * being { kind: 'move', move, target } | { kind: 'hold' } | { kind: 'swap', in } | { kind: 'item', item, target }.
 * A creature slot left empty by a spent one is filled by a swap from it. `calls`, a pick's optional ids, are more of the player's creatures to bring out. Returns the round's events.
 */
export function resolveRound(fight, picks) {
  if (fight.over) throw new Error('resolveRound: the fight is over')
  fight.round++
  fight.picking = true
  const events = []
  const say = (e) => { events.push(e); fight.log.push({ round: fight.round, ...e }) }
  const acts = []
  const players = [...fight.players.values()].filter((p) => p.present)

  for (const p of players) {
    const pk = picks.get(p.id)
    if (!pk) throw new Error(`resolveRound: no picks from ${p.id}`)
    if (pk.stance) p.stance = pk.stance
    p.flee = !!pk.flee
    p.tame = pk.tame || null
    if (p.flee && field(fight).some((c) => c.owner === p.id && c.status.root)) throw new Error(`resolveRound: ${p.id} can't flee with a rooted creature`)
    if (p.flee) continue
    // Taming, the player's creatures step aside and Hold.
    const actions = p.tame ? Object.fromEntries(field(fight).filter((c) => c.owner === p.id).map((c) => [c.id, { kind: 'hold', stepAside: true }])) : pk.actions
    for (const [id, a] of Object.entries(actions)) {
      const c = fight.creatures.get(id)
      if (!c || c.owner !== p.id) throw new Error(`resolveRound: ${p.id} doesn't own ${id}`)
      if (a.kind === 'swap') {
        if (c.out && c.status.root) throw new Error(`resolveRound: ${id} is rooted`)
        // From an empty slot: only the one a spent or feared creature left, and only once.
        if (!c.out && (!c.gone || c.refilled)) throw new Error(`resolveRound: ${id} left no slot to fill`)
        const into = fight.creatures.get(a.in)
        if (!into || into.owner !== p.id || into.out || into.hp < 1) throw new Error(`resolveRound: ${p.id} can't send ${a.in}`)
        acts.push({ c, a, phase: 0 })
        continue
      }
      if (!c.out) throw new Error(`resolveRound: ${id} isn't out`)
      if (a.kind === 'item') { acts.push({ c, a, phase: 0 }); continue }
      // Obedience: an order not obeyed is the creature's own pick, or below OBEY.holdBelow half the time a Hold.
      let act = a
      if (!a.stepAside && draw(fight) >= obeyChance(c.respect)) {
        act = c.respect < OBEY.holdBelow && draw(fight) < 0.5 ? { kind: 'hold' } : choose(fight, c)
        if (act.kind === 'flee') act = { kind: 'hold' }
        say({ type: 'disobey', id, did: act })
      }
      acts.push({ c, a: act, phase: phaseOf(c, act) })
    }
    for (const c of field(fight)) if (c.owner === p.id && !(c.id in actions)) throw new Error(`resolveRound: no action for ${c.id}`)
  }
  for (const c of standing(fight, 'wild')) {
    const a = choose(fight, c)
    acts.push({ c, a, phase: a.kind === 'flee' ? 4 : phaseOf(c, a) })
  }
  for (const c of field(fight)) if (c.side !== 'wild' && c.owner === null) {
    const a = choose(fight, c)
    if (a.kind !== 'flee') acts.push({ c, a, phase: phaseOf(c, a) })
  }
  fight.picking = false
  for (const p of players) if (!p.flee && !p.tame) for (const id of picks.get(p.id).calls || []) call(fight, p, id, say)
  for (const x of acts) x.tie = draw(fight)
  for (const x of acts) if (x.c.advantage?.first && x.phase !== 4) x.phase = -1
  for (const { c, a } of acts) if (a.kind === 'hold' && c.owner !== null && !(c.status.sleep >= fight.round)) c.defends = fight.round // from the round's start, so it halves a faster foe's blow too; a wild creature's Hold is trust, not bracing
  acts.sort((x, y) => x.phase - y.phase || speedOf(y.c) - speedOf(x.c) || x.tie - y.tie)

  for (const p of players) if (fight.kind === 'wild' && !p.flee) {
    for (const w of standing(fight, 'wild')) bump(fight, w, p.id, p.stance === 'noble' ? WILD.noble : WILD.ruthless)
  }

  for (const { c, a } of acts.filter((x) => x.phase <= 2)) {
    if (a.kind === 'swap') { swap(fight, c, a, say); continue }
    if (!c.out) continue
    if (a.kind !== 'item' && c.status.sleep >= fight.round) { say({ type: 'asleep', id: c.id }); continue }
    if (a.kind === 'item') item(fight, c, a, say)
    else if (a.kind === 'hold') {
      c.stamina = Math.min(STAMINA, c.stamina + HOLD_STAMINA)
      if (c.side !== 'wild' && fight.kind === 'wild') for (const w of standing(fight, 'wild')) bump(fight, w, c.owner, WILD.hold)
      say({ type: 'hold', id: c.id })
    } else if (a.kind === 'move') act(fight, c, a, say)
  }
  for (const c of fight.creatures.values()) if (c.advantage) { c.advantage.first = false; if (c.advantage.attacks < 1) c.advantage = null }
  const tamers = players.filter((p) => p.tame && !p.flee && p.present)
  // Two or more at one creature: the one it respects more first, ties on a seeded roll (netplay.md, Respect and taming).
  const rolls = new Map(tamers.length > 1 ? tamers.map((p) => [p.id, draw(fight)]) : [])
  // A target that isn't a wild creature is a miss (tame()), so it has no Respect to order by.
  const respectFor = (id) => { const r = fight.wildRespect.get(fight.players.get(id).tame); return r ? r.get(id) : 0 }
  const ordered = tameOrder(tamers.map((p) => p.id), respectFor, (id) => rolls.get(id))
  for (const id of ordered) tame(fight, fight.players.get(id), say)
  for (const { c } of acts.filter((x) => x.phase === 4)) if (c.out && !(c.status.sleep >= fight.round)) leave(fight, c, 'fled', say)
  for (const p of players) if (p.flee) {
    for (const c of field(fight)) if (c.owner === p.id) c.out = false
    p.present = false
    p.fled = true
    say({ type: 'player-fled', player: p.id })
  }
  for (const c of fight.creatures.values()) if (c.out) for (const [k, share] of Object.entries(DOT)) if (c.status[k] >= fight.round && c.hp > 1) {
    const d = Math.min(c.hp - 1, Math.max(1, Math.round(share * c.maxHp * (k === 'poison' ? 1 + STACK_DOT * (Math.max(1, c.poisonStacks) - 1) : 1))))
    c.hp -= d
    say({ type: 'dot', id: c.id, status: k, damage: d })
  }
  for (const c of fight.creatures.values()) {
    for (const k of Object.keys(c.status)) if (c.status[k] <= fight.round) {
      delete c.status[k]
      if (k === 'sleep') wake(fight, c, 'rested', say)
    }
    if (!c.status.poison) c.poisonStacks = 0
  }
  end(fight, say)
  return events
}

// A sleeper wakes and shrugs off sleep for ALERT_ROUNDS.
function wake(fight, c, cause, say) {
  delete c.status.sleep
  c.alert = fight.round + ALERT_ROUNDS
  if (c.out) say({ type: 'wake', id: c.id, cause })
}

// Puts `t` to sleep for a seeded 1..cap rounds, the round it lands in the first; the alert and the sleeps it has had resist it.
function lull(fight, c, move, t, say) {
  if (t.status.sleep || t.alert >= fight.round || shrugged(fight, t, c)) return say({ type: 'resist', id: c.id, move: move.name, target: t.id })
  const rounds = 1 + Math.floor(draw(fight) * shortened(Math.max(1, SLEEP_ROUNDS - t.sleeps), t, c))
  t.sleeps++
  t.status.sleep = fight.round + rounds - 1
  say({ type: 'sleep', id: c.id, move: move.name, target: t.id, rounds })
}

const speedOf = (c) => c.speed * (c.status.chill || c.status.root ? CHILL_X : 1)
// Priority moves go before the round's other moves, slow ones after.
const phaseOf = (c, a) => {
  if (a.kind !== 'move') return 1
  const m = c.moves.find((x) => x.name === a.move)
  return m.power === 0 ? 0.25 : m.prio ? 0.5 : m.slow ? 2 : c.status.root ? 1.5 : 1
}

// Respect earned from `w` shrinks as it stands above her strongest out, by the rule that shrugs off effects (good manners do not impress what can kill you, and Trust then never lets it Hold), and grows as it stands below (respect.md, Wild creatures).
function bump(fight, w, playerId, by) {
  if (playerId === null) return
  const r = fight.wildRespect.get(w.id)
  const mine = field(fight).filter((c) => c.owner === playerId)
  const heeds = by <= 0 ? 1 : mine.length === 0 ? 0 : Math.max(...mine.map((c) => worth(c) > worth(w) ? Math.min(HEEDS_MOST, worth(c) / worth(w)) : 1 - shrugChance(w, c)))
  r.set(playerId, bound(r.get(playerId) + by * heeds))
}

// One more of her creatures comes out after the wild have chosen: it can be hit this round, and acts from the next.
function call(fight, p, id, say) {
  const c = fight.creatures.get(id)
  if (!c || c.owner !== p.id || c.out || c.gone || c.hp < 1) throw new Error(`resolveRound: ${p.id} can't call ${id}`)
  if (standing(fight, p.side).length >= SIDE_MAX) return // two players of a shared fight called for the last places: first served
  c.out = c.fought = true
  say({ type: 'called', id })
}

function swap(fight, c, a, say) {
  if (c.out) { c.out = false; c.stages = { atk: 0, def: 0 } }
  else c.refilled = true
  const into = fight.creatures.get(a.in)
  into.out = true
  into.fought = true
  if (into.hp < FEAR_BELOW * into.maxHp) into.respect = bound(into.respect + OWN.sentHurt)
  say({ type: 'swap', id: c.id, in: into.id })
}

function item(fight, c, a, say) {
  const t = fight.creatures.get(a.target)
  if (!t || !t.out) return say({ type: 'item-missed', id: c.id })
  const it = POTIONS.find((p) => p.id === a.item)
  if (!it || !(it.use.where === 'fight' || it.use.where === 'both')) throw new Error(`item: no fight item ${a.item}`)
  for (const e of it.use.effects) brew(fight, c, t, e)
  say({ type: 'item', id: c.id, target: t.id, item: a.item })
}

// The brewed effects of items/effects.js that act on a creature on the field.
function brew(fight, c, t, e) {
  if (e.k === 'heal') {
    t.hp = Math.min(t.maxHp, t.hp + Math.round(e.frac * t.maxHp))
    if (t.side === 'wild') bump(fight, t, c.owner, WILD.gift)
    else if (t.owner === c.owner) t.respect = bound(t.respect + OWN.heal)
  } else if (e.k === 'gift') {
    if (t.side !== 'wild') throw new Error('item: a gift is for a wild creature')
    bump(fight, t, c.owner, e.respect)
  } else if (e.k === 'wildness') t.wildness = Math.max(0, t.wildness + e.delta)
  else if (e.k === 'root') { if (!shrugged(fight, t, c)) t.status.root = fight.round + 1 }
  else if (e.k === 'cure') { delete t.status[e.status]; if (e.status === 'poison') t.poisonStacks = 0 }
  else if (e.k === 'ward') t.ward = { element: e.element, until: fight.round + e.rounds, x: e.x }
  else throw new Error(`item: ${e.k} is not an effect on the field`)
}

function act(fight, c, a, say) {
  const move = c.moves.find((m) => m.name === a.move)
  if (!move) throw new Error(`act: ${c.id} has no move ${a.move}`)
  if (move.cost > c.stamina) throw new Error(`act: ${c.id} can't afford ${move.name}`)
  c.stamina -= move.cost
  const sure = !!c.advantage && c.advantage.attacks > 0 && move.power > 0
  if (sure) c.advantage.attacks--
  // Blindness fumbles a move aimed at foes, unless every foe it picked is rooted.
  const fumbles = (ts) => !sure && c.status.blind && !(ts.length > 0 && ts.every((t) => t.status.root)) && draw(fight) < BLIND_MISS
  let targets
  if (move.target === 'self') targets = [c]
  else if (move.target === 'foes') targets = foesOf(fight, c)
  else if (move.target === 'ally') {
    const t = fight.creatures.get(a.target)
    if (!t || !t.out) return say({ type: 'fizzle', id: c.id, move: move.name })
    targets = [t]
  } else if (typeof a.target === 'string' && a.target.startsWith('player:')) {
    const p = fight.players.get(a.target.slice(7))
    if (exposed(fight).includes(p)) return fumbles([]) ? say({ type: 'miss', id: c.id, move: move.name }) : hitPlayer(fight, c, p, say, sure ? ADVANTAGE_X : 1)
    targets = foesOf(fight, c).slice(0, 1)
  } else {
    const t = fight.creatures.get(a.target)
    const foes = foesOf(fight, c)
    targets = t && t.out && t.side !== c.side ? [t] : foes.length ? [pick(fight, foes)] : []
  }
  if (targets.length === 0) return say({ type: 'fizzle', id: c.id, move: move.name })
  if ((move.target === 'foe' || move.target === 'foes') && fumbles(targets)) return say({ type: 'miss', id: c.id, move: move.name })
  for (const t of targets) {
    const foe = t.side !== c.side
    if (foe && move.acc && !sure && !t.status.root && draw(fight) >= move.acc) { say({ type: 'miss', id: c.id, move: move.name }); continue }
    let dealt = 0
    if (move.power > 0 && foe) {
      const stance = blowStance(fight, c, t)
      const stop = stance === 'noble' && t.side === 'wild' && !fight.corrupt && fight.players.get(c.owner).freeSlot && t.hp > pulledTo(t) ? pulledTo(t) : 0
      for (let h = 0; h < (move.hits || 1) && t.hp > stop; h++) {
        const roll = ROLL[0] + draw(fight) * (ROLL[1] - ROLL[0])
        const edge = statusEdge(c, move, t, h === 0)
        const crit = edge.crit || (move.crit ? draw(fight) < move.crit : false)
        let d = damage(c, t, move, { stance, spread: move.target === 'foes' ? SPREAD : 1, roll })
        if (crit) d = Math.round(d * CRIT_X)
        d = Math.round(d * edge.x * (c.status.root ? ROOT_X : 1) * (t.defends === fight.round ? DEFEND_X : 1) * (sure ? ADVANTAGE_X : 1))
        d = Math.max(1, d)
        if (t.ward && t.ward.element === move.element && t.ward.until >= fight.round) d = Math.max(1, Math.round(d * t.ward.x))
        d = Math.min(d, t.hp - stop)
        t.hp -= d
        dealt += d
        say({ type: 'hit', id: c.id, move: move.name, target: t.id, damage: d, x: matchup(move.element, t.elements), crit })
        if (t.status.sleep && d >= WAKE_HIT * t.maxHp) wake(fight, t, 'hit', say)
        if (h === 0 && t.status.mark) { if (--t.marks <= 0) delete t.status.mark; if (edge.crit) say({ type: 'exposed', id: c.id, move: move.name, target: t.id }) }
        if (h === 0 && move.element === 'Stone' && t.status.chill) {
          delete t.status.chill
          t.status.sunder = fight.round + SPAN.sunder
          say({ type: 'shatter', id: c.id, move: move.name, target: t.id })
        }
        if (t.status.shield && t.shieldReflect && !edge.marked) {
          const back = Math.min(c.hp - 1, Math.round(t.shieldReflect * d))
          if (back > 0) { c.hp -= back; say({ type: 'reflect', id: t.id, target: c.id, damage: back }) }
        }
      }
      if (move.drain) c.hp = Math.min(c.maxHp, c.hp + Math.round(move.drain * dealt))
      if (move.recoil) c.hp = Math.max(1, c.hp - Math.round(move.recoil * dealt))
    }
    if (foe && move.element === 'Water' && t.out && t.hp > 0) {
      if (t.status.burn) {
        delete t.status.burn
        t.status.soaked = fight.round + SPAN.soaked
        say({ type: 'douse', id: c.id, move: move.name, target: t.id })
      }
    }
    if (foe && move.element === 'Wind' && move.power > 0 && t.hp > 0 && t.status.burn) fan(fight, c, t, say)
    if (move.effect === 'heal') {
      t.hp = Math.min(t.maxHp, t.hp + Math.round(healAmount(t, move) * t.maxHp))
      t.heals = (t.heals || 0) + 1
    }
    else if (move.effect === 'fear') {
      if (t.hp > 0 && t.hp < fearBelow(t) * t.maxHp && !(foe && shrugged(fight, t, c))) {
        if (t.hp >= FEAR_BELOW * t.maxHp) say({ type: 'dread', id: c.id, move: move.name, target: t.id })
        leave(fight, t, 'feared', say)
      }
    }
    else if (move.effect === 'shield') {
      t.status.shield = fight.round + SPAN.shield
      t.shieldX = shieldAmount(t, move)
      t.shieldReflect = move.reflect || 0
      t.shields = (t.shields || 0) + 1
    }
    else if (move.effect === 'sleep') lull(fight, c, move, t, say)
    else if (move.effect && foe && shrugged(fight, t, c)) say({ type: 'resist', id: c.id, move: move.name, target: t.id })
    else if (move.effect) { t.status[move.effect] = fight.round + (foe ? shortened(SPAN[move.effect], t, c) : SPAN[move.effect]); if (move.effect === 'mark') t.marks = MARK_HITS }
    if (move.cure) { for (const k of CURABLE) delete t.status[k]; t.poisonStacks = 0 }
    if (move.effect) say({ type: 'effect', id: c.id, move: move.name, effect: move.effect, target: t.id })
    if (move.stage && t.out && t.hp > 0) {
      if (foe && shrugged(fight, t, c)) say({ type: 'resist', id: c.id, move: move.name, target: t.id })
      else restage(fight, c, t, move, say)
    }
    const inf = move.inflict
    if (inf && foe && t.hp > 0 && t.out) {
      const chance = inflictChance(inf, t)
      if (chance >= 1 || draw(fight) < chance) {
        if (inf.status === 'chill' && t.status.soaked) delete t.status.soaked
        afflict(fight, c, move, t, inf.status, say)
      }
    }
    if (t.hp === 0 && t.out) leave(fight, t, 'spent', say)
  }
}

// Moves `t`'s attack or defence by the move's stage rider, within the cap.
function restage(fight, c, t, move, say) {
  const { stat, by } = move.stage
  const from = t.stages[stat]
  t.stages[stat] = Math.max(-STAGE_CAP, Math.min(STAGE_CAP, from + by))
  say({ type: 'stage', id: c.id, move: move.name, target: t.id, stat, from, to: t.stages[stat] })
}

// Lands `status` on `t`; poison on the already poisoned stacks (up to STACKS) and starts its span over.
function afflict(fight, c, move, t, status, say) {
  if (shrugged(fight, t, c)) return say({ type: 'resist', id: c.id, move: move.name, target: t.id })
  t.status[status] = fight.round + shortened(SPAN[status], t, c)
  if (status === 'poison') t.poisonStacks = Math.min(STACKS, (t.poisonStacks || 0) + 1)
  say({ type: 'status', id: c.id, move: move.name, target: t.id, status, stacks: status === 'poison' ? t.poisonStacks : undefined })
}

// A Wind hit on a burning foe fans it: the burn starts over, ticks at once, and catches on the foe's neighbours.
function fan(fight, c, t, say) {
  t.status.burn = fight.round + SPAN.burn
  const d = Math.min(t.hp - 1, Math.max(1, Math.round(DOT.burn * t.maxHp)))
  t.hp -= d
  say({ type: 'fan', id: c.id, target: t.id, damage: d })
  for (const o of foesOf(fight, c)) if (o !== t && !o.status.burn && !o.status.soaked) { o.status.burn = fight.round + SPAN.burn; say({ type: 'status', id: c.id, move: null, target: o.id, status: 'burn' }) }
}

function hitPlayer(fight, c, p, say, x = 1) {
  const roll = 1 - PLAYER_SPREAD + draw(fight) * 2 * PLAYER_SPREAD
  const d = Math.min(PLAYER_CAP, Math.round(PLAYER_HIT[c.tier] * roll * x))
  p.hp = Math.max(0, p.hp - d)
  say({ type: 'hit-player', id: c.id, player: p.id, damage: d })
  if (p.hp === 0) {
    p.present = false
    for (const o of field(fight)) if (o.owner === p.id) o.out = false
    say({ type: 'blackout', player: p.id })
  }
}

function leave(fight, c, why, say) {
  c.out = false
  c.stages = { atk: 0, def: 0 }
  c.gone = why
  if (why === 'spent' && c.side !== 'wild') c.respect = bound(c.respect + OWN.spent)
  say({ type: why, id: c.id })
}

function tame(fight, p, say) {
  const w = fight.creatures.get(p.tame)
  if (!w || w.side !== 'wild' || !w.out) return say({ type: 'tame-missed', player: p.id, target: p.tame })
  if (standing(fight, 'wild').length > 1) throw new Error(`tame: ${w.id} isn't alone (its packmates must be gone)`)
  if (fight.corrupt) return say({ type: 'tame-refused', player: p.id, target: w.id, why: 'corrupt' })
  if (!p.freeSlot) return say({ type: 'tame-refused', player: p.id, target: w.id, why: 'slot' })
  const chance = tameChance(fight.wildRespect.get(w.id).get(p.id), w.hp, w.maxHp, w.wildness)
  if (draw(fight) < chance) {
    w.out = false
    w.gone = 'tamed'
    w.tamedBy = p.id
    return say({ type: 'tamed', player: p.id, id: w.id, chance })
  }
  say({ type: 'tame-failed', player: p.id, id: w.id, chance })
  hitPlayer(fight, w, p, say)
  leave(fight, w, 'fled', say)
}

// No creature left to stand behind: she goes down with them (combat.md, Blackout), so nobody fights on or walks on spent.
function fallen(fight, p, say) {
  if ([...fight.creatures.values()].some((c) => c.owner === p.id && c.hp > 0)) return
  p.hp = 0
  p.present = false
  say({ type: 'blackout', player: p.id })
}

function end(fight, say) {
  const players = [...fight.players.values()]
  let winner = null
  if (fight.kind === 'wild') {
    for (const p of players) if (p.present) fallen(fight, p, say)
    if (standing(fight, 'wild').length === 0) {
      const next = sendNext(fight)
      if (next === null) winner = 'players'
      else say(next)
    }
    else if (players.every((p) => !p.present)) winner = 'wild'
  } else {
    const sides = [...new Set(players.map((p) => p.side))]
    for (const s of sides) {
      const fled = players.some((p) => p.side === s && p.fled)
      const left = [...fight.creatures.values()].some((c) => c.side === s && c.hp > 0 && !c.gone)
      if (fled || !left) winner = sides.find((o) => o !== s)
    }
  }
  if (!winner) return
  fight.over = true
  fight.winner = winner
  for (const c of fight.creatures.values()) {
    if (c.side === 'wild' || c.owner === null || !c.fought || c.gone === 'spent') continue
    const p = fight.players.get(c.owner)
    const won = winner === 'players' ? !p.fled && p.hp > 0 : winner === p.side
    if (!won) continue
    const noble = (p.stance === 'noble') !== (c.temperament === 'fierce') // fierce ones swap the two
    c.respect = bound(c.respect + (noble ? OWN.winNoble : OWN.winRuthless))
  }
  say({ type: 'over', winner })
}
