// A worker of scripts/hollow-bake.mjs: fills slabs k0 to k1 of the hollow's field, on the grid it is given.
import { workerData } from 'node:worker_threads'
import { field } from '../../src/hollow/field.js'

const { buffer, box: { x, y, z, w, h }, cell, k0, k1 } = workerData, V = new Float32Array(buffer)
for (let k = k0; k < k1; k++) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) V[(k * h + j) * w + i] = field(x + i * cell, y + j * cell, z + k * cell)
