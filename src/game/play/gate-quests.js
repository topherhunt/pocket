// The quest gates in play (design/pocket/quests/gates.md): who speaks where, what each step takes, and the door seals until its gate's quests are done. Three-free. The plan is pure (src/pocket/quests/gates.js); what she has done lives in Progress.

import { FORMS } from '../../pocket/stats.js'
import { planGates } from '../../pocket/quests/gates.js'
import { timeOf } from '../../pocket/wild-world.js'
import { give } from '../../v2/shops/economy.js'
import { LOCK_SEAL_M } from './locks.js'

/** Keeps a quest gate's seal id apart from guardians' and locks'. */
const SEAL_ID = 2000
const NOTICE_M = 14
const NOTICE_EVERY_S = 60
/** Nearer than this a next step needs no directions, metres. */
const SAME_SPOT_M = 40
const FIGHT_PREFIX = 'quest:gate:'
export const isGateFight = (enc) => enc.quest !== undefined && enc.quest.startsWith(FIGHT_PREFIX)
/** The hours she can keep a vigil in. */
const isNight = (hour) => hour >= 21 || hour < 4

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const cap = (s) => s[0].toUpperCase() + s.slice(1)
export const compass = (dx, dz) => COMPASS[Math.round(((Math.atan2(dx, -dz) + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8]

export class GateQuests {
  constructor(game) {
    this.game = game
    const names = new Map(game.host.facts.settlements.map((s) => [s.id, s.name]))
    this.plan = planGates(game.world, (t) => { if (!names.has(t.id)) throw new Error(`gates: no name for ${t.id}`); return names.get(t.id) })
    this.gates = this.plan.gates
    this.quests = this.gates.flatMap((g) => g.quests)
    this.byEdge = new Map(this.gates.flatMap((g) => g.doors.map((d) => [d.edge, g])))
    this.toldAt = new Map()
    this.fighting = null // the number of the quest whose fight is on
  }

  #state(n) {
    const { gates } = this.game.progress
    gates[n] ??= { step: 0, got: [], wave: 0 }
    return gates[n]
  }

  done(n) {
    return this.#state(n).step >= this.quests[n - 1].steps.length
  }

  get allDone() {
    return this.quests.every((q) => this.done(q.n))
  }

  /** Whether all of gate `g`'s quests are done. */
  opened(g) {
    return g.quests.every((q) => this.done(q.n))
  }

  /** The step quest `g` waits on, or null when it is done. */
  current(g) {
    const s = this.#state(g.n)
    return s.step >= g.steps.length ? null : g.steps[s.step]
  }

  /** Whether the door on graph edge `edge` is shut by a gate's quests. */
  shut(edge) {
    const g = this.byEdge.get(edge)
    return g !== undefined && !this.opened(g)
  }

  /** The seal id of the shut door whose disc holds (x, z), or -1. */
  sealedAt(x, z) {
    for (const g of this.gates) {
      if (this.opened(g)) continue
      for (const d of g.doors) if (Math.hypot(x - d.x, z - d.z) <= LOCK_SEAL_M) return SEAL_ID + g.n
    }
    return -1
  }

  /** Where quest `g`'s step in hand can be taken up: `[{ id, n, name, x, z, room }]`. */
  stepSpeakers(g) {
    const s = this.current(g), { got } = this.#state(g.n)
    if (this.#atKeeper(g, s)) return [this.#keeperSpeaker(g)]
    return s.at.flatMap((a, k) => (got.includes(k) ? [] : [{ id: `${g.keeper.id}:${k}`, n: g.n, name: s.who, ...a }]))
  }

  #keeperSpeaker(g) {
    return { id: g.keeper.id, n: g.n, name: g.keeper.name, x: g.keeper.x, z: g.keeper.z, room: g.keeper.room }
  }

  /** Everyone she can hail: each open quest's keeper, and whoever its step in hand is at. */
  speakers() {
    return this.quests.filter((g) => !this.done(g.n)).flatMap((g) => (this.#atKeeper(g, this.current(g)) ? this.stepSpeakers(g) : [this.#keeperSpeaker(g), ...this.stepSpeakers(g)]))
  }

  /** The keepers, as people to draw. */
  keepers() {
    return this.quests.map((g) => g.keeper)
  }

  /** Where speaker `id` stands. */
  at(id) {
    const s = this.speakers().find((q) => q.id === id)
    if (s === undefined) throw new Error(`gates: ${id} is not a speaker now`)
    return s
  }

  /** Whether she holds a creature of the element quest `g` asks to see. */
  shows(g) {
    return [...this.game.party.creatures.values()].some((c) => FORMS[c.form].elements.includes(g.element))
  }

  /** Whether `form` would answer a show step now waiting. */
  wants(form) {
    return this.quests.some((g) => !this.done(g.n) && this.current(g).kind === 'show' && FORMS[form].elements.includes(g.element))
  }

  /** Whether step `s` of `g` can be done now: the night and show steps wait on the world. */
  ready(g, s) {
    if (s.kind === 'night') return isNight(timeOf(this.game.clock).hour)
    return s.kind !== 'show' || this.shows(g)
  }

  #whereNext(g) {
    const s = this.current(g)
    if (s === null) return ''
    const { got } = this.#state(g.n), { x, z } = this.game.player
    const left = s.at.filter((_, k) => !got.includes(k))
    const a = left.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b))
    const d = Math.hypot(a.x - x, a.z - z)
    if (d < SAME_SPOT_M) return ''
    const what = left.length > 1 ? `${left.length} places left, the nearest` : 'Next'
    return ` (${what}: ${(d / 1000).toFixed(1)} km ${compass(a.x - x, a.z - z)}, in the ${a.biome}.)`
  }

  #atKeeper(g, s) {
    return s.at[0].x === g.keeper.x && s.at[0].z === g.keeper.z
  }

  #questOf(id) {
    const g = this.quests[Number(id.split(':')[1]) - 1]
    if (g === undefined) throw new Error(`gates: no quest ${id}`)
    return g
  }

  /** Speaker `id` hailed: `{ name, text, options }`. */
  speak(id) {
    const g = this.#questOf(id), s = this.current(g)
    if (id === g.keeper.id && !this.#atKeeper(g, s)) return { id, name: g.keeper.name, text: `"${g.title}." I will not lift my bar until that is done.${this.#whereNext(g)}`, options: [] }
    if (!this.ready(g, s)) return { id, name: s.who, text: s.wait, options: [] }
    const options = s.options === undefined ? [{ id: 'go', label: s.go }] : s.options.map((o) => ({ id: o.id, label: o.label }))
    return { id, name: s.who, text: s.say, options: [...options, { id: 'leave', label: 'Not yet' }] }
  }

  /** Option `option` of speaker `id` chosen. */
  choose(id, option) {
    const g = this.#questOf(id), s = this.current(g), state = this.#state(g.n), { game } = this
    if (option === 'leave') return { id, name: s.who, text: 'You step back, for now.', options: [] }
    if (!this.ready(g, s)) throw new Error(`gates: ${id} is not ready`)
    if (s.kind === 'fight') {
      this.fighting = g.n
      game.stageFight({ id: `${FIGHT_PREFIX}${g.n}:${s.id}:${state.wave}`, biome: s.at[0].biome, pack: s.pack }, s.level, s.at[0].x, s.at[0].z)
      return { id, name: s.who, text: s.say, options: [] }
    }
    if (s.kind === 'tokens') {
      const k = Number(id.split(':')[2])
      state.got.push(k)
      if (state.got.length < s.at.length) return { id, name: s.who, text: `${s.take} (${state.got.length} of ${s.at.length}.)${this.#whereNext(g)}`, options: [] }
      return this.#advance(g, id, s.take)
    }
    if (s.options === undefined) return this.#advance(g, id, '')
    const o = s.options.find((q) => q.id === option)
    if (o === undefined) throw new Error(`gates: ${id} has no option ${option}`)
    if (o.coin !== undefined) game.purse = give(game.purse, {}, Math.max(o.coin, -game.purse.coins))
    if (o.act !== undefined) game.host.storyAct(o.act, s.at[0].x, s.at[0].z)
    return this.#advance(g, id, o.reply)
  }

  // The step is done. What the speaker says closes it; a next step on the spot opens straight on, so a scene reads as one.
  #advance(g, id, said) {
    const state = this.#state(g.n), { game } = this, who = g.steps[state.step].who
    state.step++
    state.got = []
    state.wave = 0
    if (this.done(g.n)) {
      const gate = this.gates[g.gate - 1], left = gate.quests.filter((q) => !this.done(q.n)).length
      game.notices.push(left === 0 ? `The way stands open: ${g.title}.` : `${g.title}: one bar lifts, ${left} still hold the way.`)
      if (g.medal) game.notices.push(`A medal for that: ${game.medals.count} of ${game.medals.total}.`)
      return { id, name: who, text: said === '' ? (left === 0 ? 'The bars lift. The way on is open.' : 'One bar lifts. Others still hold the way.') : said, options: [] }
    }
    const next = this.current(g), where = this.#whereNext(g)
    game.notices.push(`${g.title}: ${next.who} next.${where}`)
    if (where !== '' || said !== '') return { id, name: who, text: `${said}${where}`.trim(), options: [] }
    return this.speak(this.#atKeeper(g, next) ? g.keeper.id : `${g.keeper.id}:0`)
  }

  /** The fight a quest asked for is over: a win moves the quest on, anything else leaves the step to try again. */
  fightDone(result) {
    const n = this.fighting
    if (n === null) throw new Error('gates: no quest fight is on')
    this.fighting = null
    if (result.winner !== 'players' || result.fled) return
    const g = this.quests[n - 1], s = this.current(g), state = this.#state(n)
    state.wave++
    if (state.wave < s.waves) this.game.notices.push(`They fall back. ${s.waves - state.wave} more to come.`)
    else this.#advance(g, null, '')
  }

  /** One frame: a shut door she walks up to says who holds it, nearest keeper first. */
  update() {
    const { game } = this, { x, z } = game.player, now = game.clock.seconds
    for (const g of this.gates) {
      if (this.opened(g) || now < (this.toldAt.get(g.n) ?? -Infinity)) continue
      if (!g.doors.some((d) => Math.hypot(x - d.x, z - d.z) <= NOTICE_M)) continue
      this.toldAt.set(g.n, now + NOTICE_EVERY_S)
      const left = g.quests.filter((q) => !this.done(q.n))
      const { keeper } = left.reduce((b, q) => (Math.hypot(q.keeper.x - x, q.keeper.z - z) < Math.hypot(b.keeper.x - x, b.keeper.z - z) ? q : b))
      const dx = keeper.x - x, dz = keeper.z - z, d = Math.hypot(dx, dz)
      const more = left.length > 1 ? ` ${left.length} bars hold this way.` : ''
      game.notices.push(d < SAME_SPOT_M ? `The way is shut.${more} ${cap(keeper.name)} holds one.` : `The way is shut.${more} ${cap(keeper.name)} holds one, ${(d / 1000).toFixed(1)} km ${compass(dx, dz)}, in the ${keeper.biome}.`)
    }
  }
}
