// The creatures she holds, in the running game: each one's level, XP, HP and Respect, which are in her six and which walk
// beside her, and how a fight, the clock, an inn bed or a handler change them (design/pocket/systems/pocket.md, respect.md,
// combat.md). Renderer-free; the rules are src/pocket's. scripts/check-fight.mjs drives it headless.

import { Pocket, SIX, WALKING, foldHeal } from '../../pocket/pocket.js'
import { OWN, ROTATION, START, afterFold, bound } from '../../pocket/respect.js'
import { localId } from '../../pocket/shared-fight.js'
import { fighter, formStats, worth, FORMS } from '../../pocket/stats.js'
import { BIOMES } from '../../pocket/quests/facts.js'

// Placeholders shared with the headless journey (src/pocket/sim/journey.js XP).
export const XP = { toNext: (level) => 8 * level, perWorth: 8, perWalkHour: 2 }
export const MAX_LEVEL = 100

export class Party {
  constructor() {
    this.pocket = new Pocket()
    this.creatures = new Map()
    this.next = 1
    this.hour = null // the in-world hour of the last tick()
    this.lastWith = new Map() // id -> in-world day it last fought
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
    this.creatures.set(id, { id, form, level, xp: 0, maxHp: s.maxHp, hp: hp === null ? s.maxHp : Math.min(hp, s.maxHp), respect: bound(respect), starter })
    if (this.pocket.six.has(id) && this.pocket.walking.size < WALKING) this.pocket.callOut(id)
    return id
  }

  /** The creature leaves her (released, or it chose not to stay): its slot is free again. */
  release(id) {
    this.get(id)
    this.pocket.release(id)
    this.creatures.delete(id)
    this.lastWith.delete(id)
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

  /** Healthy enough to come out (a spent creature rests until half). */
  fit(c) {
    return c.hp >= c.maxHp / 2
  }

  /** Her six as combat fighters, at their current HP and Respect. */
  six() {
    return [...this.pocket.six].map((id) => this.get(id)).map((c) => fighter(c.id, c.form, c.level, { hp: c.hp, respect: c.respect }))
  }

  /** The walkers fit to come out first, at most `n`. */
  out(n) {
    return [...this.pocket.walking].map((id) => this.get(id)).filter((c) => this.fit(c)).slice(0, n).map((c) => c.id)
  }

  /** The three best-levelled fit creatures of the six walk beside her; the hurt rest in the Fold. */
  rewalk() {
    for (const id of [...this.pocket.walking]) this.pocket.recall(id)
    const ready = [...this.pocket.six].map((id) => this.get(id)).filter((c) => this.fit(c)).sort((a, b) => b.level - a.level)
    for (const c of ready.slice(0, WALKING)) this.pocket.callOut(c.id)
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
   * it (a shared fight's creature ids are `pid/id`). Every player who fought gets the wild's full worth, split over their own.
   * Returns { levels: [{ id, to }], tamed: id | null, blackout }.
   */
  settle(fight, result, wild, pid = 'you') {
    for (const m of result.mine) Object.assign(this.get(localId(pid, m.id)), { hp: Math.max(0, m.hp), respect: bound(m.respect) })
    const levels = []
    if (result.winner === 'players' && !result.fled) {
      const fought = [...fight.creatures.values()].filter((c) => c.owner === pid && c.fought && c.gone !== 'spent')
      const xp = wild.reduce((s, w) => s + worth(w) * XP.perWorth, 0)
      for (const f of fought) {
        const c = this.get(localId(pid, f.id))
        if (this.gainXp(c, Math.ceil(xp / fought.length)) > 0) levels.push({ id: c.id, to: c.level })
      }
    }
    const tamed = result.tamed ? this.add(result.tamed.form, result.tamed.level, result.tamed.respect, result.tamed.hp) : null
    const blackout = fight.players.get(pid).hp === 0
    if (blackout) this.healAll()
    this.rewalk()
    return { levels, tamed, blackout }
  }

  /** The inn bed or the handler: everyone to full health. */
  healAll() {
    for (const c of this.creatures.values()) c.hp = c.maxHp
    this.rewalk()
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
        this.gainXp(c, XP.perWalkHour * dh)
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
      six: [...this.pocket.six], walking: [...this.pocket.walking], lastWith: [...this.lastWith],
    }
  }

  /** Restores a `save()` doc; throws on any form that no longer exists. */
  static load(doc) {
    const p = new Party()
    p.next = doc.next
    p.hour = doc.hour
    p.pocket.slots = doc.slots
    for (const c of doc.creatures) {
      if (!FORMS[c.form]) throw new Error(`Party.load: no form ${c.form}`)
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
export const STARTER_LEVEL = 2
export const STARTER_RESPECT = START.starter
