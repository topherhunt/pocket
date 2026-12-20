// v17's slabs (layer 4): v16's plan (design/pocket/22-terrain-v16.md) without its slides and crossings, which ground.js and links.js place on the solved ground. Small warped Voronoi cells over the coast layer's land become rooms, each a tilted plane fitted to the land and knocked a little off it; column() snaps each border's step to a legal ledge class (00-requirements.md, Drops). Land too steep to walk (rock) is searched for trails and then cut into small rooms of its own, so a mountainside is treads and risers and no face of it stands between the two (16-terrain-v11.md, The slope band). Rooms are then joined by level borders and fords. Three-free.
import { makeWorld, HALF, BIOMES, SECTORS, FOREST, DESERT, SWAMP } from '../v16/world.js'
import { makeRivers } from '../v16/rivers.js'
import { noise2, hash2, rng, clamp, lerp, smoothstep } from '../v16/noise.js'
import { sin, cos, pow } from '../v16/num.js'
import { NEAR, makeColumn } from '../v16/column.js'

export const STEP = 1 // the tallest ledge climbed (m), 00-requirements.md Drops
// Ledges (22-terrain-v16.md, Ledges): the steps a ledge is held to (m), climbed, dropped or a wall, each a little inside its legal band. fall: how far (m of border distance) the trim eases out, [mean, noise]; lip: how far (m) each side of the border a step is measured; near: where the step at the point itself takes over from the samples'; reach: how far (m) a sample counts. turn, clash: what a class change along a border and three classes that cannot meet at a corner cost; rounds, ease, home: the plane settling, its passes, its step and its pull back.
const LEDGE = { climb: 0.75, drop: [2.1, 2.3], wall: 4.4, fall: [5, 2], lip: 0.5, near: [0.5, 2], sweeps: 4, reach: 12, turn: 8, clash: 12, rounds: 4, ease: 0.25, home: 0.02 }
const JOIN = [3, 6] // two cells of a room are one piece of ground where they touch along this much (m), [most biomes, swamp, whose channels widen into it]
const CROWN = 5, TILT = 0.42 // a floor is crowned within CROWN (m) of a ledge, to no more than TILT (rise over run: under the 30 degrees a floor's edge may stand at, 16-terrain-v11.md, The slope band) with its plane's own
const RAMP = 3.5 // how far (m) from a border a floor leans to meet a neighbour at nearly its height: a metre of kerb over this much stays under the steepest ground walked
export const REACH = 12 // how far (m) from a room border the field still needs the room across it
const PITCH = 9, BUCKET = 18, CR = 3, FIT = 16 // FIT: the mesh resolution (world.grain) whose jitter the carved layers keep: octaves of 51 m and over
const LOOPS = 4, LOOPGAP = 320, HOPS = 9, WADE = [100, 5] // loops: at most LOOPS doors per sector beyond the spanning tree, each LOOPGAP m from any other and closing a circuit of more than HOPS rooms. A swamp channel's crossing is no loop through open ground: those stand WADE[0] m apart and close more than WADE[1] rooms, with no budget
const CELL = PITCH * PITCH * 0.866 // the lattice's ground per site (m2)
// A trail across rock. step: height bin (m). grade: steepest climb. reach: longest search (m of cost). over, under: most it may stand above the land or be cut below it (m). above, below: cost per metre of each. steep: cost per unit of the land's fall past 0.6. cells: most cells in one of its rooms. group: fewest cells in a group of rooms a trail is cut to, unless one room holds MINLAND. rounds: searches run.
const TRAIL = { step: 1, grade: 0.3, reach: 420, over: 1.5, under: 14, above: 0.5, below: 0.07, steep: 0.7, wall: 4.5, cut: 1.4, gap: 5, rung: 20, cells: 5, group: 3, rounds: 6 }
const ROCK = 0.9 // the fall (rise over run) past which a cell is rock: the land's own surface, crossed by trails
const SPIRE = 3, TOP = 4 // walked ground of at most SPIRE cells inside the rock is rock too, unless it is flat or stands TOP m over most of that rock
// Sand (16-terrain-v11.md, Desert). fall, steep: the land's fall past which a desert cell is no sand, from cell to cell and within one. wave: crest to crest (m). crest: how far along a wave its crest stands. tall: the tallest dune (m). lee: the slope of the sand behind a crest (rise over run). edge: how far (m) the dunes keep inside the sand. rise: the most a dune's height changes over a metre of ground. swell: the low swells under them (m).
const SAND = { fall: 0.3, steep: 0.36, wave: 96, crest: 0.68, tall: 8.5, lee: 0.27, edge: 4, rise: 0.1, swell: 1 }
const MINLAND = 100 // ground (m2) past which a land is worth a trail (00-requirements.md C81)


/**
 * Rooms and their planes over part of the island. within(x, z): whether a point is planned; box: { x0, z0, x1, z1 } round all of it.
 * Returns the rooms, the links the planes were levelled for, and column(), the plan read at a point.
 */
export function makePlan(seed, { world = makeWorld(seed), within, box }) {
  const S = seed * 1000 + 500, rand = rng(seed * 7919 + 13), LAND = 'coast'
  const OX = box.x0 - 24, OZ = box.z0 - 24, SIDE = Math.max(box.x1 - box.x0, box.z1 - box.z0) + 48
  /** The land's own surface, with its fine jitter (world.grain) down to res. */
  let tileRes = 0
  const N = (x, z) => world.T(x, z, LAND), grain = (res) => { tileRes = res; world.grain(Math.max(res, FIT)) }
  grain(0)

  // Sites: a jittered hex lattice over the land, thinned by biome.
  const sx = [], sz = [], sT = [], sB = [], sS = []
  const rowH = PITCH * 0.866
  // The lattice is the island's, so a site stands at the same place whichever part is planned.
  for (let j = Math.floor((OZ + HALF) / rowH); j * rowH - HALF < OZ + SIDE; j++) for (let i = Math.floor((OX + HALF) / PITCH); i * PITCH - HALF < OX + SIDE; i++) {
    const h = hash2(i, j, S)
    const x = -HALF + (i + (j & 1) * 0.5 + ((h & 1023) / 1023 - 0.5) * 0.6) * PITCH, z = -HALF + (j + (((h >>> 10) & 1023) / 1023 - 0.5) * 0.6) * rowH
    if (!within(x, z)) continue
    const ls = world.coast(x, z)
    if (ls < 1.5) continue
    const t = N(x, z)
    // Swamp standing below the water it would hold is forest.
    let b = world.biomeAt(x, z, world.T(x, z, 'land'))
    if (b === SWAMP && t < world.waterAt(x, z) - 1) b = FOREST
    if (((h >>> 20) & 1023) / 1023 >= BIOMES[b].keep) continue
    sx.push(x); sz.push(z); sT.push(t); sB.push(b); sS.push(ls)
  }
  const NS = sx.length
  const NB = Math.ceil((SIDE) / BUCKET), bStart = new Int32Array(NB * NB + 1), bList = new Int32Array(NS)
  const bucketOf = (x, z) => clamp(Math.floor((z - OZ) / BUCKET), 0, NB - 1) * NB + clamp(Math.floor((x - OX) / BUCKET), 0, NB - 1)
  for (let i = 0; i < NS; i++) bStart[bucketOf(sx[i], sz[i]) + 1]++
  for (let k = 0; k < NB * NB; k++) bStart[k + 1] += bStart[k]
  { const fill = bStart.slice(0, NB * NB); for (let i = 0; i < NS; i++) bList[fill[bucketOf(sx[i], sz[i])]++] = i }

  // Cells are Voronoi in a warped space of three octaves, so their edges wander at every scale (22-terrain-v16.md, Octaved outlines); the finest stays under half the narrowest way.
  const warpX = (x, z) => x + 6 * noise2(x / 40, z / 40, S + 1) + 2 * noise2(x / 12, z / 12, S + 2) + 0.7 * noise2(x / 4, z / 4, S + 5)
  const warpZ = (x, z) => z + 6 * noise2(x / 40, z / 40, S + 3) + 2 * noise2(x / 12, z / 12, S + 4) + 0.7 * noise2(x / 4, z / 4, S + 6)
  function nearestSite(wx, wz) {
    const bi = Math.floor((wx - OX) / BUCKET), bj = Math.floor((wz - OZ) / BUCKET)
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
  const GN = Math.ceil((SIDE) / CR), lab = new Int32Array(GN * GN).fill(-1)
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const x = OX + (i + 0.5) * CR, z = OZ + (j + 0.5) * CR
    if (within(x, z) && world.coast(x, z) > -16) lab[j * GN + i] = nearestSite(warpX(x, z), warpZ(x, z))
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
    const x = OX + (i + 0.5) * CR, z = OZ + (j + 0.5) * CR
    if (lab[k + 1] >= 0 && lab[k + 1] !== a) touch(a, lab[k + 1], x + CR / 2, z)
    if (lab[k + GN] >= 0 && lab[k + GN] !== a) touch(a, lab[k + GN], x, z + CR / 2)
  }
  const adj = Array.from({ length: NS }, () => [])
  for (const e of edges) if (e[2] >= 2) { adj[e[0]].push(e[1]); adj[e[1]].push(e[0]) }

  // Rooms: from a seed cell, take in neighbours that lie within tol of the seed's plane, up to a size drawn mostly small and sometimes vast.
  const roomOf = new Int32Array(NS).fill(-1)
  const rB = [], rN = [], rA = [], rGx = [], rGz = [], rCx = [], rCz = [], rMax = [], rCoast = [], rNat = [], rTrail = [], rW = [], rSand = []
  // Rock: cells whose neighbours stand too far off, and whose own land falls too steeply to walk on its gentler side along each axis, so a lip or a foot is walked. On the bare layers all of it is rock. Rock no trail takes is one room per biome that keeps the land's own surface.
  // A frozen chasm's floor (world.js chasms) is its own ground, and so are its lips: the fall across its walls counts for neither, and a cell on a wall is rock.
  const pitF = Float32Array.from(sx, (x, s) => (world.chasmAt(x, sz[s])))
  const fallAt = (s) => { let f = 0; for (const nb of adj[s]) if (Math.abs(pitF[nb] - pitF[s]) < 0.3) f = Math.max(f, Math.abs(sT[nb] - sT[s]) / Math.hypot(sx[nb] - sx[s], sz[nb] - sz[s])); return f }
  const rock = new Uint8Array(NS), pit = Uint8Array.from(pitF, (f) => (f >= 0.9 ? 1 : 0))
  const ownFall = (s) => { let f = 0; const h = N(sx[s], sz[s]); for (const [dx, dz] of [[2.5, 0], [0, 2.5], [1.8, 1.8], [1.8, -1.8]]) f = Math.max(f, Math.min(Math.abs(N(sx[s] + dx, sz[s] + dz) - h), Math.abs(h - N(sx[s] - dx, sz[s] - dz))) / 2.5); return f }
  for (let s = 0; s < NS; s++) rock[s] = (fallAt(s) > ROCK && ownFall(s) > ROCK) || (pitF[s] > 0.1 && !pit[s]) ? 1 : 0
  /** Whether walked cells g stand TOP m or more over most rock cells round them: a mesa's or a karst's top, which stays walked however small. */
  const isTop = (g) => { let lo = Infinity; for (const c of g) lo = Math.min(lo, sT[c]); let under = 0, all = 0; for (const c of g) for (const nb of adj[c]) if (rock[nb]) { all++; if (sT[nb] < lo - TOP) under++ } return all > 0 && under >= 0.6 * all }
  // A lone rock cell among walked ones is walked, and a lone walked cell in the rock is rock, unless it is a top.
  for (let pass = 0; pass < 2; pass++) { const was = rock.slice(); for (let s = 0; s < NS; s++) { let same = 0; for (const nb of adj[s]) if (was[nb] === was[s]) same++; if (same * 4 < adj[s].length && (was[s] || !isTop([s]))) rock[s] = 1 - was[s] } }
  // Walked ground of at most SPIRE cells inside the rock is rock too, unless it is a top or a ledge flat all over.
  {
    const seen = new Uint8Array(NS)
    for (let s0 = 0; s0 < NS; s0++) {
      if (seen[s0] || rock[s0]) continue
      const g = [s0]
      let edge = false
      seen[s0] = 1
      for (let q = 0; q < g.length; q++) for (const nb of adj[g[q]]) { if (rock[nb]) edge = true; else if (!seen[nb]) { seen[nb] = 1; g.push(nb) } }
      if (edge && g.length <= SPIRE && !isTop(g) && !g.every((c) => ownFall(c) < ROCK / 2)) for (const c of g) rock[c] = 1
    }
  }
  // Sand: desert cells on gentle land off the mesas. A sand room keeps no plane of its own: its floor is the land under the dunes, so no ledge stands between two of them.
  const sand = new Uint8Array(NS)
  // Sand keeps the land's own shape, so a cell is sand only where the land as the shore's cap leaves it lies under SAND.steep everywhere in it: a lee face across a steeper bank would stand in the band.
  const bank = (s) => { let f = 0; for (let v = -3; v <= 3; v += 3) for (let u = -3; u <= 3; u += 3) { const x = sx[s] + u, z = sz[s] + v; f = Math.max(f, Math.hypot(N(x + 1.5, z) - N(x - 1.5, z), N(x, z + 1.5) - N(x, z - 1.5)) / 3) } return f }
  for (let s = 0; s < NS; s++) sand[s] = sB[s] === DESERT && !rock[s] && !world.mesa(sx[s], sz[s]) && fallAt(s) < SAND.fall && bank(s) < SAND.steep ? 1 : 0
  { const was = sand.slice(); for (let s = 0; s < NS; s++) { if (!was[s]) continue; let same = 0; for (const nb of adj[s]) same += was[nb]; if (same * 4 < adj[s].length) sand[s] = 0 } }
  // sandIn: metres to the sand's edge from inside it, per raster cell (a chamfer distance).
  const sandIn = new Float32Array(GN * GN)
  for (let k = 0; k < GN * GN; k++) sandIn[k] = lab[k] >= 0 && sand[lab[k]] ? 1e9 : 0
  for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) { const k = j * GN + i; if (sandIn[k]) sandIn[k] = Math.min(sandIn[k], sandIn[k - 1] + CR, sandIn[k - GN] + CR, sandIn[k - GN - 1] + CR * 1.414, sandIn[k - GN + 1] + CR * 1.414) }
  for (let j = GN - 2; j > 0; j--) for (let i = GN - 2; i > 0; i--) { const k = j * GN + i; if (sandIn[k]) sandIn[k] = Math.min(sandIn[k], sandIn[k + 1] + CR, sandIn[k + GN] + CR, sandIn[k + GN + 1] + CR * 1.414, sandIn[k + GN - 1] + CR * 1.414) }
  const over = (A) => (x, z) => {
    const fx = clamp((x - OX) / CR - 0.5, 0, GN - 1.001), fz = clamp((z - OZ) / CR - 0.5, 0, GN - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GN + i
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + GN] * (1 - u) + A[k + GN + 1] * u) * v
  }
  const depthAt = over(sandIn)
  // Dunes: one train of ridges across the wind. Each rises gently to a sharp crest and falls at SAND.lee behind it, so all of it is walked.
  const wind = ((hash2(seed, 3, S + 74) & 1023) / 1023) * Math.PI * 2, windX = cos(wind), windZ = sin(wind)
  const warp = (x, z) => 34 * noise2(x / 240, z / 240, S + 75) + 9 * noise2(x / 70, z / 70, S + 76)
  let dA = 0, dK = 0, dG = 0
  const lie = (x, z) => {
    const gx = (N(x + 8, z) - N(x - 8, z)) / 16, gz = (N(x, z + 8) - N(x, z - 8)) / 16, gu = gx * windX + gz * windZ, across = (gz * windX - gx * windZ) ** 2
    dG = Math.hypot(gx, gz); dK = Math.sqrt(Math.max(SAND.lee ** 2 - across, 0.01)) + gu
  }
  // tallIn: how tall (m) a dune may stand, per raster cell: as the sand's lot and the land's tilt give it, then held to SAND.rise a metre every way from every cell, so that a dune's height never changes fast enough to stand its lee face in the band.
  const tallIn = new Float32Array(GN * GN)
  for (let k = 0; k < GN * GN; k++) {
    if (sandIn[k] <= SAND.edge) continue
    const x = OX + ((k % GN) + 0.5) * CR, z = OZ + (Math.floor(k / GN) + 0.5) * CR
    lie(x, z)
    tallIn[k] = Math.min(SAND.tall * smoothstep(-0.5, 0.05, noise2(x / 260, z / 260, S + 77)) * (0.78 + 0.22 * noise2(x / 75, z / 75, S + 79)), Math.max(0, dK) * (1 - SAND.crest) * SAND.wave * 0.92) * smoothstep(0.24, 0.14, dG)
  }
  { const a = SAND.rise * CR, b = a * 1.414
    for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) { const k = j * GN + i; if (tallIn[k]) tallIn[k] = Math.min(tallIn[k], tallIn[k - 1] + a, tallIn[k - GN] + a, tallIn[k - GN - 1] + b, tallIn[k - GN + 1] + b) }
    for (let j = GN - 2; j > 0; j--) for (let i = GN - 2; i > 0; i--) { const k = j * GN + i; if (tallIn[k]) tallIn[k] = Math.min(tallIn[k], tallIn[k + 1] + a, tallIn[k + GN] + a, tallIn[k + GN + 1] + b, tallIn[k + GN - 1] + b) } }
  const tallAt = over(tallIn)
  /** The dunes at (x, z): dA how tall (m), dK how fast the sand falls behind a crest, so that the face stands at SAND.lee with the land's own fall down and across the wind counted in, dG the land's fall. */
  const shape = (x, z) => { lie(x, z); dA = tallAt(x, z) }
  /** How far (m) the dunes stand over the land at (x, z). */
  const dune = (x, z) => {
    const room = depthAt(x, z)
    if (room <= 0) return 0
    const low = smoothstep(2, 22, room) * SAND.swell * noise2(x / 45, z / 45, S + 78)
    if (room <= SAND.edge) return low
    shape(x, z)
    if (dA <= 0) return low
    const w = warp(x, z), p = (x * windX + z * windZ + w) / SAND.wave, f = p - Math.floor(p)
    if (f <= SAND.crest) return low + dA * pow(f / SAND.crest, 1.5)
    // d: metres past the crest, the warp's stretch taken out.
    const d = ((f - SAND.crest) * SAND.wave) / (1 + (warp(x + windX * 4, z + windZ * 4) - w) / 4)
    return low + Math.max(0, dA - dK * d)
  }
  const order = Array.from({ length: NS }, (_, i) => i)
  for (let i = NS - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t }
  const capG = (gx, gz, m) => { const l = Math.hypot(gx, gz); return l > m ? m / l : 1 }
  /** Grow rooms over the walked cells no room holds yet, the sand among them apart (sandy 1). */
  const grow = (sandy) => {
    const grown = [], gOf = new Int32Array(NS).fill(-1)
    for (const seedCell of order) {
      if (roomOf[seedCell] >= 0 || gOf[seedCell] >= 0 || rock[seedCell] || sand[seedCell] !== sandy) continue
      const b = sB[seedCell], P = BIOMES[b], id = grown.length, x0 = sx[seedCell], z0 = sz[seedCell], t0 = sT[seedCell]
      let gx = (N(x0 + 4, z0) - N(x0 - 4, z0)) / 8, gz = (N(x0, z0 + 4) - N(x0, z0 - 4)) / 8
      const fall = Math.hypot(gx, gz)
      const gmax = fall > 0.45 && rand() < 0.2 ? 0.3 : P.gmax, steep = !sandy && fall > gmax
      let tol = sandy ? 1e9 : P.tol
      if (steep) {
        // Ground too steep to walk straight up: the room is a ramp that climbs across the fall line, to one hand or the other, no two at one pitch.
        const phi = (0.9 + 0.5 * rand()) * (rand() < 0.5 ? -1 : 1), c = cos(phi), s = sin(phi), fx = gx / fall, fz = gz / fall, m = gmax * (0.45 + 0.55 * rand())
        gx = m * (c * fx - s * fz); gz = m * (s * fx + c * fz)
        tol += 2.2 * Math.min(fall - gmax, 0.6)
      }
      const cap = Math.round(P.cells[0] + (P.cells[1] - P.cells[0]) * pow(rand(), 2.2)), cells = [seedCell]
      gOf[seedCell] = id
      for (let q = 0; q < cells.length && cells.length < cap; q++) for (const nb of adj[cells[q]]) {
        if (roomOf[nb] >= 0 || gOf[nb] >= 0 || rock[nb] || sand[nb] !== sandy || pit[nb] !== pit[seedCell] || sB[nb] !== b || cells.length >= cap) continue
        if (Math.abs(sT[nb] - (t0 + gx * (sx[nb] - x0) + gz * (sz[nb] - z0))) > tol) continue
        gOf[nb] = id; cells.push(nb)
      }
      grown.push({ id, b, x0, z0, t0, gx, gz, gmax, steep, tol, cells })
    }
    // Scraps left between the grown rooms join whichever neighbour's plane passes nearest, however far, so no slab of a cell or two stands proud as a dome to walk.
    for (const G of grown) {
      if (G.cells.length > 2) continue
      for (const s of G.cells) {
        let best = null, bd = 1e9
        for (const nb of adj[s]) {
          if (gOf[nb] < 0) continue
          const H = grown[gOf[nb]]
          if (H === G || H.b !== G.b || H.cells.length <= 2 || pit[H.cells[0]] !== pit[s]) continue
          const d = Math.abs(sT[s] - (H.t0 + H.gx * (sx[s] - H.x0) + H.gz * (sz[s] - H.z0))) / H.tol
          if (d < bd) { bd = d; best = H }
        }
        if (best) { best.cells.push(s); gOf[s] = best.id }
      }
      G.cells = G.cells.filter((s) => gOf[s] === G.id)
    }
    for (const G of grown) {
      const { b, x0, z0, t0, gmax, steep, cells } = G, P = BIOMES[b], n = cells.length
      if (!n) continue
      let { gx, gz } = G, cx = 0, cz = 0, ct = 0, coast = 1e9
      for (const s of cells) { roomOf[s] = rB.length; cx += sx[s]; cz += sz[s]; ct += sT[s]; coast = Math.min(coast, sS[s]) }
      cx /= n; cz /= n; ct /= n
      if (steep) ct = t0 + gx * (cx - x0) + gz * (cz - z0)
      else {
        // Off the ramps the plane is the least-squares fit of the room's cells, knocked off true.
        if (n >= 3) {
          let xx = 0, xz = 0, zz = 0, xt = 0, zt = 0
          for (const s of cells) { const dx = sx[s] - cx, dz = sz[s] - cz, dt = sT[s] - ct; xx += dx * dx; xz += dx * dz; zz += dz * dz; xt += dx * dt; zt += dz * dt }
          const det = xx * zz - xz * xz
          if (det > 1e-3 * xx * zz) { gx = (xt * zz - zt * xz) / det; gz = (zt * xx - xt * xz) / det }
        }
        const ang = rand() * Math.PI * 2, m = P.tj * rand()
        gx += m * cos(ang); gz += m * sin(ang)
        const c = capG(gx, gz, gmax); gx *= c; gz *= c
      }
      rB.push(b); rN.push(n); rSand.push(sandy); rA.push(ct + (sandy ? 0 : P.shelf * (rand() * 2 - 1))); rGx.push(gx); rGz.push(gz); rCx.push(cx); rCz.push(cz); rMax.push(gmax); rCoast.push(coast < 220); rNat.push(0); rTrail.push(0); rW.push(b === SWAMP ? world.waterAt(cx, cz) : 0)
    }
  }
  { grow(0); grow(1) }

  // A min-heap of (key, value) pairs.
  const hk = [], hv = []
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const u = (i - 1) >> 1; if (hk[u] <= k) break; hk[i] = hk[u]; hv[i] = hv[u]; i = u } hk[i] = k; hv[i] = v }
  const pop = () => { const top = hv[0], k = hk.pop(), v = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = k; hv[i] = v } return top }

  // Trails: where rock parts two groups of rooms, a path is searched across the rock cells between them, held to TRAIL.grade and to the land's surface, and its cells become rooms of their own: a ledge cut into the slope. Every group floods the rock at once, over states of (cell, height); a trail is found where one flood meets another group's room or flood.
  let trails = 0, trailCells = 0
  const tracks = [] // x0, z0, x1, z1 per stretch of trail
  {
    const T = TRAIL, tuf = rB.map((_, i) => i), gsz = rN.slice()
    const tfind = (i) => { while (tuf[i] !== i) { tuf[i] = tuf[tuf[i]]; i = tuf[i] } return i }
    const tjoin = (a, b) => { a = tfind(a); b = tfind(b); if (a !== b) { tuf[b] = a; gsz[a] += gsz[b] } }
    const pl = (r, x, z) => rA[r] + rGx[r] * (x - rCx[r]) + rGz[r] * (z - rCz[r])
    const midOf = (a, b) => { const e = edgeAt.get(a < b ? a * NS + b : b * NS + a); return [e[3] / e[2], e[4] / e[2]] }
    for (const e of edges) {
      const a = roomOf[e[0]], b = roomOf[e[1]]
      if (a < 0 || b < 0 || a === b || e[2] < 2) continue
      const x = e[3] / e[2], z = e[4] / e[2]
      if (Math.abs(pl(a, x, z) - pl(b, x, z)) <= 4.5) tjoin(a, b)
    }
    const NL = Math.ceil((sT.reduce((m, t) => Math.max(m, t), 0) + 6) / T.step)
    for (let round = 0; round < T.rounds; round++) {
      // What a trail may cross, each with the heights it may hold there: rock about the land's surface, and a room's cell beside a wall anywhere between the planes that meet at it.
      const rk = new Int32Array(NS).fill(-1), rc = [], mul = [], lo = [], hi = []
      for (let c = 0; c < NS; c++) {
        if (sS[c] <= 20) continue
        if (rock[c]) { rk[c] = rc.length; rc.push(c); mul.push(1 + T.steep * Math.max(0, fallAt(c) - 0.6)); lo.push(sT[c] - T.under); hi.push(sT[c] + T.over); continue }
        const r = roomOf[c]
        if (rTrail[r] || rB[r] === SWAMP || rN[r] < 2 || pit[c]) continue
        let l = pl(r, sx[c], sz[c]), h = l
        for (const nb of adj[c]) { const q = roomOf[nb]; if (q === r) continue; const [x, z] = midOf(c, nb), y = q < 0 ? sT[nb] : pl(q, x, z); l = Math.min(l, y); h = Math.max(h, y) }
        if (h - l >= T.wall) { rk[c] = rc.length; rc.push(c); mul.push(0); lo.push(l); hi.push(h) }
      }
      // Costs are doubles: a rounded cost lets an equal path push the same state again, and ties over a regular lattice then multiply without end.
      const cost = new Float64Array(rc.length * NL).fill(Infinity), prev = new Int32Array(rc.length * NL).fill(-1), org = new Int32Array(rc.length * NL).fill(-1)
      const grp = Int32Array.from(tuf, (_, r) => (gsz[tfind(r)] < T.group && (rN[r] * CELL) / BIOMES[rB[r]].keep < MINLAND ? -1 : tfind(r)))
      const ent = [], met = new Map(), chainOf = (st) => { const q = []; for (; st >= 0; st = prev[st]) q.push(st); return q }
      /** The line a meeting would cut, as { en, end, cs, pts }: smoothed and held to the grade from both ends. null where it would stack on itself, take a room's last cell, or cannot hold the grade. */
      const lineOf = (F) => {
        const ca = chainOf(F.st), cb = F.st2 >= 0 ? chainOf(F.st2) : [], en = ent[org[ca[ca.length - 1]]], end = F.end ?? ent[org[cb[cb.length - 1]]]
        const sts = [...ca.reverse(), ...cb], cs = sts.map((st) => rc[(st / NL) | 0]), takes = new Map()
        if (new Set(cs).size < cs.length) return null
        for (const c of cs) if (!rock[c]) takes.set(roomOf[c], (takes.get(roomOf[c]) ?? 0) + 1)
        for (const [r, n] of takes) if (rN[r] <= n) return null
        const pts = [{ x: en.x, z: en.z, h: en.h }, ...sts.map((st, q) => ({ x: sx[cs[q]], z: sz[cs[q]], h: (st % NL) * T.step })), { x: end.x, z: end.z, h: end.h }]
        const last = pts.length - 1, run = (q) => Math.hypot(pts[q].x - pts[q - 1].x, pts[q].z - pts[q - 1].z), lim = (q) => (T.grade + 0.03) * run(q)
        for (let it = 0; it < 3; it++) { const h = pts.map((p) => p.h); for (let q = 1; q < last; q++) pts[q].h = (h[q - 1] + 2 * h[q] + h[q + 1]) / 4 }
        for (let it = 0; it < 4; it++) {
          for (let q = 1; q < last; q++) pts[q].h = clamp(pts[q].h, pts[q - 1].h - lim(q), pts[q - 1].h + lim(q))
          for (let q = last - 1; q > 0; q--) pts[q].h = clamp(pts[q].h, pts[q + 1].h - lim(q + 1), pts[q + 1].h + lim(q + 1))
        }
        for (let q = 1; q <= last; q++) if (Math.abs(pts[q].h - pts[q - 1].h) > (T.grade + 0.08) * run(q) + 0.4) return null
        // A line that turns back through one cell has no direction there to lay a room along.
        for (let q = 1; q < pts.length - 1; q++) if (Math.hypot(pts[q + 1].x - pts[q - 1].x, pts[q + 1].z - pts[q - 1].z) < 1) return null
        return { en, end, cs, pts }
      }
      // The cheapest meeting per pair of groups whose line can be cut.
      const meet = (ga, gb, F) => { const key = ga < gb ? ga * 1e6 + gb : gb * 1e6 + ga, was = met.get(key); if ((!was || F.cost < was.cost) && lineOf(F)) met.set(key, F) }
      hk.length = hv.length = 0
      for (let i = 0; i < rc.length; i++) {
        const c = rc[i]
        for (const nb of adj[c]) {
          const r = roomOf[nb]
          if (r < 0 || grp[r] < 0) continue
          const [x, z] = midOf(c, nb), h = pl(r, x, z)
          if (h > hi[i] + 1 || h < lo[i] - 1) continue
          const st = i * NL + clamp(Math.round(h / T.step), 0, NL - 1), d = Math.hypot(sx[c] - x, sz[c] - z)
          if (d < cost[st]) { cost[st] = d; org[st] = ent.length; prev[st] = -1; ent.push({ room: r, g: grp[r], x, z, h }); push(d, st) }
        }
      }
      while (hk.length) {
        const k = hk[0], st = pop()
        if (k > cost[st] || k > T.reach) continue
        const i = (st / NL) | 0, lv = st % NL, c = rc[i], h = lv * T.step, from = ent[org[st]].g
        for (const nb of adj[c]) {
          const r = roomOf[nb]
          if (r >= 0 && grp[r] >= 0 && grp[r] !== from) {
            const [x, z] = midOf(c, nb), hB = pl(r, x, z), d = Math.hypot(sx[c] - x, sz[c] - z)
            // It may end a short ladder from that ground, at the price of rungs.
            const miss = Math.abs(hB - h) - T.grade * d - 0.6
            if (miss <= 0) { meet(from, grp[r], { cost: k + d, st, st2: -1, end: { room: r, x, z, h: hB } }); continue }
            if (Math.abs(hB - h) <= T.gap) meet(from, grp[r], { cost: k + d + T.rung * Math.abs(hB - h), st, st2: -1, end: { room: r, x, z, h } })
          }
          const j = rk[nb]
          if (j < 0) continue
          const d = Math.hypot(sx[nb] - sx[c], sz[nb] - sz[c]), up = Math.floor((T.grade * d) / T.step)
          let back = -1
          for (let dh = -up; dh <= up; dh++) {
            const h2 = lv + dh
            if (h2 < 0 || h2 >= NL) continue
            const y = h2 * T.step, off = y - sT[nb]
            if (y > hi[j] || y < lo[j]) continue
            const nc = k + d * (mul[j] ? mul[j] * (1 + (off > 0 ? T.above : T.below) * Math.abs(off)) : T.cut), ns = j * NL + h2
            if (org[ns] >= 0 && ent[org[ns]].g !== from) { meet(from, ent[org[ns]].g, { cost: nc + cost[ns], st, st2: ns, end: null }); continue }
            if (nc >= cost[ns]) continue
            // A trail never doubles back over a cell it has just crossed: it cannot be built stacked on itself.
            if (back < 0) { back = 0; for (let q = prev[st], n = 0; q >= 0 && n < 10 && !back; q = prev[q], n++) if (((q / NL) | 0) === j) back = 1 }
            if (back) break
            cost[ns] = nc; prev[ns] = st; org[ns] = org[st]; push(nc, ns)
          }
        }
      }
      const found = [...met.values()].sort((u, v) => u.cost - v.cost)
      let made = 0
      for (const F of found) {
        if (F.cost > T.reach) break
        const L = lineOf(F)
        if (!L || tfind(L.en.room) === tfind(L.end.room) || L.cs.some((c) => !rock[c] && rTrail[roomOf[c]])) continue
        const { en, end, cs, pts } = L, last = pts.length - 1
        // Cut the line into rooms: each a plane along the line, level across it, that every one of its cells sits within half a metre of.
        const fit = (i, j) => {
          let ux = pts[j + 1].x - pts[i - 1].x, uz = pts[j + 1].z - pts[i - 1].z, cx = 0, cz = 0, coast = 1e9
          const l = Math.hypot(ux, uz)
          if (l < 1) return null
          ux /= l; uz /= l
          for (let q = i; q <= j; q++) { cx += pts[q].x; cz += pts[q].z; coast = Math.min(coast, sS[cs[q - 1]]) }
          cx /= j - i + 1; cz /= j - i + 1
          let n = 0, st = 0, sh = 0, stt = 0, sth = 0
          for (let q = i - 1; q <= j + 1; q++) { const t = (pts[q].x - cx) * ux + (pts[q].z - cz) * uz; n++; st += t; sh += pts[q].h; stt += t * t; sth += t * pts[q].h }
          const den = n * stt - st * st, g = den > 1 ? clamp((n * sth - st * sh) / den, -0.32, 0.32) : 0, a = (sh - g * st) / n
          for (let q = i; q <= j && j > i; q++) {
            const dx = pts[q].x - cx, dz = pts[q].z - cz
            if (Math.abs(a + g * (dx * ux + dz * uz) - pts[q].h) > 0.5 || Math.abs(dx * uz - dz * ux) > 5) return null
          }
          return { a, gx: g * ux, gz: g * uz, cx, cz, coast }
        }
        for (let i = 1; i < last;) {
          let j = i, P = fit(i, i)
          while (P && j + 1 < last && j - i + 1 < T.cells && sB[cs[j]] === sB[cs[i - 1]]) { const Q = fit(i, j + 1); if (!Q) break; P = Q; j++ }
          if (!P) throw new Error('v16 plan: a trail with no line')
          const id = rB.length, b = sB[cs[i - 1]]
          rB.push(b); rN.push(j - i + 1); rA.push(P.a); rGx.push(P.gx); rGz.push(P.gz); rCx.push(P.cx); rCz.push(P.cz); rMax.push(0.32); rCoast.push(P.coast < 220); rNat.push(0); rTrail.push(1); rW.push(0); rSand.push(0)
          tuf.push(tfind(en.room)); gsz.push(0); gsz[tfind(id)] += j - i + 1
          for (let q = i; q <= j; q++) { const c = cs[q - 1]; if (!rock[c]) { rN[roomOf[c]]--; gsz[tfind(roomOf[c])]-- } rock[c] = 0; roomOf[c] = id }
          trailCells += j - i + 1
          i = j + 1
        }
        for (let q = 1; q <= last; q++) tracks.push(pts[q - 1].x, pts[q - 1].z, pts[q].x, pts[q].z)
        tjoin(en.room, end.room); trails++; made++
      }
      if (!made) break
    }
  }
  let banked = 0
  for (let b = 0; b < BIOMES.length; b++) {
    const id = rB.length
    let n = 0, cx = 0, cz = 0
    for (let s = 0; s < NS; s++) if (sB[s] === b && roomOf[s] < 0) { roomOf[s] = id; n++; cx += sx[s]; cz += sz[s] }
    if (!n) continue
    rB.push(b); rN.push(n); rA.push(0); rGx.push(0); rGz.push(0); rCx.push(cx / n); rCz.push(cz / n); rMax.push(0); rCoast.push(true); rNat.push(1); rTrail.push(0); rW.push(0); rSand.push(0)
  }
  // The bank: the shore's own surface, its slopes cut back until none climbs steeper than TILT, down to 0.4 m at most so the shoreline stays put. One lattice of BR m for the island; it ends BANK m from the sea.
  const BR = 2, BANK = 60, BN = SIDE / BR + 1, hem = new Float32Array(BN * BN).fill(1e9)
  for (let j = 0, k = 0; j < BN; j++) for (let i = 0; i < BN; i++, k++) { const x = OX + i * BR, z = OZ + j * BR, d = world.coast(x, z); if (d > -8 && d < BANK + 2 * BR) hem[k] = Math.max(world.shore(x, z, LAND), 0.4); else if (d <= -8) hem[k] = 0.4 }
  for (const way of [1, -1]) for (let e = 0; e < BN * BN; e++) {
    const k = way > 0 ? e : BN * BN - 1 - e, i = k % BN, j = (k - i) / BN, i1 = i - way, j1 = j - way
    if (i1 >= 0 && i1 < BN) hem[k] = Math.min(hem[k], hem[k - way] + TILT * BR)
    if (j1 >= 0 && j1 < BN) for (let u = -1; u <= 1; u++) if (i + u >= 0 && i + u < BN) hem[k] = Math.min(hem[k], hem[j1 * BN + i + u] + TILT * BR * (u ? Math.SQRT2 : 1))
  }
  /** The height a coast room's floor is held under at (x, z): the bank, easing off over its last 16 m. */
  const capAt = (x, z) => {
    const d = world.coast(x, z)
    if (d > BANK) return 1e9
    const u = (x - OX) / BR, v = (z - OZ) / BR, i = Math.floor(u), j = Math.floor(v), k = j * BN + i, g = lerp(lerp(hem[k], hem[k + 1], u - i), lerp(hem[k + BN], hem[k + BN + 1], u - i), v - j)
    return d < 12 ? Math.min(g, world.shore(x, z, LAND)) : g + 10 * smoothstep(BANK - 16, BANK, d)
  }
  // A room is one piece of ground: cells that touch along less than JOIN m, or only over water, are rooms of their own, since a trail cut through a room leaves lobes of it apart. A coast room that stands over the bank is two, the part on the bank and the part above it, so the cliff between them is a border like any other; a lone cell above stays on the bank.
  {
    const beside = Array.from({ length: NS }, () => [])
    for (const e of edges) if (roomOf[e[0]] === roomOf[e[1]] && e[2] * CR >= JOIN[sB[e[0]] === SWAMP ? 1 : 0] && world.coast(e[3] / e[2], e[4] / e[2]) > 1) { beside[e[0]].push(e[1]); beside[e[1]].push(e[0]) }
    const cells = rB.map(() => []), up = new Uint8Array(NS), part = new Int32Array(NS).fill(-1)
    for (let s = 0; s < NS; s++) if (roomOf[s] >= 0) cells[roomOf[s]].push(s)
    for (let r = 0, n0 = rB.length; r < n0; r++) {
      if (rNat[r]) continue
      const at = (x, z) => rA[r] + rGx[r] * (x - rCx[r]) + rGz[r] * (z - rCz[r])
      const bank = rCoast[r] && !rSand[r]
      if (bank) for (const s of cells[r]) if (world.coast(sx[s], sz[s]) > 14 && at(sx[s], sz[s]) > capAt(sx[s], sz[s]) + 1) up[s] = 1
      if (bank && cells[r].some((s) => up[s])) for (const s of cells[r]) if (world.coast(sx[s], sz[s]) > BANK - 16) up[s] = 1
      const parts = []
      for (const s of cells[r]) if (up[s] && !beside[s].some((o) => up[o])) up[s] = 0
      for (const s0 of cells[r]) {
        if (part[s0] >= 0) continue
        const P = [s0]; part[s0] = parts.length
        for (let q = 0; q < P.length; q++) for (const o of beside[P[q]]) if (part[o] < 0 && up[o] === up[s0]) { part[o] = part[s0]; P.push(o) }
        parts.push(P)
      }
      if (parts.length === 1) { if (bank) rCoast[r] = !up[cells[r][0]]; continue }
      const a = parts.map((P) => { let x = 0, z = 0; for (const s of P) { x += sx[s] / P.length; z += sz[s] / P.length } return [x, z, at(x, z)] })
      parts.forEach((P, q) => {
        const id = q ? rB.length : r
        if (q) for (const A of [rB, rGx, rGz, rMax, rNat, rTrail, rW, rSand]) A.push(A[r])
        rN[id] = P.length; rCx[id] = a[q][0]; rCz[id] = a[q][1]; rA[id] = a[q][2]; rCoast[id] = bank ? !up[P[0]] : rCoast[r]
        for (const s of P) roomOf[s] = id
      })
      banked++
    }
  }
  const NR = rB.length
  const rPit = new Uint8Array(NR)
  for (let s = 0; s < NS; s++) if (pit[s]) rPit[roomOf[s]] = 1
  const pitAt = (x, z) => { const r = roomAtPx(x, z); return r >= 0 && rPit[r] === 1 }

  // Floor detail by biome, laid over a room's plane: hummocks, slickrock, roots, ripples, marsh, drifts. Under it the brush: BRUSH of the land's own bumps, the jitter octaves the carved layers drop (FIT), down to the tile's grain, so a floor rolls as the land did. Swamps hold water and take none.
  const BRUSH = [0.3, 0.18, 0.33, 0.24, 0, 0.27]
  const DETAIL = [
    (x, z) => 0.8 * noise2(x / 23, z / 23, S + 60) + 0.3 * noise2(x / 7.5, z / 7.5, S + 61),
    (x, z) => 0.5 * noise2(x / 31, z / 31, S + 62) + 0.15 * noise2(x / 6, z / 6, S + 63),
    (x, z) => 0.7 * noise2(x / 19, z / 19, S + 64) + 0.22 * noise2(x / 6.5, z / 6.5, S + 65),
    (x, z) => 0.3 * noise2(x / 17, z / 17, S + 67) + 0.06 * noise2(x / 4.5, z / 4.5, S + 66),
    (x, z) => 0.3 * noise2(x / 9, z / 9, S + 69) + 0.2 * noise2(x / 3.6, z / 3.6, S + 70),
    (x, z) => 0.8 * noise2(x / 38, z / 38, S + 71) + 0.55 * noise2(x / 15, z / 15, S + 72) + 0.1 * noise2(x / 6, z / 6, S + 73),
  ].map((f, b) => (!BRUSH[b] ? f : (x, z) => f(x, z) + BRUSH[b] * world.jitter(x, z, tileRes, FIT)))
  const plane = (r, x, z) => rA[r] + rGx[r] * (x - rCx[r]) + rGz[r] * (z - rCz[r])
  /** Room r's floor line at (x, z), before detail: the land itself for rock, the land under its dunes for sand, else its plane. */
  const floorR = (r, x, z) => (rNat[r] ? N(x, z) : rSand[r] ? N(x, z) + dune(x, z) : plane(r, x, z))
  const owner = (x, z) => { const s = nearestSite(warpX(x, z), warpZ(x, z)); return s < 0 ? -1 : roomOf[s] }

  // Room pairs: every border, sampled at up to three points per cell edge. s holds x, z per sample; ca/cb the cells either side.
  const pairAt = new Map(), pairs = []
  for (const e of edges) {
    const a0 = roomOf[e[0]], b0 = roomOf[e[1]]
    if (a0 === b0) continue
    const flip = a0 > b0, a = flip ? b0 : a0, b = flip ? a0 : b0, key = a * NR + b
    let p = pairAt.get(key)
    if (!p) { p = { a, b, s: [], ca: [], cb: [], channel: false, ford: null, pads: null, w: 0, core: 0, need: 0, at: 0, link: false, open: false, via: '' }; pairAt.set(key, p); pairs.push(p) }
    const pts = e[2] >= 3 ? [e[5], e[6], e[3] / e[2], e[4] / e[2], e[7], e[8]] : [e[3] / e[2], e[4] / e[2]]
    for (let q = 0; q < pts.length; q += 2) { p.s.push(pts[q], pts[q + 1]); p.ca.push(flip ? e[1] : e[0]); p.cb.push(flip ? e[0] : e[1]) }
  }
  // Swamp borders are mostly water: a channel runs along them (never round a scrap of one or two cells), shoal at its edges and too deep to wade for core metres either side of its middle. A river (rivers.js) is a chain of them, wider and deeper by deep metres.
  const riverSide = makeRivers(world, S)
  for (const p of pairs) {
    if (rB[p.a] !== SWAMP || rB[p.b] !== SWAMP) continue
    const h = hash2(p.a, p.b, S + 80), u = ((h >>> 8) & 255) / 255, v = ((h >>> 16) & 255) / 255
    p.river = riverSide(rCx[p.a], rCz[p.a]) !== riverSide(rCx[p.b], rCz[p.b])
    p.channel = p.river || (rN[p.a] > 2 && rN[p.b] > 2 && (h & 255) < 154)
    // Widths are in the column's border distance, which runs at about half the true metres inside a room.
    p.w = p.river ? 6 + u : 2.6 + 5 * u ** 2
    p.core = p.river ? 0.5 * p.w - 1.2 : 0.8 + 1.1 * v
    p.deep = p.river ? 1.5 + 3 * v : 0
  }
  /** The step up from room a to room b at border sample i of a pair. */
  const stepAt = (p, i) => {
    const x = p.s[i * 2], z = p.s[i * 2 + 1]
    return floorR(p.b, x, z) - floorR(p.a, x, z) + (rB[p.a] === rB[p.b] ? 0 : DETAIL[rB[p.b]](x, z) - DETAIL[rB[p.a]](x, z))
  }
  // A border is crossed only where both floors stand clear of the sea: one opened on the seabed joins two rooms by no ground at all. Before the planes are final that is read off the planes (DRY); after, off the floors as column() lays them, beach and all, down to the walker's sea line (WET, scripts/v16-ground.mjs), and a swamp channel's border counts only where its channel has died out.
  const DRY = 0.5, WET = 0.25
  const stepThen = (p, i) => (Math.min(floorR(p.a, p.s[i * 2], p.s[i * 2 + 1]), floorR(p.b, p.s[i * 2], p.s[i * 2 + 1])) < DRY ? NaN : stepAt(p, i))
  const measure = (p) => { p.need = 1e9; for (let i = 0; i < p.s.length / 2; i++) { const d = Math.abs(stepThen(p, i)); if (d < p.need) { p.need = d; p.at = i } } }
  const walks = (p) => !rNat[p.a] && !rNat[p.b]
  for (const p of pairs) if (walks(p)) measure(p)

  const roomAtPx = (x, z) => { const i = Math.floor((x - OX) / CR), j = Math.floor((z - OZ) / CR); if (i < 0 || j < 0 || i >= GN || j >= GN) return -1; const s = lab[j * GN + i]; return s < 0 ? -1 : roomOf[s] }
  const pairsOf = Array.from({ length: NR }, () => [])
  for (const p of pairs) { pairsOf[p.a].push(p); pairsOf[p.b].push(p) }

  // The levelled graph: borders that already pinch out are gates, then the cheapest nudge of a plane (or a crossing of a channel) between what is still apart, and a few more for loops (LOOPS). The solver closes them.
  const uf = new Int32Array(NR).map((_, i) => i), size = Int32Array.from(rN)
  const find = (i) => { while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i] } return i }
  const union = (a, b) => { a = find(a); b = find(b); if (a === b) return false; if (size[a] < size[b]) { const t = a; a = b; b = t } uf[b] = a; size[a] += size[b]; return true }
  const links = []
  const linkPair = (p) => {
    const x = p.s[p.at * 2], z = p.s[p.at * 2 + 1]
    p.link = { a: p.a, b: p.b, ax: x, az: z, bx: x, bz: z, off: rB[p.a] === rB[p.b] ? 0 : DETAIL[rB[p.b]](x, z) - DETAIL[rB[p.a]](x, z) }
    links.push(p.link)
  }
  let gates = 0, loops = 0, wades = 0
  for (const p of pairs) if (walks(p) && !p.channel && p.need <= STEP * 0.75) { linkPair(p); union(p.a, p.b); gates++ }
  {
    const cand = []
    for (const p of pairs) if (walks(p) && !p.link && (p.channel || p.need <= 4.5)) cand.push({ cost: p.river ? 9 + p.need : p.channel ? 2 + p.need : p.need, p })
    cand.sort((u, v) => u.cost - v.cost)
    const loose = []
    for (const { p } of cand) { if (find(p.a) !== find(p.b)) { linkPair(p); union(p.a, p.b) } else if (!p.river) loose.push(p) }
    const adj = Array.from({ length: NR }, () => [])
    for (const L of links) { adj[L.a].push(L.b); adj[L.b].push(L.a) }
    const seen = new Int32Array(NR).fill(-1), used = new Int32Array(SECTORS), at = [], atW = []
    /** Whether room b lies within HOPS links of room a. */
    const close = (a, b, tag, hops) => {
      let ring = [a]
      seen[a] = tag
      for (let h = 0; h < hops && ring.length; h++) {
        const next = []
        for (const r of ring) for (const q of adj[r]) { if (q === b) return true; if (seen[q] !== tag) { seen[q] = tag; next.push(q) } }
        ring = next
      }
      return false
    }
    loose.forEach((p, i) => {
      const x = p.s[p.at * 2], z = p.s[p.at * 2 + 1], sec = world.sectorAt(x, z)
      const [list, gap, hops] = p.channel ? [atW, WADE[0], WADE[1]] : [at, LOOPGAP, HOPS]
      if (sec < 0 || (!p.channel && used[sec] >= LOOPS) || list.some(([u, v]) => (u - x) ** 2 + (v - z) ** 2 < gap * gap) || close(p.a, p.b, i, hops)) return
      linkPair(p); adj[p.a].push(p.b); adj[p.b].push(p.a); list.push([x, z])
      if (p.channel) wades++; else { used[sec]++; loops++ }
    })
  }

  // The start: the lowest forest ground near the shore that a room stands on, or the nearest thing to it.
  const near = (i) => (sS[i] > 27 && sS[i] < 68 ? 0 : 400) + (sB[i] === FOREST ? 0 : 200) + sT[i]
  let startSite = -1
  for (let i = 0; i < NS; i++) if (sT[i] > 1 && roomOf[i] >= 0 && !rNat[roomOf[i]] && (startSite < 0 || near(i) < near(startSite))) startSite = i
  const start = { room: roomOf[startSite], x: sx[startSite], z: sz[startSite] }

  /** A step m held to ledge class q: 0 a climb, 1 a drop, 2 a wall, negative where the ledge falls the other way. */
  const holdIn = (q, m) => (q === 0 ? clamp(m, -LEDGE.climb, LEDGE.climb) : q === 1 ? clamp(m, LEDGE.drop[0], LEDGE.drop[1]) : q === -1 ? clamp(m, -LEDGE.drop[1], -LEDGE.drop[0]) : q === 2 ? Math.max(m, LEDGE.wall) : Math.min(m, -LEDGE.wall))
  // Ledge classes (Drops): every border sample that a ledge can stand at, with the class it is held to. x, z; a, b its rooms; p its pair; step the rise from a to b as a walker meets it, LEDGE.lip m either side of the border, and run what of that the floors climb beyond the step on the border; q its class, for the step up from a to b. at, list: the samples by bucket of LEDGE.reach m.
  const KN = Math.ceil((SIDE) / LEDGE.reach), kBucket = (x, z) => clamp(Math.floor((z - OZ) / LEDGE.reach), 0, KN - 1) * KN + clamp(Math.floor((x - OX) / LEDGE.reach), 0, KN - 1)
  let held = null
  /** Room r's floor at (x, z), or v where it does not reach there. */
  const floorNear = (r, x, z, v) => { column(x, z, C2); for (let q = 0; q < C2.n; q++) if (C2.r[q] === r) return C2.f[q]; return v }
  /** Gathers held off the floors as they stand untrimmed, every class 0. */
  function gather() {
    held = null
    const fixed = (r) => rNat[r] || rSand[r], x = [], z = [], a = [], b = [], of = [], step = [], run = [], pin = []
    for (const p of pairs) {
      if (p.channel || (fixed(p.a) && fixed(p.b))) continue
      for (let i = 0; i < p.s.length / 2; i++) {
        const px = p.s[i * 2], pz = p.s[i * 2 + 1]
        column(px, pz, C3)
        let ia = -1, ib = -1
        for (let q = 0; q < C3.n; q++) { if (C3.r[q] === p.a) ia = q; else if (C3.r[q] === p.b) ib = q }
        if (ia < 0 || ib < 0) continue
        const was = C3.f[ib] - C3.f[ia], ex = sx[ci[ib]] - sx[ci[ia]], ez = sz[ci[ib]] - sz[ci[ia]], l = LEDGE.lip / Math.hypot(ex, ez), fa = floorNear(p.a, px - ex * l, pz - ez * l, C3.f[ia]), fb = floorNear(p.b, px + ex * l, pz + ez * l, C3.f[ib])
        x.push(px); z.push(pz); a.push(p.a); b.push(p.b); of.push(p); step.push(fb - fa); run.push(fb - fa - was); pin.push(p.link && i === p.at && Math.abs(fb - fa) < LEDGE.drop[0] ? 1 : 0)
      }
    }
    const n = x.length, at = new Int32Array(KN * KN + 1), list = new Int32Array(n), q = new Int8Array(n)
    for (let k = 0; k < n; k++) at[kBucket(x[k], z[k]) + 1]++
    for (let c = 0; c < KN * KN; c++) at[c + 1] += at[c]
    { const fill = at.slice(); for (let k = 0; k < n; k++) list[fill[kBucket(x[k], z[k])]++] = k }
    // near: each sample's neighbours along its own border. tri: the corners it stands at, as the nearest samples of the two other borders.
    const near = Array.from({ length: n }, () => []), tri = Array.from({ length: n }, () => [])
    for (let k = 0; k < n; k++) {
      const c0 = kBucket(x[k], z[k]), others = new Map()
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const c = c0 + v * KN + u
        if (c < 0 || c >= KN * KN) continue
        for (let e = at[c]; e < at[c + 1]; e++) {
          const l = list[e], d = Math.hypot(x[l] - x[k], z[l] - z[k])
          if (l === k || d > 6) continue
          if (of[l] === of[k]) { near[k].push(l); continue }
          if (a[l] !== a[k] && b[l] !== b[k] && a[l] !== b[k] && b[l] !== a[k]) continue
          const was = others.get(of[l])
          if (!was || d < was.d) others.set(of[l], { l, d })
        }
      }
      for (const A of others.values()) for (const B of others.values()) {
        const third = a[A.l] === a[k] ? b[A.l] : b[A.l] === a[k] ? a[A.l] : -1
        if (third < 0 || !((a[B.l] === third && b[B.l] === b[k]) || (b[B.l] === third && a[B.l] === b[k]))) continue
        for (const s of [k, A.l, B.l]) tri[s].push([k, A.l, a[A.l] === third ? 1 : -1, B.l, a[B.l] === third ? 1 : -1])
      }
    }
    held = { x, z, a, b, p: of, pin, near, tri, q, at, list, step: Float64Array.from(step), run: Float64Array.from(run), off: Float64Array.from(step, (d, k) => d - plane(b[k], x[k], z[k]) + plane(a[k], x[k], z[k])) }
  }
  // Whether a step in class i and one in class j can add up to one in class k.
  const span = [[-99, -LEDGE.wall], [-LEDGE.drop[1], -LEDGE.drop[0]], [-LEDGE.climb, LEDGE.climb], [LEDGE.drop[0], LEDGE.drop[1]], [LEDGE.wall, 99]]
  const meets = (i, j, k) => span[i + 2][0] + span[j + 2][0] <= span[k + 2][1] && span[i + 2][1] + span[j + 2][1] >= span[k + 2][0]
  // A corner t: the step a -> b of its first sample is a -> third and third -> b of the other two.
  const bad = (q, t) => !meets(-t[2] * q[t[1]], t[4] * q[t[3]], q[t[0]])
  /** The step up from a to b at held sample k as the planes now stand: off is what the floors hold besides them. */
  const stepOf = (k) => { const { x, z, a, b, off } = held; return plane(b[k], x[k], z[k]) - plane(a[k], x[k], z[k]) + off[k] }
  /** Classes every ledge at once: each sample near the step the planes give it (cost: the metres moved, squared, and four times that where one room does all the moving), changing seldom along a border (LEDGE.turn a class), and never in classes that three rooms' floors cannot meet at their corner (LEDGE.clash). */
  function classify() {
    const { a, b, pin, near, tri, q } = held, n = q.length, own = new Float64Array(n * 5)
    for (let k = 0; k < n; k++) { q[k] = 0; const step = stepOf(k), one = rNat[a[k]] || rSand[a[k]] || rNat[b[k]] || rSand[b[k]] ? 4 : 1; for (let c = -2; c <= 2; c++) { own[k * 5 + c + 2] = pin[k] && c ? 1e6 : one * (holdIn(c, step) - step) ** 2; if (own[k * 5 + c + 2] < own[k * 5 + q[k] + 2]) q[k] = c } }
    let rnd = S + 1
    for (let pass = 0; pass < 40; pass++) {
      const heat = pass < 32 ? 6 * (1 - pass / 32) ** 2 : 0
      let turned = 0
      for (let k = 0; k < n; k++) {
        const was = q[k]
        let best = 1e9, to = was
        for (let c = -2; c <= 2; c++) {
          q[k] = c
          let cost = own[k * 5 + c + 2]
          for (const l of near[k]) cost += (LEDGE.turn * Math.abs(q[l] - c)) / near[k].length
          if (cost < best) for (const t of tri[k]) if (bad(q, t)) cost += LEDGE.clash / tri[k].length
          if (heat) { rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0; cost += (heat * rnd) / 4294967296 }
          if (cost < best) { best = cost; to = c }
        }
        q[k] = to
        if (to !== was) turned++
      }
      if (!heat && !turned) break
    }
  }

  const beach = (v, sh) => { const h = Math.max(1.2 - Math.abs(v - sh), 0) / 1.2; return Math.min(v, sh) - h * h * 0.3 }
  const col = makeColumn(), C2 = makeColumn(), C3 = makeColumn(), beached = new Uint8Array(NEAR), det = new Float64Array(BIOMES.length), raw = new Float64Array(NEAR), weigh = new Float64Array(NEAR), move = new Float64Array(NEAR), ci = new Int32Array(NEAR), hold = [] // hold: the ledges a column holds to their classes, one record each
  /** The plan at (x, z): the n rooms within REACH, nearest first. r their ids (r[0] the room standing here; -1 is the sea), u how far (m) each one's border lies past this point (u[0] = 0), f each one's floor carried here, wet > 0 in a swamp channel. Fills and returns out (or a shared object). */
  function column(x, z, out = col) {
    const wx = warpX(x, z), wz = warpZ(x, z), cr = out.r, cd = out.u, cf = out.f
    const bi = Math.floor((wx - OX) / BUCKET), bj = Math.floor((wz - OZ) / BUCKET)
    let n = 0
    for (let j = Math.max(0, bj - 2); j <= Math.min(NB - 1, bj + 2); j++) for (let i = Math.max(0, bi - 2); i <= Math.min(NB - 1, bi + 2); i++) {
      for (let q = bStart[j * NB + i], end = bStart[j * NB + i + 1]; q < end; q++) {
        const s = bList[q], d = (sx[s] - wx) ** 2 + (sz[s] - wz) ** 2, r = roomOf[s]
        if (n === NEAR && d >= cd[NEAR - 1]) continue
        let e = 0
        while (e < n && cr[e] !== r) e++
        if (e < n) { if (d >= cd[e]) continue } else if (n < NEAR) n++; else e = NEAR - 1
        while (e > 0 && cd[e - 1] > d) { cd[e] = cd[e - 1]; cr[e] = cr[e - 1]; ci[e] = ci[e - 1]; e-- }
        cd[e] = d; cr[e] = r; ci[e] = s
      }
    }
    out.wet = 0
    if (!n) { out.n = 1; cr[0] = -1; cd[0] = 0; cf[0] = N(x, z); return out }
    const d0 = Math.sqrt(cd[0])
    let m = 1
    cd[0] = 0
    while (m < n && (cd[m] = (Math.sqrt(cd[m]) - d0) / 2) < REACH) m++
    out.n = n = m
    let got = 0, swamps = 0, WL = 0, here = NaN, over = NaN, cap = NaN
    for (let i = 0; i < n; i++) {
      const r = cr[i], b = rB[r], bit = 1 << b
      if (!(got & bit)) { got |= bit; det[b] = DETAIL[b](x, z) }
      if (rNat[r] || rSand[r]) {
        if (here !== here) here = N(x, z)
        if (rSand[r] && over !== over) over = dune(x, z)
        // Natural rock keeps all of the land's jitter, which N leaves out past the bare layers (grain).
        cf[i] = here + (rSand[r] ? over + det[b] : world.jitter(x, z, tileRes, FIT))
      } else {
        cf[i] = plane(r, x, z) + det[b]
      }
      if (b === SWAMP && !rNat[r]) { swamps++; WL = rW[r] }
    }
    // A border ramp: where two rooms' floors pass within about a metre of each other at their border, both lean to their mean over the last RAMP metres, so a border is either walked across with no kerb or stands as a riser too tall to read as a slope. Every pair is ramped, whichever room the column lies in, so a floor is one surface under a third room's face too.
    for (let i = 0; i < n; i++) raw[i] = cf[i]
    if (n > 1 && cd[1] < RAMP) {
      for (let i = 0; i < n; i++) {
        let w = 1, sum = raw[i]
        for (let j = 0; j < n; j++) {
          const u = Math.abs(cd[j] - cd[i])
          if (j === i || u >= RAMP) continue
          const g = smoothstep(RAMP, 0, u) * smoothstep(1.3, 1, Math.abs(raw[j] - raw[i]))
          w += g; sum += g * raw[j]
        }
        cf[i] = sum / w
      }
    }
    // A floor is crowned: within CROWN of a ledge it falls toward the lower room and climbs toward the higher, as steeply as its plane's tilt that way leaves under TILT, so it lies in the hillside and not on a shelf cut from it. Not a swamp's, which holds water, nor sand.
    for (let i = 0; i < n && n > 1; i++) {
      const r = cr[i]
      if (rB[r] === SWAMP || rSand[r] || rNat[r]) continue
      let up = 0, down = 0
      for (let j = 0; j < n; j++) {
        const w = cd[j] - cd[i]
        if (j === i || w >= CROWN) continue
        const d = raw[j] - raw[i], g = smoothstep(1.3, 2.6, Math.abs(d))
        if (g <= 0) continue
        const ex = sx[ci[j]] - sx[ci[i]], ez = sz[ci[j]] - sz[ci[i]], l = Math.hypot(ex, ez), along = (rGx[r] * ex + rGz[r] * ez) / l
        const c = clamp(Math.sqrt(Math.max(0, TILT * TILT - (rGx[r] ** 2 + rGz[r] ** 2 - along * along))) - Math.sign(d) * along, 0, TILT)
        const a = g * Math.min((c * CROWN) / 2, 0.15 * Math.abs(d)) * (1 - Math.max(w, 0) / CROWN) ** 2
        if (d > 0) up = Math.max(up, a); else down = Math.max(down, a)
      }
      cf[i] += up - down
    }
    for (let i = 0; i < n; i++) { beached[i] = 0; if (rCoast[cr[i]]) { if (cap !== cap) cap = capAt(x, z); beached[i] = cf[i] > cap - 1.2 ? 1 : 0; cf[i] = beach(cf[i], cap) } }
    if (swamps > 1) {
      // Channels: along a watery border both banks sink under the water, gently enough to wade in and out, to a shoal and, down the middle, a bed too deep to wade. A bar of mud dams the deep where a ford crosses, a hummock of mud stands at each end of a plank walk that found no bank, and channels die out where the land falls to the sea or a floor stands well clear of the water, where a bank would stand in the slope band.
      const wide = 0.5 + 0.2 * noise2(x / 21, z / 21, S + 81), bed = WL - 2.3 - 1.2 * (0.5 + 0.5 * noise2(x / 33, z / 33, S + 82)), land = smoothstep(WL + 0.5, WL + 2, world.shore(x, z, LAND))
      const shoal = WL - 0.3 - 0.4 * (0.5 + 0.5 * noise2(x / 9, z / 9, S + 85))
      let bar = 0, pad = 0
      for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
        if (rB[cr[i]] !== SWAMP || rB[cr[j]] !== SWAMP) continue
        const p = pairAt.get(Math.min(cr[i], cr[j]) * NR + Math.max(cr[i], cr[j]))
        if (!p || !p.channel) continue
        if (p.pads) for (let k = 0; k < 4; k += 2) pad = Math.max(pad, smoothstep(3.4, 1.5, Math.hypot(x - p.pads[k], z - p.pads[k + 1])))
        const hw = p.w * wide, u = cd[j] - cd[i], bank = (f) => { const t = smoothstep(WL + 1.6, WL + 0.8, f); return t * smoothstep(hw - 0.4 + Math.max(2.8, 4.7 * t * (f - shoal)), hw - 0.4, u) * land }, ti = bank(cf[i]), tj = bank(cf[j])
        if (ti <= 0 && tj <= 0) continue
        const to = lerp(shoal, bed - p.deep, smoothstep(p.core + 1.2, p.core - 0.2, u))
        cf[i] = Math.min(cf[i], lerp(cf[i], to, ti)); cf[j] = Math.min(cf[j], lerp(cf[j], to, tj))
        if (i === 0) out.wet = Math.max(out.wet, ti)
        if (p.ford) {
          const F = p.ford, dx = x - F[0], dz = z - F[1]
          bar = Math.max(bar, smoothstep(F[2] + 2.5, F[2], Math.abs(dz * F[3] - dx * F[4])) * smoothstep(p.core + 6, p.core + 3, Math.abs(dx * F[3] + dz * F[4])))
        }
      }
      if (bar > 0) {
        const mud = WL + 0.1 + 0.16 * noise2(x / 2.7, z / 2.7, S + 83)
        for (let i = 0; i < n; i++) if (rB[cr[i]] === SWAMP) cf[i] = Math.max(cf[i], lerp(cf[i], mud, bar))
        out.wet *= 1 - bar
      }
      if (pad > 0) {
        const mud = WL + 0.42 + 0.1 * noise2(x / 2.7, z / 2.7, S + 83)
        for (let i = 0; i < n; i++) if (rB[cr[i]] === SWAMP) cf[i] = Math.max(cf[i], lerp(cf[i], mud, pad))
        out.wet *= 1 - pad
      }
    }
    // Ground the land has dry stays dry: no floor near the sea stands under the shore's own surface, or under DRY where that is higher (00-requirements.md, v16 reviewed). A swamp's channels keep their beds.
    if (out.wet < 0.05) { let low = false; for (let i = 0; i < n; i++) if (cf[i] < DRY) low = true; if (low) { const sh = Math.min(world.shore(x, z, LAND), DRY); for (let i = 0; i < n; i++) if (cf[i] < sh) cf[i] = sh } }
    return out
  }
  /** The plan's floor at (x, z): its room's plane with detail, channel and shore. */
  const floorAt = (x, z) => column(x, z).f[0]

  // Solve: each link wants its two planes level at its point. Planes shift and tilt (never past their steepest), big rooms least, the swamp hardly at all, the sand (which has none) never; a weak pull home keeps the land's shape until the last sweeps close the gates.
  const a0 = rA.slice(), gx0 = rGx.slice(), gz0 = rGz.slice()
  const inv = rN.map((n, r) => (rSand[r] || rNat[r] ? 0 : 1 / (n * (rB[r] === SWAMP ? 40 : 1)))), rad2 = rN.map((n) => n * 22 + 20)
  // What a link's two floors hold besides their planes (dunes, detail) never changes as the planes move.
  for (const L of links) L.fixed = floorR(L.b, L.bx, L.bz) - plane(L.b, L.bx, L.bz) - floorR(L.a, L.ax, L.az) + plane(L.a, L.ax, L.az)
  /** Moves the planes of rooms A and B, wa and wb of it each, to add d to the step up from A to B at (xa, za) in A and (xb, zb) in B. */
  const nudge = (A, B, xa, za, xb, zb, wa, wb, d) => {
    const dax = xa - rCx[A], daz = za - rCz[A], dbx = xb - rCx[B], dbz = zb - rCz[B], k = d / (wa * (1 + (dax * dax + daz * daz) / rad2[A]) + wb * (1 + (dbx * dbx + dbz * dbz) / rad2[B]))
    rA[A] -= k * wa; rGx[A] -= (k * wa * dax) / rad2[A]; rGz[A] -= (k * wa * daz) / rad2[A]
    rA[B] += k * wb; rGx[B] += (k * wb * dbx) / rad2[B]; rGz[B] += (k * wb * dbz) / rad2[B]
    let c = capG(rGx[A], rGz[A], rMax[A]); rGx[A] *= c; rGz[A] *= c
    c = capG(rGx[B], rGz[B], rMax[B]); rGx[B] *= c; rGz[B] *= c
  }
  const closeLinks = () => { for (const L of links) if (inv[L.a] || inv[L.b]) nudge(L.a, L.b, L.ax, L.az, L.bx, L.bz, inv[L.a], inv[L.b], plane(L.a, L.ax, L.az) - plane(L.b, L.bx, L.bz) - L.fixed - L.off) }
  const pullHome = (k) => { for (let r = 0; r < NR; r++) { rA[r] += (a0[r] - rA[r]) * k; rGx[r] += (gx0[r] - rGx[r]) * k; rGz[r] += (gz0[r] - rGz[r]) * k } }
  for (let it = 0; it < 150; it++) { closeLinks(); if (it < 60) pullHome(0.02) }
  // Ledges (Drops): the slabs shift and tilt until each border stands as near as they can bring it to a legal step, the links still held, and what is left column() trims at the lips. The classes are read again as the slabs move.
  if (LEDGE.rounds) {
    a0.splice(0, NR, ...rA); gx0.splice(0, NR, ...rGx); gz0.splice(0, NR, ...rGz)
    for (let round = 0; round < LEDGE.rounds; round++) {
      gather(); classify()
      const { x, z, a, b, q } = held
      for (let it = 0; it < 40; it++) {
        for (let k = 0; k < q.length; k++) {
          const wa = inv[a[k]], wb = inv[b[k]], s = stepOf(k), d = holdIn(q[k], s) - s
          if (d && (wa || wb)) nudge(a[k], b[k], x[k], z[k], x[k], z[k], wa, wb, d * LEDGE.ease)
        }
        pullHome(LEDGE.home); closeLinks()
      }
    }
    for (let it = 0; it < 20; it++) closeLinks()
  }

  const rooms = { n: NR, biome: rB, cells: rN, a: rA, gx: rGx, gz: rGz, cx: rCx, cz: rCz, rock: rNat, sand: rSand, trail: rTrail, coast: rCoast, water: rW, pit: rPit }
  return { seed, S, world, grain, rooms, pairs, links, start, wind: [windX, windZ], tracks, column, plane, owner, stats: { sites: NS, rooms: NR, gates, loops, wades, trails, trailCells, rock: rock.reduce((a, b) => a + b, 0), wild: Array.from(roomOf).filter((r) => rNat[r]).length } }
}
