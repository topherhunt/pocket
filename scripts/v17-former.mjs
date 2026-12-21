// A worker of scripts/v17-form.mjs: meshes the sector's chunks, reduces each, and searches its walls for shelves.
import { parentPort, workerData } from 'node:worker_threads'
import { meshChunk } from '../src/v16/nets.js'
import { makeField, shelves } from '../src/v17/field.js'
import { RES, RIM } from '../src/v17/relief.js'
import { FINE, FIRST, ROCK, HEAVY, SUNK, ready, floors, decimate, lighten } from '../src/v17/simplify.js'
import { sharp } from '../src/v17/folds.js'
import { seams, fans } from '../src/v17/seams.js'

await ready
const { D, past, look, hold } = workerData, F = makeField(D)
const HELD = 2 // how far up and down from the height held in a cell (m) the mesh keeps every point it was made with
const cell = (x, z) => Math.round((z - D.z0) / RES) * D.w + Math.round((x - D.x0) / RES), key = (P, v) => `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`

const DO = {
  /** The chunk of N cells from cell (i, j), as { M: within the nearest level's error; near: that level }, or null where the plan has nothing. Its outer edge meets its neighbours' in both. */
  mesh(i, j, N) {
    let any = false
    for (let b = 0; b <= N && !any; b += 4) for (let a = 0; a <= N; a += 4) { const k = (j + b) * D.w + i + a; if (!past[k] && D.top[k] > -14) { any = true; break } }
    const m = any && meshChunk(F, i, j, N, 2)
    if (!m) return null
    // A chunk's edge lies in the last cell before a multiple of N, each way.
    const line = (v, o) => { const u = (v - o) / RES - RIM, d = Math.ceil(u / N) * N - u; return d < 1.001 || d > N - 0.001 }, { pos: P, idx } = decimate(m, FINE, true), runs = seams({ pos: P, idx }, (x, z) => line(x, D.x0) && line(z, D.z0)), n = P.length / 3, I = [], has = new Set(), ends = new Set()
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], y = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1])
      if (y < SUNK || past[cell((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3)] === 1) continue
      I.push(a, b, c); has.add(a * n + b).add(b * n + c).add(c * n + a)
    }
    if (!I.length) return null
    const own = sharp(P, Uint32Array.from(I))
    fans(runs).forEach((f, r) => { const l = runs[r], whole = l.every((v, i) => !i || has.has(l[i - 1] * n + v)); if (whole) for (const v of f) I.push(v); for (const v of whole ? [l[0], l[l.length - 1]] : l) ends.add(key(P, v)) })
    const kept = ({ pos }) => Uint8Array.from({ length: pos.length / 3 }, (_, v) => (Math.abs(pos[v * 3 + 1] - hold[cell(pos[v * 3], pos[v * 3 + 2])]) < HELD || ends.has(key(pos, v)) ? 1 : 0)), stay = (m) => { const a = floors(m), b = kept(m); return a.map((v, i) => v | b[i]) }
    const whole = { pos: P, idx: Uint32Array.from(I) }, M = decimate(whole, FIRST, false, kept(whole), own)
    return { M, near: lighten(decimate(M, ROCK, false, stay(M)), 0, HEAVY.cap, HEAVY.errs, stay) }
  },
  shelves: (j0, j1) => shelves(F, look, j0, j1),
}
parentPort.on('message', ([what, ...args]) => parentPort.postMessage(DO[what](...args)))
