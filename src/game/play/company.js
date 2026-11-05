// The trainer travelling with her (design/pocket/systems/trainers.md, Travelling together): one at a time, walking her breadcrumb trail and wandering a little off it, joining her wild fights, trading supplies. Three-free; `Trainers` owns it and steps it from update().

import { ITEMS } from '../../pocket/items/index.js'
import { hash32 } from '../../sim/score.js'
import { give, receive } from '../../v2/shops/economy.js'

const FOLLOW_M = 4 // how far back they stay
const TRAIL_M = 3 // spacing of her breadcrumbs
const LOST_M = 40 // past this (a portal, a wake) they catch up at once
const PART_M = 30 // a trainer told to part stands until she is this far off
const JOIN_M = 30 // how near they must be to join her fight
const DRIFT = { everyS: 25, odds: 1 / 3, m: 18, mps: 1.5, forS: [8, 16] }
const GIFT = { everyS: 240, odds: 0.1, perGiven: 0.15, most: 0.6 }
const GIFTS = ['potion-lesser', 'potion-lesser', 'potion', 'food']
const GIVES = new Set(['potion', 'gear'])
const REST_S = 300 // a fallen creature of theirs sits out this long unless she hands them a potion
const SEED = 3343

const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/** Moves `t` up to `m` metres toward `to` and says whether they got there; a point with no ground streamed in holds them. `pinned` follows the height of a trail she walked or swam, or else they stand on the ground. */
export function stepTo(t, to, m, ground, pinned = false) {
  const d = far(t, to), k = d <= m ? 1 : m / d, x = t.x + (to.x - t.x) * k, z = t.z + (to.z - t.z) * k
  if (d > 0) t.heading = Math.atan2(to.x - t.x, to.z - t.z)
  if (!ground.loaded(x, z)) return false
  t.y = pinned ? t.y + (to.y - t.y) * k : ground.surface(x, z)
  t.x = x
  t.z = z
  return k === 1
}

export class Company {
  /** `drop()` says the trainer has gone back to their home room's line. */
  constructor(game, drop) {
    Object.assign(this, { game, drop })
    this.c = null // the trainer, a copy of who stood in the world; `room`, `level` and `party` move on with her
    this.trail = []
    this.given = 0
    this.resting = new Map() // creature id -> seconds it is back on its feet
    this.parting = false
    this.drift = null
    this.driftStep = 0
    this.giftStep = 0
  }

  has(t) {
    return this.c !== null && this.c.n === t.n
  }

  /** Whether `t` would walk with her: anyone who took the road to chat, once a duel or a rescue has been settled. */
  offers(t, settled) {
    return this.c === null && t.travels && settled
  }

  start(t) {
    const you = this.game.player
    this.c = { ...t, pose: 'idle', walk: null }
    this.trail = [{ x: you.x, y: you.y, z: you.z }]
    this.given = 0
    this.resting.clear()
    this.parting = false
    this.drift = null
    return this.c
  }

  /** Her creatures-of-theirs fit to fight now. */
  fit() {
    const now = this.game.clock.seconds
    return this.c.party.filter((p) => !(this.resting.get(p.id) > now))
  }

  // Keeps level with the room they walked into, so they stay worth having along.
  #arrive(room) {
    const { c, game } = this
    c.room = room
    const here = game.world.content.rooms[room]
    if (here.corrupt || c.level > here.level.lo) return
    c.level = here.level.lo + 1
    c.party = c.party.map((p, k) => ({ ...p, level: Math.max(1, c.level - k) }))
  }

  #gift(seconds) {
    const { c, game } = this, step = Math.floor(seconds / GIFT.everyS)
    if (step === this.giftStep) return
    this.giftStep = step
    const roll = hash32(game.world.seed, c.n, step, SEED)
    if (roll / 2 ** 32 >= Math.min(GIFT.most, GIFT.odds + GIFT.perGiven * this.given)) return
    const item = GIFTS[hash32(roll, 1) % GIFTS.length]
    game.purse = receive(game.purse, [{ item, n: 1 }])
    game.notices.push(`${c.name} presses a ${ITEMS[item].name} into your hands.`)
  }

  #wander(seconds, dt) {
    const { c, game } = this, step = Math.floor(seconds / DRIFT.everyS)
    if (this.drift === null) {
      if (step === this.driftStep) return false
      this.driftStep = step
      const roll = hash32(game.world.seed, c.n, step, SEED + 1)
      if (roll / 2 ** 32 >= DRIFT.odds) return false
      const you = game.player, room = game.ground.roomAt(c.x, c.z)
      const near = game.world.walk.nodes.filter((n) => n.room === room && n.kind !== 'door' && far(n, you) <= DRIFT.m && far(n, you) > FOLLOW_M)
      if (near.length === 0) return false
      this.drift = { to: near[hash32(roll, 2) % near.length], until: seconds + DRIFT.forS[0] + hash32(roll, 3) % (DRIFT.forS[1] - DRIFT.forS[0]) }
    }
    const { to, until } = this.drift
    const stand = game.ground.standable(c.room)
    const dx = to.x - c.x, dz = to.z - c.z, d = Math.hypot(dx, dz) || 1
    const clear = stand(c.x + (dx / d) * 2, c.z + (dz / d) * 2) !== null
    if (!clear || seconds >= until || far(c, game.player) > DRIFT.m * 1.5 || stepTo(c, to, DRIFT.mps * dt, game.ground)) {
      this.drift = null
      return false
    }
    c.pose = 'walk'
    return true
  }

  /** Each frame outside a fight. */
  update(dt, seconds, busy) {
    const { c, game } = this
    if (c === null) return
    const you = game.player, d = far(c, you)
    if (this.parting) {
      c.pose = 'idle'
      if (d >= PART_M) this.#leave()
      return
    }
    const last = this.trail.at(-1)
    if (far(last, you) >= TRAIL_M) this.trail.push({ x: you.x, y: you.y, z: you.z })
    this.#gift(seconds)
    if (busy) { c.pose = 'threaten'; return }
    if (d > LOST_M) {
      Object.assign(c, this.trail.at(-1), { pose: 'idle' })
      this.trail = [this.trail.at(-1)]
      this.drift = null
    } else if (d > FOLLOW_M + 1 && this.drift === null) {
      while (this.trail.length > 1 && far(c, this.trail[0]) < 0.5) this.trail.shift()
      c.pose = 'walk'
      stepTo(c, this.trail[0], Math.min(8, 1.5 + d * 0.4) * dt, game.ground, true)
    } else if (!this.#wander(seconds, dt)) {
      c.pose = 'idle'
      c.heading = Math.atan2(you.x - c.x, you.z - c.z)
    }
    const room = game.ground.roomAt(c.x, c.z)
    if (room !== c.room && game.ground.owns(room, c.x, c.z)) this.#arrive(room)
  }

  #leave() {
    this.c = null
    this.trail = []
    this.drop()
  }

  /** Who of theirs stands with her in encounter `enc`: wild fights and scuffles only. A duel is one on one, and guardians, quests and apexes are hers alone. */
  allies(enc, you) {
    const { c } = this
    if (c === null || this.parting || far(c, you) > JOIN_M) return []
    if (enc.quest !== undefined || enc.tier === 'A' || (enc.trainer !== undefined && enc.helping !== true) || enc.trainerN === c.n) return []
    return this.fit().map(({ id, form, level }) => ({ id, form, level }))
  }

  /** A fight ended: their fallen creatures rest. */
  fought(fallen) {
    if (this.c === null) return
    const back = this.game.clock.seconds + REST_S
    for (const id of fallen) if (this.c.party.some((p) => p.id === id)) this.resting.set(id, back)
  }

  /** What she could hand them: one of each potion and supply in her purse. */
  #gifts() {
    return Object.entries(this.game.purse.items).filter(([id, n]) => n > 0 && GIVES.has(ITEMS[id].kind)).map(([id]) => id).sort()
  }

  panel(t) {
    if (this.parting) return { name: t.name, text: 'Go well. I will be along my own road.', options: [] }
    const down = this.c.party.length - this.fit().length
    const options = this.#gifts().slice(0, 6).map((id) => ({ id: `give:${id}`, label: `Give ${ITEMS[id].name}` }))
    return { name: t.name, text: down > 0 ? `${down} of mine need${down === 1 ? 's' : ''} rest. A potion would see them back on their feet.` : 'Where to next?', options: [...options, { id: 'part', label: 'Part ways' }] }
  }

  /** She hands them one `item`; a potion gets a resting creature up at once. */
  give(item) {
    const { game, c } = this
    if (!this.#gifts().includes(item)) throw new Error(`company: she has no ${item} to give`)
    game.purse = give(game.purse, { [item]: -1 })
    this.given++
    const up = ITEMS[item].kind === 'potion' ? c.party.find((p) => !this.fit().includes(p)) : undefined
    if (up !== undefined) this.resting.delete(up.id)
    return { ...this.panel(c), text: up === undefined ? 'That is kind of you. I will remember it.' : `My ${up.form} is up again. Thank you.` }
  }

  part() {
    this.parting = true
    return { name: this.c.name, text: 'It was good walking with you. Our roads will cross again.', options: [] }
  }

  save() {
    if (this.c === null) return null
    const { walk, ...c } = this.c
    return { c, given: this.given, resting: [...this.resting], parting: this.parting, giftStep: this.giftStep }
  }

  restore(doc) {
    this.c = null
    if (doc === null) return
    this.c = { ...doc.c, walk: null }
    this.trail = [{ x: doc.c.x, y: doc.c.y, z: doc.c.z }]
    this.given = doc.given
    this.resting = new Map(doc.resting)
    this.parting = doc.parting
    this.giftStep = doc.giftStep
    this.drift = null
  }
}
