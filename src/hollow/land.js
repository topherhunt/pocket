// The hollow's ground: v19's own planner and solver run on a small world of its own, so its slabs, ledges, ramps and paths come off the same graph of ways the island's do, with hot springs cut into it. Three-free. Design: design/pocket/35-hollow.md.
import { clamp, lerp, noise2, smoothstep } from '../v16/noise.js'
import { solve } from '../v19/ground.js'
import { hold } from '../v19/inland.js'
import { makePlan } from '../v19/plan.js'
import { cliffs } from '../v19/profiles.js'
import { RES, classify, clean, giveWay, ledges, rasterize, relax, unpinch, widen } from '../v19/relief.js'
import { planGates } from '../v19/walk.js'
import { HALF } from '../v19/world.js'

export const S = 4100 // the seed
export const BASE = 24 // metres over the sea of its lowest ground, clear of v19's beaches (src/v19/paint.js)
export const START = [2, -22] // x, z: where one first stands, kept clear of trees
const FOREST = 0, SNOW = 5, OUTSIDE = 255
export const TALUS = 2 // metres of scree between the walls' foot and the slabs

// The lobes the walls stand round: x, z, radius.
const LOBES = [[-2, 2, 47], [-44, -22, 31], [38, 32, 33], [16, -48, 25], [-26, 46, 26], [62, -8, 20], [-66, 14, 17]]
/** Metres inside the walls' foot, below 0 outside: the lobes run together, their edge broken at several scales. */
export function rim(x, z) {
  const u = x + 7 * noise2(x / 31, z / 31, S + 1) + 2.6 * noise2(x / 12, z / 12, S + 2), v = z + 7 * noise2(x / 31, z / 31, S + 3) + 2.6 * noise2(x / 12, z / 12, S + 4), K = 7
  let sum = 0
  for (const [a, b, r] of LOBES) sum += Math.exp((r - Math.hypot(u - a, v - b)) / K)
  return K * Math.log(sum) - 2
}

/** The hot springs: the middle, half the width (m) and the deepest bed (m) of each. The first is the hollow's lowest place. */
export const SPRINGS = [
  { x: 0, z: 2, half: 12, deep: 4.6 },
  { x: -36, z: -24, half: 5.5, deep: 2.6 }, { x: 33, z: 24, half: 6, deep: 2.8 }, { x: 20, z: -44, half: 5, deep: 2.5 }, { x: -24, z: 44, half: 5.2, deep: 2.6 },
  { x: 54, z: -8, half: 4.6, deep: 2.4 }, { x: -60, z: 10, half: 4.2, deep: 2.3 }, { x: 22, z: -18, half: 4.4, deep: 2.3 }, { x: -30, z: 12, half: 4.2, deep: 2.2 },
]
const TURN = -2.2 // the bearing (radians) at which the way round the walls starts its climb
/** The land before springs: a basin whose rim climbs once round from its low side to its high one. */
function bowl(x, z) {
  const t = (((Math.atan2(z, x) - TURN) / (2 * Math.PI)) % 1 + 1) % 1, round = t < 0.86 ? smoothstep(0, 0.86, t) * 0.4 + 0.6 * (t / 0.86) : smoothstep(1, 0.86, t), out = smoothstep(4, 50, Math.hypot(x, z) * lerp(0.75, 1, smoothstep(50, 6, rim(x, z))))
  return BASE + 1.4 + (4 + 11 * round) * out + (2.6 * noise2(x / 27, z / 27, S + 10) + 1.2 * noise2(x / 12, z / 12, S + 11)) * smoothstep(8, 26, Math.hypot(x, z))
}
for (const s of SPRINGS) s.level = bowl(s.x, s.z)
/** The land the slabs are fitted to: level round each spring. */
export function land(x, z) {
  let y = bowl(x, z)
  for (const s of SPRINGS) y = lerp(s.level, y, smoothstep(s.half * 1.2 + 1, s.half * 1.35 + 8, Math.hypot(x - s.x, z - s.z)))
  return y
}

/** Snow lies toward the walls and on the high side. */
const snowy = (x, z) => rim(x, z) + 9 * noise2(x / 19, z / 19, S + 20) - 0.3 * (land(x, z) - BASE - 8) < 8

/** What v19's chain asks of a world. */
function makeWorld() {
  const res = 4, n = (2 * HALF) / res, sector = new Uint8Array(n * n).fill(OUTSIDE), D = new Float32Array(n * n).fill(-1e3), inside = (x, z) => Math.abs(x) < 120 && Math.abs(z) < 120 && rim(x, z) > TALUS
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (inside(-HALF + (i + 0.5) * res, -HALF + (j + 0.5) * res)) { sector[j * n + i] = 0; D[j * n + i] = 99 }
  return { atlas: { n, res, sector, D }, T: land, coast: () => 99, shore: () => 99, biomeAt: (x, z) => (snowy(x, z) ? SNOW : FOREST), waterAt: () => 0, chasmAt: () => 0, mesa: () => false, grain() {}, jitter: () => 0, sectorAt: (x, z) => (inside(x, z) ? 0 : -1), inside }
}

/** Metres inside a spring's shore, below 0 on land, as v19's lakes have it (src/v19/inland.js). */
export const shore = (s, x, z) => { const t = s.x + s.z, dx = x - s.x, dz = z - s.z, u = dx * Math.cos(t) + dz * Math.sin(t), v = dz * Math.cos(t) - dx * Math.sin(t); return s.half - Math.hypot(u / 1.2, v) + 0.24 * s.half * noise2(x / 9, z / 9, S + 30) + 0.5 * noise2(x / 3.5, z / 3.5, S + 31) }
const SHELF = 0.9, DROP = 1.6, BANK = 3 // metres of shelf to wade, the slope past it, and the bank kept level beside the water

/** Cuts the springs into the grid as v19 cuts its lakes: y, wl, G.still, and a room of its own for each spring's ground. */
function springs(G) {
  const { w, n, room, y, wl } = G, bio = [], X = (k) => G.x0 + (k % w) * RES, Z = (k) => G.z0 + Math.floor(k / w) * RES
  for (const [i, s] of SPRINGS.entries()) {
    const near = []
    for (let k = 0; k < n; k++) if (room[k] >= 0 && Math.hypot(X(k) - s.x, Z(k) - s.z) < s.half * 1.7 + 6) { const e = shore(s, X(k), Z(k)); if (e > -BANK) near.push([k, e]) }
    const heights = near.filter(([, e]) => e < 0).map(([k]) => y[k]).sort((a, b) => a - b)
    s.level = heights[Math.floor(heights.length * 0.15)] - 0.3
    for (const [k, e] of near) {
      const x = X(k), z = Z(k)
      room[k] = G.count + i
      if (e > 0) {
        const bed = clamp(lerp(2.1, s.deep, smoothstep(SHELF + 1, s.half * 0.75, e)) + 0.25 * noise2(x / 3, z / 3, S + 32), 1.8, s.deep + 0.2)
        y[k] = s.level - (e < SHELF ? lerp(0, 0.75, e / SHELF) : lerp(0.75, bed, smoothstep(SHELF, SHELF + DROP, e)))
        wl[k] = s.level
      } else y[k] = clamp(y[k], s.level + 0.2 - 0.05 * e, s.level + 0.25 - 0.2 * e)
      G.still[k] = 1
    }
    bio.push(FOREST)
    G.inland.lakes.push({ x: s.x, z: s.z, level: s.level, half: s.half, oasis: false })
  }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
  for (let k = 0; k < n; k++) if (wl[k] > 0 && y[k] < wl[k]) G.stream[k] = 1
  const was = y.slice()
  clean(G, new Int32Array(n * 2).fill(-1), new Float32Array(n * 2))
  hold(G, was, RES)
}

/** The solved ground, as scripts/v19-solve.mjs's alone() has it. */
export function grow(log = () => {}, seed = 1) {
  const world = makeWorld(), within = world.inside, box = { x0: -112, z0: -112, x1: 112, z1: 112 }, plan = makePlan(seed, { world, within, box })
  log('plan', plan.stats)
  const G = rasterize(plan, { within, box, core: () => false }) // no core: v19 cuts none of its own water
  springs(G)
  // From here as ground.js's lay().
  const firm = G.still.slice(), E = ledges(G)
  planGates(G, E, plan.links); classify(G, E); relax(G, E, firm); giveWay(G, E, firm)
  log('widened', widen(G, E))
  for (let i = 0; i < 4; i++) unpinch(G)
  const J = solve(seed, [0], log, world, [], plan, { G, firm }), { bend, scree, stats } = cliffs(J)
  log('cliffs', stats)
  J.G.bend = bend; J.G.scree = scree
  return J
}
