// The hermit's hut (design/pocket/quests/shipmate.md, peoples/dwellings.md): one stone hut under a snow roof (thatch outside the snow biome) by a snow cave mouth or at the end of a lone hermitage's path, its gable door facing out of the hill (`site.yaw`), a chimney, a woodpile and a bench by the door; the folk entries are the three spots of his day (hermit-day.js: `hermit` at the door, `hermit-wood`, `hermit-bench`). Nothing here is a people; `buildSettlement` takes it as `people: 'hermit'`.
import { Build, MAT, warpFor } from './kit.js'

const HX = 3, HZ = 2.2, WALL = 2.4, RISE = 1.3
const DOOR = { w: 1.1, h: 2.0 }
/** Metres past the door at which he stands. */
const STAND = 1.5
/** The bench's seat height over the ground. */
const BENCH = 0.45

/** A stone chimney stack of half width `half` on the frame yaw `yaw`, standing at (x, z) from the ground `lo` up to `top`. */
export function chimney(b, yaw, x, z, lo, top, half = 0.45) {
  b.box(b.frame(x, (lo + top) / 2, z, yaw), [half, (top - lo) / 2, half], MAT.stone, { sides: 4, bevel: 0.05, crook: 0.05 })
}

/** Six logs of radius `r`, two layers of three, each `2 * half` long along the hut's axis at (x, z) for the three row positions `rows`, resting on the ground. */
export function woodpile(b, yaw, rows, half, r) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  for (let k = 0; k < 6; k++) {
    const [wx, wz] = rows[k % 3]
    const y = b.gy(wx, wz) + r + 0.04 + Math.floor(k / 3) * (2 * r + 0.04)
    b.beam([wx - c * half, y, wz - s * half], [wx + c * half, y, wz + s * half], r, MAT.wood, 6)
  }
}

/** The door record (as Build.door makes) of a hermit's room with no hut outside it, the cave hermits': site `{ id, seed, x, z, dx, dz }` at ground height `y`. */
export function caveHermitDoor(site, y) {
  return { id: `${site.id}:0`, people: 'hermit', kind: 'hermit', variant: 0, seed: site.seed * 31, x: site.x, y, z: site.z, nx: site.dx, nz: site.dz, w: DOOR.w, h: DOOR.h, hx: HX, hz: HZ }
}

/** The hut for `site` (x, y, z, yaw, seed) on `ctx` ({ ground, level }). His folk entry is where he stands. */
export function buildHermit(site, ctx) {
  const b = new Build(site, ctx)
  const yaw = site.yaw, c = Math.cos(yaw), s = Math.sin(yaw)
  const { lo, hi } = b.span(0, 0, HX + 1)
  const wallTop = hi + WALL
  b.box(b.frame(0, (lo - 0.4 + wallTop) / 2, 0, yaw), [HX, (wallTop - lo + 0.4) / 2, HZ], MAT.stone, { sides: 4, bevel: 0.1, crook: 0.08 })
  b.stone(b.frame(0, 0, 0, yaw), HX, HZ, lo - 0.4, wallTop)
  const R = b.frame(0, wallTop, 0, yaw)
  b.gable(R, HX, HZ, RISE, 0.45, site.biome === 'snow' ? MAT.snow : MAT.straw, 0.1)
  for (const k of [-1, 1]) b.gableEnd(R, k * HX, HZ, RISE, MAT.stone)
  const D = b.frame(0, hi, 0, yaw)
  b.arch(D, HX, DOOR.w, DOOR.h, MAT.dark, MAT.blackwood)
  b.door(D, HX, DOOR.w, DOOR.h, 'hermit', 0, { hx: HX, hz: HZ })
  b.glass(b.frame(c * 0.8, hi, s * 0.8, yaw + Math.PI / 2), HZ + 0.03, 1.2, 0.6, 0.6)
  // Chimney on the back gable, a woodpile along the side wall.
  const at = (u, v) => [c * u - s * v, s * u + c * v]
  const [cx, cz] = at(-HX + 0.5, 0)
  chimney(b, yaw, cx, cz, lo, wallTop + RISE + 0.8)
  woodpile(b, yaw, [0, 1, 2].map((k) => at(-0.4, HZ + 0.45 + k * 0.4)), 1.2, 0.18)
  b.foot(0, 0, HX + 1)
  b.lamps.push({ x: site.x + at(HX + 0.8, 0)[0], y: site.y + hi + 1.6, z: site.z + at(HX + 0.8, 0)[1], r: 9 })
  // A plank bench against the front wall; he is drawn as a townsfolk guest (PocketHost.speakers) at these spots, facing out (+u) on the bench, toward the hut at the door and the pile at the wood.
  const [bx, bz] = at(HX + 0.55, -1.5), bt = b.gy(bx, bz) + BENCH
  const [p0x, p0z] = at(HX + 0.55, -0.9), [p1x, p1z] = at(HX + 0.55, -2.1)
  b.beam([p0x, bt, p0z], [p1x, bt, p1z], 0.1, MAT.wood, 6)
  const [fx, fz] = at(HX + STAND, 0), [wx, wz] = at(0.6, HZ + 1.9)
  b.folk.push({ role: 'hermit', x: fx, y: b.gy(fx, fz), z: fz, yaw: yaw + Math.PI })
  b.folk.push({ role: 'hermit-wood', x: wx, y: b.gy(wx, wz), z: wz, yaw: yaw - Math.PI / 2 })
  b.folk.push({ role: 'hermit-bench', x: bx, y: bt, z: bz, yaw })
  return b.result(warpFor(site.seed, 0.05))
}
