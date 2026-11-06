// What the bot has learned by playing, as a player would: it starts knowing no kind's moves or elements and learns a kind's when it meets and fights it (design/pocket/00-requirements.md, "The playthrough bot plays like a learning player"). Decisions read this, never FORMS for a kind it has not fought. Pure and deterministic.

import { matchup } from '../../pocket/elements.js'
import { FORMS } from '../../pocket/stats.js'

/** Wild levels seen in a room before its seen band replaces the plan's. */
const BAND_AFTER = 4
/** The share of the levels she has seen in a room left off each end of its band. */
const BAND_EDGE = 0.05
/** Levels over a form that beat her before she risks it again. */
const FLED_MARGIN = 3
/** Fights won anywhere since a scare before she dares that room or kind again, grown or not. */
const NERVE_WINS = 30
/** Fear a fight she fled or lost adds; a win takes one off, so a kind that mostly beats her stays feared through a lucky win. */
const FEAR_STEP = 2

export class Memory {
  constructor() {
    this.wins = 0
    this.forms = new Map() // form -> { met, moves: Set, elements: string[] | null, won, lost, fled, fear, fledAt, fledWins }
    this.rooms = new Map() // room -> { seen: number[], forms: Set, packs: number[], fellAt, fellWins }
  }

  #of(form) {
    let f = this.forms.get(form)
    if (f === undefined) { f = { met: 0, moves: new Set(), elements: null, won: 0, lost: 0, fled: 0, fear: 0, fledAt: -Infinity, fledWins: -Infinity }; this.forms.set(form, f) }
    return f
  }

  /** A fight begins in `room` against `pack` ({ form, level }). */
  meet(room, pack) {
    let r = this.rooms.get(room)
    if (r === undefined) { r = { seen: [], forms: new Set(), packs: [], fellAt: -Infinity, fellWins: -Infinity }; this.rooms.set(room, r) }
    for (const p of pack) { this.#of(p.form).met++; r.seen.push(p.level); r.forms.add(p.form) }
    r.packs.push(pack.length)
  }

  /** The fight is over: she has now fought `form` and knows its elements and the `moves` it used. `outcome` is won, lost, fled or crowd (she lost to the numbers, not this kind); `top` her best level. */
  learn(form, moves, outcome, top) {
    const f = this.#of(form)
    f.elements = FORMS[form].elements
    for (const m of moves) f.moves.add(m)
    if (outcome === 'crowd') return
    if (outcome === 'won') { f.won++; f.fear = Math.max(0, f.fear - 1); return }
    f[outcome]++
    f.fear += FEAR_STEP
    f.fledAt = top
    f.fledWins = this.wins
  }

  knows(form) {
    return this.forms.has(form) && this.forms.get(form).elements !== null
  }

  /** The kinds she has fought. */
  fought() {
    return [...this.forms.keys()].filter((f) => this.knows(f))
  }

  /** The level band wild creatures stand at in `room`: what she has seen once enough is, else `planned`. */
  band(room, planned) {
    const r = this.rooms.get(room)
    if (r === undefined || r.seen.length < BAND_AFTER) return planned
    // A band of the middle, not the extremes: one door guardian on the record would otherwise price the room out of reach for ever.
    const seen = [...r.seen].sort((a, b) => a - b), at = (q) => seen[Math.floor(q * (seen.length - 1))]
    return { lo: at(BAND_EDGE), hi: at(1 - BAND_EDGE) }
  }

  /** The mean number of creatures in a pack she has met in `room`, 1 before any. */
  pack(room) {
    const r = this.rooms.get(room)
    return r === undefined || r.packs.length === 0 ? 1 : r.packs.reduce((a, b) => a + b, 0) / r.packs.length
  }

  /** The kinds she has met in `room`. */
  formsIn(room) {
    const r = this.rooms.get(room)
    return r === undefined ? [] : [...r.forms]
  }

  /** She won a fight. */
  won() {
    this.wins++
  }

  /** Whether she fears `form`: it beats her more than she beats it and, since it last did, she has neither grown FLED_MARGIN levels nor won NERVE_WINS fights. */
  feared(form, top) {
    const f = this.forms.get(form)
    return f !== undefined && f.fear > 0 && top < f.fledAt + FLED_MARGIN && this.wins < f.fledWins + NERVE_WINS
  }

  /** A fight in `room` blacked her out at best level `top`. */
  fell(room, top) {
    const r = this.rooms.get(room)
    r.fellAt = top
    r.fellWins = this.wins
  }

  /** Whether a form she fears lives in `room`, or it blacked her out and, since, she has neither grown FLED_MARGIN levels nor won NERVE_WINS fights. */
  frightening(room, top) {
    const r = this.rooms.get(room)
    return r !== undefined && ((top < r.fellAt + FLED_MARGIN && this.wins < r.fellWins + NERVE_WINS) || [...r.forms].some((form) => this.feared(form, top)))
  }

  /** How well her walkers (each `{ elements: string[] }`) fare against a kind she knows, as the best walker's attack multiplier over the hardest blow back; 1 for a kind she has not fought. */
  edge(form, walkers) {
    const el = this.#of(form).elements
    if (el === null || walkers.length === 0) return 1
    let best = 0
    for (const w of walkers) {
      const off = Math.max(...w.elements.map((a) => matchup(a, el)))
      const back = Math.max(...el.map((a) => matchup(a, w.elements)))
      best = Math.max(best, off / back)
    }
    return best
  }

  /** The mean edge over the kinds she has met in `room`, 1 with none known. */
  roomEdge(room, walkers) {
    const r = this.rooms.get(room)
    const known = r === undefined ? [] : [...r.forms].filter((f) => this.knows(f))
    return known.length === 0 ? 1 : known.reduce((s, f) => s + this.edge(f, walkers), 0) / known.length
  }
}
