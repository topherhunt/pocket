// The abandoned trainer's hut by the opening cove (design/pocket/quests/opening.md, peoples/dwellings.md): a one-room plank hut under a mossed thatch roof, its gable door open to the cove, four beds along the side walls, a chair, and a table with the trainer's diary at the back. The geometry follows layers/hut.js's PLAN and INSIDE; the walker meets its walls and floor, not the furniture. `buildSettlement` takes it as `people: 'hut'`.
import { Build, MAT, warpFor } from './kit.js'
import { INSIDE, PLAN } from '../../layers/hut.js'

const WALL_H = 2.5

/** The hut for `site` (x, y, z, yaw, floor, seed) on `ctx` ({ ground, level }). */
export function buildHut(site, ctx) {
  const b = new Build(site, ctx)
  const yaw = site.yaw, c = Math.cos(yaw), s = Math.sin(yaw)
  const { hx, hz, wall, rise, door } = PLAN
  const { lo } = b.span(0, 0, hx + 0.5)
  const floor = site.floor - site.y
  const top = floor + WALL_H
  const bottom = lo - 0.4
  const at = (u, v) => [c * u - s * v, s * u + c * v]
  const F = (u, y, v, ang = yaw) => { const [x, z] = at(u, v); return b.frame(x, y, z, ang) }
  /** A box on the hut's axes from y0 to y1, centred (u, v), half sizes (hu, hv); `solid` also stops the walker. */
  const slab = (u, v, hu, hv, y0, y1, mt, solid, opts = { sides: 4, bevel: 0.04, crook: 0.03 }) => {
    const f = F(u, (y0 + y1) / 2, v)
    b.box(f, [hu, (y1 - y0) / 2, hv], mt, opts)
    if (solid) b.stone(F(u, 0, v), hu, hv, y0, y1)
  }

  // Shell: a floor slab, a back wall, two side walls, and a front wall either side of the open doorway.
  slab(0, 0, hx - 0.05, hz - 0.05, bottom, floor, MAT.plank, true)
  slab(-(hx - wall / 2), 0, wall / 2, hz, bottom, top, MAT.wood, true)
  for (const k of [-1, 1]) slab(0, k * (hz - wall / 2), hx, wall / 2, bottom, top, MAT.wood, true)
  const side = (hz - door.w / 2) / 2
  for (const k of [-1, 1]) slab(hx - wall / 2, k * (door.w / 2 + side), wall / 2, side, bottom, top, MAT.wood, true)
  slab(hx - wall / 2, 0, wall / 2, door.w / 2 + 0.1, floor + door.h, top, MAT.dark, false)
  for (const k of [-1, 1]) b.post(hx + 0.05, k * (door.w / 2 + 0.06), floor + door.h, 0.1, MAT.dark, floor)
  // Three steps down to the ground, buried where the ground is high.
  slab(hx + 0.35, 0, 0.35, door.w / 2 + 0.2, bottom, floor - 0.3, MAT.stone, true)
  slab(hx + 0.95, 0, 0.3, door.w / 2 + 0.1, bottom, floor - 0.6, MAT.stone, true)
  slab(hx + 1.5, 0, 0.25, door.w / 2, bottom, floor - 0.9, MAT.stone, true)

  // Roof: thatch with a moss patch, the gable walls above the plates, tie beams and a ridge beam inside.
  const R = F(0, top, 0)
  b.gable(R, hx, hz, rise, 0.5, MAT.straw, 0.09)
  for (const k of [-1, 1]) b.gableEnd(R, k * hx, hz, rise, MAT.plank)
  const [mx, mz] = at(-1.2, hz * 0.45)
  b.box(b.frame(mx, top + rise * 0.55 + 0.1, mz, yaw), [1.1, 0.04, 0.7], MAT.moss, { sides: 4, bevel: 0.02, crook: 0.03 })
  for (const u of [-1.6, 0.4, 2.2]) {
    const [ax, az] = at(u, -hz + wall), [bx, bz] = at(u, hz - wall)
    b.beam([ax, top - 0.1, az], [bx, top - 0.1, bz], 0.07, MAT.dark, 5)
  }
  const [r0x, r0z] = at(-hx, 0), [r1x, r1z] = at(hx, 0)
  b.beam([r0x, top + rise - 0.05, r0z], [r1x, top + rise - 0.05, r1z], 0.08, MAT.dark, 5)

  // Furniture, at layers/hut.js's INSIDE.
  const { len, wid } = INSIDE.bed
  INSIDE.beds.forEach(([u, v], i) => {
    slab(u, v, len / 2, wid / 2, floor, floor + 0.28, MAT.dark, false)
    slab(u + 0.05, v, len / 2 - 0.1, wid / 2 - 0.06, floor + 0.28, floor + 0.38, MAT.cream, false, { sides: 4, bevel: 0.05, crook: 0.03 })
    slab(u + len * 0.27, v, len * 0.2, wid / 2 - 0.08, floor + 0.38, floor + 0.43, i % 2 ? MAT.moss : MAT.rust, false, { sides: 4, bevel: 0.03, crook: 0.03 })
    slab(u - len / 2 + 0.28, v, 0.22, wid / 2 - 0.12, floor + 0.38, floor + 0.5, MAT.pale, false, { sides: 4, bevel: 0.06, crook: 0.02 })
  })
  const [chu, chv] = INSIDE.chair
  slab(chu, chv, 0.24, 0.24, floor + 0.38, floor + 0.44, MAT.plank, false)
  slab(chu - 0.22, chv, 0.03, 0.24, floor + 0.44, floor + 0.95, MAT.dark, false)
  for (const [du, dv] of [[-0.2, -0.2], [-0.2, 0.2], [0.2, -0.2], [0.2, 0.2]]) b.post(...at(chu + du, chv + dv), floor + 0.38, 0.025, MAT.dark, floor)
  const [tu, tv] = INSIDE.table
  slab(tu, tv, 0.35, 0.6, floor + 0.72, floor + 0.78, MAT.plank, false)
  for (const [du, dv] of [[-0.28, -0.5], [-0.28, 0.5], [0.28, -0.5], [0.28, 0.5]]) b.post(...at(tu + du, tv + dv), floor + 0.72, 0.035, MAT.dark, floor)
  slab(tu, tv - 0.12, 0.13, 0.1, floor + 0.78, floor + 0.83, MAT.blackwood, false, { sides: 4, bevel: 0.015, crook: 0.01 })
  slab(tu, tv - 0.12, 0.11, 0.085, floor + 0.83, floor + 0.84, MAT.cream, false, { sides: 4, bevel: 0.005, crook: 0 })

  // Outside: a woodpile along the right wall, a stump to sit on beside the door.
  for (let k = 0; k < 6; k++) {
    const [wx, wz] = at(-0.6 + (k % 3) * 0.05, -(hz + 0.5 + (k % 3) * 0.38))
    const y = b.gy(wx, wz) + 0.2 + Math.floor(k / 3) * 0.38
    b.beam([wx - c * 1.1, y, wz - s * 1.1], [wx + c * 1.1, y, wz + s * 1.1], 0.17, MAT.wood, 6)
  }
  const [sx, sz] = at(hx + 1.6, door.w / 2 + 1.1)
  b.beam([sx, b.gy(sx, sz) - 0.1, sz], [sx, b.gy(sx, sz) + 0.38, sz], 0.26, MAT.wood, 7)
  // A lit window on each long wall, a lamp over the table.
  for (const k of [-1, 1]) b.glass(F(0.6, floor + 0.9, k * (hz + 0.03), yaw + k * Math.PI / 2), 0, 0, 0.7, 0.55)
  const [lx, lz] = at(tu + 0.5, tv)
  b.lamps.push({ x: site.x + lx, y: site.y + floor + 1.5, z: site.z + lz, r: 7 })
  b.foot(0, 0, Math.hypot(hx + 1.3, hz))
  return b.result(warpFor(site.seed, 0.04))
}
