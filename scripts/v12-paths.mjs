// v12 layers 4 and 5 for the bake (design/pocket/17-paths-v11.md): reads the coast ground, buys the network, brushes it into Δ, and lays out the works, the overlay and the report. walk: the land read; plan: the network over the unbrushed land; paths: brushed; clean: the cut-off pieces' own grids too.
import { writeFileSync } from 'node:fs'
import { readLand, N, RES, cx, walkable } from './v12-walk.mjs'
import { placesOf, waysOf, worksOf, purchase, traffic, slidesOf, formOf, cellAt } from './v12-net.mjs'
import { sculpt, lineOf } from './v12-sculpt.mjs'
import { readLift, writeLift } from '../src/v12/lift.js'
import { hash2 } from '../src/v12/noise.js'
import { boreAt } from '../src/v12/column.js'

// The economy's settings (17-paths-v11.md "The dial"): ROCK multiplies cutting ground over 45 degrees; a loop earns DIAL x (metres saved)^1.1 once it saves FLOOR m.
export const ROCK = 4, FLOOR = 30, DIAL = 8, LIFT = 0.4

export function buildNet(world, seed, layer, dir) {
  const S = seed * 7919, t0 = Date.now(), log = []
  const lap = (s) => { log.push(`${s} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); console.log(log[log.length - 1]) }
  const L = readLand(world, 'coast'), P = placesOf(L, S), { places } = P
  lap(`grid: ${L.pieces.length} pieces, ${places.length} candidate places`)
  if (layer === 'walk') return walkOnly(world, L, P, log)
  const ways = waysOf(L, P, ROCK), works = worksOf(L, P, S), cands = [...ways, ...works], opts = { deadEnd: true, floor: FLOOR, dial: DIAL }
  lap(`${ways.length} candidate walks, ${works.length} candidate works`)
  const R = purchase(P, cands, opts)
  // The order gate: the same purchase under five ±1% jitters of every price.
  const spread = [1, 2, 3, 4, 5].map((n) => { const Q = purchase(P, cands, { ...opts, noise: n }); return [Q.money.net / R.money.net - 1, Q.length / R.length - 1] })
  const open = purchase(P, cands, { ...opts, deadEnd: false })
  lap(`purchase: ${R.edges.length} ways; order gate worst money ${(100 * Math.max(...spread.map((s) => Math.abs(s[0])))).toFixed(2)}%, length ${(100 * Math.max(...spread.map((s) => Math.abs(s[1])))).toFixed(2)}%`)

  // Layer 5: each piece of 150 m² or more with no bought place gets its own grid, grown from its largest place over the walks that pay.
  const cut = [], cutWays = [], onCut = new Uint8Array(places.length)
  if (layer === 'clean') {
    const byPiece = new Map()
    for (const p of places) if (!R.bought[p.id] && L.pieces[p.piece] * RES * RES >= 150 && !places.some((q) => R.bought[q.id] && q.piece === p.piece)) { if (!byPiece.has(p.piece)) byPiece.set(p.piece, []); byPiece.get(p.piece).push(p.id) }
    for (const [piece, ids] of byPiece) {
      const set = new Set(ids), got = new Set([ids.reduce((a, b) => (places[b].area > places[a].area ? b : a))])
      for (let grew = true; grew; ) {
        grew = false
        for (const w of ways) if (set.has(w.a) && set.has(w.b) && got.has(w.a) !== got.has(w.b)) { const q = got.has(w.a) ? w.b : w.a; if (places[q].value > w.price) { got.add(q); cutWays.push(w); grew = true } }
      }
      for (const p of got) onCut[p] = 1
      cut.push({ piece, m2: L.pieces[piece] * RES * RES, places: got.size })
    }
    lap(`layer 5: ${cut.length} cut-off pieces of 150 m² or more, ${cut.reduce((n, c) => n + c.places, 0)} places on them joined by ${cutWays.length} ways`)
  }

  const walks = R.edges.filter((e) => e.kind === 'walk')
  if (layer === 'paths' || layer === 'clean') {
    world.grain(0)
    const { delta, stamps } = sculpt([...walks, ...cutWays], (x, z) => world.T(x, z, 'coast'), L)
    const bytes = writeLift(delta)
    writeFileSync(`${dir}/delta.bin`, bytes)
    world.lift(layer, readLift(bytes.buffer))
    lap(`brush: ${stamps} stamps, ${delta.size} blocks of Δ (${(bytes.length / 1e6).toFixed(1)} MB)`)
  }
  world.grain(0)
  const ground = (x, z) => world.T(x, z, layer)

  // The works as built: each bridge's form by its traffic, each end on the ground as it stands.
  const use = traffic(P, R.bought, R.edges, S), workUse = R.edges.map((e, n) => (e.kind === 'walk' ? -1 : use[n])), all = R.edges.map((_, n) => use[n]).sort((a, b) => a - b), busy = all[Math.floor(0.6 * (all.length - 1))] ?? 0
  const bridges = [], arches = [], tunnels = [], ladders = [], kinds = { log: 0, plank: 0, rope: 0, arch: 0 }
  R.edges.forEach((e, n) => {
    if (e.kind === 'walk') return
    const h = hash2(e.a, e.b, S + 95), wide = ((h >>> 8) & 255) / 255, A = [e.A[0], ground(e.A[0], e.A[2]), e.A[2]], B = [e.B[0], ground(e.B[0], e.B[2]), e.B[2]]
    if (e.kind === 'ladder') { const l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]); ladders.push({ a: [A[0], A[1] - 0.3, A[2]], b: [B[0] + (B[0] - A[0]) / l, B[1] + (B[1] - A[1]) / l, B[2] + (B[2] - A[2]) / l] }); return }
    if (e.kind === 'tunnel') { tunnels.push(tunnel(A, B, h, S, ground)); return }
    const kind = formOf(e, workUse[n], busy, L)
    kinds[kind]++
    // Every deck walks 2 m or more: a log is the trunk's diameter, hewn flat on top to 0.83 of it (src/v12/view.js).
    const w = kind === 'log' ? 2.45 + 0.4 * wide : kind === 'arch' ? 2 + wide : kind === 'plank' ? 2 + 0.4 * wide : 2
    if (kind === 'arch') arches.push({ ax: A[0], ay: A[1], az: A[2], bx: B[0], by: B[1], bz: B[2], w, rise: Math.min(Math.max(0.42 * e.l, 3), e.clear - 1.5) })
    else bridges.push({ kind, w, low: kind === 'plank' && e.water, water: e.water ? world.waterAt(0.5 * (A[0] + B[0]), 0.5 * (A[2] + B[2])) : 0, sag: kind === 'rope' ? sagOver(A, B, e.l * (0.03 + 0.03 * (((h >>> 16) & 255) / 255)), ground) : 0, a: A, b: B })
  })
  const slides = slidesOf(L, P, R.bought, R.edges, S)
  lap(`works: ${bridges.length + arches.length} bridges (${JSON.stringify(kinds)}), ${ladders.length} ladders, ${tunnels.length} tunnels; ${slides.length} slides`)

  // The overlay: bought places, the ways along their lines (works as straight spans), slides, and the cut-off grids in purple.
  const rooms = [], blue = [], orange = [], purple = []
  const draw = (out, e) => {
    if (e.kind !== 'walk') { const a = e.A, b = e.B; out.push(a[0], ground(a[0], a[2]) + LIFT, a[2], b[0], ground(b[0], b[2]) + LIFT, b[2]); return }
    const line = lineOf(e.cells).filter((_, m, all) => m % 4 === 0 || m === all.length - 1)
    for (let m = 1; m < line.length; m++) out.push(line[m - 1][0], ground(line[m - 1][0], line[m - 1][1]) + LIFT, line[m - 1][1], line[m][0], ground(line[m][0], line[m][1]) + LIFT, line[m][1])
  }
  for (const p of places) if (R.bought[p.id] || onCut[p.id]) rooms.push(p.x, ground(p.x, p.z), p.z, p.gx, p.gz)
  for (const e of R.edges) draw(blue, e)
  for (const e of cutWays) draw(purple, e)
  for (const s of slides) for (let m = 1; m < s.line.length; m++) { const [a, b] = [s.line[m - 1], s.line[m]]; orange.push(a[0], ground(a[0], a[2]) + LIFT, a[2], b[0], ground(b[0], b[2]) + LIFT, b[2]) }

  // The report: densities per biome patch per sector against Topher's targets, the segment gate, and what stayed off the grid.
  const patch = new Map()
  for (let k = 0; k < N * N; k++) if (L.land[k] === 0) { const key = L.sector[k] * 8 + L.biome[k]; patch.set(key, (patch.get(key) ?? 0) + RES * RES) }
  const patches = [...patch].filter(([, a]) => a >= 10000).map(([k]) => k), count = (list) => { const m = new Map(); for (const [x, z] of list) { const k = cellAt(x, z), key = L.sector[k] * 8 + L.biome[k]; m.set(key, (m.get(key) ?? 0) + 1) } return patches.map((p) => m.get(p) ?? 0) }
  const dens = (v, lo, hi) => `${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)} a patch, ${v.filter((x) => x >= lo && x <= hi).length} of ${v.length} patches in ${lo} to ${hi}`
  const bridgeAt = [...bridges.map((b) => [b.a[0], b.a[2]]), ...arches.map((a) => [a.ax, a.az])], ladderAt = ladders.map((l) => [l.a[0], l.a[2]])
  const seg = segments(walks, ground), offGrid = offReport(L, P, R)
  const n = (k, E = R.edges) => E.filter((e) => e.kind === k).length
  const report = {
    places: { candidates: places.length, bought: R.bought.reduce((a, b) => a + b, 0) },
    ways: { walks: walks.length, km: Math.round(R.length / 100) / 10, roles: R.edges.reduce((m, e) => ((m[e.role] = (m[e.role] ?? 0) + 1), m), {}) },
    works: { bridges: bridges.length + arches.length, kinds, ladders: ladders.length, tunnels: tunnels.length, slides: slides.length },
    density: { patches: patches.length, bridges: dens(count(bridgeAt), 1, 10), ladders: dens(count(ladderAt), 0.5, 2) },
    deadEndOff: { bridges: n('bridge', open.edges), ladders: n('ladder', open.edges), tunnels: n('tunnel', open.edges), places: open.bought.reduce((a, b) => a + b, 0) },
    money: Object.fromEntries(Object.entries(R.money).map(([k, v]) => [k, Math.round(v)])),
    order: spread.map(([m, l]) => [+(100 * m).toFixed(2), +(100 * l).toFixed(2)]),
    segments: seg,
    off: offGrid,
    cut,
    settings: { ROCK, FLOOR, DIAL },
  }
  lap(`segments: ${seg.share20}% of 2 m steps at 20 degrees or less, ${seg.share25}% at 25 or less, steepest ${seg.worst} degrees; ${seg.narrow}% of steps without 2 m of tread under 25 degrees`)
  const graph = { rooms, blue, orange, purple }
  return { graph, bridges, arches, tunnels, ladders, report, log, walks: [...walks, ...cutWays], worn: wornBy([...walks, ...cutWays]), about: `v12, seed ${seed}, ${layer}: ${report.places.bought} places, ${walks.length} walks (${report.ways.km} km), ${report.works.bridges} bridges (${kinds.log} logs, ${kinds.plank} planks, ${kinds.rope} rope, ${kinds.arch} arches), ${ladders.length} ladders, ${tunnels.length} tunnels, ${slides.length} slides${cut.length ? `; ${cut.length} cut-off grids in purple` : ''}` }
}

/** The walk layer's overlay: candidate places, and the outline of every piece with one (blue) or too small for one (purple). */
function walkOnly(world, L, P, log) {
  const { piece, pieces, cls, H } = L, blue = [], purple = [], rooms = []
  const y = (k) => H[k] + LIFT
  for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
    const k = j * N + i
    for (const [q, x0, z0, x1, z1] of [[k - 1, cx(i) - 1, cx(j) - 1, cx(i) - 1, cx(j) + 1], [k - N, cx(i) - 1, cx(j) - 1, cx(i) + 1, cx(j) - 1]]) {
      if (walkable(cls[k]) === walkable(cls[q])) continue
      const w = walkable(cls[k]) ? k : q
      if (pieces[piece[w]] < 3) continue
      ;(pieces[piece[w]] >= 10 ? blue : purple).push(x0, y(w), z0, x1, y(w), z1)
    }
  }
  for (const p of P.places) rooms.push(p.x, p.y, p.z, p.gx, p.gz)
  const big = pieces.filter((n) => n >= 10).length
  return { graph: { rooms, blue, orange: [], purple }, bridges: [], arches: [], tunnels: [], ladders: [], log, walks: [], worn: () => false, report: { pieces: pieces.length, placed: big, places: P.places.length }, about: `v12 walkable ground: ${pieces.length} pieces, ${big} of 40 m² or more (outlined blue, each with a candidate place), smaller ones of 12 m² or more in purple` }
}

/** A tunnel's bore for the field (field.js): its mouths, wander, and the rock over it at 13 stations. */
/** A rope deck's sag, cut so it never dips under the ground: the viewer draws the deck 0.3 m over the line between the ends, less sag × 4t(1 - t). */
function sagOver([ax, ay, az], [bx, by, bz], sag, ground) {
  for (let t = 0.05; t < 1; t += 0.05) sag = Math.min(sag, Math.max(0, (ay + (by - ay) * t + 0.3 - 0.2 - ground(ax + (bx - ax) * t, az + (bz - az) * t)) / (4 * t * (1 - t))))
  return sag
}

function tunnel([ax, ay, az], [bx, by, bz], h, S, ground) {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), t = { ax, ay, az, bx, by, bz, dx: dx / len, dz: dz / len, len, amp: Math.min(4.5, 0.14 * len) * (0.45 + 0.55 * ((h & 255) / 255)), ph: ((h >>> 8) & 1023) / 1023, id: S + 400 + ((h >>> 18) & 4095), end: 4, roof: [] }, O = [0, 0, 0, 0]
  for (let i = 0; i <= 12; i++) { const q = i / 12; boreAt(t, q, O); t.roof.push(ground(ax + t.dx * q * len - t.dz * O[0], az + t.dz * q * len + t.dx * O[0]) - (ay + (by - ay) * q + O[1])) }
  t.roof[0] = t.roof[1] = t.roof[2]; t.roof[12] = t.roof[11] = t.roof[10]
  return t
}

/** The segment gate on the ground as it stands: every 2 m step of every bought walk, its grade, and whether 2 m of tread across it stands under 25 degrees. */
function segments(walks, ground) {
  let n = 0, a20 = 0, a25 = 0, worst = 0, narrow = 0
  const T25 = Math.tan((25 * Math.PI) / 180)
  for (const w of walks) {
    const line = lineOf(w.cells)
    for (let m = 2; m < line.length; m += 2) {
      const [x, z, ux, uz] = line[m], [px, pz] = line[m - 2], g = (Math.atan(Math.abs(ground(x, z) - ground(px, pz)) / Math.hypot(x - px, z - pz)) * 180) / Math.PI
      n++; if (g <= 20) a20++; if (g <= 25) a25++; worst = Math.max(worst, g)
      if (Math.abs(ground(x - uz, z + ux) - ground(x + uz, z - ux)) / 2 > T25) narrow++
    }
  }
  return { steps: n, share20: +((100 * a20) / n).toFixed(1), share25: +((100 * a25) / n).toFixed(1), worst: Math.round(worst), narrow: +((100 * narrow) / n).toFixed(1) }
}

/** What stayed off every grid: walkable ground on pieces with no bought place, by size. */
function offReport(L, P, R) {
  const on = new Set(P.places.filter((p) => R.bought[p.id]).map((p) => p.piece)), sizes = []
  L.pieces.forEach((n, p) => { if (!on.has(p)) sizes.push(n * RES * RES) })
  const total = L.pieces.reduce((a, b) => a + b, 0) * RES * RES, off = sizes.reduce((a, b) => a + b, 0)
  return { share: +((100 * off) / total).toFixed(1), over150: sizes.filter((s) => s >= 150).length, overHectare: sizes.filter((s) => s >= 10000).length, biggest: Math.max(0, ...sizes) }
}

/** Whether (x, z) lies within 1.6 m of a way's line (its 2 m tread and a trunk's girth), for keeping trees off it. */
function wornBy(ways) {
  const R = 1.6, Q = 4, at = new Map(), q = (x, z) => Math.floor(x / Q) * 65536 + Math.floor(z / Q)
  for (const w of ways) for (const [x, z] of lineOf(w.cells)) { const k = q(x, z); if (!at.has(k)) at.set(k, []); at.get(k).push(x, z) }
  return (x, z) => {
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const pts = at.get(q(x + a * Q, z + b * Q))
      if (pts) for (let i = 0; i < pts.length; i += 2) if (Math.hypot(pts[i] - x, pts[i + 1] - z) < R) return true
    }
    return false
  }
}
