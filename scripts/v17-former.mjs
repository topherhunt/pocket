// A worker of scripts/v17-form.mjs: meshes the sector's chunks, and searches its walls for shelves.
import { parentPort, workerData } from 'node:worker_threads'
import { meshChunk } from '../src/v16/nets.js'
import { makeField, shelves } from '../src/v17/field.js'
import { FINE, ready, decimate } from '../src/v17/simplify.js'

await ready
const { D, past, look } = workerData, F = makeField(D)

const DO = {
  /** The chunk of N cells from cell (i, j), its outer edge whole, or null where the plan has nothing. */
  mesh(i, j, N) {
    let any = false
    for (let b = 0; b <= N && !any; b += 4) for (let a = 0; a <= N; a += 4) { const k = (j + b) * D.w + i + a; if (!past[k] && D.top[k] > -14) { any = true; break } }
    const m = any && meshChunk(F, i, j, N, 2)
    return m ? decimate(m, FINE, true) : null
  },
  shelves: (j0, j1) => shelves(F, look, j0, j1),
}
parentPort.on('message', ([what, ...args]) => parentPort.postMessage(DO[what](...args)))
