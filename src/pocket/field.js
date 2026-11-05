// A fight in the world (combat.md, Where a fight happens, Fleeing): where everyone stands, what the wrist menu offers,
// the walk-up-and-kneel Tame, and the chase after you flee, around combat.js's rounds. Pure and renderer-free: the
// running game feeds it positions and wrist picks and moves the bodies; scripts/check-pocket-field.mjs drives it headless.

import { PLAYER_CAP, PLAYER_HIT, PLAYER_SPREAD, resolveRound } from './combat.js'
import { chaseRoll, chases, escaped } from './encounter.js'
import { SIDE_MAX } from './gather.js'
import { tameChance } from './respect.js'

// Placeholders until the headset says otherwise.
export const STAGE = { gapM: 5, spreadM: 1.6, behindM: 2.5, asideM: 3, clearM: 1.5 }
export const KNEEL = { dropM: 0.45, reachM: 1.5 } // head this far below standing, this close to the foe
export const CHASE = { reachM: 1.2, everyS: 1.5 }

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/**
 * Where each body stands for the face-off: the wild ones where they met, yours in a line `gapM` from the lead towards
 * you, you `behindM` behind them. With `aside`, yours step off the line (Tame). Returns Map id -> { x, z, face }, with
 * 'you' for the player; `face` is the heading in radians, atan2(dx, dz). `sizes` (id -> drawn metres, every wild and mine id) widens the stage for big bodies: the gap
 * is at least half the lead plus half the biggest of yours plus `clearM`, and yours stand at least 0.8 of that biggest apart.
 */
export function stage(you, wild, mine, { aside = false, sizes = null } = {}) {
  const lead = wild[0]
  const d = dist(you, lead)
  if (d < 1e-6) throw new Error('stage: you are standing on the lead')
  const ux = (you.x - lead.x) / d, uz = (you.z - lead.z) / d // lead -> you
  const px = -uz, pz = ux
  const big = sizes === null ? 0 : Math.max(0, ...mine.map((id) => sizes.get(id)))
  const gap = sizes === null ? STAGE.gapM : Math.max(STAGE.gapM, sizes.get(lead.id) / 2 + big / 2 + STAGE.clearM)
  const spread = Math.max(STAGE.spreadM, 0.8 * big)
  const cx = lead.x + ux * gap, cz = lead.z + uz * gap
  const toLead = Math.atan2(-ux, -uz)
  const at = new Map()
  for (const w of wild) at.set(w.id, { x: w.x, z: w.z, face: Math.atan2(cx - w.x, cz - w.z) })
  mine.forEach((id, i) => {
    const off = (i - (mine.length - 1) / 2) * spread + (aside ? Math.sign(i - (mine.length - 1) / 2 || 1) * STAGE.asideM : 0)
    at.set(id, { x: cx + px * off, z: cz + pz * off, face: toLead })
  })
  at.set('you', { x: cx + ux * (STAGE.behindM + big / 2), z: cz + uz * (STAGE.behindM + big / 2), face: toLead })
  return at
}

/** What the wrist offers player `pid` this round. Every entry says whether it can be picked now, and why not. */
export function menu(fight, pid) {
  const p = fight.players.get(pid)
  const all = [...fight.creatures.values()]
  const wild = all.filter((c) => c.side === 'wild' && c.out)
  const mine = all.filter((c) => c.owner === pid)
  const out = mine.filter((c) => c.out)
  const bench = mine.filter((c) => !c.out && !c.gone && c.hp >= 1).map((c) => c.id)
  const rooted = out.some((c) => c.status.root)
  const lone = wild.length === 1 ? wild[0] : null
  return {
    stance: p.stance,
    creatures: out.map((c) => ({
      id: c.id,
      moves: c.moves.map((m) => ({ name: m.name, element: m.element, cost: m.cost, legal: m.cost <= c.stamina, target: m.target, desc: m.desc })),
      swap: c.status.root ? [] : bench,
      stamina: c.stamina,
    })),
    // A slot a spent or feared creature left can be filled once.
    refill: mine.filter((c) => !c.out && c.gone && !c.refilled).map((c) => c.id),
    // More may come out on top of those here, up to SIDE_MAX a side (combat.md, Who fights).
    call: all.filter((c) => c.side === p.side && c.out).length < SIDE_MAX ? bench : [],
    foes: wild.map((w) => w.id),
    tame: !lone ? { legal: false, why: 'packmates still stand' } : fight.corrupt ? { legal: false, why: 'the corruption holds it' } : !p.freeSlot ? { legal: false, why: 'no free slot' } : { legal: true, target: lone.id, chance: tameChance(fight.wildRespect.get(lone.id).get(pid), lone.hp, lone.maxHp, lone.wildness) },
    flee: fight.pinned ? { legal: false, why: 'they have you cornered' } : rooted ? { legal: false, why: 'a creature is rooted' } : { legal: true },
  }
}

/**
 * One player's fight in the world. `phase`: 'pick' (the wrist is open), 'kneel' (Tame chosen: walk up and kneel),
 * 'chase' (you fled: who follows), 'wait' (a shared fight has your picks, and the others' are due), 'over'. `at` is where
 * the fight started, the leash's centre. `resolve(pid, pick)` is how a round gets resolved: alone, here; in a shared fight
 * it sends the pick and returns null, and the round lands in `landed()` once every client's events have come in order.
 */
export class FieldFight {
  constructor({ fight, pid, at, resolve = null }) {
    this.fight = fight
    this.pid = pid
    this.resolve = resolve
    this.at = { x: at.x, z: at.z }
    this.phase = 'pick'
    this.target = null
    this.chasers = null
    this.hits = 0
  }

  /** The wrist's submit: { stance, actions } for a round, { tame: id } to start walking up, or { flee: true }. */
  choose(pick) {
    if (this.phase !== 'pick') throw new Error(`FieldFight.choose: not picking (${this.phase})`)
    if (pick.tame) {
      const t = menu(this.fight, this.pid).tame
      if (!t.legal || t.target !== pick.tame) throw new Error(`FieldFight.choose: can't tame ${pick.tame}: ${t.why || 'not the lone foe'}`)
      this.phase = 'kneel'
      this.target = pick.tame
      return []
    }
    return this.#round(pick)
  }

  /** Changing your mind while walking up: back to the wrist. */
  cancelTame() {
    if (this.phase !== 'kneel') throw new Error('FieldFight.cancelTame: not taming')
    this.phase = 'pick'
    this.target = null
  }

  /**
   * One frame. `you` is { x, z, headY, standY }; `wildAt` maps wild id -> { x, z }; `sees(id)` is whether it can see
   * you; `groundSpeed(id)` and `yourSpeed` are m/s on this ground. Returns the frame's events; a 'hit-you' carries
   * damage for the game's vitals.
   */
  update(dt, { you, wildAt, sees, groundSpeed, yourSpeed }) {
    if (this.phase === 'kneel') {
      const w = wildAt.get(this.target)
      if (!w) throw new Error(`FieldFight.update: no position for ${this.target}`)
      if (dist(you, w) > KNEEL.reachM || you.standY - you.headY < KNEEL.dropM) return []
      const events = this.#round({ stance: 'noble', tame: this.target, actions: {} })
      this.target = null
      return events
    }
    if (this.phase !== 'chase') return []
    if (!this.chasers) {
      this.chasers = [...this.fight.creatures.values()]
        .filter((c) => c.side === 'wild' && c.out && chases({ ...c, groundSpeed: groundSpeed(c.id) }, yourSpeed, chaseRoll(this.fight.seed, c.id)))
        .map((c) => ({ id: c.id, family: c.family, tier: c.tier, unseenS: 0, sinceHit: CHASE.everyS }))
    }
    const events = []
    const fromFight = dist(you, this.at)
    for (const k of [...this.chasers]) {
      k.unseenS = sees(k.id) ? 0 : k.unseenS + dt
      k.sinceHit += dt
      if (escaped({ family: k.family, fromFight, unseenS: k.unseenS })) {
        this.chasers.splice(this.chasers.indexOf(k), 1)
        events.push({ type: 'escaped', id: k.id })
        continue
      }
      const w = wildAt.get(k.id)
      if (!w) throw new Error(`FieldFight.update: no position for chaser ${k.id}`)
      if (dist(you, w) <= CHASE.reachM && k.sinceHit >= CHASE.everyS) {
        k.sinceHit = 0
        const roll = 1 - PLAYER_SPREAD + this.#draw() * 2 * PLAYER_SPREAD
        events.push({ type: 'hit-you', id: k.id, damage: Math.min(PLAYER_CAP, Math.round(PLAYER_HIT[k.tier] * roll)) })
      }
    }
    if (this.chasers.length === 0) this.phase = 'over'
    return events
  }

  /** Who the game should move towards you this frame. */
  get chasing() {
    return this.phase === 'chase' && this.chasers ? this.chasers.map((k) => k.id) : []
  }

  /** What to write back to the Pocket once it's over: your creatures' HP and Respect, and a tamed creature. */
  result() {
    if (this.phase !== 'over') throw new Error(`FieldFight.result: not over (${this.phase})`)
    const all = [...this.fight.creatures.values()]
    const t = all.find((c) => c.gone === 'tamed' && c.tamedBy === this.pid)
    return {
      winner: this.fight.winner,
      fled: this.fight.players.get(this.pid).fled,
      mine: all.filter((c) => c.owner === this.pid).map((c) => ({ id: c.id, hp: c.hp, respect: c.respect, spent: c.gone === 'spent' })),
      tamed: t ? { form: t.form, level: t.level, hp: t.hp, respect: this.fight.wildRespect.get(t.id).get(this.pid) } : null,
    }
  }

  #round(pick) {
    if (this.resolve !== null) {
      this.resolve(this.pid, pick)
      this.phase = 'wait'
      return []
    }
    return this.landed(resolveRound(this.fight, new Map([[this.pid, pick]])))
  }

  /**
   * A round resolved (or a player left): back to the wrist, or over. Fleeing a fight alone starts the chase; in a
   * shared one the wild creatures stay with those still fighting, so there is none (netplay.md, Leaving).
   */
  landed(events) {
    const p = this.fight.players.get(this.pid)
    this.target = null
    if (this.resolve !== null && !p.present) this.phase = 'over'
    else if (p.fled) this.phase = 'chase'
    else this.phase = this.fight.over ? 'over' : 'pick'
    return events
  }

  // Chase-hit rolls, seeded off the fight so a replay hits the same.
  #draw() {
    let h = Math.imul((this.fight.seed ^ Math.imul(++this.hits, 0x9e3779b9)) >>> 0, 0x85ebca6b) >>> 0
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
  }
}
