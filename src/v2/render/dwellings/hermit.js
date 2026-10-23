// The hermit's hut (design/pocket/quests/shipmate.md): one stone hut under a snow roof by a snow cave mouth, its gable door facing out of the hill (`site.yaw`), a chimney and a woodpile; the folk entry is where the old man stands at the door. Nothing here is a people; `buildSettlement` takes it as `people: 'hermit'`.
import { Build, MAT, warpFor } from './kit.js'

const HX = 3, HZ = 2.2, WALL = 2.4, RISE = 1.3
const DOOR = { w: 1.1, h: 2.0 }
/** Metres past the door at which he stands. */
const STAND = 1.5

/** The hut for `site` (x, y, z, yaw, seed) on `ctx` ({ ground, level }). His folk entry is where he stands. */
export function buildHermit(site, ctx) {
  const b = new Build(site, ctx)
  const yaw = site.yaw, c = Math.cos(yaw), s = Math.sin(yaw)
  const { lo, hi } = b.span(0, 0, HX + 1)
  const wallTop = hi + WALL
  b.box(b.frame(0, (lo - 0.4 + wallTop) / 2, 0, yaw), [HX, (wallTop - lo + 0.4) / 2, HZ], MAT.stone, { sides: 4, bevel: 0.1, crook: 0.08 })
  b.stone(b.frame(0, 0, 0, yaw), HX, HZ, lo - 0.4, wallTop)
  const R = b.frame(0, wallTop, 0, yaw)
  b.gable(R, HX, HZ, RISE, 0.45, MAT.snow, 0.1)
  for (const k of [-1, 1]) b.gableEnd(R, k * HX, HZ, RISE, MAT.stone)
  const D = b.frame(0, hi, 0, yaw)
  b.arch(D, HX, DOOR.w, DOOR.h, MAT.dark, MAT.blackwood)
  b.door(D, HX, DOOR.w, DOOR.h, 'hermit', 0, { hx: HX, hz: HZ })
  b.glass(b.frame(c * 0.8, hi, s * 0.8, yaw + Math.PI / 2), HZ + 0.03, 1.2, 0.6, 0.6)
  // Chimney on the back gable, a woodpile along the side wall.
  const at = (u, v) => [c * u - s * v, s * u + c * v]
  const [cx, cz] = at(-HX + 0.5, 0)
  b.box(b.frame(cx, (lo + wallTop + RISE + 0.8) / 2, cz, yaw), [0.45, (wallTop + RISE + 0.8 - lo) / 2, 0.45], MAT.stone, { sides: 4, bevel: 0.05, crook: 0.05 })
  for (let k = 0; k < 6; k++) {
    const [wx, wz] = at(-0.4, HZ + 0.45 + (k % 3) * 0.4)
    const y = b.gy(wx, wz) + 0.22 + Math.floor(k / 3) * 0.4
    b.beam([wx - c * 1.2, y, wz - s * 1.2], [wx + c * 1.2, y, wz + s * 1.2], 0.18, MAT.wood, 6)
  }
  b.foot(0, 0, HX + 1)
  b.lamps.push({ x: site.x + at(HX + 0.8, 0)[0], y: site.y + hi + 1.6, z: site.z + at(HX + 0.8, 0)[1], r: 9 })
  // He is drawn as a townsfolk guest (PocketHost.speakers), standing where this entry says.
  const [fx, fz] = at(HX + STAND, 0)
  const fy = b.gy(fx, fz)
  b.folk.push({ role: 'hermit', x: fx, y: fy, z: fz, yaw: yaw + Math.PI })
  return b.result(warpFor(site.seed, 0.05))
}
