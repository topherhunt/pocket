// The cobbled path from each house's door to the nearest road or plaza of its village: over a grid, the cheapest way for a cost that wanders, with a path already laid costing little, so that they run together where they can. Design: design/pocket/27-placing-content.md "The villages".
import { noise2 } from '../../src/v16/noise.js'
import { rounded } from './round-line.mjs'

const WANDER = 8, WIND = 2.2 // m between a path's bends, and how much more than the best ground the worst costs
const LAID = 0.3 // what a metre costs where a path already runs
const CLIMB = 3, STEEP = 0.6, SCRAMBLE = 20 // what a metre up costs besides, and past STEEP metres up a metre how much more each costs
export const WALL = 2 // metres up a metre that no path climbs
const TIGHT = 2 // m: the tightest a path should turn
const STEP = 1, ROUNDS = 14 // smoothing: metres between a path's points, and how often each is drawn toward its neighbours' middle

/**
 * `grid` `{ n, res, x0, z0, top }`: n by n cells, `top` their heights; `shut(k)` whether a path may not cross a cell, `dear(k)` what a metre in it costs besides, `goal(k)` whether it lies in a road or a plaza; `doors` `[{ x, z, looks }]`, yaw `looks` straight out of each. Returns `[{ pts: [x, y, z, …] }]`, one for each door in its order, door first, ending in a road, a plaza or another path.
 */
export function housePaths({ n, res, x0, z0, top }, { shut, dear, goal, doors }) {
  const size = n * n, cost = new Float32Array(size), laid = new Uint8Array(size), goals = []
  for (let k = 0; k < size; k++) {
    const x = x0 + (k % n) * res, z = z0 + Math.floor(k / n) * res
    cost[k] = shut(k) ? Infinity : 1 + WIND * Math.abs(noise2(x / WANDER, z / WANDER, 71)) + dear(k)
    if (cost[k] < Infinity && goal(k)) goals.push(k)
  }
  const cell = (x, z) => Math.round((z - z0) / res) * n + Math.round((x - x0) / res), where = (k) => [x0 + (k % n) * res, z0 + Math.floor(k / n) * res]
  const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [b * n + a, a, Math.hypot(a, b) * res])
  /** Which cell each is reached from on the cheapest way out of any goal, until `end` is. */
  const flood = (end) => {
    const far = new Float64Array(size).fill(Infinity), by = new Int32Array(size).fill(-1), heap = []
    const push = (d, k) => { let i = heap.length; heap.push(null); while (i && heap[(i - 1) >> 1][0] > d) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1 } heap[i] = [d, k] }
    for (const k of goals) { far[k] = 0; push(0, k) }
    while (heap.length) {
      const [d, k] = heap[0], last = heap.pop()
      if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c } heap[i] = last }
      if (k === end) return by
      if (d > far[k]) continue
      for (const [o, side, long] of AROUND) {
        const q = k + o, u = (k % n) + side
        if (q < 0 || q >= size || u < 0 || u >= n || cost[q] === Infinity) continue
        const up = Math.abs(top[q] - top[k]) / long
        if (!(up <= WALL)) continue
        const next = d + long * (laid[q] ? LAID : cost[q]) + (CLIMB * up + SCRAMBLE * Math.max(0, up - STEEP)) * long
        if (next < far[q]) { far[q] = next; by[q] = k; push(next, q) }
      }
    }
    return null
  }
  const paths = [], order = doors.map((d, i) => ({ ...d, i, far: goals.reduce((m, k) => { const [x, z] = where(k); return Math.min(m, Math.hypot(x - d.x, z - d.z)) }, Infinity) })).sort((a, b) => a.far - b.far)
  for (const { x, z, looks, i } of order) {
    const out = (d) => [x + Math.sin(looks) * d, z + Math.cos(looks) * d], start = [1.5, 1.2, 0.9, 0.6, 2].map((d) => cell(...out(d))).find((k) => cost[k] < Infinity), by = start === undefined ? null : flood(start)
    if (!by) { paths[i] = null; continue }
    const line = [out(0.15), out(0.7)]
    for (let k = start; k >= 0; k = by[k]) { line.push(where(k)); if (laid[k]) break }
    const pts = rounded(smoothed(line, (a, b) => cost[cell(a, b)] < Infinity).map(([a, b]) => [a, top[cell(a, b)], b]), { radius: () => TIGHT, step: STEP, may: (a, b, home, y) => (cost[cell(a, b)] < Infinity && Math.abs(top[cell(a, b)] - y) < WALL * res ? top[cell(a, b)] : null) })
    for (let p = 1; p < pts.length; p++) for (let f = 0; f <= 1; f += 0.2) laid[cell(pts[p - 1][0] + (pts[p][0] - pts[p - 1][0]) * f, pts[p - 1][2] + (pts[p][2] - pts[p - 1][2]) * f)] = 1
    paths[i] = { pts: pts.flat() }
  }
  return paths
}

/** `line` with its points STEP apart, drawn toward their neighbours' middle where they `may(x, z)` go; its first two and its last stay. */
function smoothed(line, may) {
  const now = [line[0], line[1]]
  let left = STEP
  for (let i = 2; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], d = Math.hypot(bx - ax, bz - az)
    let at = left
    for (; at < d; at += STEP) now.push([ax + ((bx - ax) * at) / d, az + ((bz - az) * at) / d])
    left = at - d
  }
  const end = line.at(-1)
  if (now.length > 2 && Math.hypot(now.at(-1)[0] - end[0], now.at(-1)[1] - end[1]) < STEP / 2) now.pop()
  now.push(end)
  for (let r = 0; r < ROUNDS; r++) for (let i = 2; i < now.length - 1; i++) {
    const x = (now[i - 1][0] + 2 * now[i][0] + now[i + 1][0]) / 4, z = (now[i - 1][1] + 2 * now[i][1] + now[i + 1][1]) / 4
    if (may(x, z)) now[i] = [x, z]
  }
  return now
}
