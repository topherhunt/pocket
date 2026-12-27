// Bake one sector of the v19 island at full detail, the rest as its bare coarse land: node scripts/v19-bake.mjs [--sector 0] [--seed 1] [--name s0]. Writes public/world-v19/<name>/ in the format of design/pocket/23-terrain-v17.md.
import { ribbon, dammed, drowned } from './v19-ribbon.mjs'
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { deflateSync, deflateRawSync, crc32 } from 'node:zlib'
import { clamp } from '../src/v16/noise.js'
import { HALF, SWAMP } from '../src/v19/world.js'
import { SUN } from '../src/v16/paint.js'
import { solved } from './v19-solve.mjs'
import { kept } from './v19-kept.mjs'
import { ask, asksOf, SHARES } from './v19-asks.mjs'
import { form } from './v19-form.mjs'
import { crew } from './v19-crew.mjs'
import { planned } from './v19-lean.mjs'
import { dress, makeField } from '../src/v19/field.js'
import { survey, makePaint, soilMap } from '../src/v19/paint.js'
import { edges } from '../src/v19/edges.js'
import { makeGraph, packGraph } from '../src/v19/graph.js'
import { narrow } from './v19-narrow.mjs'
import { plant } from '../src/v19/plant.js'
import { distances } from '../src/v19/grid.js'
import { RES, RIM, OUT } from '../src/v19/relief.js'
import { OVER } from '../src/v19/pick.js'
import { ready, decimate, lighten, trim, SUNK } from '../src/v19/simplify.js'
import { LEVELS, CAPS, shade, cut, pack, SIDES } from '../src/v19/tiles.js'
import { hang } from '../src/v19/hems.js'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1] }
const sectors = String(arg('sector', 0)).split(',').map(Number), seed = Number(arg('seed', 1)), name = arg('name', `s${sectors.join('-')}`), dir = `public/world-v19/${name}`
const LAP = [20, 8] // how far (m) past the plan the sector's mesh runs, and from how far past it the rest of the island does
const BACK = { size: 1024, res: 8, err: [4, 16], sink: 4, hem: 80 } // the rest of the island: tile and cell (m), its error within `hem` metres of the plan and past that, and how far (m) it sinks under the sector's edge

let t0 = performance.now()
const lap = (what) => { const t = performance.now(); console.log(`${((t - t0) / 1000).toFixed(1).padStart(6)} s  ${what}`); t0 = t }
await ready
const J = await solved(seed, sectors), { world, G } = J
if (!J.stitched) console.log('        not stitched: its borders will not meet its neighbours\' (run scripts/v19-stitch.mjs)')
lap(`ground ${J.kept ? 'kept' : 'solved'}: ${G.w} x ${G.h} cells, home ${J.line.home}%, traps ${J.line.traps}, ${J.links.length} crossings, ${G.slides.length} slides`)
const asks = sectors.length === 1 ? asksOf(sectors[0]) : null
if (!asks) console.log('        its neighbours\' mends are not known: its cliffs may not meet theirs (run scripts/v19-share.mjs)')
const graph = makeGraph(J), slits = narrow(G, graph)
for (const what of ['slides', 'drops', 'built']) graph[what].forEach((m, i) => { if (m.a < 0 || m.b < 0) throw new Error(`${what} ${i} joins no two rooms: ${m.a} to ${m.b}`) }) // else only the walk gate would say so, after the whole bake
graph.slides.forEach((m, i) => { if (m.lost) throw new Error(`no way leads down slide ${i}, at ${m.pts.slice(0, 3)}`) })
// All of a swamp is walked to. A neighbour's part may be reached only through that neighbour.
{ const cut = graph.nodes.filter((d) => G.biome[d.room] === 4 && !d.home && !J.far[d.zone] && sectors.includes(world.sectorAt(d.x, d.z))); if (cut.length) throw new Error(`${cut.length} swamp places are not reached: ${cut.map((d) => [d.x, d.y, d.z].map((v) => v.toFixed(0))).join(' | ')}`) }
const D = dress(J), ways = [...graph.ways, ...graph.built].flatMap((w) => [w.pts]), V = survey(D, J, ways)
// past: 1 on the cells the sector's mesh leaves to the rest of the island.
const past = new Uint8Array(new SharedArrayBuffer(G.n)), away = distances(Uint8Array.from(G.room, (r) => (r === OUT ? 0 : 1)), G.w, G.h).d
for (let k = 0; k < G.n; k++) past[k] = away[k] > (LAP[0] / RES) ** 2 ? 1 : 0
const maps = { floor: new Uint8Array(new SharedArrayBuffer(G.n * 3)), light: new Uint8Array(new SharedArrayBuffer(G.n * 3)) }
lap(`dressed: ${graph.nodes.length} rooms, ${graph.ways.length} ways, ${slits.length} too narrow to promise`)

const X0 = D.x0 + RIM * RES, Z0 = D.z0 + RIM * RES
// The swamps' and the lakes' water: flat sheets, one per level, cut from 2 m squares where the bed lies under it. The river's own level is drawn by its ribbon alone.
const sheets = [], q = 2 / RES, { river, lakes } = G.inland
const nearLake = (k, l) => Math.hypot(D.x0 + (k % G.w) * RES - l.x, D.z0 + Math.floor(k / G.w) * RES - l.z) < l.half * 1.6 + 6, nearRiver = (k) => !lakes.some((l) => nearLake(k, l))
{ const cw = Math.floor(G.w / q), ch = Math.floor(G.h / q), lv = new Float32Array(cw * ch)
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { let v = 0; for (let b = 0; b <= q; b++) for (let a = 0; a <= q; a++) { const k = Math.min(G.h - 1, j * q + b) * G.w + Math.min(G.w - 1, i * q + a); if (G.room[k] >= 0 && G.wl[k] > 0 && !(river && (G.stream[k] || G.biome[G.room[k]] !== SWAMP) && nearRiver(k)) && G.y[k] < G.wl[k] + 0.1) v = G.wl[k] } lv[j * cw + i] = v }
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const v = lv[j * cw + i]
    if (!v) continue
    let a = 1, b = 1
    while (i + a < cw && lv[j * cw + i + a] === v) a++
    grow: while (j + b < ch) { for (let u = 0; u < a; u++) if (lv[(j + b) * cw + i + u] !== v) break grow; b++ }
    for (let c = 0; c < b; c++) lv.fill(0, (j + c) * cw + i, (j + c) * cw + i + a)
    const x = D.x0 + i * 2, z = D.z0 + j * 2, X = x + a * 2, Z = z + b * 2
    sheets.push(x, v, z, x, v, Z, X, v, z, X, v, z, x, v, Z, X, v, Z)
  } }
// Its kinds, each a run of the sheets: the swamp's and the lakes' flat ones, then the river's ribbon and its falls (v19-ribbon.mjs), whose `flow` tells where their part of flow.bin begins (bytes).
const water = [], flow = []
{ const flat = sheets.splice(0), lake = (q) => lakes.some((l) => Math.abs(flat[q + 1] - l.level) < 1e-3 && Math.hypot(flat[q] - l.x, flat[q + 2] - l.z) < l.half * 1.6 + 8), run = (kind, put) => { const at = sheets.length; put(); if (sheets.length > at) water.push({ at: at * 4, n: sheets.length - at, kind }) }
  for (const kind of ['swamp', 'lake']) run(kind, () => { for (let q = 0; q < flat.length; q += 18) if (lake(q) === (kind === 'lake')) sheets.push(...flat.slice(q, q + 18)) })
  if (river) for (const [kind, { pos, flow: f }] of Object.entries(ribbon(river.pts, (x, z) => G.y[Math.round((z - D.z0) / RES) * G.w + Math.round((x - D.x0) / RES)]))) if (pos.length) { run(kind, () => { for (const v of pos) sheets.push(v) }); water.at(-1).flow = flow.length * 4; for (const v of f) flow.push(v) }
  const under = drowned(G, water.filter(({ kind }) => kind !== 'swamp' && kind !== 'lake').flatMap(({ at, n }) => sheets.slice(at / 4, at / 4 + n)))
  const told = (list, how) => list.map((o) => `${o.m2.toFixed(0)} m2, up to ${o.deep.toFixed(1)} m ${how}, at ${[o.x, o.y, o.z].map((v) => v.toFixed(0))}`).join('; '), dams = dammed(G)
  if (under.length) throw new Error(`the river stands over dry ground: ${told(under, 'deep')}`)
  if (dams.length) throw new Error(`the river's bed dams it: ${told(dams, 'high')}`)
}

// A pack is held to the ground it draws; the rest of its margin is a neighbour's, drawn and checked in that one's pack.
const drawn = (x, z) => [[0, 0], [OVER, 0], [-OVER, 0], [0, OVER], [0, -OVER]].some(([a, b]) => sectors.includes(world.sectorAt(x + a, z + b)))
const kind = Uint8Array.from(G.room, (r, k) => (!drawn(D.x0 + (k % G.w) * RES, D.z0 + Math.floor(k / G.w) * RES) ? (r === OUT ? 5 : 4) : r === OUT ? 3 : G.slide[k] ? 2 : r >= 0 ? 1 : 0)), s = graph.nodes[graph.of[J.start]] ?? graph.nodes[0]
const r2 = (p) => p.map((v) => +v.toFixed(1)), way = ({ a, b, pts }) => [a, b, r2(pts)]
// The widest room of each zone that leads home only through a neighbour, or is an island with a landing of its own.
const beyond = [...graph.nodes.reduce((m, d) => ((J.far[d.zone] || (d.kept && !d.home)) && !(m.get(d.zone)?.area >= d.area) ? m.set(d.zone, d) : m), new Map()).values()]
const walk = { nodes: graph.nodes.map((d) => [...r2([d.x, d.y, d.z]), d.home, d.kept, Math.round(d.area)]), ways: graph.ways.map(way), drops: graph.drops.map(way), slides: graph.slides.map((s) => [...way(s), r2(s.leg)]), built: graph.built.map(way), beyond: beyond.map((d) => r2([d.x, d.y, d.z])) }
// The sector is one mesh, so a level of it has no crack anywhere; it is cut into tiles only once it is decimated. It is kept between bakes, so that how it is drawn can be changed and looked at in seconds. It is known by the ground, the code that makes it and all else form() is given, rounded, since the last digit differs from one kind of machine to another.
const given = JSON.stringify([walk, graph.corners.map(way), J.links, sheets, [s.x, s.y, s.z]], (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))
const [shape, was] = await kept(`s${sectors.join('-')}-mesh`, ['./v19-form.mjs', './v19-former.mjs', './v19-narrow.mjs', '../src/v19/graph.js'].map((f) => new URL(f, import.meta.url).href), [...Object.values(G).filter(ArrayBuffer.isView), graph.of, kind, past, given, readFileSync(new URL(import.meta.url), 'utf8').split('await kept(')[0], ...(asks ? [asks.at, ask.toString(), ...SHARES.map((n) => asks[n])] : [])], async () => (asks && ask(D, asks), { ...await form(J, D, { past, kind, walk, corners: graph.corners.map(way), of: graph.of, start: [s.x, s.y, s.z], sheets }, lap), walls: D.walls, over: D.over, under: D.under, step: D.step }))
if (was) { for (const k of ['walls', 'over', 'under', 'step']) D[k].set(shape[k]); lap(`mesh kept: ${(shape.near.idx.length / 3000).toFixed(0)}k triangles`) }
let { M, near } = shape
// A corner the mesh is walked across is a way like any other, and brings the ground past it home.
for (const [a, b, pts] of shape.met) {
  walk.ways.push([a, b, pts]); graph.ways.push({ a, b, pts })
  if (graph.nodes[a].home !== graph.nodes[b].home) { const zone = graph.nodes[graph.nodes[a].home ? b : a].zone; graph.nodes.forEach((d, i) => { if (d.zone === zone) d.home = walk.nodes[i][3] = 1 }) }
}
// Imported here, as everything above the mesh is part of what it is known by.
if (sectors.length === 1) ({ near, M } = await (await import('./v19-border.mjs')).border({ near, M }, { s: sectors[0], seed, world, J, D, kind, walk, of: graph.of, start: [s.x, s.y, s.z], sheets, still: water.filter(({ kind }) => kind !== 'lip' && kind !== 'fall').flatMap(({ at, n }) => sheets.slice(at / 4, at / 4 + n)) }, lap))
const cuts = LEVELS.map(({ size, err, cap = Infinity }, l) => { if (l) M = lighten(decimate(M, err, false), size, cap, CAPS.map((c) => c * err)); return cut(shade(l ? M : near, err, D), size, X0, Z0) })
hang(cuts, LEVELS.map((L) => L.size), SIDES)
const jobs = cuts.flatMap((list, l) => list.map((t) => ['tile', t, { l, s: LEVELS[l].size }]))
lap('decimated and cut')
const rows = []
for (let j = 0; j < G.h; j += 64) rows.push(['rows', j, Math.min(G.h, j + 64)])
const painters = crew('./v19-painter.mjs', { D, V, past, maps }), tiles = (await painters.run([...jobs, ...rows])).filter(Boolean)
painters.end()
for (let l = 0; l < LEVELS.length; l++) edges(tiles.filter((t) => t.head.l === l).map(({ head, data }) => ({ t: head, data: new Uint8Array(data) })))
const P = makePaint(makeField(D), V), count = (l) => { const s = tiles.filter((t) => t.head.l === l); return `${s.length} of ${LEVELS[l].size} m, ${(s.reduce((a, t) => a + t.head.ni / 3, 0) / 1000).toFixed(0)}k triangles` }
lap(`painted: ${LEVELS.map((_, l) => count(l)).join('; ')}`)

// The rest of the island: its land before any room, one mesh lapped under the sector's edge, and level with it where the sector's ends.
const cover = (x, z) => { const i = Math.round((x - D.x0) / RES), j = Math.round((z - D.z0) / RES); return i < 0 || j < 0 || i >= G.w || j >= G.h ? Infinity : Math.sqrt(away[j * G.w + i]) * RES }
const backs = []
{ const n = (2 * HALF) / BACK.res, pos = new Float32Array((n + 1) ** 2 * 3), off = new Float32Array((n + 1) ** 2), idx = []
  for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) { const x = -HALF + i * BACK.res, z = -HALF + j * BACK.res, c = cover(x, z); off[k] = c; pos[k * 3] = x; pos[k * 3 + 1] = Math.max(-30, world.T(x, z, 'coast')) - BACK.sink * clamp((LAP[0] - c) / (LAP[0] - LAP[1]), 0, 1); pos[k * 3 + 2] = z }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if (Math.max(off[a], off[b], off[c], off[d]) >= LAP[1] + BACK.res) idx.push(a, c, b, b, c, d) }
  const land = decimate(trim({ pos, idx: Uint32Array.from(idx) }, (x, y) => y < SUNK), BACK.err[0], false), hem = new Uint8Array(land.pos.length / 3)
  for (let v = 0; v < hem.length; v++) hem[v] = cover(land.pos[v * 3], land.pos[v * 3 + 2]) < BACK.hem ? 1 : 0
  for (const t of cut(shade(decimate(land, BACK.err[1], false, hem), BACK.err[1], null), BACK.size, -HALF, -HALF)) backs.push(pack(t, { l: LEVELS.length, s: BACK.size }, P.bare(world))) }
lap(`the rest of the island: ${backs.length} tiles, ${(backs.reduce((a, t) => a + t.head.ni / 3, 0) / 1000).toFixed(0)}k triangles`)

const trees = plant(J, graph)
mkdirSync('public/world-v19', { recursive: true }); writeFileSync('public/world-v19/sectors.bin', world.atlas.sector) // which sector owns each 8 m of the island, for drawing several packs side by side
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
let at = 0
const parts = []
for (const t of [...tiles, ...backs]) { t.head.at = at; at += t.data.byteLength; parts.push(Buffer.from(t.data)) }
writeFileSync(`${dir}/land.bin`, Buffer.concat(parts))
writeFileSync(`${dir}/water.bin`, Buffer.from(new Float32Array(sheets).buffer))
if (flow.length) writeFileSync(`${dir}/flow.bin`, Buffer.from(new Float32Array(flow).buffer))
writeFileSync(`${dir}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))
writeFileSync(`${dir}/graph.bin`, Buffer.from(packGraph(graph, []).buffer))
// walk.json: the graph's own rooms and ways, and how far the plan's walls lean, for the gates (scripts/check-v19-walk.mjs, check-v19-shape.mjs) to hold the mesh to.
writeFileSync(`${dir}/walk.json`, JSON.stringify({ ...walk, walls: planned(G, kind) }))
// walk.bin: the node each cell of the plan belongs to (Int16, -1 none), then a byte a cell: 1 in a room, 2 a slide, 3 past the plan, 4 a neighbour's ground.
writeFileSync(`${dir}/walk.bin`, deflateRawSync(Buffer.concat([Buffer.from(Int16Array.from(graph.of).buffer), Buffer.from(kind)]), { level: 1 }))
// The maps run on a little past the sector's mesh, whose outermost faces read them there.
{ const D1 = distances(past.map((p) => 1 - p), G.w, G.h); for (let k = 0; k < G.n; k++) if (past[k] && D1.d[k] < 36) for (const m of ['floor', 'light']) for (let q = 0; q < 3; q++) maps[m][k * 3 + q] = maps[m][D1.near[k] * 3 + q] }
writeFileSync(`${dir}/soil.bin`, deflateRawSync(soilMap(D, V, (k) => maps.light[k * 3 + 2])))
for (let k = 0; k < G.n; k++) maps.light[k * 3 + 2] = maps.light[k * 3 + 1]
for (const m of ['floor', 'light']) webp(`${dir}/${m}`, G.w, G.h, maps[m], m === 'floor' ? 88 : 80)
const r1 = (v) => +v.toFixed(2), owned = (k) => (!J.stitched || J.own[k] ? 1 : 0), built = J.links.map((l) => ({ own: [owned(l.ka), owned(l.kb)], kind: l.kind, ax: r1(l.ax), ay: r1(l.ay), az: r1(l.az), bx: r1(l.bx), by: r1(l.by), bz: r1(l.bz), w: l.w, sag: l.sag, low: l.low, water: l.water }))
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, sectors, sun: SUN, start: [s.x, s.y, s.z].map(r1), map: { x0: D.x0, z0: D.z0, w: G.w, h: G.h, res: RES }, levels: LEVELS, tiles: tiles.map((t) => t.head), far: backs.map((t) => t.head), water, built, stats: J.line }))
;(await import('./v19-finish.mjs')).finish(dir.split('/').pop()) // its ladders and the drawn map of paths, off the finished ground
lap(`packed ${dir}: ${(at / 1e6).toFixed(1)} MB of tiles, ${trees.length / 5} trees and boulders`)

function webp(file, w, h, rgb, quality) {
  const raw = Buffer.alloc((w * 3 + 1) * h), src = Buffer.from(rgb.buffer), chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b }
  for (let j = 0; j < h; j++) src.copy(raw, j * (w * 3 + 1) + 1, j * w * 3, (j + 1) * w * 3)
  const H = Buffer.alloc(13); H.writeUInt32BE(w, 0); H.writeUInt32BE(h, 4); H[8] = 8; H[9] = 2
  writeFileSync(`${file}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', H), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]))
  execFileSync('cwebp', ['-quiet', '-q', String(quality), `${file}.png`, '-o', `${file}.webp`])
  rmSync(`${file}.png`)
}
