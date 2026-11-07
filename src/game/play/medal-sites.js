// Medals in play (design/pocket/quests/gates.md, Medals): clearing forts and labyrinths, counting what she holds, and the trainers at the doors who will not fight her until she shows enough. Three-free; the plan is pure (src/pocket/medals.js), what she has cleared lives in Progress.

import { planMedals } from '../../pocket/medals.js'
import { packAt } from '../../pocket/quests/gates.js'
import { compass } from './gate-quests.js'

export const MEDAL_SPEAKER = 'medal:'
const FIGHT_PREFIX = 'quest:medal:'
export const isMedalFight = (enc) => enc.quest !== undefined && enc.quest.startsWith(FIGHT_PREFIX)
/** The foes of each fight in clearing a site; whoever holds it comes last and stands one level over. */
const WAVES = [2, 2, 3]
const REFUSED_EVERY_S = 60

export class MedalSites {
  constructor(game) {
    this.game = game
    this.plan = planMedals(game.world, game.questGates.plan, new Set(game.guardians.keepers().map((k) => k.guardian)))
    this.sites = this.plan.sources.filter((s) => s.kind !== 'quest')
    this.waves = new Map() // site id -> fights won there since she last lost one
    this.toldAt = new Map()
    this.fighting = null // the site whose fight is on
  }

  #held(s) {
    return s.kind === 'quest' ? this.game.questGates.done(s.n) : this.game.progress.medals.has(s.id)
  }

  get count() {
    return this.plan.sources.filter((s) => this.#held(s)).length
  }

  get total() {
    return this.plan.sources.length
  }

  /** The medals guardian `id` still wants to see. */
  short(id) {
    const door = this.plan.doors.get(id)
    return door === undefined ? 0 : Math.max(0, door.need - this.count)
  }

  /** The sites she has yet to clear. */
  uncleared() {
    return this.sites.filter((s) => !this.#held(s))
  }

  /** Everyone she can hail: one at the heart of each uncleared site. */
  speakers() {
    return this.uncleared().map((s) => ({ id: `${MEDAL_SPEAKER}${s.id}`, name: `the ${s.kind}`, x: s.x, z: s.z, room: s.room, level: s.level, danger: s.danger }))
  }

  at(id) {
    const s = this.speakers().find((q) => q.id === id)
    if (s === undefined) throw new Error(`medals: ${id} is not a speaker now`)
    return s
  }

  #site(id) {
    const s = this.sites.find((q) => `${MEDAL_SPEAKER}${q.id}` === id)
    if (s === undefined) throw new Error(`medals: no site ${id}`)
    return s
  }

  speak(id) {
    const s = this.#site(id), won = this.waves.get(s.id) ?? 0
    const text = won > 0 ? `Their ranks are thinner: ${WAVES.length - won} more to beat.` : `A ${s.kind} held at about level ${s.level}. Clear it and the medal is yours.`
    return { id, name: `the ${s.kind}`, text, options: [{ id: 'go', label: 'Clear it' }, { id: 'leave', label: 'Not yet' }] }
  }

  choose(id, option) {
    const s = this.#site(id), { game } = this
    if (option === 'leave') return { id, name: `the ${s.kind}`, text: 'You step back, for now.', options: [] }
    const k = this.waves.get(s.id) ?? 0
    this.fighting = s
    game.stageFight({ id: `${FIGHT_PREFIX}${s.id}:${k}`, biome: s.biome, pack: packAt(s.level, WAVES[k]) }, s.level + (k === WAVES.length - 1 ? 1 : 0), s.x, s.z)
    return { id, name: `the ${s.kind}`, text: 'They come at you.', options: [] }
  }

  /** A site's fight is over: a win moves on, a loss sends her back to the first fight. */
  fightDone(result) {
    const s = this.fighting, { game } = this
    if (s === null) throw new Error('medals: no site fight is on')
    this.fighting = null
    if (result.winner !== 'players' || result.fled) return void this.waves.delete(s.id)
    const k = (this.waves.get(s.id) ?? 0) + 1
    if (k < WAVES.length) return void (this.waves.set(s.id, k), game.notices.push(`They fall back. ${WAVES.length - k} more to come.`))
    this.waves.delete(s.id)
    game.progress.medals.add(s.id)
    game.notices.push(`The ${s.kind} is cleared: a medal, ${this.count} of ${this.total}.`)
  }

  // The nearest medal she could earn before door `g`, in words.
  #hint(g) {
    const { x, z } = this.game.player, { rooms } = this.plan.doors.get(g.id)
    const open = this.plan.sources.filter((s) => !this.#held(s) && rooms.has(s.room))
    if (open.length === 0) throw new Error(`medals: door ${g.id} wants more than rooms before it hold`)
    const a = open.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b))
    const what = a.kind === 'quest' ? `${a.biome} has a quest worth one` : `there is a ${a.kind} in the ${a.biome}`
    return `${what}, ${(Math.hypot(a.x - x, a.z - z) / 1000).toFixed(1)} km ${compass(a.x - x, a.z - z)}`
  }

  /** Whether door `g`'s trainer turns her away for want of medals, saying so now and then. */
  refuses(g) {
    const short = this.short(g.id), { game } = this
    if (short === 0) return false
    if (game.clock.seconds >= (this.toldAt.get(g.id) ?? -Infinity)) {
      this.toldAt.set(g.id, game.clock.seconds + REFUSED_EVERY_S)
      const { need } = this.plan.doors.get(g.id)
      game.notices.push(`${g.keeper.name} looks you over. "${this.count} ${this.count === 1 ? 'medal' : 'medals'}? I don't fight anyone with fewer than ${need}." ${this.#hint(g)}.`)
    }
    return true
  }
}
