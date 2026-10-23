// A Windsworn aerie (design/pocket/peoples/dwellings.md, windsworn.md): round huts of cream plaster under rust-and-cream gored domes round a perch mast, on a stone-and-timber terrace built up over a crag top, with a landing beam out over the drop. Door 2.6 m.
import { Build, MAT, TAU, tip } from './kit.js'

const DOOR = { w: 1.7, h: 2.6 }

/** The aerie for `site` (people, x, y, z, r, yaw: the way the ground falls, seed) on `ctx` ({ ground, level }). */
export function buildWindsworn(site, ctx) {
  const b = new Build(site, ctx)
  const rng = b.rng
  const R = 15
  const { hi } = b.span(0, 0, R)
  const deck = hi + 0.6 - 0
  // The terrace: a rubble drum up to the deck, a plank ring and beam edge on top.
  b.plinth(0, 0, R, deck, MAT.redrock, 20)
  b.turn(0, deck, 0, [[R + 0.25, -0.1], [R + 0.25, 0.22], [R * 0.2, 0.22]], MAT.plank, { segs: 20 })
  b.turn(0, deck, 0, [[R + 0.45, 0.2], [R + 0.45, 0.34], [R - 0.2, 0.34]], MAT.beam, { segs: 20 })
  b.foot(0, 0, R + 0.5)
  b.disc(0, 0, R + 0.25, b.span(0, 0, R).lo - 0.4, deck + 0.22)
  climb(b, R, deck + 0.22)

  // The perch mast at the court's centre: a tall tapering pole, crossbars to roost on, pennants off their ends.
  const mastH = 20 + rng() * 3
  b.beam([0, deck, 0], [0.4, deck + mastH, 0.2], 0.28, MAT.pale, 7)
  const bars = [0.38, 0.58, 0.8]
  bars.forEach((f, k) => {
    const y = deck + mastH * f, len = 3.2 - k * 0.6, a = k * 1.3 + rng()
    const dx = Math.cos(a) * len, dz = Math.sin(a) * len
    b.beam([-dx, y, -dz], [dx, y, dz], 0.1, MAT.dark, 5)
    for (const sgn of [-1, 1]) {
      const px = sgn * dx, pz = sgn * dz, tall = 3.4 - k * 0.5
      b.box(b.frame(px, y - tall / 2 - 0.1, pz, a + Math.PI / 2), [0.02, tall / 2, 0.5 - k * 0.08], (k + (sgn > 0 ? 1 : 0)) % 2 ? MAT.rust : MAT.cream, { sides: 4, bevel: 0.01, crook: 0.03 })
    }
    b.folk.push({ role: k === 0 ? 'sentinel' : 'roost', x: dx * 0.7, y: y + 0.1, z: dz * 0.7, yaw: a, perch: true })
  })
  for (let k = 0; k < 3; k++) {
    const a = rng() * TAU
    b.feather(tip(tip(b.frame(0.4, deck + mastH - 0.2, 0.2, a), 'az', 0.5), 'ax', 0), 2.4 + rng(), 0.14, k % 2 ? MAT.rust : MAT.cream)
  }
  // The great nest round the mast's foot.
  b.turn(0, deck + 0.3, 0, [[1.2, 0], [2.4, 0.2], [2.6, 0.55], [2.2, 0.62], [1.2, 0.3]], MAT.beam, { segs: 14 })

  // Huts round the court, all but the gap on the downhill side.
  const n = 4 + Math.floor(rng() * 2)
  const gap = 1.0
  const huts = []
  for (let k = 0; k < n; k++) {
    const a = site.yaw + gap + ((TAU - 2 * gap) * (k + 0.5)) / n
    const r = 3.0 + rng() * 0.5, d = 9.6 + rng() * 0.6
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    huts.push({ a, r, x, z })
    hut(b, x, z, deck, r, a + Math.PI, k)
    b.foot(x, z, r + 1.2)
  }
  // The perch rope from the mast to each hut's roof.
  for (const h of huts) b.rope([0.3, deck + mastH * 0.9, 0.2], [h.x * 0.6, deck + 4.6, h.z * 0.6], 0.8, 0.04)

  // The landing: two posts and a long beam out over the drop, with a rail.
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw)
  const out = (d, side = 0) => [c * d - s * side, c * side + s * d]
  const [bx0, bz0] = out(R - 3)
  const [bx1, bz1] = out(R + 7)
  b.beam([bx0, deck + 0.6, bz0], [bx1, deck + 0.9, bz1], 0.2, MAT.pale, 6)
  for (const side of [-0.5, 0.5]) {
    const [px, pz] = out(R + 1, side)
    b.beam([px, deck + 0.3, pz], [px, deck + 1.4, pz], 0.08, MAT.dark, 5)
    b.rope([px, deck + 1.4, pz], [...[out(R + 6.5, side)[0]], deck + 1.4, out(R + 6.5, side)[1]], 0.15, 0.04)
  }
  const [lx, lz] = out(R + 5)
  b.folk.push({ role: 'sentinel', x: lx, y: deck + 0.95, z: lz, yaw: site.yaw, perch: true })
  const [fx, fz] = out(R - 5.5, 2.5)
  b.folk.push({ role: 'falconer', x: fx, y: deck + 0.34, z: fz, yaw: site.yaw })
  const big = huts[0]
  b.folk.push({ role: 'elder', x: big.x + Math.cos(big.a + Math.PI) * -(big.r + 1.4), y: deck + 0.34, z: big.z + Math.sin(big.a + Math.PI) * -(big.r + 1.4), yaw: big.a + Math.PI })
  return b.result()
}

// A plank stair on posts winding up the terrace's wall from where the ground lies lowest, a rope rail on the outer edge and a feather on the first post.
function climb(b, R, top) {
  const w = 1.4, rc = R + 0.6 + w / 2
  const a0 = b.footBearing(rc)
  const treads = b.stair(rc, a0, top, { w, run: 0.9, mt: MAT.plank, thick: 0.12 })
  let prev = null
  treads.forEach((t, k) => {
    if (k % 3 !== 0 && k !== treads.length - 1) return
    const ro = rc + w / 2 - 0.05, px = Math.cos(t.a) * ro, pz = Math.sin(t.a) * ro, y = t.y1 + 1.05
    b.post(px, pz, y, 0.07, MAT.dark, Math.min(b.gy(px, pz) - 0.5, t.y1 - 0.5))
    if (prev !== null) b.rope(prev, [px, y, pz], 0.12, 0.035)
    prev = [px, y, pz]
    if (k === 0) b.feather(tip(b.frame(px, y, pz, t.a), 'az', 0), 1.3, 0.1, MAT.rust)
  })
}

function hut(b, x, z, deck, R, yaw, k) {
  const wallH = 3.0
  const F = b.frame(x, deck + 0.34, z, yaw)
  // Cream plaster drum with a rust band, a round-topped door and one window on each side.
  b.turn(x, deck + 0.34, z, [[R, 0], [R, wallH]], MAT.cream, { segs: 14 })
  b.turn(x, deck + 0.34, z, [[R + 0.04, 0.7], [R + 0.04, 1.0]], MAT.rust, { segs: 14 })
  b.turn(x, deck + 0.34, z, [[R + 0.05, 0], [R + 0.05, 0.35], [R, 0.4]], MAT.redrock, { segs: 14 })
  b.arch(F, R, DOOR.w, DOOR.h, MAT.pale, MAT.dark)
  b.door(F, R, DOOR.w, DOOR.h, 'roost', k, { R })
  for (const side of [-1, 1]) {
    const W = b.frame(x, deck + 0.34, z, yaw + side * 1.1)
    b.glass(W, R + 0.03, 1.5, 0.5, 0.8)
    b.arch(W, R, 0.6, 0.9, MAT.pale, MAT.dark, 0.05)
    void k
  }
  // The dome: eight gores, rust and cream by turns, over an eave that overhangs; rafter ends poke past it.
  const Re = R + 0.9, y0 = deck + 0.34 + wallH
  const prof = [[Re, 0], [Re * 0.93, 0.32], [Re * 0.72, 0.95], [Re * 0.45, 1.55], [Re * 0.18, 1.95], [0, 2.1]]
  for (let g = 0; g < 8; g++) {
    b.turn(x, y0, z, prof, g % 2 ? MAT.rustThatch : MAT.creamThatch, { segs: 2, a0: (g * TAU) / 8, a1: ((g + 1) * TAU) / 8 })
  }
  for (let q = 0; q < 12; q++) {
    const a = (q / 12) * TAU
    b.beam([x + Math.cos(a) * Re * 0.8, y0 + 0.2, z + Math.sin(a) * Re * 0.8], [x + Math.cos(a) * (Re + 0.7), y0 - 0.12, z + Math.sin(a) * (Re + 0.7)], 0.07, MAT.dark, 4)
  }
  b.feather(tip(b.frame(x, y0 + 2.05, z, yaw), 'az', 0.25), 1.6, 0.1, k % 2 ? MAT.rust : MAT.cream)
  b.stone(F, R * 0.85, R * 0.85, deck + 0.34, y0 + 1.5)
}
