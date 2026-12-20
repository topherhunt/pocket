// A worker of the v17 bake (scripts/v17-bake.mjs): meshes the sector's chunks, paints rows of the floor maps, and paints and packs finished tiles.
import { parentPort, workerData } from 'node:worker_threads'
import { meshChunk } from '../src/v16/nets.js'
import { makeField, shelves } from '../src/v17/field.js'
import { makePaint } from '../src/v17/paint.js'
import { FINE, ready, decimate, pack } from '../src/v17/tiles.js'

await ready
const { D, V, past, look, maps } = workerData, F = makeField(D), P = makePaint(F, V), out = new Float32Array(8)

const DO = {
  /** The chunk of N cells from cell (i, j), its outer edge whole, or null where the plan has nothing. */
  mesh(i, j, N) {
    let any = false
    for (let b = 0; b <= N && !any; b += 4) for (let a = 0; a <= N; a += 4) { const k = (j + b) * D.w + i + a; if (!past[k] && D.top[k] > -14) { any = true; break } }
    const m = any && meshChunk(F, i, j, N, 2)
    return m ? decimate(m, FINE, true) : null
  },
  shelves: (j0, j1) => shelves(F, look, j0, j1),
  rows(j0, j1) {
    for (let j = j0; j < j1; j++) for (let i = 0; i < D.w; i++) {
      const k = j * D.w + i
      if (past[k] || D.y[k] < -14) continue
      P.floor(k, out)
      for (let q = 0; q < 3; q++) { maps.floor[k * 3 + q] = out[q] * 255; maps.light[k * 3 + q] = out[4 + q] * 255 }
    }
  },
  tile: (t, level) => pack(t, level, P.vertex),
}
parentPort.on('message', ([what, ...args]) => parentPort.postMessage(DO[what](...args)))
