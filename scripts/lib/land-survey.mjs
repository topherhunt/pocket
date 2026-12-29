// The survey of v19's land (design/pocket/27-placing-content.md, "The survey"): the ten sectors' walk graphs joined into one, and what every 4 m square of floor is like to build on, hide in or walk through. For scripts/bake-survey.mjs, which writes it down, and scripts/check-survey.mjs.
import { distances } from '../../src/v19/grid.js'
import { HALF, SECTORS } from '../../src/v19/world.js'
import { CELL, ENDS, SIDE } from '../../src/content/survey.js'
import { sectorAt } from './content-placement.mjs'

const STEP = 0.95 // the tallest step (m) walked over
const LEVEL = 0.2, OVER = 3 // ground is level enough for a house where it rises less than LEVEL a metre over OVER metres
const SWAMP = 4
const POCKET = 5000 // the most floor (m2) behind a room for it to be the mouth of a pocket and not a chokepoint
const WALL = 3, NIGH = 24 // a direction is sheltered where the ground stands WALL m over the floor within NIGH m
const EYE = 1.6, FAR = 600, RAYS = 24 // the view: the share of the ground within FAR m that is seen

const long = (p) => { let s = 0; for (let i = 3; i < p.length; i += 3) s += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return s }
const cellOf = (v) => Math.floor((v + HALF) / CELL)

/** The island's one graph: `{ rooms: [{ x, y, z, home, area, sector }], next, falls, start }`. next[a] lists `[b, metres]` walked both ways, falls[a] the drops and slides down from a. `global(s, n)` is the island's index of pack s's node n. */
export function joinGraph(packs) {
  const rooms = [], own = packs.map(({ walk }, s) => walk.nodes.map(([x, y, z, home, , area]) => (sectorAt(x, z) === s ? rooms.push({ x, y, z, home, area, sector: s }) - 1 : -1)))
  // A pack's margin holds its neighbour's rooms too: such a one is the room the neighbour has at the same spot.
  const global = (s, n) => {
    if (n < 0) return -1
    if (own[s][n] >= 0) return own[s][n]
    const [x, , z] = packs[s].walk.nodes[n], o = sectorAt(x, z)
    if (o >= SECTORS) return -1
    const { plan: p, x0, z0 } = packs[o].ground, k = Math.round((z - z0) / p.res) * p.w + Math.round((x - x0) / p.res)
    return p.floor(k) && p.rooms[k] >= 0 ? own[o][p.rooms[k]] : -1
  }
  const next = rooms.map(() => new Map()), falls = rooms.map(() => new Map()), join = (from, a, b, m) => { if (!(from[a].get(b) <= m)) from[a].set(b, m) }
  packs.forEach(({ walk }, s) => {
    const each = (list, f) => { for (const [n, l, pts] of list) { const a = global(s, n), b = global(s, l); if (a >= 0 && b >= 0 && a !== b && (own[s][n] >= 0 || own[s][l] >= 0)) f(a, b, long(pts)) } }
    each([...walk.ways, ...walk.built], (a, b, m) => { join(next, a, b, m); join(next, b, a, m) })
    each([...walk.drops, ...walk.slides], (a, b, m) => join(falls, a, b, m))
  })
  const [x, , z] = packs[0].ground.index.start, { plan, x0, z0 } = packs[0].ground
  return { rooms, next: next.map((m) => [...m]), falls: falls.map((m) => [...m]), global, start: global(0, plan.rooms[Math.round((z - z0) / plan.res) * plan.w + Math.round((x - x0) / plan.res)]) }
}

/** Metres of walking from room `from` to every other, down drops and slides too unless `level`; Infinity where there is no way. `shut(room)` rooms are not entered. */
export function walkFrom({ rooms, next, falls }, from, { level = false, shut = () => false } = {}) {
  const far = new Float64Array(rooms.length).fill(Infinity), heap = [[0, from]]
  far[from] = 0
  while (heap.length) {
    const [d, a] = heap[0], last = heap.pop()
    if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c } heap[i] = last }
    if (d > far[a]) continue
    for (const [b, m] of level ? next[a] : [...next[a], ...falls[a]]) if (d + m < far[b] && !shut(b)) {
      far[b] = d + m
      let i = heap.length
      heap.push(null)
      while (i && heap[(i - 1) >> 1][0] > d + m) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1 }
      heap[i] = [d + m, b]
    }
  }
  return far
}

/** For each room what it is to the ground past it (ENDS), and `behind`, the floor (m2) that is cut off from the start without it. */
export function endsOf({ rooms, next, start }) {
  const n = rooms.length, at = new Int32Array(n).fill(-1), low = new Int32Array(n), under = Float64Array.from(rooms, (r) => r.area), behind = new Float64Array(n), up = new Int32Array(n).fill(-1), turn = new Int32Array(n), ends = new Uint8Array(n)
  let clock = 0
  for (const root of [start, ...rooms.keys()]) {
    if (at[root] >= 0) continue
    const stack = [root]
    at[root] = low[root] = clock++
    while (stack.length) {
      const a = stack.at(-1)
      if (turn[a] < next[a].length) {
        const b = next[a][turn[a]++][0]
        if (at[b] < 0) { up[b] = a; at[b] = low[b] = clock++; stack.push(b) } else if (b !== up[a]) low[a] = Math.min(low[a], at[b])
        continue
      }
      stack.pop()
      const p = up[a]
      if (p < 0) continue
      low[p] = Math.min(low[p], low[a]); under[p] += under[a]
      if (low[a] >= at[p] && p !== root) behind[p] += under[a]
    }
  }
  for (let a = 0; a < n; a++) ends[a] = next[a].length === 1 ? ENDS.tip : behind[a] > POCKET ? ENDS.choke : ENDS.through
  // What lies behind a mouth is its pocket, mouth and all; tips keep their own mark.
  const pocketed = (a) => { for (let b = a; b >= 0; b = up[b]) if (up[b] >= 0 && low[b] >= at[up[b]] && up[b] !== start && under[b] <= POCKET) return true; return false }
  for (let a = 0; a < n; a++) if (ends[a] === ENDS.through && pocketed(a)) ends[a] = ENDS.pocket
  return { ends, behind }
}

/** `{ graph, planes, ends, behind, walk, heights }`: planes as src/content/survey.js PLANES has them, heights the ground (m) of each square's floor. */
export function surveyLand(packs) {
  const graph = joinGraph(packs), { ends, behind } = endsOf(graph), walk = walkFrom(graph, graph.start), n = SIDE * SIDE
  const room = new Uint16Array(n).fill(0xffff), district = new Uint8Array(n).fill(255), y = new Float32Array(n).fill(-Infinity), high = new Float32Array(n).fill(-Infinity), clear = new Float32Array(n), level = new Uint8Array(n), wet = new Uint8Array(n), salt = new Uint8Array(n)
  packs.forEach(({ ground }, s) => {
    const { plan: p, x0, z0 } = ground, { w, h, res, top, rooms } = p, size = w * h, bar = new Uint8Array(size), steep = new Uint8Array(size), run = Math.round(OVER / res / 2)
    for (let k = 0; k < size; k++) {
      const i = k % w, j = Math.floor(k / w)
      if (!p.floor(k)) { bar[k] = steep[k] = 1; continue }
      for (const o of [i ? k - 1 : k, i < w - 1 ? k + 1 : k, j ? k - w : k, j < h - 1 ? k + w : k]) if (p.floor(o) && Math.abs(top[o] - top[k]) > STEP) bar[k] = steep[k] = 1
      const rise = (d, fits) => (fits ? Math.abs(top[k + run * d] - top[k - run * d]) : 0), swamp = p.biome(k) === SWAMP
      if (Math.hypot(rise(1, i >= run && i < w - run), rise(w, j >= run && j < h - run)) > LEVEL * 2 * run * res || (!swamp && p.wet[k] > top[k] + 0.1)) steep[k] = 1
    }
    const D = distances(bar, w, h).d, B = distances(steep, w, h).d
    for (let k = 0; k < size; k++) {
      const x = x0 + (k % w) * res, z = z0 + Math.floor(k / w) * res
      if (Math.abs(x) >= HALF || Math.abs(z) >= HALF || sectorAt(x, z) !== s) continue
      const c = cellOf(z) * SIDE + cellOf(x)
      high[c] = Math.max(high[c], top[k])
      if (p.sea(k)) salt[c] = 1
      else if (p.wet[k] > top[k] + 0.1) wet[c] = 1
      if (!p.floor(k) || rooms[k] < 0) continue
      // A square stands for its roomiest spot.
      const r = Math.sqrt(D[k]) * res, a = graph.global(s, rooms[k])
      level[c] = Math.max(level[c], Math.min(255, Math.round(Math.sqrt(B[k]) * res * 4)))
      if (a < 0 || r < clear[c] || (r === clear[c] && room[c] !== 0xffff)) continue
      clear[c] = r; room[c] = a; y[c] = top[k]
      district[c] = p.biome(k) > 5 ? 255 : s * 6 + p.biome(k)
    }
  })
  // Off every sector is open sea.
  for (let c = 0; c < n; c++) if (sectorAt((c % SIDE) * CELL - HALF + 2, Math.floor(c / SIDE) * CELL - HALF + 2) >= SECTORS) salt[c] = 1
  const sea = distances(salt, SIDE, SIDE).d, pool = distances(wet, SIDE, SIDE).d
  const planes = { room, walk: new Uint16Array(n).fill(0xffff), district, ends: new Uint8Array(n), width: new Uint8Array(n), level, sea: new Uint8Array(n).fill(255), water: new Uint8Array(n).fill(255), shelter: new Uint8Array(n), view: new Uint8Array(n) }
  const ray = Array.from({ length: RAYS }, (_, q) => [Math.cos((q * 2 * Math.PI) / RAYS), Math.sin((q * 2 * Math.PI) / RAYS)])
  for (let c = 0; c < n; c++) {
    const a = room[c]
    if (a === 0xffff) continue
    const i = c % SIDE, j = Math.floor(c / SIDE), x = i * CELL - HALF + 2, z = j * CELL - HALF + 2, r = graph.rooms[a]
    if (walk[a] < Infinity) planes.walk[c] = Math.min(65534, Math.round(walk[a] + Math.hypot(x - r.x, z - r.z)))
    planes.ends[c] = ends[a]
    planes.sea[c] = Math.min(255, Math.round((Math.sqrt(sea[c]) * CELL) / 8)); planes.water[c] = Math.min(255, Math.round((Math.sqrt(pool[c]) * CELL) / 2))
    // The width of a spot is that of the widest circle clear of walls and ledges that covers it.
    const wide = Math.min(255, Math.round(clear[c] * 2)), reach = Math.floor(clear[c] / CELL)
    for (let q = -reach; q <= reach; q++) for (let p = -reach; p <= reach; p++) if (i + p >= 0 && i + p < SIDE && j + q >= 0 && j + q < SIDE && Math.hypot(p, q) * CELL <= clear[c]) { const o = c + q * SIDE + p; if (room[o] !== 0xffff) planes.width[o] = Math.max(planes.width[o], wide) }
    let walled = 0, seen = 0, all = 0
    for (const [dx, dz] of ray) {
      let most = -Infinity, shut = false
      for (let d = CELL; d <= FAR; d += d < 100 ? CELL : 20) {
        const u = Math.round(i + (dx * d) / CELL), v = Math.round(j + (dz * d) / CELL), g = u < 0 || v < 0 || u >= SIDE || v >= SIDE ? 0 : Math.max(0, high[v * SIDE + u]), weight = d * (d < 100 ? CELL : 20), t = (g - y[c] - EYE) / d
        if (!shut && d <= NIGH && g > y[c] + WALL) { shut = true; walled++ }
        all += weight
        if (t >= most) { most = t; seen += weight }
      }
    }
    planes.shelter[c] = Math.round((100 * walled) / RAYS); planes.view[c] = Math.round((100 * seen) / all)
  }
  return { graph, planes, ends, behind, walk, heights: y }
}
