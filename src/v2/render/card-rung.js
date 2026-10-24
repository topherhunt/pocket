import { PROP_FADE_SECONDS, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { PropArena } from './prop-arena.js'

/**
 * A layer's far-card rung in the shared LitterCards draw: `n` pool ids claimed for `owner`, handed to the bodies (`m`) of the layer that are past their meshes. A card dissolves in when a body takes one and out when it gives it back (the dissolve rides the pool's prop clock); the id is reusable once the dissolve is over. The body's `card` (id or -1) and `cardAt` (the clock stamp it dissolved in at, -1 for no dissolve) are this class's fields on it.
 *
 * Per frame: `begin()`, `on(m, ...)` for every body that wants a card, `end()`; a body that took none this frame gives its card back there.
 */
export class CardRung {
  constructor(cards, owner, n, name) {
    cards.claim(owner, n)
    this.view = PropArena.over(cards.meshes, n, name)
    for (let i = 0; i < n; i++) {
      this.view.addInstance(0)
      this.view.setVisibleAt(i, false)
    }
    this.n = n
    this.free = Array.from({ length: n }, (_, i) => n - 1 - i)
    this.held = new Set()
    this.fading = []
    this.frame = 0
    this.starved = 0
  }

  /** Whether a dissolve stamped at `at` on the prop clock is over: past PROP_FADE_SECONDS, or across the clock's wrap (material.js setPropClock). */
  static settled(at) {
    const age = getPropClock() - at
    return !(age >= 0 && age < PROP_FADE_SECONDS)
  }

  begin() {
    this.frame++
  }

  /** `m` wears picture `picture` at `matrix` (the card's instance matrix) tinted `color`; false when the pool is out of ids. Its dissolve-in starts the frame it takes the id. */
  on(m, picture, matrix, color) {
    const V = this.view
    if (m.card < 0) {
      if (this.free.length === 0) { this.starved++; return false }
      m.card = this.free.pop()
      m.cardAt = dissolvesOn() ? getPropClock() : -1
      if (m.cardAt >= 0) setPropFadeTimerAt(V, m.card, m.cardAt, true)
      else setPropSolidAt(V, m.card)
      this.held.add(m)
    }
    m.cardSeen = this.frame
    V.setLayerShiftAt(m.card, picture)
    V.setMatrixAt(m.card, matrix)
    V.setColorAt(m.card, color)
    V.setVisibleAt(m.card, true)
    return true
  }

  /** Whether `m`'s card has dissolved all the way in. */
  whole(m) {
    return CardRung.settled(m.cardAt)
  }

  /** `m`'s card, if any, dissolving out. */
  off(m) {
    if (m.card < 0) return
    const at = dissolvesOn() ? getPropClock() : -1
    if (at >= 0) setPropFadeTimerAt(this.view, m.card, at, false)
    this.fading.push({ id: m.card, at })
    this.held.delete(m)
    m.card = -1
  }

  /** Cards no body took this frame go back, and the dissolved-out ones are freed. */
  end() {
    for (const m of this.held) if (m.cardSeen !== this.frame) this.off(m)
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i]
      if (!CardRung.settled(f.at)) continue
      this.view.setVisibleAt(f.id, false)
      setPropSolidAt(this.view, f.id)
      this.free.push(f.id)
      this.fading[i] = this.fading[this.fading.length - 1]
      this.fading.pop()
    }
  }

  dispose() {
    for (let i = 0; i < this.n; i++) this.view.setVisibleAt(i, false)
  }
}
