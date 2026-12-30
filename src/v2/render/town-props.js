// The towns' props (design/pocket/props/list.md): the shipped meshes
// (tools/props/gen/ship.mjs) and the few crafted in code (craft-props.js) set by the doors, round the clearing, beside
// the hitching rails and at the landing of every layers/towns.js town.
// `townPropSlots` reads the spots off today's layout and stands in for the
// slot list layoutTown will carry (design/pocket/props/placement.md).

import THREE from '../../three-instance.js'
import { TRADES, toWorld } from '../layers/trades.js'
import { boxesOverlap, TOWN } from '../layers/towns.js'
import { loadCritterGlb } from './critters.js'
import { ladderGeometries } from './gen-props.js'
import { CRAFTED } from './craft-props.js'

// Each prop's longest side in metres (list.md Size).
// A `from` prop is another's mesh under a `tint` multiplied over its map.
// A `glow` prop is self-lit at night and lights the ground (src/game/world/prop-glow.js).
const CANDLE = [1, 0.571, 0.133] // linear, the windows' (window-glow.js)
// A `cluster` prop is laid as a group of `n` [fewest, most] pieces of the kinds in `mix`, each `scale`d [least, most], the largest in the
// middle, and each other one with chance `stack` set on top of a larger one instead (src/game/world/town-props.js layCluster).
const FORAGE = { n: [3, 4], scale: [0.85, 1.2], stack: 0, mix: ['swamp-berry-basket', 'swamp-mushroom-basket', 'swamp-egg-basket'] }
export const TOWN_PROPS = {
  barrel: { size: 0.9 },
  crate: { size: 0.7 },
  'grain-sack': { size: 0.8 },
  'sack-pile': { size: 1.3 },
  bucket: { size: 0.4 },
  basket: { size: 0.5 },
  'clay-jar': { size: 0.8 },
  handcart: { size: 2.4 },
  'water-trough': { size: 1.8 },
  'town-signpost': { size: 2.4 },
  'sign-post': { size: 2.9 },
  'sign-board': { size: 1.4 },
  'quest-board': { size: 2.6 },
  'hay-bale': { size: 1.1 },
  'inn-table': { size: 2.0 },
  'herb-pots': { size: 1.1 },
  'crystal-cluster': { size: 1.2 },
  'drying-fish': { size: 0.5 },
  'crop-pumpkin': { size: 0.4 },
  'crop-cabbage': { size: 0.35 },
  'crop-carrot': { size: 0.3 },
  bench: { size: 1.6 },
  'forest-lantern-post': { size: 2.6, glow: { map: true, from: 0.64, to: 0.72, at: [-0.17, 0], color: CANDLE } },
  'forest-well': { size: 2.5 },
  'forest-stall': { size: 3.0 },
  'forest-bear-statue': { size: 2.2 },
  'forest-cider-press': { size: 1.8 },
  'forest-gate': { size: 1.8 },
  'forest-log-splitting': { size: 1.6 },
  'forest-laundry-rack': { size: 2.0 },
  'forest-garden-bed': { size: 2.2 },
  'forest-flower-tub': { size: 0.9 },
  'forest-beehives': { size: 1.6 },
  'forest-chicken-coop': { size: 1.8 },
  'swamp-heron-statue': { size: 2.8 },
  'swamp-glowcap-lantern': { size: 2.4, glow: { from: 0.41, to: 0.6, within: 0.16, at: [0.17, 0], color: [0.2, 0.55, 0.08], leaves: true } },
  'swamp-glowcap-post': { size: 2.5, glow: { from: 0.82, to: 1.05, within: 0.15, at: [0, 0], color: [0.2, 0.55, 0.08], leaves: true } },
  'swamp-fog-bell': { size: 2.4 },
  'swamp-bell-mallet': { size: 0.8 },
  'swamp-thatch-stall': { size: 3.0 },
  'swamp-rain-cistern': { size: 2.0 },
  'swamp-reed-bundles': { size: 1.6 },
  'swamp-fish-rack': { size: 2.2 },
  'swamp-scarecrow': { size: 2.0 },
  'swamp-berry-basket': { size: 0.5, cluster: FORAGE },
  'swamp-mushroom-basket': { size: 0.5, cluster: FORAGE },
  'swamp-egg-basket': { size: 0.5, cluster: FORAGE },
  'swamp-pickle-crock': { size: 0.6, cluster: { n: [3, 5], scale: [0.65, 1.25], stack: 0.3, mix: ['swamp-pickle-crock'] } },
  'swamp-wattle-gate': { size: 1.8 },
  'swamp-duck-house': { size: 1.8 },
  'jungle-spring': { size: 2.4 },
  'jungle-rain-frog': { size: 2.6 },
  'jungle-leaf-stall': { size: 2.8 },
  'jungle-torch': { size: 2.0, glow: { map: true, from: 0.78, to: 1, at: [0.04, 0.06], color: CANDLE } },
  'jungle-crystal-torch': { size: 2.2, glow: { from: 0.82, to: 1.05, within: 0.18, at: [0, 0], color: [0.9, 0.42, 0.06], leaves: false } },
  'jungle-coconut-heap': { size: 1.1 },
  'jungle-fruit-baskets': { size: 1.4 },
  'jungle-gourds': { size: 1.2 },
  'jungle-slit-drum': { size: 2.0 },
  'jungle-drum-beater': { size: 0.8 },
  'jungle-cane-press': { size: 2.0 },
  'jungle-hammock': { size: 3.0 },
  'desert-oasis-well': { size: 2.6 },
  'desert-tortoise': { size: 3.0 },
  'desert-bazaar-stall': { size: 2.8 },
  'desert-shade-canopy': { size: 3.6 },
  'desert-lantern': { size: 2.4, glow: { map: true, from: 0.525, to: 0.625, at: [0.146, 0.013], color: CANDLE } },
  'desert-brass-lantern': { size: 2.6, glow: { map: true, from: 0.68, to: 0.84, at: [0, 0], color: CANDLE } },
  'desert-rug-stack': { size: 1.5 },
  'desert-caravan-cart': { size: 3.4 },
  'desert-water-jars': { size: 1.3 },
  'desert-dye-vats': { size: 2.2 },
  'desert-spice-baskets': { size: 1.4 },
  'desert-tea-table': { size: 1.8 },
  'desert-gong': { size: 2.4 },
  'desert-gong-mallet': { size: 1.0 },
  'canyon-well': { size: 2.6 },
  'canyon-balanced-stones': { size: 3.4 },
  'canyon-stall': { size: 2.6 },
  'canyon-bread-oven': { size: 2.0 },
  'canyon-lantern-pillar': { size: 2.4, glow: { map: true, from: 0.81, to: 0.91, at: [0, 0], color: CANDLE } },
  'canyon-singing-stone': { size: 2.6 },
  'canyon-loom': { size: 2.2 },
  'canyon-pots': { size: 1.4 },
  'canyon-drying-slab': { size: 2.0 },
  'snow-well': { size: 2.8 },
  'snow-ice-dragon': { size: 2.8 },
  'snow-stall': { size: 2.6 },
  'snow-lantern-post': { size: 2.6, glow: { map: true, from: 0.55, to: 0.63, at: [0, 0.165], color: CANDLE } },
  'snow-stew-pot': { size: 1.7 },
  'snow-dragon-sled': { size: 2.4 },
  'snow-ski-stand': { size: 2.0 },
  'snow-blizzard-horn': { size: 2.2 },
  'snow-snowman': { size: 1.7 },
  'snow-woodpile': { size: 2.0 },
  'sign-inn': { size: 2.6 },
  'sign-trading-post': { size: 2.6 },
  'sign-alchemist': { size: 2.6 },
  'sign-enchanter': { size: 2.6 },
  'sign-handler': { size: 2.6 },
  mailbox: { size: 1.5 },
  'treasure-chest': { size: 0.9 },
  'forest-fence': { size: 2.5 },
  'swamp-fence': { size: 3.0 },
  'jungle-fence': { size: 3.0 },
  'jungle-bamboo-fence': { size: 2.5 },
  'jungle-gate': { size: 1.8 },
  'canyon-wall': { size: 2.5 },
  'snow-log-fence': { size: 2.5 },
  'desert-wall': { size: 4.0 },
  'forest-boat': { size: 5.0 },
  'forest-drying-rack': { size: 4.0 },
  'forest-woodpile': { size: 2.0 },
  'forest-chopping-block': { size: 0.8 },
  'swamp-flat-punt': { size: 4.5 },
  'jungle-outrigger-canoe': { size: 5.5 },
  'jungle-painted-dugout': { size: 4.5 },
  'jungle-drying-rack': { size: 3.0 },
  'jungle-fish-traps': { size: 1.6 },
  'desert-dhow': { size: 4.5 },
  'canyon-painted-boat': { size: 3.8 },
  'snow-longboat': { size: 4.5 },
  'net-pile': { size: 1.4 },
  'fish-crate': { size: 0.9 },
  'rope-coil': { size: 0.6 },
  // The shop benches stand indoors, for render/town-interior.js to load through loadProp; the keeper works from local -z.
  'bench-inn-bar': { size: 3.0 },
  'bench-alchemist': { size: 2.0 },
  'bench-enchanter': { size: 1.8 },
}
// Each biome's kit (list.md per coast): the fence that runs round the handler's pen, doorstep clutter, the door piece a house may take in place of its bench, the woodcutter's pile and its turn off the work's yaw, the market's [id, count]s round the clearing, and the landing's boats (one each) and its [id, count]s along the shore.
// The game (src/game/world/town-props.js) lays only the market and the clutter.
export const KITS = {
  forest: { fence: 'forest-fence', clutter: ['barrel', 'crate', 'sack-pile', 'bucket', 'basket', 'clay-jar', 'forest-flower-tub', 'hay-bale', 'herb-pots', 'forest-log-splitting'], door: null, trough: true, woodpile: ['forest-woodpile', Math.PI / 2], market: [['forest-well', 1], ['forest-bear-statue', 1], ['forest-cider-press', 1], ['forest-beehives', 1], ['forest-chicken-coop', 1], ['forest-laundry-rack', 1], ['forest-garden-bed', 1], ['forest-stall', 1], ['forest-lantern-post', 3], ['bench', 2], ['handcart', 1], ['quest-board', 1], ['inn-table', 1]], boats: ['forest-boat', 'forest-boat'], shore: [['forest-drying-rack', 1], ['net-pile', 1], ['fish-crate', 1], ['rope-coil', 1], ['barrel', 1], ['forest-lantern-post', 1]] },
  swamp: { fence: 'swamp-fence', clutter: ['barrel', 'crate', 'sack-pile', 'basket', 'swamp-pickle-crock', 'swamp-berry-basket'], door: 'swamp-rain-cistern', trough: false, woodpile: ['forest-woodpile', Math.PI / 2], market: [['swamp-heron-statue', 1], ['swamp-fog-bell', 1], ['swamp-bell-mallet', 1], ['swamp-thatch-stall', 1], ['swamp-mushroom-basket', 1], ['swamp-pickle-crock', 1], ['swamp-duck-house', 1], ['swamp-scarecrow', 1], ['swamp-glowcap-lantern', 3], ['swamp-reed-bundles', 2], ['bench', 2], ['handcart', 1], ['quest-board', 1], ['inn-table', 1]], boats: ['swamp-flat-punt', 'swamp-flat-punt'], shore: [['forest-drying-rack', 1], ['swamp-fish-rack', 1], ['swamp-scarecrow', 1], ['swamp-glowcap-post', 2], ['net-pile', 1], ['fish-crate', 1], ['rope-coil', 1]] },
  jungle: { fence: 'jungle-bamboo-fence', clutter: ['barrel', 'crate', 'sack-pile', 'basket', 'jungle-gourds', 'jungle-fruit-baskets'], door: 'jungle-hammock', trough: false, woodpile: ['forest-woodpile', Math.PI / 2], market: [['jungle-spring', 1], ['jungle-rain-frog', 1], ['jungle-slit-drum', 1], ['jungle-drum-beater', 1], ['jungle-leaf-stall', 1], ['jungle-cane-press', 1], ['jungle-fruit-baskets', 1], ['jungle-coconut-heap', 2], ['jungle-crystal-torch', 2], ['jungle-torch', 2], ['bench', 2], ['quest-board', 1], ['inn-table', 1]], boats: ['jungle-painted-dugout', 'jungle-outrigger-canoe'], shore: [['jungle-drying-rack', 1], ['jungle-fish-traps', 1], ['net-pile', 1], ['fish-crate', 1], ['rope-coil', 1], ['jungle-torch', 1]] },
  desert: { fence: 'desert-wall', clutter: ['barrel', 'crate', 'sack-pile', 'basket', 'desert-water-jars', 'desert-spice-baskets'], door: 'desert-water-jars', trough: true, woodpile: ['forest-woodpile', Math.PI / 2], market: [['desert-oasis-well', 1], ['desert-tortoise', 1], ['desert-gong', 1], ['desert-gong-mallet', 1], ['desert-bazaar-stall', 1], ['desert-shade-canopy', 1], ['desert-tea-table', 1], ['desert-dye-vats', 1], ['desert-spice-baskets', 1], ['desert-brass-lantern', 2], ['desert-lantern', 2], ['desert-rug-stack', 2], ['bench', 2], ['desert-caravan-cart', 1], ['quest-board', 1], ['inn-table', 1]], boats: ['desert-dhow'], shore: [['net-pile', 1], ['fish-crate', 1], ['rope-coil', 1], ['crate', 1], ['desert-lantern', 1]] },
  canyon: { fence: 'canyon-wall', clutter: ['barrel', 'crate', 'sack-pile', 'basket', 'canyon-pots'], door: 'canyon-bread-oven', trough: false, woodpile: ['forest-woodpile', Math.PI / 2], market: [['canyon-well', 1], ['canyon-stall', 1], ['canyon-lantern-pillar', 3], ['canyon-bread-oven', 1], ['canyon-balanced-stones', 1], ['canyon-singing-stone', 1], ['canyon-loom', 1], ['canyon-drying-slab', 1], ['canyon-pots', 1], ['bench', 2], ['handcart', 1], ['quest-board', 1], ['inn-table', 1]], boats: ['canyon-painted-boat'], shore: [['canyon-lantern-pillar', 1], ['net-pile', 1], ['fish-crate', 1], ['rope-coil', 1]] },
  snow: { fence: 'snow-log-fence', clutter: ['barrel', 'crate', 'sack-pile', 'bucket', 'basket', 'snow-ski-stand'], door: 'snow-ski-stand', trough: false, woodpile: ['snow-woodpile', 0], market: [['snow-well', 1], ['snow-stew-pot', 1], ['snow-stall', 1], ['snow-lantern-post', 3], ['snow-ice-dragon', 1], ['snow-blizzard-horn', 1], ['snow-snowman', 1], ['snow-woodpile', 1], ['snow-dragon-sled', 1], ['bench', 2], ['quest-board', 1], ['inn-table', 1]], boats: ['snow-longboat'], shore: [['net-pile', 1], ['rope-coil', 1], ['barrel', 1], ['snow-lantern-post', 1]] },
}
// The landing: the nearest waterline out of LANDING rays from the centre, at most `reach` m past the town's radius, whose ground rises under `fall` m over the `back` m inland of it. Its props stand where the ground is `lift` m over the water (wet) and falls under `tilt` m across them, the shore row `row` m inland.
const LANDING = { rays: 64, reach: 120, back: 6, fall: 2.5, lift: 0.3, tilt: 0.6, row: [3, 9] }
// The market ring outside the clearing's road, centre to slot: [nearest, farthest] metres.
const MARKET = [7, 13]
// towns.js's own SWELL_MIN, unexported: a way's drawn half-width over its nominal one at its narrowest.
const SWELL_MIN = 0.8

function hash(...ns) {
  let h = 2166136261
  for (const n of ns) h = Math.imul(h ^ Math.round(n * 100), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

function segDist(ax, az, bx, bz, x, z) {
  const ex = bx - ax, ez = bz - az
  const len2 = ex * ex + ez * ez
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / len2)) : 0
  return Math.hypot(x - ax - ex * t, z - az - ez * t)
}

/**
 * A town's props as [{ id, x, y, z, yaw, shore }], `shore` on the landing's. `foot[id]` is the prop's half
 * extents { hx, hz } in metres; `ground(x, z)` the live surface; `wet(x, z, h, shore)`
 * the towns' own water test (a `shore` spot may stand nearer); `level(x, z)`
 * the water's height or null. A spot is taken only clear of every building,
 * work, rail, way and prop already set, on dry ground that falls little across it.
 */
export function townPropSlots(town, { foot, ground, wet, level }) {
  const kit = KITS[town.biome]
  if (!kit) throw new Error(`townPropSlots: no kit for biome ${town.biome}`)
  const rand = hash(town.x, town.z, 4049)
  const taken = []
  const solids = [...town.buildings, ...town.works, ...town.posts].map((o) => o.box)
  const ways = [
    ...town.roads.map((pts) => ({ pts, half: TOWN.road.width / 2 / SWELL_MIN })),
    ...town.paths.map((p) => ({ pts: p.pts, half: TOWN.path.width / 2 / SWELL_MIN })),
  ]
  const out = []
  // `own` is a building whose box the spot may stand in: a doorstep sits on the box's porch margin. An 'authored' spot is layoutTown's own (a slot), already clear and dry; a 'shore' one may stand nearer the water on steeper ground (LANDING).
  const tryPut = (id, x, z, yaw, own = null, mode = null) => {
    const authored = mode === 'authored', shore = mode === 'shore'
    const tilt = shore ? LANDING.tilt : 0.35
    const { hx, hz } = foot[id]
    const box = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz }
    const r = Math.hypot(hx, hz)
    if (!authored) {
      if (Math.hypot(x - town.x, z - town.z) < TOWN.clearing.r + r) return false
      if (solids.some((b) => b !== own && boxesOverlap(box, b, 0.3))) return false
      if (taken.some((b) => boxesOverlap(box, b, 0.1))) return false
      for (const { pts, half } of ways) {
        for (let k = 1; k < pts.length; k++) if (segDist(pts[k - 1][0], pts[k - 1][2], pts[k][0], pts[k][2], x, z) < half + r + 0.2) return false
      }
    }
    const hs = [[0, 0], [hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]].map(([lx, lz]) => {
      const wx = x + lx * box.c + lz * box.s, wz = z - lx * box.s + lz * box.c
      const h = ground(wx, wz)
      return !authored && wet(wx, wz, h, shore) ? NaN : h
    })
    if (hs.some(Number.isNaN) || (!authored && Math.max(...hs) - Math.min(...hs) > tilt)) return false
    taken.push(box)
    out.push({ id, x, y: Math.min(...hs), z, yaw, shore })
    return true
  }

  // A yaw laying the prop's long side along (ax, az).
  const along = (id, ax, az) => (foot[id].hx >= foot[id].hz ? Math.atan2(-az, ax) : Math.atan2(ax, az))

  // The creature handler's pen on its yard slot: the biome's fence along the yard's back and two sides, each side a run of whole fences, the front (local +z) open.
  for (const p of town.slots) {
    if (p.kind !== 'pen') continue
    const id = kit.fence
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
    for (const [lx, lz, len, ux, uz] of [[0, -p.d / 2, p.w, 1, 0], [-p.w / 2, 0, p.d, 0, 1], [p.w / 2, 0, p.d, 0, 1]]) {
      const n = Math.max(1, Math.round(len / TOWN_PROPS[id].size))
      for (let k = 0; k < n; k++) {
        const u = ((k + 0.5) / n - 0.5) * len
        const x = p.x + (lx + ux * u) * c + (lz + uz * u) * s, z = p.z - (lx + ux * u) * s + (lz + uz * u) * c
        tryPut(id, x, z, along(id, ux * c + uz * s, uz * c - ux * s), null, 'authored')
      }
    }
  }

  // The woodcutter's pile on its work, turned so its long side runs along the work's x (the forest pile's logs lie along its mesh z), and the chopping block on the stump spot (TRADES.woodpile).
  for (const w of town.works) {
    if (w.kind !== 'woodpile') continue
    tryPut(kit.woodpile[0], w.x, w.z, w.yaw + kit.woodpile[1], null, 'authored')
    const [x, z] = toWorld(w.x, w.z, w.yaw, 0, TRADES.woodpile.stump)
    tryPut('forest-chopping-block', x, z, w.yaw + rand() * Math.PI * 2, null, 'authored')
  }

  // Doorsteps: a shop's sign at the door's wider side, then a little cluster against the front wall to one side of the door, both sides at an inn.
  // A stilt house's deck runs DECK_OUT past its walls a metre up, so its doorstep starts at the deck's edge.
  for (const b of town.buildings) {
    const d = b.plan.door
    const { porch, steps, stilts } = b.plan
    const hw = Math.max(d.width, porch ? porch.width : 0, steps ? steps.width : 0) / 2
    const front = b.plan.masses.reduce((z, m) => Math.max(z, m.cz + m.d / 2), -Infinity) + (stilts ? stilts.out : 0)
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw)
    const at = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c]
    // Each side's first free offset out from the door.
    const start = { [1]: hw + 0.4, [-1]: hw + 0.4 }
    if (b.sign !== undefined) {
      const id = `sign-${b.sign}`
      const side = d.x > 0 ? -1 : 1
      const { hx, hz } = foot[id]
      const [x, z] = at(d.x + side * (hw + 0.3 + hx), front + hz + 0.3)
      if (tryPut(id, x, z, b.yaw, b.box)) start[side] += 2 * hx + 0.2
    }
    if (b.role === 'innkeeper') {
      const side = d.x > 0 ? 1 : -1
      const { hx, hz } = foot.mailbox
      const [x, z] = at(d.x + side * (hw + 0.3 + hx), front + hz + 0.3)
      if (tryPut('mailbox', x, z, b.yaw, b.box)) start[side] += 2 * hx + 0.2
    }
    const sides = b.kind === 'inn' ? [1, -1] : [rand() < 0.5 ? 1 : -1]
    for (const side of sides) {
      let lx = d.x + side * start[side]
      const n = b.kind === 'inn' ? 3 : 1 + Math.floor(rand() * 3)
      for (let k = 0; k < n; k++) {
        const id = b.kind === 'inn' && k < 2 ? 'barrel' : kit.clutter[Math.floor(rand() * kit.clutter.length)]
        const { hx, hz } = foot[id]
        const yaw = b.yaw + (rand() - 0.5) * 1.2
        const half = Math.max(hx, hz)
        const [x, z] = at(lx + side * half, front + half + 0.1)
        if (tryPut(id, x, z, yaw, b.box)) lx += side * (2 * half + 0.1)
      }
    }
    if (b.kind !== 'hut' && rand() < 0.5) {
      const side = -sides[0]
      const id = kit.door && rand() < 0.5 ? kit.door : 'bench'
      const { hx, hz } = foot[id]
      const [x, z] = at(d.x + side * (start[side] + 0.1 + hx), front + hz + 0.15)
      tryPut(id, x, z, b.yaw, b.box)
    }
  }

  // The market round the clearing, each piece facing the hearth; a big town takes a second stall.
  const big = town.buildings.length > 12
  for (const [id, n] of kit.market.map(([id, n]) => [id, n + (big && id.endsWith('-stall') ? 1 : 0)])) {
    let placed = 0
    for (let tries = 0; tries < 40 && placed < n; tries++) {
      const a = rand() * Math.PI * 2
      const r = MARKET[0] + foot[id].hz + rand() * (MARKET[1] - MARKET[0])
      const x = town.x + Math.cos(a) * r, z = town.z + Math.sin(a) * r
      // Local +z toward the centre.
      if (tryPut(id, x, z, Math.atan2(town.x - x, town.z - z))) placed++
    }
  }

  // A trough at one end of each hitching rail, along it.
  for (const p of kit.trough ? town.posts : []) {
    const [[ax, az], [bx, bz]] = p.rail
    const len = Math.hypot(bx - ax, bz - az)
    const ux = (bx - ax) / len, uz = (bz - az) / len
    const reach = foot['water-trough'].hx + 0.6
    // Local +x along the rail.
    const yaw = Math.atan2(-uz, ux)
    tryPut('water-trough', bx + ux * reach, bz + uz * reach, yaw) || tryPut('water-trough', ax - ux * reach, az - uz * reach, yaw)
  }

  // The landing: the nearest waterline where the first boat beaches, bow to the water, then the other boats and the shore row beside it. A cliff coast has none.
  const lines = []
  for (let k = 0; k < LANDING.rays; k++) {
    const a = (k / LANDING.rays) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a)
    for (let d = TOWN.clearing.r; d < town.radius + LANDING.reach; d++) {
      const x = town.x + ux * d, z = town.z + uz * d
      const l = level(x, z), h = ground(x, z)
      if (l === null || h > l + LANDING.lift) continue
      if (ground(x - ux * LANDING.back, z - uz * LANDING.back) - h < LANDING.fall) lines.push({ d, x, z, ux, uz })
      break
    }
  }
  const beam = Math.max(...kit.boats.map((id) => Math.min(foot[id].hx, foot[id].hz)))
  // Boat k of the kit beached at the waterline, slid up the beach until it fits.
  const beach = (at, ux, uz, k) => {
    const id = kit.boats[k]
    const long = Math.max(foot[id].hx, foot[id].hz)
    const l = (k - (kit.boats.length - 1) / 2) * (2 * beam + 1.5)
    const yaw = along(id, ux, uz) + (rand() < 0.5 ? Math.PI : 0) + (rand() - 0.5) * 0.3
    for (let s = long + 0.3; s < long + 4; s += 0.5) if (tryPut(id, ...at(s, l), yaw, null, 'shore')) return true
    return false
  }
  for (const { x: wx, z: wz, ux, uz } of lines.sort((p, q) => p.d - q.d)) {
    const tx = -uz, tz = ux
    const at = (s, l) => [wx - ux * s + tx * l, wz - uz * s + tz * l]
    if (!beach(at, ux, uz, 0)) continue
    for (let k = 1; k < kit.boats.length; k++) beach(at, ux, uz, k)
    const span = ((kit.boats.length - 1) / 2) * (2 * beam + 1.5) + beam
    for (const [id, n] of kit.shore) {
      let placed = 0
      for (let tries = 0; tries < 20 && placed < n; tries++) {
        const side = rand() < 0.5 ? 1 : -1
        const [x, z] = at(LANDING.row[0] + rand() * (LANDING.row[1] - LANDING.row[0]), side * (span + 1 + rand() * 10))
        if (tryPut(id, x, z, along(id, tx, tz) + (rand() - 0.5) * 0.6, null, 'shore')) placed++
      }
    }
    break
  }
  return out
}

// Each shipped mesh, loaded once: under A-Frame's three a second load of a url still in flight hands back a map whose image is null (a `from` prop beside its source).
const sources = new Map()

/** One prop's mesh, shipped or crafted (craft-props.js, whose coarse tier nothing draws), scaled so the longest side is `size`: `{ geometry, map, foliage, tint, foot }`. */
export async function loadProp(id, { size, from = id, tint = 0xffffff } = TOWN_PROPS[id]) {
  let geometry, map, foliage
  if (CRAFTED[from]) {
    const c = await CRAFTED[from]()
    ;[geometry, map, foliage] = [c.geometries[0], c.maps[0], c.foliage]
  } else {
    if (!sources.has(from)) sources.set(from, loadCritterGlb(`gen-props/${from}.glb`))
    const pick = await sources.get(from)
    ;[geometry, map, foliage] = [ladderGeometries([pick])[0], pick.map, false]
  }
  const b = geometry.boundingBox
  const scale = size / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z)
  geometry.scale(scale, scale, scale)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  const box = geometry.boundingBox
  return {
    geometry,
    map,
    foliage,
    tint,
    // The slot box is centred on the origin, which loadCritterGlb set at the box centre.
    foot: { hx: Math.max(-box.min.x, box.max.x), hz: Math.max(-box.min.z, box.max.z), h: box.max.y },
  }
}

/** The share of a glow mask's depth in the alpha that `mapArray` keeps. */
export const MASK_KEEP = 0.75

// A map array: one layer per distinct map, stretched to `px` square (a crafted atlas is 2:1). A solid prop's map is made opaque, since the material cuts at alpha 0.5; one whose alpha is a glow mask (`glow`, tools/props/gen/window-mask.mjs) keeps it at MASK_KEEP of its depth, clear of the cut.
export function mapArray(maps, px) {
  const ctx = new OffscreenCanvas(px, px).getContext('2d', { willReadFrequently: true })
  const data = new Uint8Array(px * px * 4 * maps.length)
  maps.forEach(({ map, opaque, glow = false }, k) => {
    // The array samples rows top down, as a map that is not flipped does.
    if (map.flipY) throw new Error('TownProps: a flipped map would draw upside down from the array')
    ctx.clearRect(0, 0, px, px)
    ctx.drawImage(map.image, 0, 0, px, px)
    const rgba = ctx.getImageData(0, 0, px, px).data
    if (opaque) for (let i = 3; i < rgba.length; i += 4) rgba[i] = glow ? 255 - Math.round((255 - rgba[i]) * MASK_KEEP) : 255
    data.set(rgba, k * px * px * 4)
  })
  const tex = new THREE.DataArrayTexture(data, px, px, maps.length)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
