// The forts and labyrinths that hold medals (design/pocket/quests/gates.md, Medals): a palisade with corner towers round an open yard, and broken rings of low stone round a plinth. Whoever holds the site stands at the centre, so both stay walkable there.
import { Build, MAT, warpFor } from './kit.js'

const TAU = Math.PI * 2

const FORT = { half: 11, post: 0.32, wall: 3.4, tower: 1.7, towerTop: 7, gate: 3 }
const RINGS = [{ r: 5, wall: 1.2, gaps: 1 }, { r: 8.5, wall: 1.5, gaps: 2 }, { r: 12, wall: 1.9, gaps: 3 }]
const PLINTH = { half: 0.8, h: 0.9 }

/** The palisade, four towers and a banner mast for `site`; the gate side faces out along its yaw. */
export function buildFort(site, ctx) {
  const b = new Build(site, ctx)
  const { half, post, wall, tower, towerTop, gate } = FORT
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw)
  const at = (u, v) => [c * u - s * v, s * u + c * v]
  const posts = Math.round((2 * half) / (2.2 * post))
  for (const [u0, v0, du, dv] of [[half, -half, 0, 1], [-half, -half, 0, 1], [-half, -half, 1, 0], [-half, half, 1, 0]]) {
    for (let k = 0; k <= posts; k++) {
      const u = u0 + (du * 2 * half * k) / posts, v = v0 + (dv * 2 * half * k) / posts
      if (u0 === half && du === 0 && Math.abs(v) < gate) continue
      const [x, z] = at(u, v), g = b.gy(x, z)
      b.beam([x, g - 0.4, z], [x, g + wall + (k % 2) * 0.3, z], post, k % 3 === 0 ? MAT.dark : MAT.wood, 6)
    }
  }
  for (const [u, v] of [[half, half], [half, -half], [-half, half], [-half, -half]]) {
    const [x, z] = at(u, v), g = b.gy(x, z)
    b.box(b.frame(x, g + towerTop / 2 - 0.4, z, site.yaw), [tower, towerTop / 2 + 0.4, tower], MAT.stone, { sides: 4, bevel: 0.1, crook: 0.08 })
    b.box(b.frame(x, g + towerTop + 0.25, z, site.yaw), [tower + 0.35, 0.3, tower + 0.35], MAT.dark, { sides: 4, bevel: 0.05 })
    b.foot(x, z, tower + 0.5)
  }
  const [mx, mz] = at(-half + 3, 0), mg = b.gy(mx, mz)
  b.beam([mx, mg, mz], [mx, mg + towerTop + 3, mz], 0.14, MAT.dark, 6)
  b.box(b.frame(mx, mg + towerTop + 2, mz + 0.8, site.yaw), [0.05, 0.6, 0.8], MAT.wood, { sides: 4 })
  return b.result(warpFor(site.seed, 0.05))
}

/** Rings of low broken wall with a plinth at the centre; each ring's gaps fall where the seed puts them. */
export function buildLabyrinth(site, ctx) {
  const b = new Build(site, ctx)
  RINGS.forEach(({ r, wall, gaps }, ring) => {
    const stones = Math.round((TAU * r) / 1.5)
    const open = Array.from({ length: gaps }, (_, k) => ((site.seed >>> (ring * 3 + k)) % 97) / 97 + k / gaps)
    for (let k = 0; k < stones; k++) {
      const a = (k / stones) * TAU
      if (open.some((o) => Math.abs(((a / TAU - o + 1.5) % 1) - 0.5) < 0.9 / (r * 1.5))) continue
      const x = Math.cos(a) * r, z = Math.sin(a) * r, g = b.gy(x, z), h = wall * (0.7 + 0.3 * (((site.seed >>> (k % 11)) % 7) / 6))
      b.box(b.frame(x, g + h / 2 - 0.2, z, a), [0.45, h / 2 + 0.2, 0.8], MAT.stone, { sides: 4, bevel: 0.1, crook: 0.12 })
    }
  })
  const g = b.gy(0, 0)
  b.box(b.frame(0, g + PLINTH.h / 2, 0, site.yaw), [PLINTH.half, PLINTH.h / 2, PLINTH.half], MAT.slate, { sides: 4, bevel: 0.08 })
  return b.result(warpFor(site.seed, 0.05))
}
