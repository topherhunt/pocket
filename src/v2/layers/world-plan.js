// The overworld's towns, names, roads, cave mouths, labyrinths and their trails as one plan, which scripts/bake-world-plan.mjs lays at build time and the client lays live only when the baked one was laid against other inputs. Three-free.
import { planBuilding } from '../../buildings/plan.js'
import { TOWN, planTowns, layoutTowns, regionPlan, townsOccupyAt } from './towns.js'
import { nameSettlements, nameTowns } from './names.js'
import { ROAD, planRoads } from './roads.js'
import { TRAIL, routeTrails } from './trails.js'
import { Labyrinths } from './labyrinths.js'
import { WORLD_HALF } from '../config.js'
import { siteMouths } from '../caves/sites.js'
import { SiteRegistry } from './site-registry.js'
import { RELIEF_KNOBS } from '../height/relief.js'
import { earlyFetch } from '../early-fetch.js'
import { traceShore, shoreKey } from '../render/shoreline.js'
import { fieldRecord } from './trades.js'
import { WRECK_SITE, siteWrecks } from './wrecks.js'
import { rockyShore } from '../../v3/shore.js'
import { siteSettlements } from './settlements.js'
import { siteHermitages } from './hermitages.js'
import { corruptionNear, planCorruption } from '../../pocket/corruption.js'

// The island's opening cove (bible §7; quests/opening.md beat 1): on the shingle of the windward (west-facing) forest coast, its nearest town a forest one a shore walk away.
export const OPENING = {
  biome: 'forest',
  // Metres inland of the coastline: above the tideline, on the shingle.
  coast: [8, 30],
  // Metres to the first village, whose walk is the opening's 10-15 minutes. The near bound is 600, not 1000, while the 1024 m jitter rung is off (island.js JITTER): that coast sits too close to the forest villages. Restore it with the rung.
  village: [600, 1500],
  // How far the coast's inland normal must point east, the westerly's lee.
  windward: 0.5,
  slope: 0.25,
  // Metres no cave mouth or building comes within, for the wreck and its spilled cargo.
  clear: 60,
}

/** Lays towns, names, roads, cave trails and labyrinth trails into `layers` (adding their records), as the overworld boot needs them, and lists every place it sites in a SiteRegistry, each kind clear of those before it. `ground` samples the raw `heightmap`, `field` is the live V2Height over `layers` and `surface` its heightAt. `coast` and `biome` are the island's coast distance and biome id at a point (planTowns), both null on the v2 map; with a coast the roads may climb on stairs and ladders, the trails on rail ties and ladders, and the plan sites the `spawn` itself at the opening cove with a trail (`shore0`) to the web, returning it, where the v2 map's is given and kept clear of towns. The mouths are sited on the roads' ground and the labyrinths on the cave trails', each before their own trails, which would move them; the v2 map's labyrinths keep to their own siting, so its bake stands. On the island the wrecks (wrecks.js siteWrecks) and then the nonhuman peoples' settlements (settlements.js siteSettlements) are sited last, each clear of every place and way. */
export function planWorld({ heightmap, ground, field, surface, layers, seed, spawn = null, coast = null, biome = null }) {
  const island = coast !== null
  if (island === (spawn !== null)) throw new Error('planWorld: give a spawn on the v2 map and a coast on the island, not both')
  const registry = new SiteRegistry()
  const { townPlan, roadPlan } = planTownsAndRoads({ ground, surface, layers, seed, keepClear: island ? [] : [{ ...spawn, r: 0 }], coast, biome })
  for (const t of townPlan.towns) registry.add('town', t.id, t.x, t.z, t.radius, (x, z, pad) => townsOccupyAt([t], x, z, pad))
  const wet = (x, z) => {
    const level = layers.waterLevelAt(x, z)
    return level !== null && surface(x, z) < level + 0.3
  }
  const route = routeTrails({ towns: townPlan.towns, roadPlan, surface, layers, climbs: island })
  let shorePlan = null
  if (island) {
    spawn = siteOpening({ towns: townPlan.towns, surface, coast, biome, wet, reaches: (m) => route.start(m) >= 0 })
    registry.add('opening', spawn.id, spawn.x, spawn.z, OPENING.clear)
    shorePlan = route.lay([spawn], { prefix: 'shore', foot: (m, out) => ({ pins: [out(0)], level: 0 }) })
    layers.addGenerated(shorePlan.records)
  }
  // Off the mirrored strip past the real map, as the roads keep (roads.js buildGrid), and only where a trail can reach over dry ground straight out of it.
  const dryOut = (m) => { for (let s = 0; s <= TRAIL.straight; s += 2) if (wet(m.x + m.nx * s, m.z + m.nz * s)) return false; return true }
  const mouths = siteMouths({ heightmap, field: { heightAt: surface }, wet, keepOut: (x, z, r) => Math.abs(z) > TOWN.realZ - 60 || registry.occupied(x, z, r), reaches: (m) => dryOut(m) && route.start(m) >= 0, biome })
  // A mouth's footprint is its notch and the straight run of trail out of it.
  for (const m of mouths) registry.add('mouth', m.id, m.x, m.z, TRAIL.straight)
  const trailPlan = route.lay(mouths)
  layers.addGenerated(trailPlan.records)
  const labyrinthPlan = planLabyrinths({ towns: townPlan.towns, roadPlan, field, surface, layers, seed, climbs: island, keepOut: island ? (x, z, r) => registry.occupied(x, z, r) : null })
  for (const s of labyrinthPlan.sites) registry.add('labyrinth', `${s.rx},${s.rz}`, s.cx, s.cz, s.reach)
  layers.addGenerated(labyrinthPlan.records)
  let wrecks = []
  let settlements = []
  let hermitages = { sites: [], records: [], trails: [], failed: [] }
  if (island) {
    const ways = [...roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts), ...[trailPlan, labyrinthPlan, shorePlan].flatMap((p) => p.records.flatMap((r) => r.pts))]
    wrecks = siteWrecks({ seed, coast, rocky: rockyShore(seed), biome, surface, keepOut: (x, z, r) => registry.occupied(x, z, r), nearWay: pointsNear(ways), spawn })
    for (const w of wrecks) registry.add('wreck', w.id, w.x, w.z, WRECK_SITE.r)
    const level = (x, z) => layers.waterLevelAt(x, z)
    settlements = siteSettlements({ seed, coast, biome, surface, wetAt: wet, depth: (x, z) => { const l = level(x, z); return l === null ? 0 : Math.max(0, l - surface(x, z)) }, keepOut: (x, z, r) => registry.occupied(x, z, r), nearWay: pointsNear(ways) })
    nameSettlements(settlements, { seed, taken: townPlan.towns.map((t) => t.name) })
    for (const s of settlements) registry.add('settlement', s.id, s.x, s.z, s.r)
    hermitages = planHermitages({ townPlan, roadPlan, surface, layers, seed, coast, biome, wetAt: wet, registry, nearWay: pointsNear(ways), opening: spawn })
    layers.addGenerated(hermitages.records)
    for (const s of hermitages.sites) registry.add('hermitage', s.id, s.x, s.z, s.r)
  }
  return { townPlan, roadPlan, mouths, trailPlan, labyrinthPlan, spawn, shorePlan, wrecks, settlements, hermitages, sites: registry.sites }
}

// The lone hermit huts (hermitages.js) each with the footpath that forks off a road to its door (ids `hermitage<k>`); a hut no trail reaches is dropped. The trails keep off every place sited so far, and the huts keep off the corruption zones, planned here on the ground as laid so far (the boot plans them again on the final ground; HERMITAGE.goo is the margin that absorbs the difference).
function planHermitages({ townPlan, roadPlan, surface, layers, seed, coast, biome, wetAt, registry, nearWay, opening }) {
  const { grid } = planCorruption({ seed, biome, coast, surface, wet: wetAt, towns: townPlan.towns, opening, half: WORLD_HALF })
  const route = routeTrails({ towns: townPlan.towns, roadPlan, surface, layers, climbs: true, avoid: (x, z) => registry.occupied(x, z, ROAD.cell / 2) })
  const roads = roadPlan.ways.filter((w) => w.pts && !(w.crossing >= 0)).map((w) => w.pts)
  const sited = siteHermitages({ seed, roads, coast, biome, surface, wetAt, keepOut: (x, z, r) => registry.occupied(x, z, r), nearWay, reaches: (m) => route.start(m) >= 0, goo: (x, z, r) => corruptionNear(grid, x, z, r) })
  const laid = route.lay(sited.map((s) => s.foot), { prefix: 'hermitage', foot: (m, out) => ({ pins: [out(0)], level: 0 }) })
  const sites = sited.filter((s) => !laid.failed.includes(s.id))
  return { sites, records: laid.records, trails: laid.trails, failed: laid.failed }
}

// (x, z, r) => whether any of `pts` ([x, y, z]) lies within r, on a grid of 32 m cells; r must be under 32.
function pointsNear(pts) {
  const grid = new Map()
  for (const [x, , z] of pts) {
    const key = `${Math.floor(x / 32)},${Math.floor(z / 32)}`
    if (!grid.has(key)) grid.set(key, [])
    grid.get(key).push(x, z)
  }
  return (x, z, r) => {
    const ci = Math.floor(x / 32), cj = Math.floor(z / 32)
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const list = grid.get(`${i},${j}`)
      if (list !== undefined) for (let k = 0; k < list.length; k += 2) if (Math.hypot(list[k] - x, list[k + 1] - z) < r) return true
    }
    return false
  }
}

// The opening cove as a trail end `{ id, x, z, nx, nz, y }`, its unit pointing inland, or a throw where the island has none. Of the OPENING points on rings round each forest town, the one nearest the middle of the village band on the gentlest ground.
function siteOpening({ towns, surface, coast, biome, wet, reaches }) {
  const [near, far] = OPENING.village
  let best = null, bestScore = Infinity
  for (const t of towns) {
    if (biome(t.x, t.z) !== OPENING.biome) continue
    for (let r = near; r <= far; r += 25) for (let a = 0; a < 720; a++) {
      const th = (a / 720) * 2 * Math.PI
      const x = t.x + r * Math.cos(th), z = t.z + r * Math.sin(th)
      if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 24) continue
      const d = coast(x, z)
      if (d < OPENING.coast[0] || d > OPENING.coast[1] || biome(x, z) !== OPENING.biome || wet(x, z)) continue
      const gx = coast(x + 20, z) - coast(x - 20, z), gz = coast(x, z + 20) - coast(x, z - 20), g = Math.hypot(gx, gz)
      if (g === 0 || gx / g < OPENING.windward) continue
      const slope = Math.hypot(surface(x + 4, z) - surface(x - 4, z), surface(x, z + 4) - surface(x, z - 4)) / 8
      if (slope > OPENING.slope) continue
      if (towns.some((o) => Math.hypot(o.x - x, o.z - z) < r)) continue
      const score = Math.abs(r - (near + far) / 2) / (far - near) + slope / OPENING.slope
      if (score >= bestScore) continue
      const m = { id: 'opening', x, z, nx: gx / g, nz: gz / g, y: surface(x, z) }
      if (!reaches(m)) continue
      best = m
      bestScore = score
    }
  }
  if (best === null) throw new Error('planWorld: the island has no opening cove on its windward forest coast')
  return best
}

/** The towns sited, the roads routed between their clearings, then each town laid out round the roads that reach it and named, all added to `layers`. planTowns' arguments; returns { townPlan: { towns, records }, roadPlan }. */
export function planTownsAndRoads({ ground, surface, layers, seed, keepClear = [], coast = null, biome = null }) {
  const sites = planTowns({ ground, surface, layers, seed, keepClear, coast, biome })
  const roadPlan = planRoads({ towns: sites, ground, surface, layers, seed, climbs: coast !== null })
  layers.addGenerated(roadPlan.records)
  const townPlan = layoutTowns({ sites, roadPlan, surface, layers, seed })
  layers.addGenerated(townPlan.records)
  nameTowns(townPlan.towns, { seed })
  return { townPlan, roadPlan }
}

// Every labyrinth's footprint, and a trail (trails.js, ids `lane<k>`) from the gate between its torches to the roads, which keeps a half cell off every labyrinth's ground. A labyrinth no trail reaches stands with none.
function planLabyrinths({ towns, roadPlan, field, surface, layers, seed, climbs, keepOut }) {
  if (field.layers !== layers) throw new Error('planWorld: field must be the live height over layers')
  const labs = new Labyrinths({ seed, ground: field, keepOut })
  const sites = labs.sitesIn(-WORLD_HALF, -WORLD_HALF, WORLD_HALF, WORLD_HALF)
  const gates = sites.map((s) => {
    const { torches: [[ax, az], [bx, bz]], mouth } = labs.mazeOf(s)
    const x = (ax + bx) / 2, z = (az + bz) / 2, d = Math.hypot(mouth[0] - x, mouth[1] - z)
    return { id: `${s.rx},${s.rz}`, x, z, nx: (mouth[0] - x) / d, nz: (mouth[1] - z) / d, y: surface(x, z) }
  })
  const route = routeTrails({ towns, roadPlan, surface, layers, climbs, avoid: (x, z) => labs.reaches(x, z, ROAD.cell / 2) })
  return { sites, ...route.lay(gates, { prefix: 'lane', foot: (m, out) => ({ pins: [out(0)], level: 0 }) }) }
}

/** What a plan was laid against, short of the heightmap and the planner code, which ship in the same deploy as the bake. `doc` is the layers document as loaded, before Layers.deserialize; `spawn` is null on the island, which sites its own. */
export function worldPlanKey({ doc, relief, seed, spawn }) {
  return cyrb53(JSON.stringify([doc, RELIEF_KNOBS.map((k) => relief[k.key]), seed, spawn === null ? null : [spawn.x, spawn.z]]))
}

// Each building plan travels as the planBuilding inputs plus the two fields layoutTown seats it with, its region's options coming back from the town's biome, since the full plan is half the file and regenerates in ~20 ms for the lot. A post's `gate` is its first tether's `reach` and townPlan.records is every town's records: both are shared objects that JSON would split, so they are dropped here and rejoined in unpack.
export function packWorldPlan({ townPlan, roadPlan, mouths, trailPlan, labyrinthPlan, spawn, shorePlan, wrecks, settlements, hermitages, sites }) {
  const towns = townPlan.towns.map((t) => ({
    ...t,
    buildings: t.buildings.map((b) => ({
      ...b,
      plan: { seed: b.plan.seed, style: b.plan.style, roof: b.plan.roofKind, plinthBottom: b.plan.plinthBottom, groundY: b.plan.steps ? b.plan.steps.groundY : null },
    })),
    posts: t.posts.map(({ gate, ...p }) => p),
  }))
  return { towns, roadPlan, mouths, trailPlan, labyrinthPlan, spawn, shorePlan, wrecks, settlements, hermitages, sites }
}

export function unpackWorldPlan({ towns, roadPlan, mouths, trailPlan, labyrinthPlan, spawn, shorePlan, wrecks, settlements, hermitages, sites }) {
  for (const t of towns) {
    if (t.biome === undefined) throw new Error('unpackWorldPlan: a town carries no biome; re-bake it')
    if (t.slots === undefined) throw new Error('unpackWorldPlan: a town carries no prop slots; re-bake it')
    for (const b of t.buildings) {
      const p = b.plan
      b.plan = planBuilding({ ...regionPlan(t.biome), seed: p.seed, kind: b.kind, style: p.style, roof: p.roof })
      b.plan.plinthBottom = p.plinthBottom
      b.plan.wealth = b.wealth
      if (b.plan.steps) b.plan.steps.groundY = p.groundY
    }
    for (const post of t.posts) post.gate = post.tethers[0].reach
  }
  if (mouths === undefined || trailPlan === undefined) throw new Error('unpackWorldPlan: the plan carries no cave mouths or trails; re-bake it')
  if (labyrinthPlan === undefined) throw new Error('unpackWorldPlan: the plan carries no labyrinths; re-bake it')
  if (spawn === undefined || shorePlan === undefined || sites === undefined) throw new Error('unpackWorldPlan: the plan carries no spawn or sites; re-bake it')
  if (wrecks === undefined) throw new Error('unpackWorldPlan: the plan carries no wrecks; re-bake it')
  if (settlements === undefined) throw new Error('unpackWorldPlan: the plan carries no settlements; re-bake it')
  if (settlements.some((s) => typeof s.name !== 'string')) throw new Error('unpackWorldPlan: a settlement carries no name; re-bake it')
  if (hermitages === undefined) throw new Error('unpackWorldPlan: the plan carries no hermitages; re-bake it')
  return { townPlan: { towns, records: towns.flatMap((t) => t.records) }, roadPlan, mouths, trailPlan, labyrinthPlan, spawn, shorePlan, wrecks, settlements, hermitages, sites }
}

// What the plan puts in the layers beyond its records: the towns' farm fields, a cleft cut into the face at each cave mouth, and the labyrinths' footprints. The boot and the bake both reach the ground through this, so a shore baked against it is traced on the boot's ground.
export function applyWorldPlan(layers, { townPlan, mouths, labyrinthPlan }) {
  layers.setFields(townPlan.towns.flatMap((t) => t.works.filter((w) => w.kind === 'field').map(fieldRecord)))
  layers.setClefts(mouths.map((m) => [m.x, m.z, m.nx, m.nz, m.y]))
  layers.setLabyrinthSites(labyrinthPlan.sites)
}

// The traced shores (shoreline.js) of the lakes that carry no ring of their own, by lake id, for WaterSurfaces.rebuild's `baked`. `layers` must be as the boot has them when the water is built: the plan's records, the fields and the clefts all reshape the ground a shore is traced on.
export function packShores(layers, field) {
  const mm = (ring) => Array.from(ring, (v) => Math.round(v * 1000) / 1000)
  const out = {}
  for (const lake of layers.lakes.lakes.values()) {
    if (lake.ring) continue
    const s = traceShore(lake, field)
    out[lake.id] = {
      key: shoreKey(lake),
      shore: { polygons: s.polygons.map((p) => ({ outer: mm(p.outer), holes: p.holes.map(mm), area: p.area })), slabs: s.slabs, vertices: s.vertices, samples: 0 },
    }
  }
  return out
}

/** The baked `{ key, plan, shores }`, or null when the deploy carries none (the dev server answers index.html for a missing file). */
export async function loadWorldPlan(url) {
  const res = await earlyFetch(url, { cache: 'no-cache' })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`load ${url} failed: HTTP ${res.status}`)
  const text = await res.text()
  if (text.trimStart().startsWith('<')) return null
  return JSON.parse(text)
}

// cyrb53: a fast 53-bit string hash, as a hex string.
function cyrb53(str) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}
