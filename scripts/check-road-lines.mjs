// The roads between v19's villages (scripts/lib/road-plan.mjs; design/pocket/27-placing-content.md "Roads"): every village joined, on dry floor, no steeper than can be walked, clear of houses, trees and boulders, signposted at the forks, the ground split for them left as it was, and the bake on disk this rule on this ground.
//
//   node scripts/check-road-lines.mjs
import { EDGE, pave } from '../src/content/road-mesh.js'
import { HALF_WIDTH, PATH_HALF, RoadLines } from '../src/content/road-lines.js'
import { decodePlaced } from '../src/content/placed.js'
import { file, groundPacks, roadsJson, sectorAt, settledOn } from './lib/content-placement.mjs'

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

// The split ground under roads and house paths, on every fifth tile that has some: the same surface, whole, with no long edge beside a road.
const stones = new RoadLines({ roads: [...roads, ...villages.flatMap((v) => v.paths.map((p) => ({ ...p, half: PATH_HALF })))], plazas: laid.plazas })
let tiles = 0, wrong = 0, long = 0, ms = 0, most = 0, more = 0, before = 0
packs.forEach((_, s) => {
  const land = file(`s${s}/land.bin`), index = JSON.parse(Buffer.from(file(`s${s}/index.json`)).toString())
  for (const [i, t] of index.tiles.entries()) {
    if (i % 5) continue
    const from = performance.now(), out = pave(stones, t, land), took = performance.now() - from
    if (!out) continue
    tiles++; ms += took; most = Math.max(most, took); more += out.more / 3; before += (t.is[2] - t.is[1]) / 3
    const w = t.s * 1.25, tall = Math.max(t.y1 - t.y0, 1e-3), raw = new Uint16Array(land, t.at, t.nv * 4), ri = new Uint16Array(land, t.at + t.nv * 20, t.ni)
    const was = (v) => [(raw[v * 4] / 65535) * w, (raw[v * 4 + 1] / 65535) * tall, (raw[v * 4 + 2] / 65535) * w], now = (v) => [out.pos[v * 3] * w, out.pos[v * 3 + 1] * tall, out.pos[v * 3 + 2] * w]
    /** Its area, volume under it and the length of its open edges: moved surface or a gap changes one of them. */
    const measure = (idx, at) => {
      const edges = new Map(); let area = 0, under = 0
      for (let k = 0; k < idx.length; k += 3) {
        const [a, b, c] = [at(idx[k]), at(idx[k + 1]), at(idx[k + 2])], u = b.map((v, q) => v - a[q]), v = c.map((o, q) => o - a[q]), ny = u[2] * v[0] - u[0] * v[2]
        area += Math.hypot(u[1] * v[2] - u[2] * v[1], ny, u[0] * v[1] - u[1] * v[0]) / 2; under += (ny / 2) * ((a[1] + b[1] + c[1]) / 3)
        for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const [m, n] = [idx[k + p], idx[k + q]].sort((g, h) => g - h), key = `${m},${n}`; edges.set(key, (edges.get(key) ?? 0) + 1) }
      }
      let open = 0
      for (const [key, n] of edges) if (n % 2) { const [p, q] = key.split(',').map((o) => at(+o)); open += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }
      return { area, under, open, edges }
    }
    const A = measure(ri.subarray(t.is[1], t.is[2]), was), B = measure(out.idx.subarray(t.is[1], t.is[2] + out.more), now), same = (a, b) => Math.abs(a - b) <= 1e-3 * Math.max(1, Math.abs(a))
    if (!same(A.area, B.area) || !same(A.under, B.under) || !same(A.open, B.open)) wrong++
    for (const key of B.edges.keys()) { const [p, q] = key.split(',').map((o) => now(+o)), m = p.map((v, k) => (v + q[k]) / 2), on = stones.nearest(t.x - t.s / 8 + m[0], t.y0 + m[1], t.z - t.s / 8 + m[2], HALF_WIDTH); if (on && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * on.finer > EDGE[t.l] * 1.01) long++ }
  }
})
check(tiles > 50 && wrong === 0, 'splitting the ground beside a road leaves the surface as it was, with no gap', `${tiles} tiles, ${wrong} changed; ${(100 * more / before).toFixed(0)}% more triangles in them, ${(ms / tiles).toFixed(1)} ms a tile, at most ${most.toFixed(0)}`)
check(long === 0, 'and no edge on a road is too long to follow it', `${long}`)
check(Buffer.from(file('roads.json')).toString() === roadsJson({ packs, roads: laid }), 'the bake on disk is this rule on this ground: node scripts/bake-content.mjs')
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
