// Quadric edge collapse (Garland-Heckbert) of one tile's mesh to a target error, with locked vertices that never move or vanish: the tile's border and every open edge, so neighbouring tiles agree at every LOD (09-terrain-v5.md §9 steps 7-8, Seams). Node only.

import { TILE_HSTEP } from '../../src/world/mesh.js'

/** Vertices on an open edge (used by one triangle) or on a cut plane `onPlane(x, y, z)`. */
export function lockedVertices(position, index, onPlane) {
  const V = position.length / 3, locked = new Uint8Array(V), count = new Map()
  for (let f = 0; f < index.length; f += 3) {
    for (let e = 0; e < 3; e++) {
      const a = index[f + e], b = index[f + ((e + 1) % 3)], key = a < b ? a * V + b : b * V + a
      count.set(key, (count.get(key) ?? 0) + 1)
    }
  }
  for (const [key, n] of count) if (n === 1) { locked[Math.floor(key / V)] = 1; locked[key % V] = 1 }
  for (let v = 0; v < V; v++) if (onPlane(position[v * 3], position[v * 3 + 1], position[v * 3 + 2])) locked[v] = 1
  return locked
}

/**
 * The tile-plane vertices that carry a border: endpoints of plane edges used by exactly one triangle, not counting triangles that lie wholly in a plane (a wall there lands in one tile only). `planes` is [{ axis (0 x, 2 z), value }]. Returns { byPlane: per plane the open edges as [a, b] vertex pairs lying on it }.
 */
export function openPlaneEdges(position, index, planes) {
  const V = position.length / 3, on = (v, p) => position[v * 3 + p.axis] === p.value
  const count = new Map(), ends = new Map()
  for (let f = 0; f < index.length; f += 3) {
    const t = [index[f], index[f + 1], index[f + 2]]
    if (planes.some((p) => t.every((v) => on(v, p)))) continue
    for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3], key = a < b ? a * V + b : b * V + a
      count.set(key, (count.get(key) ?? 0) + 1)
      ends.set(key, a < b ? [a, b] : [b, a])
    }
  }
  const open = [...count].filter(([, n]) => n === 1).map(([k]) => ends.get(k))
  return { byPlane: planes.map((p) => open.filter(([a, b]) => on(a, p) && on(b, p))) }
}

/**
 * Thins a tile's plane borders to `tol` metres: each chain of open plane edges is cut at the vertices it must keep (chain ends, vertical edges, tile corners) and Douglas-Peucker'd in (along, y) between them. The choice reads only the vertices' coordinates in a canonical order, so the neighbour tile, which carries the same chain, keeps the same points. A dropped vertex merges into the kept one before it along the chain. Returns { index, dropped } on the same vertex arrays.
 */
export function thinBorders(position, index, planes, tol) {
  const P = position, V = P.length / 3, { byPlane: open } = openPlaneEdges(P, index, planes)
  const on = (v, p) => P[v * 3 + p.axis] === p.value
  const into = new Int32Array(V).fill(-1)
  // Corners of triangles lying wholly in a plane (a cliff face there lands in one tile only) stay: thinning them away collapses the face, which leaves the border vertices beside it unexcused against the neighbour.
  const inWall = new Uint8Array(V)
  for (let f = 0; f < index.length; f += 3) if (planes.some((p) => [0, 1, 2].every((c) => on(index[f + c], p)))) for (let c = 0; c < 3; c++) inWall[index[f + c]] = 1
  planes.forEach((p, k) => {
    const al = 2 - p.axis, adj = new Map()
    for (const [a, b] of open[k]) {
      if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, [])
      adj.get(a).push(b); adj.get(b).push(a)
    }
    // Both tiles judge the values the file stores, so a borderline deviation is judged the same on each side.
    const along = (v) => Math.round(P[v * 3 + al] / TILE_HSTEP) * TILE_HSTEP, y = (v) => Math.round(P[v * 3 + 1] * 100) / 100
    // Kept for good: not exactly two plane neighbours, a corner, a vertical step, a wall corner. Only the plane's own chain decides, so both tiles agree.
    const pinned = (v) => {
      const n = adj.get(v)
      return n.length !== 2 || inWall[v] || planes.filter((q) => on(v, q)).length > 1 || n.some((u) => along(u) === along(v))
    }
    const seen = new Set()
    const starts = [...adj.keys()].filter((v) => adj.get(v).length !== 2).sort((a, b) => along(a) - along(b) || y(a) - y(b))
    for (const s of starts) {
      for (const first of adj.get(s)) {
        if (seen.has(`${s},${first}`)) continue
        const chain = [s]
        let prev = s, cur = first
        for (;;) {
          chain.push(cur)
          const nx = adj.get(cur)
          if (nx.length !== 2) break
          const nxt = nx[0] === prev ? nx[1] : nx[0]
          prev = cur; cur = nxt
        }
        seen.add(`${chain[chain.length - 1]},${chain[chain.length - 2]}`)
        thinChain(chain)
      }
    }
    function thinChain(chain) {
      if (along(chain[0]) > along(chain[chain.length - 1])) chain.reverse()
      const keep = new Uint8Array(chain.length)
      keep[0] = keep[chain.length - 1] = 1
      for (let q = 1; q < chain.length - 1; q++) {
        const mono = along(chain[q - 1]) < along(chain[q]) && along(chain[q]) < along(chain[q + 1])
        if (!mono || pinned(chain[q])) keep[q] = 1
      }
      let a = 0
      while (a < chain.length - 1) {
        let b = a + 1
        while (!keep[b]) b++
        dp(chain, keep, a, b)
        a = b
      }
      let last = chain[0]
      for (let q = 1; q < chain.length; q++) { if (keep[q]) last = chain[q]; else into[chain[q]] = last }
    }
    function dp(chain, keep, a, b) {
      if (b - a < 2) return
      const va = chain[a], vb = chain[b], la = along(va), lb = along(vb)
      let worst = -1, wq = -1
      for (let q = a + 1; q < b; q++) {
        const t = (along(chain[q]) - la) / (lb - la), d = Math.abs(y(chain[q]) - (y(va) + (y(vb) - y(va)) * t))
        if (d > worst) { worst = d; wq = q }
      }
      if (worst <= tol) return
      keep[wq] = 1
      dp(chain, keep, a, wq); dp(chain, keep, wq, b)
    }
  })
  const out = []
  for (let f = 0; f < index.length; f += 3) {
    const a = into[index[f]] >= 0 ? into[index[f]] : index[f], b = into[index[f + 1]] >= 0 ? into[index[f + 1]] : index[f + 1], c = into[index[f + 2]] >= 0 ? into[index[f + 2]] : index[f + 2]
    if (a !== b && b !== c && a !== c) out.push(a, b, c)
  }
  return { index: Uint32Array.from(out), dropped: into.reduce((n, v) => n + (v >= 0 ? 1 : 0), 0) }
}

class Heap {
  constructor() { this.cost = []; this.item = [] }
  get size() { return this.cost.length }
  push(c, it) {
    const { cost, item } = this
    let i = cost.length
    cost.push(c); item.push(it)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (cost[p] <= c) break
      cost[i] = cost[p]; item[i] = item[p]; i = p
    }
    cost[i] = c; item[i] = it
  }
  pop() {
    const { cost, item } = this, top = item[0], c = cost.pop(), it = item.pop()
    const n = cost.length
    if (n) {
      let i = 0
      for (;;) {
        let k = 2 * i + 1
        if (k >= n) break
        if (k + 1 < n && cost[k + 1] < cost[k]) k++
        if (cost[k] >= c) break
        cost[i] = cost[k]; item[i] = item[k]; i = k
      }
      cost[i] = c; item[i] = it
    }
    return top
  }
  peek() { return this.cost[0] }
}

/**
 * `mesh` { position: Float32Array, normal: Int8Array, color: Uint8Array, ground: Uint8Array (4 bytes a vertex; a merged vertex keeps one end's layers), index: Uint32Array }, `locked` per vertex, `planeBits(x, y, z)` the tile planes a point lies on (a bit mask) so no collapse leaves a face lying wholly in a plane, which would close a border edge on one side only. Collapses edges while the area-weighted mean squared distance of the result to the faces it replaces stays under `error` squared (metres). Returns a compacted mesh of the same shape.
 */
export function simplify(mesh, locked, error, planeBits) {
  const V = mesh.position.length / 3
  const pos = Float64Array.from(mesh.position), nrm = Float64Array.from(mesh.normal), col = Float64Array.from(mesh.color), gnd = Uint8Array.from(mesh.ground)
  const F = mesh.index.length / 3, face = Int32Array.from(mesh.index), alive = new Uint8Array(F).fill(1)
  const vf = Array.from({ length: V }, () => []), lock = Uint8Array.from(locked)
  for (let f = 0; f < F; f++) for (let c = 0; c < 3; c++) vf[face[f * 3 + c]].push(f)
  const Q = new Float64Array(V * 10), area = new Float64Array(V), ver = new Uint32Array(V), gone = new Uint8Array(V)

  const faceNormal = (f, out, sub = null) => {
    let a = face[f * 3], b = face[f * 3 + 1], c = face[f * 3 + 2]
    const P = (v) => (sub && v === sub.v ? sub.p : [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]])
    const pa = P(a), pb = P(b), pc = P(c)
    const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2], vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2]
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx
    return Math.hypot(out[0], out[1], out[2])
  }
  const flat = (f, sub) => {
    let bits = 15
    for (let c = 0; c < 3; c++) {
      const v = face[f * 3 + c], p = sub && v === sub.v ? sub.p : [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]
      bits &= planeBits(p[0], p[1], p[2])
    }
    return bits !== 0
  }
  const n3 = [0, 0, 0]
  for (let f = 0; f < F; f++) {
    const len = faceNormal(f, n3)
    if (len === 0) continue
    const A = len / 2, nx = n3[0] / len, ny = n3[1] / len, nz = n3[2] / len, o = face[f * 3] * 3
    const d = -(nx * pos[o] + ny * pos[o + 1] + nz * pos[o + 2]), q = [nx * nx, nx * ny, nx * nz, nx * d, ny * ny, ny * nz, ny * d, nz * nz, nz * d, d * d]
    for (let c = 0; c < 3; c++) {
      const v = face[f * 3 + c]
      for (let k = 0; k < 10; k++) Q[v * 10 + k] += A * q[k]
      area[v] += A
    }
  }
  const err2 = (qa, qb, x, y, z) => {
    const q = (k) => Q[qa * 10 + k] + Q[qb * 10 + k]
    return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9)
  }
  // The cheapest place to put the merged vertex: either end, or their middle; a locked end stays where it is.
  const best = (a, b) => {
    const pa = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], pb = [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]]
    const area2 = Math.max(area[a] + area[b], 1e-9)
    const cands = lock[a] ? [[pa, 0]] : lock[b] ? [[pb, 1]] : [[pa, 0], [pb, 1], [[(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2], 2]]
    let pick = null
    for (const [p, w] of cands) {
      const c = Math.max(0, err2(a, b, p[0], p[1], p[2])) / area2
      if (pick === null || c < pick.c) pick = { c, p, w }
    }
    return pick
  }
  const heap = new Heap()
  const queueEdge = (a, b) => {
    if (a === b || (lock[a] && lock[b])) return
    const { c } = best(a, b)
    heap.push(c, [a, b, ver[a], ver[b]])
  }
  const seen = new Set()
  for (let f = 0; f < F; f++) for (let e = 0; e < 3; e++) {
    const a = face[f * 3 + e], b = face[f * 3 + ((e + 1) % 3)], key = a < b ? a * V + b : b * V + a
    if (seen.has(key)) continue
    seen.add(key)
    queueEdge(a, b)
  }
  const live = (v) => { const l = vf[v].filter((f) => alive[f]); vf[v] = l; return l }
  const o1 = [0, 0, 0], o2 = [0, 0, 0]
  const limit = error * error
  while (heap.size && heap.peek() <= limit) {
    const [a, b, va, vb] = heap.pop()
    if (gone[a] || gone[b] || ver[a] !== va || ver[b] !== vb) continue
    const fa = live(a), fb = live(b), shared = fa.filter((f) => fb.includes(f))
    if (shared.length === 0 || shared.length > 2) continue
    // Link condition: the ends' common neighbours must be exactly the third corners of the shared faces, or the collapse pinches the surface.
    const nbr = (v, fs) => { const s = new Set(); for (const f of fs) for (let c = 0; c < 3; c++) { const u = face[f * 3 + c]; if (u !== v) s.add(u) } return s }
    const na = nbr(a, fa), nb = nbr(b, fb)
    let common = 0
    for (const u of na) if (nb.has(u)) common++
    if (common !== shared.length) continue
    // Where the input is already non-manifold the link condition is not enough: no edge of the merged fan may end up under three faces, which buries a border edge in a fold.
    const fan = new Map()
    for (const f of new Set([...fa, ...fb])) if (!shared.includes(f)) for (let c = 0; c < 3; c++) { const u = face[f * 3 + c]; if (u !== a && u !== b) fan.set(u, (fan.get(u) ?? 0) + 1) }
    if ([...fan.values()].some((n) => n > 2)) continue
    const pick = best(a, b)
    // Reject a collapse that flips or crushes a surviving face.
    let ok = true
    for (const [v, fs] of [[a, fa], [b, fb]]) {
      for (const f of fs) {
        if (shared.includes(f)) continue
        const l1 = faceNormal(f, o1), l2 = faceNormal(f, o2, { v, p: pick.p })
        if (l1 === 0) continue
        if (l2 === 0 || (o1[0] * o2[0] + o1[1] * o2[1] + o1[2] * o2[2]) / (l1 * l2) < 0.2) { ok = false; break }
        if (!flat(f, null) && flat(f, { v, p: pick.p })) { ok = false; break }
      }
      if (!ok) break
    }
    if (!ok) continue
    // Merge b into a.
    for (const f of shared) alive[f] = 0
    for (const f of fb) {
      if (!alive[f]) continue
      for (let c = 0; c < 3; c++) if (face[f * 3 + c] === b) face[f * 3 + c] = a
      vf[a].push(f)
    }
    gone[b] = 1
    pos[a * 3] = pick.p[0]; pos[a * 3 + 1] = pick.p[1]; pos[a * 3 + 2] = pick.p[2]
    for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k]
    area[a] += area[b]
    if (pick.w === 1) {
      for (let c = 0; c < 3; c++) { nrm[a * 3 + c] = nrm[b * 3 + c]; col[a * 3 + c] = col[b * 3 + c] }
      for (let c = 0; c < 4; c++) gnd[a * 4 + c] = gnd[b * 4 + c]
    } else if (pick.w === 2) {
      for (let c = 0; c < 3; c++) { nrm[a * 3 + c] = (nrm[a * 3 + c] + nrm[b * 3 + c]) / 2; col[a * 3 + c] = (col[a * 3 + c] + col[b * 3 + c]) / 2 }
      gnd[a * 4 + 3] = (gnd[a * 4 + 3] + gnd[b * 4 + 3]) >> 1
    }
    lock[a] = lock[a] | lock[b]
    ver[a]++
    const around = new Set()
    for (const f of live(a)) for (let c = 0; c < 3; c++) { const u = face[f * 3 + c]; if (u !== a) around.add(u) }
    for (const u of around) queueEdge(a, u)
  }
  // Compact.
  const map = new Int32Array(V).fill(-1), keepV = []
  const idx = []
  for (let f = 0; f < F; f++) {
    if (!alive[f]) continue
    const a = face[f * 3], b = face[f * 3 + 1], c = face[f * 3 + 2]
    if (a === b || b === c || a === c) continue
    for (const v of [a, b, c]) if (map[v] < 0) { map[v] = keepV.length; keepV.push(v) }
    idx.push(map[a], map[b], map[c])
  }
  const position = new Float32Array(keepV.length * 3), normal = new Int8Array(keepV.length * 3), color = new Uint8Array(keepV.length * 3), ground = new Uint8Array(keepV.length * 4), isLocked = new Uint8Array(keepV.length)
  keepV.forEach((v, s) => {
    for (let c = 0; c < 3; c++) { position[s * 3 + c] = pos[v * 3 + c]; normal[s * 3 + c] = Math.round(nrm[v * 3 + c]); color[s * 3 + c] = Math.round(col[v * 3 + c]) }
    ground.set(gnd.subarray(v * 4, v * 4 + 4), s * 4)
    isLocked[s] = lock[v]
  })
  return { position, normal, color, ground, index: Uint32Array.from(idx), locked: isLocked }
}
