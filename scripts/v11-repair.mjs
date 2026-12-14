// The v11 repair stage, run on the ground as built. Stray ground (a ledge or bench that is no room's floor) that traps a walker loses the relief that made it (a plain). Where a place lies cut off a few metres from the main ground and about level with it, the faces between are kept from standing forward (a neck), and so are the faces that pinch an open border under 2 m wide. A plan ladder with no ground at an end is dropped, and so is a ladder or swamp deck the ground walks round. Then every trap left gets a way out, and a cut-off place gets a way both ways only if it is worth what the link costs by the plan's own prices: a ladder up the built face, or a log or plank walk over a gap, each checked against the floors it stands on, the air it passes through, and every other hitbox. The places not worth a link stay cut off. design/pocket/13-terrain-v8.md, "The repair stage".
import { LAYERS, LIVE, planLinks } from './v11-ground.mjs'
import { makeColumn, COST, ISLE, WORTH, LADDER, LAST } from '../src/v11/plan.js'
import { SWAMP } from '../src/v11/world.js'
import { leanLadder } from './v11-ladder.mjs'
import { graphOf } from './v11-graph.mjs'

const DXY = [1, -1, 0, 0, 1, 1, -1, -1], DZY = [0, 0, 1, -1, 1, -1, 1, -1]

/** A patch a walker would take for somewhere to be, against a sliver (an edge, crease or ledge, small and under 3 m wide). */
export const isPlace = (p) => p.area >= 12 || p.core >= 2
/** The most a link to a patch may cost: a trap must be let out and ISLE of ground must be joined whatever it takes, less ground is worth its share. */
const worth = (P) => (P.kind === 3 || P.area >= ISLE ? Infinity : (WORTH * P.area) / ISLE)

/** Plains (plan.plains) over the stray ground that traps a walker: the faces there lose their relief, and the ledge with it. Reads the ground again under them. Returns how many patches were smoothed off. */
export function smooth(G, plan, { rounds = 4, most = 150, say = () => {} } = {}) {
  const C = makeColumn(), lat = (v) => Math.floor(v / G.RES) * G.RES, R = 2.5, has = new Set(), key = (x, z) => Math.round(x) * 8192 + Math.round(z)
  const covered = (x, z) => { for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (has.has(key(x + dx, z + dz))) return true; return false }
  const stray = (P) => {
    const step = Math.max(1, Math.floor(P.nodes.length / 120))
    let on = 0, of = 0
    for (let q = 0; q < P.nodes.length; q += step) {
      const [x, y, z] = G.pos(P.nodes[q])
      plan.column(x, z, C); of++
      if (C.r[0] >= 0 && Math.abs(y - C.f[0]) <= 1.5) on++
    }
    return on < 0.3 * of
  }
  let done = 0
  for (let round = 0; round < rounds; round++) {
    planLinks(G, plan)
    const areas = [], from = plan.plains.length
    let n = 0
    for (const P of G.patches(G.classify().state)) {
      if (P.area > most || P.kind !== 3 || !stray(P)) continue
      const mine = []
      for (const p of P.nodes) { const [x, , z] = G.pos(p); if (!covered(x, z)) { mine.push({ x, z, r: R }); has.add(key(x, z)) } }
      if (!mine.length) continue
      plan.plains.push(...mine); n++
      for (const D of mine) areas.push([lat(D.x - R - 4), lat(D.z - R - 4), lat(D.x + R + 5), lat(D.z + R + 5)])
    }
    say(`  plains, round ${round + 1}: ${n} patches under ${plan.plains.length - from} plains`)
    if (!n) break
    G.rescan(areas); done += n
  }
  return done
}

/** Necks (plan.necks): where a place off the main ground lies within a few metres of it and about level with it, the faces between may only stand back. Reads the ground again there, and drops each neck that joined nothing. Returns how many stay. */
export function ease(G, plan, { say = () => {} } = {}) {
  const { N, H } = G, R = Math.ceil(9 / G.RES), offs = [], made = [], lat = (v) => Math.floor(v / G.RES) * G.RES
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const d = Math.hypot(di, dj) * G.RES; if (d > 0 && d <= 9) offs.push([di, dj, d]) }
  offs.sort((a, b) => a[2] - b[2])
  planLinks(G, plan)
  const state = G.classify().state
  for (const P of G.patches(state)) {
    if (!(P.kind === 3 || isPlace(P))) continue
    let bd = Infinity, bp = -1, bm = -1
    for (let q = 0, stride = Math.max(1, Math.floor(P.nodes.length / 6000)); q < P.nodes.length; q += stride) {
      const p = P.nodes[q], g = Math.floor(p / LAYERS), i = g % N, j = Math.floor(g / N)
      for (const [di, dj, d] of offs) {
        if (d >= bd) break
        const ii = i + di, jj = j + dj
        if (ii < 1 || jj < 1 || ii >= N - 1 || jj >= N - 1) continue
        for (let l = 0; l < LAYERS; l++) { const m = (jj * N + ii) * LAYERS + l; if (state[m] === 1 && Math.abs(H[m] - H[p]) <= 0.5 + 0.35 * d) { bd = d; bp = p; bm = m } }
      }
    }
    if (bp < 0) continue
    const a = G.pos(bp), b = G.pos(bm)
    made.push({ neck: { x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, r: bd / 2 + 2 }, at: a })
  }
  if (!made.length) return 0
  const area = ({ neck: n }) => [lat(n.x - n.r - 4), lat(n.z - n.r - 4), lat(n.x + n.r + 5), lat(n.z + n.r + 5)]
  plan.necks.push(...made.map((m) => m.neck))
  G.rescan(made.map(area)); planLinks(G, plan)
  const after = G.classify().state, dead = made.filter((m) => { const n = G.nodeAt(m.at[0], m.at[2], m.at[1]); return n < 0 || after[n] !== 1 })
  if (dead.length) { const gone = new Set(dead.map((m) => m.neck)); plan.necks = plan.necks.filter((n) => !gone.has(n)); G.rescan(dead.map(area)) }
  say(`  necks: ${made.length} tried, ${made.length - dead.length} joined a place to the main ground`)
  return made.length - dead.length
}

/** Necks at each open border with no way across that is clear 2 m wide (v11-graph.mjs): where its narrow walk pinches, or at its gate if it has none. A neck that opens nothing is taken back. Returns how many borders it opened. */
export function widen(G, plan, { say = () => {} } = {}) {
  const lat = (v) => Math.floor(v / G.RES) * G.RES, any = new Uint8Array(G.M).fill(1), shut = () => graphOf(plan, G, any, []).report.shut
  const area = (n) => [lat(n.x - n.r - 4), lat(n.z - n.r - 4), lat(n.x + n.r + 5), lat(n.z + n.r + 5)], key = (s) => `${s.x},${s.z}`
  let opened = 0
  for (let round = 0; round < 2; round++) {
    const made = new Map()
    for (const s of shut()) {
      const necks = []
      if (!s.tight.length) necks.push({ x: s.x, z: s.z, r: 4 + round * 2 })
      // One neck over each run of pinched floors.
      for (let q = 0; q < s.tight.length;) {
        let n = q + 1, x = s.tight[q][0], z = s.tight[q][1]
        while (n < s.tight.length && Math.hypot(s.tight[n][0] - s.tight[n - 1][0], s.tight[n][1] - s.tight[n - 1][1]) <= 3) { x += s.tight[n][0]; z += s.tight[n][1]; n++ }
        necks.push({ x: x / (n - q), z: z / (n - q), r: 3 + (n - q) / 2 + round * 2 })
        q = n
      }
      made.set(key(s), necks)
    }
    if (!made.size) break
    const all = [...made.values()].flat()
    plan.necks.push(...all)
    G.rescan(all.map(area))
    const still = new Set(shut().map(key)), dead = []
    for (const [k, necks] of made) if (still.has(k)) dead.push(...necks); else opened++
    if (round === 1 && dead.length) { const gone = new Set(dead); plan.necks = plan.necks.filter((n) => !gone.has(n)); G.rescan(dead.map(area)) }
  }
  say(`  gates: ${opened} borders opened to a way 2 m wide`)
  return opened
}

/** Drops each plan ladder and each deck over swamp water that the built ground lets you walk round within `round` metres both ways, the tallest and the longest first, so of two side by side one stays. Returns how many of each it dropped. */
function prune(G, plan, round = 30) {
  const near = (a, b) => a >= 0 && b >= 0 && Math.max(G.detour(a, b, round), G.detour(b, a, round)) <= round
  const unlink = (a, b) => { for (const [u, v] of [[a, b], [b, a]]) G.links.get(u).splice(G.links.get(u).indexOf(v), 1) }
  let ladders = 0, decks = 0
  for (const L of plan.ladders.filter((L) => !L.off).sort((p, q) => q.y1 - q.y0 - (p.y1 - p.y0))) {
    const a = G.nodeAt(L.x - L.nx * 1.5, L.z - L.nz * 1.5, L.y0), b = G.nodeAt(L.x + L.nx * 1.5, L.z + L.nz * 1.5, L.y1)
    if (!near(a, b)) continue
    L.off = true; ladders++; unlink(a, b)
  }
  const len = (b) => Math.hypot(b.bx - b.ax, b.bz - b.az)
  for (const b of plan.bridges.filter((b) => b.low).sort((p, q) => len(q) - len(p))) {
    const ux = (b.bx - b.ax) / len(b), uz = (b.bz - b.az) / len(b), a = G.nodeAt(b.ax - ux * 1.2, b.az - uz * 1.2, b.ay), c = G.nodeAt(b.bx + ux * 1.2, b.bz + uz * 1.2, b.by)
    if (!near(a, c)) continue
    plan.bridges.splice(plan.bridges.indexOf(b), 1); plan.boxes.splice(plan.boxes.indexOf(b.box), 1); decks++; unlink(a, c)
  }
  return [ladders, decks]
}

/** The whole stage on a ground just read: plains, necks, the plan's own links (less the ladders that found no ground or that the ground walks round), then the props. A trap or ISLE of ground that no prop can join loses the relief about it, stray or not, and the props are placed afresh. */
export function settle(G, plan, opt = {}) {
  const lat = (v) => Math.floor(v / G.RES) * G.RES, smoothed = smooth(G, plan, opt), eased = ease(G, plan, opt), widened = widen(G, plan, opt)
  for (let pass = 0, pruned = 0, decks = 0; ; pass++) {
    G.links.clear()
    let links = planLinks(G, plan, true)
    const cut = prune(G, plan)
    if (cut[0] + cut[1]) { pruned += cut[0]; decks += cut[1]; G.links.clear(); links = planLinks(G, plan, true) }
    const out = repair(G, plan, opt)
    if (!out.left.length || pass === 2) return { smoothed, eased, widened, pruned, decks, dropped: plan.ladders.filter((L) => L.off).length - pruned, ...links, ...out }
    const areas = []
    for (const P of out.left) for (let q = 0; q < P.nodes.length; q += 3) { const [x, , z] = G.pos(P.nodes[q]); plan.plains.push({ x, z, r: 4 }); areas.push([lat(x - 8), lat(z - 8), lat(x + 9), lat(z + 9)]) }
    G.rescan(areas)
  }
}

function repair(G, plan, { tall = LADDER, high = LAST, reach = 7, lie = 0.45, keep = 24, log = 13, plank = 20, rounds = 16, say = () => {} } = {}) {
  const { N, RES, H, AIR, FLAG, biome } = G, gone = new Set(plan.ladders.filter((L) => L.off).map((L) => L.box)), boxes = plan.boxes.filter((B) => !gone.has(B)), ladders = [], spans = [], left = [], ends = []
  const R = Math.ceil(plank / RES), offs = []
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const d = Math.hypot(di, dj) * RES; if (d > 0 && d <= plank) offs.push([di, dj, d]) }
  const sat = (P, Q, ux, uz) => Math.abs((Q.cx - P.cx) * ux + (Q.cz - P.cz) * uz) > P.hl * Math.abs(P.ux * ux + P.uz * uz) + P.hw * Math.abs(P.ux * uz - P.uz * ux) + Q.hl * Math.abs(Q.ux * ux + Q.uz * uz) + Q.hw * Math.abs(Q.ux * uz - Q.uz * ux)
  // A tunnel's box is a rectangle about a winding bore: a ladder may stand in it over solid rock (over), where no column within 2 m of either end holds a second floor.
  const solid = (p) => { const g = Math.floor(p / LAYERS); for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (!Number.isNaN(H[(g + dj * N + di) * LAYERS + 1])) return false; return true }
  const clash = (P, over = false) => boxes.some((Q) => !(over && Q.rock === 1) && Math.abs(P.cx - Q.cx) < 90 && Math.abs(P.cz - Q.cz) < 90 && P.y0 <= Q.y1 + 8 && Q.y0 <= P.y1 + 8 && !sat(P, Q, P.ux, P.uz) && !sat(P, Q, -P.uz, P.ux) && !sat(P, Q, Q.ux, Q.uz) && !sat(P, Q, -Q.uz, Q.ux))
  const mkBox = (a, b, hw, pad, y0, y1) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]); return { cx: (a[0] + b[0]) / 2, cz: (a[2] + b[2]) / 2, ux: (b[0] - a[0]) / l, uz: (b[2] - a[2]) / l, hl: l / 2 + pad, hw, y0, y1 } }
  // The columns a straight run passes over between its end columns, each with how far along it is left.
  const between = (a, b) => {
    const ga = Math.floor(a / LAYERS), gb = Math.floor(b / LAYERS), ia = ga % N, ja = Math.floor(ga / N), ib = gb % N, jb = Math.floor(gb / N), n = Math.ceil(Math.hypot(ib - ia, jb - ja) * 4), cols = []
    for (let s = 1; s < n; s++) {
      const g = Math.round(ja + ((jb - ja) * s) / n) * N + Math.round(ia + ((ib - ia) * s) / n)
      if (g === ga || g === gb) continue
      if (cols.length && cols[cols.length - 1][0] === g) cols[cols.length - 1][1] = (s + 1) / n
      else cols.push([g, (s + 1) / n])
    }
    return cols
  }
  // The highest floor of a column at or under a height, or -1.
  const under = (g, y) => { let p = -1; for (let l = 0; l < LAYERS; l++) { const h = H[g * LAYERS + l]; if (h <= y && (p < 0 || h > H[p])) p = g * LAYERS + l } return p }
  // A ladder climbs one face: ground under the line between its two floors the whole way, never far under, and open air over it. Its own line is then leant clear of that face (v11-ladder.mjs).
  const ladderClear = (lo, hi, d) => {
    const y0 = H[lo], dh = H[hi] - y0
    if (AIR[lo] * 0.5 < Math.min(dh, (dh * 0.75 * RES) / d) + 1) return false
    for (const [g, t] of between(lo, hi)) {
      const yl = y0 + dh * Math.min(1, t), p = under(g, yl + 1.5)
      if (p < 0 || H[p] < y0 - 2.5 || AIR[p] * 0.5 < yl - H[p] + 1.5) return false
    }
    return true
  }
  // A span runs through open air with headroom to walk it; open sea under it is no obstacle.
  const spanClear = (a, b) => {
    const y0 = H[a], dh = H[b] - y0
    let gap = 0
    for (const [g, t] of between(a, b)) {
      if (Number.isNaN(H[g * LAYERS])) { gap++; continue }
      const yl = y0 + dh * t, p = under(g, yl + 0.5)
      if (p < 0 || AIR[p] * 0.5 < yl - H[p] + 2) return false
      if (FLAG[p] !== 1 || H[p] < yl - 0.9) gap++
    }
    return gap > 0
  }
  // Ground a way can end on (v11-graph.mjs): a standable floor inside a 2 m square of them, none a step over a metre from it.
  const okAt = (g, h) => { const q = G.floorNear(g, h, 1); return q >= 0 && FLAG[q] === 1 }
  const square = (g, h) => okAt(g, h) && okAt(g + 1, h) && okAt(g + N, h) && okAt(g + N + 1, h)
  const wide = (n) => { const g = Math.floor(n / LAYERS), h = H[n]; return square(g, h) || square(g - 1, h) || square(g - N, h) || square(g - N - 1, h) }
  // The cheapest fix within a cost that joins a patch to a main floor: [cost, patch floor, main floor, 'ladder' | 'span', length]. clear: only between floors on ground 2 m wide.
  const best = (P, state, most, clear) => {
    const cand = [], stride = Math.max(1, Math.floor(P.nodes.length / 3000))
    let worst = Infinity
    for (let q = 0; q < P.nodes.length; q += stride) {
      const p = P.nodes[q], g = Math.floor(p / LAYERS), i = g % N, j = Math.floor(g / N), swamp = biome[g] === SWAMP
      if (clear && !wide(p)) continue
      // A span stands on ground clear of swamp water at both ends; rooms hold their water at different levels, so both ends clear the higher. Asked of the room and not the cell's biome, which part along a swamp's edge.
      const wet = G.waterOf(g)
      for (const [di, dj, d] of offs) {
        const ii = i + di, jj = j + dj
        if (ii < 1 || jj < 1 || ii >= N - 1 || jj >= N - 1) continue
        for (let l = 0; l < LAYERS; l++) {
          const m = (jj * N + ii) * LAYERS + l
          if (state[m] !== 1) continue
          const dh = Math.abs(H[m] - H[p])
          let cost, kind
          if (d >= 1.9 && d <= (swamp ? plank : log) && dh <= 0.4 + 0.1 * d && Math.min(H[p], H[m]) >= Math.max(wet, G.waterOf(jj * N + ii)) + 0.2) { cost = COST.log(d); kind = 'span' } else if (dh <= tall && d <= Math.min(reach, 1.5 + lie * dh) && Math.min(H[p], H[m]) >= (H[p] < H[m] ? wet : G.waterOf(jj * N + ii))) { cost = COST.ladder(Math.max(dh, 0.9)) + 0.3 * d; kind = 'ladder' } else continue
          if (cost > most || (cand.length === keep && cost >= worst) || (clear && !wide(m))) continue
          cand.push([cost, p, m, kind, d]); cand.sort((a, b) => a[0] - b[0])
          if (cand.length > keep) cand.pop()
          worst = cand.length === keep ? cand[keep - 1][0] : Infinity
        }
      }
    }
    for (const c of cand) {
      const [, p, m, kind, d] = c, lo = H[p] <= H[m] ? p : m, hi = lo === p ? m : p
      let a = G.pos(lo), b = G.pos(hi)
      if (kind === 'ladder') {
        const fit = ladderClear(lo, hi, d) ? leanLadder(plan, a, b) : null
        if (!fit || fit.a[1] < G.waterAt(fit.a[0], fit.a[2])) continue
        a = fit.a; b = fit.b
      } else if (!spanClear(lo, hi)) continue
      const box = kind === 'ladder' ? mkBox(a, b, 0.6, 0.4, a[1] - 0.5, b[1] + 1.5) : mkBox(a, b, 1.1, 0.8, a[1] - 1, b[1] + 2.5)
      if (kind === 'ladder' && solid(lo) && solid(hi)) box.over = true
      if (clash(box, box.over)) continue
      return { kind, lo, hi, a, b, d, box }
    }
    return null
  }

  let round = 0, isles = 0
  for (; round < rounds; round++) {
    const S = G.classify(), all = G.patches(S.state), cured = new Uint8Array(G.M)
    // Traps from the lowest up, since a trap drains into the ones under it; then places, largest first.
    const todo = [...all.filter((P) => P.kind === 3).sort((a, b) => a.low - b.low), ...all.filter((P) => P.kind !== 3 && isPlace(P))]
    let added = 0
    left.length = 0; isles = 0
    for (const P of todo) {
      if (P.nodes.some((n) => cured[n])) continue
      // A place is joined only where the way ends on ground 2 m wide at both ends; a trap or ISLE of ground with no such way out takes any.
      const most = worth(P), fix = best(P, S.state, most, true) ?? (most === Infinity ? best(P, S.state, most, false) : null)
      if (!fix) { if (most === Infinity) left.push(P); else isles++; continue }
      G.join(fix.lo, fix.hi); boxes.push(fix.box); added++; ends.push({ what: fix.kind === 'ladder' ? 'repair ladder' : 'repair span', a: fix.lo, b: fix.hi, x: fix.a[0], z: fix.a[2] })
      if (fix.kind === 'ladder') ladders.push({ a: fix.a, b: fix.b, biome: P.biome, why: P.kind })
      else {
        // Over swamp water a deck no more than a metre up is a plank walk on legs.
        const water = Math.max(G.waterAt(fix.a[0], fix.a[2]), G.waterAt(fix.b[0], fix.b[2])), low = Math.max(fix.a[1], fix.b[1]) <= water + 1
        spans.push({ kind: low ? 'plank' : 'log', a: fix.a, b: fix.b, w: low ? 1.2 : 0.9, low, water: low ? water : undefined, biome: P.biome, why: P.kind })
      }
      // Whatever could already walk or drop into this patch alive is helped by the same fix: leave it for the next round.
      const stack = [...P.nodes]
      for (const n of stack) cured[n] = 1
      while (stack.length) {
        const a = stack.pop(), g = Math.floor(a / LAYERS), i = g % N, j = Math.floor(g / N)
        for (let q = 0; q < 8; q++) {
          const o = ((j + DZY[q]) * N + i + DXY[q]) * LAYERS, dist = (q < 4 ? 1 : 1.414) * RES
          for (let l = 0; l < LAYERS; l++) { const b = o + l; if (!cured[b] && S.state[b] !== 1 && !Number.isNaN(H[b]) && !G.sea(H[b]) && G.can(b, a, dist, LIVE)) { cured[b] = 1; stack.push(b) } }
        }
      }
    }
    say(`  round ${round + 1}: ${todo.length} to join, ${added} joined, ${isles} left cut off, ${left.length} with no fix${tall > LADDER ? `, ladders to ${tall} m` : ''}`)
    // With nothing more to join by a ladder of the usual height, the rest may have a tall one, or one that lies along a slope.
    if (!added) { if (tall >= high || !left.length) break; tall = high; reach = 18; lie = 0.75; keep = 600 }
  }
  return { ladders, spans, boxes, left, isles, ends, rounds: round + 1 }
}
