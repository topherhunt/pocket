// Fits the ten sectors' solves together along their borders: node scripts/v18-stitch.mjs [--seed 1]. Solves those that are not kept, and leaves each sector a patch (node_modules/.cache/v18/s<N>-seam.bin) that every later bake lays over its margin (design/pocket/23-terrain-v17.md, The seams). Fails where the island they make together holds a trap.
import { makeWorld, SECTORS, HALF } from '../src/v16/world.js'
import { makePlan } from '../src/v18/plan.js'
import { region } from '../src/v18/region.js'
import { strip, seams, patch, lay, ownWalk, stripZones, island, seamCell, CELL, ACROSS } from '../src/v18/stitch.js'
import { alone, PATCH } from './v18-solve.mjs'
import { keep } from './v18-kept.mjs'

const TRAP = 1, ROUNDS = 6, AWAY = 12, MORE = 400 // the least ground (m2) that counts as a trap; how often the seams may be drawn again round one, how far (m) about it they then pay more, and how much
const i = process.argv.indexOf('--seed'), seed = i < 0 ? 1 : Number(process.argv[i + 1]), ids = [...Array(SECTORS).keys()], world = makeWorld(seed)
let t0 = performance.now()
const lap = (what) => { const t = performance.now(); console.log(`${((t - t0) / 1000).toFixed(1).padStart(6)} s  ${what}`); t0 = t }
const url = ([x, y, z]) => `http://localhost:6271/v18.html?w=all&cam=${[x - 12, y + 14, z - 12, x, y, z].map((v) => v.toFixed(0)).join(',')}`

const strips = []
for (const s of ids) strips.push(strip(await alone(seed, [s], undefined, world), s, world))
lap(`strips: ${(strips.reduce((a, t) => a + t.at.length, 0) / 1e6).toFixed(1)}M cells`)
const plan = makePlan(seed, { world, ...region(world, ids) }), planned = plan.rooms.n, worse = new Map()
lap('plan')
for (let round = 0; ; round++) {
  const { owner, line, off } = seams(strips, world, worse)
  lap(`seams: ${line.m} m, ${line.apart} m of it where the floors part, by ${line.worst.toFixed(1)} m at most`)
  for (const { d, a, b, x, z } of off.slice(0, 8)) console.log(`          ${d.toFixed(1)} m between s${a} and s${b}: ${url([x, world.T(x, z, 'coast'), z])}`)
  const patches = ids.map((s) => patch(s, strips, owner, planned)), walks = [], at = []
  for (const s of ids) {
    const L = lay(await alone(seed, [s], undefined, world), patches[s]), v = ownWalk(L)
    if (L.bare) console.log(`          s${s}: ${L.bare} cells of its margin have no neighbour's ground`)
    at.push(stripZones(L, v.Z, strips[s])); delete v.Z; walks.push(v)
  }
  const I = island(walks, world.sectorAt(plan.start.x, plan.start.z)), traps = I.traps.filter((t) => t.m2 >= TRAP)
  lap(`the island: ${(I.home * 100).toFixed(2)}% of its ground is home, ${traps.length} traps; ${patches.reduce((a, p) => a + p.cut, 0)} crossings cut by a seam`)
  for (const t of I.apart.slice(0, 12)) console.log(`          apart: ${t.m2.toFixed(0)} m2 in s${t.s}${t.kept ? '' : ', reached by nothing'}: ${url(t.at)}`)
  for (const t of traps) console.log(`          s${t.s}, ${t.m2.toFixed(0)} m2: ${url(t.at)}`)
  if (traps.length) {
    if (round >= ROUNDS) throw new Error(`v18 stitch: ${traps.length} traps left`)
    // The seam that shuts each in is drawn elsewhere: where the trap meets it, or failing that the seam nearest it.
    const by = new Set()
    for (const t of traps) {
      const { rim } = walks[t.s], on = [], [x, , z] = t.at
      let near = null
      for (let q = 0; q < rim.length; q += 3) { const c = seamCell(rim[q]), d = Math.hypot(-HALF + ((c % ACROSS) + 0.5) * CELL - x, -HALF + (Math.floor(c / ACROSS) + 0.5) * CELL - z); if (rim[q + 1] === t.z) on.push(c); if (!(near?.d <= d)) near = { c, d } }
      for (const c of on.length ? on : [near.c]) by.add(c)
    }
    const more = new Set(), r = Math.ceil(AWAY / CELL)
    for (const c of by) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (Math.hypot(u, v) * CELL <= AWAY) more.add(c + v * ACROSS + u)
    for (const c of more) worse.set(c, (worse.get(c) ?? 0) + MORE)
    continue
  }
  // Each patch cell's flags, from the sector that owns it.
  const flag = new Map(strips.map((t) => [t.s, new Map()]))
  strips.forEach((t, s) => t.at.forEach((p, q) => { if (at[s][q] >= 0) flag.get(s).set(p, I.flags[s][at[s][q]]) }))
  for (const s of ids) { const P = patches[s]; P.flags = I.flags[s]; P.home = +(I.home * 100).toFixed(2); P.told = Uint8Array.from(P.at, (p) => { for (const m of flag.values()) { const f = m.get(p); if (f !== undefined) return f } return 0 }); keep(`s${s}-seam`, PATCH, [String(seed)], P) }
  lap('patches kept')
  break
}
