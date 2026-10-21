// The towns' props (design/pocket/props/list.md): the shipped remesh ladders
// (tools/props/gen/ship.mjs) and the few crafted in code (craft-props.js) set by the doors, round the clearing, beside
// the hitching rails and at the landing of every layers/towns.js town.
// `townPropSlots` reads the spots off today's layout and stands in for the
// slot list layoutTown will carry (design/pocket/props/placement.md).
//
// Each prop is stone to the walker (v2/walk.js addStone): a box of HIT times
// its footprint from the ground to its top, so she squeezes past a corner but
// not through the middle, and steps up onto anything under WALK.reach.

import THREE from '../../three-instance.js'
import { PROP_FADE_SECONDS, dissolvesOn, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '../../material.js'
import { TRADES, toWorld } from '../layers/trades.js'
import { boxesOverlap, TOWN } from '../layers/towns.js'
import { LOD_DEG, distAt, ladderTier, loadCritterGlb } from './critters.js'
import { PROP_RUNGS, PROP_STEPS, createGenPropMaterial, ladderBounds, ladderGeometries } from './gen-props.js'
import { LitterCards, cardPicture } from './litter-cards.js'
import { PropArena } from './prop-arena.js'
import { CRAFTED } from './craft-props.js'
import { TOWN_BANDS } from './towns.js'

// Each prop's longest side in metres (list.md Size) and how many tiers shipped: a remesh drops a tier no seal holds.
// A `from` prop is another's mesh under a `tint` multiplied over its map, card-less since a card bakes the bare map.
export const TOWN_PROPS = {
  barrel: { size: 0.9, tiers: 3 },
  crate: { size: 0.7, tiers: 3 },
  'grain-sack': { size: 0.8, tiers: 3 },
  bucket: { size: 0.4, tiers: 3 },
  basket: { size: 0.5, tiers: 3 },
  'clay-jar': { size: 0.8, tiers: 3 },
  handcart: { size: 2.4, tiers: 3 },
  trough: { size: 1.8, tiers: 3 },
  bench: { size: 1.6, tiers: 3 },
  'lantern-post': { size: 2.6, tiers: 3 },
  'forest-well': { size: 2.5, tiers: 2 },
  'forest-stall': { size: 3.0, tiers: 3 },
  'swamp-stall': { size: 3.0, tiers: 2 },
  'swamp-mooring-post': { size: 2.5, tiers: 3 },
  'swamp-reeds': { size: 1.6, tiers: 3 },
  'swamp-cistern': { size: 2.0, tiers: 3 },
  'jungle-stall': { size: 3.0, tiers: 3 },
  'jungle-torch': { size: 2.0, tiers: 3 },
  'jungle-coconuts': { size: 1.0, tiers: 2 },
  'jungle-hammock': { size: 3.0, tiers: 3 },
  'desert-well': { size: 2.5, tiers: 1 },
  'desert-stall': { size: 4.0, tiers: 3 },
  'desert-ramada': { size: 4.0, tiers: 3 },
  'desert-lantern': { size: 2.4, tiers: 3 },
  'desert-rugs': { size: 1.5, tiers: 3 },
  'desert-oxcart': { size: 3.5, tiers: 3 },
  'canyon-well': { size: 2.5, tiers: 1, card: false, from: 'desert-well', tint: 0xd8977c },
  'canyon-horno': { size: 2.0, tiers: 1 },
  'canyon-brazier': { size: 2.5, tiers: 3 },
  'snow-cauldron': { size: 1.5, tiers: 3 },
  'snow-sled': { size: 2.2, tiers: 3 },
  'snow-hide-frame': { size: 2.5, tiers: 2 },
  'snow-ski-rack': { size: 2.0, tiers: 3 },
  // The trade signs and the pen take no card (the 32 pictures are the kits'): past the coarse rung they hold the coarse mesh to the town's cull.
  'sign-tankard': { size: 2.6, tiers: 3, card: false },
  'sign-flask': { size: 2.6, tiers: 3, card: false },
  'sign-anvil': { size: 2.6, tiers: 3, card: false },
  'sign-crystal': { size: 2.6, tiers: 3, card: false },
  'sign-creature': { size: 2.6, tiers: 3, card: false },
  'bench-handler-pen': { size: 4.0, tiers: 3, card: false },
  // The landing's: card-less like the signs.
  'forest-boat': { size: 5.0, tiers: 3, card: false },
  'forest-drying-rack': { size: 4.0, tiers: 3, card: false },
  'forest-woodpile': { size: 2.0, tiers: 2, card: false },
  'forest-chopping-block': { size: 0.8, tiers: 3, card: false },
  'swamp-punt': { size: 4.5, tiers: 3, card: false },
  'swamp-net-rack': { size: 4.0, tiers: 3, card: false },
  'jungle-outrigger': { size: 6.0, tiers: 3, card: false },
  'jungle-dugout': { size: 4.5, tiers: 3, card: false },
  'jungle-drying-rack': { size: 3.0, tiers: 3, card: false },
  'desert-boat': { size: 5.5, tiers: 3, card: false },
  'fish-trap': { size: 1.0, tiers: 3, card: false },
  'rope-coil': { size: 0.6, tiers: 3, card: false },
  // The shop benches stand indoors, for render/town-interior.js to load through loadLadder; the keeper works from local -z.
  'bench-inn-bar': { size: 3.0, tiers: 3, card: false },
  'bench-alchemist': { size: 2.0, tiers: 3, card: false },
  'bench-enchanter': { size: 1.8, tiers: 3, card: false },
}
// Each biome's kit (list.md per coast): doorstep clutter, the door piece a house may take in place of its bench, the market's [id, count]s round the clearing, and the landing's boats (one each) and its [id, count]s along the shore.
const KITS = {
  forest: { clutter: ['barrel', 'crate', 'grain-sack', 'bucket', 'basket', 'clay-jar'], door: null, trough: true, market: [['forest-well', 1], ['forest-stall', 1], ['lantern-post', 3], ['bench', 2], ['handcart', 1]], boats: ['forest-boat', 'forest-boat'], shore: [['forest-drying-rack', 1], ['fish-trap', 2], ['rope-coil', 1], ['barrel', 1], ['lantern-post', 1]] },
  swamp: { clutter: ['barrel', 'crate', 'grain-sack', 'basket', 'clay-jar'], door: 'swamp-cistern', trough: false, market: [['swamp-stall', 1], ['swamp-mooring-post', 3], ['swamp-reeds', 2], ['bench', 2], ['handcart', 1]], boats: ['swamp-punt', 'swamp-punt'], shore: [['swamp-net-rack', 1], ['swamp-mooring-post', 2], ['fish-trap', 2], ['rope-coil', 1]] },
  jungle: { clutter: ['barrel', 'crate', 'grain-sack', 'basket', 'clay-jar'], door: 'jungle-hammock', trough: false, market: [['jungle-stall', 1], ['jungle-torch', 3], ['jungle-coconuts', 2], ['bench', 2]], boats: ['jungle-dugout', 'jungle-outrigger'], shore: [['jungle-drying-rack', 1], ['fish-trap', 2], ['rope-coil', 1], ['jungle-torch', 1]] },
  desert: { clutter: ['barrel', 'crate', 'grain-sack', 'basket', 'clay-jar'], door: null, trough: true, market: [['desert-well', 1], ['desert-stall', 1], ['desert-ramada', 1], ['desert-lantern', 3], ['desert-rugs', 2], ['bench', 2], ['desert-oxcart', 1]], boats: ['desert-boat'], shore: [['fish-trap', 2], ['rope-coil', 1], ['crate', 1], ['desert-lantern', 1]] },
  canyon: { clutter: ['barrel', 'crate', 'grain-sack', 'basket', 'clay-jar'], door: 'canyon-horno', trough: false, market: [['canyon-well', 1], ['desert-ramada', 1], ['canyon-brazier', 3], ['canyon-horno', 1], ['bench', 2], ['handcart', 1]], boats: ['forest-boat'], shore: [['canyon-brazier', 1], ['fish-trap', 2], ['rope-coil', 1]] },
  snow: { clutter: ['barrel', 'crate', 'grain-sack', 'bucket', 'basket'], door: 'snow-ski-rack', trough: false, market: [['snow-cauldron', 1], ['forest-stall', 1], ['lantern-post', 3], ['snow-hide-frame', 1], ['bench', 2], ['snow-sled', 1]], boats: ['forest-boat'], shore: [['fish-trap', 1], ['rope-coil', 1], ['barrel', 1]] },
}
// The landing: the nearest waterline out of LANDING rays from the centre, at most `reach` m past the town's radius, whose ground rises under `fall` m over the `back` m inland of it. Its props stand where the ground is `lift` m over the water (wet) and falls under `tilt` m across them, the shore row `row` m inland.
const LANDING = { rays: 64, reach: 120, back: 6, fall: 2.5, lift: 0.3, tilt: 0.6, row: [3, 9] }
// The market ring outside the clearing's road, centre to slot: [nearest, farthest] metres.
const MARKET = [7, 13]
// towns.js's own SWELL_MIN, unexported: a way's drawn half-width over its nominal one at its narrowest.
const SWELL_MIN = 0.8
// A walker solid's half extents over the prop's drawn ones.
const HIT = 0.65
// Metres per side of the solids' lookup grid.
const CELL = 8
// Spare instances for the tier a dissolving prop is leaving; past these a change pops.
const GHOSTS = 64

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
 * A town's props as [{ id, x, y, z, yaw }]. `foot[id]` is the prop's half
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
    out.push({ id, x, y: Math.min(...hs), z, yaw })
    return true
  }

  // The creature handler's pen on its yard slot.
  for (const p of town.slots) if (p.kind === 'pen') tryPut('bench-handler-pen', p.x, p.z, p.yaw, null, 'authored')

  // The woodcutter's pile on its work, its logs (the mesh's z) along the work's x, and the chopping block on the stump spot (TRADES.woodpile).
  for (const w of town.works) {
    if (w.kind !== 'woodpile') continue
    tryPut('forest-woodpile', w.x, w.z, w.yaw + Math.PI / 2, null, 'authored')
    const [x, z] = toWorld(w.x, w.z, w.yaw, 0, TRADES.woodpile.stump)
    tryPut('forest-chopping-block', x, z, w.yaw + rand() * Math.PI * 2, null, 'authored')
  }

  // The smithy's sign on the ground at its front corner, where render/trades.js hangs its board.
  for (const w of town.works) {
    if (w.sign === undefined) continue
    const id = `sign-${w.sign}`
    const S = TRADES.smithy
    const [x, z] = toWorld(w.x, w.z, w.yaw, -S.w / 2 - 0.3 - foot[id].hx, S.d / 2 + foot[id].hz + 0.2)
    tryPut(id, x, z, w.yaw, w.box)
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
    const reach = foot.trough.hx + 0.6
    // Local +x along the rail.
    const yaw = Math.atan2(-uz, ux)
    tryPut('trough', bx + ux * reach, bz + uz * reach, yaw) || tryPut('trough', ax - ux * reach, az - uz * reach, yaw)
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
  // A yaw laying the prop's long side along (ax, az).
  const along = (id, ax, az) => (foot[id].hx >= foot[id].hz ? Math.atan2(-az, ax) : Math.atan2(ax, az))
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

/** A shipped ladder's finest and coarsest tiers, each on its own map. */
async function shippedLadder(id, tiers) {
  const url = (k) => `gen-props/${id}-lod${k}.glb`
  const fine = await loadCritterGlb(url(1))
  const coarse = await loadCritterGlb(url(tiers), { origin: fine.origin })
  return { geometries: ladderGeometries([fine, coarse]), maps: [fine.map, coarse.map], foliage: false }
}

/** One prop's mesh tiers, shipped or crafted (craft-props.js), scaled so the longest side is `size`. */
export async function loadLadder(id, { size, tiers, from = id, tint = 0xffffff } = TOWN_PROPS[id]) {
  const { geometries, maps, foliage } = CRAFTED[from] ? await CRAFTED[from]() : await shippedLadder(from, tiers)
  const b = geometries[0].boundingBox
  const scale = size / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z)
  for (const g of geometries) {
    g.scale(scale, scale, scale)
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
  const box = geometries[0].boundingBox
  return {
    geometries,
    maps,
    foliage,
    tint,
    bounds: ladderBounds(geometries[0]),
    // The slot box is centred on the origin, which loadCritterGlb set at the box centre.
    foot: { hx: Math.max(-box.min.x, box.max.x), hz: Math.max(-box.min.z, box.max.z), h: box.max.y },
  }
}

/**
 * Every town's props as one PropArena over the prop rungs (gen-props.js
 * PROP_STEPS): fine mesh, coarse mesh, then a spun card on a LitterCards of
 * the towns' own (the shared one's 32 pictures are mostly spoken for). A tier
 * change dithers the two tiers past each other, and a prop crossing its cull
 * dithers in or out alone: bones.js `_crossFade`, the same fade slot.
 */
export class TownProps {
  /** `towns` is planTowns' list, `field.heightAt` the live ground, `layers` the authored layers (water and rivers). */
  static async create(scene, { towns, field, layers }) {
    const kits = [...new Set(towns.map((t) => t.biome))].map((b) => KITS[b])
    const signs = towns.flatMap((t) => [...t.buildings, ...t.works]).filter((o) => o.sign !== undefined).map((o) => `sign-${o.sign}`)
    const pens = towns.some((t) => t.slots.some((p) => p.kind === 'pen')) ? ['bench-handler-pen'] : []
    const piles = towns.some((t) => t.works.some((w) => w.kind === 'woodpile')) ? ['forest-woodpile', 'forest-chopping-block'] : []
    const used = new Set([...kits.flatMap((k) => [...k.clutter, k.door, ...k.market.map(([id]) => id), 'bench', 'trough', ...k.boats, ...k.shore.map(([id]) => id)]), ...signs, ...pens, ...piles])
    const ids = Object.keys(TOWN_PROPS).filter((id) => used.has(id))
    const ladders = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadLadder(id, TOWN_PROPS[id])])))
    return new TownProps(scene, { towns, field, layers, ladders })
  }

  constructor(scene, { towns, field, layers, ladders }) {
    const foot = Object.fromEntries(Object.entries(ladders).map(([id, l]) => [id, l.foot]))
    const ground = (x, z) => field.heightAt(x, z)
    const level = (x, z) => layers.waterLevelAt(x, z)
    // A shore spot may stand LANDING.lift over the water and on a river's bank.
    const wet = (x, z, h, shore) => {
      const l = level(x, z)
      if (l !== null && h < l + (shore ? LANDING.lift : 1.5)) return true
      const river = layers.paths.nearest(x, z, 'river')
      return river !== null && river.dist < (shore ? river.halfWidth + 1 : river.halfWidth * 3 + 4)
    }
    this.ids = Object.keys(ladders)
    const picks = this.ids.map((id) => ladders[id])
    const variantOf = Object.fromEntries(this.ids.map((id, v) => [id, v]))
    // A town's radius here reaches its landing.
    this.towns = towns.map((t) => {
      const slots = townPropSlots(t, { foot, ground, wet, level })
      return { x: t.x, z: t.z, radius: Math.max(t.radius, ...slots.map((s) => Math.hypot(s.x - t.x, s.z - t.z))), live: false, slots }
    })
    const slots = this.towns.flatMap((t) => t.slots)
    const counts = new Array(this.ids.length).fill(0)
    for (const s of slots) counts[variantOf[s.id]]++

    this.grid = new Map()
    for (const s of slots) {
      const { hx, hz, h } = foot[s.id]
      const solid = { x: s.x, z: s.z, c: Math.cos(s.yaw), s: Math.sin(s.yaw), hx: hx * HIT, hz: hz * HIT, y0: s.y, y1: s.y + h }
      const r = Math.hypot(solid.hx, solid.hz)
      for (let gx = Math.floor((s.x - r) / CELL); gx <= Math.floor((s.x + r) / CELL); gx++) {
        for (let gz = Math.floor((s.z - r) / CELL); gz <= Math.floor((s.z + r) / CELL); gz++) {
          const key = `${gx},${gz}`
          if (!this.grid.has(key)) this.grid.set(key, [])
          this.grid.get(key).push(solid)
        }
      }
    }
    this._span = new Float64Array(2)

    const pool = slots.length + GHOSTS
    this.cards = new LitterCards(pool)
    this.carded = this.ids.map((id) => TOWN_PROPS[id].card !== false)
    // A card-less kind's picture is never drawn; 0 fills its layer shift.
    this.picture = picks.map((l, v) => (this.carded[v] ? this.cards.addPicture(cardPicture('spun', l.bounds)) : 0))
    this.bounds = picks.map((l) => l.bounds)
    this.fineMaps = picks.map((l) => l.maps[0])
    const nv = this.ids.length
    this.cardTier = 2
    // Any one kind may be all near at once; the ghosts may all be one kind too.
    const cap = Math.max(...counts) + GHOSTS
    this.arena = new PropArena(
      pool,
      [0, 1].map((t) => ({ geometries: picks.map((l) => l.geometries[t]) })),
      [cap, cap],
      (t, v) => {
        // A crafted prop's thatch fringe is a cutout.
        const m = createGenPropMaterial({ foliage: picks[v].foliage, tint: picks[v].tint })
        m.map = picks[v].maps[t]
        return m
      },
      'v2-town-props',
      { cards: this.cards.meshes, cardBase: this.cardTier * nv }
    )
    this.tierIds = [0, 1, 2].map((t) => this.ids.map((_id, v) => (t < this.cardTier ? t * nv + v : this.cardTier * nv)))
    this.materials = [...new Set(this.arena.meshes.map((m) => m.material))]

    // Slot i of `this.slots` is arena instance i; the ghosts follow.
    this.slots = slots
    this.variant = Uint16Array.from(slots, (s) => variantOf[s.id])
    this.size = Float32Array.from(slots, (s) => TOWN_PROPS[s.id].size)
    this.tierAt = new Int8Array(pool).fill(-1)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3()
    slots.forEach((s, i) => {
      this.arena.addInstance(this.tierIds[0][this.variant[i]])
      this.arena.setMatrixAt(i, m.compose(p.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), one))
      this.arena.setLayerShiftAt(i, this.picture[this.variant[i]])
    })
    this.free = []
    for (let k = 0; k < GHOSTS; k++) this.free.push(this.arena.addInstance(this.tierIds[0][0]))
    // Dissolves in flight: { i, ghost, start, out } -- a ghost holding the tier `i` left, or (`out`) `i` itself dithering away before it hides. `fadeAt[i]` is its index.
    this.fades = []
    this.fadeAt = new Int32Array(pool).fill(-1)
    this._m = new THREE.Matrix4()

    this.group = new THREE.Group()
    this.group.name = 'town-props'
    this.group.add(this.arena, this.cards.group)
    scene.add(this.group)
  }

  get stats() {
    let drawn = 0
    for (let i = 0; i < this.slots.length; i++) if (this.tierAt[i] >= 0) drawn++
    return { slots: this.slots.length, drawn, fading: this.fades.length, cards: this.cards.stats.used }
  }

  setShown(on) {
    this.group.visible = on
  }

  // Stone to the walker (walk.js addStone): every prop solid over (x, z) as [bottom, top] into out. Small props count too: a bucket is a step, not clutter.
  columnAt(x, z, _minSize, out) {
    const list = this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`)
    if (list === undefined) return 0
    const cap = out.length >> 1
    let n = 0
    for (const w of list) {
      if (n >= cap) break
      const dx = x - w.x, dz = z - w.z
      if (Math.abs(dx * w.c - dz * w.s) > w.hx || Math.abs(dx * w.s + dz * w.c) > w.hz) continue
      out[n * 2] = w.y0
      out[n * 2 + 1] = w.y1
      n++
    }
    return n
  }

  blockTopAt(x, z) {
    const n = this.columnAt(x, z, 0, this._span)
    return n ? this._span[1] : -Infinity
  }

  /** Each prop of every town near (x, z) to its rung by distance, dissolving across each change. Every frame. */
  update(x, z) {
    const now = getPropClock()
    this._sweep(now)
    let i = 0
    for (const t of this.towns) {
      const n = t.slots.length
      const near = Math.hypot(t.x - x, t.z - z) <= t.radius + TOWN_BANDS.mid
      if (!near) {
        if (t.live) for (let k = i; k < i + n; k++) if (this.tierAt[k] >= 0) this._retire(k, now)
        t.live = false
        i += n
        continue
      }
      t.live = true
      for (let k = i; k < i + n; k++) {
        const s = this.slots[k]
        const d = Math.hypot(s.x - x, s.z - z)
        const cur = this.tierAt[k]
        let tier = ladderTier(distAt(this.size[k], LOD_DEG), PROP_STEPS, PROP_RUNGS, d, cur)
        if (d > TOWN_BANDS.mid) tier = PROP_RUNGS
        else if (tier >= this.cardTier && !this.carded[this.variant[k]]) tier = this.cardTier - 1
        if (tier === cur || (tier === PROP_RUNGS && cur < 0)) continue
        if (tier === PROP_RUNGS) this._retire(k, now)
        else this._enter(k, cur, tier, now)
      }
      i += n
    }
  }

  // Instance k to `tier` from `cur` (-1 hidden): a ghost dissolves out of the old tier, or k dissolves in from nothing.
  _enter(k, cur, tier, now) {
    const running = this.fadeAt[k]
    if (running >= 0) this._end(running)
    const v = this.variant[k]
    this.tierAt[k] = tier
    this.arena.setGeometryIdAt(k, this.tierIds[tier][v])
    this.arena.setVisibleAt(k, true)
    if (!dissolvesOn()) return
    if (cur >= 0) {
      if (!this.free.length) return
      const ghost = this.free.pop()
      this.arena.setMatrixAt(ghost, this.arena.getMatrixAt(k, this._m))
      this.arena.setLayerShiftAt(ghost, this.picture[v])
      this.arena.setGeometryIdAt(ghost, this.tierIds[cur][v])
      this.arena.setVisibleAt(ghost, true)
      setPropFadeTimerAt(this.arena, ghost, now, false)
      this._push({ i: k, ghost, start: now, out: false })
    } else this._push({ i: k, ghost: -1, start: now, out: false })
    setPropFadeTimerAt(this.arena, k, now, true)
  }

  // Instance k past its cull: dissolved out, then hidden by the sweep.
  _retire(k, now) {
    const running = this.fadeAt[k]
    if (running >= 0) this._end(running)
    this.tierAt[k] = -1
    if (!dissolvesOn()) return this.arena.setVisibleAt(k, false)
    setPropFadeTimerAt(this.arena, k, now, false)
    this._push({ i: k, ghost: -1, start: now, out: true })
  }

  _push(f) {
    this.fadeAt[f.i] = this.fades.length
    this.fades.push(f)
  }

  // Finish fade j: its ghost back to the pool, its instance solid or (faded out) hidden.
  _end(j) {
    const f = this.fades[j]
    if (f.ghost >= 0) {
      this.arena.setVisibleAt(f.ghost, false)
      this.free.push(f.ghost)
    }
    if (f.out) this.arena.setVisibleAt(f.i, false)
    setPropSolidAt(this.arena, f.i)
    this.fadeAt[f.i] = -1
    const last = this.fades.pop()
    if (j < this.fades.length) {
      this.fades[j] = last
      this.fadeAt[last.i] = j
    }
  }

  // Every fade whose window is up, a wrapped clock's included.
  _sweep(now) {
    let j = 0
    while (j < this.fades.length) {
      const age = now - this.fades[j].start
      if (age >= PROP_FADE_SECONDS || age < 0) this._end(j)
      else j++
    }
  }

  /** Photographs each prop's fine tier for its card. Once, with the renderer, at boot; until then a far prop draws nothing. */
  bakeCards(renderer) {
    this.ids.forEach((_id, v) => this.carded[v] && this.cards.bake(renderer, this.picture[v], this.arena.meshes[v].geometry, this.fineMaps[v], this.bounds[v], 'spun'))
  }

  dispose() {
    this.group.removeFromParent()
    this.arena.dispose()
    for (const m of this.materials) {
      m.map.dispose()
      m.dispose()
    }
    this.cards.dispose()
  }
}
