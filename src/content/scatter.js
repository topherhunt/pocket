// Where the content planning page stands trees and boulders on a v19 pack. Three-free, and everything is drawn from the place alone, so a rebake that keeps the ground keeps what stands on it. Design: design/pocket/27-placing-content.md "Where to look at it".
import { hash2, noise2, smoothstep } from '../v16/noise.js'
import { BIOMES } from '../v19/world.js'

const at = (id) => BIOMES.findIndex((b) => b.name === id), SWAMP = at('swamp')
/** Per biome: metres between the places a tree may stand, and the share of them that hold one in its barest and its thickest woods. */
export const WOODS = { forest: [3.1, 0.01, 1], canyon: [5.5, 0.1, 0.95], jungle: [3.4, 0.3, 1], desert: [5, 0.01, 0.72], swamp: [4.6, 0.12, 0.95], snow: [3.1, 0.01, 1] }
const CLUMPY = new Set(['forest', 'snow']) // woods of dense stands and bare clearings, with little between
/** How much likelier a tree is within VERGE m of a way, so that woods line the paths; how much of a wood's thickness is its room's, the rest being patches and clearings within it. */
const LINED = 0.2, VERGE = 9, ROOMLY = 0.55
/** Trees that stand deep in swamp water, off the rooms' floors, by how many times their mesh's size: metres between the places for one, the share that hold one, and the least depth. */
export const GIANT = { 'mangrove-stilt': [1.7, 2.5], 'dead-claw-mossy': [1.7, 2.4] }
const GIANTS = [13, 0.6, 1]
/** Palms on the coast: metres between the places for one, how far inland they reach, and the share that stand by biome where not all do. */
const PALMS = 3.4, INLAND = 10, PALM_SHARE = { desert: 0.5, snow: 0 }
const BANYANS = 0.2, CLAWS = 0.25 // the share of the jungle's trees that try to be a banyan, and of the desert's that are claws, the rest cactuses
/** Per biome: metres between the places a boulder may stand; STONY is the share of them that hold one where stones gather. */
const STONES = { forest: 10, canyon: 8, jungle: 10, desert: 2, swamp: 10, snow: 9 }
const STONY = 0.8
const BALD = 0.2, BARE = 0.03 // the share of a snow region's climb, from where its snow starts to its peak, over which its trees thin out to none, and the share at the very top that has none
const CLIMB = 10 // metres a snow region must climb to have a peak at all
/** How far stones gather at (x, z), 0 to 1: loosely, but in the desert in tight heaps with bare sand between. */
const stony = (S, biome, x, z) => (biome === 'desert' ? smoothstep(0.4, 0.42, noise2(x / 34, z / 34, S + 422) + 0.35 * noise2(x / 110, z / 110, S + 426)) : 0.35 + 0.65 * smoothstep(-0.3, 0.35, noise2(x / 60, z / 60, S + 422)))
export const BOULDER = [2, 10] // metres across
const LEDGE = 1.6, WAY = 3, BANK = 0.6 // how far (m) a trunk of 1 m radius stands from a ledge and a way, a thicker one farther; how far over water ground is dry
const PALM = 6, SUNK = 0.3, MOSSLESS = 3, MOSSES = 4 // plant.js's kind of an oasis palm and how far it lowers one; MOSS_STATES (props/ragged/moss.js)
/** The room a tree keeps, as a share of its crown's radius: two trees stand no closer than their rooms together. Banyans keep whole crowns apart from each other. */
const ROOM = { tree: 0.5, kapok: 0.36, banyan: 1.1 }
const BANYAN = 'jungle-banyan'

/** `(x, z, y)` to how far up the climb of its snow region it is, 0 where that region's snow starts and 1 at its peak, or always 0 in one too flat to have a peak. `grounds` are the packs' (ground.js), `owns[i](x, z)` what the i-th draws; a region is snowy floor within JOIN cells of its own. */
export function snowClimb(grounds, owns) {
  const CELL = 8, JOIN = 3, snow = at('snow'), cells = new Map(), key = (i, j) => `${i},${j}`
  grounds.forEach((g, k) => {
    for (let z = Math.ceil(g.z0 / CELL) * CELL; z < g.z1; z += CELL) for (let x = Math.ceil(g.x0 / CELL) * CELL; x < g.x1; x += CELL) {
      if (!owns[k](x, z) || g.at(x, z)?.biome !== snow) continue
      const y = g.height(x, z)
      if (Number.isFinite(y)) cells.set(key(x / CELL, z / CELL), { i: x / CELL, j: z / CELL, y, region: null })
    }
  })
  for (const first of cells.values()) {
    if (first.region) continue
    const region = first.region = { low: Infinity, high: -Infinity }, queue = [first]
    while (queue.length) {
      const { i, j, y } = queue.pop()
      region.low = Math.min(region.low, y); region.high = Math.max(region.high, y)
      for (let a = i - JOIN; a <= i + JOIN; a++) for (let b = j - JOIN; b <= j + JOIN; b++) { const c = cells.get(key(a, b)); if (c && !c.region) { c.region = region; queue.push(c) } }
    }
  }
  const regionAt = (x, z) => {
    let best = null, d = Infinity
    for (let a = -JOIN; a <= JOIN; a++) for (let b = -JOIN; b <= JOIN; b++) { const c = cells.get(key(Math.round(x / CELL) + a, Math.round(z / CELL) + b)), e = c ? Math.hypot(c.i * CELL - x, c.j * CELL - z) : Infinity; if (e < d) { d = e; best = c.region } }
    return best
  }
  const climb = (x, z, y) => { const at = regionAt(x, z); return at && at.high - at.low >= CLIMB ? Math.min(1, Math.max(0, (y - at.low) / (at.high - at.low))) : 0 }
  return climb
}

const roll = (x, z, salt) => hash2(Math.round(x * 100), Math.round(z * 100), salt) / 4294967296
const between = ([a, b], t) => a + (b - a) * t

function* grid(g, step, salt) {
  for (let j = Math.floor(g.z0 / step); j * step < g.z1; j++) for (let i = Math.floor(g.x0 / step); i * step < g.x1; i++) {
    yield [(i + hash2(i, j, g.seed * 1000 + salt) / 4294967296) * step, (j + hash2(i, j, g.seed * 1000 + salt + 1) / 4294967296) * step]
  }
}

/** How wooded (x, z) is, 0 to 1: rooms run from open to deep wood, neighbours mostly alike, with patches and clearings inside each, sharp ones in the CLUMPY woods. The desert is bare but for tight stands. */
function thickness(S, biome, x, z, [rx, rz]) {
  if (biome === 'desert') return smoothstep(0.28, 0.44, noise2(x / 30, z / 30, S + 423) + 0.35 * noise2(x / 110, z / 110, S + 424))
  const room = smoothstep(-0.5, 0.35, noise2(rx / 130, rz / 130, S + 420) + 0.5 * (roll(rx, rz, 7) - 0.5)), n = noise2(x / 24, z / 24, S + 421)
  if (CLUMPY.has(biome)) return Math.sqrt(room) * smoothstep(-0.2, 0.08, n)
  const patch = smoothstep(-0.4, 0.1, n)
  return room * (ROOMLY + (1 - ROOMLY) * patch) * (patch > 0.05 ? 1 : 0.2)
}

/** Which of its biome's trees stands at (x, z): in the swamp mangroves by the water and claws away from it. */
function kindAt(name, ids, x, z, p) {
  const t = roll(x, z, 1)
  if (name === 'swamp') return t < 0.95 - 0.9 * smoothstep(2, 12, p.pool) ? 'mangrove-stilt' : 'dead-claw-mossy'
  if (name === 'jungle') return t < BANYANS ? BANYAN : 'jungle-kapok'
  if (name === 'desert') return t < CLAWS ? 'dead-claw-mossy' : 'candelabra-1'
  return ids[Math.floor(t * ids.length)]
}

/** The lowest and highest ground on a ring `r` round (x, z), and its height there. */
function footing(g, x, z, r) {
  const ys = [g.height(x, z)]
  for (let k = 0; k < 6; k++) ys.push(g.height(x + r * Math.cos(k * 1.0472), z + r * Math.sin(k * 1.0472)))
  return { y: ys[0], low: Math.min(...ys), high: Math.max(...ys) } // NaN anywhere makes all three fail every test
}

/** Every tree and boulder pack ground `g` (ground.js) could hold where `owns(x, z)`, before they are kept apart. `peak(x, z, y)` is how far up its snow region's climb a place is, 0 to 1, `palms` is its trees.bin, `picks` BIOME_TREES, `scales` TREE_SCALE, and `sizes` maps a tree's id to `{ crown, foot, deep }`: its crown's width, its trunk's radius at the ground and how far its foot runs down, at scale 1. */
export function candidates(g, owns, { peak, palms, picks, scales, sizes }) {
  const out = [], S = g.seed * 1000
  const tree = (id, biome, x, y, z, range = scales[id]) => { const scale = between(range, roll(x, z, 3)); return { id, biome, x, y, z, yaw: roll(x, z, 2) * Math.PI * 2, scale, moss: biome === 'desert' ? MOSSLESS : Math.floor(roll(x, z, 4) * MOSSES), order: roll(x, z, 5), crown: (sizes[id].crown * scale) / 2 } }
  BIOMES.forEach(({ name }, b) => {
    const [step, least, most] = WOODS[name], ids = picks[name]
    for (const [x, z] of grid(g, step, 1400 + b * 10)) {
      if (!owns(x, z)) continue
      const p = g.at(x, z)
      if (!p || p.biome !== b) continue
      const thick = thickness(S, name, x, z, p.room) * (1 + LINED * (p.way < VERGE ? 1 : 0))
      if (roll(x, z, 6) > least + (most - least) * thick) continue
      const t = tree(kindAt(name, ids, x, z, p), name, x, 0, z), { foot, deep } = sizes[t.id], r = foot * t.scale
      if (p.edge < LEDGE + Math.max(0, r - 1) / 2 || p.way < WAY + Math.max(0, r - 1)) continue
      const f = footing(g, x, z, r)
      // The foot, which narrows to a point, must reach the ground all round it, and no bank may bury the trunk.
      if (!(f.y - f.low < 0.3 * deep * t.scale && f.high - f.y < 0.7 + 0.6 * r) || !(b === SWAMP ? f.y >= p.water - 0.75 : f.low >= Math.max(1.6 + BANK, p.water + 0.1))) continue
      if (name === 'snow' && roll(x, z, 8) < (peak(x, z, f.y) - 1 + BALD) / (BALD - BARE)) continue
      t.y = f.y
      out.push(t)
    }
    for (const [x, z] of grid(g, STONES[name], 1500 + b * 10)) {
      if (!owns(x, z)) continue
      const p = g.at(x, z), size = between(BOULDER, roll(x, z, 11) ** 0.7)
      if (!p || p.biome !== b || p.way < size * 0.6 + 1.2) continue
      if (roll(x, z, 12) > STONY * stony(S, name, x, z)) continue
      const f = footing(g, x, z, size * 0.4)
      // Beside a wall it may cut into it, so only ground that falls well away rules it out there.
      const wall = p.edge < size / 2
      if (f.y - f.low < size * (wall ? 0.5 : 0.35) && (wall || f.high - f.y < size * 0.35) && f.low >= 1.6 && f.low >= p.water - 0.2 * size) out.push(boulder(name, x, f.low, z, size, wall))
    }
  })
  for (const [x, z] of grid(g, GIANTS[0], 1600)) {
    const p = owns(x, z) && g.shore(x, z)
    if (!p || p.biome !== SWAMP || p.water === -Infinity || p.sea < INLAND || roll(x, z, 6) > GIANTS[1]) continue
    const id = roll(x, z, 1) < 0.5 ? 'mangrove-stilt' : 'dead-claw-mossy', t = tree(id, 'swamp', x, 0, z, GIANT[id]), { foot, deep } = sizes[id], r = foot * t.scale
    if (g.wayFrom(x, z) < WAY + r) continue
    const f = footing(g, x, z, r)
    // It stands at the water, its foot running down to the bed.
    t.y = Math.max(f.y, p.water - 0.35 * t.scale)
    if (p.water - f.y < GIANTS[2] || t.y - f.low > 0.65 * deep * t.scale || f.high > p.water) continue
    out.push({ ...t, giant: true })
  }
  for (const [x, z] of grid(g, PALMS, 1700)) {
    const s = owns(x, z) && g.shore(x, z)
    if (!s || s.sea <= 0 || s.sea > INLAND) continue
    if (roll(x, z, 6) > (PALM_SHARE[BIOMES[s.biome].name] ?? 1) * 0.85 * smoothstep(0, 0.25, noise2(x / 22, z / 22, S + 425))) continue
    const f = footing(g, x, z, 0.8), t = tree(picks.coast[Math.floor(roll(x, z, 1) * picks.coast.length)], 'coast', x, f.y, z)
    if (f.low >= 0.3 && f.high - f.low < 1.1 && g.wayFrom(x, z) >= WAY) out.push(t)
  }
  for (let i = 0; i < palms.length; i += 5) if (palms[i + 4] === PALM && owns(palms[i], palms[i + 2])) out.push({ ...tree(picks.coast[Math.floor(roll(palms[i], palms[i + 2], 1) * picks.coast.length)], 'coast', palms[i], palms[i + 1] + SUNK, palms[i + 2]), oasis: true })
  return out
}

const boulder = (biome, x, y, z, size, wall) => ({ id: 'boulder', biome, x, y, z, yaw: roll(x, z, 2) * Math.PI * 2, size, wall, order: roll(x, z, 5) })

/** What stands, of `list` (candidates of one pack or many): boulders first, then banyans and the swamp's giants, then the rest, each only where the ones before leave it room. Returns `{ trees, boulders }`. */
export function settle(list) {
  const cells = new Map(), CELL = 24, kept = [], rank = (o) => (o.id === 'boulder' ? 0 : o.id === BANYAN || o.giant ? 1 : 2)
  const room = (o, other) => (o.id === 'boulder' ? o.size / 2 : o.crown * (o.id === BANYAN && other.id === BANYAN ? ROOM.banyan : o.id === 'jungle-kapok' ? ROOM.kapok : ROOM.tree))
  const widest = Math.max(0, ...list.map((o) => Math.max(room(o, o), 0)))
  for (const o of [...list].sort((a, b) => rank(a) - rank(b) || a.order - b.order || a.x - b.x || a.z - b.z)) {
    const i = Math.floor(o.x / CELL), j = Math.floor(o.z / CELL), reach = Math.ceil((room(o, o) + widest) / CELL)
    let free = true
    for (let a = i - reach; a <= i + reach && free; a++) for (let b = j - reach; b <= j + reach && free; b++) free = (cells.get(`${a},${b}`) ?? []).every((k) => Math.hypot(k.x - o.x, k.z - o.z) >= (o.oasis && k.oasis ? 0 : room(o, k) + room(k, o)))
    if (!free) continue
    const key = `${i},${j}`
    cells.has(key) ? cells.get(key).push(o) : cells.set(key, [o])
    kept.push(o)
  }
  return { trees: kept.filter((o) => o.id !== 'boulder'), boulders: kept.filter((o) => o.id === 'boulder') }
}
