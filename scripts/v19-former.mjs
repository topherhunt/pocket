// A worker of scripts/v19-form.mjs: meshes the sector's chunks, reduces each and cracks its straight walls, and searches its walls for shelves.
import { parentPort, workerData } from 'node:worker_threads'
import { meshChunk } from '../src/v16/nets.js'
import { makeField, shelves } from '../src/v19/field.js'
import { RES, RIM } from '../src/v19/relief.js'
import { FINE, FIRST, ROCK, HEAVY, SUNK, ready, floors, decimate, lighten } from '../src/v19/simplify.js'
import { sharp } from '../src/v19/folds.js'
import { seams, fans, lay } from '../src/v19/seams.js'
import { makeBuilt } from '../src/v19/built.js'
import { unheld } from './v19-mesh.mjs'
import { crack } from './v19-mend.mjs'

await ready
const { D, kind, past, look, hold, WL } = workerData, F = makeField(D), cut = makeBuilt(D, D.links), tight = (x, y, z) => cut !== null && cut.under(x, y, z) > 0, { held } = unheld({ kind, N: D.w, NZ: D.h, n: D.w * D.h, x0: D.x0, z0: D.z0, WL })
const HELD = 2 // how far up and down from the height held in a cell (m) the mesh keeps every point it was made with
const DENSE = 1700 // HEAVY.cap for a chunk: over a quarter of it, as the dense ones lie among sparse ones
const EDGE = 3 // how far (m) past its own reach a crack keeps from the chunk's edge
const cell = (x, z) => Math.round((z - D.z0) / RES) * D.w + Math.round((x - D.x0) / RES), key = (P, v) => `${P[v * 3]},${P[v * 3 + 1]},${P[v * 3 + 2]}`

const DO = {
  /** The chunk of N cells from cell (i, j), as { M: within the nearest level's error; near: that level, cracked; made: where the cracks are }, or null where the plan has nothing. Its outer edge meets its neighbours' in both. bad: where no crack may go; none comes near the edge either, as a neighbour's rock may lie there. */
  mesh(i, j, N, bad = []) {
    let any = false
    for (let b = 0; b <= N && !any; b += 4) for (let a = 0; a <= N; a += 4) { const k = (j + b) * D.w + i + a; if (!past[k] && D.top[k] > -14) { any = true; break } }
    const m = any && meshChunk(F, i, j, N, 2)
    if (!m) return null
    // A chunk's edge lies in the last cell before a multiple of N, each way. A seam keeps its points where four chunks may meet, and those so deep that one side may have no face there.
    const line = (v, o) => { const u = (v - o) / RES - RIM, d = Math.ceil(u / N) * N - u; return d < 1.001 || d > N - 0.001 }, { pos: P, idx } = decimate(m, FINE, true), runs = seams({ pos: P, idx }, (x, y, z) => y < SUNK || (line(x, D.x0) && line(z, D.z0))), n = P.length / 3, I = [], has = new Set(), ends = new Set(), laid = new Set()
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], y = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1])
      if (y < SUNK || past[cell((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3)] === 1) continue
      I.push(a, b, c); has.add(a * n + b).add(b * n + c).add(c * n + a)
    }
    if (!I.length) return null
    const own = sharp(P, Uint32Array.from(I))
    fans(runs).forEach((f, r) => { const l = runs[r], whole = l.every((v, i) => !i || has.has(l[i - 1] * n + v)); if (whole) { for (const v of f) I.push(v); for (const v of lay(P, l)) laid.add(key(P, v)) } for (const v of whole ? [l[0], l[l.length - 1]] : l) ends.add(key(P, v)) })
    const kept = ({ pos }) => Uint8Array.from({ length: pos.length / 3 }, (_, v) => { const k = key(pos, v); return ends.has(k) || (!laid.has(k) && Math.abs(pos[v * 3 + 1] - hold[cell(pos[v * 3], pos[v * 3 + 2])]) < HELD) ? 1 : 0 }), stay = (m) => { const a = floors(m), b = kept(m); return a.map((v, i) => v | b[i]) }
    const whole = { pos: P, idx: Uint32Array.from(I) }, M = decimate(whole, FIRST, false, kept(whole), own)
    const [x, z] = [D.x0 + i * RES, D.z0 + j * RES], may = (p, wide) => Math.min(p[0] - x, x + N * RES - p[0], p[2] - z, z + N * RES - p[2]) > wide + EDGE
    const { mesh: near, made } = crack(lighten(decimate(M, ROCK, false, stay(M)), 0, DENSE, HEAVY.errs, stay), bad, { held, tight, may, x0: D.x0 + RIM * RES, z0: D.z0 + RIM * RES, stay })
    return { M, near, made }
  },
  shelves: (j0, j1) => shelves(F, look, j0, j1),
}
parentPort.on('message', ([what, ...args]) => parentPort.postMessage(DO[what](...args)))
