// The opening's beast (design/pocket/quests/opening.md beat 6): once the survivor is settled in the hut, a Duskmane comes to the treeline behind it and watches. It never attacks: it slips away when she comes near or has had her look, and the beat resolves as a retreat. A wild-creature extras provider (`list`) like the labyrinth patrols. Three-free.

export const BEAST = {
  id: 'openbeast', species: 'Duskmane', tier: 'S', level: 7,
  // Metres behind the hut and aside of it where it watches; how close to the hut she must be for it to show; how near she may come before it leaves, and how long it watches at most (s); its pace leaving, and how far from the hut it goes before it is gone; how far from the hut she may be before it hides again.
  back: 30, aside: 28, wake: 60, spook: 26, watchS: 45, speed: 2.6, gone: 90, giveUp: 200,
}

export class OpeningBeast {
  /** `hut` the hut's layout: its `site` ({ x, z }) and `door` ({ nx, nz }, the unit pointing out of the door). */
  constructor(hut) {
    this.hut = hut
    const { site, door } = hut
    this.spot = { x: site.x - door.nx * BEAST.back - door.nz * BEAST.aside, z: site.z - door.nz * BEAST.back + door.nx * BEAST.aside }
    this.mode = 'hidden' // hidden | watch | leave | done
    this.x = this.spot.x
    this.z = this.spot.z
    this.heading = Math.atan2(door.nz, door.nx)
    this.since = 0
    this.last = null
    this.onResolve = null
  }

  /** Once a frame: `armed` whether the story calls for it (the survivor is settled, no beast resolved yet), `feet` her `{ x, z }`. */
  step(seconds, armed, feet) {
    const dt = this.last === null ? 0 : Math.min(seconds - this.last, 0.25)
    this.last = seconds
    if (this.mode === 'done') return
    const { site } = this.hut
    const away = Math.hypot(feet.x - site.x, feet.z - site.z)
    if (this.mode === 'hidden') {
      if (!armed || away > BEAST.wake) return
      this.mode = 'watch'
      this.since = seconds
    }
    if (this.mode === 'watch') {
      this.heading = Math.atan2(feet.z - this.z, feet.x - this.x)
      if (away > BEAST.giveUp) { this.mode = 'hidden'; return }
      if (away > BEAST.spook && seconds - this.since < BEAST.watchS) return
      this.mode = 'leave'
      if (this.onResolve === null) throw new Error('OpeningBeast: no one is listening for its leaving')
      this.onResolve('retreat')
    }
    const dx = this.x - site.x, dz = this.z - site.z, d = Math.hypot(dx, dz)
    this.heading = Math.atan2(dz, dx)
    this.x += (dx / d) * BEAST.speed * dt
    this.z += (dz / d) * BEAST.speed * dt
    if (d > BEAST.gone) this.mode = 'done'
  }

  /** WildCreatures' extras provider: the beast while it is in view. */
  list(out) {
    out.length = 0
    if (this.mode === 'watch' || this.mode === 'leave') out.push({ id: BEAST.id, species: BEAST.species, tier: BEAST.tier, level: BEAST.level, x: this.x, z: this.z, heading: this.heading, state: this.mode === 'watch' ? 'noticed' : 'patrol' })
    return out
  }
}
