// Where the content planning page stands trees and boulders on a v19 pack. Three-free, and everything is drawn from the place alone, so a rebake that keeps the ground keeps what stands on it. Design: design/pocket/27-placing-content.md "Where to look at it".
import { hash2, noise2, smoothstep } from '../v16/noise.js'
import { BIOMES } from '../v19/world.js'

const at = (id) => BIOMES.findIndex((b) => b.name === id), SWAMP = at('swamp')
/** Per biome: metres between the places a tree may stand, and the least and most of them that hold one, from the bare patches to the thick ones. */
export const WOODS = { forest: [6.5, 0, 0.62], canyon: [9, 0.2, 0.75], jungle: [4.5, 0.15, 0.85], desert: [14, 0.2, 0.75], swamp: [6, 0.1, 0.75], snow: [7, 0.05, 0.7] }
/** Per biome: metres between the places a lone boulder may stand. */
const LONE = { forest: 34, canyon: 24, jungle: 38, desert: 30, swamp: 40, snow: 28 }
const LONE_SHARE = 0.55, WALL_GAP = 26 // the share of those that hold one where stones gather; metres between boulders set in walls
export const BOULDER = [2, 10] // metres across
const LEDGE = 1.6, WAY = 2.6, BANK = 0.6 // how far (m) a trunk of 1 m radius stands from a ledge and a way, a thicker one farther; how far over water ground is dry
const PALM = 6, SUNK = 0.3, MOSSLESS = 3, MOSSES = 4 // plant.js's kind of an oasis palm and how far it lowers one; MOSS_STATES (props/ragged/moss.js)
/** The room a tree keeps, as a share of its crown's radius: two trees stand no closer than their rooms together. Banyans keep whole crowns apart from each other. */
const ROOM = { tree: 0.5, banyan: 1.1 }
const BANYAN = 'jungle-banyan'

const roll = (x, z, salt) => hash2(Math.round(x * 100), Math.round(z * 100), salt) / 4294967296
const between = ([a, b], t) => a + (b - a) * t

function* grid(g, step, salt) {
  for (let j = Math.floor(g.z0 / step); j * step < g.z1; j++) for (let i = Math.floor(g.x0 / step); i * step < g.x1; i++) {
    yield [(i + hash2(i, j, g.seed * 1000 + salt) / 4294967296) * step, (j + hash2(i, j, g.seed * 1000 + salt + 1) / 4294967296) * step]
  }
}

/** The lowest and highest ground on a ring `r` round (x, z), and its height there. */
function footing(g, x, z, r) {
  const ys = [g.height(x, z)]
  for (let k = 0; k < 6; k++) ys.push(g.height(x + r * Math.cos(k * 1.0472), z + r * Math.sin(k * 1.0472)))
  return { y: ys[0], low: Math.min(...ys), high: Math.max(...ys) } // NaN anywhere makes all three fail every test
}

/** Every tree and boulder pack ground `g` (ground.js) could hold where `owns(x, z)`, before they are kept apart. `palms` is its trees.bin, `walls` its walk.json's, `picks` BIOME_TREES, `scales` TREE_SCALE, and `sizes` maps a tree's id to `{ crown, foot, deep }`: its crown's width, its trunk's radius at the ground and how far its foot runs down, at scale 1. */
export function candidates(g, owns, { palms, walls, picks, scales, sizes }) {
  const out = [], S = g.seed * 1000
  const tree = (id, biome, x, y, z) => { const scale = between(scales[id], roll(x, z, 3)); return { id, biome, x, y, z, yaw: roll(x, z, 2) * Math.PI * 2, scale, moss: biome === 'desert' ? MOSSLESS : Math.floor(roll(x, z, 4) * MOSSES), order: roll(x, z, 5), crown: (sizes[id].crown * scale) / 2 } }
  BIOMES.forEach(({ name }, b) => {
    const [step, least, most] = WOODS[name], ids = picks[name]
    for (const [x, z] of grid(g, step, 1400 + b * 10)) {
      if (!owns(x, z)) continue
      const p = g.at(x, z)
      if (!p || p.biome !== b) continue
      const thick = smoothstep(-0.45, 0.25, noise2(x / 85, z / 85, S + 420) + 0.5 * noise2(x / 27, z / 27, S + 421))
      if (roll(x, z, 6) > least + (most - least) * thick) continue
      const t = tree(ids[Math.floor(roll(x, z, 1) * ids.length)], name, x, 0, z), { foot, deep } = sizes[t.id], r = foot * t.scale
      if (p.edge < LEDGE + Math.max(0, r - 1) / 2 || p.way < WAY + Math.max(0, r - 1)) continue
      const f = footing(g, x, z, r)
      // The foot, which narrows to a point, must reach the ground all round it, and no bank may bury the trunk.
      if (!(f.y - f.low < 0.3 * deep * t.scale && f.high - f.y < 0.7 + 0.6 * r) || !(b === SWAMP ? f.y >= p.water - 0.75 : f.low >= Math.max(1.6 + BANK, p.water + 0.1))) continue
      t.y = f.y
      out.push(t)
    }
    for (const [x, z] of grid(g, LONE[name], 1500 + b * 10)) {
      if (!owns(x, z)) continue
      const p = g.at(x, z), size = between(BOULDER, roll(x, z, 11) ** 2.2)
      if (!p || p.biome !== b || p.edge < size * 0.35 || p.way < size * 0.6 + 1.2) continue
      if (roll(x, z, 12) > LONE_SHARE * (0.35 + 0.65 * smoothstep(-0.3, 0.35, noise2(x / 60, z / 60, S + 422)))) continue
      const f = footing(g, x, z, size * 0.4)
      if (f.high - f.low < size * 0.35 && f.low >= 1.6 && f.low >= p.water - 0.2 * size) out.push(boulder(name, x, f.low, z, size, false))
    }
  })
  for (let i = 0; i < palms.length; i += 5) if (palms[i + 4] === PALM && owns(palms[i], palms[i + 2])) out.push(tree(picks.coast[Math.floor(roll(palms[i], palms[i + 2], 1) * picks.coast.length)], 'coast', palms[i], palms[i + 1] + SUNK, palms[i + 2]))
  // A boulder half in a wall: [x, z, the way out of the wall (nx, nz), rim, drop, run], as walk.json lists the tall walls between two floors.
  for (const [wx, wz, nx, nz, rim, drop, run] of walls) {
    const size = Math.min(between([3, BOULDER[1]], roll(wx, wz, 21) ** 1.4), drop * 0.8), floor = rim - drop
    // The plan's run is not the drawn wall's, so its foot is where the drawn ground comes down to the floor.
    let far = 0
    while (far < run + 8 && !(Math.abs(g.height(wx + nx * far, wz + nz * far) - floor) < 1.2)) far += 0.5
    if (far >= run + 8) continue
    const x = wx + nx * (far - size * 0.12), z = wz + nz * (far - size * 0.12), fx = x + nx * size * 0.5, fz = z + nz * size * 0.5
    if (!owns(x, z) || roll(wx, wz, 22) > 0.4 || g.wayFrom(x, z) < size * 0.6 + 1.2) continue
    const front = g.at(fx, fz)
    if (!front) continue
    const y = Math.min(...[-0.9, 0, 0.9].map((a) => g.height(x + (nx * Math.cos(a) - nz * Math.sin(a)) * size * 0.45, z + (nz * Math.cos(a) + nx * Math.sin(a)) * size * 0.45)))
    if (Math.abs(y - floor) < 2 && y >= Math.max(1.6, front.water)) out.push(boulder(BIOMES[front.biome].name, x, y, z, size, true))
  }
  return out
}

const boulder = (biome, x, y, z, size, wall) => ({ id: 'boulder', biome, x, y, z, yaw: roll(x, z, 2) * Math.PI * 2, size, wall, order: roll(x, z, 5) })

/** What stands, of `list` (candidates of one pack or many): boulders first, then banyans, then the rest, each only where the ones before leave it room. Returns `{ trees, boulders }`. */
export function settle(list) {
  const cells = new Map(), CELL = 24, kept = [], rank = (o) => (o.id === 'boulder' ? 0 : o.id === BANYAN ? 1 : 2)
  const room = (o, other) => (o.id === 'boulder' ? (o.wall && other.wall ? WALL_GAP / 2 : o.size / 2) : o.crown * (o.id === BANYAN && other.id === BANYAN ? ROOM.banyan : ROOM.tree))
  const widest = Math.max(0, ...list.map((o) => Math.max(room(o, o), 0)))
  for (const o of [...list].sort((a, b) => rank(a) - rank(b) || a.order - b.order || a.x - b.x || a.z - b.z)) {
    const i = Math.floor(o.x / CELL), j = Math.floor(o.z / CELL), reach = Math.ceil((room(o, o) + widest) / CELL)
    let free = true
    for (let a = i - reach; a <= i + reach && free; a++) for (let b = j - reach; b <= j + reach && free; b++) free = (cells.get(`${a},${b}`) ?? []).every((k) => Math.hypot(k.x - o.x, k.z - o.z) >= (o.biome === 'coast' && k.biome === 'coast' ? 0 : room(o, k) + room(k, o)))
    if (!free) continue
    const key = `${i},${j}`
    cells.has(key) ? cells.get(key).push(o) : cells.set(key, [o])
    kept.push(o)
  }
  return { trees: kept.filter((o) => o.id !== 'boulder'), boulders: kept.filter((o) => o.id === 'boulder') }
}
