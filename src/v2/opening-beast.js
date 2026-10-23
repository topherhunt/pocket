// The opening's beast (design/pocket/quests/opening.md beat 6): once the survivor has set out, a Duskmane comes out of the cove's treeline for the spilled food and walks at her. It is a wild-creature extras provider (`list`, `onEncounter`) like the labyrinth patrols, so the fight is the ordinary one: slot full means taming is refused. Three-free.

export const BEAST = {
  id: 'openbeast', species: 'Duskmane', tier: 'S', level: 7,
  // Metres inland of the spawn it comes from; how close to the spawn she must be for it to appear and how far she may go before it gives up; its pace; the gap at which it engages.
  treeline: 50, wake: 90, giveUp: 220, speed: 2.4, engage: 12,
}

export class OpeningBeast {
  /** `spawn` the opening cove's `{ x, z, nx, nz }`, (nx, nz) the way inland. */
  constructor(spawn) {
    this.spawn = spawn
    this.armed = false
    this.mode = 'hidden' // hidden | stalk | engaged | done
    this.x = spawn.x + spawn.nx * BEAST.treeline
    this.z = spawn.z + spawn.nz * BEAST.treeline
    this.heading = Math.atan2(-spawn.nz, -spawn.nx)
    this.last = null
    this.onEncounter = null
  }

  /** Once a frame: `armed` whether the story calls for it (the Pocket opened, no beast yet), `feet` her `{ x, z }`. */
  step(seconds, armed, feet) {
    const dt = this.last === null ? 0 : Math.min(seconds - this.last, 0.25)
    this.last = seconds
    this.armed = armed
    if (this.mode === 'done' || this.mode === 'engaged') return
    const away = Math.hypot(feet.x - this.spawn.x, feet.z - this.spawn.z)
    if (!armed || away > BEAST.giveUp) {
      this.mode = 'hidden'
      this.x = this.spawn.x + this.spawn.nx * BEAST.treeline
      this.z = this.spawn.z + this.spawn.nz * BEAST.treeline
      return
    }
    if (this.mode === 'hidden') {
      if (away > BEAST.wake) return
      this.mode = 'stalk'
    }
    const dx = feet.x - this.x, dz = feet.z - this.z, d = Math.hypot(dx, dz)
    this.heading = Math.atan2(dz, dx)
    if (d <= BEAST.engage) {
      this.mode = 'engaged'
      if (this.onEncounter === null) throw new Error('OpeningBeast: no one is listening for its encounter')
      this.onEncounter({ id: BEAST.id, species: BEAST.species, tier: BEAST.tier, level: BEAST.level, x: this.x, z: this.z })
      return
    }
    this.x += (dx / d) * BEAST.speed * dt
    this.z += (dz / d) * BEAST.speed * dt
  }

  /** The fight is over, however it ended: the beast goes back into the trees for good. */
  resolve() { this.mode = 'done' }

  /** WildCreatures' extras provider: the beast while it is in the open. */
  list(out) {
    out.length = 0
    if (this.mode === 'stalk' || this.mode === 'engaged') out.push({ id: BEAST.id, species: BEAST.species, tier: BEAST.tier, level: BEAST.level, x: this.x, z: this.z, heading: this.heading, state: this.mode === 'engaged' ? 'engaged' : 'patrol' })
    return out
  }
}
