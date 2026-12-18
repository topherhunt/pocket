// The built ground of a v16 island as a walker meets it: floors per lattice column read from the field (not the plan's room graph), the moves between neighbouring floors by the walker's limits, and floods over those moves. Shared by the walk gate and the bake. Method and thresholds: design/pocket/14-terrain-v9.md, "The walk gate".
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { makeField } from '../src/v16/field.js'
import { NEAR } from '../src/v16/column.js'
import { SWAMP } from '../src/v16/world.js'

export const CLIMB = 1, SAFE = 3, LIVE = 3, SLOPE = 0.577, HEAD = 2, WADE = 1 // ledge climbed (m), drop taken unhurt or nearly, drop survived, steepest ground stood on (rise per metre: 30 degrees, which only a floor's edge at a drop reaches: 16-terrain-v11.md, The slope band), headroom, deepest water waded
export const EXT = 1792, LAYERS = 3 // the scan's square is [-EXT, EXT]: past it nothing is walked, graphed or gated, so the scan fails if land reaches its edge
/** A patch a walker would take for somewhere to be; the rest are slivers: edges, creases and ledges, small and under 3 m wide. */
export const isPlace = (p) => p.area >= 12 || p.core >= 2
const WIN = 128, DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1]

/** cache: a file the floor scan is read from when it exists and written to when it does not. It is not checked against the field's code: delete it after changing the terrain. part: [x0, z0, x1, z1] scans only that much, for a look at one place (nothing floods from the start then). */
export function makeGround(plan, RES = 1, cache = null, part = null) {
  const N = Math.round((2 * EXT) / RES), M = N * N * LAYERS
  // H: floor heights per column, top down. AIR: clear height over each floor, in half metres. FLAG: 1 standable, 2 too deep to wade. CORE: standable with level ground on every side.
  const H = new Float32Array(M).fill(NaN), AIR = new Uint8Array(M), biome = new Uint8Array(N * N), FLAG = new Uint8Array(M), CORE = new Uint8Array(M)
  // Reads the floors of a block of columns off the field, from the top down: each place a column passes from air into ground with headroom over it.
  const scan = (wx, wz, nx, nz) => {
    // One column wider all round than what is read: the field's outermost columns have no neighbour to take a face's normal from.
    const F = makeField(plan, { x0: wx - RES, z0: wz - RES, nx: nx + 2, nz: nz + 2, res: RES }, { props: false })
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = (j + 1) * (nx + 2) + i + 1, g = (Math.round((wz + EXT) / RES) + j) * N + Math.round((wx + EXT) / RES) + i, x = wx + i * RES, z = wz + j * RES
      for (let l = 0; l < LAYERS; l++) { H[g * LAYERS + l] = NaN; AIR[g * LAYERS + l] = 0 }
      if (F.own[k] < 0 && F.cn[k] < 2) continue
      biome[g] = F.bio[k * 2]
      if (F.top[k] - F.bot[k] < 0.01) { H[g * LAYERS] = F.cf[k * NEAR]; AIR[g * LAYERS] = 240; continue }
      let n = 0, air = 120, prev = 1, py = F.top[k] + 1
      for (let y = F.top[k] + 0.5; y >= F.bot[k] - 1 && n < LAYERS; y -= 0.5) {
        const d = F.at(k, x, y, z)
        if (d > 0) air = prev > 0 ? air + 0.5 : 0.5
        else if (prev > 0 && air >= HEAD) { AIR[g * LAYERS + n] = Math.min(240, air * 2); H[g * LAYERS + n++] = y + (0.5 * -d) / (prev - d) - (py - y - 0.5) }
        prev = d; py = y
      }
    }
  }
  if (cache && existsSync(cache)) {
    const b = readFileSync(cache)
    if (b.length !== M * 5 + N * N) throw new Error(`${cache} is not a floor scan of this size`)
    H.set(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + M * 4))); AIR.set(b.subarray(M * 4, M * 5)); biome.set(b.subarray(M * 5))
  } else {
    for (let wz = -EXT; wz < EXT; wz += WIN) for (let wx = -EXT; wx < EXT; wx += WIN) {
      if (part && (wx + WIN <= part[0] || wz + WIN <= part[1] || wx >= part[2] || wz >= part[3])) continue
      scan(wx, wz, WIN / RES, WIN / RES)
    }
    if (cache) writeFileSync(cache, Buffer.concat([Buffer.from(H.buffer), Buffer.from(AIR.buffer), Buffer.from(biome.buffer)]))
  }
  if (!part) for (let k = 0; k < N; k++) for (const g of [k, (N - 1) * N + k, k * N, k * N + N - 1]) if (H[g * LAYERS] >= 0.2) throw new Error(`land at ${(g % N) * RES - EXT}, ${Math.floor(g / N) * RES - EXT} reaches the floor scan's edge: raise EXT in v16-ground.mjs`)

  const floorNear = (g, h, tol) => { let best = -1, bd = tol; for (let l = 0; l < LAYERS; l++) { const d = Math.abs(H[g * LAYERS + l] - h); if (d <= bd) { bd = d; best = g * LAYERS + l } } return best }
  // The sea is a barrier: nothing at or under its level is walked, so no route wades round a headland.
  const sea = (h) => h < 0.2
  // Swamp water as drawn (tile.js): flat across a room at the room's own level, so it steps between rooms. -Infinity where the room shows none.
  const WL = new Float32Array(N * N).fill(NaN)
  const waterOf = (g) => { if (Number.isNaN(WL[g])) { const r = plan.owner((g % N) * RES - EXT, Math.floor(g / N) * RES - EXT); WL[g] = r >= 0 && plan.rooms.biome[r] === SWAMP && plan.rooms.water[r] ? plan.rooms.water[r] : -Infinity } return WL[g] }
  const waterAt = (x, z) => waterOf(Math.round((z + EXT) / RES) * N + Math.round((x + EXT) / RES))
  // A floor is stood on where a facet of it is flat enough: the floor, a neighbour on each axis and the corner between them, all in one plane. One side per axis, so the lip and the foot of a ledge read as the floors they are; the corner, because on a creased steep slope a level contour bends to run out along both axes from a floor nobody could stand on. Land also has a core, floors level on every side.
  const flag = () => {
    FLAG.fill(0); CORE.fill(0)
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) for (let l = 0; l < LAYERS; l++) {
      const g = j * N + i, id = g * LAYERS + l, h = H[id]
      if (Number.isNaN(h) || sea(h)) continue
      if (biome[g] === SWAMP && h < waterOf(g) - WADE) { FLAG[id] = 2; continue }
      const rise = (o) => { const q = floorNear(o, h, 3 * RES); return q >= 0 ? (H[q] - h) / RES : Infinity }
      const ex = [rise(g - 1), rise(g + 1)], ez = [rise(g - N), rise(g + N)]
      for (let a = 0; a < 2 && !FLAG[id]; a++) for (let b = 0; b < 2 && !FLAG[id]; b++) {
        if (ex[a] * ex[a] + ez[b] * ez[b] <= SLOPE * SLOPE && Math.abs(rise(g + (a ? 1 : -1) + (b ? N : -N)) - ex[a] - ez[b]) <= 0.6) FLAG[id] = 1
      }
      if (FLAG[id] && Math.max(ex[0] * ex[0], ex[1] * ex[1]) + Math.max(ez[0] * ez[0], ez[1] * ez[1]) <= SLOPE * SLOPE) CORE[id] = 1
    }
  }
  flag()
  /** Read again the blocks [x0, z0, x1, z1] (on the lattice) after the field changed under them. Floors there are numbered afresh, so links to them must be made again. */
  const rescan = (areas) => { for (const [x0, z0, x1, z1] of areas) scan(x0, z0, Math.round((x1 - x0) / RES), Math.round((z1 - z0) / RES)); links.clear(); flag() }

  /** The standable floor nearest a point, or -1. */
  const nodeAt = (x, z, y, tol = 1.3) => {
    let best = -1, bd = 1e9
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const g = (Math.round((z + EXT) / RES) + dj) * N + Math.round((x + EXT) / RES) + di, q = floorNear(g, y, tol)
      if (q >= 0 && FLAG[q] === 1) { const d = Math.abs(H[q] - y) + 0.3 * Math.hypot(di, dj); if (d < bd) { bd = d; best = q } }
    }
    return best
  }
  /** The highest floor of the column at a point, or -Infinity. */

  const pos = (id) => { const g = Math.floor(id / LAYERS); return [(g % N) * RES - EXT, H[id], Math.floor(g / N) * RES - EXT] }
  // Built links: floors joined both ways by something built.
  const links = new Map()
  const join = (a, b) => { for (const [u, v] of [[a, b], [b, a]]) { if (!links.has(u)) links.set(u, []); links.get(u).push(v) } }

  // Moves between the floors of neighbouring columns. Up: a ledge and a slope's worth, and only onto ground that can be stood on (steep ground is slid down, never climbed). Down: any drop within the limit.
  const can = (a, b, dist, drop) => { const dh = H[b] - H[a]; return FLAG[b] !== 2 && (dh > 0 ? FLAG[b] === 1 && dh <= CLIMB + 0.3 * dist : -dh <= drop + 0.3 * dist) }
  const queue = new Int32Array(M)
  /** Every floor reached from the given ones: forward along moves, or backward against them. only: an optional mask the flood stays inside. */
  function flood(from, drop, back, only = null) {
    const seen = new Uint8Array(M)
    let head = 0, tail = 0
    for (const s of from) if (!seen[s]) { seen[s] = 1; queue[tail++] = s }
    while (head < tail) {
      const a = queue[head++], g = Math.floor(a / LAYERS), i = g % N, j = Math.floor(g / N)
      for (let q = 0; q < 8; q++) {
        const ii = i + DX[q], jj = j + DZ[q]
        if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue
        const o = (jj * N + ii) * LAYERS, dist = (q < 4 ? 1 : 1.414) * RES
        for (let l = 0; l < LAYERS; l++) {
          const b = o + l
          if (seen[b] || Number.isNaN(H[b]) || sea(H[b]) || (only && !only[b])) continue
          if (back ? can(b, a, dist, drop) : can(a, b, dist, drop)) { seen[b] = 1; queue[tail++] = b }
        }
      }
      const far = links.get(a)
      if (far) for (const b of far) if (!seen[b] && !(only && !only[b])) { seen[b] = 1; queue[tail++] = b }
    }
    return seen
  }
  /** state per floor: 1 main (walked to and back from the start without a hurtful drop), 2 one-way (left or reached only by a hurtful drop), 3 trap (reached alive, never left), 4 apart (never reached); 0 where nothing stands. */
  const classify = () => {
    const start = nodeAt(plan.start.x, plan.start.z, plan.floorAt(plan.start.x, plan.start.z), 3)
    if (start < 0) throw new Error('no standable ground at the start')
    const out = flood([start], SAFE, false), home = flood([start], SAFE, true), fall = flood([start], LIVE, false), escape = flood([start], LIVE, true), state = new Uint8Array(M)
    for (let id = 0; id < M; id++) if (FLAG[id] === 1) state[id] = out[id] && home[id] ? 1 : fall[id] && !escape[id] ? 3 : fall[id] || out[id] ? 2 : 4
    return { state, fall, escape }
  }
  /** Patches of what is not main: floors of one state joined over neighbouring standable floors (core: how much of one is level on every side; none makes it a sliver, an edge or a crease under 3 m wide). Largest first. */
  const patches = (state) => {
    const list = [], mark = new Uint8Array(M), cell = RES * RES
    for (let id = 0; id < M; id++) {
      if (state[id] < 2 || mark[id]) continue
      const kind = state[id], nodes = [id]
      let sx = 0, sz = 0, sy = 0, low = Infinity, core = 0
      mark[id] = 1
      for (let n = 0; n < nodes.length; n++) {
        const a = nodes[n], g = Math.floor(a / LAYERS), i = g % N, j = Math.floor(g / N)
        sx += i; sz += j; sy += H[a]; low = Math.min(low, H[a]); core += CORE[a]
        for (let q = 0; q < 8; q++) {
          const o = ((j + DZ[q]) * N + i + DX[q]) * LAYERS
          for (let l = 0; l < LAYERS; l++) { const b = o + l; if (state[b] === kind && !mark[b] && Math.abs(H[b] - H[a]) <= CLIMB + 0.3 * RES * 1.414) { mark[b] = 1; nodes.push(b) } }
        }
      }
      const n = nodes.length
      list.push({ kind, nodes, area: n * cell, core: core * cell, low, x: (sx / n) * RES - EXT, z: (sz / n) * RES - EXT, y: sy / n, biome: biome[Math.floor(id / LAYERS)] })
    }
    return list.sort((a, b) => b.area - a.area)
  }
  /** The shortest walk (m) from floor a to floor b with no hurtful drop and without the link that joins them, or Infinity past limit. */
  const detour = (a, b, limit) => {
    const best = new Map([[a, 0]]), heap = [[0, a]]
    const push = (d, n) => { if (d > limit || d >= (best.get(n) ?? Infinity)) return; best.set(n, d); let i = heap.push([d, n]) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= d) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
    while (heap.length) {
      const top = heap[0], end = heap.pop()
      if (heap.length) { heap[0] = end; for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } }
      const [d, n] = top
      if (d > best.get(n)) continue
      if (n === b) return d
      const g = Math.floor(n / LAYERS), i = g % N, j = Math.floor(g / N)
      for (let q = 0; q < 8; q++) {
        const ii = i + DX[q], jj = j + DZ[q]
        if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue
        const o = (jj * N + ii) * LAYERS, dist = (q < 4 ? 1 : 1.414) * RES
        for (let l = 0; l < LAYERS; l++) { const m = o + l; if (!Number.isNaN(H[m]) && !sea(H[m]) && can(n, m, dist, SAFE)) push(d + dist, m) }
      }
      for (const m of links.get(n) ?? []) if (!(n === a && m === b) && !(n === b && m === a)) { const P = pos(n), Q = pos(m); push(d + Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]), m) }
    }
    return Infinity
  }
  return { RES, N, M, H, AIR, FLAG, CORE, biome, links, sea, waterOf, waterAt, floorNear, nodeAt, pos, join, can, flood, classify, patches, rescan, detour }
}

/** Joins the floors at the ends of everything the plan built. Returns what was built and each end that found no ground to stand on. drop: a ladder with such an end is marked off instead, and counts as not built from then on. */
export function planLinks(G, plan, drop = false) {
  const built = [], faults = []
  const link = (what, ax, ay, az, bx, by, bz) => {
    const a = G.nodeAt(ax, az, ay), b = G.nodeAt(bx, bz, by)
    built.push({ what, a, b, x: (ax + bx) / 2, z: (az + bz) / 2 })
    if (a < 0 || b < 0) faults.push(`${what} at ${((ax + bx) / 2).toFixed(0)}, ${((az + bz) / 2).toFixed(0)}: no standable ground at its ${a < 0 ? 'first' : 'second'} end`)
    else G.join(a, b)
    return a >= 0 && b >= 0
  }
  for (const L of plan.ladders) if (!L.off && !link('ladder', L.x - L.nx * 1.5, L.y0, L.z - L.nz * 1.5, L.x + L.nx * 1.5, L.y1, L.z + L.nz * 1.5) && drop) { L.off = true; built.pop(); faults.pop() }
  for (const b of [...plan.bridges, ...plan.arches]) {
    const ux = b.bx - b.ax, uz = b.bz - b.az, l = Math.hypot(ux, uz)
    link(b.kind, b.ax - (ux / l) * 1.2, b.ay, b.az - (uz / l) * 1.2, b.bx + (ux / l) * 1.2, b.by, b.bz + (uz / l) * 1.2)
  }
  for (const t of plan.tunnels) link('tunnel', t.ax - t.dx * 2.5, t.ay, t.az - t.dz * 2.5, t.bx + t.dx * 2.5, t.by, t.bz + t.dz * 2.5)
  return { built, faults }
}
