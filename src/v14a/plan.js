// The v14 island's pathability layers. Small warped Voronoi cells become rooms, each a tilted plane fitted to the land and knocked a little off it, so a ledge stands along every room border and pinches out wherever two planes cross. Land too steep to walk (rock) is searched for trails and then cut into small rooms of its own, so a mountainside is treads and risers and no face of it stands between the two (16-terrain-v11.md, The slope band). Rooms are then joined by level borders, fords, ladders, tunnels and bridges. Design: design/pocket/14-terrain-v9.md. Three-free.
import { makeWorld, HALF, BIOMES, SECTORS, FOREST, CANYON, DESERT, SWAMP, SNOW } from './world.js'
import { makeRivers } from './rivers.js'
import { noise2, hash2, rng, clamp, lerp, smoothstep } from './noise.js'
import { NEAR, makeColumn, boreAt } from './column.js'
import { makeSculpt } from './sculpt.js'
export { NEAR, makeColumn }

export const STEP = 0.9 // the tallest ledge climbed (m)
export const DROP = 2.5 // the tallest ledge dropped down safely
const CROWN = 5, TILT = 0.5 // a floor is crowned within CROWN (m) of a ledge, to no more than TILT (rise over run: under the 30 degrees a floor's edge may stand at, 16-terrain-v11.md, The slope band) with its plane's own
const RAMP = 3.5 // how far (m) from a border a floor leans to meet a neighbour at nearly its height: a metre of kerb over this much stays under the steepest ground walked
export const REACH = 12 // how far (m) from a room border the field still needs the room across it
const PITCH = 9, BUCKET = 18, CR = 3, FIT = 16 // FIT: the mesh resolution (world.grain) whose jitter the carved layers keep: octaves of 51 m and over
const LOOPS = 4, LOOPGAP = 320, HOPS = 9, WADE = [100, 5] // loops: at most LOOPS doors per sector beyond the spanning tree, each LOOPGAP m from any other and closing a circuit of more than HOPS rooms. A swamp channel's crossing is no loop through open ground: those stand WADE[0] m apart and close more than WADE[1] rooms, with no budget
export const LADDER = 12, LAST = 24 // the tallest ladder built (m), and the tallest where nothing else joins more than ISLE of ground
const CELL = PITCH * PITCH * 0.866 // the lattice's ground per site (m2)
// A trail across rock. step: height bin (m). grade: steepest climb. reach: longest search (m of cost). over, under: most it may stand above the land or be cut below it (m). above, below: cost per metre of each. steep: cost per unit of the land's fall past 0.6. cells: most cells in one of its rooms. group: fewest cells in a group of rooms a trail is cut to. rounds: searches run.
const TRAIL = { step: 1, grade: 0.3, reach: 420, over: 1.5, under: 7, above: 0.5, below: 0.07, steep: 0.7, wall: 4.5, cut: 1.4, gap: 5, rung: 20, cells: 5, group: 3, rounds: 6 }
const ROCK = [0.8, 9, 9, 9, 9, 1] // by biome: the fall (rise over run) past which a cell is rock: crossed by trails, then cut into crag rooms
const SIDE = 3.5 // a span keeps this far (m) from ground standing over its deck
const SPIRE = 3 // walked ground of at most this many cells inside the rock is rock too
const PIT = { deep: 28, half: 9, long: 260, least: 260, most: 2, wander: 14, lip: 8, ease: 22, walk: 70 } // a frozen chasm: how far its floor lies under its lips (m), its half width and greatest length (m), the fewest cells of walked snow that take one, how many the island takes, how far (m) its line wanders, how far (m) to either hand its lips lie level with each other and how far out the land has eased back to its own, the walk round (m) that earns it another bridge
// Sand (16-terrain-v11.md, Desert). fall, steep: the land's fall past which a desert cell is no sand, from cell to cell and within one. wave: crest to crest (m). crest: how far along a wave its crest stands. tall: the tallest dune (m). lee, slip: the slope of the sand behind a crest (rise over run), walked and on a slide. least: the lowest crest a slide falls from (m). edge: how far (m) the dunes keep inside the sand. rise: the most a dune's height changes over a metre of ground. swell: the low swells under them (m). span: a slide's stretch of crest (m). lot: the share of such stretches that are slides, where the sand has room.
const SAND = { fall: 0.3, steep: 0.36, wave: 96, crest: 0.68, tall: 8.5, lee: 0.27, slip: 0.65, least: 4, edge: 4, rise: 0.1, swell: 1, span: 64, lot: 0.5 }
export const ISLE = 10000 // the most ground (m2) that may be left cut off; less than this is joined only by a link costing at most WORTH x its share of ISLE
export const WORTH = 80
// What a built link costs (14-terrain-v9.md, Links). Tunnels, logs and arches are the land's own and cost little; ladders and rope are built and kept up.
export const COST = { ladder: (h) => (h <= 5 ? 2 * h : 10 + 6 * (h - 5)), tunnel: (l) => 2 + 0.06 * l, log: (l) => 1 + 0.25 * l, arch: (l) => 2 + 0.15 * l, plank: (l) => 1.5 + 0.3 * l, rope: (l) => 6 + l }
const SAG = [0.06, 0.09] // how far a rope deck hangs at its middle, as a share of its length
const CROSS = { detour: 10, far: 250, rungs: 2.4, gap: 18, seg: 140, rooms: 3, cells: 8 } // a shortcut must save a walk of detour x its cost and at least far (m), rungs times both if it is a ladder, stand gap from the next, and have that many rooms and cells within seg of walking at each end

const SPAN = { detour: 6, far: 170, gap: 16, most: 900, reach: 72 } // a bridge must save a walk of detour x its cost and at least far (m) and stand gap from the next; walks are measured out to most (m); reach: the longest gap a candidate looks across (m)

/** layer (world.js LAYERS) stops the plan early: 'macro', 'land' and 'coast' are one unjoined room per biome that keeps the land's surface, 'rooms' has rooms that nothing joins. */
export function makePlan(seed = 1, { layer = 'joined', world = makeWorld(seed), sculpt = null } = {}) {
  // The rooms and joined layers are the coast's land sculpted by brushes (sculpt.js, from the bake's sculpt.bin), drawn as the bare layers are: one natural room per biome over that ground.
  const sculpted = layer === 'rooms' || layer === 'joined'
  if (sculpted && !sculpt) throw new Error(`v14 plan: the ${layer} layer needs its bake's sculpt (sculpt.js buildSculpt)`)
  const S = seed * 1000 + 500, rand = rng(seed * 7919 + 13), bare = true, sc = sculpted ? makeSculpt(world, sculpt) : null, LAND = sculpted ? 'coast' : layer
  /** The land's own surface on this layer, with its fine jitter (world.grain) as the tiles draw it. */
  let tileRes = 0
  const N = sc ? sc.G : (x, z) => world.T(x, z, layer), grain = (res) => { tileRes = res; world.grain(bare ? res : Math.max(res, FIT)) }
  grain(0)

  // Sites: a jittered hex lattice over the land, thinned by biome.
  const sx = [], sz = [], sT = [], sB = [], sS = []
  const rowH = PITCH * 0.866
  for (let j = 0; j * rowH < 2 * HALF; j++) for (let i = 0; i * PITCH < 2 * HALF; i++) {
    const h = hash2(i, j, S)
    const x = -HALF + (i + (j & 1) * 0.5 + ((h & 1023) / 1023 - 0.5) * 0.6) * PITCH, z = -HALF + (j + (((h >>> 10) & 1023) / 1023 - 0.5) * 0.6) * rowH
    const ls = world.coast(x, z)
    if (ls < 1.5) continue
    const t = N(x, z)
    // Swamp standing below the water it would hold is forest.
    let b = layer === 'macro' ? FOREST : world.biomeAt(x, z, world.T(x, z, 'land'))
    if (b === SWAMP && t < world.waterAt(x, z) - 1) b = FOREST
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
    if (world.coast(x, z) > -16) lab[j * GN + i] = nearestSite(warpX(x, z), warpZ(x, z))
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
  const rB = [], rN = [], rA = [], rGx = [], rGz = [], rCx = [], rCz = [], rMax = [], rCoast = [], rNat = [], rCrag = [], rTrail = [], rW = [], rSand = []
  // Rock: cells whose land falls too steeply to walk. On the bare layers all of it is rock, one room per biome that keeps the land's own surface.
  const fallAt = (s) => { let f = 0; for (const nb of adj[s]) f = Math.max(f, Math.abs(sT[nb] - sT[s]) / Math.hypot(sx[nb] - sx[s], sz[nb] - sz[s])); return f }
  const rock = new Uint8Array(NS)
  for (let s = 0; s < NS; s++) rock[s] = bare || fallAt(s) > ROCK[sB[s]] ? 1 : 0
  // A lone rock cell among walked ones is walked, and a lone walked cell in the rock is rock.
  for (let pass = 0; pass < 2; pass++) { const was = rock.slice(); for (let s = 0; s < NS && !bare; s++) { let same = 0; for (const nb of adj[s]) if (was[nb] === was[s]) same++; if (same * 4 < adj[s].length) rock[s] = 1 - was[s] } }
  // Walked ground of at most SPIRE cells inside the rock is rock too.
  if (!bare) {
    const seen = new Uint8Array(NS)
    for (let s0 = 0; s0 < NS; s0++) {
      if (seen[s0] || rock[s0]) continue
      const g = [s0]
      let edge = false
      seen[s0] = 1
      for (let q = 0; q < g.length; q++) for (const nb of adj[g[q]]) { if (rock[nb]) edge = true; else if (!seen[nb]) { seen[nb] = 1; g.push(nb) } }
      if (edge && g.length <= SPIRE) for (const c of g) rock[c] = 1
    }
  }
  // A frozen chasm (16-terrain-v11.md, Snow) cuts each broadest stretch of walked snow across its middle, the short way: the land to either hand of a wandering line is eased onto one even grade, so the two lips stand level with each other, and the cells along the line lie PIT.deep under it: rooms of their own far below the rest, with a ledge that deep on each side for a bridge to span.
  const pit = new Uint8Array(NS)
  if (!bare) {
    const seen = new Uint8Array(NS), groups = []
    for (let s0 = 0; s0 < NS; s0++) {
      if (seen[s0] || rock[s0] || sB[s0] !== SNOW) continue
      const g = [s0]
      seen[s0] = 1
      for (let q = 0; q < g.length; q++) for (const nb of adj[g[q]]) if (!seen[nb] && !rock[nb] && sB[nb] === SNOW) { seen[nb] = 1; g.push(nb) }
      if (g.length >= PIT.least) groups.push(g)
    }
    groups.sort((u, v) => v.length - u.length)
    for (const [n, g] of groups.slice(0, PIT.most).entries()) {
      let cx = 0, cz = 0, xx = 0, xz = 0, zz = 0
      for (const s of g) { cx += sx[s] / g.length; cz += sz[s] / g.length }
      for (const s of g) { const dx = sx[s] - cx, dz = sz[s] - cz; xx += dx * dx; xz += dx * dz; zz += dz * dz }
      // (ux, uz): the way the stretch is narrowest, which the chasm runs along.
      const th = 0.5 * Math.atan2(2 * xz, xx - zz) + Math.PI / 2, ux = Math.cos(th), uz = Math.sin(th)
      const at = (s) => { const dx = sx[s] - cx, dz = sz[s] - cz, along = dx * ux + dz * uz; return [along, dz * ux - dx * uz + PIT.wander * noise2(along / 60, n * 7.3, S + 97)] }
      let lo = 0, hi = 0
      for (const s of g) { const [along, off] = at(s); if (Math.abs(off) < PIT.half) { lo = Math.max(-PIT.long / 2, Math.min(lo, along - 15)); hi = Math.min(PIT.long / 2, Math.max(hi, along + 15)) } }
      const mine = []
      for (let s = 0; s < NS; s++) { if (sB[s] !== SNOW || pit[s]) continue; const [along, off] = at(s); if (Math.abs(off) < PIT.half + PIT.ease && along > lo && along < hi) mine.push([s, along, Math.abs(off) - PIT.half]) }
      let ma = 0, mt = 0, aa = 0, ta = 0
      for (const [s, a] of mine) { ma += a / mine.length; mt += sT[s] / mine.length }
      for (const [s, a] of mine) { aa += (a - ma) ** 2; ta += (a - ma) * (sT[s] - mt) }
      const grade = clamp(ta / aa, -0.15, 0.15)
      for (const [s, a, out] of mine) {
        const lip = mt + grade * (a - ma)
        if (out < 0) { pit[s] = 1; sT[s] = lip - PIT.deep } else sT[s] = lerp(lip, sT[s], smoothstep(PIT.lip, PIT.ease, out))
        if (out < PIT.lip) rock[s] = 0
      }
    }
  }
  // Sand: desert cells on gentle land off the mesas. A sand room keeps no plane of its own: its floor is the land under the dunes, so no ledge stands between two of them.
  const sand = new Uint8Array(NS)
  // Sand keeps the land's own shape, so a cell is sand only where the land as the shore's cap leaves it lies under SAND.steep everywhere in it: a lee face across a steeper bank would stand in the band.
  const bank = (s) => { let f = 0; for (let v = -3; v <= 3; v += 3) for (let u = -3; u <= 3; u += 3) { const x = sx[s] + u, z = sz[s] + v; f = Math.max(f, Math.hypot(N(x + 1.5, z) - N(x - 1.5, z), N(x, z + 1.5) - N(x, z - 1.5)) / 3) } return f }
  for (let s = 0; s < NS && !bare; s++) sand[s] = sB[s] === DESERT && !rock[s] && !world.mesa(sx[s], sz[s]) && fallAt(s) < SAND.fall && bank(s) < SAND.steep ? 1 : 0
  { const was = sand.slice(); for (let s = 0; s < NS; s++) { if (!was[s]) continue; let same = 0; for (const nb of adj[s]) same += was[nb]; if (same * 4 < adj[s].length) sand[s] = 0 } }
  // sandIn: metres to the sand's edge from inside it, per raster cell (a chamfer distance).
  const sandIn = new Float32Array(GN * GN)
  for (let k = 0; k < GN * GN; k++) sandIn[k] = lab[k] >= 0 && sand[lab[k]] ? 1e9 : 0
  for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) { const k = j * GN + i; if (sandIn[k]) sandIn[k] = Math.min(sandIn[k], sandIn[k - 1] + CR, sandIn[k - GN] + CR, sandIn[k - GN - 1] + CR * 1.414, sandIn[k - GN + 1] + CR * 1.414) }
  for (let j = GN - 2; j > 0; j--) for (let i = GN - 2; i > 0; i--) { const k = j * GN + i; if (sandIn[k]) sandIn[k] = Math.min(sandIn[k], sandIn[k + 1] + CR, sandIn[k + GN] + CR, sandIn[k + GN + 1] + CR * 1.414, sandIn[k + GN - 1] + CR * 1.414) }
  const over = (A) => (x, z) => {
    const fx = clamp((x + HALF) / CR - 0.5, 0, GN - 1.001), fz = clamp((z + HALF) / CR - 0.5, 0, GN - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GN + i
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + GN] * (1 - u) + A[k + GN + 1] * u) * v
  }
  const depthAt = over(sandIn)
  // Dunes: one train of ridges across the wind. Each rises gently to a sharp crest and falls at SAND.lee behind it, so all of it is walked; along the stretches of crest in slideIds the sand behind stands at SAND.slip instead, a slide (16-terrain-v11.md, Slides).
  const wind = ((hash2(seed, 3, S + 74) & 1023) / 1023) * Math.PI * 2, windX = Math.cos(wind), windZ = Math.sin(wind), slides = [], slideIds = new Map()
  const warp = (x, z) => 34 * noise2(x / 240, z / 240, S + 75) + 9 * noise2(x / 70, z / 70, S + 76)
  const bell = (t) => smoothstep(0.12, 0.38, t) * smoothstep(0.88, 0.62, t), keyOf = (n, m) => (n + 512) * 1024 + m + 512
  let dA = 0, dK = 0, dS = 0, dG = 0
  const lie = (x, z) => {
    const gx = (N(x + 8, z) - N(x - 8, z)) / 16, gz = (N(x, z + 8) - N(x, z - 8)) / 16, gu = gx * windX + gz * windZ, across = (gz * windX - gx * windZ) ** 2
    dG = Math.hypot(gx, gz); dK = Math.sqrt(Math.max(SAND.lee ** 2 - across, 0.01)) + gu; dS = Math.sqrt(Math.max(SAND.slip ** 2 - across, 0.01)) + gu
  }
  // tallIn: how tall (m) a dune may stand, per raster cell: as the sand's lot and the land's tilt give it, then held to SAND.rise a metre every way from every cell, so that a dune's height never changes fast enough to stand its lee face in the band.
  const tallIn = new Float32Array(GN * GN)
  for (let k = 0; k < GN * GN; k++) {
    if (sandIn[k] <= SAND.edge) continue
    const x = ((k % GN) + 0.5) * CR - HALF, z = (Math.floor(k / GN) + 0.5) * CR - HALF
    lie(x, z)
    tallIn[k] = Math.min(SAND.tall * smoothstep(-0.5, 0.05, noise2(x / 260, z / 260, S + 77)) * (0.78 + 0.22 * noise2(x / 75, z / 75, S + 79)), Math.max(0, dK) * (1 - SAND.crest) * SAND.wave * 0.92) * smoothstep(0.24, 0.14, dG)
  }
  { const a = SAND.rise * CR, b = a * 1.414
    for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) { const k = j * GN + i; if (tallIn[k]) tallIn[k] = Math.min(tallIn[k], tallIn[k - 1] + a, tallIn[k - GN] + a, tallIn[k - GN - 1] + b, tallIn[k - GN + 1] + b) }
    for (let j = GN - 2; j > 0; j--) for (let i = GN - 2; i > 0; i--) { const k = j * GN + i; if (tallIn[k]) tallIn[k] = Math.min(tallIn[k], tallIn[k + 1] + a, tallIn[k + GN] + a, tallIn[k + GN + 1] + b, tallIn[k + GN - 1] + b) } }
  const tallAt = over(tallIn)
  /** The dunes at (x, z): dA how tall (m), dK and dS how fast the sand falls behind a crest, walked and on a slide, so that the face stands at SAND.lee or SAND.slip with the land's own fall down and across the wind counted in, dG the land's fall. */
  const shape = (x, z) => { lie(x, z); dA = tallAt(x, z) }
  // Slides, by lot, where the sand is deep and level enough: tops 2 m behind the crest and feet 3 m past the foot, every 3 m along it.
  for (let n = -Math.ceil((1.5 * HALF) / SAND.wave); n * SAND.wave <= 1.5 * HALF; n++) for (let m = -Math.ceil((1.5 * HALF) / SAND.span); m * SAND.span <= 1.5 * HALF; m++) {
    if ((hash2(n, m, S + 68) & 1023) >= SAND.lot * 1024) continue
    // The point du metres down the wind from the crest of wave n, v metres across it.
    const at = (v, du) => { let u = (n + SAND.crest) * SAND.wave; for (let q = 0; q < 6; q++) u = (n + SAND.crest) * SAND.wave - warp(u * windX - v * windZ, u * windZ + v * windX); u += du; return [u * windX - v * windZ, u * windZ + v * windX] }
    const mid = at((m + 0.5) * SAND.span, 0)
    if (Math.max(Math.abs(mid[0]), Math.abs(mid[1])) > HALF - 20) continue
    shape(mid[0], mid[1])
    if (dA < SAND.least || dG > 0.1) continue
    const foot = at((m + 0.5) * SAND.span, dA / dS), D = { id: slides.length, line: [...mid, ...foot], tops: [], feet: [] }
    if (depthAt(foot[0], foot[1]) < SAND.edge + 12) continue
    for (let t = 0.3; t <= 0.7; t += 3 / SAND.span) {
      const v = (m + t) * SAND.span, c = at(v, 0)
      shape(c[0], c[1])
      if (dA < 1) continue
      D.tops.push(...at(v, -2)); D.feet.push(...at(v, dA / lerp(dK, dS, bell(t)) + 3))
    }
    slideIds.set(keyOf(n, m), slides.push(D) - 1)
  }
  let slipOf = -1
  /** How far (m) the dunes stand over the land at (x, z); slipOf is the slide whose slip face that is, or -1. */
  const dune = (x, z) => {
    const room = depthAt(x, z)
    slipOf = -1
    if (room <= 0) return 0
    const low = smoothstep(2, 22, room) * SAND.swell * noise2(x / 45, z / 45, S + 78)
    if (room <= SAND.edge) return low
    shape(x, z)
    if (dA <= 0) return low
    const w = warp(x, z), p = (x * windX + z * windZ + w) / SAND.wave, n = Math.floor(p), f = p - n
    if (f <= SAND.crest) return low + dA * (f / SAND.crest) ** 1.5
    // d: metres past the crest, the warp's stretch taken out.
    const d = ((f - SAND.crest) * SAND.wave) / (1 + (warp(x + windX * 4, z + windZ * 4) - w) / 4), v = (z * windX - x * windZ) / SAND.span, m = Math.floor(v), id = slideIds.get(keyOf(n, m))
    const k = id === undefined ? dK : lerp(dK, dS, bell(v - m)), h = dA - k * d
    if (h <= 0) return low
    // A slide is its face from 20 degrees of its own fall, the flanks easing back to a walked face included.
    if (id !== undefined && k > 0.36) slipOf = id
    return low + h
  }
  /** The slide (an index into plan.slides) whose slip face lies at (x, z), or -1. */
  const slipAt = (x, z) => { dune(x, z); return slipOf }
  const order = Array.from({ length: NS }, (_, i) => i)
  for (let i = NS - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t }
  const capG = (gx, gz, m) => { const l = Math.hypot(gx, gz); return l > m ? m / l : 1 }
  /** Grow rooms over the cells no room holds yet: the walked ones (crag 0), the sand among them apart (sandy 1), or the rock (crag 1). Crag rooms are a few cells at most: the treads of a mountainside, the risers between them its faces. */
  const grow = (crag, sandy = 0) => {
    const grown = [], gOf = new Int32Array(NS).fill(-1)
    for (const seedCell of order) {
      if (roomOf[seedCell] >= 0 || gOf[seedCell] >= 0 || rock[seedCell] !== crag || sand[seedCell] !== sandy) continue
      const b = sB[seedCell], P = BIOMES[b], id = grown.length, x0 = sx[seedCell], z0 = sz[seedCell], t0 = sT[seedCell]
      let gx = (N(x0 + 4, z0) - N(x0 - 4, z0)) / 8, gz = (N(x0, z0 + 4) - N(x0, z0 - 4)) / 8
      const fall = Math.hypot(gx, gz)
      const gmax = fall > 0.45 && rand() < 0.2 ? 0.3 : P.gmax, steep = !sandy && fall > gmax
      let tol = sandy ? 1e9 : P.tol
      if (steep) {
        // Ground too steep to walk straight up: the room is a ramp that climbs across the fall line, to one hand or the other, no two at one pitch.
        const phi = (0.9 + 0.5 * rand()) * (rand() < 0.5 ? -1 : 1), c = Math.cos(phi), s = Math.sin(phi), fx = gx / fall, fz = gz / fall, m = gmax * (0.45 + 0.55 * rand())
        gx = m * (c * fx - s * fz); gz = m * (s * fx + c * fz)
        tol += 2.2 * Math.min(fall - gmax, 0.6)
      }
      if (crag && b === SNOW) tol *= 2
      const cap = crag ? 1 + Math.floor((b === SNOW ? 8 : 4) * rand() ** 2) : Math.round(P.cells[0] + (P.cells[1] - P.cells[0]) * rand() ** 2.2), cells = [seedCell]
      gOf[seedCell] = id
      for (let q = 0; q < cells.length && cells.length < cap; q++) for (const nb of adj[cells[q]]) {
        if (roomOf[nb] >= 0 || gOf[nb] >= 0 || rock[nb] !== crag || sand[nb] !== sandy || pit[nb] !== pit[seedCell] || sB[nb] !== b || cells.length >= cap) continue
        if (Math.abs(sT[nb] - (t0 + gx * (sx[nb] - x0) + gz * (sz[nb] - z0))) > tol) continue
        gOf[nb] = id; cells.push(nb)
      }
      grown.push({ id, b, x0, z0, t0, gx, gz, gmax, steep, tol, cells })
    }
    // Scraps left between the grown rooms join whichever neighbour's plane passes nearest, if it passes near enough; what still stands alone is a boulder, a step or a pillar.
    for (const G of grown) {
      if (crag || G.cells.length > 2) continue
      for (const s of G.cells) {
        let best = null, bd = 1e9
        for (const nb of adj[s]) {
          if (gOf[nb] < 0) continue
          const H = grown[gOf[nb]]
          if (H === G || H.b !== G.b || H.cells.length <= 2 || pit[H.cells[0]] !== pit[s]) continue
          const d = Math.abs(sT[s] - (H.t0 + H.gx * (sx[s] - H.x0) + H.gz * (sz[s] - H.z0))) / H.tol
          if (d < bd) { bd = d; best = H }
        }
        if (best && bd < 2.4) { best.cells.push(s); gOf[s] = best.id }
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
        gx += m * Math.cos(ang); gz += m * Math.sin(ang)
        const c = capG(gx, gz, gmax); gx *= c; gz *= c
      }
      rB.push(b); rN.push(n); rSand.push(sandy); rA.push(ct + (sandy ? 0 : P.shelf * (rand() * 2 - 1))); rGx.push(gx); rGz.push(gz); rCx.push(cx); rCz.push(cz); rMax.push(gmax); rCoast.push(coast < 220); rNat.push(0); rCrag.push(crag); rTrail.push(0); rW.push(b === SWAMP ? world.waterAt(cx, cz) : 0)
    }
  }
  if (!bare) { grow(0); grow(0, 1) }

  // A min-heap of (key, value) pairs.
  const hk = [], hv = []
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const u = (i - 1) >> 1; if (hk[u] <= k) break; hk[i] = hk[u]; hv[i] = hv[u]; i = u } hk[i] = k; hv[i] = v }
  const pop = () => { const top = hv[0], k = hk.pop(), v = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = k; hv[i] = v } return top }

  // Trails: where rock parts two groups of rooms, a path is searched across the rock cells between them, held to TRAIL.grade and to the land's surface, and its cells become rooms of their own: a ledge cut into the slope. Every group floods the rock at once, over states of (cell, height); a trail is found where one flood meets another group's room or flood.
  let trails = 0, trailCells = 0
  const tracks = [] // x0, z0, x1, z1 per stretch of trail
  if (!bare) {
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
      const grp = Int32Array.from(tuf, (_, r) => (gsz[tfind(r)] < T.group ? -1 : tfind(r)))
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
          if (!P) throw new Error('v14 plan: a trail with no line')
          const id = rB.length, b = sB[cs[i - 1]]
          rB.push(b); rN.push(j - i + 1); rA.push(P.a); rGx.push(P.gx); rGz.push(P.gz); rCx.push(P.cx); rCz.push(P.cz); rMax.push(0.32); rCoast.push(P.coast < 220); rNat.push(0); rCrag.push(0); rTrail.push(1); rW.push(0)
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
  if (bare) for (let b = 0; b < BIOMES.length; b++) {
    const id = rB.length
    let n = 0, cx = 0, cz = 0
    for (let s = 0; s < NS; s++) if (sB[s] === b) { roomOf[s] = id; n++; cx += sx[s]; cz += sz[s] }
    if (!n) continue
    rB.push(b); rN.push(n); rA.push(0); rGx.push(0); rGz.push(0); rCx.push(cx / n); rCz.push(cz / n); rMax.push(0); rCoast.push(true); rNat.push(1); rCrag.push(0); rTrail.push(0); rW.push(0)
  }
  else grow(1)
  const NR = rB.length
  // Horns: a crag room of the snow is no tread but a horn, rising from its border at its own slope (rise over run) to a point or a ridge (field.js). Nothing walks one.
  const rPeak = new Float32Array(NR), rPit = new Uint8Array(NR)
  for (let s = 0; s < NS; s++) if (pit[s]) rPit[roomOf[s]] = 1
  const pitAt = (x, z) => { const r = roomAtPx(x, z); return r >= 0 && rPit[r] === 1 }
  for (let r = 0; r < NR; r++) if (rCrag[r] && rB[r] === SNOW) rPeak[r] = 1.4 + 0.5 * ((hash2(r, 7, S + 96) & 1023) / 1023)

  // Floor detail by biome, laid over a room's plane: hummocks, slickrock, roots, ripples, marsh, drifts. Under it the brush: BRUSH of the land's own bumps, the jitter octaves the carved layers drop (FIT), down to the tile's grain, so a floor rolls as the land did. Swamps hold water and take none.
  const BRUSH = [0.3, 0.18, 0.33, 0.24, 0, 0.27]
  const DETAIL = [
    (x, z) => 0.8 * noise2(x / 23, z / 23, S + 60) + 0.3 * noise2(x / 7.5, z / 7.5, S + 61),
    (x, z) => 0.5 * noise2(x / 31, z / 31, S + 62) + 0.15 * noise2(x / 6, z / 6, S + 63),
    (x, z) => 0.7 * noise2(x / 19, z / 19, S + 64) + 0.22 * noise2(x / 6.5, z / 6.5, S + 65),
    (x, z) => 0.3 * noise2(x / 17, z / 17, S + 67) + 0.06 * noise2(x / 4.5, z / 4.5, S + 66),
    (x, z) => 0.3 * noise2(x / 9, z / 9, S + 69) + 0.2 * noise2(x / 3.6, z / 3.6, S + 70),
    (x, z) => 0.8 * noise2(x / 38, z / 38, S + 71) + 0.55 * noise2(x / 15, z / 15, S + 72) + 0.1 * noise2(x / 6, z / 6, S + 73),
  ].map((f, b) => (bare || !BRUSH[b] ? f : (x, z) => f(x, z) + BRUSH[b] * world.jitter(x, z, tileRes, FIT)))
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
  const measure = (p) => { p.need = 1e9; for (let i = 0; i < p.s.length / 2; i++) { const d = Math.abs(stepAt(p, i)); if (d < p.need) { p.need = d; p.at = i } } }
  const walks = (p) => !rNat[p.a] && !rNat[p.b] && !rPeak[p.a] && !rPeak[p.b]
  // A horn stands only where the walked ground does without it: ground of 20 cells or more that only horns join to the rest keeps the fewest of them as treads, along the shortest chain of borders the solver can level.
  {
    const open = (p) => !rNat[p.a] && !rNat[p.b] && p.need <= 4.5, at = Array.from({ length: NR }, () => []), land = new Int32Array(NR).fill(-1), cells = [], cost = new Float64Array(NR), from = new Int32Array(NR)
    for (const p of pairs) if (!rNat[p.a] && !rNat[p.b]) { measure(p); if (open(p)) { at[p.a].push(p.b); at[p.b].push(p.a) } }
    for (let r0 = 0; r0 < NR; r0++) {
      if (land[r0] >= 0 || rPeak[r0] || rNat[r0]) continue
      const g = [r0], id = cells.length
      let n = 0
      land[r0] = id
      for (let q = 0; q < g.length; q++) { n += rN[g[q]]; for (const v of at[g[q]]) if (land[v] < 0 && !rPeak[v]) { land[v] = id; g.push(v) } }
      cells.push(n)
    }
    const order = cells.map((_, i) => i).sort((u, v) => cells[v] - cells[u]), joined = new Uint8Array(cells.length)
    joined[order[0]] = 1
    for (const id of order) {
      if (joined[id] || cells[id] < 20) continue
      cost.fill(Infinity); hk.length = hv.length = 0
      for (let r = 0; r < NR; r++) if (land[r] === id) { cost[r] = 0; push(0, r) }
      let end = -1
      while (hk.length && end < 0) {
        const k = hk[0], r = pop()
        if (k > cost[r] || k > 6) continue
        for (const v of at[r]) {
          if (land[v] >= 0 && land[v] !== id) { if (joined[land[v]]) { end = r; break } continue }
          if (k + 1 < cost[v]) { cost[v] = k + 1; from[v] = r; push(k + 1, v) }
        }
      }
      if (end < 0) continue
      for (let r = end; cost[r] > 0; r = from[r]) rPeak[r] = 0
      joined[id] = 1
    }
  }
  for (const p of pairs) if (walks(p)) measure(p)

  // Horns: each patch of horn rooms stands as one mountain, climbing from its rim (the higher of its own floor and the floor beside it) at every room's own slope (rPeak) to the ridges where the climbs meet, so no face of it lies flatter than that. hornH: its height per raster cell, with two cells of skirt falling away past the rim; NaN elsewhere. Raised on first use, which must come after the planes are solved.
  let hornH = null
  const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]].map(([i, j]) => [j * GN + i, Math.hypot(i, j) * CR])
  function raiseHorns() {
    hornH = new Float32Array(GN * GN).fill(NaN)
    const pkAt = (c) => (lab[c] < 0 ? 0 : rPeak[roomOf[lab[c]]])
    hk.length = hv.length = 0
    for (let j = 2; j < GN - 2; j++) for (let i = 2; i < GN - 2; i++) {
      const c = j * GN + i, p = pkAt(c)
      if (!p || (pkAt(c - 1) && pkAt(c + 1) && pkAt(c - GN) && pkAt(c + GN))) continue
      const x = -HALF + (i + 0.5) * CR, z = -HALF + (j + 0.5) * CR
      let base = plane(roomOf[lab[c]], x, z)
      for (const nb of [c - 1, c + 1, c - GN, c + GN]) if (lab[nb] >= 0 && !pkAt(nb)) base = Math.max(base, plane(roomOf[lab[nb]], x, z))
      push(base + p * CR * 0.5, c)
    }
    while (hk.length) {
      const h = hk[0], c = pop()
      if (hornH[c] === hornH[c]) continue
      hornH[c] = h
      for (const [dc, l] of STEPS) { const p = pkAt(c + dc); if (p && hornH[c + dc] !== hornH[c + dc]) push(h + p * l, c + dc) }
    }
    for (let pass = 0; pass < 2; pass++) {
      const was = hornH.slice()
      for (let c = GN * 2; c < GN * (GN - 2); c++) {
        if (was[c] === was[c]) continue
        let v = NaN
        for (let q = 0; q < 8; q++) { const nb = c + STEPS[q][0], t = was[nb] - (pkAt(nb) || 1.8) * STEPS[q][1]; if (t === t && !(v >= t)) v = t }
        hornH[c] = v
      }
    }
  }
  /** The horns' height at (x, z); NaN away from them. */
  function hornAt(x, z) {
    if (!hornH) raiseHorns()
    const fx = (x + HALF) / CR - 0.5, fz = (z + HALF) / CR - 0.5, i = Math.floor(fx), j = Math.floor(fz)
    if (i < 0 || j < 0 || i >= GN - 1 || j >= GN - 1) return NaN
    const c = j * GN + i, u = fx - i
    return lerp(lerp(hornH[c], hornH[c + 1], u), lerp(hornH[c + GN], hornH[c + GN + 1], u), fz - j)
  }
  const roomAtPx = (x, z) => { const i = Math.floor((x + HALF) / CR), j = Math.floor((z + HALF) / CR); if (i < 0 || j < 0 || i >= GN || j >= GN) return -1; const s = lab[j * GN + i]; return s < 0 ? -1 : roomOf[s] }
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

  // The start: the lowest forest ground near the first sector's shore that a room stands on.
  let startSite = -1
  for (let pass = 0; pass < 2 && startSite < 0; pass++) for (let i = 0; i < NS; i++) if ((pass || (sB[i] === FOREST && world.sectorAt(sx[i], sz[i]) === 0)) && sS[i] > 27 && sS[i] < 68 && (startSite < 0 || sT[i] < sT[startSite])) startSite = i
  if (startSite < 0) throw new Error('v14 plan: no ground for the start')
  const start = { room: roomOf[startSite], x: sx[startSite], z: sz[startSite] }

  const beach = (v, sh) => { const h = Math.max(1.2 - Math.abs(v - sh), 0) / 1.2; return Math.min(v, sh) - h * h * 0.3 }
  const col = makeColumn(), det = new Float64Array(BIOMES.length), raw = new Float64Array(NEAR), ci = new Int32Array(NEAR)
  /** The plan at (x, z): the n rooms within REACH, nearest first. r their ids (r[0] the room standing here; -1 is the sea), u how far (m) each one's border lies past this point (u[0] = 0), f each one's floor carried here, wet > 0 in a swamp channel. Fills and returns out (or a shared object). */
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
        cf[i] = here + (rSand[r] ? over : 0) + (bare ? 0 : det[b])
      } else cf[i] = plane(r, x, z) + det[b]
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
    // A floor is crowned: within CROWN of a ledge it falls toward the lower room and climbs toward the higher (a horn counts as higher), as steeply as its plane's tilt that way leaves under TILT, so it lies in the hillside and not on a shelf cut from it. Not a swamp's, which holds water, nor sand.
    for (let i = 0; i < n && n > 1; i++) {
      const r = cr[i]
      if (rB[r] === SWAMP || rSand[r] || rPeak[r] || rNat[r]) continue
      let up = 0, down = 0
      for (let j = 0; j < n; j++) {
        const w = cd[j] - cd[i]
        if (j === i || w >= CROWN) continue
        const d = raw[j] - raw[i] + (rPeak[cr[j]] ? 4 : 0), g = smoothstep(1.3, 2.6, Math.abs(d))
        if (g <= 0) continue
        const ex = sx[ci[j]] - sx[ci[i]], ez = sz[ci[j]] - sz[ci[i]], l = Math.hypot(ex, ez), along = (rGx[r] * ex + rGz[r] * ez) / l
        const c = clamp(Math.sqrt(Math.max(0, TILT * TILT - (rGx[r] ** 2 + rGz[r] ** 2 - along * along))) - Math.sign(d) * along, 0, TILT)
        const a = g * Math.min((c * CROWN) / 2, 0.15 * Math.abs(d)) * (1 - Math.max(w, 0) / CROWN) ** 2
        if (d > 0) up = Math.max(up, a); else down = Math.max(down, a)
      }
      cf[i] += up - down
    }
    for (let i = 0; i < n; i++) if (rCoast[cr[i]]) { if (cap !== cap) cap = world.shore(x, z, LAND); cf[i] = beach(cf[i], cap) }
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
    return out
  }
  /** The plan's floor at (x, z): its room's plane with detail, channel and shore. */
  const floorAt = (x, z) => column(x, z).f[0]

  /** The plan object, around whatever the layers past the rooms built. */
  function finish(more) {
    const SR = CR * 2, SN = Math.floor(GN / 2), sunH = new Float32Array(SN * SN)
    for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
      let h = 0
      for (let q = 0; q < 4; q++) { const c = lab[(j * 2 + (q >> 1)) * GN + i * 2 + (q & 1)]; if (c < 0) continue; const r = roomOf[c], x = -HALF + (i + 0.5) * SR, z = -HALF + (j + 0.5) * SR, p = rNat[r] || rSand[r] ? sT[c] : plane(r, x, z); h = Math.max(h, rCoast[r] ? Math.min(p, world.shore(x, z, LAND)) : p) }
      sunH[j * SN + i] = h
    }
    /** The floor height that can shade (x, z), from a coarse map. */
    const shadeAt = (x, z) => { const i = Math.floor((x + HALF) / SR), j = Math.floor((z + HALF) / SR); return i < 0 || j < 0 || i >= SN || j >= SN ? 0 : sunH[j * SN + i] }
    const kinds = { log: 0, plank: 0, rope: 0, arch: 0, bar: 0 }
    const stats = { sites: NS, rooms: NR, trails, trailCells, crags: 0, ladders: 0, tunnels: 0, kinds }
    const rooms = { n: NR, biome: rB, cells: rN, a: rA, gx: rGx, gz: rGz, cx: rCx, cz: rCz, rock: rNat, sand: rSand, crag: rCrag, peak: rPeak, pit: rPit, trail: rTrail, water: rW, home: more.home ?? new Uint8Array(NR) }
    return { seed, layer, S, world, grain, rooms, pairs, links: [], bridges: [], arches: [], tunnels: [], ladders: [], necks: [], plains: [], boxes: [], isles: [], lost: [], slides, slipAt, pitAt, wind: [windX, windZ], tracks, stats, start, sig: NS * 31 + NR, column, floorAt, hornAt, shadeAt, plane, owner, raster: { n: GN, res: CR, lab, roomOf }, sites: { x: sx, z: sz, T: sT, biome: sB }, sculpted, pathEdge: sc ? sc.pathEdge : () => Infinity, cliffAt: sc ? sc.cliffAt : () => 0, ...more }
  }
  if (bare) return finish({})

  // Solve: each link wants its two planes level at its point. Planes shift and tilt (never past their steepest), big rooms least, the swamp hardly at all, the sand (which has none) never; a weak pull home keeps the land's shape until the last sweeps close the gates.
  const a0 = rA.slice(), gx0 = rGx.slice(), gz0 = rGz.slice()
  const inv = rN.map((n, r) => (rSand[r] ? 0 : 1 / (n * (rB[r] === SWAMP ? 40 : 1)))), rad2 = rN.map((n) => n * 22 + 20)
  for (let it = 0; it < 150; it++) {
    for (const L of links) {
      const A = L.a, Bq = L.b, dax = L.ax - rCx[A], daz = L.az - rCz[A], dbx = L.bx - rCx[Bq], dbz = L.bz - rCz[Bq]
      const wa = inv[A], wb = inv[Bq]
      if (!wa && !wb) continue
      const d = floorR(Bq, L.bx, L.bz) - floorR(A, L.ax, L.az) + L.off, k = d / (wa * (1 + (dax * dax + daz * daz) / rad2[A]) + wb * (1 + (dbx * dbx + dbz * dbz) / rad2[Bq]))
      rA[A] += k * wa; rGx[A] += (k * wa * dax) / rad2[A]; rGz[A] += (k * wa * daz) / rad2[A]
      rA[Bq] -= k * wb; rGx[Bq] -= (k * wb * dbx) / rad2[Bq]; rGz[Bq] -= (k * wb * dbz) / rad2[Bq]
      let c = capG(rGx[A], rGz[A], rMax[A]); rGx[A] *= c; rGz[A] *= c
      c = capG(rGx[Bq], rGz[Bq], rMax[Bq]); rGx[Bq] *= c; rGz[Bq] *= c
    }
    if (it < 60) for (let r = 0; r < NR; r++) { rA[r] += (a0[r] - rA[r]) * 0.02; rGx[r] += (gx0[r] - rGx[r]) * 0.02; rGz[r] += (gz0[r] - rGz[r]) * 0.02 }
  }
  // The planes are final from here. The walk: a border is open where its step is within STEP, or where a linked channel is crossed. nbr holds each room's open neighbours as (room, metres) pairs.
  const startRoom = roomOf[startSite]
  const nbr = Array.from({ length: NR }, () => []), cdist = (a, b) => Math.hypot(rCx[a] - rCx[b], rCz[a] - rCz[b])
  /** Ground (m2) by union root. */
  const ar = Float64Array.from(rN, (n, r) => (n * CELL) / BIOMES[rB[r]].keep)
  const join = (a, b, w) => { nbr[a].push(b, w); nbr[b].push(a, w); const fa = find(a), fb = find(b); if (fa !== fb) { const m2 = ar[fa] + ar[fb]; union(a, b); ar[find(a)] = m2 } }
  uf.forEach((_, i) => { uf[i] = i }); size.set(rN)
  let unclosed = 0
  for (const p of pairs) {
    if (!walks(p)) continue
    measure(p)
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
      // No ladder stands in water, and every one has open floor at its foot's height 3.5 m out from it.
      if (rW[lo] && y0 < rW[lo]) continue
      column(x - nx * 3.5, z - nz * 3.5, C2)
      if (C2.r[0] !== lo || Math.abs(C2.f[0] - y0) > 0.8 || (C2.n > 1 && C2.u[1] < 2)) continue
      column(x - nx * 0.7, z - nz * 0.7, C2)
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
    if (Math.abs(stepAt(p, i)) < 5.5) continue
    const [hiR, loR, nx, nz] = side(p, i)
    if (rB[loR] === SWAMP) continue
    const x0 = p.s[i * 2], z0 = p.s[i * 2 + 1], h0 = floorR(loR, x0, z0), mt = [], mf = []
    for (let t = 3; t <= 54; t += 3) {
      const x = x0 + nx * t, z = z0 + nz * t, r = roomAtPx(x, z)
      if (r < 0) break
      const f = floorR(r, x, z)
      if (mt.length && r !== loR && r !== hiR && rB[r] !== SWAMP && t >= 6 && Math.abs(f - h0) <= 0.18 * t + 1) {
        let roofed = true
        for (let m = 0; m < mt.length && roofed; m++) roofed = mf[m] >= h0 + ((f - h0) * mt[m]) / t + 5.2
        if (roofed) {
          const key = Math.min(loR, r) * NR + Math.max(loR, r), old = tunAt.get(key)
          if (!old || old.t > t) tunAt.set(key, { a: loR, b: r, x0, z0, nx, nz, t, used: false })
          break
        }
      }
      if (f < h0 + 5) break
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
      if (t.roof[i] < 4.7) return false
      for (const s of [-1, 1]) if (floorAt(cx - nz * s * (O[2] + 2.5), cz + nx * s * (O[2] + 2.5)) - fl < 3.6) return false
    }
    t.roof[0] = t.roof[1] = t.roof[2]; t.roof[12] = t.roof[11] = t.roof[10]
    const box = mkBox(ax, az, bx, bz, t.amp + 6, t.end + 1, Math.min(ay, by) - 1, Math.max(ay, by) + 8)
    box.rock = 1
    if (clash(box)) return false
    t.box = box
    return true
  }
  const takeTunnel = (t) => { t.used = true; tunnels.push(t); boxes.push(t.box); join(t.a, t.b, cdist(t.a, t.b)) }

  const standsOn = (x, z, y, tol) => { column(x, z, C2); return C2.r[0] >= 0 && !rPeak[C2.r[0]] && Math.abs(C2.f[0] - y) <= tol }
  /** How far a horn may stand over the floor of column C's room i within 3 m of (x, z) (0 for any other room). */
  const horn = (C, i, x, z) => { const s = C.r[i] < 0 ? 0 : rPeak[C.r[i]]; return s ? Math.max(0, hornAt(x, z) - C.f[i] || 0) + 3 * s : 0 }
  /** The ground's height at (x, z): the floor, or the horn that stands on it. */
  const groundAt = (x, z) => { const f = floorAt(x, z); return rPeak[col.r[0]] ? Math.max(f, hornAt(x, z) || f) : f }
  /** A deck's end at (x, y, z), with (ux, uz) pointing off the deck, feeds onto ground a walker can use: straight ahead and to either hand. */
  const apron = (x, z, y, ux, uz) => standsOn(x + ux * 1.6, z + uz * 1.6, y, 0.9) && standsOn(x + ux * 3.2, z + uz * 3.2, y, 1.5) && standsOn(x + ux * 1.6 - uz * 1.1, z + uz * 1.6 + ux * 1.1, y, 1) && standsOn(x + ux * 1.6 + uz * 1.1, z + uz * 1.6 - ux * 1.1, y, 1)

  // Swamp crossings: every linked channel is crossed by something seen. A plank walk or a fallen log from bank to bank, wherever along the border both banks stand clear of the water and take one (its deck then lies 0.3 to 0.85 m over the water); over a river or a wide channel with no such banks, a plank walk between two hummocks raised in the shallows; else a bar of mud at the link.
  const bridges = [], arches = [], kinds = { log: 0, plank: 0, rope: 0, arch: 0, bar: 0 }
  for (const p of pairs) {
    if (!p.channel || !p.link) continue
    const h = hash2(p.a, p.b, S + 84), pick = (h & 255) / 255, WL = rW[p.a], ns = p.s.length / 2
    // Where the land falls to the sea the channel has died out, and the border is walked dry.
    column(p.s[p.at * 2], p.s[p.at * 2 + 1], C2)
    if (C2.wet < 0.3) continue
    const across = (i) => { const nx = sx[p.cb[i]] - sx[p.ca[i]], nz = sz[p.cb[i]] - sz[p.ca[i]], l = Math.hypot(nx, nz); return [nx / l, nz / l] }
    let made = false
    for (let q = 0; q < 2 * ns && !made && (p.river || pick >= 0.2); q++) {
      const i = p.at + (q & 1 ? -1 : 1) * ((q + 1) >> 1)
      if (i < 0 || i >= ns) continue
      const x = p.s[i * 2], z = p.s[i * 2 + 1], [nx, nz] = across(i)
      const bank = (dir) => { for (let t = 0.75; t <= 14; t += 0.75) { column(x + dir * nx * t, z + dir * nz * t, C2); if (C2.f[0] >= WL + 0.1 && C2.r[0] === (dir < 0 ? p.a : p.b)) return [x + dir * nx * (t + 0.6), clamp(C2.f[0], WL + 0.3, WL + 0.85), z + dir * nz * (t + 0.6)] } return null }
      const A = bank(-1), B = A && bank(1), len = B ? Math.hypot(B[0] - A[0], B[2] - A[2]) : 0
      if (!B || len < 3.5 || len > 26 || !apron(A[0], A[2], A[1], -nx, -nz) || !apron(B[0], B[2], B[1], nx, nz)) continue
      const kind = len <= 11 && pick < 0.6 ? 'log' : 'plank', w = kind === 'log' ? 1.1 + 0.5 * (((h >>> 8) & 255) / 255) : 1.6 + 0.5 * (((h >>> 8) & 255) / 255)
      const box = mkBox(A[0], A[2], B[0], B[2], w / 2 + 1, 3.2, Math.min(A[1], B[1]) - 1, Math.max(A[1], B[1]) + 2.5)
      if (clash(box)) continue
      boxes.push(box); bridges.push({ kind, ax: A[0], ay: A[1], az: A[2], bx: B[0], by: B[1], bz: B[2], w, ra: p.a, rb: p.b, low: true, water: WL, river: p.river, box }); kinds[kind]++; made = true
      p.at = i; p.link.ax = p.link.bx = x; p.link.az = p.link.bz = z
    }
    for (let q = 0; q < 2 * ns && !made && (p.river || (p.w > 5.5 && pick >= 0.45)); q++) {
      const i = p.at + (q & 1 ? -1 : 1) * ((q + 1) >> 1)
      if (i < 0 || i >= ns) continue
      const x = p.s[i * 2], z = p.s[i * 2 + 1], [nx, nz] = across(i)
      // Each hummock stands in the first shallows past the deep: in its own room, or over a river in any swamp room on that bank.
      const mine = (r, own) => r === own || (p.river && r >= 0 && rB[r] === SWAMP && riverSide(rCx[r], rCz[r]) === riverSide(rCx[own], rCz[own]))
      const shallow = (dir) => { for (let t = 1.5, far = p.river ? 22 : 13; t <= far; t += 0.75) { column(x + dir * nx * t, z + dir * nz * t, C2); if (C2.f[0] >= WL - 0.8 && mine(C2.r[0], dir < 0 ? p.a : p.b)) return t + 1.3 } return 0 }
      const ta = shallow(-1), tb = ta && shallow(1)
      if (!tb || ta + tb < 5) continue
      const A = [x - nx * ta, WL + 0.4, z - nz * ta], B = [x + nx * tb, WL + 0.4, z + nz * tb], w = 1.6 + 0.5 * (((h >>> 8) & 255) / 255)
      const box = mkBox(A[0], A[2], B[0], B[2], w / 2 + 1, 3.2, WL - 0.6, WL + 2.9)
      if (clash(box)) continue
      p.pads = [A[0], A[2], B[0], B[2]]
      if (!apron(A[0], A[2], A[1], -nx, -nz) || !apron(B[0], B[2], B[1], nx, nz)) { p.pads = null; continue }
      boxes.push(box); bridges.push({ kind: 'plank', ax: A[0], ay: A[1], az: A[2], bx: B[0], by: B[1], bz: B[2], w, ra: p.a, rb: p.b, low: true, water: WL, river: p.river, box }); kinds.plank++; made = true
      p.at = i; p.link.ax = p.link.bx = x; p.link.az = p.link.bz = z
    }
    if (!made) { const i = p.at, [nx, nz] = across(i); p.ford = [p.s[i * 2], p.s[i * 2 + 1], 2.2 + 2.6 * (((h >>> 16) & 255) / 255), nx, nz]; kinds.bar++ }
  }

  // Spans: from the rim of a ledge, out over the low ground (straight, and to either hand) to another room standing at about the same height, the further off the more it may differ. A pair of rooms keeps its few shortest lines, since the ground refuses most.
  const spanAt = new Map()
  for (const p of pairs) for (let i = 0; i < p.s.length / 2; i++) {
    if (Math.abs(stepAt(p, i)) < 4) continue
    const [hiR, loR, ux, uz] = side(p, i)
    if (rPeak[hiR]) continue
    const x0 = p.s[i * 2], z0 = p.s[i * 2 + 1], h0 = floorR(hiR, x0, z0)
    for (const [c, sn] of [[1, 0], [0.92, 0.39], [0.92, -0.39]]) {
      const nx = -ux * c + uz * sn, nz = -uz * c - ux * sn
      for (let t = 4, icy = false; t <= SPAN.reach; t += 2) {
        const x = x0 + nx * t, z = z0 + nz * t, r = roomAtPx(x, z)
        if (r < 0 || r === hiR) break
        if (rPit[r]) icy = true
        const f = rPeak[r] ? Math.max(floorR(r, x, z), hornAt(x, z) || 0) + 4 : floorR(r, x, z)
        if (f < h0 - Math.min(4, 0.6 * t)) continue
        if (r !== loR && !rPeak[r] && Math.abs(f - h0) <= 2 + 0.07 * t) {
          const key = Math.min(hiR, r) * NR + Math.max(hiR, r), list = spanAt.get(key) ?? spanAt.set(key, []).get(key)
          list.push({ a: hiR, b: r, x0, z0, nx, nz, t, icy })
        }
        break
      }
    }
  }
  /** Fit a span to the ground: its ends just inside the two rims, air under it even hung as slack as a rope goes, no taller ground within SIDE of its line (a wall beside a deck stands out over it), an apron at each end. Sets its geometry; false if the ground does not hold it. */
  function fitSpan(sp) {
    const { x0, z0, nx, nz } = sp, ea = rim(x0 - nx * 4, z0 - nz * 4, x0 + nx * 4, z0 + nz * 4, sp.a), eb = ea === null ? null : rim(x0 + nx * (sp.t + 1), z0 + nz * (sp.t + 1), x0 + nx * (sp.t - 3), z0 + nz * (sp.t - 3), sp.b)
    if (eb === null) return false
    const ta = 8 * ea - 4 - 1.3, tb = sp.t + 1 - 4 * eb + 1.3, len = tb - ta, ax = x0 + nx * ta, az = z0 + nz * ta, bx = x0 + nx * tb, bz = z0 + nz * tb
    if (len < 4.5 || len > SPAN.reach + 6) return false
    column(ax, az, C2)
    if (C2.r[0] !== sp.a) return false
    const ay = C2.f[0]
    column(bx, bz, C2)
    if (C2.r[0] !== sp.b) return false
    const by = C2.f[0]
    if (Math.abs(by - ay) > 0.25 * len) return false
    const deep = clamp(len / 12, 0.8, 1.6)
    for (const [q, air] of [[0.15, 1.5], [0.3, 3.5], [0.5, 5], [0.7, 3.5], [0.85, 1.5]]) if (lerp(ay, by, q) - SAG[1] * len * 4 * q * (1 - q) - groundAt(lerp(ax, bx, q), lerp(az, bz, q)) < air * deep) return false
    for (let q = 0; q <= len; q += 1.5) { column(ax + nx * q, az + nz * q, C2); for (let i = 0; i < C2.n; i++) { const h = horn(C2, i, ax + nx * q, az + nz * q); if (C2.u[i] < SIDE && C2.f[i] + h > lerp(ay, by, q / len) + (h ? -1.5 - SAG[1] * len : 2.5)) return false } }
    if (!apron(ax, az, ay, -nx, -nz) || !apron(bx, bz, by, nx, nz)) return false
    Object.assign(sp, { ax, ay, az, bx, by, bz, len, clear: lerp(ay, by, 0.5) - floorAt(lerp(ax, bx, 0.5), lerp(az, bz, 0.5)) })
    return true
  }

  // The link pass (14-terrain-v9.md, Links). Every ladder, tunnel and span the ground might take is priced; the cheapest that join two lands are built first, and a small land is joined only by a link it is worth.
  const cand = []
  for (const p of pairs) if (!p.open && !p.channel && walks(p) && p.need <= LADDER) cand.push({ cost: COST.ladder(Math.max(p.need, STEP)), p })
  for (const t of tunAt.values()) if (walks(t)) cand.push({ cost: COST.tunnel(t.t), t })
  for (const list of spanAt.values()) for (const sp of list.sort((u, v) => u.t - v.t).slice(0, 8)) cand.push({ cost: sp.t <= 10 ? COST.plank(sp.t) : COST.rope(sp.t), sp })
  cand.sort((u, v) => u.cost - v.cost)
  /** Fit a span candidate and settle what it is built as (planks or a fallen log over a short gap, a rock arch, else a rope bridge) and its cost; false if the ground refuses it. */
  const spanFit = (c) => {
    const sp = c.sp
    if (sp.kind) return true
    if (!fitSpan(sp)) { c.dead = true; return false }
    const h = hash2(sp.a, sp.b, S + 95), pick = (h & 255) / 255, bA = rB[sp.a], wet = bA === SWAMP || rB[sp.b] === SWAMP, dry = bA === DESERT || bA === CANYON
    const level = Math.abs(sp.by - sp.ay) <= 0.12 * sp.len
    sp.kind = level && sp.len <= 13 && bA !== DESERT && pick < 0.3 ? 'log' : level && sp.len <= 12 ? 'plank' : !wet && sp.len >= 9 && sp.len <= 32 && sp.clear >= 6 && pick > (dry ? 0.7 : 0.88) ? 'arch' : 'rope'
    c.cost = COST[sp.kind](sp.len)
    return true
  }
  /** Build candidate c if the ground takes it and it costs at most `most`; true if built. L: its ladder, if already placed. */
  const build = (c, most, L) => {
    if (c.dead || c.built) return false
    if (c.t) {
      if (!fitTunnel(c.t)) { c.dead = true; return false }
      takeTunnel(c.t)
    } else if (c.sp) {
      const sp = c.sp
      if (!spanFit(c) || c.cost > most) return false
      const h = hash2(sp.a, sp.b, S + 95), wide = ((h >>> 8) & 255) / 255, kind = sp.kind
      const w = kind === 'log' ? 1.1 + 0.5 * wide : kind === 'arch' ? 1.5 + 1.5 * wide : kind === 'plank' ? 1.3 + 0.4 * wide : 1.5
      const box = mkBox(sp.ax, sp.az, sp.bx, sp.bz, kind === 'arch' ? w * 1.6 + 1.2 : w / 2 + 1, 3.4, Math.min(sp.ay, sp.by) - 1 - (kind === 'rope' ? SAG[1] * sp.len : 0), Math.max(sp.ay, sp.by) + 2.5)
      if (kind === 'arch') box.rock = 2
      if (clash(box)) { c.dead = true; return false }
      const b = { kind, ax: sp.ax, ay: sp.ay, az: sp.az, bx: sp.bx, by: sp.by, bz: sp.bz, w, ra: sp.a, rb: sp.b, low: false, sag: kind === 'rope' ? sp.len * lerp(SAG[0], SAG[1], ((h >>> 16) & 255) / 255) : 0 }
      if (kind === 'arch') { b.rise = clamp(0.42 * sp.len, 3, sp.clear - 1.5); arches.push(b) } else bridges.push(b)
      boxes.push(box); kinds[kind]++
      join(sp.a, sp.b, sp.len + 10)
    } else {
      const p = c.p
      if (L === undefined) L = ladderAt(p, LADDER)
      if (!L) { c.dead = true; return false }
      if (!L.free && COST.ladder(L.h) > most) return false
      p.open = true; p.via = L.free ? 'step' : 'ladder'
      if (L.free) join(p.a, p.b, cdist(p.a, p.b))
      else { ladders.push(L); boxes.push(L.box); join(p.a, p.b, cdist(p.a, p.b) + 20 + 2 * L.h) }
    }
    return (c.built = true)
  }
  const worth = (m2) => (m2 >= ISLE ? Infinity : (WORTH * m2) / ISLE)
  for (let pass = 0, made = 1; pass < 4 && made; pass++) {
    made = 0
    for (const c of cand) {
      const o = c.p ?? c.t ?? c.sp, fa = find(o.a), fb = find(o.b)
      if (fa === fb) continue
      const most = worth(Math.min(ar[fa], ar[fb]))
      if (c.cost <= most && build(c, most)) made++
    }
  }
  // More than ISLE of ground that nothing joined takes the shortest ladder that does, however tall.
  {
    const tall = []
    for (const p of pairs) if (!p.open && !p.channel && walks(p) && p.need > LADDER - 2 && p.need <= LAST && find(p.a) !== find(p.b)) tall.push({ cost: p.need, p })
    tall.sort((u, v) => u.cost - v.cost)
    for (const c of tall) { const fa = find(c.p.a), fb = find(c.p.b); if (fa !== fb && Math.min(ar[fa], ar[fb]) >= ISLE) build(c, Infinity, ladderAt(c.p, LAST)) }
  }
  // More than ISLE still cut off is joined through its neighbours: the cheapest chain of links to the start's land, whatever small lands it crosses.
  {
    const hops = cand.filter((c) => !c.p)
    for (const p of pairs) if (!p.open && !p.channel && walks(p) && p.need <= LAST) hops.push({ cost: COST.ladder(Math.max(p.need, STEP)), p })
    const stuck = new Set()
    for (let tries = 0; tries < 80; tries++) {
      const main = find(startRoom)
      let from = -1
      for (let r = 0; r < NR && from < 0; r++) { const fr = find(r); if (fr !== main && ar[fr] > ISLE && !stuck.has(fr)) from = fr }
      if (from < 0) break
      const at = new Map()
      for (const c of hops) {
        if (c.dead || c.built) continue
        const o = c.p ?? c.t ?? c.sp, fa = find(o.a), fb = find(o.b)
        if (fa === fb) continue
        for (const [u, v] of [[fa, fb], [fb, fa]]) { if (!at.has(u)) at.set(u, []); at.get(u).push(v, c) }
      }
      const best = new Map([[from, 0]]), via = new Map(), open = [from], done = new Set()
      while (open.length) {
        let k = 0
        for (let q = 1; q < open.length; q++) if (best.get(open[q]) < best.get(open[k])) k = q
        const u = open.splice(k, 1)[0], L = at.get(u) ?? []
        if (u === main) break
        done.add(u)
        for (let q = 0; q < L.length; q += 2) { const v = L[q], d = best.get(u) + L[q + 1].cost; if (!done.has(v) && d < (best.get(v) ?? Infinity)) { if (!best.has(v)) open.push(v); best.set(v, d); via.set(v, [u, L[q + 1]]) } }
      }
      if (!via.has(main)) { stuck.add(from); continue }
      for (let u = main; u !== from; u = via.get(u)[0]) { const c = via.get(u)[1]; if (!build(c, Infinity, c.p ? ladderAt(c.p, LAST) : undefined)) { c.dead = true; break } }
    }
  }
  // What nothing reached stands as it is: up to ISLE is an isle of its own (most are treads on a crag), and more than that is lost.
  const startRoot = find(startRoom), groups = new Map()
  for (let r = 0; r < NR; r++) { const f = find(r); if (f === startRoot || rPeak[r]) continue; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(r) }
  /** Ground left cut off, as { x, z, m2, biome, rooms }: isles of at most ISLE, and lost ground of more. */
  const isles = [], lost = []
  let shortcuts = 0
  for (const [root, g] of groups) {
    const big = g.reduce((u, r) => (rN[r] > rN[u] ? r : u))
    ;(ar[root] <= ISLE ? isles : lost).push({ x: rCx[big], z: rCz[big], m2: Math.round(ar[root]), biome: rB[big], rooms: g.length })
  }
  const home = new Uint8Array(NR)
  for (let r = 0; r < NR; r++) home[r] = find(r) === startRoot ? 1 : 0

  // Walking distance over the open graph, by Dijkstra out to a limit. segRooms and segCells tally what lies within CROSS.seg of the source.
  const dist = new Float64Array(NR).fill(Infinity)
  let segRooms = 0, segCells = 0
  /** The walk from src to dst on foot if under limit, else Infinity. */
  function walk(src, dst, limit) {
    const seen = [src], far = Math.max(limit, CROSS.seg)
    let hit = Infinity
    hk.length = hv.length = 0; segRooms = segCells = 0
    dist[src] = 0; push(0, src)
    while (hk.length) {
      const k = hk[0], r = pop()
      if (k > dist[r]) continue
      if (k > far) break
      if (r === dst && k < limit) { hit = k; break }
      if (k <= CROSS.seg) { segRooms++; segCells += rN[r] }
      const e = nbr[r]
      for (let i = 0; i < e.length; i += 2) { const d = k + e[i + 1]; if (d < dist[e[i]]) { if (dist[e[i]] === Infinity) seen.push(e[i]); dist[e[i]] = d; push(d, e[i]) } }
    }
    for (const r of seen) dist[r] = Infinity
    return hit
  }
  const within = (src, dst, limit) => walk(src, dst, limit) < Infinity
  const segment = () => segRooms >= CROSS.rooms && segCells >= CROSS.cells

  // Shortcuts: a further link is built only between two stretches of path that are each worth reaching and a long walk apart for what it costs. Bridges come first, the one that saves the most walk for its cost before the rest; then tunnels and ladders, cheapest first. Each one taken shortens the walk for the next, so they do not bunch.
  const mids = [], joining = ladders.length, gain = []
  for (const c of cand) if (c.sp && !c.dead && !c.built && home[c.sp.a] && home[c.sp.b] && spanFit(c)) gain.push([c, Math.min(walk(c.sp.a, c.sp.b, SPAN.most), SPAN.most) / c.cost])
  gain.sort((u, v) => v[1] - u[1])
  for (const c of [...gain.map((g) => g[0]), ...cand.filter((c) => !c.sp)]) {
    const o = c.p ?? c.t ?? c.sp
    if (c.dead || c.built || !home[o.a] || !home[o.b]) continue
    const far = c.sp ? o.len + 10 + (o.icy ? PIT.walk : Math.max(SPAN.detour * c.cost, SPAN.far)) : Math.max(CROSS.detour * c.cost, CROSS.far) * (c.p ? CROSS.rungs : 1), gap = c.sp ? SPAN.gap : CROSS.gap
    if (within(o.a, o.b, far) || !segment()) continue
    if (within(o.b, -1, 0) || !segment()) continue
    if (c.t && !fitTunnel(c.t)) { c.dead = true; continue }
    const L = c.p ? ladderAt(c.p, LADDER) : null
    if (c.p && (!L || L.free || COST.ladder(L.h) > c.cost * 1.3 + 1)) continue
    const mx = L ? L.x : (o.ax + o.bx) / 2, mz = L ? L.z : (o.az + o.bz) / 2
    if (mids.some((m) => Math.abs(m[0] - mx) < gap && Math.abs(m[1] - mz) < gap && Math.hypot(m[0] - mx, m[1] - mz) < gap)) continue
    if (build(c, Infinity, L)) { mids.push([mx, mz]); shortcuts++ }
  }

  // Tallies. cells counts ground that can be stood on; ledges are counted by border sample between such rooms, in the classes a walker meets.
  const stats = { sites: NS, rooms: NR, gates, loops, wades, unclosed, links: links.length, trails, trailCells, crags: 0, cragCells: 0, peaks: 0, isles: isles.length, isleM2: isles.reduce((m, I) => m + I.m2, 0), shortcuts, cells: 0, homeCells: 0, lost: lost.length, lostM2: lost.reduce((m, I) => m + I.m2, 0), ladders: ladders.length, joining, tallest: 0, laddersOver: 0, tunnels: tunnels.length, kinds, biggest: 0, ledges: { level: 0, climb: 0, drop: 0, hurt: 0, deadly: 0, water: 0 }, byBiome: BIOMES.map((B) => ({ name: B.name, rooms: 0, cells: 0, homeCells: 0, cragCells: 0 })) }
  for (let r = 0; r < NR; r++) {
    const B = stats.byBiome[rB[r]]
    B.rooms++
    if (rPeak[r]) { stats.peaks++; continue }
    if (rCrag[r]) { stats.crags++; stats.cragCells += rN[r]; B.cragCells += rN[r] }
    stats.cells += rN[r]; B.cells += rN[r]; stats.biggest = Math.max(stats.biggest, rN[r])
    if (home[r]) { stats.homeCells += rN[r]; B.homeCells += rN[r] }
  }
  for (const L of ladders) { stats.tallest = Math.max(stats.tallest, L.h); if (L.h > 5) stats.laddersOver++ }
  for (const p of pairs) {
    if (!walks(p)) continue
    for (let i = 0; i < p.s.length / 2; i++) {
      const d = Math.abs(stepAt(p, i)), L = stats.ledges
      if (p.channel) L.water++; else if (d <= 0.5) L.level++; else if (d <= STEP) L.climb++; else if (d <= DROP) L.drop++; else if (d < 5) L.hurt++; else L.deadly++
    }
  }

  let sig = NS * 31 + NR + ladders.length * 7 + tunnels.length * 13 + bridges.length * 17 + arches.length * 19
  for (let r = 0; r < NR; r += 7) sig = (Math.imul(sig, 31) + Math.round(rA[r] * 100)) | 0
  return finish({ pairs, links, bridges, arches, tunnels, ladders, boxes, stats, sig, home, isles, lost })
}
