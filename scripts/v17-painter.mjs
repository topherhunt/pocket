// A worker of scripts/v17-bake.mjs: paints rows of the floor maps, and paints and packs finished tiles.
import { parentPort, workerData } from 'node:worker_threads'
import { makeField } from '../src/v17/field.js'
import { makePaint } from '../src/v17/paint.js'
import { pack } from '../src/v17/tiles.js'

const { D, V, past, maps } = workerData, F = makeField(D), P = makePaint(F, V), out = new Float32Array(8)

const DO = {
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
