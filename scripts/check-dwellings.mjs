// Node-side gate for the nonhuman peoples' settlements (src/v2/layers/settlements.js, src/v2/render/dwellings; design/pocket/peoples/dwellings.md): deterministic siting on the island, clear of roads, towns, other sites and water, dwellings that stay in their discs and inside the draw budget, and a walker on the ground who climbs the Windsworn and Rememberer stairs to every roost and cell door.
//
//   node scripts/check-dwellings.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { townsOccupyAt } from '../src/v2/layers/towns.js'
import { SETTLEMENTS, hiddenSites } from '../src/v2/layers/settlements.js'
import { buildSettlement } from '../src/v2/render/dwellings/index.js'
import { readFileSync } from 'node:fs'
import { Player, LOCOMOTION } from '../src/player.js'
import { WALK, WalkSurface } from '../src/v2/walk.js'
import { Settlements } from '../src/v2/render/settlements.js'
import THREE from '../src/three-instance.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// planWorld lays its roads into `layers`, so each plan takes a fresh island.
async function plan() {
  const w = await loadIslandField(SEED)
  const surface = (x, z) => field.heightAt(x, z)
  const { heightmap: hm, layers, field, coast, biome } = w
  return { w, plan: planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome }) }
}
const { w: { layers, field }, plan: first } = await plan()
const surface = (x, z) => field.heightAt(x, z)
const { settlements, townPlan, roadPlan, trailPlan, labyrinthPlan, shorePlan, sites } = first
const wet = (x, z) => {
  const level = layers.waterLevelAt(x, z)
  return level !== null && surface(x, z) < level + 0.3
}

// --- siting ---
check(JSON.stringify((await plan()).plan.settlements) === JSON.stringify(settlements), 'a second plan sites the same settlements', `${settlements.length} sites`)
for (const [people, S] of Object.entries(SETTLEMENTS)) {
  const mine = settlements.filter((s) => s.people === people)
  const want = Object.values(S.biomes).reduce((n, k) => n + k, 0)
  check(mine.length >= 2, `${people}: at least two settlements sited`, `${mine.length} of ${want} wanted`)
  for (const [b, k] of Object.entries(S.biomes)) check(mine.filter((s) => s.biome === b).length <= k, `${people}: no more than ${k} in ${b}`)
  for (const a of mine) for (const o of mine) if (a !== o) check(Math.hypot(a.x - o.x, a.z - o.z) >= S.spacing, `${people}: ${a.id} and ${o.id} stand ${S.spacing} m apart`)
}
const ways = [...roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts), ...[trailPlan, labyrinthPlan, shorePlan].flatMap((p) => p.records.flatMap((r) => r.pts))]
const registered = sites.filter((s) => !settlements.some((t) => t.id === s.id))
for (const s of settlements) {
  const d = (p) => Math.hypot(p[0] - s.x, p[2] - s.z)
  check(ways.every((p) => d(p) > s.r), `${s.id} has no road or trail point inside its ${s.r} m disc`)
  check(!townsOccupyAt(townPlan.towns, s.x, s.z, s.r), `${s.id} stands clear of every town`)
  check(registered.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= s.r + o.r), `${s.id} stands clear of every other registered site`)
  const ring = Array.from({ length: 8 }, (_, k) => [s.x + Math.cos((k / 8) * 2 * Math.PI) * s.r, s.z + Math.sin((k / 8) * 2 * Math.PI) * s.r])
  if (s.people === 'mirefolk') check(wet(s.x, s.z) || ring.some(([x, z]) => wet(x, z)), `${s.id} stands in the shallows`)
  else check(!wet(s.x, s.z) && ring.every(([x, z]) => !wet(x, z)), `${s.id} stands on dry ground`)
  check(sites.some((o) => o.id === s.id), `${s.id} is in the site registry`)
}

// --- dwellings (a hidden people's glade is drawn by no settlement; scripts/check-leafkin-glades.mjs) ---
const ctx = { ground: surface, level: (x, z) => layers.waterLevelAt(x, z) }
let draws = 0
const drawn = settlements.filter((s) => !hiddenSites(settlements).includes(s))
for (const s of drawn) {
  const a = buildSettlement(s, ctx)
  const b = buildSettlement(s, ctx)
  check(a.triangles === b.triangles && JSON.stringify(a.folk) === JSON.stringify(b.folk), `${s.id} builds the same twice`, `${a.triangles} triangles`)
  check(a.triangles <= 30000, `${s.id} is within 30k triangles`, `${a.triangles}`)
  const calls = 1 + (a.glow === null ? 0 : 1)
  draws = Math.max(draws, calls)
  check(calls <= 2, `${s.id} draws in at most two calls`, `${calls}`)
  check(a.footprints.length > 0 && a.footprints.every((f) => Math.hypot(f.x - s.x, f.z - s.z) + f.r <= s.r + 0.5), `${s.id}'s footprints stay inside its disc`, a.footprints.map((f) => (Math.hypot(f.x - s.x, f.z - s.z) + f.r).toFixed(1)).join(' '))
  check(a.folk.length >= 3 && a.folk.every((f) => f.people === s.people && typeof f.role === 'string' && Number.isFinite(f.x + f.y + f.z + f.yaw)), `${s.id} holds at least three inhabitants with a role and a pose`, `${a.folk.length}`)
  check(a.stones.length > 0, `${s.id} gives the walker stone to meet`, `${a.stones.length} boxes`)
}
// The most settlements any one site sees inside their culls, two draws each, against the frame's 25.
const seen = Math.max(...drawn.map((s) => drawn.filter((o) => Math.hypot(o.x - s.x, o.z - s.z) - o.r < SETTLEMENTS[o.people].cull).length))
check(seen * 2 <= 25, 'no viewpoint at a settlement draws more than 25 settlement calls', `${seen} settlements in range, ${seen * 2} calls worst case`)

// --- on foot to the high doors: a walker on the ground climbs to every roost and cell door ---
// The door rule is main.js dwellingTest's (HOUSE_DOOR, DWELLING_DOOR), read from its source so the two cannot drift; the step rule is Player's own _walkable, over the WalkSurface the game builds with Settlements as stone.
const mainSrc = readFileSync(new URL('../src/v2/main.js', import.meta.url), 'utf8')
const num = (re) => { const m = mainSrc.match(re); if (m === null) throw new Error(`main.js no longer matches ${re}`); return Number(m[1]) }
const DOOR = { out: num(/DWELLING_DOOR = \{ out: ([\d.]+) \}/), walk: num(/HOUSE_DOOR = \{ walk: ([\d.]+)/), side: num(/HOUSE_DOOR = \{[^}]*side: ([\d.]+)/), rise: num(/HOUSE_DOOR = \{[^}]*rise: ([\d.]+)/) }
const stepper = { th: null, _maxTan: Math.tan((LOCOMOTION.maxSlopeDeg * Math.PI) / 180), scale: 1 }
const CELL = 0.3
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/** The doors of `site` a walker starting on the ground 9 m outside its drum can stand at the door rule's range of, with the terrace's and stair's boxes dropped when `without` says so. */
function walkToDoors(site, without) {
  const st = Object.create(Settlements.prototype)
  Object.assign(st, { ctx, grid: new Map(), group: new THREE.Group(), material: null, glassMaterial: null, _span: new Float32Array(8) })
  const s = { ...site, built: null, solid: null, glass: null, folk: [] }
  st._build(s)
  if (without) { st.grid = new Map([...st.grid].map(([k, l]) => [k, l.filter((b) => b.tag !== 'stair' && b.tag !== 'terrace')])) }
  const walk = new WalkSurface(field, { columnAt: () => 0, blockTopAt: () => -Infinity }, { trunkAt: () => false })
  walk.addStone(st)
  stepper.th = walk
  const R = site.people === 'windsworn' ? 15 : 17, N = Math.ceil((R + 12) / CELL)
  const key = (i, j) => (j + N) * (2 * N + 1) + (i + N)
  const seen = new Map(), queue = []
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * 2 * Math.PI, i = Math.round((Math.cos(a) * (R + 9)) / CELL), j = Math.round((Math.sin(a) * (R + 9)) / CELL)
    const y = walk.heightAt(site.x + i * CELL, site.z + j * CELL)
    if (!seen.has(key(i, j)) && walk.fits(site.x + i * CELL, site.z + j * CELL, y, null)) { seen.set(key(i, j), y); queue.push([i, j]) }
  }
  for (let q = 0; q < queue.length; q++) {
    const [i, j] = queue[q], y = seen.get(key(i, j)), x = site.x + i * CELL, z = site.z + j * CELL
    for (const [di, dj] of NEIGHBOURS) {
      const ni = i + di, nj = j + dj
      if (Math.abs(ni) > N || Math.abs(nj) > N || seen.has(key(ni, nj))) continue
      const dist = Math.hypot(di, dj) * CELL
      const h = Player.prototype._walkable.call(stepper, x, z, y, di * CELL, dj * CELL, dist)
      if (Number.isNaN(h) || !walk.fits(x + di * CELL, z + dj * CELL, Math.max(y, h), null)) continue
      seen.set(key(ni, nj), h)
      queue.push([ni, nj])
    }
  }
  return s.built.doors.filter((d) => {
    for (const [k, y] of seen) {
      const i = (k % (2 * N + 1)) - N, j = Math.floor(k / (2 * N + 1)) - N
      const fx = site.x + i * CELL, fz = site.z + j * CELL
      const out = (fx - d.x) * d.nx + (fz - d.z) * d.nz, side = Math.abs((fx - d.x) * d.nz - (fz - d.z) * d.nx)
      if (Math.abs(y - d.y) <= DOOR.rise && side <= Math.max(DOOR.side, d.w / 2 - 0.15) && out >= -DOOR.walk && out <= DOOR.out) return true
    }
    return false
  })
}
let cut = 0, total = 0
for (const s of drawn.filter((o) => o.people === 'windsworn' || o.people === 'rememberers')) {
  const doors = buildSettlement(s, ctx).doors
  const reached = walkToDoors(s, false)
  check(reached.length === doors.length, `${s.id}: a walker on the ground reaches all ${doors.length} ${doors[0].kind} doors by walking`, `${reached.length} reached`)
  total += doors.length
  cut += doors.length - walkToDoors(s, true).length
  const built = buildSettlement(s, ctx), treads = built.stones.filter((b) => b.tag === 'stair'), deck = built.stones.find((b) => b.tag === 'terrace')
  const rises = treads.map((t, i) => t.y1 - (i ? treads[i - 1].y1 : ctx.ground(t.x, t.z)))
  check(treads.length > 0 && rises.every((r) => r > 0 && r <= WALK.reach / 2), `${s.id}: every stair tread is a step of at most ${WALK.reach / 2} m`, `${treads.length} treads, tallest ${Math.max(...rises).toFixed(2)} m`)
  check(Math.abs(treads.at(-1).y1 - deck.y1) < 1e-6, `${s.id}: the stair tops out level with the terrace`)
}
check(cut === total, 'without a terrace and stair no roost or cell door is within a walker\'s reach', `${cut} of ${total} doors cut off`)

console.log(failures ? `\n${failures} failed` : '\nall ok')
process.exit(failures ? 1 : 0)
