// Lays out a human village on v19's ground: a plaza beside a way, the five shops round it, homes along the ways with their backs to a cliff where there is one, then, once the roads are laid, a path to each door (house-paths.mjs), yards, a pen and props. Works on what groundPacks() and the building meshes on disk say; writes nothing. Design: design/pocket/27-placing-content.md "Villages".
import { existsSync, readFileSync } from 'node:fs'
import { CRAFTED } from '../../src/v2/render/craft-props.js'
import { KITS, TOWN_PROPS } from '../../src/v2/render/town-props.js'
import { frontOf } from '../../src/v2/render/building-card.js'
import { HALF_WIDTH, PATH_HALF, RoadLines } from '../../src/content/road-lines.js'
import { WALL, housePaths } from './house-paths.mjs'

const root = new URL('../../', import.meta.url), at = (p) => new URL(p, root)
export const SHOPS = ['inn', 'trading-post', 'alchemist', 'enchanter', 'handler']
export const HOMES = {
  forest: ['cottage', 'l-house', 'beehive-house', 'dormer-house', 'stump-house', 'elbow-house', 'turret-house', 'long-house', 'boat-house'],
  swamp: ['hut', 'dome-house', 'barrel-house', 'tall-house', 'side-room-house', 'chimney-house', 'two-dome-house', 'dormer-house', 'broad-house'],
  jungle: ['hut', 'bud-house', 'umbrella-house', 'wave-house', 'twin-house', 'top-heavy-house', 'dormer-house', 'broad-house', 'long-house'],
  desert: ['cap-house', 'cone-house', 'hat-house', 'crown-house', 'twist-house', 'cushion-house', 'porch-house', 'two-peak-house', 'hammock-house'],
  canyon: ['low-house', 'rock-house', 'ledge-house', 'stack-house', 'split-house', 'porch-house', 'shoulder-house', 'twin-house', 'two-slab-house'],
  snow: ['chimney-cabin', 'l-cabin', 'dragon-cabin', 'crossbeam-cabin', 'loft-tower', 'bank-house', 'twin-roof-cabin', 'three-gable-cabin', 'dragon-longhouse'],
}
// What stands in a yard, and the gate its fence has, if any.
const YARD = {
  forest: { gate: 'forest-gate', crop: 'crop-cabbage', things: ['forest-garden-bed', 'forest-laundry-rack', 'forest-chopping-block', 'forest-chicken-coop', 'hay-bale'] },
  swamp: { gate: 'swamp-wattle-gate', crop: 'crop-pumpkin', things: ['swamp-duck-house', 'swamp-fish-rack', 'swamp-scarecrow', 'swamp-reed-bundles', 'barrel'] },
  jungle: { gate: 'jungle-gate', crop: 'crop-carrot', things: ['jungle-hammock', 'jungle-gourds', 'jungle-coconut-heap', 'herb-pots', 'jungle-fruit-baskets'] },
  desert: { gate: null, crop: null, things: ['desert-water-jars', 'desert-rug-stack', 'desert-tea-table', 'herb-pots', 'desert-dye-vats'] },
  canyon: { gate: null, crop: 'crop-pumpkin', things: ['canyon-drying-slab', 'canyon-loom', 'canyon-pots', 'herb-pots', 'clay-jar'] },
  snow: { gate: null, crop: 'crop-cabbage', things: ['snow-woodpile', 'snow-snowman', 'snow-ski-stand', 'sack-pile', 'barrel'] },
}
const BY_HAND = ['desert-gong-mallet', 'swamp-bell-mallet', 'jungle-drum-beater', 'mailbox', 'inn-table'] // left out of the market: held, or the inn's own

const RES = 0.5, REACH = 60, N = (2 * REACH) / RES + 1 // the plan each village is laid out on, m
const WAY = 1.4 // m either side of a way's line that nothing stands on
export const PLAZA = 8
const HILL = 50, EDGE = 58, STEP = 2, TURNS = 16 // how far from the plaza a house may stand, and one put behind another; the spots and turns tried
const INTO = 1.5, LANE = 1.4 // how far a house's back may go into a cliff; the width kept clear before its door
// A house's floor is the ground at its door: how far (m) the ground may fall below it, which its footing fills, and stand over it at the front wall and, for each metre back, more.
const FALL = 2.6, BANK = 0.3, DIG = 0.22
const APART = 28 // m between two copies of one house
// What a cell already holds.
const LEAST = 12 // buildings in a village
const FORD = 0.6, WADE = 4, HUG = 1.5 // m of water a path may cross, or a swamp house stand in; what a metre of it costs besides, and a metre right beside a wall or a fence
const HOUSE = 1, ONWAY = 2, OPEN = 4, PATH = 8, FENCED = 16, THING = 32, ROAD = 64 // ROAD: a cobbled way

/** A mesh's size on disk: `[x, y, z]` metres before scaling. */
function extents(file) {
  const b = readFileSync(at(file)), json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), box = json.accessors[json.meshes[0].primitives[0].attributes.POSITION]
  return [0, 1, 2].map((k) => box.max[k] - box.min[k])
}

const NORMAL = { '+z': [0, 1], '-z': [0, -1], '+x': [1, 0], '-x': [-1, 0] }
/** Every human building by id: `{ id, height, hx, hz, front, face, door }`, metres, its own frame: `face` the way its front looks and `door` the middle of its door's outside. */
export function buildingKinds() {
  const { images } = JSON.parse(readFileSync(at('tools/concept/villages-mesh.json')))
  return new Map(images.filter((i) => existsSync(at(`public/gen-buildings/${i.id}.glb`)) && KITS[i.id.split('-')[0]]).map((i) => {
    const [x, y, z] = extents(`public/gen-buildings/${i.id}.glb`), k = i.heightM / y, front = frontOf(i), face = NORMAL[front], hx = (x * k) / 2, hz = (z * k) / 2
    const d = i.doors?.[0], mid = d ? [(d.x[0] + d.x[1]) / 2, (d.z[0] + d.z[1]) / 2] : [0, 0]
    return [i.id, { id: i.id, height: i.heightM, hx, hz, front, face, door: face[0] ? [face[0] * hx, mid[1]] : [mid[0], face[1] * hz] }]
  }))
}
const feet = new Map()
/** Half a prop's long side, along its own x, and half its short one. */
function footOf(id) {
  if (!TOWN_PROPS[id]) throw new Error(`village: no prop named ${id}`)
  if (CRAFTED[id]) throw new Error(`village: ${id} is crafted in code and has no size on disk`)
  if (!feet.has(id)) { const [x, y, z] = extents(`public/gen-props/${id}.glb`), k = TOWN_PROPS[id].size / Math.max(x, y, z) / 2; feet.set(id, { hx: Math.max(x, z) * k, hz: Math.min(x, z) * k }) }
  return feet.get(id)
}

/** From a thing's own frame to the ground's: it stands at (x, z), turned by yaw. */
export const placeAt = ({ x, z, yaw }, u, v) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [x + u * c + v * s, z - u * s + v * c] }

/** `site` one of villages.json's, `packs` groundPacks()'s, `sectorAt(x, z)` the pack that draws a place, `kinds` buildingKinds(). Returns `{ village, furnish }`: the village `{ id, biome, x, z, y, plaza, buildings, paths, yards, props }`, its paths and props empty until `furnish(roads, signs)`, a RoadLines and the signposts' places. */
export function layoutVillage(site, packs, sectorAt, kinds) {
  let seed = [...site.id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }, among = (a, b) => a + (b - a) * rand(), shuffled = (l) => l.map((v) => [rand(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1])
  const top = new Float32Array(N * N).fill(NaN), good = new Uint8Array(N * N), ford = new Uint8Array(N * N), deep = new Float32Array(N * N), way = new Float32Array(N * N), held = new Uint8Array(N * N), { biome } = site, kit = KITS[biome], yardKit = YARD[biome]
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = site.x - REACH + i * RES, z = site.z - REACH + j * RES, g = packs[sectorAt(x, z)]?.ground, k = j * N + i
    if (!g) continue
    const { plan } = g, a = Math.round((x - g.x0) / plan.res), b = Math.round((z - g.z0) / plan.res)
    if (a < 0 || b < 0 || a >= plan.w || b >= plan.h) continue
    const c = b * plan.w + a
    top[k] = plan.top[c]
    way[k] = g.wayFrom(x, z)
    good[k] = plan.floor(c) && !(plan.wet[c] > plan.top[c] - 0.05) ? 1 : 0
    deep[k] = plan.wet[c] > plan.top[c] - 0.05 ? Math.max(0, plan.wet[c] - plan.top[c]) : 0
    ford[k] = plan.floor(c) && plan.wet[c] < plan.top[c] + FORD ? 1 : 0
    if (way[k] < WAY) held[k] |= ONWAY
  }
  const cell = (x, z) => { const i = Math.round((x - site.x + REACH) / RES), j = Math.round((z - site.z + REACH) / RES); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i }
  /** Calls `f(cell, u, v)` over a turned rectangle; stops and returns false once f does. */
  const over = (spot, u0, u1, v0, v1, step, f) => {
    const nu = Math.max(1, Math.ceil((u1 - u0) / step)), nv = Math.max(1, Math.ceil((v1 - v0) / step))
    for (let q = 0; q <= nv; q++) for (let p = 0; p <= nu; p++) {
      const u = u0 + ((u1 - u0) * p) / nu, v = v0 + ((v1 - v0) * q) / nv, [x, z] = placeAt(spot, u, v)
      if (f(cell(x, z), u, v) === false) return false
    }
    return true
  }
  const mark = (spot, u0, u1, v0, v1, bit) => over(spot, u0, u1, v0, v1, RES / 2, (k) => { if (k >= 0) held[k] |= bit })
  /** Whether the rectangle is on dry level floor near height y with none of `bits` on it. */
  const clear = (spot, u0, u1, v0, v1, bits, y, rise) => over(spot, u0, u1, v0, v1, RES, (k) => k >= 0 && good[k] === 1 && !(held[k] & bits) && Math.abs(top[k] - y) <= rise)

  // The plaza: open level floor with a way along one side of it, its middle clear for the well.
  let plaza = null
  for (let z = site.z - 24; z <= site.z + 24; z++) for (let x = site.x - 24; x <= site.x + 24; x++) {
    const k = cell(x, z)
    if (!good[k] || way[k] < 3 || way[k] > PLAZA + 1) continue
    let bad = 0
    for (let a = 0; a < 24; a++) for (const r of [3, 6, PLAZA + 1]) { const o = cell(x + r * Math.sin((a * Math.PI) / 12), z + r * Math.cos((a * Math.PI) / 12)); if (!good[o]) bad += 1; else bad += Math.max(0, Math.abs(top[o] - top[k]) - 0.35) / 2 }
    const score = 0.12 * Math.hypot(x - site.x, z - site.z) + bad + 0.3 * Math.abs(way[k] - 5)
    if (!plaza || score < plaza.score) plaza = { x, z, y: top[k], r: PLAZA, score }
  }
  if (!plaza) throw new Error(`village: ${site.id} has no room for a plaza`)
  for (let k = 0; k < N * N; k++) if (Math.hypot(site.x - REACH + (k % N) * RES - plaza.x, site.z - REACH + Math.floor(k / N) * RES - plaza.z) < PLAZA) held[k] |= OPEN

  // The ground a path from the plaza can reach, before any house stands on it: no house goes over a river from the rest.
  const joined = new Uint8Array(N * N), open = [cell(plaza.x, plaza.z)]
  joined[open[0]] = 1
  while (open.length) {
    const k = open.pop(), i = k % N
    for (const [o, on] of [[k + 1, i < N - 1], [k - 1, i > 0], [k + N, k + N < N * N], [k - N, k >= N]]) if (on && ford[o] && !joined[o] && Math.abs(top[o] - top[k]) <= WALL * RES) { joined[o] = 1; open.push(o) }
  }

  const buildings = [], plots = [] // plots: the room kept for yards
  const L = TOWN_PROPS[kit.fence].size
  /** Room for a yard of one of `sizes` (fence lengths wide and deep) against the back or a side of house `b`, or null. */
  const plotFor = (b, sizes) => {
    const [across, along] = b.front.endsWith('x') ? [b.hz, b.hx] : [b.hx, b.hz]
    for (const [wide, deep] of sizes) for (const [turn, out] of [[Math.PI, along], [Math.PI / 2, across], [-Math.PI / 2, across]]) {
      const w = (wide * L) / 2, d = deep * L, yaw = b.looks + turn, spot = { x: b.x + Math.sin(yaw) * (out - 0.2), z: b.z + Math.cos(yaw) * (out - 0.2), yaw }, k = cell(spot.x + Math.sin(yaw) * 1.5, spot.z + Math.cos(yaw) * 1.5)
      if (k >= 0 && clear(spot, -w - 0.4, w + 0.4, 0.6, d + 0.4, HOUSE | ONWAY | OPEN | PATH | FENCED, top[k], 0.5 + 0.45 * Math.max(w, d))) return { spot, w, d, wide, deep }
    }
    return null
  }
  const PEN = L > 3 ? [[2, 2], [2, 1]] : [[3, 3], [3, 2], [2, 2], [3, 1], [2, 1]], YARDS = L > 3 ? [[2, 1], [1, 1]] : [[3, 2], [2, 2], [2, 1]]
  /** The best seat for a building: `near` how hard it is drawn to the plaza; `plot` the sizes of yard it wants, if any; `last` whether it may stand behind another, and in a swamp on its posts in the shallows. */
  const seat = (name, near, mirrored, grow, plot = null, last = false) => {
    const hill = last ? EDGE : HILL, ends = ONWAY | OPEN | (last ? PATH : 0), dry = (k) => good[k] || (last && biome === 'swamp' && ford[k] )
    const shop = SHOPS.includes(name)
    const id = `${biome}-${name}`, kind = kinds.get(id)
    if (!kind) throw new Error(`village: no building ${id}`)
    const hx = kind.hx * grow, hz = kind.hz * grow, face = [mirrored ? -kind.face[0] : kind.face[0], kind.face[1]], door = [(mirrored ? -1 : 1) * kind.door[0] * grow, kind.door[1] * grow], turn = Math.atan2(face[0], face[1]), copies = buildings.filter((b) => b.id === id)
    let best = null
    for (let gz = -hill; gz <= hill; gz += STEP) for (let gx = -hill; gx <= hill; gx += STEP) {
      const x = plaza.x + gx + among(-0.8, 0.8), z = plaza.z + gz + among(-0.8, 0.8), k = cell(x, z), far = Math.hypot(gx, gz)
      if (far > hill || k < 0 || !dry(k) || held[k] & (HOUSE | ONWAY | OPEN | PATH | FENCED) || copies.some((c) => Math.hypot(c.x - x, c.z - z) < APART)) continue
      const next = Math.min(...buildings.map((b) => Math.hypot(b.x - x, b.z - z) - Math.max(b.hx, b.hz) - Math.max(hx, hz)), 20)
      if (next < -3) continue
      const gap = among(1.2, 3)
      for (let t = 0; t < TURNS; t++) {
        const looks = ((t + among(-0.35, 0.35)) * 2 * Math.PI) / TURNS, spot = { x, z, yaw: looks - turn }
        const half = face[0] ? hx : hz, [dx, dz] = placeAt(spot, ...door), sin = Math.sin(looks), cos = Math.cos(looks), step = cell(dx + sin * 0.6, dz + cos * 0.6)
        if (step < 0 || !dry(step) || !joined[step]) continue
        const y = top[step] + (deep[step] && deep[step] + 0.1)
        let cliff = 0, low = 0, off = 0, seen = 0
        const fits = over(spot, -hx, hx, -hz, hz, 1, (o, u, v) => {
          if (o < 0 || held[o] & (HOUSE | ONWAY | OPEN | PATH | FENCED)) return false
          const back = half - (u * face[0] + v * face[1]), over = top[o] - y
          if (!dry(o)) return 2 * half - back < INTO && over > 1 // only its back may go into a cliff
          low = Math.min(low, over); off += Math.abs(over); seen++
          return over > -FALL && over < BANK + DIG * back
        }) && over(spot, -hx - gap, hx + gap, -hz - gap, hz + gap, 1.5, (o) => o < 0 || !(held[o] & HOUSE))
        if (!fits) continue
        // It looks straight out on a way or the plaza.
        let lane = -1
        for (let d = 0.25; d <= 11; d += 0.5) {
          const o = cell(dx + sin * d, dz + cos * d)
          if (o < 0 || !dry(o) || held[o] & (HOUSE | FENCED) || Math.abs(top[o] - y) > 0.25 + d * 0.4) break
          if (held[o] & ends) { lane = d; break }
        }
        if (lane < 2) continue
        const back = half + 1
        for (const across of [-0.6, 0, 0.6]) { const w = across * (face[0] ? hz : hx), o = cell(x - sin * back + cos * w, z - cos * back - sin * w); if (o >= 0 && !good[o] && top[o] > y + 1.5) cliff++ }
        const score = near * far + 0.8 * Math.abs(lane - 3) - 5 * cliff + 0.5 * Math.max(0, next - 5) + (5 * off) / seen + (shop ? (3 * far + 60) * 0.05 * (1 + (sin * gx + cos * gz) / (far + 1)) : 0) + rand() * 3
        if (best && score >= best.score) continue
        const yard = plot && plotFor({ x, z, looks, hx, hz, front: kind.front }, plot)
        if (plot && !yard && best && score + 12 >= best.score) continue
        best = { score: score + (plot && !yard ? 12 : 0), yard, id, name, x, z, y, low, yaw: spot.yaw, looks, hx, hz, height: kind.height * grow, scale: grow, mirrored, front: kind.front, door: [dx, dz], lane, cliff }
      }
    }
    if (!best) return false
    mark(best, -hx, hx, -hz, hz, HOUSE)
    const path = { x: best.door[0], z: best.door[1], yaw: best.looks }
    mark(path, -LANE / 2, LANE / 2, 0, best.lane + 0.5, PATH)
    const { score, yard, ...b } = best
    if (yard) { mark(yard.spot, -yard.w, yard.w, 0, yard.d, FENCED); plots.push({ b, ...yard }) }
    buildings.push(b)
    return true
  }
  for (const shop of SHOPS) if (!seat(shop, shop === 'inn' ? 1.2 : 0.8, false, 1, shop === 'handler' ? PEN : null)) throw new Error(`village: ${site.id} has no room for its ${shop}`)
  const want = 10 + Math.floor(rand() * 4), kindsOfHome = shuffled(HOMES[biome])
  for (let i = 0, tries = 0; i < want && tries < 40; tries++) {
    const name = kindsOfHome[tries % kindsOfHome.length], copy = buildings.filter((b) => b.name === name).length
    if (seat(name, 0.35, copy % 2 === 1, copy ? among(0.92, 1.06) : 1, plots.length < 6 && i % 2 === 0 ? YARDS : null)) i++
  }
  // Where the ground is too broken for enough of them, homes stand behind others, on the same path.
  for (let tries = 0; buildings.length < LEAST; tries++) {
    if (tries === 40) throw new Error(`village: ${site.id} has room for ${buildings.length} buildings`)
    const name = kindsOfHome[tries % kindsOfHome.length], copy = buildings.filter((b) => b.name === name).length
    seat(name, 0.35, copy % 2 === 1, copy ? among(0.92, 1.06) : 1, null, true)
  }

  const props = [], yards = plots.map(({ b, spot, w, d }) => ({ of: b.id, ...spot, w, d })), paths = []
  /** Stands a prop there if it has room, `loose` where it may touch a house or stand in the plaza. */
  const stand = (id, x, z, yaw, { bits = HOUSE | ONWAY | PATH | THING | OPEN | FENCED, rise = 0.3 + 0.35 * footOf(id).hx, scale = 1, room = 0.1 } = {}) => {
    const { hx, hz } = footOf(id), k = cell(x, z), spot = { x, z, yaw }
    if (k < 0 || !clear(spot, -hx * scale - room, hx * scale + room, -hz * scale - room, hz * scale + room, bits, top[k], rise)) return false
    mark(spot, -hx * scale, hx * scale, -hz * scale, hz * scale, THING)
    props.push({ id, x, z, yaw, r: Math.hypot(hx, hz) * scale, ...(scale === 1 ? {} : { scale }) })
    return true
  }
  const INNER = HOUSE | ONWAY | PATH | THING

  const village = { id: site.id, biome, x: plaza.x, z: plaza.z, y: plaza.y, plaza: { x: plaza.x, z: plaza.z, r: PLAZA }, buildings, paths, yards, props }
  return { village, furnish }

  function furnish(roads, signs) {
  const spotOf = (k) => [site.x - REACH + (k % N) * RES, site.z - REACH + Math.floor(k / N) * RES], ring = [[1, 0], [-1, 0], [0, 1], [0, -1]], beside = (k, bits, m) => ring.some(([a, b]) => { for (let d = 1; d <= m; d++) { const o = k + (b * N + a) * d; if (o >= 0 && o < N * N && held[o] & bits) return true } return false })
  for (let k = 0; k < N * N; k++) { held[k] &= ~PATH; if (good[k]) { const [x, z] = spotOf(k); if (roads.nearest(x, top[k], z, HALF_WIDTH + 0.3)) held[k] |= ONWAY | ROAD } }
  for (const s of signs) mark({ ...s, yaw: 0 }, -0.6, 0.6, -0.6, 0.6, THING)
  const laid = housePaths({ n: N, res: RES, x0: site.x - REACH, z0: site.z - REACH, top }, {
    doors: buildings.map((b) => ({ x: b.door[0], z: b.door[1], looks: b.looks })),
    shut: (k) => !ford[k] || (held[k] & (HOUSE | FENCED | THING)) !== 0,
    dear: (k) => (beside(k, HOUSE | FENCED | THING, 2) ? HUG : 0) + (good[k] ? 0 : WADE),
    goal: (k) => { const [x, z] = spotOf(k); return Math.hypot(x - plaza.x, z - plaza.z) < PLAZA - 0.8 || roads.nearest(x, top[k], z, HALF_WIDTH / 2) !== null },
  })
  laid.forEach((p, i) => { if (!p) throw new Error(`village: no path from ${site.id}'s ${buildings[i].name} to a road`) })
  paths.push(...laid)
  const near = new RoadLines({ roads: paths.map((p) => ({ ...p, half: PATH_HALF })), plazas: [] })
  for (let k = 0; k < N * N; k++) { const [x, z] = spotOf(k); if (near.nearest(x, null, z, HALF_WIDTH * 1.25)) held[k] |= PATH }

  // Each shop's sign beside its door, before anything else can take the room; if it must, on a bare way.
  for (const b of buildings.filter((o) => SHOPS.includes(o.name))) {
    const front = { x: b.door[0], z: b.door[1], yaw: b.looks }, spots = [1.2, 0.7, 0.35, 1.8, 2.4, 3, 4, 5].flatMap((v) => [1.4, 1.9, 2.4, 3, 3.8, 4.6, 5.6].flatMap((u) => [[u, v], [-u, v]]))
    if (![INNER, HOUSE | ROAD | PATH | THING].some((bits) => spots.some(([u, v]) => stand(`sign-${b.name}`, ...placeAt(front, u, v), b.looks, { bits, rise: 0.9, room: 0 })))) throw new Error(`village: no room for ${site.id}'s sign-${b.name}`)
  }

  // Yards: whole fence lengths round three sides, the house making the fourth. A pen or a whole yard has a gate, or a gap for one; the others have lost a length or two.
  const inside = { bits: INNER }
  for (const [nth, { b, spot, w, d, wide, deep }] of plots.entries()) {
    const pen = b.name === 'handler', whole = pen || rand() < 0.4, runs = []
    for (let i = 0; i < wide; i++) runs.push([-w + (i + 0.5) * L, d, 0])
    for (const s of [-1, 1]) for (let i = 0; i < deep; i++) runs.push([s * w, (i + 0.5) * L, Math.PI / 2])
    const way = Math.floor(rand() * (whole ? wide : runs.length))
    runs.forEach(([u, v, t], i) => {
      if ((i === way && !(whole && yardKit.gate)) || (!whole && rand() < 0.12)) return
      const id = i === way ? yardKit.gate : kit.fence, [x, z] = placeAt(spot, u, v), { hx, hz } = footOf(id), yaw = spot.yaw + t
      props.push({ id, x, z, yaw, r: L / 2 })
      mark({ x, z, yaw }, -hx, hx, -hz, hz, THING)
    })
    if (pen) for (const [id, u, v] of [['water-trough', -w + 1.4, 1.4], ['hay-bale', w - 1, d - 1.2], ['hay-bale', w - 2, d - 1]]) stand(id, ...placeAt(spot, u, v), spot.yaw + among(-0.3, 0.3), inside)
    else {
      if (yardKit.crop && nth % 2 === 0) for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) stand(yardKit.crop, ...placeAt(spot, -w + 0.9 + i * 0.6, d - 0.9 - row * 0.8), among(0, 6.28), { ...inside, room: 0, scale: among(0.9, 1.4) })
      for (const id of shuffled(yardKit.things).slice(0, 2)) for (let t = 0; t < 12; t++) if (stand(id, ...placeAt(spot, among(-w + 1, w - 1), among(1, d - 1)), spot.yaw + Math.PI + among(-0.4, 0.4), inside)) break
    }
  }

  // The well or statue in the plaza's middle, the rest of the market round its rim, looking in: the quest board first, as every town has one.
  const market = kit.market.filter(([id]) => !BY_HAND.includes(id)), [[centre]] = market
  stand(centre, plaza.x, plaza.z, among(0, 6.28), { bits: INNER })
  for (const [id, n] of market.slice(1).sort(([a], [b]) => (b === 'quest-board') - (a === 'quest-board'))) for (let i = 0; i < n; i++) for (let t = 0; t < (id === 'quest-board' ? 400 : 40); t++) {
    const a = among(0, 2 * Math.PI), r = PLAZA + among(-2.2, 1.5) + (t % 40) * 0.12
    if (stand(id, plaza.x + r * Math.sin(a), plaza.z + r * Math.cos(a), a + Math.PI + among(-0.2, 0.2), { bits: INNER, room: 0.35 })) break
  }

  // At each front: the inn's table, and things by the wall.
  for (const b of buildings) {
    const front = { x: b.door[0], z: b.door[1], yaw: b.looks }, half = b.front.endsWith('x') ? b.hz : b.hx, by = (id, u, v, turn = 0, opts) => stand(id, ...placeAt(front, u, v), b.looks + turn, { bits: INNER, ...opts })
    if (b.name === 'inn') for (const [u, v] of [[3.6, 2.4], [-3.6, 2.4], [4.4, 3], [-4.4, 3]]) if (by('inn-table', u, v)) break
    const pieces = shuffled(kit.clutter).slice(0, 1 + Math.floor(rand() * 2.4))
    for (const id of pieces) for (let t = 0; t < 8; t++) if (by(id, (rand() < 0.5 ? -1 : 1) * among(1.3, Math.max(1.6, half)), footOf(id).hz + among(0.3, 0.6), among(-0.25, 0.25), { room: 0 })) break
    if (rand() < 0.3) for (const side of [-1, 1]) if (by('bench', side * 2, 0.55)) break
    // A woodpile along a side wall.
    if (rand() < 0.35 && biome !== 'desert') { const wall = b.front.endsWith('x') ? b.hx : b.hz, side = rand() < 0.5 ? -1 : 1, out = side * (half + 1.05), [x, z] = [b.x + Math.cos(b.looks) * out, b.z - Math.sin(b.looks) * out]; if (wall > 2) stand(kit.woodpile[0], x, z, b.looks + kit.woodpile[1], { bits: INNER }) }
  }

  // Lamps beside the ways between the houses.
  const lamp = kit.market.map(([id]) => id).filter((id) => /lantern|torch/.test(id)).at(0)
  for (let t = 0, n = 0; t < 4000 && n < 4; t++) {
      const a = among(0, 2 * Math.PI), r = among(16, 38), x = plaza.x + r * Math.sin(a), z = plaza.z + r * Math.cos(a), k = cell(x, z)
      if (k < 0 || way[k] < WAY + 0.4 || way[k] > WAY + 1.2 || props.some((p) => p.id === lamp && Math.hypot(p.x - x, p.z - z) < 15)) continue
      if (stand(lamp, x, z, among(0, 6.28))) n++
  }
  }
}

/** `free(x, z, r)` tells whether something `r` metres round fits at (x, z) outside every village's houses, yards, paths, plaza and props; `trodden(x, z)` how many metres it is to the nearest house, path or plaza. */
export function villageRoom(villages) {
  const near = villages.map((v) => ({ v, paths: new RoadLines({ roads: v.paths.map((p) => ({ ...p, half: PATH_HALF })), plazas: [] }), reach: Math.max(PLAZA, ...v.buildings.map((b) => Math.hypot(b.x - v.x, b.z - v.z) + Math.hypot(b.hx, b.hz)), ...v.props.map((p) => Math.hypot(p.x - v.x, p.z - v.z) + p.r), ...v.yards.map((y) => Math.hypot(y.x - v.x, y.z - v.z) + y.w + y.d)) }))
  const off = (spot, u0, u1, v0, v1, x, z) => { const dx = x - spot.x, dz = z - spot.z, c = Math.cos(spot.yaw), s = Math.sin(spot.yaw), u = dx * c - dz * s, v = dx * s + dz * c; return Math.hypot(Math.max(u0 - u, 0, u - u1), Math.max(v0 - v, 0, v - v1)) }
  const pathOff = (paths, x, z, r) => (paths.nearest(x, null, z, (r * HALF_WIDTH) / PATH_HALF)?.off ?? Infinity) * (PATH_HALF / HALF_WIDTH) - PATH_HALF // metres to the edge of the nearest path, looked for `r` m round
  const trodden = (x, z) => near.reduce((d, { v, paths, reach }) => (Math.hypot(x - v.x, z - v.z) > reach + 12 ? d : Math.min(d, Math.max(0, Math.hypot(x - v.plaza.x, z - v.plaza.z) - v.plaza.r + 1), ...v.buildings.map((b) => off(b, -b.hx, b.hx, -b.hz, b.hz, x, z)), Math.max(0, pathOff(paths, x, z, 12)))), Infinity)
  const free = (x, z, r) => near.every(({ v, paths, reach }) => Math.hypot(x - v.x, z - v.z) > reach + r || (
    Math.hypot(x - v.plaza.x, z - v.plaza.z) > v.plaza.r + r
    && v.buildings.every((b) => off(b, -b.hx, b.hx, -b.hz, b.hz, x, z) > r)
    && pathOff(paths, x, z, r + PATH_HALF) > r
    && v.yards.every((y) => off(y, -y.w, y.w, 0, y.d, x, z) > r)
    && v.props.every((p) => Math.hypot(x - p.x, z - p.z) > p.r + r)))
  return { free, trodden }
}
