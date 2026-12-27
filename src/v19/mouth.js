// Where a river meets the sea: its bed fans out and runs on, ever deeper, to the deep of the bay, so that no bar of seabed shuts it in (design/pocket/26-terrain-v19.md, "Rivers"). Three-free.
import { lerp, smoothstep } from '../v16/noise.js'
import { distances } from './grid.js'

const MOUTH = { back: 12, deep: 4.6, bed: 3.2, wide: 7, far: 110, core: 0.6, shore: [0.3, 0.9], dry: 0.1 } // from how far (m) up the river it begins; how deep the sea is where it ends, and the river where it begins; how much wider (m a side) it grows; the furthest it may run; the share of its half width that is at full depth; its depth at the shore and how fast it falls away from there (rise over run); and how high (m) ground may stand and still be seabed

/** Lowers the sea's bed, and nothing dry, before the river of G. RES: metres a cell. Returns null where it has none, or { long: metres it runs, m2: the ground lowered }. */
export function mouth(G, RES) {
  const river = G.inland.river
  if (!river) return null
  const { w, h, n, y, wl, x0, z0 } = G, p = river.pts, at = (i) => Math.round((p[i + 1] - z0) / RES) * w + Math.round((p[i] - x0) / RES)
  const wet = (k) => y[k] < MOUTH.dry && wl[k] < 0.07, half = p[p.length - 1]
  let i = p.length - 4, back = 0
  while (i >= 4 && back < MOUTH.back) { back += Math.hypot(p[i] - p[i - 4], p[i + 1] - p[i - 3]); i -= 4 }
  // The way out: the shortest over water, each metre dearer the shallower it is and the nearer to land.
  const land = distances(Uint8Array.from(y, (v) => (v >= MOUTH.dry ? 1 : 0)), w, h).d, from = at(p.length - 4), cost = new Map([[from, 0]]), prev = new Map(), done = new Set(), rings = [[from]]
  let end = -1
  for (let c = 0; c < rings.length && end < 0; c++) for (const k of rings[c] ?? []) {
    if (done.has(k)) continue
    done.add(k)
    if (y[k] < -MOUTH.deep && Math.sqrt(land[k]) * RES > half) { end = k; break }
    for (const d of [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w]) {
      const l = k + d
      if (!wet(l) || done.has(l)) continue
      const t = cost.get(k) + (Math.abs(d) === 1 || Math.abs(d) === w ? 1 : Math.SQRT2) * RES * (1 + Math.max(0, MOUTH.deep + y[l]) / 3 + 3 * Math.max(0, 1 - (Math.sqrt(land[l]) * RES) / half))
      if (!(t < (cost.get(l) ?? Infinity))) continue
      cost.set(l, t); prev.set(l, k); const q = Math.ceil(t * 10); (rings[q] ??= []).push(l)
    }
  }
  if (end < 0) throw new Error(`v19 mouth: no way over water from the river's end at ${p[p.length - 4]},${p[p.length - 3]} to the deep`)
  const way = []
  for (let k = end; k !== undefined; k = prev.get(k)) way.unshift([k % w, Math.floor(k / w)])
  for (let j = p.length - 8; j >= i; j -= 4) way.unshift([(p[j] - x0) / RES, (p[j + 1] - z0) / RES])
  let line = way.flatMap((a, j) => { const b = way[j + 1]; if (!b) return [a]; const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); return Array.from({ length: m }, (_, t) => [lerp(a[0], b[0], t / m), lerp(a[1], b[1], t / m)]) })
  for (let pass = 0; pass < 60; pass++) line = line.map((a, j) => (j && j + 1 < line.length ? [(line[j - 1][0] + 2 * a[0] + line[j + 1][0]) / 4, (line[j - 1][1] + 2 * a[1] + line[j + 1][1]) / 4] : a))
  const long = line.length * RES
  if (long > MOUTH.far) throw new Error(`v19 mouth: the river's bed would run on ${long} m from ${p[p.length - 4]},${p[p.length - 3]}`)
  const on = new Uint8Array(n), step = new Int32Array(n)
  line.forEach(([a, b], j) => { const k = Math.round(b) * w + Math.round(a); if (!on[k]) { on[k] = 1; step[k] = j } })
  const near = distances(on, w, h), reach = ((half + MOUTH.wide) / RES) ** 2
  let m2 = 0
  for (let k = 0; k < n; k++) {
    if (near.d[k] > reach || !wet(k)) continue
    const t = step[near.near[k]] / (line.length - 1), wide = half + MOUTH.wide * t, d = Math.sqrt(near.d[k]) * RES
    const deep = Math.min(lerp(MOUTH.bed, MOUTH.deep, t), MOUTH.shore[0] + MOUTH.shore[1] * Math.sqrt(land[k]) * RES), v = lerp(Math.min(y[k], 0), -deep, smoothstep(wide, wide * MOUTH.core, d))
    if (v < y[k]) { y[k] = v; m2 += RES * RES }
  }
  return { long, m2 }
}
