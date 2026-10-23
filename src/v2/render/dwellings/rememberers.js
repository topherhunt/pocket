// A Rememberer listening post (design/pocket/peoples/dwellings.md, rememberers.md): the mouth of a deep shaft in a black stone collar, a blackwood gantry hung with cords and tablets that sound in the wind, grooved slabs, and a ring of black cells. Nothing is lit. Door 2.2 m. The cavern city below is not built.
import { Build, MAT, TAU, lerp } from './kit.js'

const DOOR = { w: 1.25, h: 2.2 }

/** The post for `site` (people, x, y, z, r, seed) on `ctx` ({ ground, level }). */
export function buildRememberers(site, ctx) {
  const b = new Build(site, ctx)
  const rng = b.rng
  const R = 17
  const { hi } = b.span(0, 0, R)
  const top = hi + 0.3

  // A paved black disc over the bench, the collar of the shaft on it, the pit a black disc inside.
  b.plinth(0, 0, R, top, MAT.basalt, 20)
  b.foot(0, 0, R + 0.5)
  b.disc(0, 0, R, b.span(0, 0, R).lo - 0.4, top)
  climb(b, R, top)
  b.turn(0, top, 0, [[7.6, -0.1], [7.2, 1.0], [6.6, 1.35], [4.7, 1.35], [4.4, 1.0], [4.4, -0.2]], MAT.slate, { segs: 20 })
  b.turn(0, top + 0.02, 0, [[4.6, 0], [0, 0]], MAT.jet, { segs: 20 })
  b.stone(b.frame(0, 0, 0, 0), 7.4, 7.4, top, top + 1.4)
  // Grooved slabs: three flat discs round the collar, each cut with concentric rings.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.6, x = Math.cos(a) * 10, z = Math.sin(a) * 10
    b.turn(x, top, z, [[1.9, 0], [1.9, 0.25], [0, 0.25]], MAT.slate, { segs: 12 })
    for (const r of [0.5, 0.95, 1.4]) b.turn(x, top + 0.24, z, [[r + 0.07, 0], [r + 0.07, 0.04], [r - 0.07, 0.04], [r - 0.07, 0]], MAT.jet, { segs: 12 })
  }

  // The gantry: four tall posts at the corners, a top frame, and cords hung over the pit with a tablet on each.
  const G = 6.6, H = 10
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.beam([sx * G, top - 0.2, sz * G], [sx * G * 0.93, top + H, sz * G * 0.93], 0.28, MAT.blackwood, 6)
    b.stone(b.frame(sx * G, 0, sz * G, 0), 0.4, 0.4, top, top + H)
  }
  const rails = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]
  for (const [ax, az, ex, ez] of rails) {
    const k = G * 0.93
    b.beam([ax * k, top + H, az * k], [ex * k, top + H, ez * k], 0.2, MAT.blackwood, 5)
    b.beam([ax * G * 0.97, top + H * 0.55, az * G * 0.97], [ex * G * 0.97, top + H * 0.55, ez * G * 0.97], 0.14, MAT.blackwood, 5)
  }
  b.beam([-G * 0.93, top + H, 0], [G * 0.93, top + H, 0], 0.17, MAT.blackwood, 5)
  b.beam([0, top + H, -G * 0.93], [0, top + H, G * 0.93], 0.17, MAT.blackwood, 5)
  const n = 22
  for (let k = 0; k < n; k++) {
    const a = rng() * TAU, d = Math.sqrt(rng()) * 3.8
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    const drop = 2 + rng() * 6.5, y = top + H - drop
    b.rope([x, top + H, z], [x, y + 0.5, z], 0, 0.03, MAT.cord)
    const T = b.frame(x, y, z, rng() * TAU)
    b.box(T, [0.04, 0.5, 0.34], MAT.slate, { sides: 4, bevel: 0.01 })
    b.box({ ...T, o: [x, y + 0.15, z] }, [0.044, 0.04, 0.26], MAT.jet, { sides: 4 })
    b.box({ ...T, o: [x, y - 0.18, z] }, [0.044, 0.04, 0.18], MAT.jet, { sides: 4 })
  }

  // Black cells round the post, doors to the shaft: a stone box, a heavy flat roof, cord pegs, an arched door, a cord to the gantry.
  const cells = 4 + Math.floor(rng() * 2)
  for (let k = 0; k < cells; k++) {
    const a = ((k + 0.5) / cells) * TAU + 0.3, d = 14.4
    const x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = a + Math.PI
    const F = b.frame(x, top + 1.25, z, yaw)
    b.box(F, [2.1, 1.25, 1.8], MAT.basalt, { sides: 4, bevel: 0.1, crook: 0.05 })
    b.box(b.frame(x, top + 2.65, z, yaw), [2.45, 0.2, 2.15], MAT.slate, { sides: 4, bevel: 0.06 })
    b.arch(b.frame(x, top, z, yaw), 2.1, DOOR.w, DOOR.h, MAT.slate, MAT.jet, 0.1)
    b.door(b.frame(x, top, z, yaw), 2.1, DOOR.w, DOOR.h, 'cell', k, { hx: 2.1, hz: 1.8 })
    for (const s of [-1, 1]) b.beam([x + Math.cos(yaw) * 2.1 - Math.sin(yaw) * s * 1.4, top + 1.2, z + Math.sin(yaw) * 2.1 + Math.cos(yaw) * s * 1.4], [x + Math.cos(yaw) * 2.35 - Math.sin(yaw) * s * 1.4, top + 1.3, z + Math.sin(yaw) * 2.35 + Math.cos(yaw) * s * 1.4], 0.04, MAT.cord, 4)
    b.rope([x, top + 2.85, z], [Math.cos(a) * G * 0.9, top + H * lerp(0.5, 0.6, rng()), Math.sin(a) * G * 0.9], 0.5, 0.03)
    b.stone(F, 2.1, 1.8, top, top + 2.85)
    b.foot(x, z, 3)
    if (k < 3) b.folk.push({ role: 'listener', x: Math.cos(a) * 8.6, y: top + 0.0, z: Math.sin(a) * 8.6, yaw: a + Math.PI, seated: true })
  }
  b.folk.push({ role: 'scribe', x: Math.cos(0.3) * 12, y: top, z: Math.sin(0.3) * 12, yaw: 0.3 + Math.PI })
  return b.result()
}

// Carved black steps winding up the collar's outer wall from where the ground lies lowest, between two standing slabs at the foot.
function climb(b, R, top) {
  const w = 1.5, rc = R + 0.4 + w / 2
  const a0 = b.footBearing(rc)
  const treads = b.stair(rc, a0, top, { w, run: 0.8, mt: MAT.basalt })
  const t = treads[0]
  for (const side of [-1, 1]) {
    const r = rc + side * (w / 2 + 0.25), x = Math.cos(t.a) * r, z = Math.sin(t.a) * r, g = b.gy(x, z)
    b.box(b.frame(x, g + 1.3, z, t.a + Math.PI / 2), [0.35, 1.5, 0.12], MAT.slate, { sides: 4, bevel: 0.03, crook: 0.02 })
    b.box(b.frame(x, g + 1.3 + 0.4, z, t.a + Math.PI / 2), [0.37, 0.05, 0.14], MAT.jet, { sides: 4 })
  }
}
