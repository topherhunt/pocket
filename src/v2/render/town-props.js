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
import { createPropMaterial } from '../../material.js'
import { TRADES, toWorld } from '../layers/trades.js'
import { boxesOverlap, TOWN } from '../layers/towns.js'
import { loadCritterGlb } from './critters.js'
import { ladderGeometries } from './gen-props.js'
import { CRAFTED } from './craft-props.js'
import { TOWN_BANDS } from './town-bands.js'

// Each prop's longest side in metres (list.md Size) and how many tiers shipped: a remesh drops a tier no seal holds.
// A `from` prop is another's mesh under a `tint` multiplied over its map.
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
  'canyon-well': { size: 2.5, tiers: 1, from: 'desert-well', tint: 0xd8977c },
  'canyon-horno': { size: 2.0, tiers: 1 },
  'canyon-brazier': { size: 2.5, tiers: 3 },
  'snow-cauldron': { size: 1.5, tiers: 3 },
  'snow-sled': { size: 2.2, tiers: 3 },
  'snow-hide-frame': { size: 2.5, tiers: 2 },
  'snow-ski-rack': { size: 2.0, tiers: 3 },
  'sign-tankard': { size: 2.6, tiers: 3 },
  'sign-flask': { size: 2.6, tiers: 3 },
  'sign-anvil': { size: 2.6, tiers: 3 },
  'sign-crystal': { size: 2.6, tiers: 3 },
  'sign-creature': { size: 2.6, tiers: 3 },
  'sign-sack': { size: 2.6, tiers: 3 },
  mailbox: { size: 1.5, tiers: 3 },
  'bench-handler-pen': { size: 4.0, tiers: 3 },
  'forest-boat': { size: 5.0, tiers: 3 },
  'forest-drying-rack': { size: 4.0, tiers: 3 },
  'forest-woodpile': { size: 2.0, tiers: 2 },
  'forest-chopping-block': { size: 0.8, tiers: 3 },
  'swamp-punt': { size: 4.5, tiers: 3 },
  'swamp-net-rack': { size: 4.0, tiers: 3 },
  'jungle-outrigger': { size: 6.0, tiers: 3 },
  'jungle-dugout': { size: 4.5, tiers: 3 },
  'jungle-drying-rack': { size: 3.0, tiers: 3 },
  'desert-boat': { size: 5.5, tiers: 3 },
  'fish-trap': { size: 1.0, tiers: 3 },
  'rope-coil': { size: 0.6, tiers: 3 },
  // The shop benches stand indoors, for render/town-interior.js to load through loadLadder; the keeper works from local -z.
  'bench-inn-bar': { size: 3.0, tiers: 3 },
  'bench-alchemist': { size: 2.0, tiers: 3 },
  'bench-enchanter': { size: 1.8, tiers: 3 },
}
// Each biome's kit (list.md per coast): doorstep clutter, the door piece a house may take in place of its bench, the market's [id, count]s round the clearing, and the landing's boats (one each) and its [id, count]s along the shore.
export const KITS = {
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
// A site's tier by the distance to its edge: lod1 within `near`, the coarse tier within `mid`, none past; both merged from `prebuild` and freed past `evict`.
export const PROP_BANDS = { near: TOWN_BANDS.near, mid: TOWN_BANDS.mid, hysteresis: TOWN_BANDS.hysteresis, prebuild: TOWN_BANDS.prebuild, evict: TOWN_BANDS.evict }
// Each tier's map-array layer side in pixels: the shipped maps are 512, and the coarse tier is never seen near.
export const MAP_PX = [512, 256]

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

// Each source's tiers, loaded once: under A-Frame's three a second load of a url still in flight hands back a map whose image is null (canyon-well beside desert-well).
const sources = new Map()

/** A shipped ladder's finest and coarsest tiers, each on its own map. */
async function shippedLadder(id, tiers) {
  const key = `${id}/${tiers}`
  if (!sources.has(key)) {
    const url = (k) => `gen-props/${id}-lod${k}.glb`
    sources.set(key, loadCritterGlb(url(1)).then(async (fine) => [fine, await loadCritterGlb(url(tiers), { origin: fine.origin })]))
  }
  const [fine, coarse] = await sources.get(key)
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
    // The slot box is centred on the origin, which loadCritterGlb set at the box centre.
    foot: { hx: Math.max(-box.min.x, box.max.x), hz: Math.max(-box.min.z, box.max.z), h: box.max.y },
  }
}

// A tier's map array: one layer per distinct map, stretched to `px` square (a crafted atlas is 2:1). A solid prop's map is made opaque, since the material cuts at alpha 0.5.
export function mapArray(maps, px) {
  const ctx = new OffscreenCanvas(px, px).getContext('2d', { willReadFrequently: true })
  const data = new Uint8Array(px * px * 4 * maps.length)
  maps.forEach(({ map, opaque }, k) => {
    // The array samples rows top down, as a map that is not flipped does.
    if (map.flipY) throw new Error('TownProps: a flipped map would draw upside down from the array')
    ctx.clearRect(0, 0, px, px)
    ctx.drawImage(map.image, 0, 0, px, px)
    const rgba = ctx.getImageData(0, 0, px, px).data
    if (opaque) for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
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

/**
 * Every town's props, merged per site: a town's own props are one site and
 * its landing's another, each drawn whole at the tier PROP_BANDS gives the
 * distance to its edge -- lod1 near, the coarse tier to mid, nothing past --
 * as at most two meshes, its solid props and its cutouts (the crafted racks'
 * fish and the ramada's fringe). Every kind's map is a layer of the tier's
 * map array, so a site's mesh is one draw. A tier change pops, as the
 * buildings' does (render/towns.js).
 */
export class TownProps {
  /** `towns` is planTowns' list, `field.heightAt` the live ground, `layers` the authored layers (water and rivers). */
  static async create(scene, { towns, field, layers }) {
    const kits = [...new Set(towns.map((t) => t.biome))].map((b) => KITS[b])
    const signs = towns.flatMap((t) => [...t.buildings, ...t.works]).filter((o) => o.sign !== undefined).map((o) => `sign-${o.sign}`)
    const mail = towns.some((t) => t.buildings.some((b) => b.role === 'innkeeper')) ? ['mailbox'] : []
    const pens = towns.some((t) => t.slots.some((p) => p.kind === 'pen')) ? ['bench-handler-pen'] : []
    const piles = towns.some((t) => t.works.some((w) => w.kind === 'woodpile')) ? ['forest-woodpile', 'forest-chopping-block'] : []
    const used = new Set([...kits.flatMap((k) => [...k.clutter, k.door, ...k.market.map(([id]) => id), 'bench', 'trough', ...k.boats, ...k.shore.map(([id]) => id)]), ...signs, ...mail, ...pens, ...piles])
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

    // Per kind: its layer in each tier's map array and its tint as a vertex colour.
    const atlas = [new Map(), new Map()]
    this.kinds = Object.fromEntries(Object.entries(ladders).map(([id, l]) => {
      const layer = l.maps.map((map, rung) => {
        if (!map.image) throw new Error(`TownProps: ${id}'s map has no image to copy`)
        const seen = atlas[rung].get(map)
        if (seen && seen.opaque === l.foliage) throw new Error(`TownProps: ${id} shares a map with a kind cut differently`)
        if (!seen) atlas[rung].set(map, { map, opaque: !l.foliage, layer: atlas[rung].size })
        return atlas[rung].get(map).layer
      })
      const c = new THREE.Color(l.tint)
      return [id, { geometries: l.geometries, cut: l.foliage, layer, color: [c.r, c.g, c.b] }]
    }))
    this.arrays = atlas.map((m, rung) => mapArray([...m.values()], MAP_PX[rung]))
    // One material a rung for solids and cutouts alike, both faces drawn: the solid props are small, and a site is one draw.
    this.materials = this.arrays.map((tex) => createPropMaterial(tex, { vertexColors: true, side: THREE.DoubleSide }))

    // Per site: the tier shown and wanted, and per tier ([, mid, near]) its geometry once merged.
    this.sites = []
    const slots = []
    for (const t of towns) {
      const own = townPropSlots(t, { foot, ground, wet, level })
      slots.push(...own)
      for (const shore of [false, true]) {
        const list = own.filter((s) => s.shore === shore)
        if (!list.length) continue
        const x = shore ? list.reduce((a, s) => a + s.x, 0) / list.length : t.x
        const z = shore ? list.reduce((a, s) => a + s.z, 0) / list.length : t.z
        const radius = Math.max(shore ? 0 : t.radius, ...list.map((s) => Math.hypot(s.x - x, s.z - z)))
        this.sites.push({ x, z, radius, slots: list, want: 0, tier: 0, geo: [null, null, null], meshes: [] })
      }
    }
    this.slots = slots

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

    this.group = new THREE.Group()
    this.group.name = 'town-props'
    scene.add(this.group)
  }

  get stats() {
    let near = 0, mid = 0, tris = 0, merged = 0
    for (const s of this.sites) {
      if (s.tier === 2) near++
      if (s.tier === 1) mid++
      for (const m of s.meshes) tris += m.geometry.index.count / 3
      for (const g of s.geo) if (g !== null) merged++
    }
    return { slots: this.slots.length, sites: this.sites.length, near, mid, merged, tris }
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

  /** Each site to its tier by the distance from (x, z) to its edge, merging at most one site's tier a frame and showing a tier only once merged. Every frame. */
  update(x, z) {
    const B = PROP_BANDS
    const H = B.hysteresis
    let merged = false
    for (const s of this.sites) {
      const d = Math.max(0, Math.hypot(s.x - x, s.z - z) - s.radius)
      s.want = d < B.near + (s.want === 2 ? H : -H) ? 2 : d < B.mid + (s.want > 0 ? H : -H) ? 1 : 0
      if (d > B.evict) this._evict(s)
      else if (!merged && d < B.prebuild) {
        const next = s.geo[1] === null ? 1 : s.geo[2] === null ? 2 : 0
        if (next > 0) {
          s.geo[next] = this._merge(s, next)
          merged = true
        }
      }
      const tier = s.want === 2 && s.geo[2] !== null ? 2 : s.want > 0 && s.geo[1] !== null ? 1 : 0
      if (tier !== s.tier) this._show(s, tier)
    }
  }

  // The site's props at `tier` (2 lod1, 1 the coarse mesh) as one geometry about its centre, in createPropMaterial's attributes: the mesh's own uv as uvProj, its map's layer as texLayer, its tint as colour.
  _merge(s, tier) {
    const rung = 2 - tier
    const list = s.slots
    {
      let verts = 0, idx = 0
      for (const p of list) {
        const g = this.kinds[p.id].geometries[rung]
        verts += g.getAttribute('position').count
        idx += g.index.count
      }
      const pos = new Float32Array(verts * 3), nrm = new Float32Array(verts * 3), uv = new Float32Array(verts * 2)
      const layer = new Float32Array(verts), color = new Float32Array(verts * 3)
      const index = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)
      let v = 0, o = 0
      for (const p of list) {
        const kind = this.kinds[p.id]
        const g = kind.geometries[rung]
        const P = g.getAttribute('position').array, N = g.getAttribute('normal').array, I = g.index.array
        const c = Math.cos(p.yaw), sn = Math.sin(p.yaw), dx = p.x - s.x, dz = p.z - s.z
        const n = P.length / 3
        for (let k = 0; k < n; k++) {
          const j = k * 3, w = (v + k) * 3
          pos[w] = dx + P[j] * c + P[j + 2] * sn
          pos[w + 1] = p.y + P[j + 1]
          pos[w + 2] = dz - P[j] * sn + P[j + 2] * c
          nrm[w] = N[j] * c + N[j + 2] * sn
          nrm[w + 1] = N[j + 1]
          nrm[w + 2] = -N[j] * sn + N[j + 2] * c
          color.set(kind.color, w)
        }
        uv.set(g.getAttribute('uv').array, v * 2)
        layer.fill(kind.layer[rung], v, v + n)
        for (let k = 0; k < I.length; k++) index[o + k] = I[k] + v
        v += n
        o += I.length
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
      geo.setAttribute('uvProj', new THREE.BufferAttribute(uv, 2))
      geo.setAttribute('texLayer', new THREE.BufferAttribute(layer, 1))
      geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
      geo.setIndex(new THREE.BufferAttribute(index, 1))
      geo.computeBoundingSphere()
      return geo
    }
  }

  _show(s, tier) {
    for (const m of s.meshes) this.group.remove(m)
    s.tier = tier
    s.meshes = tier === 0 ? [] : [new THREE.Mesh(s.geo[tier], this.materials[2 - tier])]
    for (const m of s.meshes) {
      m.name = 'town-props-site'
      m.position.set(s.x, 0, s.z)
      this.group.add(m)
    }
  }

  // Past evict, which lies outside mid, so the site is already hidden.
  _evict(s) {
    for (const tier of [1, 2]) {
      if (s.geo[tier] !== null) s.geo[tier].dispose()
      s.geo[tier] = null
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const s of this.sites) this._evict(s)
    for (const m of this.materials) m.dispose()
    for (const tex of this.arrays) tex.dispose()
  }
}
