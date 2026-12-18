// The v15 repair stage, run on the ground as built. Stray ground (a ledge or bench that is no room's floor) that traps a walker loses the relief that made it (a plain). Where a place lies cut off a few metres from the main ground and about level with it, the faces between are kept from standing forward (a neck), and so are the faces that pinch an open border under 2 m wide. A plan ladder with no ground at an end is dropped, and so is a ladder or swamp deck the ground walks round. Then every trap left gets a way out, and a cut-off place gets a way both ways only if it is worth what the link costs by the plan's own prices: never a ladder or a log (those stand only on the plan's paths, 00-requirements.md "v13 reviewed"), but a ramp of earth (plan.fills) from the higher floor down past the lower, clear of every other hitbox. The places not worth a ramp stay cut off. design/pocket/13-terrain-v8.md, "The repair stage".
import { LAYERS, LIVE, planLinks } from './v15-ground.mjs'
import { makeColumn, COST, worthOf, LADDER, LAST, FILL } from '../src/v15/plan.js'
import { SWAMP } from '../src/v15/world.js'
import { graphOf } from './v15-graph.mjs'

const DXY = [1, -1, 0, 0, 1, 1, -1, -1], DZY = [0, 0, 1, -1, 1, -1, 1, -1]

/** A patch a walker would take for somewhere to be, against a sliver (an edge, crease or ledge, small and under 3 m wide). */
export const isPlace = (p) => p.area >= 12 || p.core >= 2
/** The most a link to a patch may cost: a trap must be let out whatever it takes, other ground by its size (plan.js worthOf). */
const worth = (P) => (P.kind === 3 ? Infinity : worthOf(P.area))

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

/** Necks at each open border with no way across that is clear 2 m wide (v15-graph.mjs): where its narrow walk pinches, or at its gate if it has none. A neck that opens nothing is taken back. Returns how many borders it opened. */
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

/** What settle did to a plan, for the joined layer to take (applyRepair): fills0 and bridges0 are plan.fills.length and a copy of plan.bridges from before it ran. */
export const keepRepair = (plan, fixed, fills0, bridges0) => ({ necks: plan.necks, plains: plan.plains, fills: plan.fills.slice(fills0), off: plan.ladders.flatMap((L, i) => (L.off ? [i] : [])), gone: bridges0.flatMap((b, i) => (plan.bridges.includes(b) ? [] : [i])), boxes: fixed.boxes.filter((B) => !plan.boxes.includes(B)), ramps: fixed.ramps.length, left: fixed.left.length, faults: fixed.faults })

/** Lay a kept repair (keepRepair) on a fresh plan of the same seed, without reading the ground. Returns what settle would: boxes holds everything built that stands. */
export function applyRepair(plan, R) {
  const bridges0 = [...plan.bridges]
  plan.necks = R.necks; plan.plains = R.plains; plan.fills.push(...R.fills)
  for (const i of R.off) plan.ladders[i].off = true
  for (const i of R.gone) { const b = bridges0[i]; plan.bridges.splice(plan.bridges.indexOf(b), 1); plan.boxes.splice(plan.boxes.indexOf(b.box), 1) }
  const gone = new Set(plan.ladders.filter((L) => L.off).map((L) => L.box))
  return { ramps: R.fills, left: [], faults: [...R.faults], boxes: [...plan.boxes.filter((B) => !gone.has(B)), ...R.boxes] }
}

/** The whole stage on a ground just read: plains, necks, the plan's own links (less the ladders that found no ground or that the ground walks round), then the ramps. A trap or ISLE of ground that no ramp can join loses the relief about it, stray or not, and the ramps are laid again. */
export function settle(G, plan, opt = {}) {
  const lat = (v) => Math.floor(v / G.RES) * G.RES, smoothed = smooth(G, plan, opt), eased = ease(G, plan, opt), widened = widen(G, plan, opt)
  for (let pass = 0, pruned = 0, decks = 0, ramps = []; ; pass++) {
    G.links.clear()
    let links = planLinks(G, plan, true)
    const cut = prune(G, plan)
    if (cut[0] + cut[1]) { pruned += cut[0]; decks += cut[1]; G.links.clear(); links = planLinks(G, plan, true) }
    const out = repair(G, plan, opt)
    ramps.push(...out.ramps)
    if (out.ramps.length) { G.links.clear(); links = planLinks(G, plan) }
    if (!out.left.length || pass === 2) return { smoothed, eased, widened, pruned, decks, dropped: plan.ladders.filter((L) => L.off).length - pruned, ...links, ...out, ramps }
    const areas = []
    for (const P of out.left) for (let q = 0; q < P.nodes.length; q += 3) { const [x, , z] = G.pos(P.nodes[q]); plan.plains.push({ x, z, r: 4 }); areas.push([lat(x - 8), lat(z - 8), lat(x + 9), lat(z + 9)]) }
    G.rescan(areas)
  }
}

function repair(G, plan, { tall = LADDER, high = LAST, reach = 7, lie = 0.45, keep = 24, log = 13, plank = 20, rounds = 16, say = () => {} } = {}) {
  const { N, RES, H, FLAG, biome } = G, gone = new Set(plan.ladders.filter((L) => L.off).map((L) => L.box)), boxes = plan.boxes.filter((B) => !gone.has(B)), ramps = [], left = []
  const R = Math.ceil(plank / RES), offs = [], lat = (v) => Math.floor(v / RES) * RES
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const d = Math.hypot(di, dj) * RES; if (d > 0 && d <= plank) offs.push([di, dj, d]) }
  const sat = (P, Q, ux, uz) => Math.abs((Q.cx - P.cx) * ux + (Q.cz - P.cz) * uz) > P.hl * Math.abs(P.ux * ux + P.uz * uz) + P.hw * Math.abs(P.ux * uz - P.uz * ux) + Q.hl * Math.abs(Q.ux * ux + Q.uz * uz) + Q.hw * Math.abs(Q.ux * uz - Q.uz * ux)
  const clash = (P) => boxes.some((Q) => Math.abs(P.cx - Q.cx) < 120 && Math.abs(P.cz - Q.cz) < 120 && P.y0 <= Q.y1 + 8 && Q.y0 <= P.y1 + 8 && !sat(P, Q, P.ux, P.uz) && !sat(P, Q, -P.uz, P.ux) && !sat(P, Q, Q.ux, Q.uz) && !sat(P, Q, -Q.uz, Q.ux))
  // The ramp from floor hi down past floor lo, no steeper than FILL.grade, laid as a fill (plan.fills) with its hitbox.
  const rampOf = (lo, hi) => {
    const a = G.pos(hi), b = G.pos(lo), dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz), L = Math.max(d, (H[hi] - H[lo]) / FILL.grade) + FILL.half
    const F = { ax: a[0], az: a[2], ay: H[hi], bx: a[0] + (dx / d) * L, bz: a[2] + (dz / d) * L, by: H[lo], r: FILL.half }
    const box = { cx: (F.ax + F.bx) / 2, cz: (F.az + F.bz) / 2, ux: dx / d, uz: dz / d, hl: L / 2 + 1, hw: FILL.half + 1, y0: F.by - 1, y1: F.ay + 2 }
    return { F, box }
  }
  // Ground a way can end on (v15-graph.mjs): a standable floor inside a 2 m square of them, none a step over a metre from it.
  const okAt = (g, h) => { const q = G.floorNear(g, h, 1); return q >= 0 && FLAG[q] === 1 }
  const square = (g, h) => okAt(g, h) && okAt(g + 1, h) && okAt(g + N, h) && okAt(g + N + 1, h)
  const wide = (n) => { const g = Math.floor(n / LAYERS), h = H[n]; return square(g, h) || square(g - 1, h) || square(g - N, h) || square(g - N - 1, h) }
  // The cheapest ramp within a cost that joins a patch to a main floor, between floors a ladder could join (up to tall m apart and reach m off) or, out of a trap, level ones across a gap a log could span. clear: only between floors on ground 2 m wide.
  const best = (P, state, most, clear) => {
    const cand = [], stride = Math.max(1, Math.floor(P.nodes.length / 3000)), gap = P.kind === 3
    let worst = Infinity
    for (let q = 0; q < P.nodes.length; q += stride) {
      const p = P.nodes[q], g = Math.floor(p / LAYERS), i = g % N, j = Math.floor(g / N), swamp = biome[g] === SWAMP
      if (clear && !wide(p)) continue
      // Both ends clear the swamp water of their rooms, which hold it at different levels; asked of the room and not the cell's biome, which part along a swamp's edge.
      const wet = G.waterOf(g)
      for (const [di, dj, d] of offs) {
        const ii = i + di, jj = j + dj
        if (ii < 1 || jj < 1 || ii >= N - 1 || jj >= N - 1) continue
        for (let l = 0; l < LAYERS; l++) {
          const m = (jj * N + ii) * LAYERS + l
          if (state[m] !== 1) continue
          const dh = Math.abs(H[m] - H[p])
          let cost
          if (gap && d >= 1.9 && d <= (swamp ? plank : log) && dh <= 0.4 + 0.1 * d && Math.min(H[p], H[m]) >= Math.max(wet, G.waterOf(jj * N + ii)) + 0.2) cost = COST.log(d)
          else if (dh <= tall && d <= Math.min(reach, 1.5 + lie * dh) && Math.min(H[p], H[m]) >= (H[p] < H[m] ? wet : G.waterOf(jj * N + ii))) cost = COST.ladder(Math.max(dh, 0.9)) + 0.3 * d
          else continue
          if (cost > most || (cand.length === keep && cost >= worst) || (clear && !wide(m))) continue
          cand.push([cost, p, m]); cand.sort((a, b) => a[0] - b[0])
          if (cand.length > keep) cand.pop()
          worst = cand.length === keep ? cand[keep - 1][0] : Infinity
        }
      }
    }
    for (const [, p, m] of cand) {
      const fix = H[p] <= H[m] ? rampOf(p, m) : rampOf(m, p)
      if (!clash(fix.box)) return fix
    }
    return null
  }

  let round = 0, isles = 0
  for (; round < rounds; round++) {
    const S = G.classify(), all = G.patches(S.state), cured = new Uint8Array(G.M), areas = []
    // Traps from the lowest up, since a trap drains into the ones under it; then places, largest first.
    const todo = [...all.filter((P) => P.kind === 3).sort((a, b) => a.low - b.low), ...all.filter((P) => P.kind !== 3 && isPlace(P))]
    let added = 0
    left.length = 0; isles = 0
    for (const P of todo) {
      if (P.nodes.some((n) => cured[n])) continue
      // A place is joined only where the ramp ends on ground 2 m wide at both ends; a trap or ISLE of ground with no such way out takes any.
      const most = worth(P), fix = best(P, S.state, most, true) ?? (most === Infinity ? best(P, S.state, most, false) : null)
      if (!fix) { if (most === Infinity) left.push(P); else isles++; continue }
      const { F, box } = fix, L = Math.hypot(F.bx - F.ax, F.bz - F.az), pad = F.r + FILL.spread + 4
      plan.fills.push(F); boxes.push(box); added++; ramps.push({ ...F, biome: P.biome, why: P.kind })
      // Its faces carry no relief, so no crag stands on the ramp or across its foot.
      for (let s = 0; s <= L; s += 3) plan.plains.push({ x: F.ax + ((F.bx - F.ax) * s) / L, z: F.az + ((F.bz - F.az) * s) / L, r: F.r + 1.5 })
      areas.push([lat(Math.min(F.ax, F.bx) - pad), lat(Math.min(F.az, F.bz) - pad), lat(Math.max(F.ax, F.bx) + pad + 1), lat(Math.max(F.az, F.bz) + pad + 1)])
      // Whatever could already walk or drop into this patch alive is helped by the same ramp: leave it for the next round.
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
    if (areas.length) { G.rescan(areas); planLinks(G, plan) }
    say(`  round ${round + 1}: ${todo.length} to join, ${added} ramps, ${isles} left cut off, ${left.length} with no fix${tall > LADDER ? `, ramps to ${tall} m` : ''}`)
    // With nothing more to join by a ramp of the usual height, the rest may have a tall one, or one from further off.
    if (!added) { if (tall >= high || !left.length) break; tall = high; reach = 18; lie = 0.75; keep = 600 }
  }
  return { ramps, boxes, left, isles, rounds: round + 1 }
}
