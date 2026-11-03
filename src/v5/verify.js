// The landform lab's gate (bible §9 build step 2): walk the meshed field as the body can and check that it reaches exactly what the walk graph says, steps only in the allowed bands, and never strays off the intended floor. Three-free.
import { KIND, MOVE } from './sculpt.js'
import { hop } from './move.js'

// Directed: which edge kinds can be walked b to a as well as a to b.
const BOTH = new Set(['path', 'hidden', 'bridge', 'ladder'])

// The crossing in column (x, z) between heights y and y + 1, by bisection on the field: near a floor's edge the field is a min of two terms, and interpolating the lattice puts the surface up to 0.7 m off.
function crossing(field, x, y, z) {
  let a = y, b = y + 1
  const rockLow = field.at(x, a, z) >= 0
  for (let s = 0; s < 8; s++) {
    const m = (a + b) / 2
    if ((field.at(x, m, z) >= 0) === rockLow) a = m; else b = m
  }
  return (a + b) / 2
}

/** Every surface in each lattice column the body might stand on: tops of rock with at least MOVE.head of air above, flagged where too steep. Thicket columns hold none. */
export function spans(field, grid) {
  const { n, N, ny, yMin, kind } = field
  const start = new Int32Array(N + 1), top = [], ceil = []
  for (let k = 0; k < N; k++) {
    start[k] = top.length
    if (kind[k] === KIND.THICKET) continue
    const b = k * ny, x = k % n, z = (k / n) | 0
    for (let y = 0; y < ny - 1; y++) {
      if (!(grid[b + y] >= 0 && grid[b + y + 1] < 0)) continue
      const s = crossing(field, x, yMin + y, z)
      let c = Infinity
      for (let u = y + 1; u < ny - 1; u++) {
        if (grid[b + u] < 0 && grid[b + u + 1] >= 0) { c = crossing(field, x, yMin + u, z); break }
      }
      if (c - s >= MOVE.head) { top.push(s); ceil.push(c) }
    }
  }
  start[N] = top.length
  const sp = { start, top: new Float32Array(top), ceil: new Float32Array(ceil), n }
  // A slide: a top whose flatter neighbour along each axis still leaves it steeper than 45 degrees, as on a cliff's sloped face. The body slides off it, so it is neither walked nor a step.
  sp.slide = new Uint8Array(top.length)
  const rise = (k, q, h) => {
    if (q < 0 || q >= N) return Infinity
    let d = Infinity
    for (let t = start[q]; t < start[q + 1]; t++) d = Math.min(d, Math.abs(sp.top[t] - h))
    return d
  }
  for (let k = 0; k < N; k++) {
    const x = k % n
    for (let s = start[k]; s < start[k + 1]; s++) {
      const h = sp.top[s]
      const gx = Math.min(x < n - 1 ? rise(k, k + 1, h) : Infinity, x > 0 ? rise(k, k - 1, h) : Infinity), gz = Math.min(rise(k, k + n, h), rise(k, k - n, h))
      sp.slide[s] = Math.hypot(gx, gz) > 1 ? 1 : 0
    }
  }
  return sp
}

// The span in column (x, z) nearest height y, within `tol`; -1 if none.
function spanNear(sp, x, z, y, tol) {
  const k = Math.round(z) * sp.n + Math.round(x)
  let best = -1, bd = tol
  for (let s = sp.start[k]; s < sp.start[k + 1]; s++) {
    const d = Math.abs(sp.top[s] - y)
    if (d <= bd) { bd = d; best = s }
  }
  return best
}

/** Walks the field from every node and compares with the graph. Returns the counts the gate checks and the spots behind them. */
export function verify(field, grid) {
  const { lab, n, D, F, kind, deckY, links } = field
  const sp = spans(field, grid)
  const col = new Int32Array(sp.top.length)
  for (let k = 0; k < n * n; k++) for (let s = sp.start[k]; s < sp.start[k + 1]; s++) col[s] = k
  const floorAt = (x, z) => F[Math.round(z) * n + Math.round(x)]

  const nodeSpan = new Map()
  for (const d of lab.nodes) {
    const s = spanNear(sp, d.at[0], d.at[1], floorAt(d.at[0], d.at[1]), 0.6)
    if (s < 0) throw new Error(`node ${d.id}: no standable span at its centre`)
    nodeSpan.set(d.id, s)
  }
  // Ladders and ropes: a hop between the floors 3 m either side of the cliff at the edge's gap.
  const hops = new Map()
  const link = (a, b) => { if (!hops.has(a)) hops.set(a, []); hops.get(a).push(b) }
  for (const { e, gap } of links) {
    if (e.kind !== 'ladder' && e.kind !== 'rope') continue
    const ax = gap.x - gap.nx * 3, az = gap.z - gap.nz * 3, bx = gap.x + gap.nx * 3, bz = gap.z + gap.nz * 3
    const sa = spanNear(sp, ax, az, floorAt(ax, az), 0.6), sb = spanNear(sp, bx, bz, floorAt(bx, bz), 0.6)
    if (sa < 0 || sb < 0) throw new Error(`edge ${e.a}-${e.b} (${e.kind}): no span on its ${sa < 0 ? e.a : e.b} side`)
    const aHigh = sp.top[sa] > sp.top[sb]
    if (e.kind === 'ladder') { link(sa, sb); link(sb, sa) } else link(aHigh ? sa : sb, aHigh ? sb : sa)
  }

  const NB = [1, -1, n, -n]
  // The body as it starts out, under move.js's rule: dry, so terra's water is not yet in the walk.
  const DRY = { parasail: false, swim: false }, A = { top: 0, ceil: 0, slide: 0, water: null }, B = { top: 0, ceil: 0, slide: 0, water: null }
  function flood(from) {
    const seen = new Uint8Array(sp.top.length), queue = [from]
    seen[from] = 1
    while (queue.length) {
      const s = queue.pop(), k = col[s], x = k % n
      A.top = sp.top[s]; A.ceil = sp.ceil[s]
      for (const o of NB) {
        const q = k + o
        if (q < 0 || q >= n * n || (o === 1 && x === n - 1) || (o === -1 && x === 0)) continue
        for (let t = sp.start[q]; t < sp.start[q + 1]; t++) {
          if (seen[t]) continue
          B.top = sp.top[t]; B.ceil = sp.ceil[t]; B.slide = sp.slide[t]
          if (!hop(A, B, DRY).ok) continue
          seen[t] = 1
          queue.push(t)
        }
      }
      for (const t of hops.get(s) || []) if (!seen[t]) { seen[t] = 1; queue.push(t) }
    }
    return seen
  }

  const out = new Map(lab.nodes.map((d) => [d.id, []]))
  for (const e of lab.edges) { out.get(e.a).push(e.b); if (BOTH.has(e.kind)) out.get(e.b).push(e.a) }
  const closure = (id) => {
    const seen = new Set([id]), st = [id]
    while (st.length) for (const m of out.get(st.pop())) if (!seen.has(m)) { seen.add(m); st.push(m) }
    return seen
  }

  const mismatches = [], reached = new Uint8Array(sp.top.length)
  for (const d of lab.nodes) {
    const seen = flood(nodeSpan.get(d.id)), want = closure(d.id)
    for (let s = 0; s < seen.length; s++) reached[s] |= seen[s]
    for (const m of lab.nodes) {
      const got = seen[nodeSpan.get(m.id)] === 1
      if (got !== want.has(m.id)) mismatches.push(`${d.id} ${got ? 'reaches' : 'cannot reach'} ${m.id}`)
    }
  }

  // A step between neighbouring columns that the generator promises never to make, beside anywhere the body can stand.
  const forbidden = [], leaks = []
  for (let s = 0; s < reached.length; s++) {
    if (!reached[s]) continue
    const k = col[s], h = sp.top[s], x = k % n, z = (k / n) | 0
    if (D[k] > 1.5 && !(deckY[k] === deckY[k] && Math.abs(deckY[k] - h) < 0.5) && !field.inCave(x, z)) leaks.push([x, h, z])
    for (const o of NB) {
      const q = k + o
      if (q < 0 || q >= n * n || (o === 1 && x === n - 1) || (o === -1 && x === 0)) continue
      for (let t = sp.start[q]; t < sp.start[q + 1]; t++) {
        const dh = sp.top[t] - h
        if (sp.slide[t]) continue
        if ((Math.abs(dh) > MOVE.step && Math.abs(dh) < MOVE.ledge) || (dh < -MOVE.safe && dh > -MOVE.death)) forbidden.push([x, h, z, +dh.toFixed(2)])
      }
    }
  }
  // Floor the walk never reaches: every area is meant to be walked, high and low.
  const stranded = []
  let floor = 0
  for (let k = 0; k < n * n; k++) {
    if (kind[k] !== KIND.FLOOR) continue
    floor++
    let got = false
    for (let s = sp.start[k]; s < sp.start[k + 1] && !got; s++) got = reached[s] === 1 && Math.abs(sp.top[s] - F[k]) < 0.6
    if (!got) stranded.push([k % n, F[k], (k / n) | 0])
  }
  let reachedCount = 0
  for (const r of reached) reachedCount += r
  return { spans: sp, nodeSpan, reached, reachedCount, mismatches, forbidden, leaks, stranded, floor }
}
