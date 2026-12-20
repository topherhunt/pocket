// Bake one sector of the v17 island at full detail, the rest as its bare coarse land: node scripts/v17-bake.mjs [--sector 0] [--seed 1] [--name s0]. Writes public/world-v17/<name>/ in the format of design/pocket/23-terrain-v17.md.
import { Worker } from 'node:worker_threads'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { deflateSync, deflateRawSync, crc32 } from 'node:zlib'
import { clamp, lerp, smoothstep } from '../src/v16/noise.js'
import { HALF } from '../src/v16/world.js'
import { SUN } from '../src/v16/paint.js'
import { solved } from './v17-solve.mjs'
import { walker, traps, disputes, sheets as slabs, slants, waists, holes, unheld } from './v17-mesh.mjs'
import { crack, press, PRESS } from './v17-mend.mjs'
import { dress, makeField, F } from '../src/v17/field.js'
import { survey, makePaint } from '../src/v17/paint.js'
import { makeGraph, packGraph } from '../src/v17/graph.js'
import { plant } from '../src/v17/plant.js'
import { distances } from '../src/v17/grid.js'
import { RES, RIM, OUT } from '../src/v17/relief.js'
import { LEVELS, ROCK, HEAVY, CAPS, SUNK, ready, floors, decimate, lighten, weld, trim, settle, shade, cut, pack, SIDES } from '../src/v17/tiles.js'
import { hang } from '../src/v17/hems.js'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1] }
const sectors = String(arg('sector', 0)).split(',').map(Number), seed = Number(arg('seed', 1)), name = arg('name', `s${sectors.join('-')}`), dir = `public/world-v17/${name}`
const WORKERS = 4
const CHUNK = 64 // metres a side the mesh is made in
const LAP = [20, 8] // how far (m) past the plan the sector's mesh runs, and from how far past it the rest of the island does
const SCRAP = 25 // the smallest loose piece of the mesh kept (m2)
const PLAIN = { near: 1.5, far: 4.5, keep: 0.5, rounds: 5 } // a wall with a shelf keeps this share of its push within `near` metres of it, and all past `far`, over again until the shelf is gone
const MENDS = 8 // how many times the mesh may be mended
const HARM = 4, FLOOR = 0.6 // a crack this near (m) a place that had to be meshed again is not made there again; and a point of the mesh this near the plan's height is on its floor
const BACK = { size: 1024, res: 8, err: [4, 16], sink: 4, hem: 80 } // the rest of the island: tile and cell (m), its error within `hem` metres of the plan and past that, and how far (m) it sinks under the sector's edge

let t0 = performance.now()
const lap = (what) => { const t = performance.now(); console.log(`${((t - t0) / 1000).toFixed(1).padStart(6)} s  ${what}`); t0 = t }
await ready
const J = solved(seed, sectors), { world, G } = J
lap(`ground ${J.kept ? 'kept' : 'solved'}: ${G.w} x ${G.h} cells, home ${J.line.home}%, traps ${J.line.traps}, ${J.links.length} crossings, ${G.slides.length} slides`)
const graph = makeGraph(J), D = dress(J), ways = [...graph.ways, ...graph.built].flatMap((w) => [w.pts]), V = survey(D, J, ways)
// past: 1 on the cells the sector's mesh leaves to the rest of the island.
const past = new Uint8Array(new SharedArrayBuffer(G.n)), away = distances(Uint8Array.from(G.room, (r) => (r === OUT ? 0 : 1)), G.w, G.h).d
for (let k = 0; k < G.n; k++) past[k] = away[k] > (LAP[0] / RES) ** 2 ? 1 : 0
const look = new Uint8Array(new SharedArrayBuffer(G.n)).fill(1) // the cells still to search for shelves
const maps = { floor: new Uint8Array(new SharedArrayBuffer(G.n * 3)), light: new Uint8Array(new SharedArrayBuffer(G.n * 3)) }
lap(`dressed: ${graph.nodes.length} rooms, ${graph.ways.length} ways`)

// Four workers take jobs off one list, and each answer goes back with its job.
const crew = Array.from({ length: WORKERS }, () => new Worker(new URL('./v17-worker.mjs', import.meta.url), { workerData: { D, V, past, look, maps } }))
async function run(jobs) {
  const out = new Array(jobs.length)
  let at = 0
  await Promise.all(crew.map((w) => new Promise((ok, no) => {
    let mine
    const next = () => { if (at < jobs.length) { mine = at++; w.postMessage(jobs[mine]) } else { w.off('message', take); w.off('error', no); ok() } }, take = (r) => { out[mine] = r; next() }
    w.on('message', take); w.on('error', no); next()
  })))
  return out
}
const cell = ([x, , z]) => Math.round((z - D.z0) / RES) * D.w + Math.round((x - D.x0) / RES)
const X0 = D.x0 + RIM * RES, Z0 = D.z0 + RIM * RES, N = CHUNK / RES, far = (x, y, z) => y < SUNK || past[cell([x, y, z])] === 1
const chunks = [], rows = []
for (let j = RIM; j + N < G.h; j += N) for (let i = RIM; i + N < G.w; i += N) chunks.push(['mesh', i, j, N])
for (let j = 0; j < G.h; j += 64) rows.push(['rows', j, Math.min(G.h, j + 64)])
// A shelf part way down a wall is a trap. The wall is pressed flatter round about it until it is gone; where one still stands, in a corner of walls of different heights, its cells keep nothing but the plan's own floors.
for (let i = 0; i < PLAIN.rounds + 3; i++) {
  const shelves = (await run(rows.map(([, a, b]) => ['shelves', a, b]))).flat()
  lap(`shelves on walls: ${shelves.length} cells`)
  if (!shelves.length) break
  if (i >= PLAIN.rounds) for (const k of shelves) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const l = k + b * G.w + a; D.over[l] = D.under[l] = D.step[l] = -1 }
  const on = new Uint8Array(G.n)
  for (const k of shelves) on[k] = 1
  const { d } = distances(on, G.w, G.h), done = new Set()
  for (let k = 0; k < G.n; k++) look[k] = d[k] < (2 * PLAIN.far / RES) ** 2 ? 1 : 0
  for (let k = 0; k < G.n; k++) if (d[k] < (PLAIN.far / RES) ** 2) for (const q of [D.over[k], D.under[k]]) if (q >= 0 && !done.has(q)) { done.add(q); const f = lerp(PLAIN.keep, 1, smoothstep(PLAIN.near, PLAIN.far, Math.sqrt(d[k]) * RES)); D.walls[q * F + 5] *= f; D.walls[q * F + 6] *= f }
}
// The swamp's water: flat sheets, one per level, cut from 2 m squares where the bed lies under it.
const sheets = [], q = 2 / RES
{ const cw = Math.floor(G.w / q), ch = Math.floor(G.h / q), lv = new Float32Array(cw * ch)
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { let v = 0; for (let b = 0; b <= q; b++) for (let a = 0; a <= q; a++) { const k = Math.min(G.h - 1, j * q + b) * G.w + Math.min(G.w - 1, i * q + a); if (G.room[k] >= 0 && G.wl[k] > 0 && G.y[k] < G.wl[k] + 0.1) v = G.wl[k] } lv[j * cw + i] = v }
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

// The sector is one mesh, so a level of it has no crack anywhere; it is cut into tiles only once it is decimated.
// The nearest level is tried as it will ship. A shelf, a slope, a sheet or a waist is pressed out of the mesh where it is, and a straight wall cracked. Where that fails, or where somebody could walk where the graph has no way, or not walk where it has one, the rock round about keeps nothing but the plan's own floors, and those chunks are meshed again.
const raw = await run(chunks), kind = Uint8Array.from(G.room, (r, k) => (G.slide[k] ? 2 : r >= 0 ? 1 : r === OUT ? 3 : 0)), s = graph.nodes[graph.of[J.start]] ?? graph.nodes[0]
const r2 = (p) => p.map((v) => +v.toFixed(1)), way = ({ a, b, pts }) => [a, b, r2(pts)]
const walk = { nodes: graph.nodes.map((d) => [...r2([d.x, d.y, d.z]), d.home, d.kept, Math.round(d.area)]), ways: graph.ways.map(way), drops: graph.drops.map(way), slides: graph.slides.map((s) => [...way(s), r2(s.leg)]), built: graph.built.map(way) }
const { free, held } = unheld({ kind, N: G.w, NZ: G.h, n: G.n, x0: D.x0, z0: D.z0, WL: G.wl }), harm = []
/** What is wrong with the mesh: graph: where it disagrees with the graph. rock: shapes nobody may meet. */
const wrong = (m) => {
  const W = walker({ P: m.pos, I: m.idx, map: { x0: D.x0, z0: D.z0, w: G.w, h: G.h }, kind, water: sheets }), Q = disputes(W, walk, J.links, graph.of), told = (what, list) => list.map((t) => ({ ...t, what: `${what} of ${t.m2.toFixed(1)} m2` }))
  return { graph: [...Q.lost, ...Q.unsaid, ...Q.shut, ...Q.flat, ...Q.drop.no, ...Q.drop.both, ...Q.slide.no, ...Q.slide.both], rock: [...told('trap', traps(W, J.links, [s.x, s.y, s.z]).places.map((t) => ({ ...t, at: W.pos(t.at) }))), ...told('thin sheet', slabs(W, free)), ...told('steep slope', slants(W, free).list), ...told('waist', waists(W, held))] }
}
/** Whether the plan has a floor at (x, y, z). */
const floor = (x, y, z) => { const i = Math.floor((x - D.x0) / RES), j = Math.floor((z - D.z0) / RES); for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) if (Math.abs(G.y[(j + b) * G.w + i + a] - y) < FLOOR) return true; return false }
let M, near
for (let i = 1; ; i++) {
  M = decimate(settle(trim(weld(raw.filter(Boolean)), far), SCRAP), LEVELS[0].err, false)
  const made = []
  let odd, bad = harm, at = null // where no crack may go, and the points the mesh changed at
  near = lighten(decimate(M, ROCK, false, floors(M)), HEAVY.size, HEAVY.cap, HEAVY.errs, floors)
  for (let c = 0; ; c++) {
    const done = crack(near, held, bad, at); near = settle(done.mesh, SCRAP)
    const { graph: off, rock } = wrong(near), left = done.left.map((at) => ({ what: 'straight wall', at, cells: [cell(at)] }))
    made.push(...done.made); odd = [...off, ...rock, ...left]
    lap(`meshed: ${(near.idx.length / 3000).toFixed(0)}k triangles, ${off.length} disputes with the graph, ${rock.length} odd shapes, ${left.length} straight walls`)
    if (odd.length ? c >= PRESS.length || odd.some((t) => !/^(trap|waist|straight)/.test(t.what)) : !at) break // only these three can be mended where they are
    if (!odd.length) { at = null; continue } // whole once more, as the touch-ups look only round themselves
    bad = rock.map((t) => t.at); at = [...bad, ...done.left]
    near = press(near, bad, PRESS[c], floor)
  }
  if (i > MENDS || !odd.length) { if (odd.length) throw new Error(`left: ${odd.map((t) => `${t.what} at ${t.at.slice(0, 3).map((v) => v.toFixed(0))}`).join('; ')}`); const torn = holes({ P: near.pos, I: near.idx }, held); if (torn.length) throw new Error(`left: ${torn.length} open edges, the first at ${torn[0].at.map((v) => v.toFixed(0))}`); break }
  const redo = new Set(), touch = (l) => chunks.forEach(([, ci, cj], c) => { const u = (l % G.w) - ci, v = Math.floor(l / G.w) - cj; if (u >= -2 && v >= -2 && u <= N + 2 && v <= N + 2) redo.add(c) })
  for (const { cells } of odd) {
    const x = cells.map((k) => D.x0 + (k % G.w) * RES), z = cells.map((k) => D.z0 + Math.floor(k / G.w) * RES)
    harm.push(...made.filter((c) => cells.some((_, q) => Math.hypot(x[q] - c[0], z[q] - c[2]) < HARM)))
    // Of a way walked that should not be, the places where the plan has a step or a slide.
    const steep = cells.filter((k, q) => G.slide[k] || (q && Math.abs(G.y[k] - G.y[cells[q - 1]]) > 0.8))
    for (const k of steep.length ? steep : cells) for (let b = -1 - i; b <= 1 + i; b++) for (let a = -1 - i; a <= 1 + i; a++) { const l = k + b * G.w + a; if (D.over[l] < 0 && D.under[l] < 0 && D.step[l] < 0) continue; D.over[l] = D.under[l] = D.step[l] = -1; touch(l) }
  }
  const again = [...redo], fresh = await run(again.map((c) => chunks[c]))
  again.forEach((c, q) => { raw[c] = fresh[q] })
}
const cuts = LEVELS.map(({ size, err, cap = Infinity }, l) => { if (l) M = lighten(decimate(M, err, false), size, cap, CAPS.map((c) => c * err)); return cut(shade(l ? M : near, err, D), size, X0, Z0) })
hang(cuts, LEVELS.map((L) => L.size), SIDES)
const jobs = cuts.flatMap((list, l) => list.map((t) => ['tile', t, { l, s: LEVELS[l].size }]))
lap('decimated and cut')
const tiles = (await run([...jobs, ...rows])).filter(Boolean)
for (const w of crew) w.terminate()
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
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
let at = 0
const parts = []
for (const t of [...tiles, ...backs]) { t.head.at = at; at += t.data.byteLength; parts.push(Buffer.from(t.data)) }
writeFileSync(`${dir}/land.bin`, Buffer.concat(parts))
writeFileSync(`${dir}/water.bin`, Buffer.from(new Float32Array(sheets).buffer))
writeFileSync(`${dir}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))
writeFileSync(`${dir}/graph.bin`, Buffer.from(packGraph(graph, []).buffer))
// walk.json: the graph's own rooms and ways, for the walk gate (scripts/check-v17-walk.mjs) to hold the mesh to.
writeFileSync(`${dir}/walk.json`, JSON.stringify(walk))
// walk.bin: the node each cell of the plan belongs to (Int16, -1 none), then a byte a cell: 1 in a room, 2 a slide, 3 past the plan.
writeFileSync(`${dir}/walk.bin`, deflateRawSync(Buffer.concat([Buffer.from(Int16Array.from(graph.of).buffer), Buffer.from(kind)]), { level: 1 }))
// The maps run on a little past the sector's mesh, whose outermost faces read them there.
{ const D1 = distances(past.map((p) => 1 - p), G.w, G.h); for (let k = 0; k < G.n; k++) if (past[k] && D1.d[k] < 36) for (const m of ['floor', 'light']) for (let q = 0; q < 3; q++) maps[m][k * 3 + q] = maps[m][D1.near[k] * 3 + q] }
for (const m of ['floor', 'light']) webp(`${dir}/${m}`, G.w, G.h, maps[m], m === 'floor' ? 88 : 80)
const r1 = (v) => +v.toFixed(2), built = J.links.map((l) => ({ kind: l.kind, ax: r1(l.ax), ay: r1(l.ay), az: r1(l.az), bx: r1(l.bx), by: r1(l.by), bz: r1(l.bz), w: l.w, sag: l.sag, low: l.low, water: l.water }))
writeFileSync(`${dir}/index.json`, JSON.stringify({ seed, sectors, sun: SUN, start: [s.x, s.y, s.z].map(r1), map: { x0: D.x0, z0: D.z0, w: G.w, h: G.h, res: RES }, levels: LEVELS, tiles: tiles.map((t) => t.head), far: backs.map((t) => t.head), water: sheets.length ? [{ at: 0, n: sheets.length }] : [], built, stats: J.line }))
lap(`packed ${dir}: ${(at / 1e6).toFixed(1)} MB of tiles, ${trees.length / 5} trees and boulders`)

function webp(file, w, h, rgb, quality) {
  const raw = Buffer.alloc((w * 3 + 1) * h), src = Buffer.from(rgb.buffer), chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b }
  for (let j = 0; j < h; j++) src.copy(raw, j * (w * 3 + 1) + 1, j * w * 3, (j + 1) * w * 3)
  const H = Buffer.alloc(13); H.writeUInt32BE(w, 0); H.writeUInt32BE(h, 4); H[8] = 8; H[9] = 2
  writeFileSync(`${file}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', H), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]))
  execFileSync('cwebp', ['-quiet', '-q', String(quality), `${file}.png`, '-o', `${file}.webp`])
  rmSync(`${file}.png`)
}
