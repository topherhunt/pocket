// A simulated player's picks in a fight, so whole fights and whole days can be played headless. Its creatures choose
// with the wild scorer (combat.md: the same scorer can play your side); the policy adds what a player decides: stance,
// swapping in from the six, taming and fleeing.

import { CRIT_X, ROLL, choose, damage, pulledTo, resolveRound, statusEdge } from '../combat.js'
import { chaseRoll, chases } from '../encounter.js'
import { tameChance } from '../respect.js'

export const MAX_ROUNDS = 80
export const CHASE_SPEED = 5 // m/s, her pace when a wild creature gives chase
const GIVE_UP = 40 // a fight this long is a stalemate of heals against chip damage: the player walks away
export const TAME_ABOVE = 2 // a player does not try to tame a foe more than this many levels over her best: it would kill her party (00-requirements, "No taming far above you")
export const TAME_AT = 0.8 // a patient tamer waits for these odds
export const TAME_DESPERATE = 0.3 // or tries at these when its last creature is nearly spent
const LAST_LEGS = 0.5 // with nothing on the bench, a tamer under this share of her creature's HP stops being gentle unless the tame is a fair shot
const WEAR_TO = 0.22 // a tamer wears the foe below this before Holding for Respect
const PRESSED_FOE = 0.45
const FLEE_BELOW = 0.35
const PRESSED_BELOW = 0.6 // a tamer whose creature is under this share of its HP, against a stronger foe still above PRESSED_FOE, fights to win
const HEAL_AT = 0.4 // a hurt creature of hers below this share of its HP gets a heal potion, if she carries one
const CALM_BELOW = 80 // a tamer offers a calming draught to a lone foe whose Respect is under this
const SLEEP_SWAP_GAIN = 1.3 // a bench creature must hit this much harder than the one out to be sent in against sleepers
const HEALS = [['potion-lesser', 0.25], ['potion', 0.5], ['potion-greater', 1]]

const out = (fight, pid) => [...fight.creatures.values()].filter((c) => c.owner === pid && c.out)
const hale = (c) => (c.hp >= c.maxHp / 2 ? 1 : 0)
const bench = (fight, pid) => [...fight.creatures.values()].filter((c) => c.owner === pid && !c.out && !c.gone && c.hp >= 1).sort((a, b) => hale(b) - hale(a))
const wildStanding = (fight) => [...fight.creatures.values()].filter((c) => c.side === 'wild' && c.out)

// A potion for the round, or null: heal the hurt, sapsolve the rooted, a calming draught for the tamer. The hurt creature spends its turn on it. `kit` is { count(id), take(id) } over her purse.
function potion(fight, pid, intent, kit, mine, wild) {
  const hurt = mine.filter((c) => c.hp > 0 && c.hp / c.maxHp < HEAL_AT).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
  if (hurt) {
    const missing = 1 - hurt.hp / hurt.maxHp
    const held = HEALS.filter(([id]) => kit.count(id) > 0)
    const pick = held.find(([, frac]) => frac >= Math.min(missing, 0.5)) ?? held.at(-1)
    if (pick) { kit.take(pick[0]); return { actor: hurt, action: { kind: 'item', item: pick[0], target: hurt.id }, heals: true } }
  }
  const rooted = mine.find((c) => c.status.root)
  if (rooted && kit.count('sapsolve') > 0) { kit.take('sapsolve'); return { actor: rooted, action: { kind: 'item', item: 'sapsolve', target: rooted.id }, heals: false } }
  if (intent === 'tame' && mine.length > 0 && wild.length === 1 && kit.count('calming-draught') > 0 && fight.wildRespect.get(wild[0].id).get(pid) < CALM_BELOW) {
    kit.take('calming-draught')
    return { actor: mine[0], action: { kind: 'item', item: 'calming-draught', target: wild[0].id }, heals: false }
  }
  return null
}

/** One player's picks for the round. `intent` is 'tame' (noble, aiming to tame a lone creature), 'noble', 'ruthless', or 'reckless' (ruthless that only runs when a fight stalls). `kit` (optional) lets her use potions; a reckless player never does. */
export function picks(fight, pid, intent, kit = null) {
  const p = fight.players.get(pid)
  const mine = out(fight, pid)
  const spare = bench(fight, pid)
  const wild = wildStanding(fight)
  const actions = {}

  // Fill a slot a spent or feared creature left, up to the wild count.
  let room = Math.max(0, wild.length - mine.length)
  for (const c of fight.creatures.values()) {
    if (c.owner !== pid || c.out || !c.gone || c.refilled || room === 0 || spare.length === 0) continue
    actions[c.id] = { kind: 'swap', in: spare.shift().id }
    room--
  }
  if (mine.length === 0 && Object.keys(actions).length === 0) return { flee: true, actions: {} } // nothing left to send

  let healed = false
  if (kit !== null && intent !== 'reckless') {
    const used = potion(fight, pid, intent, kit, mine, wild)
    if (used) { actions[used.actor.id] = used.action; healed = used.heals }
  }
  const hurt = (c) => c.hp / c.maxHp
  const ours = mine.reduce((s, c) => s + hurt(c), 0) + spare.reduce((s, c) => s + hurt(c), 0)
  const theirs = wild.reduce((s, c) => s + hurt(c), 0)
  // A player runs before their last creature is spent, once the fight is going against them, or at once when outnumbered.
  const cornered = mine.some((c) => c.status.root) || spare.length > 0
  // Outnumbered counts levels: one level-5 creature does not run from three level-1s.
  const power = (c) => hurt(c) * c.level
  const oursPower = mine.reduce((t, c) => t + power(c), 0) + spare.reduce((t, c) => t + c.level, 0)
  const theirsPower = wild.reduce((t, c) => t + power(c), 0)
  const losing = intent !== 'reckless' && !healed && !cornered && ((mine.every((c) => hurt(c) < FLEE_BELOW) && ours < theirs * 0.6) || (wild.length > mine.length && theirsPower > oursPower * 1.5))

  // A tamer being hurt by a foe that outlevels her, while it still stands tall, stops being gentle and fights to win. Against her level or below she stays noble (a full blow would only kill what she came to tame) until it has felled one of hers or the fight is going against her: then she gives up the tame and finishes it rather than run from something she outlevels.
  const lone = intent === 'tame' && wild.length === 1
  const apex = lone && wild[0].tier === 'A' // she came for this one: a creature lost is the price, and a full blow answers with a full blow
  const above = lone && !apex && wild[0].level > Math.max(...mine.map((c) => c.level))
  const odds = lone ? tameChance(fight.wildRespect.get(wild[0].id).get(pid), wild[0].hp, wild[0].maxHp, wild[0].wildness) : 0
  const felled = [...fight.creatures.values()].some((c) => c.owner === pid && c.gone && c.hp < 1)
  const finish = lone && !above && (losing || (felled && !apex) || (spare.length === 0 && mine.every((c) => hurt(c) < LAST_LEGS) && odds < TAME_DESPERATE))
  const pressed = finish || (lone && above && mine.some((c) => hurt(c) < PRESSED_BELOW) && hurt(wild[0]) > PRESSED_FOE)
  if (lone && p.freeSlot && !pressed) {
    const w = wild[0]
    const R = fight.wildRespect.get(w.id).get(pid)
    // Her creature is about to be spent by the foe's best hit: no time to Hold, though a full blow would only kill what she came to tame.
    const atRisk = mine.some((c) => !c.status.root && maxHit(w, c) >= c.hp)
    const last = spare.length === 0 && (mine.every((c) => hurt(c) < 0.3) || atRisk)
    // Past full Respect with no hit small enough to keep it standing, waiting gains nothing: strike for real (or tame at desperate odds).
    const stuck = R >= 100 && mine.every((c) => nudge(c, w, 0).action.kind === 'hold')
    if (odds >= TAME_AT || ((last || stuck) && odds >= TAME_DESPERATE)) return { stance: 'noble', tame: w.id, actions: {} }
    if (losing || (fight.round >= GIVE_UP && !mine.some((c) => c.status.root))) return { flee: true, actions: {} }
    let planned = 0 // the top of the nudges already picked this round: three creatures each pulling a blow can still finish it together
    for (const c of mine) {
      if (c.id in actions) continue
      const worn = spare.length > 0 && hurt(c) < 0.3 && !c.status.root
      if (worn) actions[c.id] = { kind: 'swap', in: spare.shift().id }
      else if ((!atRisk || spare.length > 0) && hurt(w) < WEAR_TO && R < 100) actions[c.id] = { kind: 'hold' }
      else if (stuck) actions[c.id] = choose(fight, c)
      else {
        const n = nudge(c, w, planned)
        actions[c.id] = n.action
        planned += n.top
      }
    }
    return { stance: 'noble', actions }
  }
  if ((losing && !finish) || (fight.round >= GIVE_UP && !mine.some((c) => c.status.root))) return { flee: true, actions: {} }
  // Every foe asleep for two more rounds: a creature with no buildup to lose gives way to a bench creature that hits far harder, who acts a free round after the swap.
  const sleeping = wild.length > 0 && wild.every((w) => w.status.sleep >= fight.round + 2)
  for (const c of mine) {
    if (c.id in actions || !sleeping || c.status.root || c.stages.atk > 0 || c.stages.def > 0 || spare.length === 0) continue
    const hit = (x) => Math.max(...wild.map((w) => maxHit(x, w) / w.hp))
    const best = spare.reduce((b, x) => (hit(x) > hit(b) ? x : b))
    if (hit(best) > hit(c) * SLEEP_SWAP_GAIN) { actions[c.id] = { kind: 'swap', in: best.id }; spare.splice(spare.indexOf(best), 1) }
  }
  for (const c of mine) if (!(c.id in actions)) actions[c.id] = choose(fight, c)
  return { stance: intent === 'ruthless' || intent === 'reckless' || pressed ? 'ruthless' : 'noble', actions }
}

/** Which of `pid`'s bench to call out this round, best first: enough to match the wild, and one more against a lone foe at or over her best. */
export function callsFor(fight, pid) {
  const mine = out(fight, pid), wild = wildStanding(fight)
  if (mine.length === 0 || wild.length === 0) return []
  const want = Math.max(wild.length - mine.length, wild.length === 1 && wild[0].level >= Math.max(...mine.map((c) => c.level)) ? 1 : 0)
  return bench(fight, pid).sort((a, b) => hale(b) - hale(a) || b.level - a.level || b.hp - a.hp).slice(0, want).map((c) => c.id)
}

// The most `a` could take off `d` in a round: its strongest move on the top roll, with its crit if it has one.
function maxHit(a, d) {
  let top = 0
  for (const m of a.moves) {
    if (m.power === 0 || m.target !== 'foe') continue
    top = Math.max(top, damage(a, d, m, { stance: 'ruthless', roll: ROLL[1] }) * (m.hits || 1) * (m.crit ? CRIT_X : 1))
  }
  return top
}

// The hardest single-target hit that can't spend `w` on the top roll, on top of `planned`, or a Hold, as { action, top }: wearing a foe down to tame it.
function nudge(c, w, planned) {
  let action = { kind: 'hold' }, most = 0
  for (const m of c.moves) {
    if (m.power === 0 || m.target !== 'foe' || m.cost > c.stamina) continue
    const { x, crit } = statusEdge(c, m, w)
    const top = damage(c, w, m, { stance: 'noble', roll: ROLL[1] }) * (m.hits || 1) * (m.crit || crit ? CRIT_X : 1) * x
    if (((planned === 0 && w.hp > pulledTo(w)) || planned + top < w.hp - 1) && top > most) { most = top; action = { kind: 'move', move: m.name, target: w.id } }
  }
  return { action, top: most }
}

/**
 * Play a field fight (field.js) out as player `pid`: the wrist's picks, the walk-up and kneel of a Tame, and the flight from a Flee. Returns the chasers a flight left behind, as { id, tier, family } for the caller to charge for. Throws past MAX_ROUNDS.
 */
export function playField(ff, intent, kit = null) {
  const { fight, pid } = ff
  const chasers = []
  while (ff.phase !== 'over') {
    if (fight.round >= MAX_ROUNDS) throw new Error(`playField: still going after ${MAX_ROUNDS} rounds`)
    if (ff.phase === 'pick') {
      ff.choose(picks(fight, pid, intent, kit))
    } else if (ff.phase === 'kneel') {
      const at = new Map([[ff.target, { x: ff.at.x, z: ff.at.z }]])
      ff.update(0.1, { you: { x: ff.at.x, z: ff.at.z, headY: 0, standY: 1 }, wildAt: at, sees: () => true, groundSpeed: () => 0, yourSpeed: 0 })
    } else if (ff.phase === 'chase') {
      for (const c of fight.creatures.values()) if (c.side === 'wild' && c.out && chases({ ...c, groundSpeed: c.speed / 8 }, CHASE_SPEED, chaseRoll(fight.seed, c.id))) chasers.push({ id: c.id, tier: c.tier, family: c.family })
      ff.update(0.1, { you: { x: ff.at.x + 1e4, z: ff.at.z, headY: 1, standY: 1 }, wildAt: new Map(), sees: () => false, groundSpeed: () => 0, yourSpeed: CHASE_SPEED })
    } else throw new Error(`playField: phase ${ff.phase}`)
  }
  return chasers
}

/** Play a fight out. `intents` maps player id to intent. Throws past MAX_ROUNDS: a fight that never ends is a bug. */
export function playOut(fight, intents) {
  while (!fight.over) {
    if (fight.round >= MAX_ROUNDS) throw new Error(`playOut: still going after ${MAX_ROUNDS} rounds`)
    const round = new Map()
    for (const p of fight.players.values()) if (p.present) round.set(p.id, picks(fight, p.id, intents.get(p.id)))
    resolveRound(fight, round)
  }
  return fight
}
