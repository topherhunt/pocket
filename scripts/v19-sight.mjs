// Bakes what ground the hills hide from each spot that can be walked, by which the viewer leaves tiles out: node scripts/v19-sight.mjs [sectors, default 6, as 3,6]. Run it after any pack is baked again; about 5 minutes a sector over 4 threads and 2 GB. Writes public/world-v19/sight.bin (src/v19/sight.js), whole, so name every sector it should hold. Design: design/pocket/26-terrain-v19.md "What hills hide".
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { groundOf } from '../src/content/ground.js'
import { CELL, EYES, PART, PARTS, encodeSight } from '../src/v19/sight.js'
import { HALF } from '../src/v19/world.js'
import { island, makeEye } from './lib/sight-raster.mjs'

const SIDE = 384 // pixels a face of the cube
const TALL = 1.7
const FLAT = 3 // a part whose ground spans more (m) is left out: a cliff's edge, or an arch with a way under it
const BATCH = 4, THREADS = 4 // cells a side of what a thread is given at once
const W = Math.ceil((2 * HALF) / CELL), K = CELL / PART

if (isMainThread) {
  const sectors = (process.argv[2] ?? '6').split(',').map(Number), t0 = Date.now(), { packs, blocks, ownerAt, ground } = island(), jobs = new Map()
  if (!sectors.every((s) => packs[s])) throw new Error(`sight: sectors are 0 to 9, got "${process.argv[2]}"`)
  for (const s of sectors) {
    const at = (f) => readFileSync(new URL(`../public/world-v19/s${s}/${f}`, import.meta.url)), { land } = packs[s].index.tiles[0], water = at('water.bin'), cells = new Uint8Array(inflateRawSync(at('walk.bin')))
    const g = groundOf({ index: packs[s].index, walk: JSON.parse(at('walk.json')), land, waterBin: water.buffer.slice(water.byteOffset, water.byteOffset + water.byteLength), cells, soil: new Uint8Array(inflateRawSync(at('soil.bin'))) }), { w, h, res, top } = g.plan, step = PART / res, kind = cells.subarray(2 * w * h)
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const spans = Array.from({ length: PARTS }, (_, k) => {
        const x = -HALF + i * CELL + (k % K) * PART, z = -HALF + j * CELL + Math.floor(k / K) * PART, a = Math.round((x - g.x0) / res), b = Math.round((z - g.z0) / res)
        if (a < 0 || b < 0 || a + step >= w || b + step >= h || ownerAt(x + PART / 2, z + PART / 2) !== s) return null
        let low = Infinity, high = -Infinity, walked = false
        for (let v = 0; v <= step; v++) for (let u = 0; u <= step; u++) { const c = (b + v) * w + a + u; low = Math.min(low, top[c]); high = Math.max(high, top[c]); walked ||= kind[c] === 1 || kind[c] === 2 }
        return walked && Number.isFinite(low) && high - low <= FLAT ? [low, high] : null
      })
      if (!spans.some(Boolean)) continue
      const key = `${Math.floor(i / BATCH)},${Math.floor(j / BATCH)}`
      if (!jobs.has(key)) jobs.set(key, [])
      const list = jobs.get(key), old = list.find((c) => c.at === j * W + i)
      if (old) old.spans = old.spans.map((v, k) => v ?? spans[k]); else list.push({ at: j * W + i, spans })
    }
  }
  const queue = [...jobs.values()], all = queue.length, cells = []
  let eyes = 0, told = 0
  console.log(`${queue.flat().length} cells to look from`)
  await Promise.all(Array.from({ length: THREADS }, () => new Promise((done, fail) => {
    const thread = new Worker(new URL(import.meta.url), { workerData: true }), next = () => { const job = queue.pop(); if (job) thread.postMessage(job); else { thread.terminate(); done() } }
    thread.on('error', fail)
    thread.on('message', (m) => { cells.push(...m.cells); eyes += m.eyes; if (Date.now() - told > 30000) { told = Date.now(); console.log(`${Math.round((told - t0) / 1000)} s: ${all - queue.length} of ${all} batches begun`) } next() })
    next()
  })))
  const { head, body } = encodeSight({ ground, sectors, x0: -HALF, z0: -HALF, w: W, h: W, blocks }, cells.sort((a, b) => a.at - b.at)), text = Buffer.from(JSON.stringify(head)), size = Buffer.alloc(4), path = 'public/world-v19/sight.bin'
  size.writeUInt32LE(text.length)
  const out = Buffer.concat([size, text, deflateRawSync(body, { level: 9 })]), seen = cells.map((c) => c.seen.reduce((n, v) => n + v, 0)).sort((a, b) => a - b)
  writeFileSync(`${path}.part`, out); renameSync(`${path}.part`, path)
  console.log(`${path}: ${cells.length} cells over s${sectors.join(', s')} from ${eyes} eyes, ${(out.length / 1024).toFixed(0)} KB (${(body.length / 1024).toFixed(0)} KB in memory), a median of ${seen[seen.length >> 1]} blocks of ${blocks.w * blocks.h} seen, ${((Date.now() - t0) / 1000).toFixed(0)} s`)
} else {
  const land = island(), eye = makeEye(land, SIDE), many = land.blocks.w * land.blocks.h
  parentPort.on('message', (job) => {
    const cells = job.map((c) => ({ ...c, seen: new Uint8Array(many) })), corners = new Map()
    // An eye stands at every corner of every part, a man's height over the ground there, and as high as one may be over any part that it is a corner of.
    for (const c of cells) c.spans.forEach((s, k) => {
      if (!s) return
      for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) {
        const i = (c.at % W) * K + (k % K) + u, j = Math.floor(c.at / W) * K + Math.floor(k / K) + v, key = `${i},${j}`, o = corners.get(key) ?? { x: -HALF + i * PART, z: -HALF + j * PART, low: Infinity, high: -Infinity, cells: new Set() }
        o.low = Math.min(o.low, s[0]); o.high = Math.max(o.high, s[1]); o.cells.add(c); corners.set(key, o)
      }
    })
    let eyes = 0
    for (const o of corners.values()) for (const y of [o.high + EYES[1], o.low + TALL]) {
      const of = [...o.cells]
      eye.look(o.x, y, o.z); eyes++
      eye.marks((b) => of.every((c) => c.seen[b]), (b) => { for (const c of of) c.seen[b] = 1 })
    }
    parentPort.postMessage({ cells, eyes })
  })
}
