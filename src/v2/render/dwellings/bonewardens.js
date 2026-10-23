// A Bonewarden hold (design/pocket/peoples/dwellings.md, bonewardens.md): a mountainside carved into a stone facade round a great slab door, rib arches over it, frost-blue runes, flower terraces stepping down the slope, bone poles with skulls and bone fencing. Door 3.4 m, facing downhill (`site.yaw`).
import { Build, MAT, flower, tube } from './kit.js'

const DOOR = { w: 2.3, h: 3.4 }

/** The hold for `site` (people, x, y, z, r, yaw: the way the ground falls, seed) on `ctx` ({ ground, level }). */
export function buildBonewardens(site, ctx) {
  const b = new Build(site, ctx)
  const rng = b.rng
  const yaw = site.yaw, c = Math.cos(yaw), s = Math.sin(yaw)
  // (u, v) is downhill and across; at(u, v) is local x, z.
  const at = (u, v) => [c * u - s * v, s * u + c * v]
  const gu = (u, v) => b.gy(...at(u, v))
  const frameAt = (u, v, y) => { const [x, z] = at(u, v); return b.frame(x, y, z, yaw) }

  // The facade: a mass of cut stone standing out of the slope, its face at u = 0.
  const faceTop = gu(0, 0) + 6.5
  const base = Math.min(gu(0, -7), gu(0, 7), gu(0, 0)) - 0.6
  const F = frameAt(-5, 0, (base + faceTop) / 2)
  b.box(F, [5, (faceTop - base) / 2, 8.2], MAT.cliff, { sides: 4, bevel: 0.18, crook: 0.1 })
  b.stone(frameAt(-5, 0, 0), 5, 8.2, base, faceTop)
  b.foot(...at(-4, 0), 9)
  b.box(frameAt(-4.6, 0, faceTop + 0.12), [5.4, 0.18, 8.7], MAT.stone, { sides: 4, bevel: 0.08 })
  // Shoulders: lower wings of stone to either side, stepping the facade into the hill.
  for (const side of [-1, 1]) {
    const top = gu(0, 0) + 3.6
    const lo = Math.min(gu(1, side * 10.5), gu(-3, side * 10.5)) - 0.6
    b.box(frameAt(-2.5, side * 10.4, (lo + top) / 2), [3, (top - lo) / 2, 2.6], MAT.cliff, { sides: 4, bevel: 0.15, crook: 0.1 })
    b.stone(frameAt(-2.5, side * 10.4, 0), 3, 2.6, lo, top)
  }

  // The door: a black slab leaf in a bone frame, rib arches over it, frost runes in the stone about it.
  const dy = gu(0, 0)
  const D = frameAt(0, dy + 0.05, 0)
  b.arch(D, 0.02, DOOR.w, DOOR.h, MAT.bone, MAT.blackwood, 0.14)
  b.door(D, 0.02, DOOR.w, DOOR.h, 'hold')
  const spring = DOOR.h - DOOR.w / 2
  for (let k = 0; k < 5; k++) {
    const r = DOOR.w / 2 + 0.45 + k * 0.28
    const pts = [place(at, 0.2 + k * 0.02, -r, dy), place(at, 0.2 + k * 0.02, -r, dy + spring)]
    for (let q = 1; q < 10; q++) { const a = (q / 10) * Math.PI; pts.push(place(at, 0.2 + k * 0.02, -Math.cos(a) * r, dy + spring + Math.sin(a) * (r + 0.3))) }
    pts.push(place(at, 0.2 + k * 0.02, r, dy + spring), place(at, 0.2 + k * 0.02, r, dy))
    ribTube(b, pts, pts.map(() => 0.12 - k * 0.012))
  }
  const rune = (v, up, sz) => b.poly([place(at, 0.05, v - sz * 0.6, dy + up), place(at, 0.05, v + sz * 0.6, dy + up), place(at, 0.05, v, dy + up + sz)], [c, 0, s], MAT.frost)
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) rune(side * (2.4 + k * 0.9), 0.8 + (k % 2) * 1.6, 0.75)
  for (let k = 0; k < 5; k++) rune((k - 2) * 1.5, DOOR.h + 1.5 + (k % 2) * 0.5, 0.6)
  b.lamps.push({ x: site.x + at(1.5, 0)[0], y: site.y + dy + 2.4, z: site.z + at(1.5, 0)[1], r: 8, cold: true })

  // Terraces down the slope: stepped stone beds in front of the door, each with flower pots and a garland.
  const terr = []
  for (let k = 0; k < 3; k++) {
    const u = 5 + k * 5.5, hz = 10 - k * 1.2
    const top = gu(u - 2.5, 0)
    const lo = Math.min(gu(u + 2.5, -hz), gu(u + 2.5, hz), gu(u + 2.5, 0)) - 0.6
    if (top - lo < 0.5) continue
    b.box(frameAt(u, 0, (lo + top) / 2), [2.5, (top - lo) / 2, hz], MAT.stone, { sides: 4, bevel: 0.14, crook: 0.08 })
    b.box(frameAt(u, 0, top + 0.05), [2.55, 0.08, hz + 0.1], MAT.moss, { sides: 4, bevel: 0.02 })
    b.stone(frameAt(u, 0, 0), 2.5, hz, lo, top + 0.1)
    b.foot(...at(u, 0), hz + 1)
    terr.push({ u, hz, top })
    const n = 6 + k * 2
    for (let q = 0; q < n; q++) {
      const v = ((q + 0.5) / n - 0.5) * 2 * (hz - 1.5)
      const [px, pz] = at(u + 0.9 + rng() * 0.9, v)
      pot(b, px, top + 0.1, pz, q + k)
    }
  }
  // Bone poles with skulls along the first and last terraces, garlands between.
  const poles = []
  for (const k of [0, terr.length - 1]) {
    const t = terr[k]
    if (t === undefined) continue
    for (const side of [-1, 1]) for (const f of [0.35, 0.9]) {
      const [px, pz] = at(t.u - 1.6, side * t.hz * f)
      boneSkull(b, px, pz, t.top, 3.2 + rng() * 0.8, yaw)
      poles.push({ px, pz, top: t.top + 3.2, side, f })
    }
  }
  for (let i = 0; i + 1 < poles.length; i++) {
    const a = poles[i], e = poles[i + 1]
    if (a.side !== e.side || Math.abs(a.px - e.px) + Math.abs(a.pz - e.pz) > 12) continue
    garland(b, [a.px, a.top - 0.4, a.pz], [e.px, e.top - 0.4, e.pz], rng)
  }
  // Bone fencing across the lowest edge: posts and curved ribs, with a gap at the stair.
  const low = terr[terr.length - 1]
  const fu = low === undefined ? 20 : low.u + 3
  for (let q = -6; q <= 6; q++) {
    if (Math.abs(q) < 1) continue
    const [px, pz] = at(fu, q * 1.3)
    const g = gu(fu, q * 1.3)
    b.post(px, pz, g + 1.4, 0.07, MAT.bone, g - 0.3)
    if (q < 6 && q !== -1) {
      const [qx, qz] = at(fu, (q + 1) * 1.3)
      ribTube(b, [[px, g + 1.1, pz], [(px + qx) / 2, gu(fu, (q + 0.5) * 1.3) + 1.45, (pz + qz) / 2], [qx, gu(fu, (q + 1) * 1.3) + 1.1, qz]], [0.05, 0.05, 0.05])
    }
  }
  b.foot(...at(fu, 0), 8.5)

  // Folk: two door wardens, a keeper tending the terraces, an elder at the top terrace.
  for (const side of [-1, 1]) {
    const [px, pz] = at(1.4, side * 2.2)
    b.folk.push({ role: 'warden', x: px, y: gu(1.4, side * 2.2), z: pz, yaw: yaw + Math.PI })
  }
  const t1 = terr[1] ?? terr[0]
  const [kx, kz] = at(t1.u, -3)
  b.folk.push({ role: 'keeper', x: kx, y: t1.top + 0.1, z: kz, yaw: yaw + 1 })
  const [ex, ez] = at(terr[0].u, 4)
  b.folk.push({ role: 'elder', x: ex, y: terr[0].top + 0.1, z: ez, yaw: yaw + Math.PI })
  return b.result()
}

function place(at, u, v, y) { const [x, z] = at(u, v); return [x, y, z] }

// A bone-white curved rod through `pts`.
function ribTube(b, pts, rad) { tube(b.m, pts, rad, MAT.bone, { sides: 5 }) }

// A clay pot of flowers on the terrace at (x, y, z).
function pot(b, x, y, z, k) {
  b.turn(x, y, z, [[0.14, 0], [0.3, 0.28], [0.34, 0.4], [0.26, 0.42], [0, 0.4]], MAT.clay, { segs: 7 })
  b.turn(x, y + 0.38, z, [[0.3, 0], [0.34, 0.14], [0.2, 0.26], [0, 0.3]], flower(k), { segs: 7 })
}

// A bone pole of height h with a skull on top, jaw agape toward `yaw`.
function boneSkull(b, x, z, y, h, yaw) {
  b.post(x, z, y + h, 0.07, MAT.bone, y - 0.2)
  b.turn(x, y + h, z, [[0.12, 0], [0.3, 0.12], [0.34, 0.34], [0.2, 0.52], [0, 0.56]], MAT.bone, { segs: 8 })
  const F = b.frame(x + Math.cos(yaw) * 0.2, y + h + 0.22, z + Math.sin(yaw) * 0.2, yaw)
  b.box(F, [0.08, 0.08, 0.2], MAT.blackwood, { sides: 4 })
  b.box(b.frame(x + Math.cos(yaw) * 0.18, y + h - 0.04, z + Math.sin(yaw) * 0.18, yaw), [0.14, 0.05, 0.16], MAT.bone, { sides: 4 })
}

// A garland of cord and flower heads hung between two pole tops.
function garland(b, a, e, rng) {
  b.rope(a, e, 0.8, 0.03)
  for (let k = 1; k < 7; k++) {
    const t = k / 7
    const x = a[0] + (e[0] - a[0]) * t, z = a[2] + (e[2] - a[2]) * t, y = a[1] + (e[1] - a[1]) * t - 0.8 * 4 * t * (1 - t)
    b.turn(x, y - 0.12, z, [[0, 0], [0.14, 0.1], [0.1, 0.22], [0, 0.26]], flower(Math.floor(rng() * 5)), { segs: 5 })
  }
}
