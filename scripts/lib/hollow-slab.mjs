// A worker of scripts/hollow-bake.mjs: fills slabs k0 to k1 of the hollow's field. The grid stands on the ground's own cells, from its cell `off` each way.
import { workerData } from 'node:worker_threads'
import { makeHollow } from '../../src/hollow/field.js'

const { buffer, box: { x, y, z, w, h }, cell, off, D, k0, k1 } = workerData, V = new Float32Array(buffer), at = makeHollow(D)
const B = 8, FAR = 18 // a block of this many cells each way whose middle lies this far (m) from any surface is filled whole
for (let c = k0; c < k1; c += B) for (let a = 0; a < w; a += B) for (let b = 0; b < h; b += B) {
  const point = (i, j, k) => at((k + off) * D.w + i + off, x + i * cell, y + j * cell, z + k * cell), i1 = Math.min(w, a + B), j1 = Math.min(h, b + B), k2 = Math.min(k1, c + B)
  const mid = point(Math.min(w - 1, a + B / 2), b + B / 2, Math.min(k1 - 1, c + B / 2)), whole = Math.abs(mid) > FAR
  for (let k = c; k < k2; k++) for (let i = a; i < i1; i++) for (let j = b; j < j1; j++) V[(k * h + j) * w + i] = whole ? mid : point(i, j, k)
}
