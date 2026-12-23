// The terrain viewers' flight (src/world/fly.js), over made-up ground: node scripts/check-fly.mjs
import { makeFlight, FLY } from '../src/world/fly.js'
let bad = 0
const say = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++ }
// Quads wound to face `n`.
const world = (quads, more) => {
  const xyz = [], idx = []
  for (const [a, b, c, d, n] of quads) {
    const o = xyz.length / 3, u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], out = m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 0
    xyz.push(...a, ...b, ...c, ...d); idx.push(...(out ? [o, o + 1, o + 2, o, o + 2, o + 3] : [o, o + 2, o + 1, o, o + 3, o + 2]))
  }
  const m = { xyz: Float32Array.from(xyz), idx: Uint32Array.from(idx) }, t = [{ x: -500, z: -500, s: 1000, y0: -50, y1: 200 }]
  return makeFlight({ tiles: () => t, mesh: () => m, owns: () => true, ...more })
}
// A tunnel along x, 4 m high and 4 m wide, its floor at 50, under a hilltop at 80.
const L = 200, tunnel = [
  [[-L, 50, -2], [L, 50, -2], [L, 50, 2], [-L, 50, 2], [0, 1, 0]], [[-L, 54, -2], [L, 54, -2], [L, 54, 2], [-L, 54, 2], [0, -1, 0]],
  [[-L, 50, -2], [L, 50, -2], [L, 54, -2], [-L, 54, -2], [0, 0, 1]], [[-L, 50, 2], [L, 50, 2], [L, 54, 2], [-L, 54, 2], [0, 0, -1]],
  [[-L, 80, -L], [L, 80, -L], [L, 80, L], [-L, 80, L], [0, 1, 0]]]
{ const f = world(tunnel), p = { x: -100, y: 52, z: 0 }
  let low = Infinity, high = -Infinity
  for (let i = 0; i < 400; i++) { f.move(p, 0.3, 0.3, 0.1); low = Math.min(low, p.y); high = Math.max(high, p.y) }
  say(p.x > 15 && high < 53.1 && low >= 50.9, `flown up into a tunnel's roof, the camera slides on along it and never up through it (x ${p.x.toFixed(1)}, y ${low.toFixed(2)} to ${high.toFixed(2)})`)
  say(Math.abs(p.z - 1) < 0.05, `and along its wall (z ${p.z.toFixed(2)}, the wall at 2)`)
  for (const big of [5, 40]) { const q = { x: 0, y: 52, z: 0 }; f.place(); f.move(q, 0, big, 0); say(q.y < 53.1, `a ${big} m step straight up stops at the roof (y ${q.y.toFixed(2)})`) } }
{ const f = world(tunnel), out = { x: 0, y: 65, z: 0 }
  f.place(); f.move(out, 0, 40, 0); say(out.y > 100, `put inside the rock, it flies out (y ${out.y.toFixed(1)})`)
  f.move(out, 0, -60, 0); say(Math.abs(out.y - 81) < 0.05, `and once out is held by the ground (y ${out.y.toFixed(2)}, the ground at 80)`) }
{ // A canyon 40 m wide with walls 100 m high: as fast by its wall as over its rim.
  const f = world([[[-L, 20, -20], [L, 20, -20], [L, 20, 20], [-L, 20, 20], [0, 1, 0]], [[-L, 20, -20], [L, 20, -20], [L, 120, -20], [-L, 120, -20], [0, 0, 1]], [[-L, 120, -L], [L, 120, -L], [L, 120, -20], [-L, 120, -20], [0, 1, 0]]])
  const wall = f.speed({ x: 0, y: 90, z: -10 }), rim = f.speed({ x: 0, y: 130, z: -60 }), open = f.speed({ x: 0, y: 900, z: 0 })
  say(Math.abs(wall - rim) < 0.5, `10 m from a wall is as fast as 10 m over the ground (${wall.toFixed(1)} and ${rim.toFixed(1)} m/s)`)
  say(open === FLY.high, `far from any ground is top speed (${open} m/s)`)
  const p = { x: 0, y: 60, z: 0 }; f.place(); f.move(p, 30, 0, -60); say(p.z > -19.1 && Math.abs(p.y - 60) < 0.05 && p.x > 25, `flown at a cliff, it slides along and is not lifted (${[p.x, p.y, p.z].map((v) => v.toFixed(1))})`) }
{ const bed = [[[-L, -30, -L], [L, -30, -L], [L, -30, L], [-L, -30, L], [0, 1, 0]]], dive = (more) => { const f = world(bed, more), p = { x: 0, y: 20, z: 0 }; f.move(p, 0, -100, 0); return p.y }
  const held = dive(), deep = dive({ sea: false }), slow = world(bed, { sea: false }).speed({ x: 0, y: -28, z: 0 })
  say(Math.abs(held - 1) < 0.05, `flown down over the sea, the camera stops at it (y ${held.toFixed(2)})`)
  say(Math.abs(deep + 29) < 0.05 && slow === FLY.low, `where it may dive, it stops at the bed and is slow there (y ${deep.toFixed(2)}, the bed at -30, ${slow} m/s)`) }
if (bad) { console.log(`${bad} failed`); process.exit(1) }
