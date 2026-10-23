// A Mirefolk stilt village (design/pocket/peoples/dwellings.md, mirefolk.md): long reed-thatched huts on plank decks over the shallows, joined by boardwalks, with egg baskets, a post-and-rope paddock and lantern posts. Door 2.2 m.
import { Build, MAT, TAU } from './kit.js'

const DOOR = { w: 1.3, h: 2.2 }

/** The village for `site` (people, x, y, z, r, seed) on `ctx` ({ ground, level }). */
export function buildMirefolk(site, ctx) {
  const b = new Build(site, ctx)
  const rng = b.rng
  // The decks stand a metre and a bit above the highest water or ground in the disc.
  let top = b.span(0, 0, 24).hi
  for (let k = 0; k < 16; k++) for (const f of [0, 0.5, 1]) {
    const w = b.wy(Math.cos((k / 16) * TAU) * 24 * f, Math.sin((k / 16) * TAU) * 24 * f)
    if (w !== null && w > top) top = w
  }
  const deck = top + 1.3

  // A hub deck at the centre with a lantern post, and 4-5 hut decks round it on boardwalk spokes.
  platform(b, 0, 0, 0, 4.2, 4.2, deck)
  const n = 4 + Math.floor(rng() * 2)
  const huts = []
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.25 + rng() * 0.5) / n) * TAU
    const d = 15 + rng() * 3
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    const yaw = a + Math.PI + (rng() - 0.5) * 0.5
    huts.push({ a, x, z, yaw })
    const hx = 4.3 + rng() * 0.9
    platform(b, x, z, yaw, hx + 1.6, 3.4, deck)
    hut(b, x, z, yaw, hx, 2.2 + rng() * 0.3, deck, k)
    b.foot(x, z, hx + 2.6)
    boardwalk(b, [Math.cos(a) * 4.2, Math.sin(a) * 4.2], [x + Math.cos(yaw) * (hx + 1.6), z + Math.sin(yaw) * (hx + 1.6)], deck)
  }
  b.foot(0, 0, 6)
  lantern(b, 0, 0, deck, 3.6)

  // Egg baskets on the first two decks' margins, a paddock off the third hut's side.
  for (const h of huts.slice(0, 2)) for (let q = 0; q < 3; q++) {
    const s = q - 1
    const bx = h.x - Math.sin(h.yaw) * (3.9 + 0.3 * q) * -s - Math.cos(h.yaw) * 0.0, bz = h.z + Math.cos(h.yaw) * (3.9 + 0.3 * q) * -s
    b.turn(bx, deck + 0.3, bz, [[0.28, 0], [0.5, 0.35], [0.46, 0.55], [0.3, 0.5]], MAT.straw, { segs: 8 })
    b.turn(bx, deck + 0.78, bz, [[0.2, 0], [0.2, 0.2], [0.1, 0.34], [0, 0.36]], MAT.egg, { segs: 6 })
  }
  const pen = huts[2 % huts.length]
  const px = pen.x + Math.cos(pen.a) * 9, pz = pen.z + Math.sin(pen.a) * 9
  paddock(b, px, pz, 4.2, pen.a)
  b.foot(px, pz, 5)
  const fx = px, fz = pz

  // Mooring posts with a lantern each along the outer ring, and the folk.
  for (let k = 0; k < 3; k++) {
    const a = rng() * TAU, x = Math.cos(a) * 25, z = Math.sin(a) * 25
    b.post(x, z, top + 2.2, 0.14, MAT.dark)
    b.foot(x, z, 0.6)
  }
  b.folk.push({ role: 'fisher', x: huts[0].x + Math.cos(huts[0].yaw) * (5.8), y: deck + 0.25, z: huts[0].z + Math.sin(huts[0].yaw) * 5.8, yaw: huts[0].yaw })
  b.folk.push({ role: 'egg-tender', x: huts[1 % n].x + Math.cos(huts[1 % n].yaw) * 3, y: deck + 0.25, z: huts[1 % n].z + Math.sin(huts[1 % n].yaw) * 3, yaw: huts[1 % n].yaw })
  b.folk.push({ role: 'herder', x: fx - 1.5, y: b.gy(fx - 1.5, fz), z: fz, yaw: pen.a })
  b.folk.push({ role: 'elder', x: 2, y: deck + 0.25, z: 1, yaw: 0 })
  return b.result()
}

// A plank deck of half sizes (hx, hz) on piles, its edge in a beam, at height `deck`.
function platform(b, x, z, yaw, hx, hz, deck) {
  const F = b.frame(x, deck - 0.12, z, yaw)
  b.box(F, [hx, 0.12, hz], MAT.plank, { sides: 4, bevel: 0.03 })
  const E = b.frame(x, deck - 0.3, z, yaw)
  b.box(E, [hx + 0.1, 0.12, hz + 0.1], MAT.beam, { sides: 4, bevel: 0.03 })
  const c = Math.cos(yaw), s = Math.sin(yaw)
  for (const px of [-1, -0.34, 0.34, 1]) for (const pz of [-1, 1]) {
    const lx = x + c * px * (hx - 0.3) - s * pz * (hz - 0.3), lz = z + s * px * (hx - 0.3) + c * pz * (hz - 0.3)
    b.post(lx, lz, deck - 0.3, 0.14, MAT.wetplank)
  }
  b.stone(b.frame(x, 0, z, yaw), hx, hz, deck - 0.4, deck)
}

// A long hut: wall box, gable roof of reed with the ridge along the door axis, a door on the gable end, a lit window each side.
function hut(b, x, z, yaw, hx, hz, deck, k) {
  const wallH = 2.5, rise = 1.7
  const W = b.frame(x, deck + wallH / 2, z, yaw)
  b.box(W, [hx, wallH / 2, hz], MAT.plank, { sides: 4, bevel: 0.04, crook: 0.02 })
  const R = b.frame(x, deck + wallH, z, yaw)
  b.gable(R, hx, hz, rise, 0.6, MAT.reed, 0.1)
  for (const s of [-1, 1]) b.gableEnd({ ...R, o: R.o }, s * hx, hz, rise, MAT.wetplank)
  const F = b.frame(x, deck, z, yaw)
  b.arch(F, hx, DOOR.w, DOOR.h, MAT.dark, MAT.blackwood)
  b.door(F, hx, DOOR.w, DOOR.h, 'longhouse', k, { hx, hz })
  for (const side of [-1, 1]) {
    const S = b.frame(x, deck, z, yaw + side * Math.PI / 2)
    for (const off of [-1.4, 1.4]) {
      const Q = b.frame(x - Math.sin(yaw) * -off * 0 + Math.cos(yaw) * off, deck, z + Math.sin(yaw) * off, yaw + side * Math.PI / 2)
      b.glass(Q, hz + 0.03, 1.3, 0.7, 0.7)
    }
    void S
  }
  b.stone(F, hx, hz, deck, deck + wallH)
  // A drying rack and a coil of net by the door.
  const c = Math.cos(yaw), s = Math.sin(yaw)
  b.post(x + c * (hx + 0.9) - s * 1.9, z + s * (hx + 0.9) + c * 1.9, deck + 1.6, 0.06, MAT.dark, deck)
  b.post(x + c * (hx + 0.9) + s * 0, z + s * (hx + 0.9) + c * 0, deck + 1.6, 0.06, MAT.dark, deck)
  b.beam([x + c * (hx + 0.9) - s * 1.9, deck + 1.6, z + s * (hx + 0.9) + c * 1.9], [x + c * (hx + 0.9), deck + 1.6, z + s * (hx + 0.9)], 0.05, MAT.cord, 4)
  lantern(b, x + c * (hx + 1.2) + s * 1.2, z + s * (hx + 1.2) - c * 1.2, deck, 2.2)
  void k
}

// A boardwalk of planks laid on stringers from a to b (local x, z), over piles every 3 m.
function boardwalk(b, a, e, deck) {
  const len = Math.hypot(e[0] - a[0], e[1] - a[1]), yaw = Math.atan2(e[1] - a[1], e[0] - a[0])
  const mx = (a[0] + e[0]) / 2, mz = (a[1] + e[1]) / 2
  const F = b.frame(mx, deck - 0.1, mz, yaw)
  b.box(F, [len / 2, 0.08, 0.7], MAT.plank, { sides: 4, bevel: 0.02 })
  for (const s of [-1, 1]) b.beam([a[0] - Math.sin(yaw) * s * 0.7, deck - 0.3, a[1] + Math.cos(yaw) * s * 0.7], [e[0] - Math.sin(yaw) * s * 0.7, deck - 0.3, e[1] + Math.cos(yaw) * s * 0.7], 0.09, MAT.beam, 4)
  const n = Math.max(1, Math.floor(len / 3))
  for (let k = 1; k < n; k++) {
    const t = k / n, px = a[0] + (e[0] - a[0]) * t, pz = a[1] + (e[1] - a[1]) * t
    b.post(px, pz, deck - 0.2, 0.1, MAT.wetplank)
  }
  b.stone(F, len / 2, 0.7, deck - 0.3, deck)
}

// A lantern on a post: a pole to `h` above the deck with a glass box hung from a short arm.
function lantern(b, x, z, deck, h) {
  b.post(x, z, deck + h, 0.07, MAT.dark, deck - 0.1)
  b.beam([x, deck + h, z], [x + 0.4, deck + h, z], 0.04, MAT.dark, 4)
  const F = b.frame(x + 0.4, deck + h - 0.45, z, 0)
  b.box(F, [0.14, 0.2, 0.14], MAT.dark, { sides: 4 })
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) b.glass(b.frame(x + 0.4, deck + h - 0.65, z, yaw), 0.15, 0.1, 0.18, 0.34)
  b.lamps.push({ x: b.site.x + x + 0.4, y: b.site.y + deck + h - 0.45, z: b.site.z + z, r: 9 })
}

// A pen: a ring of posts of radius r joined by two ropes, with a gap at angle `gate`.
function paddock(b, x, z, r, gate) {
  const n = 14
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU
    if (Math.abs(Math.atan2(Math.sin(a - gate), Math.cos(a - gate))) < 0.3) continue
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r
    b.post(px, pz, stand(b, px, pz) + 1.25, 0.07, MAT.dark)
    const a2 = ((k + 1) / n) * TAU
    if (Math.abs(Math.atan2(Math.sin(a2 - gate), Math.cos(a2 - gate))) < 0.3) continue
    const qx = x + Math.cos(a2) * r, qz = z + Math.sin(a2) * r
    for (const h of [0.5, 1.0]) b.rope([px, stand(b, px, pz) + h, pz], [qx, stand(b, qx, qz) + h, qz], 0.06, 0.03)
  }
}

// The height a post's foot meets: the water's surface where there is water, else the ground.
function stand(b, x, z) {
  const w = b.wy(x, z), g = b.gy(x, z)
  return w === null ? g : Math.max(w, g)
}
