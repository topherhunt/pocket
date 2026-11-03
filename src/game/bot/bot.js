// The main-line bot (design/pocket/systems/v5-client.md §C): drives a headless PocketGame through its public actions only (speak, choose, press, teleport, update) from the wreck to the first town. Nothing here reads a PocketGame private or draws on Math.random or the wall clock.

import { nearestNode, route } from './route.js'

const STEP_M = 1.4 * 0.1
const DT = 0.1
const FIGHT_PRESSES = 400
const MAX_LEGS = 200000

export class Bot {
  /** `game` a PocketGame over the baked package, `ground` its ground. */
  constructor(game, ground) {
    Object.assign(this, { game, ground })
    this.legs = 0
    this.ticks = 0
    this.fights = 0
    this.blackouts = 0
  }

  /** Walks to the survivor, takes the Pocket, then walks to the first town; returns { steps, fights, blackouts, minutes }. Throws when she never arrives. */
  run() {
    const { game } = this
    const town = game.world.places.towns.find((t) => t.first)
    if (town === undefined) throw new Error('Bot: the world has no first town')
    this.#meetSurvivor()
    while (Math.hypot(game.player.x - town.disc.x, game.player.z - town.disc.z) > town.disc.r) {
      if (++this.legs > MAX_LEGS) throw new Error(`Bot: no first town after ${this.legs} legs, at ${game.player.x.toFixed(0)}, ${game.player.z.toFixed(0)}`)
      this.#walkTo(town)
    }
    return { legs: this.legs, fights: this.fights, blackouts: this.blackouts, minutes: (this.ticks * DT) / 60 }
  }

  #meetSurvivor() {
    const { game } = this
    const sv = game.host.survivorPlace()
    this.#walkLine([{ x: sv.x + 2, z: sv.z }])
    const hail = game.speak('survivor')
    if (!hail.options.some((o) => o.id === 'answer:come')) throw new Error(`Bot: the survivor does not offer to be walked up: ${hail.options.map((o) => o.id).join()}`)
    game.choose('survivor', 'answer:come')
    game.choose('survivor', 'open')
  }

  // One leg from where she stands to the town's glade; a blackout in the middle ends the leg so the next one re-plans from the bed or the opening.
  #walkTo(town) {
    const { game } = this
    const here = nearestNode(game.world, game.player.x, game.player.z)
    const nodes = new Map(game.world.walk.nodes.map((n) => [n.id, n]))
    this.#walkLine(route(game.world, here, `r${town.room}:${town.glade}`).map((id) => nodes.get(id)), true)
  }

  // Steps along the points at walking speed; a fight met on the way is played out, and returns early when it ends in a blackout.
  #walkLine(pts, stopOnBlackout = false) {
    const { game, ground } = this
    for (const p of pts) {
      for (;;) {
        const dx = p.x - game.player.x, dz = p.z - game.player.z, d = Math.hypot(dx, dz)
        if (d < 0.01) break
        const k = Math.min(1, STEP_M / d), x = game.player.x + dx * k, z = game.player.z + dz * k
        game.teleport(x, ground.surface(x, z), z, Math.atan2(dx, dz))
        this.#tick()
        if (game.fight.on && this.#fight() && stopOnBlackout) return
      }
    }
  }

  #tick() {
    this.game.update(DT)
    this.ticks++
  }

  // Plays the fight on: a flight where it is legal, else the first legal move against the first target, until it is over. Returns true when it ended in a blackout.
  #fight() {
    const { game } = this
    this.fights++
    for (let n = 0; n < FIGHT_PRESSES && game.fight.on; n++) {
      const s = game.fight.session
      const { buttons } = s.view()
      const by = (pre) => buttons.find((b) => b.enabled && b.id.startsWith(pre))
      if (s.mode === 'over') {
        const lost = s.result.winner !== 'players' && !s.result.fled
        game.press('done')
        if (lost) { this.blackouts++; return true }
        return false
      }
      if (s.mode === 'chase' || s.mode === 'wait' || s.mode === 'kneel') { this.#tick(); continue }
      const pick = by('flee') ?? by('tgt:') ?? by('move:') ?? by('hold') ?? by('brace')
      if (pick === undefined) throw new Error(`Bot: nothing to press in fight mode ${s.mode}: ${buttons.map((b) => b.id).join()}`)
      game.press(pick.id)
    }
    if (game.fight.on) throw new Error(`Bot: a fight ran ${FIGHT_PRESSES} presses without ending`)
    return false
  }
}

