// The v7 walk gate: is every piece of ground a walker can stand on joined to the start, both ways, on the ground as built? node scripts/check-v7-walk.mjs [seed = 1] [--res 1] [--strict] [--no-repair] [--cache file] [--why] [--at x,z[,half]]... [--heights]
// It reads the built ground (scripts/v7-ground.mjs), joins what the plan built, runs the repair stage the bake runs (scripts/v7-repair.mjs), and floods. Method and thresholds: design/pocket/11-terrain-v7.md, "The walk gate".
import { makePlan } from '../src/v7/plan.js'
import { makeField } from '../src/v7/field.js'
import { boreAt } from '../src/v7/column.js'
import { BIOMES } from '../src/v7/world.js'
import { makeGround, planLinks, EXT, LAYERS } from './v7-ground.mjs'
import { settle, isPlace } from './v7-repair.mjs'

const args = process.argv.slice(2), opt = (name, d) => { const i = args.indexOf(`--${name}`); return i < 0 ? d : Number(args[i + 1]) }
const seed = Number(args[0] && !args[0].startsWith('--') ? args[0] : 1), RES = opt('res', 1), strict = args.includes('--strict'), why = args.includes('--why')
const t0 = Date.now(), plan = makePlan(seed), G = makeGround(plan, RES, args.includes('--cache') ? args[args.indexOf('--cache') + 1] : null), { N, H, FLAG, biome } = G
console.log(`floors at ${RES} m: ${((Date.now() - t0) / 1000).toFixed(0)} s`)
const fixed = args.includes('--no-repair') ? { smoothed: 0, eased: 0, dropped: 0, ladders: [], spans: [], boxes: plan.boxes, left: [], ...planLinks(G, plan) } : settle(G, plan, { say: console.log }), { built, faults } = fixed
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
  let shut = 0
  for (let s = -2; s <= t.len + 2; s += 0.5) {
    const q = Math.min(1, Math.max(0, s / t.len))
    boreAt(t, q, O)
    const x = t.ax + t.dx * s - t.dz * O[0], z = t.az + t.dz * s + t.dx * O[0], y = t.ay + (t.by - t.ay) * q + O[1] + 0.45 * Math.max(0, -s, s - t.len)
    if (F.field(x, y + 0.9, z) <= 0 || F.field(x, y + 1.8, z) <= 0) shut++
  }
  if (shut) faults.push(`tunnel at ${((t.ax + t.bx) / 2).toFixed(0)}, ${((t.az + t.bz) / 2).toFixed(0)}: shut along ${(shut / 2).toFixed(1)} m of ${t.len.toFixed(0)}`)
}

const { state } = G.classify()
console.log(`repair and floods: ${((Date.now() - t0) / 1000).toFixed(0)} s; ${fixed.smoothed} stray patches under ${plan.plains.length} plains, ${plan.necks.length} necks, ${fixed.dropped} plan ladders dropped, ${fixed.ladders.length} ladders and ${fixed.spans.length} logs and plank walks added`)
for (const [what, list] of [['ladders', fixed.ladders], ['spans', fixed.spans]]) {
  const m = {}
  for (const c of list) { const k = `${BIOMES[c.biome].name} ${['', '', 'one-way', 'trap', 'apart'][c.why]}`; m[k] = (m[k] ?? 0) + 1 }
  console.log(`  ${what} by biome and what they join:`, m)
}
if (fixed.ladders.length) { const hs = fixed.ladders.map((L) => L.b[1] - L.a[1]).sort((a, b) => a - b); console.log(`  added ladder heights: median ${hs[hs.length >> 1].toFixed(1)} m, tallest ${hs[hs.length - 1].toFixed(1)} m`) }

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
const off = built.filter((b) => b.a >= 0 && b.b >= 0 && !(state[b.a] === 1 && state[b.b] === 1))
for (const b of off) faults.push(`${b.what} at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}: an end stands on ground outside main`)
const tally = built.reduce((m, b) => { m[b.what] = (m[b.what] ?? 0) + 1; return m }, {})
console.log(`\nbuilt: ${Object.entries(tally).map(([k, v]) => `${v} ${k}`).join(', ')}; ${faults.length} faults`)
for (const f of faults.slice(0, 40)) console.log(`  ${f}`)
// No two hitboxes may touch, the plan's and the repair's alike (two that pass more than 8 m over one another do not, nor a ladder on solid rock inside a tunnel's rectangle).
let touching = 0
const B = fixed.boxes, sep = (P, Q, ux, uz) => Math.abs((Q.cx - P.cx) * ux + (Q.cz - P.cz) * uz) > P.hl * Math.abs(P.ux * ux + P.uz * uz) + P.hw * Math.abs(P.ux * uz - P.uz * ux) + Q.hl * Math.abs(Q.ux * ux + Q.uz * uz) + Q.hw * Math.abs(Q.ux * uz - Q.uz * ux)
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
      rr += r < 0 ? ' ' : String.fromCharCode((plan.rooms.scarp[r] ? 65 : 97) + (ids.get(r) % 26))
    }
    rows[0].push(sr); rows[1].push(hr); rows[2].push(rr)
  }
  console.log(`\nabout ${ax}, ${az} (${RES} m per character; north is up)`)
  for (let q = 0; q < rows[0].length; q++) console.log(`${rows[0][q]}   ${rows[2][q]}`)
  if (args.includes('--heights')) console.log(rows[1].join('\n'))
  for (const [r, q] of ids) console.log(`  ${String.fromCharCode((plan.rooms.scarp[r] ? 65 : 97) + (q % 26))} room ${r}: ${plan.rooms.cells[r]} cells, slope ${Math.hypot(plan.rooms.gx[r], plan.rooms.gz[r]).toFixed(2)}, at ${plan.rooms.a[r].toFixed(1)} m, ${plan.rooms.home[r] ? 'home' : plan.rooms.scarp[r] ? 'scarp' : 'lost'}`)
}
if (why) {
  // Where the build departs from the plan: each room by what most of its standable ground is, then the plan's open borders that join a main room to one that is not.
  const NR = plan.rooms.n, tallyR = new Int32Array(NR * 5), rB = plan.rooms.biome
  for (let id = 0; id < FLAG.length; id++) {
    if (FLAG[id] !== 1) continue
    const g = Math.floor(id / LAYERS), r = plan.owner((g % N) * RES - EXT, Math.floor(g / N) * RES - EXT)
    if (r >= 0) tallyR[r * 5 + state[id]]++
  }
  const st = (r) => { let b = 0; for (let q = 1; q < 5; q++) if (tallyR[r * 5 + q] > tallyR[r * 5 + b]) b = q; return b }
  const NAME = ['bare', 'main', 'one-way', 'trap', 'apart'], rooms = {}
  for (let r = 0; r < NR; r++) { if (plan.rooms.scarp[r]) continue; const k = `${BIOMES[rB[r]].name} ${NAME[st(r)]}`; rooms[k] = (rooms[k] ?? 0) + 1 }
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
if (strict && (tot.trap > 0 || places[4].length || places[2].length || faults.length || touching)) { console.log('  FAIL'); process.exit(1) }
