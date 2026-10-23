// How the creatures in the Fold spend their time (design/pocket/systems/pocket.md, the Fold): each walks to a waypoint inside the valley, then grazes or idles a while; a hurt one sleeps. Pure and deterministic from the seed.
import { hash32 } from '../../sim/score.js'

export const FOLD_ROOM = { radius: 13, edge: 2.5, pauseS: [3, 9], graze: 0.5 }

export class FoldWander {
  /** `seed` a number; creatures are added by id with their walking speed and hurt-ness. */
  constructor(seed) {
    this.seed = seed
    this.of = new Map()
  }

  #rand(c) {
    return hash32(this.seed, c.n, c.draws++) / 4294967296
  }

  #spot(c) {
    const r = Math.sqrt(this.#rand(c)) * (FOLD_ROOM.radius - FOLD_ROOM.edge), a = this.#rand(c) * 2 * Math.PI
    c.tx = Math.cos(a) * r
    c.tz = Math.sin(a) * r
  }

  /** Brings the set to `list` ([{ id, speed, hurt }]): newcomers appear at a spot, the gone are dropped. */
  sync(list) {
    for (const id of [...this.of.keys()]) if (!list.some((c) => c.id === id)) this.of.delete(id)
    for (const { id, speed, hurt } of list) {
      let c = this.of.get(id)
      if (!c) {
        c = { id, n: this.of.size + 1 + this.seed % 97, draws: 0, x: 0, z: 0, heading: 0, tx: 0, tz: 0, wait: 0, anim: 'idle' }
        this.#spot(c)
        c.x = c.tx
        c.z = c.tz
        this.#spot(c)
        this.of.set(id, c)
      }
      c.speed = speed
      c.hurt = hurt
    }
  }

  update(dt) {
    for (const c of this.of.values()) {
      if (c.hurt) { c.anim = 'sleep'; continue }
      if (c.wait > 0) {
        c.wait -= dt
        if (c.wait <= 0) this.#spot(c)
        continue
      }
      const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz)
      if (d < 0.3) {
        c.wait = FOLD_ROOM.pauseS[0] + this.#rand(c) * (FOLD_ROOM.pauseS[1] - FOLD_ROOM.pauseS[0])
        c.anim = this.#rand(c) < FOLD_ROOM.graze ? 'graze' : 'idle'
        continue
      }
      const k = Math.min(1, (c.speed * dt) / d)
      c.x += dx * k
      c.z += dz * k
      c.heading = Math.atan2(dz, dx)
      c.anim = 'walk'
    }
  }
}
