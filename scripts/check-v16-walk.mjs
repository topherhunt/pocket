// The v16 walk gate, on the ground as built: nothing traps a walker, no more than ISLE of ground lies cut off in one piece, everything built stands on main ground and is needed, no ladder stands in water, no face stands in the slope band, no ledge stands in a forbidden band past a transition, the ground walks as the plan's graph says, each sector holds about six slides, and the sectors hold their biomes, desert and swamp compact. node scripts/check-v16-walk.mjs [seed = 1] [--res 1] [--strict] [--slabs] [--cache file] [--why] [--at x,z[,half]]... [--heights]
// It reads the built ground (scripts/v16-ground.mjs), joins what the plan built, and floods; nothing repairs the ground after the plan. Method and thresholds: design/pocket/14-terrain-v9.md, "The walk gate"; what v11 lets stand in the band and its clear graph: 16-terrain-v11.md.
import { readFileSync } from 'node:fs'
import { makePlan, makeColumn, ISLE } from '../src/v16/plan.js'
import { makeField } from '../src/v16/field.js'
import { boreAt } from '../src/v16/column.js'
import { BIOMES, SECTORS, makeWorld } from '../src/v16/world.js'
import { makeGround, planLinks, isPlace, EXT, LAYERS } from './v16-ground.mjs'
import { planLadder, cutDepth, drawn } from './v16-ladder.mjs'
import { graphOf, builtOf, tell } from './v16-graph.mjs'

const args = process.argv.slice(2), opt = (name, d) => { const i = args.indexOf(`--${name}`); return i < 0 ? d : Number(args[i + 1]) }
const seed = Number(args[0] && !args[0].startsWith('--') ? args[0] : 1), RES = opt('res', 1), strict = args.includes('--strict'), why = args.includes('--why')
const world = makeWorld(seed), t0 = Date.now(), layer = args.includes('--slabs') ? 'slabs' : 'joined', plan = makePlan(seed, { layer, world, dents: new Float32Array(readFileSync(`public/world-v16/${layer}/dents.bin`).buffer.slice(0)) }) // the bake's ledge dents (scripts/v16-ledges.mjs)
const G = makeGround(plan, RES, args.includes('--cache') ? args[args.indexOf('--cache') + 1] : null), { N, H, FLAG, biome } = G
console.log(`floors at ${RES} m: ${((Date.now() - t0) / 1000).toFixed(0)} s`)
const { built, faults } = planLinks(G, plan, true)
// With arches and tunnels in the field: an arch must carry a deck the whole way over, a tunnel must be open along its whole line.
const O = [0, 0, 0, 0]
for (const a of plan.arches) {
  const len = Math.hypot(a.bx - a.ax, a.bz - a.az), F = makeField(plan, { x0: Math.floor(Math.min(a.ax, a.bx)) - 6, z0: Math.floor(Math.min(a.az, a.bz)) - 6, nx: Math.ceil(Math.abs(a.bx - a.ax)) + 13, nz: Math.ceil(Math.abs(a.bz - a.az)) + 13, res: 1 })
  let gaps = 0
  for (let t = 0; t <= len; t += 1) {
    const x = a.ax + ((a.bx - a.ax) * t) / len, z = a.az + ((a.bz - a.az) * t) / len, y = a.ay + ((a.by - a.ay) * t) / len
    let deck = false
    for (let dy = -1; dy <= 0.07 * len + 1 && !deck; dy += 0.25) deck = F.field(x, y + dy, z) < 0 && F.field(x, y + dy + 0.5, z) > 0 && F.field(x, y + dy + 1.9, z) > 0
    if (!deck) gaps++
  }
  if (gaps) faults.push(`arch at ${((a.ax + a.bx) / 2).toFixed(0)}, ${((a.az + a.bz) / 2).toFixed(0)}: no deck along ${gaps} m of ${len.toFixed(0)}`)
}
for (const t of plan.tunnels) {
  const x0 = Math.floor(Math.min(t.ax, t.bx)) - 14, z0 = Math.floor(Math.min(t.az, t.bz)) - 14, F = makeField(plan, { x0, z0, nx: Math.ceil(Math.abs(t.bx - t.ax)) + 29, nz: Math.ceil(Math.abs(t.bz - t.az)) + 29, res: 1 })
  let shut = 0, tight = 0
  for (let s = -2; s <= t.len + 2; s += 0.5) {
    const q = Math.min(1, Math.max(0, s / t.len))
    boreAt(t, q, O)
    const x = t.ax + t.dx * s - t.dz * O[0], z = t.az + t.dz * s + t.dx * O[0], y = t.ay + (t.by - t.ay) * q + O[1] + 0.45 * Math.max(0, -s, s - t.len)
    const open = (l, h) => F.field(x - t.dz * l, y + h, z + t.dx * l) > 0
    if (!open(0, 0.9) || !open(0, 1.8)) shut++
    else if (s >= 0 && s <= t.len && !(open(-1, 0.6) && open(1, 0.6) && open(-1, 2) && open(1, 2))) tight++
  }
  if (shut) faults.push(`tunnel at ${((t.ax + t.bx) / 2).toFixed(0)}, ${((t.az + t.bz) / 2).toFixed(0)}: shut along ${(shut / 2).toFixed(1)} m of ${t.len.toFixed(0)}`)
  // Nothing marks a tunnel as a way but its own clear bore (16-terrain-v11.md, The graph).
  if (tight) faults.push(`tunnel at ${((t.ax + t.bx) / 2).toFixed(0)}, ${((t.az + t.bz) / 2).toFixed(0)}: under 2 m wide or 2 m tall along ${(tight / 2).toFixed(1)} m of ${t.len.toFixed(0)}`)
}

const { state } = G.classify()
console.log(`floods: ${((Date.now() - t0) / 1000).toFixed(0)} s; ${plan.ladders.filter((L) => L.off).length} plan ladders off for want of ground`)

// Tallies, in square metres of standable ground.
const cell = RES * RES, by = BIOMES.map((B) => ({ name: B.name, stand: 0, main: 0, oneway: 0, trap: 0, apart: 0 }))
for (let id = 0; id < FLAG.length; id++) {
  if (FLAG[id] !== 1) continue
  const B = by[biome[Math.floor(id / LAYERS)]]
  B.stand += cell; B[['', 'main', 'oneway', 'trap', 'apart'][state[id]]] += cell
}
const patches = G.patches(state)
const tot = by.reduce((s, B) => ({ stand: s.stand + B.stand, main: s.main + B.main, oneway: s.oneway + B.oneway, trap: s.trap + B.trap, apart: s.apart + B.apart }), { stand: 0, main: 0, oneway: 0, trap: 0, apart: 0 })
const pct = (a, b) => `${((100 * a) / b).toFixed(2)}%`
console.log(`\nseed ${seed}: ${(tot.stand / 1e4).toFixed(1)} ha of standable ground; main ${pct(tot.main, tot.stand)}, one-way ${pct(tot.oneway, tot.stand)}, trap ${pct(tot.trap, tot.stand)}, apart ${pct(tot.apart, tot.stand)}`)
for (const B of by) console.log(`  ${B.name.padEnd(7)} ${(B.stand / 1e4).toFixed(1).padStart(6)} ha  main ${pct(B.main, B.stand).padStart(7)}  one-way ${String(Math.round(B.oneway)).padStart(6)} m2  trap ${String(Math.round(B.trap)).padStart(6)} m2  apart ${String(Math.round(B.apart)).padStart(6)} m2`)
// A place is a patch a walker would take for somewhere to be; the rest are slivers: edges, creases and ledges, small and under 3 m wide.
const KIND = ['', '', 'one-way', 'trap', 'apart'], sum = (l) => Math.round(l.reduce((s, p) => s + p.area, 0)), places = {}
for (const kind of [3, 4, 2]) {
  const list = patches.filter((p) => p.kind === kind), big = list.filter(isPlace)
  places[kind] = big
  console.log(`\n${KIND[kind]}: ${big.length} places (${sum(big)} m2), ${list.length - big.length} slivers (${sum(list) - sum(big)} m2); places by biome: ${BIOMES.map((B, b) => `${B.name} ${big.filter((p) => p.biome === b).length}`).join(', ')}`)
  for (const p of big.slice(0, 12)) console.log(`  ${String(Math.round(p.area)).padStart(6)} m2  ${BIOMES[p.biome].name.padEnd(7)} at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)}`)
}
// A place cut off is an isle: allowed up to ISLE of ground in one piece.
const isles = [...places[4], ...places[2]].sort((a, b) => b.area - a.area), tooBig = isles.filter((p) => p.area > ISLE)
console.log(`\nisles (places cut off): ${isles.length}, ${(sum(isles) / 1e4).toFixed(1)} ha in all, the largest ${isles.length ? Math.round(isles[0].area) : 0} m2; ${tooBig.length} over ${ISLE} m2`)
// No ladder stands in water.
for (const L of plan.ladders) if (!L.off && L.y0 < G.waterAt(L.x - L.nx * 0.7, L.z - L.nz * 0.7)) faults.push(`ladder at ${L.x.toFixed(0)}, ${L.z.toFixed(0)}: its foot stands in water`)
// A ladder leans on its ledge and never passes through the rock.
for (const L of plan.ladders.filter((L) => !L.off).map((L) => planLadder(plan, L))) { const d = cutDepth(plan, L); if (d < -0.15) faults.push(`ladder at ${L.a[0].toFixed(0)}, ${L.a[2].toFixed(0)}: cuts ${(-d).toFixed(2)} m into the ground`) }
// The slope band (16-terrain-v11.md, The slope band), over the dry land's top floors, each lattice square two triangles. A square wholly between 25 and 45 degrees is in the band unless it lies on a slide, or stands at 30 degrees or under within EDGE of a tread and of a face over 45 (a floor's edge at a drop or a wall), or at 40 or over within EDGE of a face over 45 (a wall's foot). It is a face when the square up or down its fall line is in the band too: a lone one is the crease where a floor meets a riser, which a 1 m square averages into the band. Faces may take FACE of the surface at most and none may pass PATCH; the margins either side (18 to 25, 45 to 50) may take SOFT. No part of a slide stands over 45, but for the metre inside its edge, which its sides round off.
const FACE = 0.01, SOFT = 0.12, PATCH = 12, EDGE = 3, steepOn = plan.slides.map(() => 0)
{
  const T = [18, 25, 30, 40, 45, 50].map((d) => Math.tan((d * Math.PI) / 180)), band = (v) => { let q = 0; while (q < 6 && v > T[q]) q++; return q }
  // kind: 1 a tread, 2 a floor's edge (25 to 30), 3 between, 4 a wall's foot (40 to 45), 5 over 45, 6 mixed.
  const top = (i, j) => H[(j * N + i) * LAYERS], tally = BIOMES.map(() => new Float64Array(7)), kind = new Uint8Array(N * N), inBand = new Uint8Array(N * N), down = new Int32Array(N * N), faces = new Float64Array(BIOMES.length), land = new Float64Array(BIOMES.length), let_ = [0, 0, 0]
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const g = j * N + i, a = top(i, j), c = top(i + 1, j), d = top(i, j + 1), e = top(i + 1, j + 1), t = tally[biome[g]]
    if (!t || !(a > 0.2 && c > 0.2 && d > 0.2 && e > 0.2) || a < G.waterOf(g)) continue
    const s1 = Math.hypot(c - a, d - a) / RES, s2 = Math.hypot(e - d, e - c) / RES, q1 = band(s1), q2 = band(s2), lo = Math.min(q1, q2), hi = Math.max(q1, q2)
    t[q1] += 0.5 * Math.sqrt(1 + s1 * s1); t[q2] += 0.5 * Math.sqrt(1 + s2 * s2)
    land[biome[g]]++
    kind[g] = hi <= 1 ? 1 : lo >= 5 ? 5 : lo < 2 || hi > 4 ? 6 : hi === 2 ? 2 : lo === 4 ? 4 : 3
    if (hi >= 5) { const s = plan.slideAt((i + 0.5) * RES - EXT, (j + 0.5) * RES - EXT, 1); if (s >= 0) steepOn[s] += RES * RES }
    if (kind[g] < 2 || kind[g] > 4) continue
    const gx = c - a + e - d, gz = d - a + e - c, m = 1.2 / Math.hypot(gx, gz)
    down[g] = Math.round(gx * m) + Math.round(gz * m) * N
  }
  const R = Math.round(EDGE / RES), near = (g, k) => { for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) if (kind[g + dj * N + di] === k) return true; return false }
  for (let g = 0; g < N * N; g++) {
    const k = kind[g]
    if (k < 2 || k > 4) continue
    if (plan.slideAt(((g % N) + 0.5) * RES - EXT, (Math.floor(g / N) + 0.5) * RES - EXT) >= 0) let_[2]++
    else if (k === 2 && near(g, 1) && near(g, 5)) let_[0]++
    else if (k === 4 && near(g, 5)) let_[1]++
    else inBand[g] = 1
  }
  for (let g = 0; g < N * N; g++) if (inBand[g] && (inBand[g + down[g]] || inBand[g - down[g]])) inBand[g] = 2
  const all = new Float64Array(7)
  for (const t of tally) for (let q = 0; q < 7; q++) all[q] += t[q]
  const share = (t) => { const S = t.reduce((m, v) => m + v, 0); return Array.from(t, (v) => v / Math.max(S, 1)) }, show = (t) => share(t).map((v) => `${(100 * v).toFixed(1).padStart(5)}%`).join(' ')
  console.log(`\nslope of the surface   0-18  18-25  25-30  30-40  40-45  45-50    50+\n  ${'all'.padEnd(18)} ${show(all)}`)
  BIOMES.forEach((B, b) => console.log(`  ${B.name.padEnd(18)} ${show(tally[b])}`))
  const big = [], sizes = []
  for (let g0 = 0; g0 < N * N; g0++) {
    if (inBand[g0] !== 2) continue
    const q = [g0]; inBand[g0] = 3
    for (let k = 0; k < q.length; k++) for (const o of [q[k] - 1, q[k] + 1, q[k] - N, q[k] + N, q[k] - N - 1, q[k] - N + 1, q[k] + N - 1, q[k] + N + 1]) if (inBand[o] === 2) { inBand[o] = 3; q.push(o) }
    const area = q.length * RES * RES
    faces[biome[g0]] += area; sizes.push(area)
    if (area > PATCH) big.push({ area, x: (g0 % N) * RES - EXT, z: Math.floor(g0 / N) * RES - EXT, biome: biome[g0] })
  }
  big.sort((a, b) => b.area - a.area)
  const sum = (t) => t.reduce((m, v) => m + v, 0), dry = Math.max(sum(land) * RES * RES, 1), faced = sum(faces) / dry, pc = (n) => `${((100 * n * RES * RES) / dry).toFixed(2)}%`
  console.log(`  faces in the band: ${(100 * faced).toFixed(2)}% of the land in ${sizes.length} faces (${BIOMES.map((B, b) => `${B.name} ${(100 * faces[b] / Math.max(land[b] * RES * RES, 1)).toFixed(2)}%`).join(', ')}); ${sizes.filter((v) => v > 6).length} over 6 m2, ${big.length} over ${PATCH} m2, the largest ${sizes.length ? Math.max(...sizes) : 0} m2`)
  console.log(`  let stand in the band: floors' edges ${pc(let_[0])} of the land, walls' feet ${pc(let_[1])}, slides ${pc(let_[2])}`)
  if (why) for (const p of big.slice(0, 12)) console.log(`    ${String(p.area).padStart(5)} m2  ${BIOMES[p.biome].name.padEnd(7)} at ${p.x}, ${p.z}`)
  const A = share(all)
  if (faced > FACE) faults.push(`faces between 25 and 45 degrees take ${(100 * faced).toFixed(2)}% of the land (at most ${100 * FACE}%)`)
  if (A[1] + A[5] > SOFT) faults.push(`${(100 * (A[1] + A[5])).toFixed(1)}% of the surface stands at 18 to 25 or 45 to 50 degrees (at most ${100 * SOFT}%)`)
  if (big.length) faults.push(`${big.length} faces of over ${PATCH} m2 stand between 25 and 45 degrees, the largest ${big[0].area} m2 at ${big[0].x}, ${big[0].z} (${BIOMES.map((B, b) => `${B.name} ${big.filter((f) => f.biome === b).length}`).join(', ')})`)
}
// Ledge heights (00-requirements.md, Drops): a ledge between two standable top floors is climbed (up to 1 m), dropped (1.8 to 2.5 m) or a wall (4 m and over). A run in a band between (1 to 1.8 m, 2.5 to 4 m) may only be a transition, at most RUN m long: crossings of one band within 2 m of each other are one run.
{
  const STEEP = 0.5, RUN = 5, GRAY = [[1, 1.8], [2.5, 4]], mark = GRAY.map(() => new Uint8Array(N * N)), top = (g) => H[g * LAYERS], ok = (g) => FLAG[g * LAYERS] === 1
  let crossings = 0, gray = 0
  for (const [di, dj] of [[1, 0], [0, 1]]) for (let a = 0; a < N; a++) {
    let run = -1, sign = 0
    for (let b = 0; b < N - 1; b++) {
      const g = di ? a * N + b : b * N + a, h = di ? g + 1 : g + N, d = top(h) - top(g), sg = !Number.isFinite(d) || Math.abs(d) <= STEEP ? 0 : Math.sign(d)
      if (sg !== 0 && sg === sign) continue
      if (sign !== 0 && run >= 0 && ok(run) && ok(g) && top(g) > G.waterOf(g) && top(run) > G.waterOf(run)) {
        const rise = Math.abs(top(g) - top(run)), k = GRAY.findIndex(([lo, hi]) => rise >= lo && rise < hi)
        if (rise > 0.3) crossings++
        if (k >= 0) { mark[k][g] = 1; gray++ }
      }
      sign = sg; run = sg ? g : -1
    }
  }
  const runs = [], R2 = Math.ceil(2 / RES)
  for (let k = 0; k < GRAY.length; k++) for (let g0 = 0; g0 < N * N; g0++) {
    if (mark[k][g0] !== 1) continue
    const q = [g0]; mark[k][g0] = 2
    let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1
    for (let n = 0; n < q.length; n++) {
      const g = q[n], i = g % N, j = Math.floor(g / N)
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j)
      for (let dj = -R2; dj <= R2; dj++) for (let di = -R2; di <= R2; di++) { const o = g + dj * N + di; if (o >= 0 && o < N * N && mark[k][o] === 1) { mark[k][o] = 2; q.push(o) } }
    }
    const len = Math.hypot(i1 - i0 + 1, j1 - j0 + 1) * RES
    if (len > RUN) runs.push({ len, k, x: ((i0 + i1) / 2) * RES - EXT, z: ((j0 + j1) / 2) * RES - EXT })
  }
  runs.sort((a, b) => b.len - a.len)
  const km = (n) => (n * RES / 1000 / 1.27).toFixed(1)
  console.log(`\nledges over 0.3 m between standable floors: ~${km(crossings)} km, in the forbidden bands ~${km(gray)} km (${((100 * gray) / Math.max(crossings, 1)).toFixed(1)}%); ${runs.length} runs over ${RUN} m (1 to 1.8 m: ${runs.filter((r) => !r.k).length}, 2.5 to 4 m: ${runs.filter((r) => r.k).length}), ${(runs.reduce((m, r) => m + r.len, 0) / 1000).toFixed(1)} km in all`)
  if (why) for (const r of runs.slice(0, 12)) console.log(`    ${r.len.toFixed(0).padStart(4)} m  ${GRAY[r.k].join(' to ')} m  at ${r.x.toFixed(0)}, ${r.z.toFixed(0)}`)
  if (runs.length) faults.push(`${runs.length} ledges stand in a forbidden band over more than ${RUN} m, the longest ${runs[0].len.toFixed(0)} m (${GRAY[runs[0].k].join(' to ')} m) at ${runs[0].x.toFixed(0)}, ${runs[0].z.toFixed(0)}`)
}
// One-way slopes: SLIDES per sector, give or take 2.
{
  const SLIDES = 6, per = new Array(SECTORS).fill(0)
  for (const D of plan.slides) { const s = plan.world.sectorAt(D.line[0], D.line[1]); if (s >= 0) per[s]++ }
  console.log(`slides per sector: ${per.join(', ')}`)
  per.forEach((n, s) => { if (Math.abs(n - SLIDES) > 2) faults.push(`sector ${s}: ${n} slides (${SLIDES} give or take 2)`) })
}
// A rope deck hangs.
for (const b of plan.bridges) if (b.kind === 'rope' && !(b.sag >= 0.05 * Math.hypot(b.bx - b.ax, b.bz - b.az))) faults.push(`rope bridge at ${((b.ax + b.bx) / 2).toFixed(0)}, ${((b.az + b.bz) / 2).toFixed(0)}: no sag`)
// A deck low over swamp water stands on ground clear of the water at both ends, and lies 0.2 to 1 m over it: the water as drawn, the higher of the two ends' rooms.
{
  const C = makeColumn(), low = [...plan.bridges.filter((b) => b.low).map((b) => ({ ...b, ga: (plan.column(b.ax, b.az, C), C.f[0]), gb: (plan.column(b.bx, b.bz, C), C.f[0]) }))]
  let long = 0
  for (const b of low) {
    b.water = Math.max(b.water, G.waterAt(b.ax, b.az), G.waterAt(b.bx, b.bz))
    const at = `${b.kind} at ${((b.ax + b.bx) / 2).toFixed(0)}, ${((b.az + b.bz) / 2).toFixed(0)}`
    if (Math.hypot(b.bx - b.ax, b.bz - b.az) > 6) long++
    if (Math.min(b.ga, b.gb) < b.water) faults.push(`${at}: an end stands ${(b.water - Math.min(b.ga, b.gb)).toFixed(2)} m under the water`)
    else if (Math.min(b.ay, b.by) < b.water + 0.2 || Math.max(b.ay, b.by) > b.water + 1) faults.push(`${at}: its deck lies ${(Math.min(b.ay, b.by) - b.water).toFixed(2)} to ${(Math.max(b.ay, b.by) - b.water).toFixed(2)} m over the water`)
  }
  console.log(`decks low over swamp water: ${low.length}, ${long} over 6 m (jointed)`)
}
// What each built link saves: the walk round it (the longer way of the two), with every other link in place.
const LIMIT = 200, round = { 30: 0, 60: 0, 120: 0, 200: 0, more: 0 }, needless = []
for (const b of built) {
  if (b.a < 0 || b.b < 0) continue
  const d = Math.max(G.detour(b.a, b.b, LIMIT), G.detour(b.b, b.a, LIMIT))
  round[d <= 30 ? 30 : d <= 60 ? 60 : d <= 120 ? 120 : d <= LIMIT ? 200 : 'more']++
  if (d <= 30) needless.push(`${b.what} at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}: the walk round is ${d.toFixed(0)} m`)
}
console.log(`walk round each built link: up to 30 m ${round[30]}, 60 m ${round[60]}, 120 m ${round[120]}, ${LIMIT} m ${round[200]}, longer or none ${round.more}`)
for (const f of needless.slice(0, 12)) console.log(`  ${f}`)
// Sectors and biomes, off the world's atlas: every biome holds a tenth of every sector in one piece, none more than a fifth of the island.
{
  const A = plan.world.atlas, n = A.n, of = new Float64Array(SECTORS * 6), big = new Float64Array(SECTORS * 6), seen = new Uint8Array(n * n)
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || A.D[s] <= 0 || A.sector[s] < 0) continue
    const k = A.sector[s] * 6 + A.biome[s], q = [s]; seen[s] = 1
    for (let i = 0; i < q.length; i++) for (const o of [q[i] - 1, q[i] + 1, q[i] - n, q[i] + n]) if (o >= 0 && o < n * n && !seen[o] && A.D[o] > 0 && A.sector[o] === A.sector[s] && A.biome[o] === A.biome[s]) { seen[o] = 1; q.push(o) }
    of[k] += q.length; big[k] = Math.max(big[k], q.length)
  }
  const land = of.reduce((s, v) => s + v, 0)
  let least = 1, split = 1
  for (let s = 0; s < SECTORS; s++) { let t = 0; for (let b = 0; b < 6; b++) t += of[s * 6 + b]; for (let b = 0; b < 6; b++) { least = Math.min(least, of[s * 6 + b] / t); split = Math.min(split, big[s * 6 + b] / Math.max(1, of[s * 6 + b])); if (of[s * 6 + b] < 0.1 * t) faults.push(`sector ${s}: ${BIOMES[b].name} holds ${((100 * of[s * 6 + b]) / t).toFixed(1)}%`); if (big[s * 6 + b] < 0.97 * of[s * 6 + b]) faults.push(`sector ${s}: ${BIOMES[b].name} lies in pieces, the largest ${((100 * big[s * 6 + b]) / of[s * 6 + b]).toFixed(0)}% of it`) } }
  const whole = BIOMES.map((B, b) => { let t = 0; for (let s = 0; s < SECTORS; s++) t += of[s * 6 + b]; if (t > 0.2 * land) faults.push(`${B.name} holds ${((100 * t) / land).toFixed(1)}% of the island`); if ((B.name === 'desert' || B.name === 'swamp') && Math.abs(t / land - 1 / 6) > 0.025) faults.push(`${B.name} holds ${((100 * t) / land).toFixed(1)}% of the island (an even share, give or take 2.5 points)`); return `${B.name} ${((100 * t) / land).toFixed(1)}%` })
  // Desert and swamp lie in compact pieces (4 pi A / P^2 of each piece in a sector, weighted by area, at least COMPACT).
  const COMPACT = 0.25, done = new Uint8Array(n * n)
  for (const name of ['desert', 'swamp']) {
    const b = BIOMES.findIndex((B) => B.name === name)
    let wa = 0, wc = 0
    for (let k0 = 0; k0 < n * n; k0++) {
      if (done[k0] || A.biome[k0] !== b || A.D[k0] <= 0 || A.sector[k0] < 0) continue
      const q = [k0]; done[k0] = 1
      let P = 0
      for (let h = 0; h < q.length; h++) for (const o of [q[h] % n ? q[h] - 1 : -1, (q[h] + 1) % n ? q[h] + 1 : -1, q[h] - n, q[h] + n]) { if (o >= 0 && o < n * n && A.biome[o] === b && A.D[o] > 0 && A.sector[o] === A.sector[k0]) { if (!done[o]) { done[o] = 1; q.push(o) } } else P++ }
      if (q.length >= 200) { wa += q.length; wc += (4 * Math.PI * q.length * q.length) / (P * P) }
    }
    console.log(`  ${name}: compactness ${(wc / Math.max(wa, 1)).toFixed(3)} (area-weighted, pieces of 200 cells or more)`)
    if (wc / Math.max(wa, 1) < COMPACT) faults.push(`${name} lies in pieces of compactness ${(wc / Math.max(wa, 1)).toFixed(3)} (at least ${COMPACT})`)
  }
  console.log(`biomes: ${whole.join(', ')}; the least share of a sector ${(100 * least).toFixed(1)}%, the least of a biome in its largest piece ${(100 * split).toFixed(0)}%`)
}
const off = built.filter((b) => b.a >= 0 && b.b >= 0 && !(state[b.a] === 1 && state[b.b] === 1))
for (const b of off) faults.push(`${b.what} at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}: an end stands on ground outside main`)
// Every way on the overlay's graph stands clear 2 m wide and 2 m tall (16-terrain-v11.md, The graph): what cannot be drawn so is a fault.
{
  const T = tell(graphOf(plan, G, state, builtOf(plan, (L) => drawn(planLadder(plan, L)))).report)
  console.log(`\n${T.lines.join('\n')}\nslides: ${plan.slides.length}, ${plan.slides.filter((s, q) => !steepOn[q]).length} with no part over 45 degrees`)
  faults.push(...T.faults, ...plan.slides.flatMap((D, q) => (steepOn[q] ? [`slide at ${D.line[0].toFixed(0)}, ${D.line[1].toFixed(0)}: ${steepOn[q]} m2 of it stands over 45 degrees`] : [])))
}
const tally = built.reduce((m, b) => { m[b.what] = (m[b.what] ?? 0) + 1; return m }, {})
console.log(`\nbuilt: ${Object.entries(tally).map(([k, v]) => `${v} ${k}`).join(', ')}; ${faults.length} faults`)
for (const f of faults.slice(0, 200)) console.log(`  ${f}`)
// No two hitboxes may touch (two that pass more than 8 m over one another do not, nor a ladder on solid rock inside a tunnel's rectangle).
let touching = 0
const B = plan.boxes, sep = (P, Q, ux, uz) => Math.abs((Q.cx - P.cx) * ux + (Q.cz - P.cz) * uz) > P.hl * Math.abs(P.ux * ux + P.uz * uz) + P.hw * Math.abs(P.ux * uz - P.uz * ux) + Q.hl * Math.abs(Q.ux * ux + Q.uz * uz) + Q.hw * Math.abs(Q.ux * uz - Q.uz * ux)
for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
  const P = B[i], Q = B[j]
  if (Math.abs(P.cx - Q.cx) > 120 || Math.abs(P.cz - Q.cz) > 120 || P.y0 > Q.y1 + 8 || Q.y0 > P.y1 + 8 || (P.over && Q.rock === 1) || (Q.over && P.rock === 1)) continue
  if (!sep(P, Q, P.ux, P.uz) && !sep(P, Q, -P.uz, P.ux) && !sep(P, Q, Q.ux, Q.uz) && !sep(P, Q, -Q.uz, Q.ux)) touching++
}
console.log(`hitboxes: ${B.length}, touching pairs ${touching}`)
// --at x,z[,half]: maps of the floors about a point: state (# main, o one-way, t trap, a apart, : too steep, ~ too deep), height (m, last two digits) and plan room (a letter per room; capitals are scarps).
for (let i = args.indexOf('--at'); i >= 0 && i < args.length; i = args.indexOf('--at', i + 1)) {
  const [ax, az, half = 24] = args[i + 1].split(',').map(Number), ci = Math.round((ax + EXT) / RES), cj = Math.round((az + EXT) / RES), n = Math.round(half / RES)
  const rows = [[], [], []], ids = new Map()
  for (let j = cj - n; j <= cj + n; j++) {
    let sr = '', hr = '', rr = ''
    for (let i2 = ci - n; i2 <= ci + n; i2++) {
      const id = (j * N + i2) * LAYERS, h = H[id], r = plan.owner(i2 * RES - EXT, j * RES - EXT)
      if (r >= 0 && !ids.has(r)) ids.set(r, ids.size)
      sr += Number.isNaN(h) ? ' ' : FLAG[id] === 2 ? '~' : FLAG[id] !== 1 ? ':' : '?#ota'[state[id]]
      hr += Number.isNaN(h) ? '   ' : String(Math.round(h) % 100).padStart(3)
      rr += r < 0 ? ' ' : String.fromCharCode((plan.rooms.rock[r] ? 65 : 97) + (ids.get(r) % 26))
    }
    rows[0].push(sr); rows[1].push(hr); rows[2].push(rr)
  }
  console.log(`\nabout ${ax}, ${az} (${RES} m per character; north is up)`)
  for (let q = 0; q < rows[0].length; q++) console.log(`${rows[0][q]}   ${rows[2][q]}`)
  if (args.includes('--heights')) console.log(rows[1].join('\n'))
  for (const [r, q] of ids) console.log(`  ${String.fromCharCode((plan.rooms.rock[r] ? 65 : 97) + (q % 26))} room ${r}: ${plan.rooms.cells[r]} cells, slope ${Math.hypot(plan.rooms.gx[r], plan.rooms.gz[r]).toFixed(2)}, at ${plan.rooms.a[r].toFixed(1)} m, ${plan.rooms.home[r] ? 'home' : plan.rooms.scarp[r] ? 'scarp' : 'lost'}`)
}
if (why) {
  // Traps by biome and by what the plan has under them: a room joined to the start (home), one left cut off (isle), a trail, natural rock, or a ledge that is no room's floor.
  const C = makeColumn(), traps = {}
  for (const P of patches) {
    if (P.kind !== 3) continue
    const votes = {}
    for (let q = 0; q < P.nodes.length; q += Math.max(1, Math.floor(P.nodes.length / 40))) {
      const [x, y, z] = G.pos(P.nodes[q])
      plan.column(x, z, C)
      const r = C.r[0], k = r < 0 ? 'sea' : Math.abs(y - C.f[0]) > 1.5 ? 'ledge' : plan.rooms.rock[r] ? 'rock' : plan.rooms.trail[r] ? 'trail' : plan.rooms.home[r] ? 'home' : 'isle'
      votes[k] = (votes[k] ?? 0) + 1
    }
    const k = `${BIOMES[P.biome].name} ${isPlace(P) ? 'place' : 'sliver'} ${Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0]}`
    traps[k] ??= [0, 0]; traps[k][0]++; traps[k][1] += P.area
  }
  console.log('\ntraps by biome, size and what the plan has under them (count, m2):')
  for (const k of Object.keys(traps).sort()) console.log(`  ${k.padEnd(22)} ${String(traps[k][0]).padStart(5)} ${String(Math.round(traps[k][1])).padStart(7)}`)
  // Where the build departs from the plan: each room by what most of its standable ground is, then the plan's open borders that join a main room to one that is not.
  const NR = plan.rooms.n, tallyR = new Int32Array(NR * 5), rB = plan.rooms.biome
  for (let id = 0; id < FLAG.length; id++) {
    if (FLAG[id] !== 1) continue
    const g = Math.floor(id / LAYERS), r = plan.owner((g % N) * RES - EXT, Math.floor(g / N) * RES - EXT)
    if (r >= 0) tallyR[r * 5 + state[id]]++
  }
  const st = (r) => { let b = 0; for (let q = 1; q < 5; q++) if (tallyR[r * 5 + q] > tallyR[r * 5 + b]) b = q; return b }
  const NAME = ['bare', 'main', 'one-way', 'trap', 'apart'], rooms = {}
  for (let r = 0; r < NR; r++) { const k = `${BIOMES[rB[r]].name} ${NAME[st(r)]}`; rooms[k] = (rooms[k] ?? 0) + 1 }
  console.log('\nstandable rooms by biome and state:', rooms)
  const broke = {}, all = {}, eg = {}
  for (const p of plan.pairs) {
    if (!p.open) continue
    const k = `${BIOMES[rB[p.a]].name} ${p.via}`, sa = st(p.a), sb = st(p.b)
    all[k] = (all[k] ?? 0) + 1
    if ((sa === 1) === (sb === 1)) continue
    broke[k] = (broke[k] ?? 0) + 1
    if ((eg[k] ??= []).length < 6) eg[k].push(`${p.s[p.at * 2].toFixed(0)},${p.s[p.at * 2 + 1].toFixed(0)} need ${p.need.toFixed(2)} ${NAME[sa]}/${NAME[sb]} cells ${plan.rooms.cells[p.a]}/${plan.rooms.cells[p.b]}`)
  }
  console.log('open borders with one side main and the other not, of all open borders:')
  for (const k of Object.keys(all).sort()) console.log(`  ${k.padEnd(16)} ${String(broke[k] ?? 0).padStart(5)} / ${all[k]}${eg[k] ? '   e.g. ' + eg[k].join(' | ') : ''}`)
}
console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s, rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`)
if (strict && (tot.trap > 0 || tooBig.length || needless.length || faults.length || touching)) { console.log('  FAIL'); process.exit(1) }
