// The pathability graph of a v16 island, for the viewer's overlay (graph.bin) and the walk gate. The plan is its authority: a node per walked room, two-way ways over the borders it opened and the things it built, one-way ways down its drops and slides, each routed over the ground as built along floors that stand clear 2 m wide and 2 m tall. Where the ground departs from the plan (a border it shut that is walked, ground reached that the graph does not reach), that is a fault, not a way. design/pocket/22-terrain-v16.md, "Graph".
import { HALF, SWAMP, BIOMES } from '../src/v16/world.js'
import { makeColumn } from '../src/v16/plan.js'
import { boreAt } from '../src/v16/column.js'
import { LAYERS, CLIMB, EXT } from './v16-ground.mjs'

const LIFT = 0.6 // how far (m) over the floor a way is drawn
const TOL = 1 // the tallest step (m) inside a clear 2 m square
const SIGHT = 10 // the longest straight run (floors) a way is drawn as
const ROOMY = 12, NODE = 3 // a node is placed where its room's clear ground runs furthest about it, up to ROOMY m; under NODE m from the edge of it is a tight node (00-requirements.md, nodes)
const STEEP = [Math.tan((20 * Math.PI) / 180), Math.tan((25 * Math.PI) / 180)]
const LEAP = 2.3, RAMP = 0.4 // what a walk may step (m) where the bake looks for a way to widen, and the grade it lays there
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1]

/** built: everything a walker crosses that is not ground, as { what, a, b } (the line drawn, each [x, y, z]) with ea, eb where its ends meet the ground if not at a and b, and line (points) if it is not drawn straight. Returns { data, report }. data is a Float32Array: a header [rooms, main ways, other ways, boundary segments, slides, one-way ways, 0, 0], then x, y, z, gx, gz, main per room, then x0, y0, z0, x1, y1, z1 per segment of each kind in that order. Main is the start's strongly joined set: walked to and back. */
export function graphOf(plan, G, state, built) {
  const { N, H, FLAG, RES } = G, R = plan.rooms
  const col = (id) => Math.floor(id / LAYERS), xOf = (g) => (g % N) * RES - EXT, zOf = (g) => Math.floor(g / N) * RES - EXT
  // Walked floors: standable ground (1), and the crease of a step in it (2): a floor too steep to stand on with standable ground within TOL of it on two opposite sides.
  const walk = new Uint8Array(G.M), stand = (g, h) => { const q = G.floorNear(g, h, TOL); return q >= 0 && FLAG[q] === 1 ? H[q] : NaN }
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) for (let l = 0; l < LAYERS; l++) {
    const g = j * N + i, id = g * LAYERS + l, h = H[id]
    if (Number.isNaN(h) || G.sea(h) || FLAG[id] === 2) continue
    if (FLAG[id] === 1) { walk[id] = 1; continue }
    for (const d of [1, N, N + 1, N - 1]) if (Math.abs(stand(g + d, h) - stand(g - d, h)) <= CLIMB + 0.6) { walk[id] = 2; break }
  }
  // Clear ground: a walked floor inside a 2 m square of walked floors, none a step over TOL from it, each with the walker's headroom over it (the floor scan keeps no floor without).
  const ok = (g, h) => { const q = G.floorNear(g, h, TOL); return q >= 0 && walk[q] > 0 }
  const block = (i, j, h) => ok(j * N + i, h) && ok(j * N + i + 1, h) && ok((j + 1) * N + i, h) && ok((j + 1) * N + i + 1, h)
  const clear = (id) => { const g = col(id), i = g % N, j = Math.floor(g / N), h = H[id]; return walk[id] > 0 && (block(i, j, h) || block(i - 1, j, h) || block(i, j - 1, h) || block(i - 1, j - 1, h)) }
  const yOf = (id) => Math.max(H[id], G.waterOf(col(id))) + LIFT

  // Whether the step from (i, j) to a neighbour (ii, jj) lies inside one clear square.
  const within = (i, j, ii, jj, h) => { const i0 = Math.min(i, ii), j0 = Math.min(j, jj); return i !== ii && j !== jj ? block(i0, j0, h) : j === jj ? block(i0, j, h) || block(i0, j - 1, h) : block(i, j0, h) || block(i - 1, j0, h) }
  // The cheapest walk from src over clear ground to a floor that goal() takes, each step inside one clear square, steep steps dear; null past limit. leap: over any floor, one floor wide, those not walked dear, and up or down steps of so many metres, dear. may(r, s): whether it may step from room r to room s.
  const hk = [], hv = []
  const push = (k, v) => { let i = hk.push(k) - 1; hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p } hk[i] = k; hv[i] = v }
  const pop = () => { const v = hv[0], k = hk.pop(), w = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = k; hv[i] = w } return v }
  function search(src, goal, hint, limit, leap = 0, may = null) {
    const best = new Map([[src, 0]]), from = new Map()
    hk.length = hv.length = 0
    push(hint(src), src)
    while (hk.length) {
      const f = hk[0], a = pop(), ga = best.get(a)
      if (f > ga + hint(a) + 1e-6) continue
      if (goal(a)) { const path = [a]; for (let n = a; from.has(n);) path.push((n = from.get(n))); return path.reverse() }
      const g = col(a), i = g % N, j = Math.floor(g / N), h = H[a]
      for (let q = 0; q < 8; q++) {
        const ii = i + DX[q], jj = j + DZ[q]
        if (ii < 1 || jj < 1 || ii >= N - 2 || jj >= N - 2) continue
        const dist = (q < 4 ? 1 : 1.414) * RES, b = G.floorNear(jj * N + ii, h, Math.max(leap, CLIMB + 0.3 * dist))
        if (b < 0 || (!walk[b] && (!leap || FLAG[b] === 2 || G.sea(H[b]))) || (may && !may(owner(g), owner(col(b))))) continue
        if (!leap && !within(i, j, ii, jj, h)) continue
        const c = ga + dist * (1 + 6 * Math.max(0, Math.abs(H[b] - h) / dist - 0.3)) + (walk[b] ? 0 : 8 * dist) + 30 * Math.max(0, Math.abs(H[b] - h) - CLIMB - 0.3 * dist)
        if (c >= (best.get(b) ?? Infinity) || c + hint(b) > limit) continue
        best.set(b, c); from.set(b, a); push(c + hint(b), b)
      }
    }
    return null
  }
  const toward = (x, z) => (n) => Math.hypot(xOf(col(n)) - x, zOf(col(n)) - z)
  const route = (a, b, slack = 60, leap = 0) => { const hint = toward(xOf(col(b)), zOf(col(b))); return search(a, (n) => n === b, hint, 2.5 * hint(a) + slack, leap) }

  // A straight run from floor p to floor q that stays inside clear squares the whole way: the points along it about 3 m apart, or null.
  const sight = (p, q) => {
    const gp = col(p), gq = col(q), i0 = gp % N, j0 = Math.floor(gp / N), i1 = gq % N, j1 = Math.floor(gq / N), n = Math.ceil(Math.hypot(i1 - i0, j1 - j0) * 2), pts = []
    let h = H[p]
    for (let s = 1; s < n; s++) {
      const fi = i0 + ((i1 - i0) * s) / n, fj = j0 + ((j1 - j0) * s) / n, i = Math.floor(fi), j = Math.floor(fj)
      if (!(block(i, j, h) || (fi === i && block(i - 1, j, h)) || (fj === j && block(i, j - 1, h)) || (fi === i && fj === j && block(i - 1, j - 1, h)))) return null
      const m = G.floorNear(Math.round(fj) * N + Math.round(fi), h, TOL)
      if (m < 0) return null
      h = H[m]
      if (s % 6 === 0 && n - s >= 3) pts.push([fi * RES - EXT, yOf(m), fj * RES - EXT])
    }
    return Math.abs(h - H[q]) <= TOL ? pts : null
  }
  const slope = BIOMES.map(() => [0, 0, 0])
  const at = (id) => [xOf(col(id)), yOf(id), zOf(col(id))]
  /** A walk (floors, in order) as straight runs pushed onto out, its grade tallied over each 3 m of it. */
  const draw = (path, out) => {
    for (let k = 0; k < path.length - 1;) {
      let n = Math.min(path.length - 1, k + SIGHT), pts = null
      for (; n > k + 1 && !(pts = sight(path[k], path[n])); n--);
      let last = at(path[k])
      for (const p of [...(pts ?? []), at(path[n])]) { out.push(...last, ...p); last = p }
      k = n
    }
    for (let k = 0; k + 3 < path.length; k += 3) {
      let len = 0
      for (let q = k; q < k + 3; q++) len += Math.hypot(xOf(col(path[q + 1])) - xOf(col(path[q])), zOf(col(path[q + 1])) - zOf(col(path[q])))
      const s = Math.abs(H[path[k + 3]] - H[path[k]]) / len, t = slope[G.biome[col(path[k])]]
      t[0] += len; if (s > STEEP[0]) t[1] += len; if (s > STEEP[1]) t[2] += len
    }
    return out
  }

  // A room's centre (the overlay's node): its clear floor with the most clear ground of its room about it (room, to ROOMY m), nearest the middle of them all.
  const NR = R.n, sx = new Float64Array(NR), sz = new Float64Array(NR), sn = new Float64Array(NR), centre = new Int32Array(NR).fill(-1), cd = new Float64Array(NR).fill(-Infinity), roomAt = new Int32Array(N * N).fill(-2)
  const owner = (g) => (roomAt[g] === -2 ? (roomAt[g] = plan.owner(xOf(g), zOf(g))) : roomAt[g])
  const walked = (r) => r >= 0 && !R.rock[r]
  const mine = new Int32Array(N * N).fill(-1), room = new Float32Array(N * N)
  // Under an arch or a crag the room's floor is the one the plan laid, not the rock over it.
  const floor = (g) => { const id = g * LAYERS; if (Number.isNaN(H[id + 1])) return id; const h = plan.floorAt(xOf(g), zOf(g)); let best = id; for (let l = 1; l < LAYERS; l++) if (Math.abs(H[id + l] - h) < Math.abs(H[best] - h)) best = id + l; return best }
  for (let g = 0; g < N * N; g++) { const id = floor(g); if (FLAG[id] === 1 && clear(id)) { const r = owner(g); if (walked(r)) mine[g] = r } }
  // Chamfer distance (m) from each clear floor to the nearest floor not clear or not its room's, forward then back.
  for (let g = 0; g < N * N; g++) room[g] = mine[g] < 0 ? 0 : ROOMY
  for (const [g0, g1, dg] of [[0, N * N, 1], [N * N - 1, -1, -1]]) for (let g = g0; g !== g1; g += dg) {
    if (mine[g] < 0) continue
    for (const [o, w] of [[-dg, RES], [-dg * N, RES], [-dg * (N + 1), 1.414 * RES], [-dg * (N - 1), 1.414 * RES]]) { const h = g + o; if (h >= 0 && h < N * N) room[g] = Math.min(room[g], (mine[h] === mine[g] ? room[h] : 0) + w) }
  }
  for (let g = 0; g < N * N; g++) { const r = mine[g]; if (r >= 0) { sx[r] += xOf(g); sz[r] += zOf(g); sn[r]++ } }
  for (let g = 0; g < N * N; g++) { const r = mine[g]; if (r < 0) continue; const d = room[g] - 0.15 * Math.hypot(xOf(g) - sx[r] / sn[r], zOf(g) - sz[r] / sn[r]); if (d > cd[r]) { cd[r] = d; centre[r] = floor(g) } }
  const isCentre = new Map(), tight = []
  for (let r = 0; r < NR; r++) if (centre[r] >= 0) { isCentre.set(centre[r], r); const p = at(centre[r]); if (room[col(centre[r])] < NODE) tight.push({ x: p[0], z: p[2], m: room[col(centre[r])], biome: R.biome[r], cells: R.cells[r] }) }

  // Two-way: rooms joined by a drawn way. One-way: edges between rooms, hi to lo.
  const uf = Int32Array.from({ length: NR }, (_, r) => r), find = (r) => { while (uf[r] !== r) r = uf[r] = uf[uf[r]]; return r }
  const twoWay = [], oneWay = [], down = []
  const report = { rooms: isCentre.size, tight, ways: 0, drops: 0, slides: 0, found: [], pinches: [], shut: [], ends: [], bare: BIOMES.map(() => [0, 0]), slope }
  for (let r = 0; r < NR; r++) if (walked(r) && R.home[r] && centre[r] < 0) { const t = report.bare[R.biome[r]]; t[0]++; t[1] += R.cells[r] }
  /** Notes where a thin walk leaves the clear ground, or must to lie no steeper than RAMP: [x, z, the height it should have] each. */
  const pinch = (path) => {
    if (!path) return
    const y = path.map((n) => H[n]), run = path.map((n, k) => (k ? Math.hypot(xOf(col(n)) - xOf(col(path[k - 1])), zOf(col(n)) - zOf(col(path[k - 1]))) : 0))
    for (let it = 0; it < 400; it++) { let most = 0; for (let k = 1; k < y.length; k++) { const d = y[k] - y[k - 1], over = Math.abs(d) - RAMP * run[k]; if (over > 0) { most = Math.max(most, over); y[k] -= Math.sign(d) * over / 2; y[k - 1] += Math.sign(d) * over / 2 } } if (most < 0.02) break }
    const cut = path.map((n, k) => { if (!k) return false; const a = col(path[k - 1]), b = col(n); return !within(a % N, Math.floor(a / N), b % N, Math.floor(b / N), H[path[k - 1]]) })
    path.forEach((n, k) => { if (!clear(n) || cut[k] || cut[k + 1] || Math.abs(y[k] - H[n]) > 0.3) report.pinches.push([xOf(col(n)), zOf(col(n)), y[k]]) })
  }
  // A border the plan opened: from centre to centre.
  for (const p of plan.pairs) {
    if (!p.open || (p.via === 'water' ? !p.ford : p.via === 'ladder')) continue
    if (centre[p.a] < 0 || centre[p.b] < 0) continue
    const path = route(centre[p.a], centre[p.b])
    if (!path && p.tight) continue // the plan never counted on it
    if (!path) pinch(route(centre[p.a], centre[p.b], 250, LEAP))
    if (!path) { report.shut.push({ x: p.s[p.at * 2], z: p.s[p.at * 2 + 1], via: p.via, biome: R.biome[p.a], a: p.a, b: p.b }); continue }
    twoWay.push({ r: p.a, segs: draw(path, []) }); report.ways++; uf[find(p.a)] = find(p.b)
  }
  // Something built: its own line, and the clear ground from each end to the nearest room centre.
  const snap = (e) => {
    let best = -1, bd = Infinity
    const i = Math.round((e[0] + EXT) / RES), j = Math.round((e[2] + EXT) / RES)
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const q = G.floorNear((j + dj) * N + i + di, e[1], 1.5); if (q >= 0 && clear(q)) { const d = Math.hypot(di, dj) + Math.abs(H[q] - e[1]); if (d < bd) { bd = d; best = q } } }
    return best
  }
  for (const b of built) {
    const na = snap(b.ea ?? b.a), nb = snap(b.eb ?? b.b), mid = `${b.what} at ${((b.a[0] + b.b[0]) / 2).toFixed(0)}, ${((b.a[2] + b.b[2]) / 2).toFixed(0)}`
    const pa = na < 0 ? null : search(na, (n) => isCentre.has(n), () => 0, 150), pb = nb < 0 ? null : search(nb, (n) => isCentre.has(n), () => 0, 150)
    if (!pa || !pb) { for (const n of [pa ? -1 : na, pb ? -1 : nb]) if (n >= 0) pinch(search(n, (q) => isCentre.has(q), () => 0, 150, LEAP)); report.ends.push(`${mid}: no clear ground leads on from its ${pa ? 'far' : 'near'} end`); continue }
    const segs = [], line = b.line ?? [b.a, b.b]
    for (let q = 0; q + 1 < line.length; q++) segs.push(line[q][0], line[q][1] + LIFT, line[q][2], line[q + 1][0], line[q + 1][1] + LIFT, line[q + 1][2])
    draw(pa, segs); draw(pb, segs); report.ways++
    const ra = isCentre.get(pa[pa.length - 1]), rb = isCentre.get(pb[pb.length - 1])
    twoWay.push({ r: ra, segs }); uf[find(ra)] = find(rb)
  }
  // A clear walk from a room's centre to its own ground near (x, z), or null.
  const edgeOf = (r, x, z) => { if (centre[r] < 0) return null; const p = search(centre[r], (n) => owner(col(n)) === r && Math.hypot(xOf(col(n)) - x, zOf(col(n)) - z) <= 3, toward(x, z), 2.5 * toward(x, z)(centre[r]) + 40); return p }
  // A drop the plan made (00-requirements.md, Drops), where its rooms are not already joined both ways: one per pair of joined sets, hi to lo.
  const dropped = new Set()
  for (const d of plan.drops) {
    if (centre[d.a] < 0 || centre[d.b] < 0 || find(d.a) === find(d.b) || dropped.has(`${find(d.a)} ${find(d.b)}`)) continue
    const pa = edgeOf(d.a, d.x + d.nx * 1.5, d.z + d.nz * 1.5), pb = edgeOf(d.b, d.x - d.nx * 1.5, d.z - d.nz * 1.5)
    if (!pa || !pb) continue
    const segs = draw(pa, []), lip = at(pa[pa.length - 1]), foot = at(pb[pb.length - 1])
    segs.push(...lip, ...foot); draw(pb.reverse(), segs)
    oneWay.push({ segs }); down.push([d.a, d.b]); dropped.add(`${find(d.a)} ${find(d.b)}`); report.drops++
  }
  // A slide (plan.slides): a dune's slip face or a chute, hi to lo; a dune's rooms are those at its crest and its foot.
  const slides = []
  for (const D of plan.slides) {
    const [x0, z0, x1, z1] = D.line, hi = D.chute ? D.a : plan.owner(D.tops[0], D.tops[1]), lo = D.chute ? D.b : plan.owner(D.feet[0], D.feet[1])
    if (D.path) for (let q = 0; q + 5 < D.path.length; q += 3) slides.push(D.path[q], D.path[q + 1] + LIFT, D.path[q + 2], D.path[q + 3], D.path[q + 4] + LIFT, D.path[q + 5])
    const top = G.floorNear(Math.round((z0 + EXT) / RES) * N + Math.round((x0 + EXT) / RES), plan.floorAt(x0, z0), 3), foot = G.floorNear(Math.round((z1 + EXT) / RES) * N + Math.round((x1 + EXT) / RES), plan.floorAt(x1, z1), 3)
    if (!D.path) slides.push(x0, (top >= 0 ? H[top] : plan.floorAt(x0, z0)) + LIFT, z0, x1, (foot >= 0 ? H[foot] : plan.floorAt(x1, z1)) + LIFT, z1)
    if (hi >= 0 && lo >= 0 && hi !== lo) { down.push([hi, lo]); report.slides++ }
  }
  // The ground walks across a border the plan left shut, joining rooms nothing drawn so far joins: a fault, not a way.
  for (const p of plan.pairs) {
    if (p.open || p.via === 'ladder' || centre[p.a] < 0 || centre[p.b] < 0 || find(p.a) === find(p.b)) continue
    const path = route(centre[p.a], centre[p.b], 30)
    if (!path) continue
    // The leak: the first step from one room's ground to another's that nothing joins, and the most it climbs or drops from one floor to the next within 5 floors of there.
    let k = 1, u = p.a, v = p.b
    for (let q = 1; q < path.length; q++) { const s = owner(col(path[q - 1])), t = owner(col(path[q])); if (s !== t && s >= 0 && t >= 0 && find(s) !== find(t)) { k = q; u = s; v = t; break } }
    const near = path.slice(Math.max(0, k - 6), k + 6)
    report.found.push({ x: xOf(col(path[k])), y: H[path[k]], z: zOf(col(path[k])), biome: R.biome[u], a: u, b: v, open: plan.pairs.some((o) => o.open && ((o.a === u && o.b === v) || (o.a === v && o.b === u))), rise: Math.max(...near.slice(1).map((n, q) => Math.abs(H[n] - H[near[q]]))) })
  }

  // The borders the plan opened, and a room's right to step over one.
  const opened = new Set(plan.pairs.filter((p) => p.open).map((p) => Math.min(p.a, p.b) * NR + Math.max(p.a, p.b))), may = (r, s) => r === s || Math.max(r, s) >= NR - plan.ribbons.length || opened.has(Math.min(r, s) * NR + Math.max(r, s))
  // Two sets of rooms with an open border between them that only a longer clear walk crosses: from centre to centre, round by any border the plan opened.
  report.shut = report.shut.filter((s) => {
    if (find(s.a) === find(s.b)) return true
    const goal = toward(xOf(col(centre[s.b])), zOf(col(centre[s.b]))), path = search(centre[s.a], (n) => n === centre[s.b], goal, 2.5 * goal(centre[s.a]) + 400, 0, may)
    if (!path) return true
    twoWay.push({ r: s.a, segs: draw(path, []) }); report.ways++; uf[find(s.a)] = find(s.b)
    return false
  })

  // Main: the sets of rooms joined both ways that the start reaches and gets back from, over the one-way edges.
  const startSet = find(plan.owner(plan.start.x, plan.start.z)), fwd = new Set([startSet]), back = new Set([startSet])
  for (let more = true; more;) { more = false; for (const [a, b] of down) { if (fwd.has(find(a)) && !fwd.has(find(b))) { fwd.add(find(b)); more = true } if (back.has(find(b)) && !back.has(find(a))) { back.add(find(a)); more = true } } }
  const isMain = (r) => r >= 0 && fwd.has(find(r)) && back.has(find(r))
  // Ground the walker reaches (the flood's main, state 1) in rooms that are not main: the graph does not hold it.
  report.off = BIOMES.map(() => [0, 0]); report.offAt = []
  const offCells = new Float64Array(NR)
  for (let g = 0; g < N * N; g++) { const id = g * LAYERS; if (FLAG[id] === 1 && state[id] === 1) { const r = owner(g); if (walked(r) && !isMain(r)) offCells[r] += RES * RES } }
  // Such a set of rooms is joined to main by ground too narrow for a way: the nearest walk to main over borders the plan opened says where.
  const sought = new Set()
  for (const r of offCells.keys()) if (offCells[r] >= 25 && centre[r] >= 0 && !sought.has(find(r))) { sought.add(find(r)); pinch(search(centre[r], (n) => isCentre.has(n) && isMain(isCentre.get(n)), () => 0, 500, LEAP, may)) }
  for (let r = 0; r < NR; r++) if (offCells[r] > 0) { const t = report.off[R.biome[r]]; t[0]++; t[1] += offCells[r]; report.offAt.push({ x: sx[r] / Math.max(1, sn[r]), z: sz[r] / Math.max(1, sn[r]), m2: offCells[r], biome: R.biome[r], hasNode: centre[r] >= 0 }) }
  report.main = 0
  const rooms = []
  for (let r = 0; r < NR; r++) if (centre[r] >= 0) { const p = at(centre[r]), m = isMain(r) ? 1 : 0; report.main += m; rooms.push(p[0], p[1] - LIFT, p[2], R.gx[r], R.gz[r], m) }
  const mainWays = twoWay.filter((w) => isMain(w.r)).flatMap((w) => w.segs), otherWays = twoWay.filter((w) => !isMain(w.r)).flatMap((w) => w.segs), oneWays = oneWay.flatMap((w) => w.segs)
  const bounds = boundsOf(plan), parts = [rooms, mainWays, otherWays, bounds, slides, oneWays], data = new Float32Array(8 + parts.reduce((m, p) => m + p.length, 0))
  data.set([rooms.length / 6, mainWays.length / 6, otherWays.length / 6, bounds.length / 6, slides.length / 6, oneWays.length / 6, 0, 0])
  let o = 8
  for (const part of parts) { data.set(part, o); o += part.length }
  return { data, report }
}

/** Sector boundaries as segments (x, y, z, x, y, z) just over the ground: across each atlas corner where sectors meet on land, from the middle of one edge between two of them to the next. */
export function boundsOf(plan) {
  const R = plan.rooms, C = makeColumn(), { n: AN, res: AR, sector } = plan.world.atlas, bounds = []
  const height = (x, z) => { plan.column(x, z, C); const r = C.r[0]; return (r >= 0 && R.biome[r] === SWAMP ? Math.max(C.f[0], R.water[r]) : C.f[0]) + LIFT }
  const sec = (i, j) => (i < 0 || j < 0 || i >= AN || j >= AN ? -1 : sector[j * AN + i])
  const split = (a, b) => a >= 0 && b >= 0 && a !== b
  for (let j = 1; j < AN; j++) for (let i = 1; i < AN; i++) {
    const x = -HALF + i * AR, z = -HALF + j * AR, nw = sec(i - 1, j - 1), ne = sec(i, j - 1), sw = sec(i - 1, j), se = sec(i, j), mids = []
    if (split(nw, ne)) mids.push([x, z - AR / 2])
    if (split(sw, se)) mids.push([x, z + AR / 2])
    if (split(nw, sw)) mids.push([x - AR / 2, z])
    if (split(ne, se)) mids.push([x + AR / 2, z])
    const ends = mids.length === 2 ? [mids] : mids.map((m) => [m, [x, z]])
    for (const [p, q] of ends) bounds.push(p[0], height(p[0], p[1]), p[1], q[0], height(q[0], q[1]), q[1])
  }
  return bounds
}

/** Everything built as graphOf takes it: the plan's bridges, arches, tunnels and standing ladders. ladderLine(L) gives a plan ladder's drawn line. */
export function builtOf(plan, ladderLine) {
  const out = []
  for (const L of plan.ladders) if (!L.off) out.push({ what: 'ladder', ...ladderLine(L), ea: [L.x - L.nx * 1.5, L.y0, L.z - L.nz * 1.5], eb: [L.x + L.nx * 1.5, L.y1, L.z + L.nz * 1.5] })
  for (const b of [...plan.bridges, ...plan.arches]) { const ux = b.bx - b.ax, uz = b.bz - b.az, l = Math.hypot(ux, uz); out.push({ what: b.kind, a: [b.ax, b.ay, b.az], b: [b.bx, b.by, b.bz], ea: [b.ax - (ux / l) * 1.2, b.ay, b.az - (uz / l) * 1.2], eb: [b.bx + (ux / l) * 1.2, b.by, b.bz + (uz / l) * 1.2] }) }
  const O = [0, 0, 0, 0]
  // A tunnel is drawn down the middle of its bore; the walk gate checks the bore itself, which the ground lattice does not hold.
  const bore = (t) => { const n = Math.max(1, Math.round(t.len / 4)), pts = []; for (let k = 0; k <= n; k++) { const q = k / n, s = q * t.len; boreAt(t, q, O); pts.push([t.ax + t.dx * s - t.dz * O[0], t.ay + (t.by - t.ay) * q + O[1], t.az + t.dz * s + t.dx * O[0]]) } return pts }
  for (const t of plan.tunnels) out.push({ what: 'tunnel', line: bore(t), a: [t.ax, t.ay, t.az], b: [t.bx, t.by, t.bz], ea: [t.ax - t.dx * 2.5, t.ay, t.az - t.dz * 2.5], eb: [t.bx + t.dx * 2.5, t.by, t.bz + t.dz * 2.5] })
  return out
}

/** The report as lines, and the faults in it. */
export function tell(report) {
  const lines = [], faults = [], sum = (t, q) => t.reduce((m, v) => m + v[q], 0), all = report.slope.reduce((m, t) => [m[0] + t[0], m[1] + t[1], m[2] + t[2]], [0, 0, 0]), pc = (a, b) => `${((100 * a) / Math.max(b, 1)).toFixed(2)}%`
  lines.push(`graph: ${report.rooms} room nodes, ${report.main} main; ${report.ways} two-way ways, ${report.drops} drops and ${report.slides} slides one-way; ${report.shut.length} open borders with no clear way across, ${report.ends.length} built things with none through or on from an end`)
  lines.push(`  ways by grade over each 3 m: ${(all[0] / 1000).toFixed(1)} km, over 20 degrees ${pc(all[1], all[0])}, over 25 degrees ${pc(all[2], all[0])} (${BIOMES.map((B, b) => `${B.name} ${pc(report.slope[b][1], report.slope[b][0])} / ${pc(report.slope[b][2], report.slope[b][0])}`).join(', ')})`)
  lines.push(`  home rooms with no clear ground: ${sum(report.bare, 0)} (${sum(report.bare, 1)} cells; ${BIOMES.map((B, b) => `${B.name} ${report.bare[b][0]}`).join(', ')})`)
  lines.push(`  reached ground in rooms the graph does not hold as main: ${sum(report.off, 0)} rooms, ${Math.round(sum(report.off, 1))} m2 (${BIOMES.map((B, b) => `${B.name} ${Math.round(report.off[b][1])}`).join(', ')})`)
  const shutBy = {}
  for (const s of report.shut) { const k = `${BIOMES[s.biome].name} ${s.via}`; shutBy[k] = (shutBy[k] ?? 0) + 1 }
  if (report.shut.length) lines.push(`  borders with no clear way, by biome and kind: ${Object.entries(shutBy).map(([k, v]) => `${k} ${v}`).join(', ')}`)
  for (const e of report.ends) faults.push(e)
  lines.push(`  nodes under ${NODE} m from the edge of their clear ground: ${report.tight.length} of ${report.rooms}`)
  if (report.found.length) faults.push(`${report.found.length} borders the plan shut are walked both ways, joining rooms the graph does not, e.g. ${report.found.slice(0, 4).map((f) => `${f.x.toFixed(0)}, ${f.z.toFixed(0)}`).join('; ')}`)
  const off = report.offAt.filter((o) => o.m2 >= 25).sort((a, b) => b.m2 - a.m2)
  if (off.length) faults.push(`${off.length} rooms hold 25 m2 or more of reached ground outside the graph's main, the largest ${Math.round(off[0].m2)} m2 (${BIOMES[off[0].biome].name}) at ${off[0].x.toFixed(0)}, ${off[0].z.toFixed(0)}`)
  return { lines, faults }
}
