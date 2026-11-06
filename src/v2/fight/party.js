// The creatures she holds, in the running game: each one's level, XP, HP and Respect, which are in her six and which walk
// beside her, and how a fight, the clock, an inn bed or a handler change them (design/pocket/systems/pocket.md, respect.md,
// combat.md). Renderer-free; the rules are src/pocket's. scripts/check-fight.mjs drives it headless.

import { Pocket, SIX, WALKING, foldHeal } from '../../pocket/pocket.js'
import { OWN, ROTATION, START, afterFold, bound } from '../../pocket/respect.js'
import { localId } from '../../pocket/shared-fight.js'
import { fighter, formStats, worth, FORMS, MOVES } from '../../pocket/stats.js'
import { BIOMES } from '../../pocket/quests/facts.js'

// XP (design/pocket/systems/progression.md, Earning levels). Every number the balance pass tunes is in this table.
export const XP = {
  fights: 28, // equal fights that make a level, once past the first levels
  ramp: 3, // ...and at level L before that, this many times L
  gap: 1.25, // a win pays this to the power of (foe level - your level): 5 under pays a third, 10 under a tenth
  cap: 3, // the most that reaches, for a foe well above you
  tier: [0.7, 1.5], // a foe's worth over your form's at the foe's level, kept inside these
  packShare: 0.25, // of a pack, the best pay counts in full and each other one at this share
  levelLinear: 12.8, // a level costs levelLinear * L + levelQuad * L^2 XP: each costs more than the last, faster than linear
  levelQuad: 0.4,
  walkFoeLevel: 6, // a walked hour pays as a win over a foe of the walker's own form at this level...
  walkShare: 0.1, // ...times this, so walking stops paying once the walker has outgrown that level
  toNext: (level) => XP.levelLinear * level + XP.levelQuad * level * level,
}
export const MAX_LEVEL = 100

const fightsAt = (level) => Math.min(XP.fights, XP.ramp * level)
/** XP a win over a foe of your own level and tier pays at `level`. */
const evenWin = (level) => XP.toNext(level) / fightsAt(level)
const gapPay = (foeLevel, level) => Math.min(XP.cap, XP.gap ** (foeLevel - level))

/** XP a win over `foe` (a fighter) pays creature `c`. */
export const winXp = (c, foe) => {
  const tier = worth(foe) / worth(formStats(c.form, foe.level))
  return evenWin(c.level) * gapPay(foe.level, c.level) * Math.max(XP.tier[0], Math.min(XP.tier[1], tier))
}

/** XP beating all of `wild` pays creature `c`: its best pay, and a share of the rest. */
export const packXp = (c, wild) => {
  const pays = wild.map((w) => winXp(c, w)).sort((a, b) => b - a)
  return pays[0] + XP.packShare * pays.slice(1).reduce((s, x) => s + x, 0)
}

/** XP an in-world hour of walking pays creature `c`. */
export const walkXp = (c) => XP.walkShare * evenWin(c.level) * gapPay(XP.walkFoeLevel, c.level)

export class Party {
  constructor() {
    this.pocket = new Pocket()
    this.creatures = new Map()
    this.next = 1
    this.hour = null // the in-world hour of the last tick()
    this.lastWith = new Map() // id -> in-world day it last fought
    this.lead = [] // the ids she chose to walk first, in order
  }

  /** The slot count is the enchanter's to sell (ShopHost keeps it); the Pocket here follows it. */
  syncSlots(n) {
    if (!Number.isInteger(n) || n < this.pocket.tamed.size) throw new Error(`Party.syncSlots: ${n} slots under ${this.pocket.tamed.size} held`)
    this.pocket.slots = n
  }

  get free() {
    return this.pocket.free
  }

  get(id) {
    const c = this.creatures.get(id)
    if (!c) throw new Error(`Party: no creature ${id}`)
    return c
  }

  /** A creature joins (tamed, the starter, a hatchling). It takes a slot, joins the six if there is room and walks if there is room. */
  add(form, level, respect, hp = null, starter = false) {
    const id = `m${this.next++}`
    const s = formStats(form, level)
    this.pocket.seal(id, form)
    this.creatures.set(id, { id, form, level, xp: 0, moves: [...FORMS[form].moves], maxHp: s.maxHp, hp: hp === null ? s.maxHp : Math.min(hp, s.maxHp), respect: bound(respect), starter, talkedAt: null })
    if (this.pocket.six.has(id) && this.pocket.walking.size < WALKING) this.pocket.callOut(id)
    return id
  }

  /** The creature leaves her (released, or it chose not to stay): its slot is free again. */
  release(id) {
    this.get(id)
    this.pocket.release(id)
    this.creatures.delete(id)
    this.lastWith.delete(id)
    this.lead = this.lead.filter((l) => l !== id)
    this.rewalk()
  }

  /** The hermit's night (quests/shipmate.md): the starter stays at her side when its Respect is `keepAt` or more, else it stays with him and its slot frees. { respect, kept }; a starter she no longer holds counts as Respect 0. */
  resolveStarter(keepAt) {
    const s = [...this.creatures.values()].find((c) => c.starter)
    if (s === undefined) return { respect: 0, kept: false }
    const kept = s.respect >= keepAt
    if (kept) s.starter = false
    else this.release(s.id)
    return { respect: s.respect, kept }
  }

  /** Able to come out: anything not fainted. */
  fit(c) {
    return c.hp > 0
  }

  /** Her six as combat fighters, at their current HP and Respect. */
  six() {
    return [...this.pocket.six].map((id) => this.get(id)).map((c) => fighter(c.id, c.form, c.level, { hp: c.hp, respect: c.respect, moves: c.moves.map((n) => MOVES[n]) }))
  }

  /** The level of her strongest. */
  top() {
    let best = 0
    for (const id of this.pocket.six) best = Math.max(best, this.get(id).level)
    return best
  }

  /** The walkers fit to come out first, at most `n`. */
  out(n) {
    return [...this.pocket.walking].map((id) => this.get(id)).filter((c) => this.fit(c)).slice(0, n).map((c) => c.id)
  }

  /** The creatures she chose to lead walk beside her, then the best-levelled of the six, three in all; those under half HP rest in the Fold while the six has anyone healthier, and the fainted always do. */
  rewalk() {
    for (const id of [...this.pocket.walking]) this.pocket.recall(id)
    const rank = (c) => { const i = this.lead.indexOf(c.id); return i < 0 ? this.lead.length : i }
    const hurt = (c) => (c.hp < c.maxHp / 2 ? 1 : 0)
    const ready = [...this.pocket.six].map((id) => this.get(id)).filter((c) => this.fit(c)).sort((a, b) => hurt(a) - hurt(b) || rank(a) - rank(b) || b.level - a.level)
    for (const c of ready.slice(0, WALKING)) this.pocket.callOut(c.id)
  }

  /** She chooses who walks first: `ids`, in order, all of the six. */
  setLead(ids) {
    for (const id of ids) if (!this.pocket.six.has(id)) throw new Error(`Party.setLead: ${id} is not of the six`)
    this.lead = ids
    this.rewalk()
  }

  /** A fight starts on in-world `day`: a six unseen for ROTATION.unseenDays lifts everyone's Respect once. */
  rotate(day) {
    let lift = false
    for (const id of this.pocket.six) {
      const seen = this.lastWith.get(id)
      if (seen !== undefined && day - seen >= ROTATION.unseenDays) lift = true
      this.lastWith.set(id, day)
    }
    if (lift) for (const c of this.creatures.values()) c.respect = bound(c.respect + ROTATION.gain)
  }

  /** It becomes its next form, keeping level, Respect and its four moves, healed in full. */
  evolve(id) {
    const c = this.get(id)
    c.form = FORMS[c.form].into
    this.pocket.evolved(id, c.form)
    c.maxHp = formStats(c.form, c.level).maxHp
    c.hp = c.maxHp
  }

  gainXp(c, xp) {
    c.xp += xp
    const from = c.level
    while (c.level < MAX_LEVEL && c.xp >= XP.toNext(c.level)) {
      c.xp -= XP.toNext(c.level)
      c.level++
      c.maxHp = formStats(c.form, c.level).maxHp
      c.hp = c.maxHp
    }
    return c.level - from
  }

  /**
   * Writes a finished fight back: HP and Respect of every creature that took part, XP to the winners' fighters, a tamed
   * creature added. `fight` is combat.js's, `result` FieldFight.result(), `wild` the wild fighters it began with, `pid` her id in
   * it (a shared fight's creature ids are `pid/id`). Each of a player's creatures that fought earns the pack's XP (packXp) times `xpMul`. A party with nothing left standing is a blackout however the fight ended.
   * Returns { levels: [{ id, to }], tamed: id | null, blackout }.
   */
  settle(fight, result, wild, pid = 'you', xpMul = 1) {
    for (const m of result.mine) Object.assign(this.get(localId(pid, m.id)), { hp: Math.max(0, m.hp), respect: bound(m.respect) })
    const levels = []
    if (result.winner === 'players' && !result.fled) {
      const fought = [...fight.creatures.values()].filter((c) => c.owner === pid && c.fought && c.gone !== 'spent')
      for (const f of fought) {
        const c = this.get(localId(pid, f.id))
        if (this.gainXp(c, xpMul * packXp(c, wild)) > 0) levels.push({ id: c.id, to: c.level })
      }
    }
    const tamed = result.tamed ? this.add(result.tamed.form, result.tamed.level, result.tamed.respect, result.tamed.hp) : null
    const all = [...this.creatures.values()]
    const blackout = fight.players.get(pid).hp === 0 || (all.length > 0 && all.every((c) => c.hp <= 0))
    if (blackout) this.healAll()
    this.rewalk()
    return { levels, tamed, blackout }
  }

  /** Feeding `id` a food it likes: Respect +OWN.food, every time. */
  feed(id) {
    const c = this.get(id)
    c.respect = bound(c.respect + OWN.food)
  }

  /** Whether `id` will hear another word at in-world `hour` (clock.elapsed): one talk per OWN.talkEveryH hours. */
  canTalk(id, hour) {
    const c = this.get(id)
    return c.talkedAt === null || hour >= c.talkedAt + OWN.talkEveryH
  }

  /** Talking to `id` at in-world `hour`: Respect +OWN.talk; throws when it was talked to less than OWN.talkEveryH hours ago. */
  talk(id, hour) {
    if (!this.canTalk(id, hour)) throw new Error(`Party.talk: ${id} was talked to at hour ${this.get(id).talkedAt.toFixed(2)}, again from ${(this.get(id).talkedAt + OWN.talkEveryH).toFixed(2)}`)
    const c = this.get(id)
    c.talkedAt = hour
    c.respect = bound(c.respect + OWN.talk)
  }

  /** The inn bed or the handler: everyone to full health. */
  healAll() {
    for (const c of this.creatures.values()) c.hp = c.maxHp
    this.rewalk()
  }

  /** A lost fight: every creature's progress toward its next level is gone; levels stay. */
  forgetXp() {
    for (const c of this.creatures.values()) c.xp = 0
  }

  /** Brewed heal on one creature outside a fight; a revive on a spent one. Returns false when the item has nothing to do. */
  use(id, effect) {
    const c = this.get(id)
    if (effect.k === 'heal') {
      if (c.hp === 0 || c.hp >= c.maxHp) return false
      c.hp = Math.min(c.maxHp, c.hp + Math.round(effect.frac * c.maxHp))
    } else if (effect.k === 'revive') {
      if (c.hp > 0) return false
      c.hp = Math.max(1, Math.round(effect.frac * c.maxHp))
      c.respect = bound(c.respect + effect.respect)
    } else throw new Error(`Party.use: ${effect.k} is not a creature item`)
    this.rewalk()
    return true
  }

  /** The in-world clock reached `hour`: walkers earn XP and Respect, the sealed heal and drift towards the Fold's floor; with no fit walker, a fit one of the six walks out. */
  tick(hour) {
    if (this.hour === null) { this.hour = hour; return }
    const dh = hour - this.hour
    this.hour = hour
    if (dh <= 0) return
    for (const c of this.creatures.values()) {
      if (this.pocket.walking.has(c.id)) {
        c.respect = bound(c.respect + (OWN.walkPerDay * dh) / 24)
        this.gainXp(c, walkXp(c) * dh)
      } else {
        c.respect = afterFold(c.respect, dh / 24)
        c.hp = foldHeal(c.hp, c.maxHp, dh)
      }
    }
    if (this.out(1).length === 0 && [...this.pocket.six].some((id) => this.fit(this.get(id)))) this.rewalk()
  }

  /** The enchanter's table: `ids` become the six (all held, at most SIX). Walkers outside it are recalled. */
  setSix(ids) {
    this.pocket.retune(ids)
    this.rewalk()
  }

  /** The best-levelled held creatures become the six. */
  retuneBest() {
    this.setSix([...this.creatures.values()].sort((a, b) => b.level - a.level).slice(0, SIX).map((c) => c.id))
  }

  /** Swap one of the six for a held creature outside it. */
  swapIn(outId, inId) {
    if (!this.pocket.six.has(outId) || this.pocket.six.has(inId)) throw new Error(`Party.swapIn: ${outId} out of the six, ${inId} in`)
    this.setSix([...this.pocket.six].map((id) => (id === outId ? inId : id)))
  }

  save() {
    return {
      next: this.next, hour: this.hour, slots: this.pocket.slots,
      creatures: [...this.creatures.values()].map((c) => ({ ...c })),
      six: [...this.pocket.six], walking: [...this.pocket.walking], lead: [...this.lead], lastWith: [...this.lastWith],
    }
  }

  /** Restores a `save()` doc; throws on any form that no longer exists. */
  static load(doc) {
    const p = new Party()
    p.next = doc.next
    p.hour = doc.hour
    p.pocket.slots = doc.slots
    p.lead = doc.lead
    for (const c of doc.creatures) {
      if (!FORMS[c.form]) throw new Error(`Party.load: no form ${c.form}`)
      if (!('talkedAt' in c)) throw new Error(`Party.load: creature ${c.id} has no talkedAt (a save from before talking was timed)`)
      if (!Array.isArray(c.moves)) throw new Error(`Party.load: creature ${c.id} has no moves (a save from before moves carried over evolution)`)
      p.pocket.seal(c.id, c.form)
      p.creatures.set(c.id, { ...c })
    }
    p.pocket.retune(doc.six)
    for (const id of doc.walking) p.pocket.callOut(id)
    p.lastWith = new Map(doc.lastWith)
    return p
  }
}

/** The biome an apex tame counts for in the quest (an `apex-tamed` event), or null: only a tier A form of a surface biome does; a cavern apex is a tame with no quest beat. */
export const apexBiome = (form) => (form.tier === 'A' && BIOMES.includes(form.biome) ? form.biome : null)

const SURFACE = new Set(['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow'])

// Too frail at level 2 to win the starting ring's level-1 fights (check-pocket-play), so no shipmate carried one home.
const TOO_FRAIL = new Set(['Bogpip', 'Mirenymph', 'Puffcap'])

/** The likeable basics a shipmate might have carried home: hatchling-tier first forms of the surface biomes that are not fierce or too frail for the ring. */
export const STARTERS = Object.values(FORMS).filter((f) => f.tier === 'H' && f.stage === 0 && f.temperament !== 'fierce' && SURFACE.has(f.biome) && !TOO_FRAIL.has(f.form)).map((f) => f.form).sort()

/** The starter, rolled from `seed`: a dead shipmate's creature (quests/opening.md beat 3). */
export const starterForm = (seed) => STARTERS[seed % STARTERS.length]
export const STARTER_LEVEL = 3
export const STARTER_RESPECT = START.starter
