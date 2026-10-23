// The overworld's human towns (DESIGN.md §32): where they stand and how each is laid out. Three-free, and a pure function of the heightmap, the authored layers and the seed, so every netplay client builds the same towns and the node gate can hold them to their rules.
//
// Everything on the ground is a generated road (doc.js isGenerated): the clearing is concentric rings and each door has a winding path. The towns are sited first, the roads (roads.js) routed to their clearings' edges, and each town then laid out round the roads that reach it, which are its streets. The road machinery then flattens, paints and keeps the scatters off all of it with no town-specific code. Buildings stand on the unflattened ground: the plan's floor goes at the highest corner and its plinth down past the lowest.
import { planBuilding, KINDS } from '../../buildings/plan.js'
import { mulberry32, smoothstep } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'
import { WORLD_HALF } from '../config.js'
import { TRADES, fieldOutline, fieldRows, castFolk } from './trades.js'
import { lakeLevelOf } from './water-bodies.js'
import { ROLE_OF_TRADE, KEEPER_BODY, SPREAD_ROLES, TRADE_OF_ROLE, rolesOf } from '../shops/roles.js'

export const TOWN = {
  // About one town per `tile`, the best-scoring site in each, then the best remaining below the snow up to `target`. A site above the snow is kept with chance `snowKeep`. On the island (`island`) each biome takes `perBiome` [least, most] towns instead, `inland` biomes are exempt from `coastMax`, a biome short of its least at the first of the `flatMax` caps takes rougher sites under the next, its flat ground being too scarce at the v2 cap, and a town of `hamlet` buildings stands where TOWN.count[0] will not fit. Score: water within `water` metres (times `waterWeight`: flat sites by water are rare on this map), a cliff (ground ramping through the `cliff.slope` range) within `cliff.r`, a sunk valley, less unevenness.
  site: { grid: 40, slope: 0.2, flatR: 50, flatMax: 12, valleyR: 400, disc: 45, spacing: 512, tile: 1000, target: 64, snowKeep: 0.35, edge: 300, keepClear: 150, water: [30, 60, 100, 150, 220], waterWeight: 1.5, cliff: { r: [60, 120, 180], slope: [1.2, 2.4] }, coastMax: 1000, island: { perBiome: [2, 3], inland: ['snow'], flatMax: [18, 24, 30], hamlet: 5 } },
  // The import mirror-extends the source past |z| = 3492 (config.js), so towns keep to the real map.
  realZ: 3492,
  count: [8, 25],
  clearing: { r: 5, rings: [1.5, 4], width: 3 },
  // The roads leave a town from at most `ports` cells about `port` m from its centre (roads.js ports), so the clearing's edge keeps room for the smithy. Any road within `reach` m is a street its buildings keep clear of and its door paths may end on; a street from one of its ports is kept as `t.roads` to `past` m beyond its last building, in points about `step` m apart.
  road: { width: 2, step: 12, port: 24, ports: 3, reach: 170, past: 12 },
  // `waves`: the meander's sines as [shortest, longest wavelength, amplitude per wavelength squared, amplitude cap]; the square keeps every bend's radius over about 1 / (4 pi^2 k).
  // A building's rank is its radius plus `cost` per metre of door path, so a door near an existing path beats one nearer the centre with a long walk to it.
  path: { width: 0.8, max: 24, step: 2, cost: 1.5, waves: [[8, 16, 0.002, 0.5], [18, 36, 0.002, 1.8]] },
  // Metres between building footprints: base plus per-metre growth past the clearing edge, so the centre packs and the outskirts spread.
  gap: [1.2, 0.08],
  // Metres of fall across a footprint: the plinth takes up to this plus the ground's detail.
  footRange: 2,
  // The most treads a door's steps may take down to the ground, each TREAD deep and RISER high (parts.js steps); the plan's box reserves room for them.
  stepsMax: 4,
  tries: 90,
  // Hitching rails, `count` a town: along a house front beside its door, `out` m past its box, the first tether `first` m to one side of the door and the rest `spacing` apart. A strider's origin stands `stand` m past the rail facing it, its rump `rump` m further and its flank `half` m to each side. The ground under one may fall `rise` m.
  posts: { count: 3, tethers: 3, out: 1.2, first: 3.0, spacing: 3.1, stand: 1.5, rump: 1.8, half: 1.2, rise: 0.8, apart: 12 },
}

// A lateral offset along a way, s metres from its start: a sine per wave, wavelength and phase rolled.
function meander(rand, waves) {
  const parts = waves.map(([l0, l1, k, cap]) => {
    const l = l0 + rand() * (l1 - l0)
    return { w: (2 * Math.PI) / l, ph: rand() * 2 * Math.PI, a: Math.min(cap, k * l * l) * (0.6 + rand() * 0.4) }
  })
  return (s) => parts.reduce((o, p) => o + p.a * Math.sin(p.w * s + p.ph), 0)
}

// A town's biome sets its houses' style (pocket/architecture/styles.md): wall and roof ladders humblest first, the roster's longhouse share, and what planBuilding is told. No pantile anywhere yet: a red Mediterranean tile does not belong on the forest coast. Snow's and swamp's inns are stave, an inn never being log. `style` names a wall no kind in plan.js whitelists outright, for every kind; a one-roof ladder is taken outright too, which is how `earth`, on no kind's whitelist, is reached. Biomes whose style is not built yet take the forest's.
const FOREST = { walls: ['log', 'stave', 'halfTimber', 'stoneBase', 'masonry'], roofs: ['thatch', 'shake', 'slate'], longhouses: 0.12, plan: {} }
const REGIONS = {
  forest: FOREST,
  snow: { walls: ['log', 'stave'], roofs: ['shake'], longhouses: 0.25, plan: { tweak: { pitchScale: 1.25 }, finials: true, snowRoof: true } },
  swamp: { walls: ['log', 'stave'], roofs: ['thatch'], longhouses: 0.12, plan: { stilts: true } },
  jungle: { style: 'woven', roofs: ['thatch'], longhouses: 0.12, plan: { stilts: true, unglazed: true, smokeHole: true, finials: true, tweak: { pitchScale: 1.3, overhang: 0.7 } } },
  canyon: { style: 'adobe', roofs: ['earth'], longhouses: 0.05, plan: {} },
  desert: FOREST,
}
/** What planBuilding is told for every house of a town in `biome`; unpackWorldPlan replans with it. */
export function regionPlan(biome) {
  const region = REGIONS[biome]
  if (!region) throw new Error(`regionPlan: no style for biome ${biome}`)
  return region.plan
}
// The road swell (paths.js SWELL) can narrow a way to 0.8 of its width.
const SWELL_MIN = 0.8
// paths.js DEFAULT_ROAD_FEATHER, which the clearing's rings take.
const RING_FEATHER = 8
export const TREAD = 0.3
export const RISER = 0.19

// The water level drawn over (x, z), as the roads read it (roads.js buildGrid): the highest lake whose footprint covers it, not Layers.waterLevelAt's deepest one, which inside a ringed lake can be the sea's far below its plane.
function drawnWater(layers) {
  const lake = lakeLevelOf(layers)
  return (x, z) => {
    const l = lake(x, z), r = layers.paths.riverLevelAt(x, z)
    return l === null ? r : r === null ? l : Math.max(l, r)
  }
}

// (x, z) => whether the point is on the island's main landmass: land (coast > 0) flood-filled on a `grid` lattice from its deepest cell. The coast distance is positive on offshore islets too, and a town on one has no road off it.
function mainland(coast, grid) {
  const n = Math.floor((2 * WORLD_HALF) / grid) + 1
  const at = (i, j) => coast(i * grid - WORLD_HALF, j * grid - WORLD_HALF)
  let start = 0, deepest = -Infinity
  for (let k = 0; k < n * n; k++) {
    const d = at(k % n, Math.floor(k / n))
    if (d > deepest) { deepest = d; start = k }
  }
  const land = new Uint8Array(n * n)
  land[start] = 1
  const stack = [start]
  while (stack.length > 0) {
    const k = stack.pop(), i = k % n, j = Math.floor(k / n)
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= n || b >= n || land[b * n + a] === 1 || at(a, b) <= 0) continue
      land[b * n + a] = 1
      stack.push(b * n + a)
    }
  }
  return (x, z) => land[Math.round((z + WORLD_HALF) / grid) * n + Math.round((x + WORLD_HALF) / grid)] === 1
}

// Siting candidates, best first: dry, on ground flat across flatR, clear of rivers and roads across disc, within coastMax of the sea and on the mainland when `coast` is given unless its `biome` is inland (bible §2), scored as TOWN.site says. `snow` marks one above the snow line.
function candidates(ground, layers, keepClear, coast, biome) {
  const S = TOWN.site
  const onMainland = coast ? mainland(coast, S.grid) : null
  const snowBase = layers.snow.base
  const waterAt = drawnWater(layers)
  const wetAt = (x, z, h) => {
    const level = waterAt(x, z)
    return level !== null && h < level
  }
  const dry = (x, z, h) => {
    const level = waterAt(x, z)
    return level === null || h > level + 3
  }
  const slopeAt = (x, z) => Math.hypot(ground(x + 4, z) - ground(x - 4, z), ground(x, z + 4) - ground(x, z - 4)) / 8
  const flatMax = biome ? S.island.flatMax.at(-1) : S.flatMax
  const out = []
  const zMax = TOWN.realZ - S.edge
  const xMax = WORLD_HALF - S.edge
  for (let z = -zMax; z <= zMax; z += S.grid) {
    for (let x = -xMax; x <= xMax; x += S.grid) {
      const b = biome ? biome(x, z) : null
      if (coast && coast(x, z) > S.coastMax && !S.island.inland.includes(b)) continue
      if (onMainland && !onMainland(x, z)) continue
      const h0 = ground(x, z)
      if (!dry(x, z, h0)) continue
      if (Math.hypot(ground(x + 8, z) - ground(x - 8, z), ground(x, z + 8) - ground(x, z - 8)) / 16 > S.slope) continue
      if (keepClear.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + S.keepClear)) continue
      let lo = h0
      let hi = h0
      for (let dz = -S.flatR; dz <= S.flatR; dz += 20) {
        for (let dx = -S.flatR; dx <= S.flatR; dx += 20) {
          if (dx * dx + dz * dz > S.flatR * S.flatR) continue
          const h = ground(x + dx, z + dz)
          if (h < lo) lo = h
          if (h > hi) hi = h
        }
      }
      if (hi - lo > flatMax) continue
      // The grid barely touches the rim, where a valley's walls start.
      for (let k = 0; k < 24; k++) {
        const h = ground(x + Math.cos((k / 24) * Math.PI * 2) * S.flatR, z + Math.sin((k / 24) * Math.PI * 2) * S.flatR)
        if (h < lo) lo = h
        if (h > hi) hi = h
      }
      const range = hi - lo
      if (range > flatMax) continue
      let clear = true
      for (let k = 0; k < 12 && clear; k++) {
        const a = (k / 12) * Math.PI * 2
        for (const r of [0, S.disc / 2, S.disc]) {
          const px = x + Math.cos(a) * r
          const pz = z + Math.sin(a) * r
          const h = ground(px, pz)
          const river = layers.paths.nearest(px, pz, 'river')
          const road = layers.paths.nearest(px, pz, 'road')
          if (!dry(px, pz, h) || (river !== null && river.dist < river.halfWidth * 3 + 10) || (road !== null && road.dist < road.halfWidth + 10)) {
            clear = false
            break
          }
        }
      }
      if (!clear) continue
      let ring = 0
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2
        ring += ground(x + Math.cos(a) * S.valleyR, z + Math.sin(a) * S.valleyR)
      }
      const valley = Math.min(Math.max(ring / 16 - h0, 0), 60) / 60
      let water = 0
      for (const r of S.water) {
        for (let k = 0; k < 12 && water === 0; k++) {
          const px = x + Math.cos((k / 12) * Math.PI * 2) * r
          const pz = z + Math.sin((k / 12) * Math.PI * 2) * r
          if (wetAt(px, pz, ground(px, pz))) water = 1 - (0.5 * r) / S.water.at(-1)
        }
        if (water > 0) break
      }
      let steep = 0
      for (const r of S.cliff.r) {
        for (let k = 0; k < 12; k++) steep = Math.max(steep, slopeAt(x + Math.cos((k / 12) * Math.PI * 2) * r, z + Math.sin((k / 12) * Math.PI * 2) * r))
      }
      const cliff = Math.min(1, Math.max(0, (steep - S.cliff.slope[0]) / (S.cliff.slope[1] - S.cliff.slope[0])))
      out.push({ x, z, biome: b, range, snow: h0 > snowBase, score: water * S.waterWeight + cliff + valley * 0.5 - range / 8 })
    }
  }
  return out.sort((a, b) => b.score - a.score || a.x - b.x || a.z - b.z)
}

// --- geometry: oriented boxes in the XZ plane --------------------------------
// A box is { x, z, c, s, hx, hz }: centre, cos/sin of yaw, half extents on its local X and Z. Local +Z maps to world (s, c), the three.js rotation.y convention.

const toLocal = (b, x, z) => {
  const dx = x - b.x
  const dz = z - b.z
  return [dx * b.c - dz * b.s, dx * b.s + dz * b.c]
}

const toWorld = (x, z, yaw, lx, lz) => {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [x + lx * c + lz * s, z - lx * s + lz * c]
}

export function pointBoxDist(b, x, z) {
  const [lx, lz] = toLocal(b, x, z)
  return Math.hypot(Math.max(Math.abs(lx) - b.hx, 0), Math.max(Math.abs(lz) - b.hz, 0))
}

export function boxesOverlap(a, b, gap) {
  const axes = [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]
  for (const [ax, az] of axes) {
    const ra = a.hx * Math.abs(a.c * ax - a.s * az) + a.hz * Math.abs(a.s * ax + a.c * az)
    const rb = b.hx * Math.abs(b.c * ax - b.s * az) + b.hz * Math.abs(b.s * ax + b.c * az)
    if (Math.abs((b.x - a.x) * ax + (b.z - a.z) * az) > ra + rb + gap) return false
  }
  return true
}

// Whether segment p-q passes within `pad` of box b (a slab clip against the padded box).
function segmentHitsBox(b, px, pz, qx, qz, pad = 0) {
  const [ax, az] = toLocal(b, px, pz)
  const [bx, bz] = toLocal(b, qx, qz)
  let t0 = 0
  let t1 = 1
  for (const [p, d, h] of [[ax, bx - ax, b.hx + pad], [az, bz - az, b.hz + pad]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return false
      continue
    }
    let u0 = (-h - p) / d
    let u1 = (h - p) / d
    if (u0 > u1) [u0, u1] = [u1, u0]
    t0 = Math.max(t0, u0)
    t1 = Math.min(t1, u1)
    if (t0 > t1) return false
  }
  return true
}

// Nearest point on segment a-b to (x, z): [px, pz, t, dist].
function nearestOnSegment(ax, az, bx, bz, x, z) {
  const ex = bx - ax
  const ez = bz - az
  const len2 = ex * ex + ez * ez
  let t = len2 > 0 ? ((x - ax) * ex + (z - az) * ez) / len2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const px = ax + ex * t
  const pz = az + ez * t
  return [px, pz, t, Math.hypot(x - px, z - pz)]
}

// A town's hitching rails (TOWN.posts): the house nearest the clearing's, then the farthest out, each rail along a house front beside its door (or, failing those, centred on its back or a side), clear of the clearing, the other houses and every way, on ground dry and level enough. A post is its rail's ends, its box, and per tether where the strider stands and faces, the knot on the rail, where a hand stands beside it (`stand`), and the rump line it is reached along (`reach`; `gate` is the first tether's).
function planPosts({ cx, cz, clearingR, buildings, works, roads, paths, ground, wet }) {
  const P = TOWN.posts
  const cands = []
  buildings.forEach((b, i) => {
    const [ldx] = toLocal(b.box, b.door[0], b.door[1])
    // Each face as a frame whose +z points out of it: the front, back and two sides, turned a quarter at a time.
    const faces = [[0, b.box.hz, [1, -1].map((side) => [side, (k) => ldx + side * (P.first + k * P.spacing)])]]
    for (const [q, depth] of [[2, b.box.hz], [1, b.box.hx], [3, b.box.hx]]) faces.push([q, depth, [[1, (k) => (k - (P.tethers - 1) / 2) * P.spacing]]])
    for (const [q, depth, sides] of faces) for (const [side, lat] of sides) {
      const yaw = Math.atan2(b.box.s, b.box.c) + (q * Math.PI) / 2
      const box = { x: b.box.x, z: b.box.z, c: Math.cos(yaw), s: Math.sin(yaw) }
      const at = (lx, lz) => [box.x + lx * box.c + lz * box.s, box.z - lx * box.s + lz * box.c]
      const rail = depth + P.out
      const mid = lat((P.tethers - 1) / 2)
      const near = rail - 0.2
      const far = rail + P.stand + P.rump
      const [x, z] = at(mid, (near + far) / 2)
      const foot = { x, z, c: box.c, s: box.s, hx: ((P.tethers - 1) * P.spacing) / 2 + P.half, hz: (far - near) / 2 }
      if (pointBoxDist(foot, cx, cz) < clearingR + 1) continue
      if ([...buildings, ...works].some((o) => boxesOverlap(foot, o.box, 0.3))) continue
      const hits = (pts, pad) => pts.some((p, k) => k > 0 && segmentHitsBox(foot, pts[k - 1][0], pts[k - 1][2], p[0], p[2], pad))
      if (roads.some((pts) => hits(pts, TOWN.road.width / 2 / SWELL_MIN + 0.5)) || paths.some((p) => hits(p.pts, TOWN.path.width / 2 / SWELL_MIN + 0.3))) continue
      const spots = [at(lat(-0.5), rail), at(lat(P.tethers - 0.5), rail), ...Array.from({ length: P.tethers }, (_, k) => at(lat(k), rail + P.stand))]
      const hs = spots.map(([sx, sz]) => ground(sx, sz))
      if (spots.some(([sx, sz], k) => wet(sx, sz, hs[k])) || Math.max(...hs) - Math.min(...hs) > P.rise) continue
      const heading = Math.atan2(box.c, -box.s)
      const tethers = Array.from({ length: P.tethers }, (_, k) => {
        const [tx, tz] = at(lat(k), rail + P.stand)
        const [kx, kz] = at(lat(k), rail)
        const [sx, sz] = at(lat(k) - (side * P.spacing) / 2, rail + P.stand)
        const [rx, rz] = at(lat(k) - (side * P.spacing) / 2, far + 0.6)
        return { x: tx, z: tz, heading, knot: [kx, kz], stand: [sx, sz], reach: [rx, rz] }
      })
      const [ax, az] = at(lat(-0.5), rail)
      const [bx, bz] = at(lat(P.tethers - 0.5), rail)
      cands.push({ building: i, front: q === 0, r: Math.hypot(x - cx, z - cz), box: foot, rail: [[ax, az], [bx, bz]], gate: tethers[0].reach, tethers })
    }
  })
  const posts = []
  const take = (p) => {
    if (posts.length >= P.count || posts.some((o) => o.building === p.building || boxesOverlap(o.box, p.box, P.apart))) return
    posts.push(p)
  }
  const byR = (list) => list.sort((p, q) => p.r - q.r)
  const fronts = byR(cands.filter((p) => p.front))
  const backs = byR(cands.filter((p) => !p.front))
  for (const p of [fronts[0], backs[0]]) if (p && posts.length === 0) take(p)
  for (const list of [fronts, backs]) for (let k = list.length - 1; k >= 0; k--) take(list[k])
  return posts.map(({ front, r, ...post }) => post)
}

// --- one town ------------------------------------------------------------------

const GRANDEUR = ['inn', 'longhouse', 'cottage', 'hut']

// The kinds a town of n buildings holds, most prestigious first.
function roster(n, share) {
  const inns = n >= 22 ? 2 : n >= 10 ? 1 : 0
  const longhouses = Math.round(n * share)
  const cottages = Math.round(n * 0.45)
  const huts = n - inns - longhouses - cottages
  return [...Array(inns).fill('inn'), ...Array(longhouses).fill('longhouse'), ...Array(cottages).fill('cottage'), ...Array(huts).fill('hut')]
}

// The kind's whitelisted option at prestige p (1 = grandest), from a list ordered humblest first.
function byPrestige(allowed, order, p) {
  const opts = order.filter((o) => allowed.includes(o))
  return opts[Math.min(opts.length - 1, Math.max(0, Math.floor(p * opts.length)))]
}

// The treads a plan's steps may take: stepsMax, plus a stilt house's climb to its deck.
const treadsMax = (plan) => TOWN.stepsMax + (plan.stilts ? Math.ceil(plan.stilts.lift / RISER) : 0)

// The plan's local box: every mass, a stilt deck, the porch and up to treadsMax treads out front, grown by the roof overhang. [minX, maxX, minZ, maxZ].
function planBox(plan) {
  let x0 = Infinity
  let x1 = -Infinity
  let z0 = Infinity
  let z1 = -Infinity
  for (const m of plan.masses) {
    x0 = Math.min(x0, m.cx - m.w / 2)
    x1 = Math.max(x1, m.cx + m.w / 2)
    z0 = Math.min(z0, m.cz - m.d / 2)
    z1 = Math.max(z1, m.cz + m.d / 2)
  }
  const o = Math.max(plan.overhang, plan.stilts?.out ?? 0)
  let front = z1 + o
  if (plan.porch) front = Math.max(front, plan.porch.z + plan.porch.depth)
  if (plan.steps) front = Math.max(front, plan.steps.z + TREAD * treadsMax(plan) + 0.1)
  return [x0 - o, x1 + o, z0 - o, front]
}

// The clearing's height: the mean live ground round the inside of its inner ring.
export function clearingY(surface, x, z) {
  const C = TOWN.clearing
  let y = 0
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2
    y += surface(x + Math.cos(a) * C.r * 0.7, z + Math.sin(a) * C.r * 0.7)
  }
  return y / 16
}

// `site` as planTowns gives it. `streets` is the road plan's polylines near the town, `{ ports, passing }`: each of its ports' as [x, y, z] points out from the port's end at the clearing, and every other run of road within TOWN.road.reach. planTowns' trial lays it out with none.
function layoutTown(site, index, streets, ctx) {
  // Heights come from the live surface, so a building's plinth and the ways meet the ground as drawn.
  const { surface: ground, layers, seed } = ctx
  const region = REGIONS[site.biome ?? 'forest']
  if (!region) throw new Error(`layoutTown: no style for biome ${site.biome}`)
  const rand =mulberry32(hash32(seed, 7717, Math.round(site.x), Math.round(site.z)))
  const id = `town${index}`
  const cx = site.x
  const cz = site.z
  const C = TOWN.clearing
  const ringEdge = C.rings.at(-1) + C.width / 2 / SWELL_MIN
  const yC = site.y

  const waterAt = drawnWater(layers)
  const wet = (x, z, h) => {
    const level = waterAt(x, z)
    if (level !== null && h < level + 1.5) return true
    const river = layers.paths.nearest(x, z, 'river')
    return river !== null && river.dist < river.halfWidth * 3 + 4
  }

  // Each port's street runs in from a point inside the clearing; `ways` is every street, which the buildings keep clear of.
  const R = TOWN.road
  const roads = streets.ports.map((pts) => {
    const [ex, , ez] = pts[0]
    const d = Math.hypot(ex - cx, ez - cz)
    return [[cx + ((ex - cx) / d) * C.r * 0.6, yC, cz + ((ez - cz) / d) * C.r * 0.6], ...pts]
  })
  const ways = [...roads.map((pts) => pts.slice()), ...streets.passing]

  // The network a door's path may end on: the clearing's edge, the roads, and the paths laid so far (away from their own door end).
  const paths = []
  const nearestNetwork = (x, z) => {
    const dc = Math.hypot(x - cx, z - cz)
    let best = { x: cx + ((x - cx) / dc) * C.r, z: cz + ((z - cz) / dc) * C.r, y: yC, dist: Math.max(0, dc - C.r) }
    for (const pts of ways) {
      for (let i = 1; i < pts.length; i++) {
        const [nx, nz, t, d] = nearestOnSegment(pts[i - 1][0], pts[i - 1][2], pts[i][0], pts[i][2], x, z)
        if (d < best.dist) best = { x: nx, z: nz, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t, dist: d }
      }
    }
    for (const p of paths) {
      for (let i = Math.ceil(p.pts.length * 0.3); i < p.pts.length; i++) {
        const a = p.pts[i - 1]
        const b = p.pts[i]
        const [nx, nz, t, d] = nearestOnSegment(a[0], a[2], b[0], b[2], x, z)
        if (d < best.dist) best = { x: nx, z: nz, y: a[1] + (b[1] - a[1]) * t, dist: d }
      }
    }
    return best
  }
  // A door path from (ax, az) to (bx, bz), every path.step metres: the chord bent by a meander that fades out at both ends, so it leaves the door and meets the network square on.
  const windingPath = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az)
    const wave = meander(rand, TOWN.path.waves)
    const n = Math.max(1, Math.ceil(len / TOWN.path.step))
    const ux = -(bz - az) / (len || 1)
    const uz = (bx - ax) / (len || 1)
    const out = []
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const off = wave(t * len) * Math.sin(Math.PI * t) ** 2 * Math.min(1, len / 16)
      out.push([ax + (bx - ax) * t + ux * off, az + (bz - az) * t + uz * off])
    }
    return out
  }
  // Clearance from every road and path to a box: sampled every 2 m along each.
  const clearOfWays = (box) => {
    for (const pts of ways) {
      for (let i = 1; i < pts.length; i++) {
        if (segmentHitsBox(box, pts[i - 1][0], pts[i - 1][2], pts[i][0], pts[i][2], R.width / 2 / SWELL_MIN + 1.5)) return false
      }
    }
    for (const p of paths) {
      for (let i = 1; i < p.pts.length; i++) {
        if (segmentHitsBox(box, p.pts[i - 1][0], p.pts[i - 1][2], p.pts[i][0], p.pts[i][2], TOWN.path.width / 2 / SWELL_MIN + 0.6)) return false
      }
    }
    return true
  }

  // The ground under local rectangle [x0, x1] x [z0, z1] of a frame at (x, z, yaw), a 3 x 3 grid of it: its highest, its fall, and whether any is wet.
  const footing = (x, z, yaw, x0, x1, z0, z1) => {
    let top = -Infinity
    let low = Infinity
    let isWet = false
    for (const lx of [x0, (x0 + x1) / 2, x1]) {
      for (const lz of [z0, (z0 + z1) / 2, z1]) {
        const [wx, wz] = toWorld(x, z, yaw, lx, lz)
        const h = ground(wx, wz)
        if (wet(wx, wz, h)) isWet = true
        top = Math.max(top, h)
        low = Math.min(low, h)
      }
    }
    return { top, fall: top - low, wet: isWet }
  }
  // The highest and lowest ground under the same rectangle once seated. The ground's detail moves tens of centimetres between the 3 x 3 the candidates read, so the seat is read every metre; the clearing's rings will blend the ground toward their own height over their feather (paths.js smoothRoads), at the widest swell. The streets are in `ground` already.
  const seat = (x, z, yaw, x0, x1, z0, z1) => {
    let hi = -Infinity
    let lo = Infinity
    for (let lx = x0; lx <= x1 + 0.01; lx += (x1 - x0) / Math.ceil(x1 - x0)) {
      for (let lz = z0; lz <= z1 + 0.01; lz += (z1 - z0) / Math.ceil(z1 - z0)) {
        const [wx, wz] = toWorld(x, z, yaw, lx, lz)
        const h = ground(wx, wz)
        const g = yC + (h - yC) * smoothstep(0, 1, (Math.hypot(wx - cx, wz - cz) - ringEdge) / RING_FEATHER)
        hi = Math.max(hi, h, g)
        lo = Math.min(lo, h, g)
      }
    }
    return [hi, lo]
  }
  // A box whose local rectangle is [x0, x1] x [z0, z1] in a frame at (x, z, yaw).
  const frameBox = (x, z, yaw, x0, x1, z0, z1) => {
    const [bx, bz] = toWorld(x, z, yaw, (x0 + x1) / 2, (z0 + z1) / 2)
    return { x: bx, z: bz, c: Math.cos(yaw), s: Math.sin(yaw), hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 }
  }
  const hitsWay = (way, box, pad) => way.some((p, i) => i > 0 && segmentHitsBox(box, way[i - 1][0], way[i - 1][1], p[0], p[1], pad))

  const n = TOWN.count[0] + Math.floor(rand() * (TOWN.count[1] - TOWN.count[0] + 1))
  const kinds = roster(n, region.longhouses)
  const buildings = []
  // Every work's footprint (TRADES): the smithy, fields, sheds and woodpiles, kept clear like the buildings'.
  const works = []
  const taken = () => [...buildings, ...works]
  let rMax = C.r

  // The smithy: open to the clearing, its front a step past the clearing's edge, on dry ground falling at most smithy.range.
  const SM = TRADES.smithy
  {
    const hx = SM.w / 2 + SM.over
    const hz = SM.d / 2 + SM.over
    let best = null
    for (let t = 0; t < SM.tries; t++) {
      const a = rand() * Math.PI * 2
      const r = C.r + 1.6 + hz
      const x = cx + Math.cos(a) * r
      const z = cz + Math.sin(a) * r
      const yaw = Math.atan2(cx - x, cz - z)
      const box = frameBox(x, z, yaw, -hx, hx, -hz, hz)
      if (!clearOfWays(box)) continue
      const f = footing(x, z, yaw, -hx, hx, -hz, hz)
      const rank = f.fall + rand() * 0.2
      if (f.wet || f.fall > SM.range || (best !== null && rank >= best.rank)) continue
      best = { rank, x, z, yaw, box, r }
    }
    if (best !== null) {
      const [hi, lo] = seat(best.x, best.z, best.yaw, -hx, hx, -hz, hz)
      works.push({ kind: 'smithy', id: `${id}-smithy`, x: best.x, z: best.z, y: hi, yaw: best.yaw, box: best.box, plinth: lo - hi - 0.3, anvils: rand() < 0.5 ? 1 : 2, sign: 'anvil' })
      rMax = Math.max(rMax, best.r)
    }
  }
  const smithy = works.find((w) => w.kind === 'smithy') ?? null

  // The best seat for `plan` among TOWN.tries candidates `pick` rolls ({ x, z, rank }), facing the network; `extra` may turn a candidate down (null) or add to its rank, carrying what it found along.
  const findSeat = (plan, pick, extra = null, tries = TOWN.tries) => {
    const [x0, x1, z0, z1] = planBox(plan)
    const doorZ = z1 + 0.3
    let best = null
    for (let t = 0; t < tries; t++) {
      const { x, z, rank: r0 } = pick((z1 - z0) / 2)
      let rank = r0
      if (best !== null && rank >= best.rank) continue
      const r = Math.hypot(x - cx, z - cz)
      const net = nearestNetwork(x, z)
      const yaw = Math.atan2(net.x - x, net.z - z) + (rand() - 0.5) * 0.35
      const box = frameBox(x, z, yaw, x0, x1, z0, z1)
      const gap = TOWN.gap[0] + TOWN.gap[1] * Math.max(0, r - C.r)
      if (pointBoxDist(box, cx, cz) < C.r + 1.5) continue
      if (taken().some((o) => boxesOverlap(box, o.box, gap))) continue
      if (!clearOfWays(box)) continue
      const [dx, dz] = toWorld(x, z, yaw, plan.door.x, doorZ)
      const end = nearestNetwork(dx, dz)
      if (end.dist > TOWN.path.max) continue
      rank += TOWN.path.cost * end.dist
      if (best !== null && rank >= best.rank) continue
      const way = windingPath(dx, dz, end.x, end.z)
      if (hitsWay(way, { ...box, hz: box.hz - 0.35 }, 0) || taken().some((o) => hitsWay(way, o.box, 0.3))) continue
      const f = footing(x, z, yaw, x0, x1, z0, z1)
      const doorH = ground(dx, dz)
      if (f.wet || wet(dx, dz, doorH) || f.fall > TOWN.footRange) continue
      if (f.top + plan.floorY - doorH > RISER * (treadsMax(plan) - 1)) continue
      let more = null
      if (extra !== null) {
        more = extra({ x, z, yaw, box, door: [dx, dz], way, planBox: [x0, x1, z0, z1] })
        if (more === null) continue
        rank += more.rank
        if (best !== null && rank >= best.rank) continue
      }
      best = { rank, x, z, yaw, box, door: [dx, dz], end, doorH, way, r, more }
    }
    return best
  }
  // Seats the chosen building (the plan was drawn on flat ground at y = 0, so its y is the highest ground under it, its plinth reaching past the lowest and its steps down to the door's ground) and lays its path. Returns its index.
  const commit = (kind, plan, best, k) => {
    const [x0, x1, z0, z1] = planBox(plan)
    const [hi, lo] = seat(best.x, best.z, best.yaw, x0, x1, z0, z1)
    plan.plinthBottom = Math.min(plan.plinthBottom, lo - hi - 0.6)
    if (plan.steps) plan.steps.groundY = best.doorH - hi
    buildings.push({ id: `${id}-b${buildings.length}`, kind, plan, x: best.x, z: best.z, y: hi, yaw: best.yaw, box: best.box, door: best.door, prestige: k, wealth: plan.wealth })
    rMax = Math.max(rMax, best.r)
    const n = best.way.length - 1
    const pin = best.end.y - ground(best.end.x, best.end.z)
    const pts = best.way.map(([x, z], i) => [x, i === 0 ? best.doorH : i === n ? best.end.y : ground(x, z) + (i / n) * pin, z])
    paths.push({ id: `${id}-path${paths.length}`, pts })
    return buildings.length - 1
  }
  const planFor = (kind, k, roof = null) => {
    const p = 1 - k / Math.max(1, kinds.length - 1) + (rand() - 0.5) * 0.3
    const style = region.style ?? byPrestige(KINDS[kind].styles, region.walls, p)
    const plan = planBuilding({ ...region.plan, seed: hash32(seed, index, k, 31), kind, style, roof: roof ?? (region.roofs.length === 1 ? region.roofs[0] : byPrestige(KINDS[kind].roofs, region.roofs, p)) })
    // The household's means, 0 poorest to 1 richest, that furnishes its inside (design/40-house-wealth.md).
    plan.wealth = Math.min(1, Math.max(0, p))
    return plan
  }
  // Anywhere round the town, nearer the centre first.
  const around = (hz) => {
    const a = rand() * Math.PI * 2
    const r = C.r + 2 + hz + rand() * (rMax - C.r + 20)
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, rank: r + rand() * 4 }
  }

  // The smith's home: the humblest cottage, as near the smithy as it will go.
  const homeK = smithy === null ? -1 : kinds.lastIndexOf('cottage')
  let smithHome = null
  if (homeK >= 0) {
    const plan = planFor('cottage', homeK)
    const best = findSeat(plan, (hz) => {
      const a = rand() * Math.PI * 2
      const r = SM.d / 2 + hz + 2 + rand() * 10
      return { x: smithy.x + Math.cos(a) * r, z: smithy.z + Math.sin(a) * r, rank: r + rand() * 2 }
    })
    if (best !== null) smithHome = commit('cottage', plan, best, homeK)
  }

  // The farms: the humblest huts, thatched, past the town's edge (a hut that finds no farm's room stands as a plain hut).
  const FM = TRADES.farm
  const farmKs = new Set(kinds.map((kind, k) => (kind === 'hut' ? k : -1)).filter((k) => k >= 0).slice(-(rand() < FM.two ? 2 : 1)))

  for (let k = 0; k < kinds.length; k++) {
    if (k === homeK && smithHome !== null) continue
    if (farmKs.has(k)) continue
    const plan = planFor(kinds[k], k)
    const best = findSeat(plan, around)
    if (best !== null) commit(kinds[k], plan, best, k)
  }

  // A field beside the farmhouse, its front flush with the house's and its gate on that front, and a shed on the house's other side or behind the field.
  const F = TRADES.field
  const SH = TRADES.shed
  const farmWorks = (outline, side) => (c) => {
    const [x0, x1, , z1] = c.planBox
    const xs = outline.map((p) => p[0])
    const zs = outline.map((p) => p[1])
    const [fx0, fx1, fz0, fz1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    for (const sx of [side, -side]) {
      const lx = sx > 0 ? x1 + F.gap - fx0 : x0 - F.gap - fx1
      const lz = z1 - fz1
      const [ox, oz] = toWorld(c.x, c.z, c.yaw, lx, lz)
      const box = frameBox(ox, oz, c.yaw, fx0, fx1, fz0, fz1)
      if (pointBoxDist(box, cx, cz) < C.r + 3 || taken().some((o) => boxesOverlap(box, o.box, F.gap)) || !clearOfWays(box) || hitsWay(c.way, box, 0.6)) continue
      const f = footing(ox, oz, c.yaw, fx0, fx1, fz0, fz1)
      if (f.wet || f.fall > F.range) continue
      const sheds = [[sx > 0 ? x0 - 1 - SH.w / 2 : x1 + 1 + SH.w / 2, c.planBox[2] + SH.d / 2], [lx + (fx0 + fx1) / 2, lz + fz0 - 1.2 - SH.d / 2]]
      for (const [sx2, sz2] of sheds) {
        const [hx, hz] = toWorld(c.x, c.z, c.yaw, sx2, sz2)
        const shed = frameBox(hx, hz, c.yaw, -SH.w / 2, SH.w / 2, -SH.d / 2, SH.d / 2)
        if (boxesOverlap(shed, c.box, 0.6) || boxesOverlap(shed, box, 0.6) || taken().some((o) => boxesOverlap(shed, o.box, 0.6)) || !clearOfWays(shed) || hitsWay(c.way, shed, 0.5)) continue
        const g = footing(hx, hz, c.yaw, -SH.w / 2, SH.w / 2, -SH.d / 2, SH.d / 2)
        if (g.wet || g.fall > SH.range) continue
        return { rank: f.fall, field: { x: ox, z: oz, box }, shed: { x: hx, z: hz, box: shed } }
      }
    }
    return null
  }
  const farms = []
  for (const k of farmKs) {
    const plan = planFor('hut', k, region.roofs[0])
    const outline = fieldOutline(rand)
    const side = rand() < 0.5 ? 1 : -1
    const ring = rMax + FM.out
    const best = findSeat(plan, (hz) => {
      const a = rand() * Math.PI * 2
      const r = rMax - 4 + hz + rand() * FM.keep
      return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, rank: Math.abs(r - ring) + rand() * 4 }
    }, farmWorks(outline, side), TOWN.tries * 2)
    if (best === null) {
      const plain = findSeat(plan, around)
      if (plain !== null) commit('hut', plan, plain, k)
      continue
    }
    const home = commit('hut', plan, best, k)
    const { field, shed } = best.more
    // The gate is on the field's front edge, the one whose middle lies furthest toward the house's front.
    const mids = outline.map((p, i) => (p[1] + outline[(i + 1) % outline.length][1]) / 2)
    const gate = mids.indexOf(Math.max(...mids))
    const [ga, gb] = [outline[gate], outline[(gate + 1) % outline.length]]
    const [gx, gz] = [(ga[0] + gb[0]) / 2, (ga[1] + gb[1]) / 2]
    const wi = works.length
    works.push({ kind: 'field', id: `${id}-field${farms.length}`, x: field.x, z: field.z, yaw: best.yaw, box: field.box, outline, gate, rows: fieldRows(outline), gateOut: toWorld(field.x, field.z, best.yaw, gx, gz + 0.9), gateIn: toWorld(field.x, field.z, best.yaw, gx, gz - 0.9), home })
    const [shi, slo] = seat(shed.x, shed.z, best.yaw, -SH.w / 2, SH.w / 2, -SH.d / 2, SH.d / 2)
    works.push({ kind: 'shed', id: `${id}-shed${farms.length}`, x: shed.x, z: shed.z, y: shi, yaw: best.yaw, box: shed.box, plinth: slo - shi - 0.2, home })
    farms.push({ home, field: wi })
  }

  // Signs and shop trades: every town has an inn, which hangs its tankard (a town whose inn found no room makes its grandest house the inn); the grandest house left becomes the trading post (hanging a sack); each of the other shops opens with chance TRADES.shops, rolled off the town alone so the roll moves nothing else, or with certainty when `site.force` names it (layoutTowns' biome spread). The potion master and then the enchanter keep the grandest cottages left (the enchanter a longhouse if none is), and the creature handler the grandest free house with a pen's yard beside it. Each shop's keeper lives in its house (shops/roles.js KEEPER_BODY).
  const shopRand = mulberry32(hash32(seed, 8893, index))
  const opens = Object.fromEntries(['potions', 'enchanter', 'handler'].map((k) => [k, shopRand() < TRADES.shops[k] || (site.force ?? []).includes(k)]))
  if (smithHome !== null) buildings[smithHome].trade = 'smith'
  for (const f of farms) buildings[f.home].trade = 'farm'
  const inns = buildings.filter((b) => b.kind === 'inn')
  if (inns.length === 0) {
    const grand = buildings.filter((b) => b.trade === undefined && b.kind !== 'hut').sort((p, q) => GRANDEUR.indexOf(p.kind) - GRANDEUR.indexOf(q.kind))
    if (grand.length > 0) inns.push(grand[0])
  }
  for (const b of inns) Object.assign(b, { trade: 'inn', sign: 'tankard' })
  const freeOf = (kind) => buildings.findIndex((b) => b.kind === kind && b.trade === undefined)
  const post = buildings.map((b, i) => [b, i]).filter(([b]) => b.trade === undefined && b.kind !== 'hut').sort(([p], [q]) => GRANDEUR.indexOf(p.kind) - GRANDEUR.indexOf(q.kind))[0] ?? buildings.map((b, i) => [b, i]).find(([b]) => b.trade === undefined)
  if (post === undefined) throw new Error(`layoutTown: ${id} has no house for its trading post`)
  Object.assign(post[0], { trade: 'trader', sign: 'sack' })
  const potions = opens.potions ? freeOf('cottage') : -1
  if (potions >= 0) Object.assign(buildings[potions], { trade: 'potions', sign: 'flask' })
  const enchanter = !opens.enchanter ? -1 : freeOf('cottage') >= 0 ? freeOf('cottage') : freeOf('longhouse')
  if (enchanter >= 0) Object.assign(buildings[enchanter], { trade: 'enchanter', sign: 'crystal' })
  const PN = TRADES.pen
  for (const [i, b] of opens.handler ? buildings.entries() : []) {
    if (b.trade !== undefined) continue
    const [x0, x1, z0] = planBox(b.plan)
    const yard = [[x1 + PN.gap + PN.w / 2, 0], [x0 - PN.gap - PN.w / 2, 0], [0, z0 - PN.gap - PN.d / 2]].map(([lx, lz]) => {
      const [x, z] = toWorld(b.x, b.z, b.yaw, lx, lz)
      return { x, z, box: frameBox(x, z, b.yaw, -PN.w / 2, PN.w / 2, -PN.d / 2, PN.d / 2) }
    }).find(({ x, z, box }) => {
      if (pointBoxDist(box, cx, cz) < C.r + 1.5 || taken().some((o) => boxesOverlap(box, o.box, o === b ? 0 : PN.gap)) || !clearOfWays(box)) return false
      const f = footing(x, z, b.yaw, -PN.w / 2, PN.w / 2, -PN.d / 2, PN.d / 2)
      return !f.wet && f.fall <= PN.range
    })
    if (yard === undefined) continue
    Object.assign(b, { trade: 'handler', sign: 'creature' })
    works.push({ kind: 'pen', id: `${id}-pen`, x: yard.x, z: yard.z, y: ground(yard.x, yard.z), yaw: b.yaw, box: yard.box, home: i })
    break
  }
  const folk = castFolk(rand, {
    smithy: smithy === null ? null : { home: smithHome === null ? -1 : smithHome, work: works.indexOf(smithy) },
    potions,
    inn: buildings.findIndex((b) => b.trade === 'inn'),
    shops: ['trader', 'enchanter', 'handler'].map((trade) => ({ trade, body: KEEPER_BODY[ROLE_OF_TRADE[trade]], home: buildings.findIndex((b) => b.trade === trade) })),
    farms,
    free: buildings.map((b, i) => (b.trade === undefined ? i : -1)).filter((i) => i >= 0).sort((p, q) => GRANDEUR.indexOf(buildings[p].kind) - GRANDEUR.indexOf(buildings[q].kind)),
  })

  // The woodcutter's woodpile, along a side or the back of their house.
  const cutter = folk.find((f) => f.body === 'woodcutter')
  if (cutter !== undefined) {
    const b = buildings[cutter.home]
    const [x0, x1, z0, z1] = planBox(b.plan)
    const W = TRADES.woodpile
    for (const [lx, lz, turn] of [[x1 + 0.6 + W.d / 2, 0, Math.PI / 2], [x0 - 0.6 - W.d / 2, 0, -Math.PI / 2], [0, z0 - 0.6 - W.d / 2, Math.PI]]) {
      const [x, z] = toWorld(b.x, b.z, b.yaw, lx, lz)
      const yaw = b.yaw + turn
      const box = frameBox(x, z, yaw, -W.w / 2, W.w / 2, -W.d / 2, W.d / 2)
      if (taken().some((o) => o !== b && boxesOverlap(box, o.box, 0.4)) || !clearOfWays(box)) continue
      const f = footing(x, z, yaw, -W.w / 2, W.w / 2, -W.d / 2, W.d / 2)
      if (f.wet || f.fall > 0.8) continue
      cutter.work = works.length
      // From the door round the house's front corner to the stand behind the stump, in the house's frame.
      const [sx, sz] = toWorld(lx, lz, turn, 0, W.stump + W.stand)
      const cx = sx > x1 || sx < x0 ? sx : x1 + 1.2
      const via = [[cx, z1 + 1], [cx, sz]].filter(([vx, vz]) => Math.hypot(vx - sx, vz - sz) > 0.5)
      works.push({ kind: 'woodpile', id: `${id}-woodpile`, x, z, y: seat(x, z, yaw, -W.w / 2, W.w / 2, -W.d / 2, W.d / 2)[1], yaw, box, via: via.map(([vx, vz]) => toWorld(b.x, b.z, b.yaw, vx, vz)) })
      break
    }
  }

  // Each port's street is kept to the outskirts: to its first point past the town's building radius plus road.past.
  const reach = rMax + R.past
  for (const pts of roads) {
    let keep = 2
    while (keep < pts.length && Math.hypot(pts[keep][0] - cx, pts[keep][2] - cz) <= reach) keep++
    pts.length = Math.min(pts.length, keep + 1)
  }

  const posts = planPosts({ cx, cz, clearingR: C.r, buildings, works, roads: ways, paths, ground, wet })

  const records = []
  C.rings.forEach((rr, j) => {
    const pts = []
    const n = Math.max(6, Math.ceil((2 * Math.PI * rr) / 1.5))
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      pts.push([cx + Math.cos(a) * rr, yC, cz + Math.sin(a) * rr, C.width])
    }
    records.push({ id: `${id}-ring${j}`, pts })
  })
  paths.forEach((p) => records.push({ id: p.id, feather: 3, pts: p.pts.map(([x, y, z]) => [x, y, z, TOWN.path.width]) }))

  // Where layoutTown places a prop (render/town-props.js), world x, y, z and the yaw it faces: the pen at its yard's centre. The signs stand off their doors, placed by town-props.js.
  const slots = []
  const pen = works.find((w) => w.kind === 'pen')
  if (pen !== undefined) slots.push({ kind: 'pen', x: pen.x, y: pen.y, z: pen.z, yaw: pen.yaw, w: PN.w, d: PN.d, building: pen.home })

  for (const b of buildings) if (b.trade in ROLE_OF_TRADE) b.role = ROLE_OF_TRADE[b.trade]
  return { id, biome: site.biome ?? 'forest', x: cx, z: cz, y: yC, clearingR: C.r, radius: rMax + 10, buildings, works, folk, roads, paths, posts, slots, roles: rolesOf({ buildings }), records }
}

// Whether (x, z) is within `pad` (plus a metre) of a building's, work's or hitching post's box: what keeps the trees and rocks out of them. The clearing and paths are roads, which they keep off already.
export function townsOccupyAt(towns, x, z, pad) {
  for (const t of towns) {
    const dx = x - t.x
    const dz = z - t.z
    if (dx * dx + dz * dz > (t.radius + 20) ** 2) continue
    for (const { box } of [...t.buildings, ...t.works, ...t.posts]) {
      const bx = x - box.x
      const bz = z - box.z
      const lx = bx * box.c - bz * box.s
      const lz = bx * box.s + bz * box.c
      if (Math.abs(lx) < box.hx + pad + 1 && Math.abs(lz) < box.hz + pad + 1) return true
    }
  }
  return false
}

// Each tile's best, in score order (the candidates come sorted, so a tile's first is its best), then the best remaining below the snow up to TOWN.site.target.
function siteByTile(cands, sites, spaced, seed) {
  const S = TOWN.site
  const tiles = new Map()
  for (const c of cands) {
    const key = `${Math.floor(c.x / S.tile)},${Math.floor(c.z / S.tile)}`
    if (!tiles.has(key)) tiles.set(key, c)
  }
  for (const c of tiles.values()) {
    if (c.snow && mulberry32(hash32(seed, 9431, c.x, c.z))() >= S.snowKeep) continue
    if (spaced(c)) sites.push(c)
  }
  for (const c of cands) {
    if (sites.length >= S.target) break
    if (!c.snow && spaced(c)) sites.push(c)
  }
}

// Each biome's best up to its least, under each flatMax cap in turn, then each tile's best under the first cap while its biome is under its most, so the towns spread over the island and not only its best biome.
function siteByBiome(cands, sites, spaced) {
  const S = TOWN.site
  const { perBiome: [least, most], flatMax } = S.island
  const count = new Map()
  const take = (c) => { sites.push(c); count.set(c.biome, (count.get(c.biome) ?? 0) + 1) }
  for (const cap of flatMax) for (const c of cands) if (c.range <= cap && (count.get(c.biome) ?? 0) < least && spaced(c)) take(c)
  const tiles = new Set()
  for (const c of cands) {
    if (c.range > flatMax[0]) continue
    const key = `${Math.floor(c.x / S.tile)},${Math.floor(c.z / S.tile)}`
    if (tiles.has(key)) continue
    tiles.add(key)
    if ((count.get(c.biome) ?? 0) < most && spaced(c)) take(c)
  }
}

// `ground` is the raw heightmap (Heightmap.sample), which the siting reads; `surface` is the live field with the authored layers, which the trial layout seats buildings on. Both are the same on every client. `keepClear` is [{x, z, r}] the towns stay TOWN.site.keepClear metres further from (the spawn). `coast` is the island's signed coast distance (src/v3/coast.js `CoastDistance.at`) and `biome` its biome id at a point (src/v3/query.js), both null on the v2 map. Returns the sites as [{ id, x, z, y, biome }], for planRoads and then layoutTowns.
export function planTowns({ ground, surface, layers, seed, keepClear = [], coast = null, biome = null }) {
  const S = TOWN.site
  let cands = candidates(ground, layers, keepClear, coast, biome)
  // A site whose trial layout, with no streets yet, holds under TOWN.count[0] buildings (the island's hamlet) is dropped; on the island it leaves the candidates and the siting reruns, so its biome takes its next site instead.
  const least = biome ? S.island.hamlet : TOWN.count[0]
  for (;;) {
    const picked = []
    const spaced = (c) => picked.every((s) => Math.hypot(s.x - c.x, s.z - c.z) >= S.spacing)
    if (biome) siteByBiome(cands, picked, spaced)
    else siteByTile(cands, picked, spaced, seed)
    const sites = []
    const short = new Set()
    for (const c of picked) {
      const site = { id: `town${sites.length}`, x: c.x, z: c.z, y: clearingY(surface, c.x, c.z), biome: c.biome }
      if (layoutTown(site, sites.length, NO_STREETS, { surface, layers, seed }).buildings.length >= least) sites.push(site)
      else short.add(c)
    }
    if (!biome || short.size === 0) return sites
    cands = cands.filter((c) => !short.has(c))
  }
}

const NO_STREETS = { ports: [], passing: [] }

// Lays out each of planTowns' `sites` round `roadPlan` (planRoads over those sites), whose records `layers` and so `surface` already hold, and numbers each port of the plan that a way leaves by its street in its town's `roads` (`port.stub`). Returns { towns, records }, the records ready for Layers.addGenerated.
export function layoutTowns({ sites, roadPlan, surface, layers, seed }) {
  const R = TOWN.road
  const towns = sites.map((site, i) => {
    const ports = []
    const own = new Set()
    for (const n of roadPlan.nodes) {
      if (n.town !== i || n.ways.length === 0) continue
      const w = roadPlan.ways.find((w) => w.id === n.ways[0])
      if (!w.pts) throw new Error(`layoutTowns: ${site.id}'s port ${n.id} leaves on a bridge`)
      n.port.stub = ports.length
      own.add(w.id)
      const pts = w.a === n.id ? w.pts : [...w.pts].reverse()
      const out = pts.findIndex((p) => Math.hypot(p[0] - site.x, p[2] - site.z) > R.reach)
      ports.push((out < 0 ? pts : pts.slice(0, out + 1)).map((p) => p.slice()))
    }
    const passing = []
    for (const w of roadPlan.ways) {
      if (own.has(w.id) || !w.pts) continue
      let run = null
      for (const p of w.pts) {
        if (Math.hypot(p[0] - site.x, p[2] - site.z) > R.reach) { run = null; continue }
        if (run === null) passing.push((run = []))
        run.push(p.slice())
      }
    }
    return { site, streets: { ports, passing: passing.filter((pts) => pts.length > 1) }, force: [] }
  })
  const lay = (t, i) => layoutTown({ ...t.site, force: t.force }, i, t.streets, { surface, layers, seed })
  const laid = towns.map(lay)
  // Each biome keeps every spread shop in at least one town: where none rolled open, its towns in order are forced until one seats it.
  for (const biome of new Set(laid.map((t) => t.biome))) {
    const inBiome = laid.flatMap((t, i) => (t.biome === biome ? [i] : []))
    for (const role of SPREAD_ROLES) {
      const trade = TRADE_OF_ROLE[role]
      if (inBiome.some((i) => laid[i].buildings.some((b) => b.trade === trade))) continue
      for (const i of inBiome) {
        const force = [...towns[i].force, trade]
        const again = lay({ ...towns[i], force }, i)
        if (!again.buildings.some((b) => b.trade === trade)) continue
        towns[i].force = force
        laid[i] = again
        break
      }
    }
  }
  return { towns: laid, records: laid.flatMap((t) => t.records) }
}
