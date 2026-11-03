// Fits a human town into a v5 room's own graph (design/pocket/systems/room-content.md "Quest places"): houses tucked against cliffs beside the paths, several together across the glades round an anchor (the room's middle, or a corner toward its border), no cleared 90 m disc. Pure, three-free, deterministic from the seed.
import { planBuilding } from '../buildings/plan.js'
import { hash32 } from '../sim/score.js'
import { mulberry32 } from '../sim/mathx.js'
import { dist2 } from './sculpt.js'
import { regionPlan } from '../v2/layers/towns.js'
import { toWorld } from '../v2/layers/trades.js'

export const TOWNS = {
  trades: [['inn', ['inn', 'longhouse', 'cottage']], ['potions', ['cottage', 'hut']], ['enchanter', ['cottage', 'hut']], ['handler', ['cottage', 'hut']], ['trader', ['cottage', 'hut']]], // trade, then the kinds tried for it, biggest first; the first four are required
  required: 4,
  count: [6, 15], // buildings in all, scaled by the free floor round the anchor
  perArea: 120, // m2 of free floor per building
  reach: [45, 95], // metres from the anchor searched for the cluster, then for what did not fit
  plans: 6, // plan seeds tried per kind and the smallest box that fits kept
  spread: 1.0, // the most the ground may vary under a footprint
  wallRise: 1.8, // ground this far over the floor behind a house is its cliff
  margin: 1.6, // floor kept round a footprint (sides, front), so no house overhangs a drop
  gap: 1.2, // clear floor between footprints
  lane: 10, // the longest door lane to a path
  core: 2, // the narrowest half width kept clear along a path
  trim: 1.5, // metres of a path's sculpted half width (w / 2) a house may take at its edge
  corridor: 0.7, // metres kept clear beside the path's core
  hop: 3.5, // radius kept clear round a ladder, rope or drop
  junction: 3, // radius kept clear round a node, where its paths meet
  pen: 4, // the creature handler's pen yard, a square
  drift: 50, // the most the cluster's seed may move from the anchor
  roomy: 22, // radius over which free floor is counted for it
  pull: 5, // seatable pixels a metre of drift costs
  yaws: 16,
  disc: 14, // safe disc margin past the outermost corner
  safeMax: 120, // the widest safe disc a fit may take; a wider one sprawls
  step: 2,
}

const LONGHOUSES = { forest: 0.12, snow: 0.25, swamp: 0.12, jungle: 0.12, canyon: 0.05, desert: 0.12 }
// Walls and roofs by biome, humblest first (mirrors v2 towns.js REGIONS, which does not export them).
const LOOK = {
  forest: { walls: ['log', 'stave', 'halfTimber', 'stoneBase', 'masonry'], roofs: ['thatch', 'shake', 'slate'] },
  snow: { walls: ['log', 'stave'], roofs: ['shake'] },
  swamp: { walls: ['log', 'stave'], roofs: ['thatch'] },
  jungle: { style: 'woven', roofs: ['thatch'] },
  canyon: { style: 'adobe', roofs: ['earth'] },
  desert: { walls: ['log', 'stave', 'halfTimber', 'stoneBase', 'masonry'], roofs: ['thatch', 'shake', 'slate'] },
}
const SIGN = { inn: 'tankard', potions: 'flask', enchanter: 'crystal', handler: 'creature', trader: 'sack' }
const TAU = 2 * Math.PI

/** A mask of the room's path corridors and its distance field: `{ cor, dCor }` (dCor in metres from the nearest corridor pixel). Paths are G.paths' walked centrelines widened by half their width; hops, nodes and exit doorways are kept clear too. Cached on G. */
export function corridors(G) {
  if (G.cor) return { cor: G.cor, dCor: G.dCor }
  const { n, ox, oz } = G, cor = new Uint8Array(n * n)
  const disc = (px, pz, r) => {
    const R = Math.ceil(r)
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
      const i = Math.round(px) + a, j = Math.round(pz) + b
      if (a * a + b * b <= r * r && i >= 0 && j >= 0 && i < n && j < n) cor[j * n + i] = 1
    }
  }
  const line = (pts, r) => {
    for (let t = 1; t < pts.length; t++) {
      const [x0, z0] = pts[t - 1], [x1, z1] = pts[t], L = Math.hypot(x1 - x0, z1 - z0), K = Math.max(1, Math.ceil(L * 2))
      for (let q = 0; q <= K; q++) disc(x0 + ((x1 - x0) * q) / K, z0 + ((z1 - z0) * q) / K, r)
    }
  }
  if (!G.paths) throw new Error(`towns: room ${G.id} ground carries no paths (terraRoom's field.links routed)`)
  for (const p of G.paths) line(p.pts, p.kind === 'path' || p.kind === 'bridge' ? Math.max(TOWNS.core, p.w / 2 - TOWNS.trim) + TOWNS.corridor : TOWNS.hop)
  for (const d of G.nodes) {
    disc(d.i, d.j, d.kind === 'exit' ? d.r : TOWNS.junction)
    if (d.kind === 'exit') line([[d.i, d.j], d.door.at], 4.5 / 2 + TOWNS.corridor)
  }
  G.cor = cor
  G.dCor = Float32Array.from(dist2(cor, n), Math.sqrt)
  return { cor, dCor: G.dCor }
}

// The highest ground in the 5 x 5 about each pixel, so a wall's foot is recognised by the face beside it.
function highAround(top, n) {
  const row = new Float32Array(n * n), out = new Float32Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let m = -Infinity
    for (let a = Math.max(0, i - 2); a <= Math.min(n - 1, i + 2); a++) m = Math.max(m, top[j * n + a])
    row[j * n + i] = m
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let m = -Infinity
    for (let b = Math.max(0, j - 2); b <= Math.min(n - 1, j + 2); b++) m = Math.max(m, row[b * n + i])
    out[j * n + i] = m
  }
  return out
}

// The local box [x0, x1, z0, z1] of a plan: every mass, the roof overhang, the porch and the steps out front (v2 towns.js planBox with its four treads).
function planBox(plan) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const m of plan.masses) { x0 = Math.min(x0, m.cx - m.w / 2); x1 = Math.max(x1, m.cx + m.w / 2); z0 = Math.min(z0, m.cz - m.d / 2); z1 = Math.max(z1, m.cz + m.d / 2) }
  const o = Math.max(plan.overhang, plan.stilts?.out ?? 0)
  let front = z1 + o
  if (plan.porch) front = Math.max(front, plan.porch.z + plan.porch.depth)
  if (plan.steps) front = Math.max(front, plan.steps.z + 0.3 * 4 + 0.1)
  return [x0 - o, x1 + o, z0 - o, front]
}

/** What a building of `kind` looks like in `biome` for plan seed `seed`: { seed, kind, style, roof, box, w, d, door } (door: local x of the door, z of the front). */
function drawPlan(biome, kind, seed, rank) {
  const look = LOOK[biome]
  if (!look) throw new Error(`towns: no building style for biome ${biome}`)
  const pick = (all, allowed) => { const a = allowed ? all.filter((o) => allowed.includes(o)) : all; return a[Math.min(a.length - 1, Math.floor(rank * a.length))] }
  const style = look.style ?? pick(look.walls, ['log', 'stave', 'halfTimber', 'stoneBase', 'masonry'].filter((s) => (kind === 'inn' ? s !== 'log' : true)))
  const roof = pick(look.roofs)
  const plan = planBuilding({ ...regionPlan(biome), seed, kind, style, roof })
  const box = planBox(plan)
  return { seed, kind, style, roof, box, w: box[1] - box[0], d: box[3] - box[2], door: plan.door.x, front: box[3] }
}

/**
 * Fits a town round `anchor` ([x, z] island metres) on the floor of room grid `G` (places.js gridOf, with `paths`):
 * `{ buildings, plaza, safe, signposts, missing }`.
 * - buildings: { kind, trade, sign, x, z, y, yaw, w, d, box, door, seed, style, roof, backed, pen } -- (x, z) is the plan's origin, local +Z (the door side) pointing (sin yaw, cos yaw) as in v2 towns.js; `box` the local [x0, x1, z0, z1] footprint, `door` the world point at the step; `backed` true when a cliff stands behind it; `pen` the handler's yard { x, z, w, d } or null.
 * - plaza: the glade nearest the cluster's middle, { node, x, z, r }; safe: { x, z, r } covering every footprint; signposts: { node, x, y, z, boards: [{ to, bearing }] } at forks in the cluster and at the room's exits; missing: trades that found no seat.
 */
export function fitTown({ G, anchor, town, seed }) {
  const T = TOWNS, { n, top, walk, reach, land, open } = G, { cor, dCor } = corridors(G)
  const rand = mulberry32(hash32(seed, G.id, 0x70a3)), high = highAround(top, n)
  const occ = new Uint8Array(n * n) // 1 a footprint and its gap, 2 a door lane
  const at = (x, z) => (G.ok(x, z) ? G.px(x, z) : -1)
  const look = (lx, lz, p) => toWorld(p.x, p.z, p.yaw, lx, lz)

  // The cluster grows from the roomiest floor near the anchor: most seatable pixels (reachable, off the corridors) within `roomy` m, less a pull toward the anchor.
  const roomy = T.roomy
  let bestA = null
  for (let dz = -T.drift; dz <= T.drift; dz += 5) for (let dx = -T.drift; dx <= T.drift; dx += 5) {
    const x = anchor[0] + dx, z = anchor[1] + dz, k = at(x, z)
    if (k < 0 || !reach[k] || Math.hypot(dx, dz) > T.drift) continue
    let c = 0
    for (let b = -roomy; b <= roomy; b++) for (let a = -roomy; a <= roomy; a++) { const q = at(x + a, z + b); if (q >= 0 && a * a + b * b <= roomy * roomy && reach[q] && !cor[q] && dCor[q] >= 1) c++ }
    const score = c - T.pull * Math.hypot(dx, dz)
    if (bestA === null || score > bestA.score) bestA = { score, x, z }
  }
  if (bestA === null) throw new Error(`towns: room ${G.id} has no reachable floor near its town anchor`)
  anchor = [bestA.x, bestA.z]

  // Free floor round the anchor sets the count.
  let free = 0
  for (let k = 0; k < n * n; k++) if (reach[k] && !cor[k] && Math.hypot(G.ox + (k % n) - anchor[0], G.oz + ((k / n) | 0) - anchor[1]) < T.reach[0]) free++
  const want = Math.max(T.count[0], Math.min(T.count[1], Math.round(free / T.perArea)))

  const placed = []
  const centroid = () => (placed.length ? [placed.reduce((s, b) => s + b.x, 0) / placed.length, placed.reduce((s, b) => s + b.z, 0) / placed.length] : anchor)

  // Visits every sample of the local rectangle [a0, a1] x [b0, b1] about frame p; stops and returns false when f says so.
  const each = (p, a0, a1, b0, b1, f) => {
    for (let b = b0; b <= b1 + 1e-6; b += 0.5) for (let a = a0; a <= a1 + 1e-6; a += 0.5) {
      const [x, z] = look(a, b, p), k = at(x, z)
      if (k < 0 || f(k, a, b) === false) return false
    }
    return true
  }

  // A seat for a plan at frame p: its footprint on level reachable open floor (no thicket, so she can walk in to an inn's beds) off every corridor, floor round it but for a cliff behind, a clear lane out of its door to a path. Returns { hi, backed, lane } or null.
  const seat = (pl, p) => {
    const [x0, x1, z0, z1] = pl.box, M = T.margin
    const ray = (() => {
      const [fx, fz] = look(pl.door, z1 + 0.6, p), dx = Math.sin(p.yaw), dz = Math.cos(p.yaw)
      for (let t = 0; t <= T.lane; t += 0.5) {
        const k = at(fx + dx * t, fz + dz * t)
        if (k < 0 || !walk[k] || !open[k] || occ[k] === 1) return null
        // A corridor pixel the lane only grazes is no path to walk out onto.
        if (cor[k] && cor[at(fx + dx * (t + 1), fz + dz * (t + 1))] === 1) return Math.max(t, 0.5)
        if (occ[k] === 2) return null
      }
      return null
    })()
    if (ray === null) return null
    let hi = -Infinity, lo = Infinity
    if (!each(p, x0, x1, z0, z1, (k) => { if (!reach[k] || !walk[k] || !open[k] || cor[k] || occ[k]) return false; hi = Math.max(hi, top[k]); lo = Math.min(lo, top[k]) })) return null
    if (hi - lo > T.spread) return null
    // The ring round the footprint: floor within a step of it, or a cliff (backed when it is the one behind).
    let backed = false
    const ring = (k, a, b) => {
      if (walk[k] && !cor[k] && occ[k] !== 1 && Math.abs(top[k] - hi) <= 1.6) return true
      if (land[k] && !walk[k] && top[k] >= hi - 0.5 && high[k] >= hi + T.wallRise) { if (b < z0) backed = true; return true }
      return false
    }
    for (const [a0, a1, b0, b1] of [[x0 - M, x0 - 0.01, z0 - M, z1 + M], [x1 + 0.01, x1 + M, z0 - M, z1 + M], [x0, x1, z0 - M, z0 - 0.01], [x0, x1, z1 + 0.01, z1 + M]]) if (!each(p, a0, a1, b0, b1, ring)) return null
    return { hi, backed, lane: ray }
  }

  const mark = (pl, p, len) => {
    const [x0, x1, z0, z1] = pl.box
    each(p, x0 - T.gap, x1 + T.gap, z0 - T.gap, z1, (k) => { if (occ[k] === 0) occ[k] = 1 })
    const [fx, fz] = look(pl.door, z1 + 0.6, p), dx = Math.sin(p.yaw), dz = Math.cos(p.yaw)
    for (let t = 0; t <= len; t += 0.5) for (const s of [-0.7, 0, 0.7]) { const k = at(fx + dx * t - dz * s, fz + dz * t + dx * s); if (k >= 0 && occ[k] === 0) occ[k] = 2 }
  }

  // Footprints and half a metre round them may cut no node off the floor that joins it to the room's first exit (check-v5-places floods the same).
  const solid = new Uint8Array(n * n), exit0 = G.nodes.find((d) => d.kind === 'exit')
  const joined = () => {
    const seen = new Uint8Array(n * n), st = [Math.round(exit0.j) * n + Math.round(exit0.i)]
    seen[st[0]] = 1
    while (st.length) { const k = st.pop(); for (const q of [k - 1, k + 1, k - n, k + n]) if (!seen[q] && walk[q] && !solid[q]) { seen[q] = 1; st.push(q) } }
    return G.nodes.filter((d) => [0, 1, -1, n, -n].some((o) => seen[Math.round(d.j) * n + Math.round(d.i) + o])).length
  }
  const reached = joined()
  const block = (pl, p) => { const [x0, x1, z0, z1] = pl.box; each(p, x0 - 0.5, x1 + 0.5, z0 - 0.5, z1, (k) => { solid[k] = 1 }) }
  const cuts = (pl, p) => { const was = solid.slice(); block(pl, p); const c = joined() < reached; solid.set(was); return c }

  // Best frame for plan `pl` within `radius` of the anchor, away from the `banned` spots: lower scores win.
  const best = (pl, radius, pen, banned) => {
    const [x0, x1, z0, z1] = pl.box, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, [cx, cz] = centroid()
    let win = null
    const r = Math.ceil(radius)
    for (let b = -r; b <= r; b += T.step) for (let a = -r; a <= r; a += T.step) {
      const x = Math.round(anchor[0]) + a + (rand() - 0.5), z = Math.round(anchor[1]) + b + (rand() - 0.5), k = at(x, z)
      if (k < 0 || !reach[k] || !walk[k] || cor[k] || dCor[k] > T.lane + Math.max(pl.w, pl.d) || Math.hypot(a, b) > radius || banned.some(([u, v]) => Math.hypot(x - u, z - v) < 4)) continue
      for (let q = 0; q < T.yaws; q++) {
        const yaw = ((q + rand() * 0.5) / T.yaws) * TAU, [ax, az] = toWorld(0, 0, yaw, mx, mz), p = { x: x - ax, z: z - az, yaw }
        const s = seat(pl, p)
        if (s === null) continue
        const nearest = placed.length ? Math.min(...placed.map((o) => Math.hypot(o.x - p.x, o.z - p.z))) : 0
        const score = 0.4 * Math.hypot(x - cx, z - cz) + 0.8 * Math.abs(s.lane - 3) + (s.backed ? -6 : 0) + Math.max(0, nearest - 14) + rand() * 1.5
        let penBox = null
        if (pen) {
          penBox = penSeat(pl, p, s.hi)
          if (penBox === null) continue
        }
        if (win === null || score < win.score) win = { score, p, s, pen: penBox, at: [x, z] }
      }
    }
    return win
  }

  // The handler's pen yard: a square, world-axis aligned as its record is read, its middle `P / sqrt 2` plus 0.8 m off a side or the back (so no turn of the house meets it), on level floor clear of the path's edge.
  const penSeat = (pl, p, hi) => {
    const [x0, x1, z0, z1] = pl.box, P = T.pen, off = 0.8 + P * Math.SQRT1_2
    for (const [lx, lz] of [[x1 + off, (z0 + z1) / 2], [x0 - off, (z0 + z1) / 2], [(x0 + x1) / 2, z0 - off]]) {
      const [x, z] = look(lx, lz, p)
      let ok = true
      for (let b = -P / 2; b <= P / 2 + 1e-6 && ok; b += 0.5) for (let a = -P / 2; a <= P / 2 + 1e-6 && ok; a += 0.5) {
        const k = at(x + a, z + b)
        if (k < 0 || !walk[k] || dCor[k] < 1 || occ[k] || Math.abs(top[k] - hi) > 0.8) ok = false
      }
      if (ok) return { x, z, w: P, d: P }
    }
    return null
  }

  const roster = []
  for (const [trade, kinds] of T.trades) roster.push({ trade, kinds })
  const longs = LONGHOUSES[town.biome] ?? 0.12
  for (let h = 0; h < want - T.trades.length; h++) roster.push({ trade: null, kinds: [rand() < longs ? 'longhouse' : rand() < 0.45 / (1 - longs) ? 'cottage' : 'hut'] })

  const missing = []
  for (const [index, want1] of roster.entries()) {
    const rank = 1 - index / roster.length + (rand() - 0.5) * 0.3
    let hit = null
    for (const radius of T.reach) {
      for (const kind of want1.kinds) {
        const plans = []
        for (let s = 0; s < T.plans; s++) plans.push(drawPlan(town.biome, kind, hash32(seed, G.id, index, s) >>> 0, Math.min(1, Math.max(0, rank))))
        plans.sort((a, b) => a.w * a.d - b.w * b.d)
        for (const pl of plans) {
          const banned = []
          for (let t = 0; t < 4 && hit === null; t++) {
            const win = best(pl, radius, want1.trade === 'handler', banned)
            if (win === null) break
            if (cuts(pl, win.p)) banned.push(win.at)
            else hit = { pl, win }
          }
          if (hit) break
        }
        if (hit) break
      }
      if (hit) break
      if (want1.trade === null && placed.length >= T.count[0]) break
    }
    if (!hit) { if (want1.trade !== null) missing.push(want1.trade); continue }
    const { pl, win } = hit, { p, s } = win
    mark(pl, p, s.lane)
    block(pl, p)
    const [dx, dz] = look(pl.door, pl.front + 0.3, p)
    placed.push({ kind: pl.kind, trade: want1.trade ?? undefined, sign: want1.trade ? SIGN[want1.trade] : undefined, x: p.x, z: p.z, y: s.hi, yaw: p.yaw, w: pl.w, d: pl.d, box: pl.box, door: { x: dx, z: dz }, seed: pl.seed, style: pl.style, roof: pl.roof, backed: s.backed, pen: win.pen })
    if (win.pen) { const { x, z, w } = win.pen; for (let b = -w / 2 - 0.8; b <= w / 2 + 0.8; b += 0.7) for (let a = -w / 2 - 0.8; a <= w / 2 + 0.8; a += 0.7) { const k = at(x + a, z + b); if (k >= 0) occ[k] = 1 } }
  }

  const corners = placed.flatMap((b) => [[b.box[0], b.box[2]], [b.box[1], b.box[2]], [b.box[0], b.box[3]], [b.box[1], b.box[3]]].map(([lx, lz]) => toWorld(b.x, b.z, b.yaw, lx, lz)))
  const [mx, mz] = placed.length ? [placed.reduce((s, b) => s + (b.x), 0) / placed.length, placed.reduce((s, b) => s + b.z, 0) / placed.length] : anchor
  const safe = { x: mx, z: mz, r: Math.max(0, ...corners.map(([x, z]) => Math.hypot(x - mx, z - mz))) + T.disc }

  const glades = G.nodes.filter((d) => d.kind !== 'exit')
  const mid = glades.reduce((a, b) => (Math.hypot(b.x - mx, b.z - mz) < Math.hypot(a.x - mx, a.z - mz) ? b : a))
  const plaza = { node: mid.id, x: mid.x, z: mid.z, r: mid.r }

  // Signposts beside the paths at forks (three or more ways) inside the safe disc and at the room's exits.
  const signposts = []
  for (const d of G.nodes) {
    if (!(d.kind === 'exit' || (d.deg >= 3 && Math.hypot(d.x - mx, d.z - mz) < safe.r))) continue
    let pick = null
    for (let b = -9; b <= 9; b++) for (let a = -9; a <= 9; a++) {
      const x = d.x + a, z = d.z + b, k = at(x, z)
      if (k < 0 || !walk[k] || !reach[k] || occ[k] || dCor[k] < 0.6 || dCor[k] > 2.2) continue
      const dd = Math.hypot(a, b)
      if (dd > (d.kind === 'exit' ? 9 : d.r + 4) || (pick && dd >= pick.dd)) continue
      pick = { x, z, y: top[k], dd }
    }
    if (pick === null) continue
    const boards = [...G.adj.get(d.id)].map((o) => { const e = G.byId.get(o); return { to: e.kind === 'exit' ? `room${e.to}` : o, bearing: Math.atan2(e.x - d.x, e.z - d.z) } })
    if (d.kind === 'exit') boards.push({ to: `room${d.to}`, bearing: Math.atan2(d.door.at[0] - d.i, d.door.at[1] - d.j) })
    signposts.push({ node: d.id, x: pick.x, y: pick.y, z: pick.z, boards })
  }
  return { buildings: placed, plaza, safe, signposts, missing }
}
