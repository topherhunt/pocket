// The roads between v19's villages (scripts/lib/road-plan.mjs; design/pocket/27-placing-content.md "Roads"): every village joined, on dry floor, no steeper than can be walked, clear of houses, trees and boulders, signposted at the forks, the ground split for them left as it was, and the bake on disk this rule on this ground.
//
//   node scripts/check-road-lines.mjs
import { ON, UNIT, decodeRoadGround } from '../src/content/road-ground.js'
import { HALF_WIDTH, RoadLines } from '../src/content/road-lines.js'
import { decodePlaced } from '../src/content/placed.js'
import { file, groundPacks, roadGround, roadsJson, sectorAt, settledOn, stonesOf } from './lib/content-placement.mjs'
import { SMEAR, stretch } from './lib/road-ground.mjs'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const packs = groundPacks(), { villages, roads: laid } = settledOn(packs), { roads, signs, lines } = laid
const points = roads.flatMap((r) => r.pts.flatMap((v, i) => (i % 3 ? [] : [{ x: v, y: r.pts[i + 1], z: r.pts[i + 2], r }]))), km = roads.reduce((s, r) => s + r.long, 0) / 1000

const FORD = 0.9, works = packs.flatMap(({ ground }, s) => ground.index.built.filter((k) => sectorAt((k.ax + k.bx) / 2, (k.az + k.bz) / 2) === s))
const built = (x, z) => works.some((k) => { const dx = k.bx - k.ax, dz = k.bz - k.az, f = Math.max(0, Math.min(1, ((x - k.ax) * dx + (z - k.az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - k.ax - f * dx, z - k.az - f * dz) < 6 })
const joined = new Map(), root = (n) => { while (joined.has(n)) n = joined.get(n); return n }
for (const { from, to } of roads) { const [a, b] = [root(from), root(to)]; if (a !== b) joined.set(a, b) }
check(new Set(villages.map((v) => root(v.id))).size === 1, 'every village can be reached from every other by road', `${km.toFixed(1)} km in ${roads.length} stretches`)
check(roads.every((r) => [[r.from, 0], [r.to, r.pts.length - 3]].every(([n, i]) => { const v = villages.find((o) => o.id === n); return !v || Math.hypot(r.pts[i] - v.plaza.x, r.pts[i + 2] - v.plaza.z) < v.plaza.r + 3 })), "a road to a village ends at its plaza")
const steps = roads.flatMap((r) => r.pts.flatMap((v, i) => (i < 3 || i % 3 ? [] : [{ r, flat: Math.hypot(v - r.pts[i - 3], r.pts[i + 2] - r.pts[i - 1]), up: Math.abs(r.pts[i + 1] - r.pts[i - 2]) }])))
check(steps.every((s) => s.flat < 3), 'its points are close together', `at most ${Math.max(...steps.map((s) => s.flat)).toFixed(2)} m apart`)
const steep = steps.filter((s) => s.up > 0.7 * Math.max(s.flat, 0.5))
check(steep.length < steps.length / 200, 'steep steps are few', `${steep.length} of ${steps.length} rise over 0.7 a metre, the worst ${Math.max(...steps.map((s) => s.up / Math.max(s.flat, 0.5))).toFixed(2)}`)
const bare = points.filter(({ x, y, z, r }) => { const g = packs[sectorAt(x, z)]?.ground; if (!g) return true; const { plan: p } = g, k = Math.round((z - g.z0) / p.res) * p.w + Math.round((x - g.x0) / p.res); return !built(x, z) && !(p.floor(k) && Math.abs(p.top[k] - y) < 2 && p.wet[k] < p.top[k] + FORD) })
check(bare.length === 0, `but for bridges, tunnels, ladders and arches it lies on room floor, under ${FORD} m of water at most`, `${bare.length} of ${points.length} points off it ${bare.slice(0, 3).map((p) => [p.x, p.y, p.z].map(Math.round)).join(' | ')}`)
const near = villages.flatMap((v) => v.buildings.map((b) => { const inside = Math.min(...points.filter((p) => Math.hypot(p.x - b.x, p.z - b.z) < 20).map((p) => { const dx = p.x - b.x, dz = p.z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw); return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - b.hx), Math.max(0, Math.abs(dx * s + dz * c) - b.hz)) })); return { d: inside, name: `${v.id} ${b.name}` } })).sort((a, b) => a.d - b.d)
check(near[0].d > 0.9, 'no building stands in a road', `nearest ${near[0].name}, ${near[0].d.toFixed(2)} m from a road's middle`)

const placed = [...(await decodePlaced(file('content.bin'))).values()], over = placed.flatMap((p) => [...p.trees, ...p.boulders]).filter((o) => lines.nearest(o.x, o.y, o.z, HALF_WIDTH + 0.5))
check(over.length === 0, 'no tree or boulder stands on a road', `${over.length}`)
const forks = new Map()
for (const r of roads) for (const [n, i] of [[r.from, 0], [r.to, r.pts.length - 3]]) if (typeof n === 'number') forks.set(n, { x: r.pts[i], z: r.pts[i + 2] })
check([...forks.values()].every((f) => signs.some((s) => Math.hypot(s.x - f.x, s.z - f.z) < 8)), 'every fork has a signpost', `${forks.size} forks, ${signs.length} posts`)
check(signs.every((s) => lines.nearest(s.x, s.y, s.z, HALF_WIDTH + 0.5) === null && s.to.length >= 2), 'each stands off the road and names a village down two ways or more')
check(signs.every((s) => s.to.every(({ angle }) => lines.nearest(s.x + 8 * Math.cos(angle), null, s.z + 8 * Math.sin(angle), 8) !== null)), 'and each of its boards points along a road')
const posts = villages.flatMap((v) => v.paths.map((p) => new RoadLines({ roads: [p], plazas: [] }))), under = signs.filter((s) => posts.some((l) => l.nearest(s.x, s.y, s.z, 0.8)))
check(under.length === 0, 'none stands on a path', `${under.length}`)

// The baked ground under roads and house paths, on every third tile that has some: the same surface, whole, its stones along the road and never smeared.
const stones = stonesOf({ villages, roads: laid }), baked = file('road-ground.bin'), { stamps, tiles: paved } = decodeRoadGround(baked)
const sum = { tiles: 0, wrong: 0, worn: 0, flat: 0, smeared: 0, straight: 0, astray: 0 }
/** The area of triangles `idx`, the volume under them and the length of their open edges, corners matched by place: moved surface or a gap changes one of them. */
function measure(idx, at) {
  const edges = new Map(); let area = 0, under = 0, open = 0
  for (let k = 0; k < idx.length; k += 3) {
    const P = [at(idx[k]), at(idx[k + 1]), at(idx[k + 2])], [a, b, c] = P, u = b.map((v, q) => v - a[q]), v = c.map((o, q) => o - a[q]), ny = u[2] * v[0] - u[0] * v[2]
    area += Math.hypot(u[1] * v[2] - u[2] * v[1], ny, u[0] * v[1] - u[1] * v[0]) / 2; under += (ny / 2) * ((a[1] + b[1] + c[1]) / 3)
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const key = [p.join(), q.join()].sort().join(' '), e = edges.get(key); if (e) e.n++; else edges.set(key, { n: 1, long: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }) }
  }
  for (const { n, long } of edges.values()) if (n % 2) open += long
  return [area, under, open]
}
let nth = 0
packs.forEach(({ name }) => {
  const land = file(`${name}/land.bin`)
  for (const t of JSON.parse(Buffer.from(file(`${name}/index.json`)).toString()).tiles) {
    const has = paved.get(name)?.get(t.at)
    if (!has || nth++ % 3) continue
    sum.tiles++
    const out = has.lay(t, land), w = t.s * 1.25, tall = Math.max(t.y1 - t.y0, 1e-3)
    const places = (buffer, at, nv) => { const raw = new Uint16Array(buffer, at, nv * 4); return (v) => [(raw[v * 4] / 65535) * w, (raw[v * 4 + 1] / 65535) * tall, (raw[v * 4 + 2] / 65535) * w] }
    const now = places(out.land, out.at, out.nv), idx = new Uint16Array(out.land, out.at + out.nv * 20, out.ni).subarray(out.is[1], out.is[2])
    const A = measure(new Uint16Array(land, t.at + t.nv * 20, t.ni).subarray(t.is[1], t.is[2]), places(land, t.at, t.nv)), B = measure(idx, now)
    if (A.some((a, k) => Math.abs(a - B[k]) > 1e-3 * Math.max(1, Math.abs(a)))) sum.wrong++
    for (let k = 0; k < idx.length; k += 3) {
      const v = [...idx.subarray(k, k + 3)], to = v.map((i) => [0, 1, 2, 3].map((q) => out.road[i * ON + q] / UNIT[q])), P = v.map(now)
      if (to.some((c) => c[3] > 250)) continue
      const e = [P[1][0] - P[0][0], P[1][2] - P[0][2]], f = [P[2][0] - P[0][0], P[2][2] - P[0][2]], det = e[0] * f[1] - e[1] * f[0], long = Math.max(...P.map((p, q) => Math.hypot(...p.map((c, z) => c - P[(q + 1) % 3][z]))))
      if (Math.abs(det) / long < 0.25) continue // a sliver, whose stones' rounding would swamp its stretch
      sum.worn++
      const plan = stretch(P.map((p) => [p[0], 0, p[2]]), to), slack = 1.15
      if (stretch(P, to) > SMEAR * slack) { sum.flat++; if (plan > slack) sum.smeared++ }
      const [x, y, z] = [0, 1, 2].map((q) => (P[0][q] + P[1][q] + P[2][q]) / 3), on = stones.nearest(t.x - t.s / 8 + x, t.y0 + y, t.z - t.s / 8 + z, HALF_WIDTH)
      if (!on || on.road < 0) continue
      const { pts } = stones.roads[on.road], way = [pts[on.i * 3 + 3] - pts[on.i * 3], pts[on.i * 3 + 5] - pts[on.i * 3 + 2]], a = to[1][0] - to[0][0], b = to[2][0] - to[0][0], run = [(a * f[1] - b * e[1]) / det, (b * e[0] - a * f[0]) / det]
      if (Math.abs(run[0] * way[0] + run[1] * way[1]) > Math.cos(Math.PI / 6) * Math.hypot(...run) * Math.hypot(...way)) sum.straight++; else sum.astray++
    }
  }
})
check(sum.tiles > 300 && sum.wrong === 0, 'the ground baked for the stones is the same surface, with no gap', `${sum.tiles} tiles, ${sum.wrong} changed`)
check(sum.straight > 0.95 * (sum.straight + sum.astray), 'the stones run the way their road does', `${((100 * sum.straight) / (sum.straight + sum.astray)).toFixed(1)}% within 30 degrees`)
check(sum.smeared < sum.worn / 1000, `none is stretched over ${SMEAR} times, but those laid flat on a slope`, `${sum.smeared} of ${sum.worn}; ${((100 * sum.flat) / sum.worn).toFixed(2)}% flat on a steep one`)
check(packs.every((p) => stamps[p.name] === p.stamp) && Buffer.from(baked).equals(Buffer.from(roadGround({ packs, villages, roads: laid }).bytes)), 'road-ground.bin on disk is this rule on this ground: node scripts/bake-content.mjs')
check(Buffer.from(file('roads.json')).toString() === roadsJson({ packs, roads: laid }), 'roads.json on disk is this rule on this ground: node scripts/bake-content.mjs')
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
