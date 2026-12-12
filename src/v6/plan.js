// The v6 island's third layer: pathability. Small warped Voronoi cells are clustered into rooms, each a tilted plane fitted to the land (world.js T) and then knocked a little off it, so a ledge stands along every room border and pinches out wherever the two planes cross. The rooms and the places they can be crossed are one graph over the whole island; the solver nudges planes until it is connected. Design: design/pocket/10-terrain-v6.md. Three-free.
import { makeWorld, HALF, BIOMES, SWAMP, SWAMP_WATER } from './world.js'
import { noise2, hash2, rng, clamp, lerp, smoothstep } from './noise.js'

export const STEP = 0.9 // the tallest ledge climbed (m)
export const DROP = 2.5 // the tallest ledge dropped down safely
export const REACH = 12 // how far (m) from a room border the field still needs the room across it
const PITCH = 9, BUCKET = 18, CR = 3
const BREACH = 12 // a walled-off group of at least this many cells gets a way in however tall its wall
export const NEAR = 6 // the most rooms a column carries
export const makeColumn = () => ({ n: 0, r: new Int32Array(NEAR), u: new Float32Array(NEAR), f: new Float32Array(NEAR), wet: 0 })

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
  const rB = [], rN = [], rA = [], rGx = [], rGz = [], rCx = [], rCz = [], rMax = [], rCoast = []
  const grown = [], order = Array.from({ length: NS }, (_, i) => i)
  for (let i = NS - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t }
  const capG = (gx, gz, m) => { const l = Math.hypot(gx, gz); return l > m ? m / l : 1 }
  for (const seedCell of order) {
    if (roomOf[seedCell] >= 0) continue
    const b = sB[seedCell], P = BIOMES[b], id = grown.length, x0 = sx[seedCell], z0 = sz[seedCell], t0 = sT[seedCell]
    let gx = (world.T(x0 + 4, z0) - world.T(x0 - 4, z0)) / 8, gz = (world.T(x0, z0 + 4) - world.T(x0, z0 - 4)) / 8
    const fall = Math.hypot(gx, gz), gmax = fall > 0.45 && rand() < 0.2 ? 0.55 : P.gmax, steep = fall > gmax
    let tol = P.tol
    if (steep) {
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
    grown.push({ id, b, x0, z0, t0, gx, gz, gmax, steep, tol, cells })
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
    const { b, x0, z0, t0, gmax, steep, cells } = G, P = BIOMES[b], n = cells.length
    if (!n) continue
    let { gx, gz } = G, cx = 0, cz = 0, ct = 0, coast = 1
    for (const s of cells) { roomOf[s] = rB.length; cx += sx[s]; cz += sz[s]; ct += sT[s]; coast = Math.min(coast, sS[s]) }
    cx /= n; cz /= n; ct /= n
    if (steep) ct = t0 + gx * (cx - x0) + gz * (cz - z0)
    else {
      // On walkable ground the plane is the least-squares fit of the room's cells, then knocked off true.
      if (n >= 3) {
        let xx = 0, xz = 0, zz = 0, xt = 0, zt = 0
        for (const s of cells) { const dx = sx[s] - cx, dz = sz[s] - cz, dt = sT[s] - ct; xx += dx * dx; xz += dx * dz; zz += dz * dz; xt += dx * dt; zt += dz * dt }
        const det = xx * zz - xz * xz
        if (det > 1e-3 * xx * zz) { gx = (xt * zz - zt * xz) / det; gz = (zt * xx - xt * xz) / det }
      }
      const ang = rand() * Math.PI * 2, m = P.tj * rand()
      gx += m * Math.cos(ang); gz += m * Math.sin(ang)
      const c = capG(gx, gz, gmax); gx *= c; gz *= c
    }
    rB.push(b); rN.push(n); rA.push(ct + P.shelf * (rand() * 2 - 1)); rGx.push(gx); rGz.push(gz); rCx.push(cx); rCz.push(cz); rMax.push(gmax); rCoast.push(coast < 0.16)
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

  // Room pairs: every border, sampled at up to three points per cell edge. s holds x, z per sample; ca/cb the cells either side.
  const pairAt = new Map(), pairs = []
  for (const e of edges) {
    const a0 = roomOf[e[0]], b0 = roomOf[e[1]]
    if (a0 === b0) continue
    const flip = a0 > b0, a = flip ? b0 : a0, b = flip ? a0 : b0, key = a * NR + b
    let p = pairAt.get(key)
    if (!p) { p = { a, b, s: [], ca: [], cb: [], channel: false, ford: null, w: 0, need: 0, at: 0, link: false }; pairAt.set(key, p); pairs.push(p) }
    const pts = e[2] >= 3 ? [e[5], e[6], e[3] / e[2], e[4] / e[2], e[7], e[8]] : [e[3] / e[2], e[4] / e[2]]
    for (let q = 0; q < pts.length; q += 2) { p.s.push(pts[q], pts[q + 1]); p.ca.push(flip ? e[1] : e[0]); p.cb.push(flip ? e[0] : e[1]) }
  }
  // Swamp borders are mostly water: a channel too deep to wade runs along them.
  for (const p of pairs) {
    if (rB[p.a] !== SWAMP || rB[p.b] !== SWAMP) continue
    const h = hash2(p.a, p.b, S + 80)
    p.channel = (h & 255) < 180
    p.w = 3.2 + 9 * (((h >>> 8) & 255) / 255) ** 2
  }
  /** The step up from room a to room b at border sample i of a pair. */
  const stepAt = (p, i) => {
    const x = p.s[i * 2], z = p.s[i * 2 + 1]
    return plane(p.b, x, z) - plane(p.a, x, z) + (rB[p.a] === rB[p.b] ? 0 : DETAIL[rB[p.b]](x, z) - DETAIL[rB[p.a]](x, z))
  }
  const measure = (p) => { p.need = 1e9; for (let i = 0; i < p.s.length / 2; i++) { const d = Math.abs(stepAt(p, i)); if (d < p.need) { p.need = d; p.at = i } } }
  for (const p of pairs) measure(p)

  // Spans: from the top of a tall ledge, straight out over the low ground to another room standing at about the same height.
  const roomAtPx = (x, z) => { const i = Math.floor((x + HALF) / CR), j = Math.floor((z + HALF) / CR); if (i < 0 || j < 0 || i >= GN || j >= GN) return -1; const s = lab[j * GN + i]; return s < 0 ? -1 : roomOf[s] }
  const spanAt = new Map()
  for (const p of pairs) for (let i = 0; i < p.s.length / 2; i++) {
    const d = stepAt(p, i)
    if (Math.abs(d) < 5) continue
    const hiR = d > 0 ? p.b : p.a, loR = d > 0 ? p.a : p.b, cHi = d > 0 ? p.cb[i] : p.ca[i], cLo = d > 0 ? p.ca[i] : p.cb[i]
    let nx = sx[cLo] - sx[cHi], nz = sz[cLo] - sz[cHi]
    const l = Math.hypot(nx, nz); nx /= l; nz /= l
    const x0 = p.s[i * 2], z0 = p.s[i * 2 + 1], h0 = plane(hiR, x0, z0)
    for (let t = 6; t <= 42; t += 3) {
      const x = x0 + nx * t, z = z0 + nz * t, r = roomAtPx(x, z)
      if (r < 0 || r === hiR) break
      const f = plane(r, x, z)
      if (f < h0 - 4) continue
      if (r !== loR && Math.abs(f - h0) <= 3 && t >= 8) {
        const key = Math.min(hiR, r) * NR + Math.max(hiR, r), old = spanAt.get(key)
        if (!old || old.span > t) spanAt.set(key, { a: hiR, b: r, ax: x0 - nx * 2.5, az: z0 - nz * 2.5, bx: x + nx * 2.5, bz: z + nz * 2.5, span: t + 5, dh: Math.abs(f - h0) })
      }
      break
    }
  }

  // The graph. Borders that already pinch out are gates; then the cheapest crossings that join what is still apart (a nudge of a plane, a ford, a span); then a breach into anything large left walled off.
  const uf = new Int32Array(NR).map((_, i) => i), size = Int32Array.from(rN)
  const find = (i) => { while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i] } return i }
  const union = (a, b) => { a = find(a); b = find(b); if (a === b) return false; if (size[a] < size[b]) { const t = a; a = b; b = t } uf[b] = a; size[a] += size[b]; return true }
  const links = [], spans = []
  const linkPair = (p) => {
    const x = p.s[p.at * 2], z = p.s[p.at * 2 + 1]
    p.link = true
    if (p.channel) p.ford = [x, z]
    links.push({ a: p.a, b: p.b, ax: x, az: z, bx: x, bz: z, off: rB[p.a] === rB[p.b] ? 0 : DETAIL[rB[p.b]](x, z) - DETAIL[rB[p.a]](x, z) })
  }
  let gates = 0
  for (const p of pairs) if (!p.channel && p.need <= STEP * 0.75) { linkPair(p); union(p.a, p.b); gates++ }
  const cand = []
  for (const p of pairs) if (!p.link && (p.channel || p.need <= 4.5)) cand.push({ cost: p.channel ? 2 + p.need : p.need, p })
  for (const sp of spanAt.values()) cand.push({ cost: 1.2 + sp.dh * 0.5 + sp.span * 0.03, sp })
  cand.sort((u, v) => u.cost - v.cost)
  const spanNear = (sp) => spans.some((o) => Math.hypot(o.ax - sp.ax, o.az - sp.az) < 70)
  for (const c of cand) {
    const a = c.p ? c.p.a : c.sp.a, b = c.p ? c.p.b : c.sp.b, apart = find(a) !== find(b)
    if (c.p) { if (apart || (!c.p.channel && c.cost < 1.6 && rand() < 0.3)) { linkPair(c.p); union(a, b) } }
    else if (apart || (rand() < 0.2 && !spanNear(c.sp))) { c.sp.link = { a, b, ax: c.sp.ax, az: c.sp.az, bx: c.sp.bx, bz: c.sp.bz, off: 0 }; spans.push(c.sp); links.push(c.sp.link); union(a, b) }
  }
  /** Breach the lowest walls between whatever the links leave apart, where both sides are large. Returns the number made. */
  function rejoin() {
    uf.forEach((_, i) => { uf[i] = i }); size.set(rN)
    for (const L of links) union(L.a, L.b)
    let made = 0
    for (const p of pairs) measure(p)
    for (const p of pairs.filter((p) => !p.link && !p.channel).sort((u, v) => u.need - v.need)) if (find(p.a) !== find(p.b) && Math.min(size[find(p.a)], size[find(p.b)]) >= BREACH) { linkPair(p); union(p.a, p.b); made++ }
    return made
  }
  let breaches = rejoin()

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
      if (rCoast[r]) cf[i] = beach(cf[i], sh[b])
      if (b === SWAMP) swamps++
    }
    if (swamps > 1) {
      // Channels: along a watery border both banks sink to one bed, save at a ford and where the land falls to the sea.
      const wide = 0.5 + 0.2 * noise2(x / 21, z / 21, S + 81), bed = SWAMP_WATER - 2.3 - 1.2 * (0.5 + 0.5 * noise2(x / 33, z / 33, S + 82)), land = smoothstep(SWAMP_WATER + 0.5, SWAMP_WATER + 2, sh[SWAMP])
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
        if (rB[cr[i]] !== SWAMP || rB[cr[j]] !== SWAMP) continue
        const p = pairAt.get(Math.min(cr[i], cr[j]) * NR + Math.max(cr[i], cr[j]))
        if (!p || !p.channel) continue
        const hw = p.w * wide, t = smoothstep(hw + 1.6, hw - 0.4, cd[j] - cd[i]) * land
        if (t <= 0) continue
        const ford = p.ford ? smoothstep(7, 3, Math.hypot(x - p.ford[0], z - p.ford[1])) : 0, to = lerp(bed, SWAMP_WATER - 0.35, ford)
        cf[i] = Math.min(cf[i], lerp(cf[i], to, t)); cf[j] = Math.min(cf[j], lerp(cf[j], to, t))
        if (i === 0) out.wet = Math.max(out.wet, t * (1 - ford))
      }
    }
    return out
  }
  /** The plan's floor at (x, z): its room's plane with detail, channel and shore. */
  const floorAt = (x, z) => column(x, z).f[0]

  // Solve: each link wants its two planes level at its point. Planes shift and tilt (never past their steepest), big rooms least, the swamp hardly at all; a weak pull home keeps the land's shape until the last sweeps close the gates.
  const a0 = rA.slice(), gx0 = rGx.slice(), gz0 = rGz.slice()
  const inv = rN.map((n, r) => 1 / (n * (rB[r] === SWAMP ? 40 : 1))), rad2 = rN.map((n) => n * 22 + 20)
  function solve(sweeps, pull) {
    for (let it = 0; it < sweeps; it++) {
      for (const L of links) {
        const A = L.a, Bq = L.b, dax = L.ax - rCx[A], daz = L.az - rCz[A], dbx = L.bx - rCx[Bq], dbz = L.bz - rCz[Bq]
        const d = plane(Bq, L.bx, L.bz) - plane(A, L.ax, L.az) + L.off
        const wa = inv[A], wb = inv[Bq], k = d / (wa * (1 + (dax * dax + daz * daz) / rad2[A]) + wb * (1 + (dbx * dbx + dbz * dbz) / rad2[Bq]))
        rA[A] += k * wa; rGx[A] += (k * wa * dax) / rad2[A]; rGz[A] += (k * wa * daz) / rad2[A]
        rA[Bq] -= k * wb; rGx[Bq] -= (k * wb * dbx) / rad2[Bq]; rGz[Bq] -= (k * wb * dbz) / rad2[Bq]
        let c = capG(rGx[A], rGz[A], rMax[A]); rGx[A] *= c; rGz[A] *= c
        c = capG(rGx[Bq], rGz[Bq], rMax[Bq]); rGx[Bq] *= c; rGz[Bq] *= c
      }
      if (it < pull) for (let r = 0; r < NR; r++) { rA[r] += (a0[r] - rA[r]) * 0.02; rGx[r] += (gx0[r] - rGx[r]) * 0.02; rGz[r] += (gz0[r] - rGz[r]) * 0.02 }
    }
  }
  solve(110, 60)

  // A span is kept only where the solved ground still carries it: each end standing in its room, a deck a walker can climb, and air under it. What a lost span cut off is breached back in.
  const C2 = makeColumn()
  function spanHolds(sp) {
    const ux = sp.bx - sp.ax, uz = sp.bz - sp.az, l0 = Math.hypot(ux, uz)
    const stand = (x, z, r, dir) => { for (let i = 0; i < 4; i++, x += ((dir * ux) / l0) * 1.5, z += ((dir * uz) / l0) * 1.5) if (column(x, z, C2).r[0] === r) return [x, C2.f[0], z]; return null }
    const A = stand(sp.ax, sp.az, sp.a, -1), B = A && stand(sp.bx, sp.bz, sp.b, 1)
    if (!B) return false
    const len = Math.hypot(B[0] - A[0], B[2] - A[2])
    if (len > 48 || Math.abs(B[1] - A[1]) > 0.3 * len) return false
    for (const q of [0.3, 0.5, 0.7]) if (lerp(A[1], B[1], q) - floorAt(lerp(A[0], B[0], q), lerp(A[2], B[2], q)) < (q === 0.5 ? 4.5 : 3)) return false
    const L = sp.link
    sp.ax = L.ax = A[0]; sp.ay = A[1]; sp.az = L.az = A[2]; sp.bx = L.bx = B[0]; sp.by = B[1]; sp.bz = L.bz = B[2]; sp.len = len
    return true
  }
  const cull = () => { let cut = 0; for (let i = spans.length - 1; i >= 0; i--) if (!spanHolds(spans[i])) { links.splice(links.indexOf(spans[i].link), 1); spans.splice(i, 1); cut++ } return cut }
  let spansCut = 0
  for (let round = 0; round < 3; round++) {
    const cut = cull()
    spansCut += cut
    if (!cut) break
    breaches += rejoin()
    solve(50, 0)
  }

  // The walk, checked on the solved planes: a border is walked both ways where its step is within STEP, one way down where within DROP.
  const coastSite = (b) => { let best = -1; for (let i = 0; i < NS; i++) if (sB[i] === b && sS[i] > 0.02 && sS[i] < 0.05 && (best < 0 || sz[i] > sz[best])) best = i; return best }
  const startRoom = roomOf[coastSite(0)]
  let both, down, reach, home
  function walk() {
    both = Array.from({ length: NR }, () => []); down = Array.from({ length: NR }, () => [])
    for (const p of pairs) {
      measure(p)
      if (p.channel) { if (p.ford) { both[p.a].push(p.b); both[p.b].push(p.a) } continue }
      if (p.need <= STEP) { both[p.a].push(p.b); both[p.b].push(p.a); continue }
      let ab = false, ba = false
      for (let i = 0; i < p.s.length / 2; i++) { const d = stepAt(p, i); if (d < 0 && d >= -DROP) ab = true; if (d > 0 && d <= DROP) ba = true }
      if (ab) down[p.a].push(p.b)
      if (ba) down[p.b].push(p.a)
    }
    for (const sp of spans) { both[sp.a].push(sp.b); both[sp.b].push(sp.a) }
    // Backward over a one-way drop means: from here you could have dropped in from there.
    const back = Array.from({ length: NR }, () => [])
    for (let r = 0; r < NR; r++) for (const t of down[r]) back[t].push(r)
    const flood = (oneWay) => {
      const seen = new Uint8Array(NR), q = [startRoom]
      seen[startRoom] = 1
      for (let i = 0; i < q.length; i++) {
        for (const t of both[q[i]]) if (!seen[t]) { seen[t] = 1; q.push(t) }
        for (const t of oneWay[q[i]]) if (!seen[t]) { seen[t] = 1; q.push(t) }
      }
      return seen
    }
    reach = flood(down); home = flood(back)
  }
  walk()
  // A room you can drop into and not leave is a trap: give it a gate back and solve again.
  let trapsFixed = 0
  for (let round = 0; round < 4; round++) {
    const trapped = pairs.filter((p) => !p.link && !p.channel && ((reach[p.a] && !home[p.a] && home[p.b]) || (reach[p.b] && !home[p.b] && home[p.a]))).sort((u, v) => u.need - v.need)
    if (!trapped.length) break
    const done = new Set()
    for (const p of trapped) { const t = home[p.a] ? p.b : p.a; if (!done.has(t)) { done.add(t); linkPair(p); trapsFixed++ } }
    solve(40, 0); walk()
  }
  const late = cull()
  spansCut += late
  if (late) walk()

  const rooms = { n: NR, biome: rB, cells: rN, a: rA, gx: rGx, gz: rGz, cx: rCx, cz: rCz, reach, home }

  // Tallies. Ledges are counted by border sample, in the classes a walker meets.
  const stats = { sites: NS, rooms: NR, gates, links: links.length, spans: spans.length, spansCut, arches: 0, breaches, trapsFixed, reach: 0, traps: 0, cells: 0, reachCells: 0, trapCells: 0, biggest: 0, ledges: { level: 0, climb: 0, drop: 0, hurt: 0, deadly: 0, water: 0 }, byBiome: BIOMES.map((B) => ({ name: B.name, rooms: 0, cells: 0, reachCells: 0 })) }
  for (let r = 0; r < NR; r++) {
    const B = stats.byBiome[rB[r]]
    stats.cells += rN[r]; B.rooms++; B.cells += rN[r]; stats.biggest = Math.max(stats.biggest, rN[r])
    if (reach[r]) { stats.reach++; stats.reachCells += rN[r]; B.reachCells += rN[r]; if (!home[r]) { stats.traps++; stats.trapCells += rN[r] } }
  }
  for (const p of pairs) for (let i = 0; i < p.s.length / 2; i++) {
    const d = Math.abs(stepAt(p, i)), L = stats.ledges
    if (p.channel) L.water++; else if (d <= 0.5) L.level++; else if (d <= STEP) L.climb++; else if (d <= DROP) L.drop++; else if (d < 5) L.hurt++; else L.deadly++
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


  const bridges = [], arches = []
  for (const sp of spans) {
    const rock = sp.len <= 24 && rB[sp.a] !== SWAMP && rB[sp.b] !== SWAMP
    ;(rock ? arches : bridges).push({ ax: sp.ax, ay: sp.ay, az: sp.az, bx: sp.bx, by: sp.by, bz: sp.bz, w: 2 + 1.4 * rand(), ra: sp.a, rb: sp.b })
  }
  stats.arches = arches.length

  let sig = NS * 31 + NR
  for (let r = 0; r < NR; r += 7) sig = (Math.imul(sig, 31) + Math.round(rA[r] * 100)) | 0
  const start = { room: startRoom, x: rCx[startRoom], z: rCz[startRoom] }
  return { seed, S, world, rooms, pairs, links, bridges, arches, stats, start, sig, column, floorAt, shadeAt, plane, raster: { n: GN, res: CR, lab, roomOf }, sites: { x: sx, z: sz, T: sT, biome: sB } }
}
