// The pathability graph of a v15 island, for the viewer's overlay (graph.bin) and the walk gate: each walked room's centre and the ways between rooms, every way routed over the ground as built along floors that stand clear 2 m wide and 2 m tall. design/pocket/16-terrain-v11.md, "The graph".
import { HALF, SWAMP, BIOMES } from '../src/v15/world.js'
import { makeColumn } from '../src/v15/plan.js'
import { boreAt } from '../src/v15/column.js'
import { LAYERS, CLIMB, EXT } from './v15-ground.mjs'

const LIFT = 0.6 // how far (m) over the floor a way is drawn
const TOL = 1 // the tallest step (m) inside a clear 2 m square
const SIGHT = 10 // the longest straight run (floors) a way is drawn as
const ROOMY = 12, NODE = 3 // a node is placed where its room's clear ground runs furthest about it, up to ROOMY m; under NODE m from the edge of it is a tight node (00-requirements.md, nodes)
const STEEP = [Math.tan((20 * Math.PI) / 180), Math.tan((25 * Math.PI) / 180)]
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1]

/** built: everything a walker crosses that is not ground, as { what, a, b } (the line drawn, each [x, y, z]) with ea, eb where its ends meet the ground if not at a and b, and line (points) if it is not drawn straight. slides: one-way descents as [x0, y0, z0, x1, y1, z1]. Returns { data, report }: data is a Float32Array [rooms, ways, boundary segments, slides], then x, y, z, gx, gz per room, then x0, y0, z0, x1, y1, z1 per segment of each kind. report.shut lists each open border with no clear way: its gate (x, z), and tight, the floors under 2 m wide on the one-floor-wide walk across it (none if there is no such walk). */
export function graphOf(plan, G, state, built, slides = []) {
  const { N, H, FLAG, RES } = G, R = plan.rooms, C = makeColumn()
  const col = (id) => Math.floor(id / LAYERS), xOf = (g) => (g % N) * RES - EXT, zOf = (g) => Math.floor(g / N) * RES - EXT
  // Walked floors: the main ground (1), and the crease of a step in it (2): a floor too steep to stand on with main ground within TOL of it on two opposite sides.
  const walk = new Uint8Array(G.M), main = (g, h) => { const q = G.floorNear(g, h, TOL); return q >= 0 && FLAG[q] === 1 && state[q] === 1 ? H[q] : NaN }
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) for (let l = 0; l < LAYERS; l++) {
    const g = j * N + i, id = g * LAYERS + l, h = H[id]
    if (Number.isNaN(h) || G.sea(h) || FLAG[id] === 2) continue
    if (FLAG[id] === 1) { if (state[id] === 1) walk[id] = 1; continue }
    for (const d of [1, N, N + 1, N - 1]) if (Math.abs(main(g + d, h) - main(g - d, h)) <= CLIMB + 0.6) { walk[id] = 2; break }
  }
  // Clear ground: a walked floor inside a 2 m square of walked floors, none a step over TOL from it, each with the walker's headroom over it (the floor scan keeps no floor without).
  const ok = (g, h) => { const q = G.floorNear(g, h, TOL); return q >= 0 && walk[q] > 0 }
  const block = (i, j, h) => ok(j * N + i, h) && ok(j * N + i + 1, h) && ok((j + 1) * N + i, h) && ok((j + 1) * N + i + 1, h)
  const clear = (id) => { const g = col(id), i = g % N, j = Math.floor(g / N), h = H[id]; return walk[id] > 0 && (block(i, j, h) || block(i - 1, j, h) || block(i, j - 1, h) || block(i - 1, j - 1, h)) }
  const yOf = (id) => Math.max(H[id], G.waterOf(col(id))) + LIFT

  // The cheapest walk from src over clear ground to a floor that goal() takes, each step inside one clear square, steep steps dear; null past limit. thin: over any walked floor, one floor wide.
  const hk = [], hv = []
  const push = (k, v) => { let i = hk.push(k) - 1; hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p } hk[i] = k; hv[i] = v }
  const pop = () => { const v = hv[0], k = hk.pop(), w = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = k; hv[i] = w } return v }
  function search(src, goal, hint, limit, thin = false) {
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
        const dist = (q < 4 ? 1 : 1.414) * RES, b = G.floorNear(jj * N + ii, h, CLIMB + 0.3 * dist)
        if (b < 0 || !walk[b]) continue
        const i0 = Math.min(i, ii), j0 = Math.min(j, jj)
        if (!thin && !(q >= 4 ? block(i0, j0, h) : DZ[q] === 0 ? block(i0, j, h) || block(i0, j - 1, h) : block(i, j0, h) || block(i - 1, j0, h))) continue
        const c = ga + dist * (1 + 6 * Math.max(0, Math.abs(H[b] - h) / dist - 0.3))
        if (c >= (best.get(b) ?? Infinity) || c + hint(b) > limit) continue
        best.set(b, c); from.set(b, a); push(c + hint(b), b)
      }
    }
    return null
  }
  const route = (a, b, slack = 60, thin = false) => { const bx = col(b) % N, bz = Math.floor(col(b) / N), hint = (n) => Math.hypot((col(n) % N) - bx, Math.floor(col(n) / N) - bz) * RES; return search(a, (n) => n === b, hint, 2.5 * hint(a) + slack, thin) }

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
  const ways = [], slope = BIOMES.map(() => [0, 0, 0])
  const at = (id) => [xOf(col(id)), yOf(id), zOf(col(id))]
  /** Draw a walk (floors, in order) as straight runs, and tally its grade over each 3 m of it. */
  const draw = (path) => {
    for (let k = 0; k < path.length - 1;) {
      let n = Math.min(path.length - 1, k + SIGHT), pts = null
      for (; n > k + 1 && !(pts = sight(path[k], path[n])); n--);
      let last = at(path[k])
      for (const p of [...(pts ?? []), at(path[n])]) { ways.push(...last, ...p); last = p }
      k = n
    }
    for (let k = 0; k + 3 < path.length; k += 3) {
      let len = 0
      for (let q = k; q < k + 3; q++) len += Math.hypot(xOf(col(path[q + 1])) - xOf(col(path[q])), zOf(col(path[q + 1])) - zOf(col(path[q])))
      const s = Math.abs(H[path[k + 3]] - H[path[k]]) / len, t = slope[G.biome[col(path[k])]]
      t[0] += len; if (s > STEEP[0]) t[1] += len; if (s > STEEP[1]) t[2] += len
    }
  }

  // A room's centre (the overlay's node): its clear top floor with the most clear ground of its room about it (room, to ROOMY m), nearest the middle of them all.
  const NR = R.n, sx = new Float64Array(NR), sz = new Float64Array(NR), sn = new Float64Array(NR), centre = new Int32Array(NR).fill(-1), cd = new Float64Array(NR).fill(-Infinity), roomAt = new Int32Array(N * N).fill(-2)
  const owner = (g) => (roomAt[g] === -2 ? (roomAt[g] = plan.owner(xOf(g), zOf(g))) : roomAt[g])
  const walked = (r) => r >= 0 && !R.rock[r]
  const mine = new Int32Array(N * N).fill(-1), room = new Float32Array(N * N)
  for (let g = 0; g < N * N; g++) { const id = g * LAYERS; if (FLAG[id] === 1 && state[id] === 1 && clear(id)) { const r = owner(g); if (walked(r)) mine[g] = r } }
  // Chamfer distance (m) from each clear floor to the nearest floor not clear or not its room's, forward then back.
  for (let g = 0; g < N * N; g++) room[g] = mine[g] < 0 ? 0 : ROOMY
  for (const [g0, g1, dg] of [[0, N * N, 1], [N * N - 1, -1, -1]]) for (let g = g0; g !== g1; g += dg) {
    if (mine[g] < 0) continue
    for (const [o, w] of [[-dg, RES], [-dg * N, RES], [-dg * (N + 1), 1.414 * RES], [-dg * (N - 1), 1.414 * RES]]) { const h = g + o; if (h >= 0 && h < N * N) room[g] = Math.min(room[g], (mine[h] === mine[g] ? room[h] : 0) + w) }
  }
  for (let g = 0; g < N * N; g++) { const r = mine[g]; if (r >= 0) { sx[r] += xOf(g); sz[r] += zOf(g); sn[r]++ } }
  for (let g = 0; g < N * N; g++) { const r = mine[g]; if (r < 0) continue; const d = room[g] - 0.15 * Math.hypot(xOf(g) - sx[r] / sn[r], zOf(g) - sz[r] / sn[r]); if (d > cd[r]) { cd[r] = d; centre[r] = g * LAYERS } }
  const isCentre = new Map(), rooms = [], tight = []
  for (let r = 0; r < NR; r++) if (centre[r] >= 0) { isCentre.set(centre[r], r); const p = at(centre[r]); rooms.push(p[0], p[1] - LIFT, p[2], R.gx[r], R.gz[r]); if (room[col(centre[r])] < NODE) tight.push({ x: p[0], z: p[2], m: room[col(centre[r])], biome: R.biome[r], cells: R.cells[r] }) }

  // Rooms joined by a drawn way, to tell what the clear graph leaves out.
  const uf = Int32Array.from({ length: NR }, (_, r) => r), find = (r) => { while (uf[r] !== r) r = uf[r] = uf[uf[r]]; return r }
  const report = { rooms: rooms.length / 5, tight, ways: 0, found: 0, shut: [], ends: [], bare: BIOMES.map(() => [0, 0]), slope }
  for (let r = 0; r < NR; r++) if (walked(r) && R.home[r] && centre[r] < 0) { const t = report.bare[R.biome[r]]; t[0]++; t[1] += R.cells[r] }
  // A border walked across: from centre to centre.
  for (const p of plan.pairs) {
    if (!p.open || (p.via === 'water' ? !p.ford : p.via === 'ladder')) continue
    if (centre[p.a] < 0 || centre[p.b] < 0) continue
    const path = route(centre[p.a], centre[p.b])
    if (!path) { report.shut.push({ x: p.s[p.at * 2], z: p.s[p.at * 2 + 1], via: p.via, biome: R.biome[p.a], tight: (route(centre[p.a], centre[p.b], 60, true) ?? []).filter((n) => !clear(n)).map((n) => [xOf(col(n)), zOf(col(n))]) }); continue }
    draw(path); report.ways++; uf[find(p.a)] = find(p.b)
  }
  // The ground as built is walked across borders the plan never opened: one is drawn wherever it joins rooms that nothing drawn so far does.
  for (const p of plan.pairs) {
    if (p.open || p.via === 'ladder' || centre[p.a] < 0 || centre[p.b] < 0 || find(p.a) === find(p.b)) continue
    const path = route(centre[p.a], centre[p.b], 30)
    if (path) { draw(path); report.ways++; report.found++; uf[find(p.a)] = find(p.b) }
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
    if (!pa || !pb) { report.ends.push(`${mid}: no clear ground leads on from its ${pa ? 'far' : 'near'} end`); continue }
    const line = b.line ?? [b.a, b.b]
    for (let q = 0; q + 1 < line.length; q++) ways.push(line[q][0], line[q][1] + LIFT, line[q][2], line[q + 1][0], line[q + 1][1] + LIFT, line[q + 1][2])
    draw(pa); draw(pb); report.ways++
    uf[find(isCentre.get(pa[pa.length - 1]))] = find(isCentre.get(pb[pb.length - 1]))
  }
  // Walked rooms the clear graph does not reach from the start.
  const home = find(plan.owner(plan.start.x, plan.start.z))
  report.off = BIOMES.map(() => [0, 0]); report.offAt = []
  for (let r = 0; r < NR; r++) if (centre[r] >= 0 && find(r) !== home) { const t = report.off[R.biome[r]]; t[0]++; t[1] += R.cells[r]; report.offAt.push({ x: xOf(col(centre[r])), z: zOf(col(centre[r])), cells: R.cells[r], biome: R.biome[r] }) }

  const bounds = boundsOf(plan), flat = slides.flat(), data = new Float32Array(4 + rooms.length + ways.length + bounds.length + flat.length)
  data.set([rooms.length / 5, ways.length / 6, bounds.length / 6, slides.length]); data.set(rooms, 4); data.set(ways, 4 + rooms.length); data.set(bounds, 4 + rooms.length + ways.length); data.set(flat, 4 + rooms.length + ways.length + bounds.length)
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

/** Everything built as graphOf takes it: the plan's bridges, arches, tunnels and standing ladders, and what the repair stage added. ladderLine(L) gives a plan ladder's drawn line. */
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

/** The plan's slides (plan.js, Dunes) on the ground as built: each { line: [x0, y0, z0, x1, y1, z1] from crest to foot, faults }. A slide runs out onto main ground clear of water along its whole foot, and is stepped onto from main ground at its crest. */
export function slidesOf(G, plan, state) {
  const { N, H, FLAG, RES } = G, top = (x, z) => (Math.round((z + EXT) / RES) * N + Math.round((x + EXT) / RES)) * LAYERS
  const main = (x, z) => { const id = top(x, z); return FLAG[id] === 1 && state[id] === 1 && H[id] > G.waterOf(id / LAYERS) }
  return plan.slides.map((D) => {
    const [x0, z0, x1, z1] = D.line, faults = [], name = `slide at ${x0.toFixed(0)}, ${z0.toFixed(0)}`
    let off = 0, on = 0
    for (let q = 0; q < D.feet.length; q += 2) if (!main(D.feet[q], D.feet[q + 1])) off++
    for (let q = 0; q < D.tops.length; q += 2) if (main(D.tops[q], D.tops[q + 1])) on++
    if (off) faults.push(`${name}: ${off} of ${D.feet.length / 2} points along its foot are not main ground`)
    if (!on) faults.push(`${name}: no main ground behind its crest`)
    return { line: [x0, H[top(x0, z0)] + LIFT, z0, x1, H[top(x1, z1)] + LIFT, z1], faults }
  })
}

/** The report as lines, and the faults in it. */
export function tell(report) {
  const lines = [], faults = [], sum = (t, q) => t.reduce((m, v) => m + v[q], 0), all = report.slope.reduce((m, t) => [m[0] + t[0], m[1] + t[1], m[2] + t[2]], [0, 0, 0]), pc = (a, b) => `${((100 * a) / Math.max(b, 1)).toFixed(2)}%`
  lines.push(`clear graph: ${report.rooms} room centres, ${report.ways} ways drawn (${report.found} over borders the plan left shut); ${report.shut.length} open borders with no clear way across, ${report.ends.length} built things with none through or on from an end`)
  lines.push(`  ways by grade over each 3 m: ${(all[0] / 1000).toFixed(1)} km, over 20 degrees ${pc(all[1], all[0])}, over 25 degrees ${pc(all[2], all[0])} (${BIOMES.map((B, b) => `${B.name} ${pc(report.slope[b][1], report.slope[b][0])} / ${pc(report.slope[b][2], report.slope[b][0])}`).join(', ')})`)
  lines.push(`  home rooms with no clear ground: ${sum(report.bare, 0)} (${sum(report.bare, 1)} cells; ${BIOMES.map((B, b) => `${B.name} ${report.bare[b][0]}`).join(', ')})`)
  lines.push(`  rooms the clear graph does not reach: ${sum(report.off, 0)} (${sum(report.off, 1)} cells; ${BIOMES.map((B, b) => `${B.name} ${report.off[b][0]}`).join(', ')})`)
  const shutBy = {}
  for (const s of report.shut) { const k = `${BIOMES[s.biome].name} ${s.via}`; shutBy[k] = (shutBy[k] ?? 0) + 1 }
  if (report.shut.length) lines.push(`  borders with no clear way, by biome and kind: ${Object.entries(shutBy).map(([k, v]) => `${k} ${v}`).join(', ')}`)
  for (const e of report.ends) faults.push(e)
  lines.push(`  nodes under ${NODE} m from the edge of their clear ground: ${report.tight.length} of ${report.rooms}`)
  const off = report.offAt.filter((o) => o.cells >= 3).sort((a, b) => b.cells - a.cells)
  if (off.length) faults.push(`${off.length} rooms of 3 cells or more are reached only over ground under 2 m wide, the largest ${off[0].cells} cells (${BIOMES[off[0].biome].name}) at ${off[0].x}, ${off[0].z}`)
  return { lines, faults }
}
