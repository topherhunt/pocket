// The baked sight of v19's ground (scripts/v19-sight.mjs; design/pocket/26-terrain-v19.md "What hills hide"): the bake on disk is of this ground, and from eyes it was not baked at, drawn finer than it was baked, no tile it leaves out would show.
//
//   node scripts/check-v19-sight.mjs [eyes, default 160] [seed]
import { readFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { CELL, EYES, NEAR, NONE, PART, PARTS, decodeSight } from '../src/v19/sight.js'
import { groundIn, island, makeEye } from './lib/sight-raster.mjs'

const SIDE = 1024 // pixels a face: 0.09 degrees each
const LOST = 2e-6 // the most of all pixels that may show a tile left out: a hair's width at a far ridge
const LOW = 1.2 // the lowest eye it asks of, over the ground where it stands: one crouched
const THREADS = 4
const b = readFileSync(new URL('../public/world-v19/sight.bin', import.meta.url)), sight = await decodeSight(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), { head } = sight

if (isMainThread) {
  let failures = 0
  const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
  const eyes = Number(process.argv[2] ?? 160), seed = Number(process.argv[3] ?? 7)
  check(head.ground === island().ground, 'it was baked on the ground on disk', `${head.n} cells of s${head.sectors.join(', s')}`)
  const rows = (await Promise.all(Array.from({ length: THREADS }, (_, i) => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: { eyes: Math.ceil(eyes / THREADS), seed: seed + i * 1000 } }); w.on('message', done); w.on('error', fail) })))).flat()
  const bad = rows.filter((r) => r.lost).sort((a, b) => b.lost - a.lost), pixels = rows.reduce((n, r) => n + r.lost, 0), share = pixels / (rows.length * SIDE * SIDE * 6), mid = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[rows.length >> 1]
  check(rows.length >= eyes, 'eyes stood all over the ground it covers', `${rows.length} of them`)
  check(share <= LOST && !(bad[0]?.lost > 60), 'no tile it leaves out would show', `${pixels} pixels in ${(share * 1e6).toFixed(2)} per million, from ${bad.length} eyes${bad.slice(0, 4).map((r) => `; ${r.lost} at ${r.eye.map((v) => v.toFixed(1)).join(',')}`).join('')}`)
  check(mid('kept') < 0.75 * mid('tiles'), 'it leaves out at least a quarter of the tiles, all round', `a median of ${mid('kept')} of ${mid('tiles')} kept`)
  console.log(failures ? `${failures} FAILED` : 'all ok')
  process.exit(failures ? 1 : 0)
} else {
  const land = island(), eye = makeEye(land, SIDE), out = [], { n, w } = head, grounds = new Map(head.sectors.map((s) => [s, groundIn(land, s)]))
  let q = workerData.seed
  const random = () => (q = (q * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 9; i++) random()
  while (out.length < workerData.eyes) {
    const { at, spans } = sight.part(Math.floor(random() * n)), k = Math.floor(random() * PARTS), [low, high] = [spans[k * 2], spans[k * 2 + 1]]
    if (low === NONE) continue
    const x = head.x0 + (at % w) * CELL + ((k % (CELL / PART)) + random()) * PART, z = head.z0 + Math.floor(at / w) * CELL + (Math.floor(k / (CELL / PART)) + random()) * PART
    // The highest ground of the four round it: under that an eye may be in the hill, and look out through its back.
    const g = grounds.get(land.ownerAt(x, z)), a = g && Math.floor((x - g.x0) / g.plan.res), b = g && Math.floor((z - g.z0) / g.plan.res), foot = g && Math.max(...[0, 1, g.plan.w, g.plan.w + 1].map((c) => g.plan.top[b * g.plan.w + a + c])), top = high / 10 + EYES[1] - 0.05
    if (!g || !(foot + LOW < top)) continue
    const y = foot + LOW + random() * (top - foot - LOW)
    if (!sight.look(x, y, z)) throw new Error(`sight: nothing known at ${x}, ${y}, ${z}, inside a part it holds`)
    const drawn = eye.look(x, y, z), far = new Map(drawn.map((o) => [o.t, o.d])), gone = (t) => far.get(t) >= NEAR && !sight.sees(t, t.sector)
    out.push({ eye: [x, y, z], lost: eye.count(gone), tiles: drawn.length, kept: drawn.filter((o) => !gone(o.t)).length })
  }
  parentPort.postMessage(out)
}
