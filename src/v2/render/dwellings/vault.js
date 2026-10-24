// The Vault (design/pocket/systems/corruption.md, Vault): a black-stone hall cut into the mountain's face on a paved round, six pillars each lit with an apex's mark, and the seed well in front of the door where she gives it the seeds. Nothing here is a people; `buildSettlement` takes it as `people: 'vault'`. The hall inside is rooms/dwelling-interior.js's `vault`.
import { Build, MAT, TAU, warpFor } from './kit.js'
import { WELL_U } from '../../layers/settlements.js'

const HX = 7, HZ = 6, H = 8
const DOOR = { w: 2.4, h: 4.2 }
const R = 18
const PILLARS = 6, PILLAR_R = 15

/** The Vault for `site` (x, y, z, yaw, seed) on `ctx` ({ ground, level }). */
export function buildVault(site, ctx) {
  const b = new Build(site, ctx)
  const yaw = site.yaw, c = Math.cos(yaw), s = Math.sin(yaw)
  const at = (u, v) => [c * u - s * v, s * u + c * v]
  const { hi } = b.span(0, 0, R)
  const top = hi + 0.3

  // The paved round, the stair up its wall from the lowest ground, and the hall's block with its flat cap.
  b.plinth(0, 0, R, top, MAT.basalt, 24)
  b.disc(0, 0, R, b.span(0, 0, R).lo - 0.4, top)
  b.foot(0, 0, R + 0.5)
  const w = 2, rc = R + 0.4 + w / 2
  const treads = b.stair(rc, b.footBearing(rc), top, { w, run: 0.8, mt: MAT.basalt })
  const t = treads[0]
  for (const side of [-1, 1]) {
    const r = rc + side * (w / 2 + 0.3), x = Math.cos(t.a) * r, z = Math.sin(t.a) * r, g = b.gy(x, z)
    b.box(b.frame(x, g + 1.5, z, t.a + Math.PI / 2), [0.4, 1.7, 0.14], MAT.slate, { sides: 4, bevel: 0.03, crook: 0.02 })
  }
  b.box(b.frame(0, top + H / 2, 0, yaw), [HX, H / 2, HZ], MAT.basalt, { sides: 4, bevel: 0.14, crook: 0.06 })
  b.box(b.frame(0, top + H + 0.25, 0, yaw), [HX + 0.7, 0.25, HZ + 0.7], MAT.slate, { sides: 4, bevel: 0.08 })
  b.stone(b.frame(0, 0, 0, yaw), HX, HZ, top, top + H + 0.5)
  const D = b.frame(0, top, 0, yaw)
  b.arch(D, HX, DOOR.w, DOOR.h, MAT.slate, MAT.jet, 0.18)
  b.door(D, HX, DOOR.w, DOOR.h, 'vault', 0, { hx: HX, hz: HZ })
  for (const side of [-1, 1]) {
    const [px, pz] = at(HX + 0.25, side * (DOOR.w / 2 + 0.9))
    b.box(b.frame(px, top + DOOR.h / 2 + 0.3, pz, yaw), [0.3, DOOR.h / 2 + 0.6, 0.35], MAT.slate, { sides: 4, bevel: 0.05, crook: 0.03 })
  }

  // Six pillars round the plaza, a lit slit in each, the door's side left open.
  for (let k = 0; k < PILLARS; k++) {
    const a = yaw + ((k + 0.5) / PILLARS) * TAU
    if (Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw))) < 0.5) continue
    const x = Math.cos(a) * PILLAR_R, z = Math.sin(a) * PILLAR_R
    const F = b.frame(x, top + 3.4, z, a)
    b.box(F, [0.55, 3.4, 0.55], MAT.slate, { sides: 4, bevel: 0.07, crook: 0.04 })
    b.box(b.frame(x, top + 6.9, z, a), [0.75, 0.15, 0.75], MAT.jet, { sides: 4, bevel: 0.04 })
    b.glass(b.frame(x, top + 1.7, z, a + Math.PI), 0.57, 0.5, 0.25, 3.2)
    b.stone(F, 0.55, 0.55, top, top + 6.8)
    b.lamps.push({ x: site.x + x, y: site.y + top + 4, z: site.z + z, r: 7 })
  }

  // The seed well: a low round basin on the door axis, its pool a lit disc.
  const [wx, wz] = at(WELL_U, 0)
  b.turn(wx, top, wz, [[2.5, 0], [2.5, 0.9], [2.0, 0.9], [2.0, 0.3], [0, 0.3]], MAT.basalt, { segs: 16 })
  const pool = []
  for (let k = 0; k < 14; k++) pool.push([wx + Math.cos((k / 14) * TAU) * 1.95, top + 0.42, wz + Math.sin((k / 14) * TAU) * 1.95])
  b.poly(pool, [0, 1, 0], MAT.glow, b.g, pool.map((p, k) => [0.5 + Math.cos((k / 14) * TAU) * 0.5, 0.5 + Math.sin((k / 14) * TAU) * 0.5]))
  b.stone(b.frame(wx, 0, wz, 0), 2.5, 2.5, top, top + 0.9)
  b.lamps.push({ x: site.x + wx, y: site.y + top + 1.6, z: site.z + wz, r: 10 })
  return b.result(warpFor(site.seed, 0.04))
}
