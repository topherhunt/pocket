// The v7 island's third layer: pathability. Small warped Voronoi cells are clustered into rooms, each a tilted plane fitted to the land (world.js T) and then knocked a little off it, so a ledge stands along every room border and pinches out wherever the two planes cross. Steep snow is left as scarps, rooms too steep to stand on. Every room that can be stood on is joined to every other, two ways: by a level border, a ford, a ladder or a tunnel. Bridges come last and only as crossovers. Design: design/pocket/11-terrain-v7.md. Three-free.
import { makeWorld, HALF, BIOMES, CANYON, DESERT, SWAMP, SNOW, SWAMP_WATER } from './world.js'
import { noise2, hash2, rand2, rng, clamp, lerp, smoothstep } from './noise.js'
import { NEAR, makeColumn, boreAt } from './column.js'
export { NEAR, makeColumn }

export const STEP = 0.9 // the tallest ledge climbed (m)
export const DROP = 2.5 // the tallest ledge dropped down safely
export const REACH = 12 // how far (m) from a room border the field still needs the room across it
const PITCH = 9, BUCKET = 18, CR = 3
const LADDER = 16, TALL = 42 // the tallest ladder placed freely (m), and as a last resort
const SCARP = { fall: 0.6, share: 0.7, g: [1.2, 1.9], tol: 4 } // snow: the seed fall past which a room may be a scarp, the share that are, a scarp's gradient bounds and cell tolerance
const SIDE = 3.5 // a span keeps this far (m) from ground standing over its deck
const SPIRE = 3 // a group of at most this many cells that nothing reaches is made too steep to stand on
const CROSS = { detour: 3, far: 50, gap: 18, seg: 140, rooms: 3, cells: 8 } // a bridge must save a walk of detour x its length and at least far (m), stand gap from the next, and have that many rooms and cells within seg of walking at each end

export function makePlan(seed = 1) {
  const world = makeWorld(seed), S = seed * 1000 + 500, rand = rng(seed * 7919 + 13)

  // Sites: a jittered hex lattice over the land, thinned by biome.
  const sx = [], sz = [], sT = [], sB = [], sS = []
  const rowH = PITCH * 0.866
  for (let j = 0; j * rowH < 2 * HALF; j++) for (let i = 0; i * PITCH < 2 * HALF; i++) {
    const h = hash2(i, j, S)
    const x = -HALF + (i + (j & 1) * 0.5 + ((h & 1023) / 1023 - 0.5) * 0.6) * PITCH, z = -HALF + (j + (((h >>> 10) & 1023) / 1023 - 0.5) * 0.6) * rowH
    const ls = world.landS(x, z)
    if (ls < 0.004) continue
    const t = world.T(x, z), b = world.biomeAt(x, z, t)
    if (((h >>> 20) & 1023) / 1023 >= BIOMES[b].keep) continue
    sx.push(x); sz.push(z); sT.push(t); sB.push(b); sS.push(ls)
  }
  const NS = sx.length
  const NB = Math.ceil((2 * HALF) / BUCKET), bStart = new Int32Array(NB * NB + 1), bList = new Int32Array(NS)
  const bucketOf = (x, z) => clamp(Math.floor((z + HALF) / BUCKET), 0, NB - 1) * NB + clamp(Math.floor((x + HALF) / BUCKET), 0, NB - 1)
  for (let i = 0; i < NS; i++) bStart[bucketOf(sx[i], sz[i]) + 1]++
  for (let k = 0; k < NB * NB; k++) bStart[k + 1] += bStart[k]
  { const fill = bStart.slice(0, NB * NB); for (let i = 0; i < NS; i++) bList[fill[bucketOf(sx[i], sz[i])]++] = i }

  // Cells are Voronoi in a warped space, so their edges wander.
  const warpX = (x, z) => x + 4.5 * noise2(x / 38, z / 38, S + 1) + 1.8 * noise2(x / 13, z / 13, S + 2)
  const warpZ = (x, z) => z + 4.5 * noise2(x / 38, z / 38, S + 3) + 1.8 * noise2(x / 13, z / 13, S + 4)
  function nearestSite(wx, wz) {
    const bi = Math.floor((wx + HALF) / BUCKET), bj = Math.floor((wz + HALF) / BUCKET)
    let best = -1, bd = 1e9
    for (let j = Math.max(0, bj - 2); j <= Math.min(NB - 1, bj + 2); j++) for (let i = Math.max(0, bi - 2); i <= Math.min(NB - 1, bi + 2); i++) {
      for (let q = bStart[j * NB + i], e = bStart[j * NB + i + 1]; q < e; q++) {
        const s = bList[q], d = (sx[s] - wx) ** 2 + (sz[s] - wz) ** 2
        if (d < bd) { bd = d; best = s }
      }
    }
    return best
  }

  // A coarse raster of cell ids over the island: cell adjacency, border samples, the map and the sun's shadow all read it.
  const GN = Math.ceil((2 * HALF) / CR), lab = new Int32Array(GN * GN).fill(-1)
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const x = -HALF + (i + 0.5) * CR, z = -HALF + (j + 0.5) * CR
    if (world.landS(x, z) > -0.012) lab[j * GN + i] = nearestSite(warpX(x, z), warpZ(x, z))
  }
  // Cell edges: [cell a, cell b, pixels, sum x, sum z, first x, first z, last x, last z] with a < b.
  const edgeAt = new Map(), edges = []
  const touch = (a, b, x, z) => {
    if (a > b) { const t = a; a = b; b = t }
    const key = a * NS + b
    let e = edgeAt.get(key)
    if (!e) { e = [a, b, 0, 0, 0, x, z, x, z]; edgeAt.set(key, e); edges.push(e) }
    e[2]++; e[3] += x; e[4] += z; e[7] = x; e[8] = z
  }
  for (let j = 0; j < GN - 1; j++) for (let i = 0; i < GN - 1; i++) {
    const k = j * GN + i, a = lab[k]
    if (a < 0) continue
    const x = -HALF + (i + 0.5) * CR, z = -HALF + (j + 0.5) * CR
    if (lab[k + 1] >= 0 && lab[k + 1] !== a) touch(a, lab[k + 1], x + CR / 2, z)
    if (lab[k + GN] >= 0 && lab[k + GN] !== a) touch(a, lab[k + GN], x, z + CR / 2)
  }
  const adj = Array.from({ length: NS }, () => [])
  for (const e of edges) if (e[2] >= 2) { adj[e[0]].push(e[1]); adj[e[1]].push(e[0]) }

  // Rooms: from a seed cell, take in neighbours that lie within tol of the seed's plane, up to a size drawn mostly small and sometimes vast.
  const roomOf = new Int32Array(NS).fill(-1)
  const rB = [], rN = [], rA = [], rGx = [], rGz = [], rCx = [], rCz = [], rMax = [], rCoast = [], rScarp = []
  const grown = [], order = Array.from({ length: NS }, (_, i) => i)
  for (let i = NS - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t }
  const capG = (gx, gz, m) => { const l = Math.hypot(gx, gz); return l > m ? m / l : 1 }
  for (const seedCell of order) {
    if (roomOf[seedCell] >= 0) continue
    const b = sB[seedCell], P = BIOMES[b], id = grown.length, x0 = sx[seedCell], z0 = sz[seedCell], t0 = sT[seedCell]
    let gx = (world.T(x0 + 4, z0) - world.T(x0 - 4, z0)) / 8, gz = (world.T(x0, z0 + 4) - world.T(x0, z0 - 4)) / 8
    const fall = Math.hypot(gx, gz), scarp = b === SNOW && fall > SCARP.fall && rand() < SCARP.share
    const gmax = fall > 0.45 && rand() < 0.2 ? 0.55 : P.gmax, steep = !scarp && fall > gmax
    let tol = P.tol
    if (scarp) { const m = clamp(fall, SCARP.g[0], SCARP.g[1]) / fall; gx *= m; gz *= m; tol = SCARP.tol }
    else if (steep) {
      // Ground too steep to walk straight up: the room is a ramp that climbs across the fall line, to one hand or the other.
      const phi = (0.9 + 0.5 * rand()) * (rand() < 0.5 ? -1 : 1), c = Math.cos(phi), s = Math.sin(phi), fx = gx / fall, fz = gz / fall
      gx = gmax * (c * fx - s * fz); gz = gmax * (s * fx + c * fz)
      tol += 2.2 * Math.min(fall - gmax, 0.6)
    }
    const cap = Math.round(P.cells[0] + (P.cells[1] - P.cells[0]) * rand() ** 2.2), cells = [seedCell]
    roomOf[seedCell] = id
    for (let q = 0; q < cells.length && cells.length < cap; q++) for (const nb of adj[cells[q]]) {
      if (roomOf[nb] >= 0 || sB[nb] !== b || cells.length >= cap) continue
      if (Math.abs(sT[nb] - (t0 + gx * (sx[nb] - x0) + gz * (sz[nb] - z0))) > tol) continue
      roomOf[nb] = id; cells.push(nb)
    }
    grown.push({ id, b, x0, z0, t0, gx, gz, gmax, steep, scarp, tol, cells })
  }
  // Scraps left between the grown rooms join whichever neighbour's plane passes nearest, if it passes near enough; what still stands alone is a boulder, a step or a pillar.
  for (const G of grown) {
    if (G.cells.length > 2) continue
    for (const s of G.cells) {
      let best = null, bd = 1e9
      for (const nb of adj[s]) {
        const H = grown[roomOf[nb]]
        if (H === G || H.b !== G.b || H.cells.length <= 2) continue
        const d = Math.abs(sT[s] - (H.t0 + H.gx * (sx[s] - H.x0) + H.gz * (sz[s] - H.z0))) / H.tol
        if (d < bd) { bd = d; best = H }
      }
      if (best && bd < 2.4) { best.cells.push(s); roomOf[s] = best.id }
    }
    G.cells = G.cells.filter((s) => roomOf[s] === G.id)
  }
  for (const G of grown) {
    const { b, x0, z0, t0, gmax, steep, scarp, cells } = G, P = BIOMES[b], n = cells.length
    if (!n) continue
    let { gx, gz } = G, cx = 0, cz = 0, ct = 0, coast = 1
    for (const s of cells) { roomOf[s] = rB.length; cx += sx[s]; cz += sz[s]; ct += sT[s]; coast = Math.min(coast, sS[s]) }
    cx /= n; cz /= n; ct /= n
    if (steep) ct = t0 + gx * (cx - x0) + gz * (cz - z0)
    else {
      // Off the ramps the plane is the least-squares fit of the room's cells: a scarp keeps it, steepened or eased into its bounds; walkable ground is knocked off true.
      if (n >= 3) {
        let xx = 0, xz = 0, zz = 0, xt = 0, zt = 0
        for (const s of cells) { const dx = sx[s] - cx, dz = sz[s] - cz, dt = sT[s] - ct; xx += dx * dx; xz += dx * dz; zz += dz * dz; xt += dx * dt; zt += dz * dt }
        const det = xx * zz - xz * xz
        if (det > 1e-3 * xx * zz) { gx = (xt * zz - zt * xz) / det; gz = (zt * xx - xt * xz) / det }
      }
    }
    if (scarp) { const l = Math.hypot(gx, gz), m = l > 0.05 ? clamp(l, SCARP.g[0], SCARP.g[1]) / l : 1; gx *= m; gz *= m }
    else if (!steep) {
      const ang = rand() * Math.PI * 2, m = P.tj * rand()
      gx += m * Math.cos(ang); gz += m * Math.sin(ang)
      const c = capG(gx, gz, gmax); gx *= c; gz *= c
    }
    rB.push(b); rN.push(n); rA.push(scarp ? ct : ct + P.shelf * (rand() * 2 - 1)); rGx.push(gx); rGz.push(gz); rCx.push(cx); rCz.push(cz); rMax.push(gmax); rCoast.push(coast < 0.16); rScarp.push(scarp ? 1 : 0)
  }
  const NR = rB.length

  // Floor detail by biome, laid over a room's plane: hummocks, slickrock, roots, dunes, marsh, drifts.
  const DETAIL = [
    (x, z) => 0.8 * noise2(x / 23, z / 23, S + 60) + 0.3 * noise2(x / 7.5, z / 7.5, S + 61),
    (x, z) => 0.5 * noise2(x / 31, z / 31, S + 62) + 0.15 * noise2(x / 6, z / 6, S + 63),
    (x, z) => 0.7 * noise2(x / 19, z / 19, S + 64) + 0.22 * noise2(x / 6.5, z / 6.5, S + 65),
    (x, z) => { const d = 1 - Math.abs(noise2(x / 82 + 0.3 * noise2(x / 200, z / 200, S + 68), z / 46, S + 66)); return 3.4 * d * d - 1.3 + 0.4 * noise2(x / 17, z / 17, S + 67) },
    (x, z) => 0.3 * noise2(x / 9, z / 9, S + 69) + 0.2 * noise2(x / 3.6, z / 3.6, S + 70),
    (x, z) => 0.8 * noise2(x / 38, z / 38, S + 71) + 0.2 * noise2(x / 11, z / 11, S + 72),
  ]
  const plane = (r, x, z) => rA[r] + rGx[r] * (x - rCx[r]) + rGz[r] * (z - rCz[r])
  /** A scarp's own relief over its plane: creased ribs running nowhere in particular. */
  // A scarp's ribs and gullies run down its fall line (c: the distance across it, a little oblique), so they never ease the slope along it into ground to stand on.
  const jag = (r, x, z) => {
    const l = Math.hypot(rGx[r], rGz[r]), dx = x - rCx[r], dz = z - rCz[r], c = (dx * rGz[r] - dz * rGx[r]) / l + (rand2(r, 3, S + 92) - 0.5) * 0.3 * (dx * rGx[r] + dz * rGz[r]) / l, k = 1 - Math.abs(noise2(c / 9, r * 0.37, S + 90))
    return 2.2 * k * k - 0.8 + 0.3 * noise2(c / 3.5, r * 0.37, S + 91)
  }
  const owner = (x, z) => { const s = nearestSite(warpX(x, z), warpZ(x, z)); return s < 0 ? -1 : roomOf[s] }

  // Room pairs: every border, sampled at up to three points per cell edge. s holds x, z per sample; ca/cb the cells either side.
  const pairAt = new Map(), pairs = []
  for (const e of edges) {
    const a0 = roomOf[e[0]], b0 = roomOf[e[1]]
    if (a0 === b0) continue
    const flip = a0 > b0, a = flip ? b0 : a0, b = flip ? a0 : b0, key = a * NR + b
    let p = pairAt.get(key)
    if (!p) { p = { a, b, s: [], ca: [], cb: [], channel: false, ford: null, w: 0, core: 0, need: 0, at: 0, link: false, open: false, via: '' }; pairAt.set(key, p); pairs.push(p) }
    const pts = e[2] >= 3 ? [e[5], e[6], e[3] / e[2], e[4] / e[2], e[7], e[8]] : [e[3] / e[2], e[4] / e[2]]
    for (let q = 0; q < pts.length; q += 2) { p.s.push(pts[q], pts[q + 1]); p.ca.push(flip ? e[1] : e[0]); p.cb.push(flip ? e[0] : e[1]) }
  }
  // Swamp borders are mostly water: a channel runs along them (never round a scrap of one or two cells), shoal at its edges and too deep to wade for core metres either side of its middle.
  for (const p of pairs) {
    if (rB[p.a] !== SWAMP || rB[p.b] !== SWAMP) continue
    const h = hash2(p.a, p.b, S + 80)
    p.channel = rN[p.a] > 2 && rN[p.b] > 2 && (h & 255) < 154
    p.w = 3.2 + 9 * (((h >>> 8) & 255) / 255) ** 2
    p.core = 1 + 1.6 * (((h >>> 16) & 255) / 255)
  }
  /** The step up from room a to room b at border sample i of a pair. */
  const stepAt = (p, i) => {
    const x = p.s[i * 2], z = p.s[i * 2 + 1]
    return plane(p.b, x, z) - plane(p.a, x, z) + (rB[p.a] === rB[p.b] ? 0 : DETAIL[rB[p.b]](x, z) - DETAIL[rB[p.a]](x, z))
  }
  const measure = (p) => { p.need = 1e9; for (let i = 0; i < p.s.length / 2; i++) { const d = Math.abs(stepAt(p, i)); if (d < p.need) { p.need = d; p.at = i } } }
  for (const p of pairs) measure(p)

  const roomAtPx = (x, z) => { const i = Math.floor((x + HALF) / CR), j = Math.floor((z + HALF) / CR); if (i < 0 || j < 0 || i >= GN || j >= GN) return -1; const s = lab[j * GN + i]; return s < 0 ? -1 : roomOf[s] }
  const walks = (p) => !rScarp[p.a] && !rScarp[p.b]
  const pairsOf = Array.from({ length: NR }, () => [])
  for (const p of pairs) { pairsOf[p.a].push(p); pairsOf[p.b].push(p) }

  // The levelled graph: borders that already pinch out are gates, then the cheapest nudge of a plane (or a crossing of a channel) between what is still apart, and a few more for loops. The solver closes them.
  const uf = new Int32Array(NR).map((_, i) => i), size = Int32Array.from(rN)
  const find = (i) => { while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i] } return i }
  const union = (a, b) => { a = find(a); b = find(b); if (a === b) return false; if (size[a] < size[b]) { const t = a; a = b; b = t } uf[b] = a; size[a] += size[b]; return true }
  const links = []
  const linkPair = (p) => {
    const x = p.s[p.at * 2], z = p.s[p.at * 2 + 1]
    p.link = true
    links.push({ a: p.a, b: p.b, ax: x, az: z, bx: x, bz: z, off: rB[p.a] === rB[p.b] ? 0 : DETAIL[rB[p.b]](x, z) - DETAIL[rB[p.a]](x, z) })
  }
  let gates = 0
  for (const p of pairs) if (walks(p) && !p.channel && p.need <= STEP * 0.75) { linkPair(p); union(p.a, p.b); gates++ }
  {
    const cand = []
    for (const p of pairs) if (walks(p) && !p.link && (p.channel || p.need <= 4.5)) cand.push({ cost: p.channel ? 2 + p.need : p.need, p })
    cand.sort((u, v) => u.cost - v.cost)
    for (const { cost, p } of cand) if (find(p.a) !== find(p.b) || rand() < (p.channel ? 0.22 : cost < 1.6 ? 0.3 : 0)) { linkPair(p); union(p.a, p.b) }
  }

  const beach = (v, sh) => { const h = Math.max(1.2 - Math.abs(v - sh), 0) / 1.2; return Math.min(v, sh) - h * h * 0.3 }
  const col = makeColumn(), det = new Float64Array(BIOMES.length), sh = new Float64Array(BIOMES.length)
  /** The plan at (x, z): the n rooms within REACH, nearest first. r their ids (r[0] the room standing here, -1 at sea), u how far (m) each one's border lies past this point (u[0] = 0), f each one's floor carried here, wet > 0 in a swamp channel. Fills and returns out (or a shared object). */
  function column(x, z, out = col) {
    const wx = warpX(x, z), wz = warpZ(x, z), cr = out.r, cd = out.u, cf = out.f
    const bi = Math.floor((wx + HALF) / BUCKET), bj = Math.floor((wz + HALF) / BUCKET)
    let n = 0
    for (let j = Math.max(0, bj - 2); j <= Math.min(NB - 1, bj + 2); j++) for (let i = Math.max(0, bi - 2); i <= Math.min(NB - 1, bi + 2); i++) {
      for (let q = bStart[j * NB + i], end = bStart[j * NB + i + 1]; q < end; q++) {
        const s = bList[q], d = (sx[s] - wx) ** 2 + (sz[s] - wz) ** 2, r = roomOf[s]
        if (n === NEAR && d >= cd[NEAR - 1]) continue
        let e = 0
        while (e < n && cr[e] !== r) e++
        if (e < n) { if (d >= cd[e]) continue } else if (n < NEAR) n++; else e = NEAR - 1
        while (e > 0 && cd[e - 1] > d) { cd[e] = cd[e - 1]; cr[e] = cr[e - 1]; e-- }
        cd[e] = d; cr[e] = r
      }
    }
    out.wet = 0
    if (!n) { out.n = 1; cr[0] = -1; cd[0] = 0; cf[0] = world.shore(x, z, 0); return out }
    const d0 = Math.sqrt(cd[0])
    let m = 1
    cd[0] = 0
    while (m < n && (cd[m] = (Math.sqrt(cd[m]) - d0) / 2) < REACH) m++
    out.n = n = m
    let got = 0, swamps = 0
    for (let i = 0; i < n; i++) {
      const r = cr[i], b = rB[r], bit = 1 << b
      if (!(got & bit)) { got |= bit; det[b] = DETAIL[b](x, z); sh[b] = world.shore(x, z, b) }
      cf[i] = plane(r, x, z) + det[b]
      if (rScarp[r]) cf[i] += jag(r, x, z)
      if (rCoast[r]) cf[i] = beach(cf[i], sh[b])
      if (b === SWAMP) swamps++
    }
    if (swamps > 1) {
      // Channels: along a watery border both banks sink under the water, to a shoal that is waded and, down the middle, a bed that is not. A bar of mud dams the deep where a ford crosses, and channels die out where the land falls to the sea.
      const wide = 0.5 + 0.2 * noise2(x / 21, z / 21, S + 81), bed = SWAMP_WATER - 2.3 - 1.2 * (0.5 + 0.5 * noise2(x / 33, z / 33, S + 82)), land = smoothstep(SWAMP_WATER + 0.5, SWAMP_WATER + 2, sh[SWAMP])
      const shoal = SWAMP_WATER - 0.3 - 0.4 * (0.5 + 0.5 * noise2(x / 9, z / 9, S + 85))
      let bar = 0
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
        if (rB[cr[i]] !== SWAMP || rB[cr[j]] !== SWAMP) continue
        const p = pairAt.get(Math.min(cr[i], cr[j]) * NR + Math.max(cr[i], cr[j]))
        if (!p || !p.channel) continue
        const hw = p.w * wide, u = cd[j] - cd[i], t = smoothstep(hw + 1.6, hw - 0.4, u) * land
        if (t <= 0) continue
        const to = lerp(shoal, bed, smoothstep(p.core + 1.2, p.core - 0.2, u))
        cf[i] = Math.min(cf[i], lerp(cf[i], to, t)); cf[j] = Math.min(cf[j], lerp(cf[j], to, t))
        if (i === 0) out.wet = Math.max(out.wet, t)
        if (p.ford) {
          const F = p.ford, dx = x - F[0], dz = z - F[1]
          bar = Math.max(bar, smoothstep(F[2] + 2.5, F[2], Math.abs(dz * F[3] - dx * F[4])) * smoothstep(p.core + 6, p.core + 3, Math.abs(dx * F[3] + dz * F[4])))
        }
      }
      if (bar > 0) {
        const mud = SWAMP_WATER + 0.1 + 0.16 * noise2(x / 2.7, z / 2.7, S + 83)
        for (let i = 0; i < n; i++) if (rB[cr[i]] === SWAMP) cf[i] = Math.max(cf[i], lerp(cf[i], mud, bar))
        out.wet *= 1 - bar
      }
    }
    return out
  }
  /** The plan's floor at (x, z): its room's plane with detail, channel and shore. */
  const floorAt = (x, z) => column(x, z).f[0]

  // Solve: each link wants its two planes level at its point. Planes shift and tilt (never past their steepest), big rooms least, the swamp hardly at all; a weak pull home keeps the land's shape until the last sweeps close the gates.
  const a0 = rA.slice(), gx0 = rGx.slice(), gz0 = rGz.slice()
  const inv = rN.map((n, r) => 1 / (n * (rB[r] === SWAMP ? 40 : 1))), rad2 = rN.map((n) => n * 22 + 20)
  for (let it = 0; it < 150; it++) {
    for (const L of links) {
      const A = L.a, Bq = L.b, dax = L.ax - rCx[A], daz = L.az - rCz[A], dbx = L.bx - rCx[Bq], dbz = L.bz - rCz[Bq]
      const d = plane(Bq, L.bx, L.bz) - plane(A, L.ax, L.az) + L.off
      const wa = inv[A], wb = inv[Bq], k = d / (wa * (1 + (dax * dax + daz * daz) / rad2[A]) + wb * (1 + (dbx * dbx + dbz * dbz) / rad2[Bq]))
      rA[A] += k * wa; rGx[A] += (k * wa * dax) / rad2[A]; rGz[A] += (k * wa * daz) / rad2[A]
      rA[Bq] -= k * wb; rGx[Bq] -= (k * wb * dbx) / rad2[Bq]; rGz[Bq] -= (k * wb * dbz) / rad2[Bq]
      let c = capG(rGx[A], rGz[A], rMax[A]); rGx[A] *= c; rGz[A] *= c
      c = capG(rGx[Bq], rGz[Bq], rMax[Bq]); rGx[Bq] *= c; rGz[Bq] *= c
    }
    if (it < 60) for (let r = 0; r < NR; r++) { rA[r] += (a0[r] - rA[r]) * 0.02; rGx[r] += (gx0[r] - rGx[r]) * 0.02; rGz[r] += (gz0[r] - rGz[r]) * 0.02 }
  }
  /** Land scarp r: it sits just above the highest ground its fall line runs onto, so a slide down it never ends on a lip or in a pocket. A neighbour over 6 m up is a wall it runs along instead, unless that is where its lowest edge is. */
  const land = (r) => {
    const l = Math.hypot(rGx[r], rGz[r])
    let foot = -Infinity, low = Infinity, lowD = 0
    for (const p of pairsOf[r]) {
      const sg = p.a === r ? 1 : -1
      for (let i = 0; i < p.s.length / 2; i++) {
        const nx = sx[p.cb[i]] - sx[p.ca[i]], nz = sz[p.cb[i]] - sz[p.ca[i]], d = sg * stepAt(p, i), h = plane(r, p.s[i * 2], p.s[i * 2 + 1])
        if (h < low) { low = h; lowD = d }
        if (d < 6 && sg * (nx * rGx[r] + nz * rGz[r]) < -0.35 * l * Math.hypot(nx, nz)) foot = Math.max(foot, d)
      }
    }
    rA[r] += Math.max(foot, lowD) + 0.3
  }
  /** Land a set of scarps, lowest first, so each lands on planes already set. */
  const landAll = (g) => { for (const r of [...g].sort((a, b) => rA[a] - rA[b])) land(r) }
  { const g = []; for (let r = 0; r < NR; r++) if (rScarp[r]) g.push(r); landAll(g) }

  // The planes are final from here, but for a scarp turned to a ramp or a room to a spire below. The walk: a border is open where its step is within STEP, or where a linked channel is crossed. nbr holds each room's open neighbours as (room, metres) pairs.
  const coastSite = (b) => { let best = -1; for (let i = 0; i < NS; i++) if (sB[i] === b && sS[i] > 0.02 && sS[i] < 0.05 && !rScarp[roomOf[i]] && (best < 0 || sz[i] > sz[best])) best = i; return best }
  const startRoom = roomOf[coastSite(0)]
  const nbr = Array.from({ length: NR }, () => []), cdist = (a, b) => Math.hypot(rCx[a] - rCx[b], rCz[a] - rCz[b])
  const join = (a, b, w) => { nbr[a].push(b, w); nbr[b].push(a, w); union(a, b) }
  uf.forEach((_, i) => { uf[i] = i }); size.set(rN)
  let unclosed = 0
  for (const p of pairs) {
    measure(p)
    if (!walks(p)) continue
    if (p.channel ? p.link : p.need <= STEP) { p.open = true; p.via = p.channel ? 'water' : 'level'; join(p.a, p.b, cdist(p.a, p.b)) } else if (p.link) unclosed++
  }

  // Everything built on the ground reserves a rectangle (cx, cz, axis, half length, half width, y0..y1); no two may touch unless one passes well over the other, and two tunnels or two arches (rock: the field holds one of each per column) not even then.
  const boxes = []
  const mkBox = (ax, az, bx, bz, hw, pad, y0, y1) => { const l = Math.hypot(bx - ax, bz - az); return { cx: (ax + bx) / 2, cz: (az + bz) / 2, ux: (bx - ax) / l, uz: (bz - az) / l, hl: l / 2 + pad, hw, y0, y1 } }
  const sat = (A, B) => {
    const dx = B.cx - A.cx, dz = B.cz - A.cz
    for (let q = 0; q < 4; q++) {
      const M = q < 2 ? A : B, ux = q & 1 ? -M.uz : M.ux, uz = q & 1 ? M.ux : M.uz
      const ra = A.hl * Math.abs(A.ux * ux + A.uz * uz) + A.hw * Math.abs(A.ux * uz - A.uz * ux), rb = B.hl * Math.abs(B.ux * ux + B.uz * uz) + B.hw * Math.abs(B.ux * uz - B.uz * ux)
      if (Math.abs(dx * ux + dz * uz) > ra + rb) return false
    }
    return true
  }
  const clash = (A) => boxes.some((B) => Math.abs(B.cx - A.cx) < 90 && Math.abs(B.cz - A.cz) < 90 && ((A.rock && A.rock === B.rock) || (A.y0 <= B.y1 + 8 && B.y0 <= A.y1 + 8)) && sat(A, B))

  const C2 = makeColumn()
  /** Where along (x0, z0) -> (x1, z1) room r's ground ends (0..1), given that it holds the first point and not the last; else null. */
  const rim = (x0, z0, x1, z1, r) => {
    if (owner(x0, z0) !== r || owner(x1, z1) === r) return null
    let a = 0, b = 1
    for (let it = 0; it < 7; it++) { const m = (a + b) / 2; if (owner(lerp(x0, x1, m), lerp(z0, z1, m)) === r) a = m; else b = m }
    return a
  }
  /** Sample i of a pair as [high room, low room, unit normal from low to high]. */
  const side = (p, i) => {
    const up = stepAt(p, i) > 0, cHi = up ? p.cb[i] : p.ca[i], cLo = up ? p.ca[i] : p.cb[i], nx = sx[cHi] - sx[cLo], nz = sz[cHi] - sz[cLo], l = Math.hypot(nx, nz)
    return [up ? p.b : p.a, up ? p.a : p.b, nx / l, nz / l]
  }

  // A ladder stands on a pair's lowest wall, where the wall is two rooms' and no third's. The field keeps that stretch of wall plumb (field.js calm).
  const ladders = []
  function ladderAt(p, maxH) {
    const n = p.s.length / 2, ord = Array.from({ length: n }, (_, i) => i).sort((u, v) => Math.abs(stepAt(p, u)) - Math.abs(stepAt(p, v)))
    for (const i of ord) {
      if (Math.abs(stepAt(p, i)) > maxH + 2) break
      const [hi, lo, nx, nz] = side(p, i), x0 = p.s[i * 2], z0 = p.s[i * 2 + 1], e = rim(x0 - nx * 4, z0 - nz * 4, x0 + nx * 4, z0 + nz * 4, lo)
      if (e === null) continue
      const x = x0 + nx * (8 * e - 4), z = z0 + nz * (8 * e - 4)
      column(x - nx * 0.7, z - nz * 0.7, C2)
      if (C2.r[0] !== lo || (C2.n > 2 && C2.u[2] < 3.2)) continue
      const y0 = C2.f[0]
      column(x + nx * 0.7, z + nz * 0.7, C2)
      if (C2.r[0] !== hi) continue
      const y1 = C2.f[0], h = y1 - y0
      if (h > maxH) continue
      if (h <= STEP) return { free: true }
      const box = mkBox(x - nx * 2.4, z - nz * 2.4, x + nx * 2.4, z + nz * 2.4, 1.3, 0, y0, y1 + 2)
      if (!clash(box)) return { x, z, nx, nz, y0, y1, h, a: lo, b: hi, box }
    }
    return null
  }

  // Tunnels: from the foot of a wall, straight in under ground that stays a roof's thickness above the floor line, out to a room standing at about the height it left.
  const O = [0, 0, 0, 0], tunAt = new Map(), tunnels = []
  for (const p of pairs) for (let i = 0; i < p.s.length / 2; i++) {
    if (Math.abs(stepAt(p, i)) < 4.5) continue
    const [hiR, loR, nx, nz] = side(p, i)
    if (rScarp[loR] || rB[loR] === SWAMP) continue
    const x0 = p.s[i * 2], z0 = p.s[i * 2 + 1], h0 = plane(loR, x0, z0), mt = [], mf = []
    for (let t = 3; t <= 54; t += 3) {
      const x = x0 + nx * t, z = z0 + nz * t, r = roomAtPx(x, z)
      if (r < 0) break
      const f = plane(r, x, z)
      if (mt.length && r !== loR && r !== hiR && !rScarp[r] && rB[r] !== SWAMP && t >= 6 && Math.abs(f - h0) <= 0.18 * t + 1) {
        let roofed = true
        for (let m = 0; m < mt.length && roofed; m++) roofed = mf[m] >= h0 + ((f - h0) * mt[m]) / t + 4.2
        if (roofed) {
          const key = Math.min(loR, r) * NR + Math.max(loR, r), old = tunAt.get(key)
          if (!old || old.t > t) tunAt.set(key, { a: loR, b: r, x0, z0, nx, nz, t, used: false })
          break
        }
      }
      if (f < h0 + 4) break
      mt.push(t); mf.push(f)
    }
  }
  /** Fit a found tunnel to the ground: its mouths on the two walls, rock over and beside its whole winding line. Sets its geometry and box; false if the ground does not hold it. */
  function fitTunnel(t) {
    if (t.box !== undefined) return t.box !== null
    t.box = null
    const { x0, z0, nx, nz } = t, ea = rim(x0 - nx * 4, z0 - nz * 4, x0 + nx * 4, z0 + nz * 4, t.a), eb = ea === null ? null : rim(x0 + nx * (t.t + 1), z0 + nz * (t.t + 1), x0 + nx * (t.t - 3), z0 + nz * (t.t - 3), t.b)
    if (eb === null) return false
    const ta = 8 * ea - 4, tb = t.t + 1 - 4 * eb, len = tb - ta, ax = x0 + nx * ta, az = z0 + nz * ta, bx = x0 + nx * tb, bz = z0 + nz * tb
    if (len < 6 || len > 56) return false
    column(ax - nx * 1.2, az - nz * 1.2, C2)
    if (C2.r[0] !== t.a) return false
    const ay = C2.f[0]
    column(bx + nx * 1.2, bz + nz * 1.2, C2)
    if (C2.r[0] !== t.b) return false
    const by = C2.f[0], h = hash2(t.a, t.b, S + 98)
    if (Math.abs(by - ay) > 0.2 * len + 0.5) return false
    Object.assign(t, { ax, ay, az, bx, by, bz, dx: nx, dz: nz, len, amp: Math.min(4.5, 0.14 * len) * (0.45 + 0.55 * ((h & 255) / 255)), ph: ((h >>> 8) & 1023) / 1023, id: S + 400 + ((h >>> 18) & 4095), end: 4, roof: [] })
    for (let i = 0; i <= 12; i++) {
      const q = i / 12
      boreAt(t, q, O)
      const cx = ax + nx * q * len - nz * O[0], cz = az + nz * q * len + nx * O[0], fl = lerp(ay, by, q) + O[1]
      t.roof.push(floorAt(cx, cz) - fl)
      if (i < 2 || i > 10) continue
      if (t.roof[i] < 3.6) return false
      for (const s of [-1, 1]) if (floorAt(cx - nz * s * (O[2] + 2.5), cz + nx * s * (O[2] + 2.5)) - fl < 3) return false
    }
    t.roof[0] = t.roof[1] = t.roof[2]; t.roof[12] = t.roof[11] = t.roof[10]
    const box = mkBox(ax, az, bx, bz, t.amp + 6, t.end + 1, Math.min(ay, by) - 1, Math.max(ay, by) + 8)
    box.rock = 1
    if (clash(box)) return false
    t.box = box
    return true
  }
  const takeTunnel = (t) => { t.used = true; tunnels.push(t); boxes.push(t.box); join(t.a, t.b, cdist(t.a, t.b)) }

  /** Join what is still apart by the cheapest ladders (up to maxH) and tunnels. */
  function connect(maxH) {
    const cand = []
    for (const p of pairs) if (!p.open && !p.channel && walks(p) && p.need <= maxH && find(p.a) !== find(p.b)) cand.push({ cost: 2 + 0.35 * p.need, p })
    for (const t of tunAt.values()) if (!t.used && walks(t) && find(t.a) !== find(t.b)) cand.push({ cost: 3.5 + 0.07 * t.t, t })
    cand.sort((u, v) => u.cost - v.cost)
    for (const { p, t } of cand) {
      if (find((p ?? t).a) === find((p ?? t).b)) continue
      if (t) { if (fitTunnel(t)) takeTunnel(t); continue }
      const L = ladderAt(p, maxH)
      if (!L) continue
      p.open = true; p.via = L.free ? 'step' : 'ladder'
      if (L.free) { join(p.a, p.b, cdist(p.a, p.b)); continue }
      ladders.push(L); boxes.push(L.box); join(p.a, p.b, cdist(p.a, p.b) + 20 + 2 * L.h)
    }
  }
  /** The groups of standable rooms still cut off from the start, as lists of rooms. */
  function apart() {
    const main = find(startRoom), by = new Map()
    for (let r = 0; r < NR; r++) { if (rScarp[r]) continue; const f = find(r); if (f === main) continue; if (!by.has(f)) by.set(f, []); by.get(f).push(r) }
    return [...by.values()]
  }
  /** Make room r too steep to stand on, and take away whatever was built to it. */
  const spire = (r) => {
    for (const list of [ladders, tunnels]) for (let i = list.length - 1; i >= 0; i--) if (list[i].a === r || list[i].b === r) { boxes.splice(boxes.indexOf(list[i].box), 1); list.splice(i, 1) }
    const l = Math.hypot(rGx[r], rGz[r]), ang = rand2(r, 7, S + 99) * Math.PI * 2, fx = l > 0.03 ? rGx[r] / l : Math.cos(ang), fz = l > 0.03 ? rGz[r] / l : Math.sin(ang)
    rGx[r] = fx * 1.15; rGz[r] = fz * 1.15; rScarp[r] = 1
    for (const p of pairsOf[r]) p.open = false
  }
  /** Turn scarp r into a ramp across its fall line that meets room w level at the middle of their border p, and open whatever borders that leaves level. */
  const ramp = (r, w, p) => {
    const l = Math.hypot(rGx[r], rGz[r]), fx = rGx[r] / l, fz = rGz[r] / l, phi = (0.9 + 0.5 * rand()) * (rand() < 0.5 ? -1 : 1), g = BIOMES[rB[r]].gmax, c = Math.cos(phi), s = Math.sin(phi), i = (p.s.length / 2) >> 1
    rGx[r] = g * (c * fx - s * fz); rGz[r] = g * (s * fx + c * fz); rMax[r] = g; rScarp[r] = 0
    rA[r] += plane(w, p.s[i * 2], p.s[i * 2 + 1]) - plane(r, p.s[i * 2], p.s[i * 2 + 1])
    for (const o of pairsOf[r]) { measure(o); if (walks(o) && !o.open && o.need <= STEP) { o.open = true; o.via = 'ramp'; join(o.a, o.b, cdist(o.a, o.b)) } }
  }
  const cellsOf = (g) => g.reduce((n, r) => n + rN[r], 0)
  let spires = 0, ramps = 0
  connect(LADDER)
  for (const g of apart()) if (cellsOf(g) <= SPIRE && g.every((r) => rB[r] !== SWAMP)) { g.forEach(spire); landAll(g); spires += g.length }
  // What only scarps wall in gets a way out through the scarp it shares most border with, turned back into a ramp.
  const byBorder = pairs.filter((p) => rB[p.a] === SNOW && rB[p.b] === SNOW).sort((u, v) => v.s.length - u.s.length)
  for (let round = 0; round < 8; round++) {
    const main = find(startRoom), done = new Set()
    for (const p of byBorder) {
      if (rScarp[p.a] === rScarp[p.b]) continue
      const w = rScarp[p.a] ? p.b : p.a, root = find(w)
      if (root === main || done.has(root)) continue
      done.add(root); ramp(rScarp[p.a] ? p.a : p.b, w, p); ramps++
    }
    if (!done.size) break
    connect(LADDER)
  }
  connect(TALL)
  let lost = 0, lostCells = 0
  for (const g of apart()) {
    if (cellsOf(g) <= SPIRE * 8 && g.every((r) => rB[r] !== SWAMP)) { g.forEach(spire); landAll(g); spires += g.length } else { lost += g.length; lostCells += cellsOf(g) }
  }
  const home = new Uint8Array(NR), mainRoot = find(startRoom)
  for (let r = 0; r < NR; r++) home[r] = !rScarp[r] && find(r) === mainRoot ? 1 : 0

  const standsOn = (x, z, y, tol) => { column(x, z, C2); return C2.r[0] >= 0 && !rScarp[C2.r[0]] && Math.abs(C2.f[0] - y) <= tol }
  /** A deck's end at (x, y, z), with (ux, uz) pointing off the deck, feeds onto ground a walker can use: straight ahead and to either hand. */
  const apron = (x, z, y, ux, uz) => standsOn(x + ux * 1.6, z + uz * 1.6, y, 0.9) && standsOn(x + ux * 3.2, z + uz * 3.2, y, 1.5) && standsOn(x + ux * 1.6 - uz * 1.1, z + uz * 1.6 + ux * 1.1, y, 1) && standsOn(x + ux * 1.6 + uz * 1.1, z + uz * 1.6 - ux * 1.1, y, 1)

  // Swamp crossings: every linked channel is crossed by something seen. A plank walk or a fallen log from bank to bank where the banks take one, else a bar of mud.
  const bridges = [], arches = [], kinds = { log: 0, plank: 0, rope: 0, arch: 0, bar: 0 }
  for (const p of pairs) {
    if (!p.channel || !p.link) continue
    const i = p.at, x = p.s[i * 2], z = p.s[i * 2 + 1], h = hash2(p.a, p.b, S + 84), pick = (h & 255) / 255
    let nx = sx[p.cb[i]] - sx[p.ca[i]], nz = sz[p.cb[i]] - sz[p.ca[i]], made = false
    const l = Math.hypot(nx, nz)
    nx /= l; nz /= l
    if (pick >= 0.35) {
      const bank = (dir) => { for (let t = 0.75; t <= 12; t += 0.75) { column(x + dir * nx * t, z + dir * nz * t, C2); if (C2.f[0] >= SWAMP_WATER + 0.25 && !rScarp[C2.r[0]]) return [x + dir * nx * (t + 0.9), Math.max(C2.f[0], SWAMP_WATER + 0.4), z + dir * nz * (t + 0.9)] } return null }
      const A = bank(-1), B = A && bank(1), len = B ? Math.hypot(B[0] - A[0], B[2] - A[2]) : 0
      if (B && len >= 3.5 && len <= 22 && apron(A[0], A[2], A[1], -nx, -nz) && apron(B[0], B[2], B[1], nx, nz)) {
        const kind = len <= 11 && pick < 0.65 ? 'log' : 'plank', w = kind === 'log' ? 1.1 + 0.5 * (((h >>> 8) & 255) / 255) : 1.6 + 0.5 * (((h >>> 8) & 255) / 255)
        const box = mkBox(A[0], A[2], B[0], B[2], w / 2 + 1, 3.2, Math.min(A[1], B[1]) - 1, Math.max(A[1], B[1]) + 2.5)
        if (!clash(box)) { boxes.push(box); bridges.push({ kind, ax: A[0], ay: A[1], az: A[2], bx: B[0], by: B[1], bz: B[2], w, ra: p.a, rb: p.b, low: true }); kinds[kind]++; made = true }
      }
    }
    if (!made) { p.ford = [x, z, 2.2 + 2.6 * (((h >>> 16) & 255) / 255), nx, nz]; kinds.bar++ }
  }

  // Spans: from the rim of a tall ledge, straight out over the low ground to another room standing at about the same height. A pair of rooms keeps its few shortest lines, since the ground refuses most.
  const spanAt = new Map()
  for (const p of pairs) for (let i = 0; i < p.s.length / 2; i++) {
    if (Math.abs(stepAt(p, i)) < 5) continue
    const [hiR, loR, ux, uz] = side(p, i), nx = -ux, nz = -uz
    if (!home[hiR]) continue
    const x0 = p.s[i * 2], z0 = p.s[i * 2 + 1], h0 = plane(hiR, x0, z0)
    for (let t = 6; t <= 45; t += 3) {
      const x = x0 + nx * t, z = z0 + nz * t, r = roomAtPx(x, z)
      if (r < 0 || r === hiR) break
      const f = plane(r, x, z)
      if (f < h0 - 4) continue
      if (r !== loR && home[r] && Math.abs(f - h0) <= 3 && t >= 8) {
        const key = Math.min(hiR, r) * NR + Math.max(hiR, r), list = spanAt.get(key) ?? spanAt.set(key, []).get(key)
        list.push({ a: hiR, b: r, x0, z0, nx, nz, t })
      }
      break
    }
  }
  /** Fit a span to the ground: its ends just inside the two rims, air under it, no taller ground within SIDE of its line (a wall beside a deck stands out over it), an apron at each end. Sets its geometry; false if the ground does not hold it. */
  function fitSpan(sp) {
    const { x0, z0, nx, nz } = sp, ea = rim(x0 - nx * 4, z0 - nz * 4, x0 + nx * 4, z0 + nz * 4, sp.a), eb = ea === null ? null : rim(x0 + nx * (sp.t + 1), z0 + nz * (sp.t + 1), x0 + nx * (sp.t - 3), z0 + nz * (sp.t - 3), sp.b)
    if (eb === null) return false
    const ta = 8 * ea - 4 - 1.3, tb = sp.t + 1 - 4 * eb + 1.3, len = tb - ta, ax = x0 + nx * ta, az = z0 + nz * ta, bx = x0 + nx * tb, bz = z0 + nz * tb
    if (len < 7 || len > 48) return false
    column(ax, az, C2)
    if (C2.r[0] !== sp.a) return false
    const ay = C2.f[0]
    column(bx, bz, C2)
    if (C2.r[0] !== sp.b) return false
    const by = C2.f[0]
    if (Math.abs(by - ay) > 0.25 * len) return false
    for (const [q, air] of [[0.15, 1.2], [0.3, 3], [0.5, 4.5], [0.7, 3], [0.85, 1.2]]) if (lerp(ay, by, q) - floorAt(lerp(ax, bx, q), lerp(az, bz, q)) < air) return false
    for (let q = 0; q <= len; q += 1.5) { column(ax + nx * q, az + nz * q, C2); for (let i = 0; i < C2.n; i++) if (C2.u[i] < SIDE && C2.f[i] > lerp(ay, by, q / len) + 2.5) return false }
    if (!apron(ax, az, ay, -nx, -nz) || !apron(bx, bz, by, nx, nz)) return false
    Object.assign(sp, { ax, ay, az, bx, by, bz, len, clear: lerp(ay, by, 0.5) - floorAt(lerp(ax, bx, 0.5), lerp(az, bz, 0.5)) })
    return true
  }

  // Walking distance over the open graph, by Dijkstra out to a limit. segRooms and segCells tally what lies within CROSS.seg of the source.
  const dist = new Float64Array(NR).fill(Infinity), hk = [], hv = []
  let segRooms = 0, segCells = 0
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const u = (i - 1) >> 1; if (hk[u] <= k) break; hk[i] = hk[u]; hv[i] = hv[u]; i = u } hk[i] = k; hv[i] = v }
  const pop = () => { const top = hv[0], k = hk.pop(), v = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = k; hv[i] = v } return top }
  /** True if dst lies within limit of src on foot. */
  function within(src, dst, limit) {
    const seen = [src], far = Math.max(limit, CROSS.seg)
    let hit = false
    hk.length = hv.length = 0; segRooms = segCells = 0
    dist[src] = 0; push(0, src)
    while (hk.length && !hit) {
      const k = hk[0], r = pop()
      if (k > dist[r]) continue
      if (k > far) break
      if (r === dst && k < limit) { hit = true; break }
      if (k <= CROSS.seg) { segRooms++; segCells += rN[r] }
      const e = nbr[r]
      for (let i = 0; i < e.length; i += 2) { const d = k + e[i + 1]; if (d < dist[e[i]]) { if (dist[e[i]] === Infinity) seen.push(e[i]); dist[e[i]] = d; push(d, e[i]) } }
    }
    for (const r of seen) dist[r] = Infinity
    return hit
  }
  const segment = () => segRooms >= CROSS.rooms && segCells >= CROSS.cells

  // Crossovers: a span or a spare tunnel is built only between two stretches of path that are each worth reaching and a long walk apart, clear of everything already built. Each one taken shortens the walk for the next, so they do not bunch.
  const mids = []
  const cross = [...spanAt.values()].flatMap((list) => list.sort((u, v) => u.t - v.t).slice(0, 5).map((sp, i) => ({ key: hash2(sp.a, sp.b, S + 96) + i / 8, sp }))).concat([...tunAt.values()].filter((t) => !t.used).map((t) => ({ key: hash2(t.a, t.b, S + 97), t })))
  cross.sort((u, v) => u.key - v.key)
  for (const { sp, t } of cross) {
    const o = sp ?? t
    if (!home[o.a] || !home[o.b]) continue
    if (sp ? !fitSpan(sp) : !fitTunnel(t)) continue
    const mx = (o.ax + o.bx) / 2, mz = (o.az + o.bz) / 2
    if (mids.some((m) => Math.abs(m[0] - mx) < CROSS.gap && Math.abs(m[1] - mz) < CROSS.gap && Math.hypot(m[0] - mx, m[1] - mz) < CROSS.gap)) continue
    if (within(o.a, o.b, Math.max(CROSS.detour * o.len, CROSS.far)) || !segment()) continue
    if (within(o.b, -1, 0) || !segment()) continue
    if (t) { takeTunnel(t); mids.push([mx, mz]); continue }
    const h = hash2(sp.a, sp.b, S + 95), pick = (h & 255) / 255, wide = ((h >>> 8) & 255) / 255, bA = rB[sp.a], bB = rB[sp.b], wet = bA === SWAMP || bB === SWAMP, dry = bA === DESERT || bA === CANYON
    const kind = sp.len <= 17 && bA !== DESERT && Math.abs(sp.by - sp.ay) <= 0.12 * sp.len && pick < 0.75 ? 'log' : !wet && sp.len >= 9 && sp.len <= 32 && sp.clear >= 6 && pick > (dry ? 0.3 : 0.5) ? 'arch' : sp.len <= 22 ? 'plank' : 'rope'
    const w = kind === 'log' ? 1.1 + 0.5 * wide : kind === 'arch' ? 1.5 + 1.5 * wide : kind === 'plank' ? 1.6 + 0.6 * wide : 1.5
    const box = mkBox(sp.ax, sp.az, sp.bx, sp.bz, kind === 'arch' ? w * 1.6 + 1.2 : w / 2 + 1, 3.4, Math.min(sp.ay, sp.by) - 1, Math.max(sp.ay, sp.by) + 2.5)
    if (kind === 'arch') box.rock = 2
    if (clash(box)) continue
    const b = { kind, ax: sp.ax, ay: sp.ay, az: sp.az, bx: sp.bx, by: sp.by, bz: sp.bz, w, ra: sp.a, rb: sp.b, low: false }
    if (kind === 'arch') { b.rise = clamp(0.42 * sp.len, 3, sp.clear - 1.5); arches.push(b) } else bridges.push(b)
    boxes.push(box); mids.push([mx, mz]); kinds[kind]++
    join(sp.a, sp.b, sp.len + 10)
  }

  const rooms = { n: NR, biome: rB, cells: rN, a: rA, gx: rGx, gz: rGz, cx: rCx, cz: rCz, scarp: rScarp, home }

  // Tallies. cells counts ground that can be stood on; ledges are counted by border sample between such rooms, in the classes a walker meets.
  const stats = { sites: NS, rooms: NR, gates, unclosed, links: links.length, scarps: 0, scarpCells: 0, spires, ramps, cells: 0, homeCells: 0, lost, lostCells, ladders: ladders.length, tallest: 0, laddersOver: 0, tunnels: tunnels.length, kinds, biggest: 0, ledges: { level: 0, climb: 0, drop: 0, hurt: 0, deadly: 0, water: 0 }, byBiome: BIOMES.map((B) => ({ name: B.name, rooms: 0, cells: 0, homeCells: 0, scarpCells: 0 })) }
  for (let r = 0; r < NR; r++) {
    const B = stats.byBiome[rB[r]]
    B.rooms++
    if (rScarp[r]) { stats.scarps++; stats.scarpCells += rN[r]; B.scarpCells += rN[r]; continue }
    stats.cells += rN[r]; B.cells += rN[r]; stats.biggest = Math.max(stats.biggest, rN[r])
    if (home[r]) { stats.homeCells += rN[r]; B.homeCells += rN[r] }
  }
  for (const L of ladders) { stats.tallest = Math.max(stats.tallest, L.h); if (L.h > LADDER) stats.laddersOver++ }
  for (const p of pairs) {
    if (!walks(p)) continue
    for (let i = 0; i < p.s.length / 2; i++) {
      const d = Math.abs(stepAt(p, i)), L = stats.ledges
      if (p.channel) L.water++; else if (d <= 0.5) L.level++; else if (d <= STEP) L.climb++; else if (d <= DROP) L.drop++; else if (d < 5) L.hurt++; else L.deadly++
    }
  }

  // The sun's shadow reads a coarse height map of the planes.
  const SR = CR * 2, SN = Math.floor(GN / 2), sunH = new Float32Array(SN * SN)
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    let h = 0
    for (let q = 0; q < 4; q++) { const s = lab[(j * 2 + (q >> 1)) * GN + i * 2 + (q & 1)]; if (s < 0) continue; const r = roomOf[s], x = -HALF + (i + 0.5) * SR, z = -HALF + (j + 0.5) * SR, p = plane(r, x, z); h = Math.max(h, rCoast[r] ? Math.min(p, world.shore(x, z, rB[r])) : p) }
    sunH[j * SN + i] = h
  }
  /** The plane height that can shade (x, z), from the coarse map. */
  const shadeAt = (x, z) => { const i = Math.floor((x + HALF) / SR), j = Math.floor((z + HALF) / SR); return i < 0 || j < 0 || i >= SN || j >= SN ? 0 : sunH[j * SN + i] }

  let sig = NS * 31 + NR + ladders.length * 7 + tunnels.length * 13 + bridges.length * 17 + arches.length * 19
  for (let r = 0; r < NR; r += 7) sig = (Math.imul(sig, 31) + Math.round(rA[r] * 100)) | 0
  const start = { room: startRoom, x: rCx[startRoom], z: rCz[startRoom] }
  return { seed, S, world, rooms, pairs, links, bridges, arches, tunnels, ladders, necks: [], plains: [], boxes, stats, start, sig, column, floorAt, shadeAt, plane, owner, raster: { n: GN, res: CR, lab, roomOf }, sites: { x: sx, z: sz, T: sT, biome: sB } }
}
