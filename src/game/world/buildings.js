// The first town's buildings as simple boxes (design/pocket/systems/v5-client.md §C Towns): fitTown's footprints (src/v5/towns.js) become walls with a door gap, a pitched roof, a trade sign over the door and the inn's beds. Geometry is pure arrays so node can test it; `buildTownMesh` wraps them in one vertex-coloured mesh (one draw per town).
//
// A building is world.json's places.towns[].buildings[]: (x, z) is the plan origin, local +Z (the door side) points (sin yaw, cos yaw), `box` the local [x0, x1, z0, z1] footprint grown by the roof overhang, `door` the world point at the step.

import { toWorld } from '../../v2/layers/trades.js'

/** Wall thickness, wall height, door size, roof overhang to walls, plinth depth below the floor (m). */
export const WALL = { t: 0.25, h: 2.6, doorW: 1.2, doorH: 2.0, over: 0.6, plinth: 1.0 }
export const BED = { len: 1.9, wid: 0.9, top: 0.45, pitch: 2.3, edge: 0.3 }
const FLOOR_RISE = 0.02

const WALLS = { log: [0.45, 0.31, 0.19], stave: [0.5, 0.36, 0.22], halfTimber: [0.82, 0.75, 0.6], stoneBase: [0.6, 0.57, 0.52], masonry: [0.66, 0.64, 0.6], woven: [0.62, 0.5, 0.3], adobe: [0.74, 0.55, 0.38] }
const ROOFS = { thatch: [0.7, 0.6, 0.3], shake: [0.4, 0.3, 0.22], slate: [0.32, 0.36, 0.42], earth: [0.6, 0.42, 0.3] }
const SIGNS = { inn: [0.85, 0.65, 0.2], potions: [0.3, 0.6, 0.8], enchanter: [0.6, 0.35, 0.8], handler: [0.3, 0.7, 0.35], trader: [0.75, 0.3, 0.25] }
const STONE = [0.38, 0.37, 0.35]
const FLOOR = [0.5, 0.4, 0.28]
const BEDCOL = [0.7, 0.2, 0.2]
const FENCE = [0.45, 0.33, 0.2]

const colour = (table, key, what) => {
  if (!(key in table)) throw new Error(`buildings: no ${what} colour for ${key}`)
  return table[key]
}

/** The town the game opens in. */
export function firstTownOf(world) {
  const firsts = world.places.towns.filter((t) => t.first)
  if (firsts.length !== 1) throw new Error(`buildings: ${firsts.length} first towns, expected 1`)
  return firsts[0]
}

export function buildingOf(town, trade) {
  const found = town.buildings.filter((b) => b.trade === trade)
  if (found.length !== 1) throw new Error(`buildings: town ${town.id} has ${found.length} ${trade} buildings, expected 1`)
  return found[0]
}

/** The wall rectangle in local metres: the footprint less the overhang. */
export function wallBox(b) {
  const [x0, x1, z0, z1] = b.box
  return { x0: x0 + WALL.over, x1: x1 - WALL.over, z0: z0 + WALL.over, z1: z1 - WALL.over }
}

/** Local x of the door, from the world point at its step. */
export function doorLocal(b) {
  const dx = b.door.x - b.x, dz = b.door.z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw)
  const lx = dx * c - dz * s
  const w = wallBox(b)
  const half = WALL.doorW / 2
  if (lx < w.x0 + half || lx > w.x1 - half) throw new Error(`buildings: the door of the ${b.kind} at (${b.x.toFixed(0)}, ${b.z.toFixed(0)}) is at local x ${lx.toFixed(2)}, outside its front wall ${w.x0.toFixed(2)}..${w.x1.toFixed(2)}`)
  return lx
}

/** Wall, plinth and lintel boxes in local metres (y above the floor): `{ part, x0, x1, y0, y1, z0, z1 }`. The front wall is two segments and a lintel round the door gap. */
export function wallParts(b) {
  const w = wallBox(b), T = WALL.t, H = WALL.h, dx = doorLocal(b), g = WALL.doorW / 2
  const p = (part, x0, x1, y0, y1, z0, z1) => ({ part, x0, x1, y0, y1, z0, z1 })
  const parts = [
    p('plinth', w.x0, w.x1, -WALL.plinth, 0, w.z0, w.z1),
    p('back', w.x0, w.x1, 0, H, w.z0, w.z0 + T),
    p('left', w.x0, w.x0 + T, 0, H, w.z0 + T, w.z1 - T),
    p('right', w.x1 - T, w.x1, 0, H, w.z0 + T, w.z1 - T),
    p('front-left', w.x0, dx - g, 0, H, w.z1 - T, w.z1),
    p('front-right', dx + g, w.x1, 0, H, w.z1 - T, w.z1),
    p('lintel', dx - g, dx + g, WALL.doorH, H, w.z1 - T, w.z1),
  ]
  return parts.filter((q) => q.x1 - q.x0 > 0.01 && q.z1 - q.z0 > 0.01)
}

/** Beds of the inn: two along the back wall. `{ lx, lz, x, z, floor }`, the centre of the bed in local and world metres and the floor's height. */
export function bedLayout(b) {
  if (b.trade !== 'inn') throw new Error(`buildings: a ${b.trade ?? b.kind} has no beds`)
  const w = wallBox(b), lz = w.z0 + WALL.t + BED.wid / 2 + 0.1
  const beds = []
  for (let i = 0; i < 2; i++) {
    const lx = w.x0 + WALL.t + BED.edge + BED.len / 2 + i * BED.pitch
    if (lx + BED.len / 2 > w.x1 - WALL.t) throw new Error(`buildings: the inn at (${b.x.toFixed(0)}, ${b.z.toFixed(0)}) is too narrow for bed ${i}`)
    const [x, z] = toWorld(b.x, b.z, b.yaw, lx, lz)
    beds.push({ lx, lz, x, z, floor: b.y + FLOOR_RISE })
  }
  return beds
}

/** A bed `{ place: <town id>, bed: <index> }` as vitals.js and rest.js take beds: `{ x, z, floor }`. */
export function townBedAt(world, bed) {
  const town = world.places.towns.find((t) => t.id === bed.place)
  if (town === undefined) throw new Error(`buildings: no bed place ${bed.place}`)
  const beds = bedLayout(buildingOf(town, 'inn'))
  if (!Number.isInteger(bed.bed) || bed.bed < 0 || bed.bed >= beds.length) throw new Error(`buildings: the inn of ${bed.place} has no bed ${bed.bed}`)
  return beds[bed.bed]
}

class Soup {
  constructor() { this.pos = []; this.nrm = []; this.col = []; this.idx = [] }

  tri(a, b, c, rgb) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const len = Math.hypot(...n)
    if (len === 0) throw new Error('buildings: degenerate triangle')
    const base = this.pos.length / 3
    for (const p of [a, b, c]) { this.pos.push(...p); this.nrm.push(n[0] / len, n[1] / len, n[2] / len); this.col.push(...rgb) }
    this.idx.push(base, base + 1, base + 2)
  }

  quad(a, b, c, d, rgb) {
    this.tri(a, b, c, rgb)
    this.tri(a, c, d, rgb)
  }

  arrays() {
    return { position: Float32Array.from(this.pos), normal: Float32Array.from(this.nrm), color: Float32Array.from(this.col), index: Uint32Array.from(this.idx) }
  }
}

// Local-frame emitters: `at(lx, ly, lz)` is the world point of a local one.
function emitBox(soup, at, x0, x1, y0, y1, z0, z1, rgb, bottom = false) {
  const P = (x, y, z) => at(x, y, z)
  soup.quad(P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), rgb)
  soup.quad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), rgb)
  soup.quad(P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0), rgb)
  soup.quad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), rgb)
  soup.quad(P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), rgb)
  if (bottom) soup.quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), rgb)
}

function emitRoof(soup, at, b) {
  const [x0, x1, z0, z1] = b.box, H = WALL.h, zm = (z0 + z1) / 2
  const R = Math.min(2.2, Math.max(0.8, 0.35 * (z1 - z0)))
  const rgb = colour(ROOFS, b.roof, 'roof')
  const P = (x, y, z) => at(x, y, z)
  soup.quad(P(x0, H, z1), P(x1, H, z1), P(x1, H + R, zm), P(x0, H + R, zm), rgb)
  soup.quad(P(x1, H, z0), P(x0, H, z0), P(x0, H + R, zm), P(x1, H + R, zm), rgb)
  soup.tri(P(x0, H, z0), P(x0, H, z1), P(x0, H + R, zm), rgb)
  soup.tri(P(x1, H, z1), P(x1, H, z0), P(x1, H + R, zm), rgb)
}

/** The town's buildings as `{ position, normal, color, index }` typed arrays in world metres. */
export function townGeometry(town) {
  const soup = new Soup()
  for (const b of town.buildings) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw)
    const at = (lx, ly, lz) => [b.x + lx * c + lz * s, b.y + ly, b.z - lx * s + lz * c]
    const wall = colour(WALLS, b.style, 'wall')
    const w = wallBox(b)
    emitBox(soup, at, w.x0, w.x1, -0.08, FLOOR_RISE, w.z0, w.z1, FLOOR)
    for (const q of wallParts(b)) emitBox(soup, at, q.x0, q.x1, q.y0, q.y1, q.z0, q.z1, q.part === 'plinth' ? STONE : wall)
    emitRoof(soup, at, b)
    if (b.trade !== undefined) {
      const dx = doorLocal(b)
      emitBox(soup, at, dx - 0.45, dx + 0.45, WALL.h - 0.65, WALL.h - 0.15, w.z1, w.z1 + 0.12, colour(SIGNS, b.trade, 'sign'))
    }
    if (b.trade === 'inn') for (const bed of bedLayout(b)) emitBox(soup, at, bed.lx - BED.len / 2, bed.lx + BED.len / 2, FLOOR_RISE, BED.top, bed.lz - BED.wid / 2, bed.lz + BED.wid / 2, BEDCOL)
    if (b.pen !== null) {
      const [px, pz] = [b.pen.x, b.pen.z]
      const lx = (px - b.x) * c - (pz - b.z) * s, lz = (px - b.x) * s + (pz - b.z) * c
      const hw = b.pen.w / 2, hd = b.pen.d / 2, r = 0.06
      for (const [x0, x1, z0, z1] of [[lx - hw, lx + hw, lz - hd, lz - hd + 2 * r], [lx - hw, lx + hw, lz + hd - 2 * r, lz + hd], [lx - hw, lx - hw + 2 * r, lz - hd, lz + hd], [lx + hw - 2 * r, lx + hw, lz - hd, lz + hd]]) emitBox(soup, at, x0, x1, 0, 0.9, z0, z1, FENCE)
    }
  }
  return soup.arrays()
}

/** One vertex-coloured mesh of the town named `qa-town-<id>`, added by the caller. */
export function buildTownMesh(THREE, town) {
  const g = townGeometry(town)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(g.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(g.color, 3))
  geo.setIndex(new THREE.BufferAttribute(g.index, 1))
  geo.computeBoundingSphere()
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  mesh.name = `qa-town-${town.id}`
  return mesh
}

/** A settlement's bedrolls: `beds` {x, z} laid on the ground at `surface(x, z)`. */
export function buildBedrolls(THREE, beds, surface) {
  const geo = new THREE.BoxGeometry(BED.len, BED.top, BED.wid), mat = new THREE.MeshLambertMaterial({ color: 0x8a6a4a })
  const mesh = new THREE.InstancedMesh(geo, mat, beds.length), m = new THREE.Matrix4()
  beds.forEach((b, i) => mesh.setMatrixAt(i, m.makeTranslation(b.x, surface(b.x, b.z) + BED.top / 2, b.z)))
  return mesh
}
