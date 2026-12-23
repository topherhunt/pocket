// A worker of scripts/v19-layers.mjs: meshes chunks of one layer's grid or field, and paints and packs its tiles.
import { parentPort, workerData } from 'node:worker_threads'
import { meshChunk } from '../src/v16/nets.js'
import { makeField } from '../src/v19/field.js'
import { makePaint } from '../src/v19/paint.js'
import { RES } from '../src/v19/relief.js'
import { FINE, ready, decimate } from '../src/v19/simplify.js'
import { pack } from '../src/v19/tiles.js'

await ready
const { D, V, past, step } = workerData, { w, h, x0, z0, y } = D, F = makeField(D), P = makePaint(F, V)

const DO = {
  /** The grid's own surface over N cells from (i0, j0), each square cut along its gentler diagonal; null where there is none. */
  chunk(i0, j0, N) {
    const m = N / step + 1, pos = new Float32Array(m * m * 3), idx = [], at = (a, b) => Math.min(h - 1, j0 + b * step) * w + Math.min(w - 1, i0 + a * step)
    for (let b = 0, v = 0; b < m; b++) for (let a = 0; a < m; a++, v += 3) { const k = at(a, b); pos[v] = x0 + (k % w) * RES; pos[v + 1] = y[k]; pos[v + 2] = z0 + Math.floor(k / w) * RES }
    for (let b = 0; b + 1 < m; b++) for (let a = 0; a + 1 < m; a++) {
      const k = at(a, b), r = at(a + 1, b), d = at(a, b + 1), e = at(a + 1, b + 1), v = b * m + a
      if (r === k || d === k || past[k] || past[r] || past[d] || past[e]) continue
      if (Math.abs(y[k] - y[e]) < Math.abs(y[r] - y[d])) idx.push(v, v + m, v + m + 1, v, v + m + 1, v + 1); else idx.push(v, v + m, v + 1, v + 1, v + m, v + m + 1)
    }
    return idx.length ? decimate({ pos, idx: Uint32Array.from(idx) }, FINE, true) : null
  },
  /** The field's surface over N cells from (i, j), as the form meshes it; null where there is none. */
  field(i, j, N) {
    let any = false
    for (let b = 0; b <= N && !any; b += 4) for (let a = 0; a <= N; a += 4) { const k = (j + b) * w + i + a; if (!past[k] && D.top[k] > -14) { any = true; break } }
    const m = any && meshChunk(F, i, j, N, 2)
    return m ? decimate(m, FINE, true) : null
  },
  tile: (t, level) => pack(t, level, P.vertex),
}
parentPort.on('message', ([what, ...args]) => parentPort.postMessage(DO[what](...args)))
