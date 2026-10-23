// A simulated player's picks in a fight, so whole fights and whole days can be played headless. Its creatures choose
// with the wild scorer (combat.md: the same scorer can play your side); the policy adds what a player decides: stance,
// swapping in from the six, taming and fleeing.

import { MARK_X, ROLL, choose, damage, resolveRound } from '../combat.js'
import { tameChance } from '../respect.js'

export const MAX_ROUNDS = 80
const GIVE_UP = 40 // a fight this long is a stalemate of heals against chip damage: the player walks away
export const TAME_AT = 0.8 // a patient tamer waits for these odds
export const TAME_DESPERATE = 0.3 // or tries at these when its last creature is nearly spent
const WEAR_TO = 0.45 // a tamer wears the foe below this before Holding for Respect
const FLEE_BELOW = 0.35

const out = (fight, pid) => [...fight.creatures.values()].filter((c) => c.owner === pid && c.out)
const bench = (fight, pid) => [...fight.creatures.values()].filter((c) => c.owner === pid && !c.out && !c.gone && c.hp >= c.maxHp / 2)
const wildStanding = (fight) => [...fight.creatures.values()].filter((c) => c.side === 'wild' && c.out)

/** One player's picks for the round. `intent` is 'tame' (noble, aiming to tame a lone creature), 'noble', 'ruthless', or 'reckless' (ruthless that only runs when a fight stalls). */
export function picks(fight, pid, intent) {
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

  const hurt = (c) => c.hp / c.maxHp
  const ours = mine.reduce((s, c) => s + hurt(c), 0) + spare.length
  const theirs = wild.reduce((s, c) => s + hurt(c), 0)
  // A player runs before their last creature is spent, once the fight is going against them, or at once when outnumbered.
  const cornered = mine.some((c) => c.status.root) || spare.length > 0
  const losing = intent !== 'reckless' && !cornered && ((mine.every((c) => hurt(c) < FLEE_BELOW) && ours < theirs * 0.6) || (wild.length > mine.length && theirs > ours * 1.5))

  if (intent === 'tame' && wild.length === 1 && p.freeSlot) {
    const w = wild[0]
    const R = fight.wildRespect.get(w.id).get(pid)
    const chance = tameChance(R, w.hp, w.maxHp, w.wildness)
    const last = spare.length === 0 && mine.every((c) => hurt(c) < 0.3)
    // Past full Respect with no hit small enough to keep it standing, waiting gains nothing.
    const stuck = R >= 100 && hurt(w) < WEAR_TO && mine.every((c) => nudge(c, w).kind === 'hold')
    if (chance >= TAME_AT || ((last || stuck) && chance >= TAME_DESPERATE)) return { stance: 'noble', tame: w.id, actions: {} }
    if (losing || (fight.round >= GIVE_UP && !mine.some((c) => c.status.root))) return { flee: true, actions: {} }
    for (const c of mine) {
      if (c.id in actions) continue
      const worn = spare.length > 0 && hurt(c) < 0.3 && !c.status.root
      if (worn) actions[c.id] = { kind: 'swap', in: spare.shift().id }
      else if (hurt(w) < WEAR_TO && R < 100) actions[c.id] = { kind: 'hold' }
      else actions[c.id] = hurt(w) < WEAR_TO && !stuck ? nudge(c, w) : choose(fight, c)
    }
    return { stance: 'noble', actions }
  }
  if (losing || (fight.round >= GIVE_UP && !mine.some((c) => c.status.root))) return { flee: true, actions: {} }
  for (const c of mine) if (!(c.id in actions)) actions[c.id] = choose(fight, c)
  return { stance: intent === 'ruthless' || intent === 'reckless' ? 'ruthless' : 'noble', actions }
}

// The hardest single-target hit that can't spend `w` even on the top roll, or a Hold: wearing a foe down to tame it.
function nudge(c, w) {
  let best = { kind: 'hold' }, most = 0
  for (const m of c.moves) {
    if (m.power === 0 || m.target !== 'foe' || m.cost > c.stamina) continue
    const top = damage(c, w, m, { stance: 'noble', roll: ROLL[1] }) * (w.status.mark ? MARK_X : 1)
    if (top < w.hp - 1 && top > most) { most = top; best = { kind: 'move', move: m.name, target: w.id } }
  }
  return best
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
