// The abandoned hermit's hut by the opening cove (design/pocket/quests/opening.md, peoples/dwellings.md): the hermit's stone hut (hermit.js) left to rot, its gable door open to the cove with the leaf off one hinge, a roof that has sagged and been patched with sailcloth, a cold hearth, a fallen shelf and bare pegs, and two beds, one still made. The geometry follows layers/hut.js's PLAN and INSIDE; the walker meets its walls and floor, not the furniture. `buildSettlement` takes it as `people: 'hut'`.
import { Build, MAT, add, mul, norm, warpFor } from './kit.js'
import { chimney, woodpile } from './hermit.js'
import { INSIDE, PLAN } from '../../layers/hut.js'

const WALL_H = 2.5
/** How far the front half of the roof has dropped (m) at the eave, and how much lower its ridge stands. */
const SAG = { eave: 0.08, ridge: 0.24 }
const STONE = { sides: 4, bevel: 0.07, crook: 0.05 }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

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

  // Shell: a plank floor, a stone back wall and side walls, and a front wall either side of the open doorway.
  slab(0, 0, hx - 0.05, hz - 0.05, bottom, floor, MAT.plank, true)
  slab(-(hx - wall / 2), 0, wall / 2, hz, bottom, top, MAT.stone, true, STONE)
  for (const k of [-1, 1]) slab(0, k * (hz - wall / 2), hx, wall / 2, bottom, top, MAT.stone, true, STONE)
  const side = (hz - door.w / 2) / 2
  for (const k of [-1, 1]) slab(hx - wall / 2, k * (door.w / 2 + side), wall / 2, side, bottom, top, MAT.stone, true, STONE)
  slab(hx - wall / 2, 0, wall / 2, door.w / 2 + 0.1, floor + door.h, top, MAT.dark, false)
  for (const k of [-1, 1]) b.post(hx + 0.05, k * (door.w / 2 + 0.06), floor + door.h, 0.1, MAT.dark, floor)
  // Three steps down to the ground, buried where the ground is high.
  slab(hx + 0.35, 0, 0.35, door.w / 2 + 0.2, bottom, floor - 0.3, MAT.stone, true)
  slab(hx + 0.95, 0, 0.3, door.w / 2 + 0.1, bottom, floor - 0.6, MAT.stone, true)
  slab(hx + 1.5, 0, 0.25, door.w / 2, bottom, floor - 0.9, MAT.stone, true)
  // The door leaf, off its upper hinge, stands open against the front wall's outside.
  slab(hx + 0.14, -(door.w / 2 + 0.6), 0.55, 0.035, floor - 0.05, floor + door.h - 0.15, MAT.dark, false)
  b.box(F(hx + 0.14, floor + 1.0, -(door.w / 2 + 0.6), yaw + Math.PI / 2), [0.55, 0.04, 0.05], MAT.blackwood, { sides: 4, bevel: 0.01, crook: 0.02 })
  // Shutters, nailed shut, on the long walls.
  for (const k of [-1, 1]) slab(0.6, k * (hz + 0.04), 0.4, 0.04, floor + 0.85, floor + 1.5, MAT.dark, false)

  // Roof: thatch whose front half has sagged below the back's, the gable walls above the plates, the ridge beam dipping with it, tie beams, a sailcloth patch on the back half and boards over the dip.
  const sagged = floor + WALL_H - SAG.eave
  const R1 = F(-1.3, top, 0), R2 = F(1.7, sagged, 0)
  const rise2 = rise - SAG.ridge
  b.gable(R1, 1.7, hz, rise, 0.5, MAT.straw, 0.09)
  b.gable(R2, 1.3, hz, rise2, 0.5, MAT.straw, 0.09)
  b.gableEnd(R1, -1.7, hz, rise, MAT.stone)
  b.gableEnd(R2, 1.3, hz, rise2, MAT.plank)
  /** A flat patch of half size (hu along the ridge, hd down the slope) on side `k` of the roof over frame `R` (rise `rz`, ridge half length at `u`), `f` of the way from ridge to eave. */
  const patch = (R, rz, k, u, f, hu, hd, mt) => {
    const Lc = Math.hypot(hz, rz)
    const d = norm(add(mul(R.az, k * hz), mul(R.ay, -rz)))
    const n = mul(norm(cross(d, R.ax)), k)
    const o = add(add(add(R.o, R.ay, rz), d, f * Lc), add(mul(R.ax, u), n, 0.115))
    b.box({ o, ax: R.ax, ay: n, az: d }, [hu, 0.025, hd], mt, { sides: 4, bevel: 0.015, crook: 0.02 })
  }
  patch(R1, rise, -1, -0.2, 0.5, 0.95, 0.6, MAT.cream)
  patch(R1, rise, 1, 0.5, 0.65, 0.8, 0.35, MAT.moss)
  patch(R2, rise2, 1, -0.2, 0.45, 0.7, 0.4, MAT.dark)
  patch(R2, rise2, -1, 0.3, 0.7, 0.55, 0.3, MAT.moss)
  for (const u of [-1.6, 0.4, 2.2]) {
    const [ax, az] = at(u, -hz + wall), [bx, bz] = at(u, hz - wall)
    b.beam([ax, top - 0.1 - (u > 0 ? SAG.eave : 0), az], [bx, top - 0.1 - (u > 0 ? SAG.eave : 0), bz], 0.07, MAT.dark, 5)
  }
  const [r0x, r0z] = at(-hx, 0), [r1x, r1z] = at(hx, 0)
  b.beam([r0x, top + rise - 0.05, r0z], [r1x, sagged + rise2 - 0.05, r1z], 0.08, MAT.dark, 5)

  // Furniture, at layers/hut.js's INSIDE: the first bed still made up and mossed with damp, the second stripped to its mattress with its blanket on the floor.
  const { len, wid } = INSIDE.bed
  INSIDE.beds.forEach(([u, v], i) => {
    slab(u, v, len / 2, wid / 2, floor, floor + 0.28, MAT.dark, false)
    slab(u + 0.05, v, len / 2 - 0.1, wid / 2 - 0.06, floor + 0.28, floor + (i === 0 ? 0.38 : 0.34), MAT.cream, false, { sides: 4, bevel: 0.05, crook: 0.03 })
    if (i === 0) {
      slab(u + len * 0.27, v, len * 0.2, wid / 2 - 0.08, floor + 0.38, floor + 0.43, MAT.moss, false, { sides: 4, bevel: 0.03, crook: 0.03 })
      slab(u - len / 2 + 0.28, v, 0.22, wid / 2 - 0.12, floor + 0.38, floor + 0.5, MAT.pale, false, { sides: 4, bevel: 0.06, crook: 0.02 })
    }
  })
  slab(-0.55, -1.2, 0.4, 0.3, floor, floor + 0.07, MAT.dark, false, { sides: 4, bevel: 0.03, crook: 0.05 })
  const [chu, chv] = INSIDE.chair
  slab(chu, chv, 0.24, 0.24, floor + 0.38, floor + 0.44, MAT.plank, false)
  slab(chu - 0.22, chv, 0.03, 0.24, floor + 0.44, floor + 0.95, MAT.dark, false)
  for (const [du, dv] of [[-0.2, -0.2], [-0.2, 0.2], [0.2, -0.2], [0.2, 0.2]]) b.post(...at(chu + du, chv + dv), floor + 0.38, 0.025, MAT.dark, floor)
  const [tu, tv] = INSIDE.table
  slab(tu, tv, 0.35, 0.6, floor + 0.72, floor + 0.78, MAT.plank, false)
  for (const [du, dv] of [[-0.28, -0.5], [-0.28, 0.5], [0.28, -0.5], [0.28, 0.5]]) b.post(...at(tu + du, tv + dv), floor + 0.72, 0.035, MAT.dark, floor)
  slab(tu, tv - 0.12, 0.13, 0.1, floor + 0.78, floor + 0.83, MAT.blackwood, false, { sides: 4, bevel: 0.015, crook: 0.01 })
  slab(tu, tv - 0.12, 0.11, 0.085, floor + 0.83, floor + 0.84, MAT.cream, false, { sides: 4, bevel: 0.005, crook: 0.0 })

  // The cold hearth: a stone breast in the left wall with a black firebox, a dark hearthstone and a hump of old ash, its stack through the roof.
  const [hu, hv] = INSIDE.hearth
  const stack = hv - 0.1
  chimney(b, yaw, ...at(hu, stack), bottom, top + 1.15, 0.5)
  b.stone(F(hu, 0, stack), 0.5, 0.5, bottom, top)
  slab(hu, hv - 0.62, 0.3, 0.02, floor + 0.05, floor + 0.75, MAT.blackwood, false, { sides: 4, bevel: 0.005, crook: 0.01 })
  slab(hu, hv - 0.95, 0.6, 0.35, floor, floor + 0.06, MAT.basalt, false)
  slab(hu, hv - 0.7, 0.2, 0.1, floor + 0.05, floor + 0.12, MAT.grey, false, { sides: 4, bevel: 0.04, crook: 0.04 })
  // A shelf off the right wall: still on one bracket, hanging to the floor, a second board and a crock down on the boards.
  const [bu, bv] = [0.3, -(hz - wall - 0.02)]
  slab(bu, bv, 0.05, 0.1, floor + 1.35, floor + 1.45, MAT.dark, false)
  slab(bu + 1.4, bv, 0.05, 0.1, floor + 1.35, floor + 1.45, MAT.dark, false)
  const [s0x, s0z] = at(bu, bv + 0.12), [s1x, s1z] = at(bu + 1.5, bv + 0.75)
  b.beam([s0x, floor + 1.5, s0z], [s1x, floor + 0.12, s1z], 0.09, MAT.plank, 4)
  const [p0x, p0z] = at(1.3, bv + 0.55), [p1x, p1z] = at(2.1, bv + 0.9)
  b.beam([p0x, floor + 0.06, p0z], [p1x, floor + 0.06, p1z], 0.07, MAT.plank, 4)
  slab(1.0, bv + 0.9, 0.12, 0.12, floor, floor + 0.2, MAT.clay, false, { sides: 4, bevel: 0.05, crook: 0.03 })
  // Bare pegs along a rail on the back wall.
  const wallU = -(hx - wall)
  slab(wallU + 0.03, 0, 0.03, 1.4, floor + 1.7, floor + 1.8, MAT.dark, false)
  for (const v of [-1.1, -0.45, 0.45, 1.1]) {
    const [qx, qz] = at(wallU + 0.06, v), [rx, rz] = at(wallU + 0.28, v)
    b.beam([qx, floor + 1.75, qz], [rx, floor + 1.75, rz], 0.03, MAT.dark, 4)
  }

  // Outside: moss streaking the walls, the hermit's woodpile gone to rot along the right wall, a stump beside the door.
  for (const [u, k] of [[-1.8, 1], [0.2, -1], [1.9, 1]]) slab(u, k * (hz + 0.02), 0.3, 0.02, floor - 0.35, floor + 0.7, MAT.moss, false, { sides: 4, bevel: 0.01, crook: 0.03 })
  slab(-(hx + 0.02), 0.6, 0.02, 0.4, floor - 0.35, floor + 0.9, MAT.moss, false, { sides: 4, bevel: 0.01, crook: 0.03 })
  woodpile(b, yaw, [0, 1, 2].map((k) => at(-0.6 + k * 0.05, -(hz + 0.5 + k * 0.38))), 1.1, 0.17)
  const [sx, sz] = at(hx + 1.6, door.w / 2 + 1.1)
  b.beam([sx, b.gy(sx, sz) - 0.1, sz], [sx, b.gy(sx, sz) + 0.38, sz], 0.26, MAT.wood, 7)
  // The survivor's lantern on the table: the one light, and no lit windows.
  const [lx, lz] = at(tu + 0.5, tv)
  b.lamps.push({ x: site.x + lx, y: site.y + floor + 1.5, z: site.z + lz, r: 7 })
  b.foot(0, 0, Math.hypot(hx + 1.3, hz))
  return b.result(warpFor(site.seed, 0.04))
}
