// The inside of a nonhuman people's dwelling (design/pocket/peoples/dwellings.md, Interiors): one room rolled off its door's record (render/dwellings kit.js `door`), in room-local metres with its door in the +z wall at (0, door.z) and the floor flat at y 0. Pure data: render/dwelling-interior.js meshes it and DwellingStone is its collision.
import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'

export const KINDS = ['roost', 'longhouse', 'hold', 'cell', 'hermit', 'vault']
const PI = Math.PI
// Plan cells are this wide: every rect edge lies on one, so the shell can be walked cell by cell.
export const CELL = 0.5
// Metres of clear floor either side of the door and in front of it that no prop may stand in.
const KEEP = { side: 0.6, deep: 2.6 }

const rect = (x0, x1, z0, z1) => ({ x0, x1, z0, z1 })
const within = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1
const half = (v) => Math.max(1, Math.round(v * 2) / 2)
const at = (a, d) => [Math.cos(a) * d, Math.sin(a) * d]
/** The bounds of a box of half sizes hx, hz turned `yaw`. */
const fit = (hx, hz, yaw) => [Math.abs(Math.cos(yaw)) * hx + Math.abs(Math.sin(yaw)) * hz, Math.abs(Math.sin(yaw)) * hx + Math.abs(Math.cos(yaw)) * hz]

class Room {
  constructor(args, plan, ceilingAt, door, wallH) {
    Object.assign(this, { dwelling: true, people: args.people, kind: args.kind, variant: args.variant, seed: args.seed, index: 0, plan, ceilingAt, wallH })
    this.door = { x: 0, y: 0, z: door.z, nx: 0, nz: 1, w: door.w, h: door.h }
    this.doorIn = { x: 0, z: door.z - 0.9 }
    this.items = []
    this.solids = []
    this.windows = []
    this.lights = []
    this.flames = []
    this.folk = []
    this.spots = []
    const rs = plan.rects
    this.bounds = plan.round ? rect(-plan.round, plan.round, -plan.round, plan.round) : rect(Math.min(...rs.map((r) => r.x0)), Math.max(...rs.map((r) => r.x1)), Math.min(...rs.map((r) => r.z0)), Math.max(...rs.map((r) => r.z1)))
    this.keep = rect(-(door.w / 2 + KEEP.side), door.w / 2 + KEEP.side, door.z - KEEP.deep, door.z)
  }

  /** Whether (x, z) is on the floor, `pad` metres in from every wall. */
  inside(x, z, pad = 0) {
    const p = this.plan
    if (p.round) return Math.hypot(x, z) <= p.round - pad
    return p.rects.some((r) => within(r, x, z) && x - r.x0 >= pad && r.x1 - x >= pad && z - r.z0 >= pad && r.z1 - z >= pad) || p.rects.some((r) => within(r, x, z) && p.rects.some((o) => o !== r && within(o, x, z)))
  }

  /** A blocking box; it must stand on the floor and out of the door's way. */
  solid(x0, x1, z0, z1, y1, y0 = 0) {
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) if (!this.inside(x, z, 0.04)) throw new Error(`rollDwelling: a ${this.kind} solid stands off the floor at ${x.toFixed(2)}, ${z.toFixed(2)}`)
    const k = this.keep
    if (x1 > k.x0 && x0 < k.x1 && z1 > k.z0 && z0 < k.z1) throw new Error(`rollDwelling: a ${this.kind} solid blocks the door`)
    this.solids.push({ x0, x1, z0, z1, y0, y1 })
  }

  /** A prop; `box` [hx, hz, top] also blocks (turned `yaw` for its bounds). */
  item(it, box = null) {
    this.items.push(it)
    if (box) {
      const [hx, hz] = fit(box[0], box[1], it.yaw ?? 0)
      this.solid(it.x - hx, it.x + hx, it.z - hz, it.z + hz, box[2], box[3] ?? 0)
    }
    return it
  }

  /** A place to sit at (x, z), its top `top` over the floor, the sitter facing (lookX, lookZ). */
  seat(x, z, top, lookX, lookZ) {
    this.spots.push({ kind: 'seat', x, z, top, r: 0.22, lookX, lookZ, level: 0 })
  }

  /** A light of `i` out to `reach` metres at (x, y, z); `flame` also draws a flame there, `height` tall. */
  light(x, y, z, i, reach, flame = null) {
    this.lights.push({ x, y, z, i, reach })
    if (flame) this.flames.push({ x, y, z, ...flame })
  }

  /** A pane of light at (x, y, z) facing (nx, ny, nz) into the room, `w` by `h`. */
  window(x, y, z, n, w, h, kind = 'wall') {
    this.windows.push({ x, y, z, nx: n[0], ny: n[1], nz: n[2], w, h, kind })
  }
}

/** The room of the door `door` (a settlements `doors` record: kind, variant, seed, w, h and its kind's size numbers). */
export function rollDwelling(door) {
  const kind = door.kind
  if (!KINDS.includes(kind)) throw new Error(`rollDwelling: no interior for ${kind}`)
  const rng = mulberry32(hash32(door.seed, 0x6d1, KINDS.indexOf(kind)))
  const args = { people: door.people, kind, variant: door.variant, seed: door.seed }
  const room = { roost, longhouse, hold, cell, hermit, vault }[kind](args, rng, door)
  for (const f of room.folk) if (!room.inside(f.x, f.z)) throw new Error(`rollDwelling: a ${kind} resident stands off the floor`)
  return room
}

// A rust-and-cream hut: round, a gored dome over a central perch.
function roost(args, rng, d) {
  const Rr = Math.round(d.R * 13) / 10, wallH = 3.3, dome = 2.4, DA = PI / 2
  const room = new Room(args, { round: Rr, rects: [] }, (x, z) => wallH + dome * Math.sqrt(Math.max(0, 1 - (Math.hypot(x, z) / Rr) ** 2)), { z: Rr, w: d.w, h: d.h }, wallH)
  room.dome = { Rr, wallH, dome }
  const top = 4.7, spin = rng() * PI
  const bars = [{ y: 2.1, a: spin, len: 1.9 }, { y: 3.1, a: spin + 1.3, len: 1.5 }, { y: 4.0, a: spin + 2.6, len: 1.1 }]
  room.item({ kind: 'perch', x: 0, z: 0, top, bars }, [0.2, 0.2, top])
  room.item({ kind: 'nest', x: 0, z: 0, r: 1.25 })
  for (const a of [DA + 2.3, DA - 2.2]) { const [x, z] = at(a, 2.4); room.item({ kind: 'hang-perch', x, z, y: 2.4, a }) }
  for (const a of [-DA, 0, PI]) { const [x, z] = at(a, Rr - 0.55); room.item({ kind: 'wall-nest', x, z, a, yaw: -a - DA }, [0.35, 0.35, 0.5]) }
  const [bx, bz] = at(-0.6, 1.9)
  room.item({ kind: 'brazier', x: bx, z: bz }, [0.4, 0.4, 0.6])
  room.light(bx, 0.85, bz, 3.2, 1.7, { height: 0.5, radius: 0.2 })
  const [tx, tz] = at(-2.6, 2.1), ty = 0.5
  room.item({ kind: 'low-table', x: tx, z: tz, yaw: ty, hx: 0.8, hz: 0.5, h: 0.42 }, [0.8, 0.5, 0.45])
  for (let k = 0; k < 3; k++) {
    const a = ty + [0.9, PI, -0.9][k], x = tx + Math.cos(a) * 1.15, z = tz - Math.sin(a) * 0.95
    room.item({ kind: 'cushion', x, z, yaw: a + rng() })
    room.seat(x, z, 0.15, tx - x, tz - z)
  }
  room.item({ kind: 'hood-rack', a: DA + 0.62, y: 1.7 })
  room.item({ kind: 'spear-rack', a: DA - 0.62 })
  room.item({ kind: 'shelf', a0: -PI + 0.45, a1: -0.45, y: 2.45 })
  for (let k = 0; k < 4; k++) room.item({ kind: 'peg-feathers', a: -PI + 0.9 + k * 0.45 + rng() * 0.1, y: 1.7 + rng() * 0.3, rust: k % 2 === 0 })
  for (const [a, r] of [[DA + 1.9, 2.4], [DA - 1.7, 2.7]]) { const [x, z] = at(a, r); room.item({ kind: 'chimes', x, z, y: 3.2 + rng() * 0.3 }) }
  for (const [a, r] of [[DA - 0.9, 2.9], [DA + 0.9, 2.9]]) { const [x, z] = at(a, r); room.item({ kind: 'drying-string', x, z, y: 3.3 }) }
  for (const a of [-2.0, -1.0]) { const [x, z] = at(a, Rr - 0.8); room.item({ kind: 'rope-coil', x, z, r: 0.3 + rng() * 0.08 }) }
  for (const [a, y] of [[DA + 1.15, 1.6], [DA - 1.15, 1.6], [-DA + 0.9, 1.6], [-DA - 0.9, 1.6]]) { const [x, z] = at(a, Rr - 0.02); room.window(x, y, z, [-Math.cos(a), 0, -Math.sin(a)], 0.7, 1.0) }
  room.window(0, wallH + dome - 0.03, 0, [0, -1, 0], 1.0, 1.0, 'sky')
  for (const a of [DA + 2.0, DA - 2.0]) { const [x, z] = at(a, 2.6); room.light(x, 2.55, z, 1.2, 1.1, { height: 0.16, radius: 0.06 }) }
  const bar = bars[0], bxe = Math.cos(bar.a) * bar.len * 0.8, bze = Math.sin(bar.a) * bar.len * 0.8
  room.folk.push({ role: 'sentinel', pose: 'perch', x: bxe, y: bar.y, z: bze, yaw: 0 })
  room.folk.push({ role: 'elder', pose: 'seated', x: 0.4, y: 0.3, z: -0.3, yaw: PI })
  room.folk.push({ role: 'falconer', pose: 'seated', x: tx + Math.cos(ty + PI) * 1.15, y: 0.2, z: tz - Math.sin(ty + PI) * 0.95, yaw: ty })
  return room
}

// A mirefolk reed longhouse: a ridge roof over a fire, egg pits and a fishing hatch; the door's variant picks the household.
function longhouse(args, rng, d) {
  const hx = half(d.hz * 1.25), hz = half(d.hx * 1.2), wallH = 2.6, rise = 1.9
  const room = new Room(args, { round: 0, rects: [rect(-hx, hx, -hz, hz)] }, (x) => wallH + rise * (1 - Math.min(1, Math.abs(x) / hx)), { z: hz, w: d.w, h: d.h }, wallH)
  room.span = { hx, hz, wallH, rise }
  const v = args.variant % 4
  room.household = ['breeder', 'fisher', 'herder', 'elder'][v]
  room.item({ kind: 'fire-pit', x: 0, z: -0.3, hx: 0.65, hz: 0.5 }, [0.65, 0.5, 0.25])
  room.light(0, 0.4, -0.3, 3.4, 1.9, { height: 0.55, radius: 0.22 })
  room.item({ kind: 'basking-slab', x: 1.9, z: 0.5, hx: 0.9, hz: 0.45 }, [0.9, 0.45, 0.2])
  room.item({ kind: 'hatch', x: -hx + 1.15, z: hz - 2.8, hx: 0.55, hz: 0.45 }, [0.55, 0.45, 1])
  const pits = v === 0 ? [-1.75, 0, 1.75] : [-1.5, 1.5]
  for (const x of pits) room.item({ kind: 'egg-pit', x, z: -hz + 1.2, r: 0.65, eggs: 4 + Math.floor(rng() * 3) }, [0.65, 0.65, 0.32])
  for (let k = 0; k < (v === 0 ? 3 : 1); k++) room.item({ kind: 'basket', x: [-hx + 0.6, hx - 0.6, -hx + 0.6][k], z: [-hz + 0.5, -hz + 0.5, -hz + 1.6][k], eggs: 3 }, [0.3, 0.3, 0.4])
  room.item({ kind: 'rack', x: -hx + 0.45, z: 0.2, hx: 0.35, hz: 1.1, fish: v === 1 ? 9 : 5 }, [0.35, 1.1, 1.7])
  if (v === 1) room.item({ kind: 'rack', x: hx - 0.45, z: 2.0, hx: 0.35, hz: 1.0, fish: 7 }, [0.35, 1.0, 1.7])
  if (v === 2) {
    room.item({ kind: 'pen', x: hx - 1.1, z: -0.7, hx: 1.0, hz: 1.2 }, [1.0, 1.2, 0.9])
    for (let k = 0; k < 3; k++) room.item({ kind: 'fowl', x: hx - 1.1 + (rng() - 0.5) * 1.2, z: -0.7 + (rng() - 0.5) * 1.4, yaw: rng() * PI * 2 })
  }
  for (const [x, z] of [[hx - 0.55, 2.4], [hx - 0.55, 1.5], [hx - 0.55, 3.2]]) if (z < hz - 0.6) room.item({ kind: 'jar', x, z, r: 0.27 + rng() * 0.05, h: 0.6 + rng() * 0.2 }, [0.3, 0.3, 0.7])
  room.item({ kind: 'peat', x: hx - 0.6, z: -hz + 2.5, hx: 0.45, hz: 0.6 }, [0.45, 0.6, 0.7])
  for (const [x, z, yaw] of [[-1.9, 1.1, 0.2], [0.2, 1.7, -0.3], [-0.2, -1.8, 0.15]]) {
    room.item({ kind: 'mat', x, z, yaw, hx: 0.5, hz: 0.85 })
    room.seat(x, z, 0.03, -x, -0.3 - z)
  }
  for (const x of [-1.3, 1.0]) { room.item({ kind: 'stool', x, z: -1.0, r: 0.25, h: 0.4 }, [0.25, 0.25, 0.4]); room.seat(x, -1.0, 0.4, -x, 0.7) }
  room.item({ kind: 'net', side: -1, z0: -hz + 2.3, z1: -hz + 4.3 })
  room.item({ kind: 'gaffs', x: hx - 0.08, z: 0.6 })
  room.item({ kind: 'cordboard', x: hx - 0.06, z: 1.6, rows: v === 3 ? 12 : 7 })
  for (const z of [hz - 2.0, -hz + 3.2]) { room.item({ kind: 'lantern', x: 0, z, y: 2.15 }); room.light(0, 2.0, z, 1.5, 1.4, { height: 0.14, radius: 0.05 }) }
  for (const sx of [-1, 1]) for (const z of [hz / 2, -hz / 2]) room.window(sx * (hx - 0.02), 1.5, z, [-sx, 0, 0], 0.6, 0.5)
  room.window(0, wallH + rise - 0.04, -0.3, [0, -1, 0], 0.5, 1.4, 'sky')
  room.folk.push({ role: 'matriarch', pose: 'seated', x: -1.3, y: 0.25, z: -0.5, yaw: PI / 2 })
  room.folk.push({ role: v === 1 ? 'fisher' : 'tender', pose: 'stand', x: pits[0] + 0.2, y: 0, z: -hz + 2.3, yaw: PI })
  return room
}

// A bonewarden rock-cut hold: a vaulted hall with a long fire, flower troughs under a light well, dens off both sides and the wardens' shrine at the back; scaled for 2.8 m folk.
function hold(args, rng, d) {
  const hall = rect(-4.5, 4.5, -4.5, 6.5), alcove = rect(-2.5, 2.5, -8.5, -4.5), east = rect(4.5, 8, -3.5, 1), west = rect(-8, -4.5, -1, 3.5)
  const ceil = (x, z) => (z < -4.5 ? 4.4 + 0.9 * Math.max(0, 1 - (x / 2.5) ** 2) : Math.abs(x) > 4.5 ? 3.7 : 4.6 + 1.7 * Math.max(0, 1 - (x / 4.5) ** 2))
  const room = new Room(args, { round: 0, rects: [hall, alcove, east, west] }, ceil, { z: 6.5, w: d.w, h: d.h }, 4.6)
  room.item({ kind: 'long-fire', x: 0, z: 1.2, hx: 0.75, hz: 1.9 }, [0.75, 1.9, 0.35])
  for (const dz of [-1.2, 0, 1.2]) room.light(0, 0.55, 1.2 + dz, 3.4, 2.4, { height: 1.0, radius: 0.3 })
  room.item({ kind: 'shrine', x: 0, z: -7.7, hx: 1.4, hz: 0.6 }, [1.4, 0.6, 0.95])
  for (const sx of [-1, 1]) room.item({ kind: 'rune-pillar', x: sx * 2.0, z: -4.9, h: 3.6 }, [0.3, 0.3, 3.6])
  room.light(0, 1.6, -7.2, 1.4, 2.6)
  for (const [x, z, yaw] of [[6.4, -1.3, 0.2], [-6.4, 1.2, -0.2]]) room.item({ kind: 'den', x, z, yaw, rx: 1.4, rz: 1.1 })
  for (const sx of [-1, 1]) room.item({ kind: 'trough', x: sx * 2.6, z: 3.4, hx: 0.5, hz: 1.5, seed: rng() }, [0.5, 1.5, 0.7])
  room.item({ kind: 'table', x: -2.4, z: -1.6, hx: 1.4, hz: 0.65, h: 1.05 }, [1.4, 0.65, 1.05])
  for (const [x, z] of [[-3.1, -0.4], [-1.7, -0.4], [-2.4, -2.9], [3.0, -2.0]]) {
    room.item({ kind: 'stool', x, z, r: 0.32, h: 0.62 }, [0.32, 0.32, 0.62])
    room.seat(x, z, 0.62, -2.4 - x, -1.6 - z)
  }
  room.item({ kind: 'valance', x: 4.5, z0: -3.5, z1: 1, y: 3.7 })
  room.item({ kind: 'valance', x: -4.5, z0: -1, z1: 3.5, y: 3.7 })
  for (const sx of [-1, 1]) room.item({ kind: 'garland', x: sx * 2.6, z0: -3.5, z1: 5.5 })
  room.item({ kind: 'stave-rack', x: -4.4, z: -3.2 })
  for (const [x, z, n] of [[4.45, 3.0, 0], [4.45, 4.8, 1], [-4.45, -3.0, 0], [-4.45, 5.0, 1]]) room.item({ kind: 'bone-niche', x, z, nx: x > 0 ? -1 : 1, rows: n })
  room.item({ kind: 'ribs', zs: [-3.6, -1.8, 0, 1.8, 3.6, 5.4] })
  room.window(0, 6.15, 3.2, [0, -1, 0], 4.5, 1.7, 'sky')
  room.folk.push({ role: 'elder', pose: 'seated', x: 1.5, y: 0.35, z: 1.2, yaw: -PI / 2 })
  room.folk.push({ role: 'keeper', pose: 'stand', x: 0, y: 0, z: -5.6, yaw: 0 })
  return room
}

// A rememberer cell: black stone read by touch, lit only by the pale violet of its script.
function cell(args, rng, d) {
  const hx = half(d.hz * 1.4), hz = half(d.hx * 1.4), rise = 1.1
  const room = new Room(args, { round: 0, rects: [rect(-hx, hx, -hz, hz)] }, (x) => 2.8 + rise * Math.max(0, 1 - (x / hx) ** 2), { z: hz, w: d.w, h: d.h }, 2.8)
  room.span = { hx, hz, rise }
  room.item({ kind: 'glyph-disc', x: 0, z: -0.4, r: 1.2 })
  room.item({ kind: 'ledge', x: hx - 0.55, z: -0.3, hx: 0.4, hz: 1.7 }, [0.4, 1.7, 0.45])
  for (const z of [-1.1, 0.5]) room.seat(hx - 0.55, z, 0.45, -1, 0)
  room.item({ kind: 'tablets', x: -hx + 0.6, z: -hz + 1.0, n: 6 }, [0.4, 0.3, 0.3])
  room.item({ kind: 'tablets', x: -hx + 0.6, z: 0.2, n: 4 }, [0.4, 0.3, 0.2])
  for (const sx of [-1, 1]) room.item({ kind: 'hammock', x: sx * (hx - 1.25), z: -hz + 0.7, yaw: 0, len: 2.1 }, [1.05, 0.4, 1.1, 0.7])
  for (const z of [-hz + 0.1]) room.item({ kind: 'cords', x: 0, z, n: 6 })
  room.item({ kind: 'cords', x: -hx + 0.08, z: 1.4, n: 4, yaw: PI / 2 })
  room.item({ kind: 'rings', x: hx - 0.08, z: hz - 1.8 })
  room.item({ kind: 'glyph-wall', n: 9 + Math.floor(rng() * 4), seed: rng() })
  room.light(0, 0.1, -0.4, 0.9, 2.2)
  room.folk.push({ role: 'scribe', pose: 'seated', x: -hx + 1.3, y: 0.15, z: -hz + 1.0, yaw: -PI / 2 })
  room.folk.push({ role: 'listener', pose: 'seated', x: hx - 1.0, y: 0.45, z: 0.4, yaw: PI / 2 })
  return room
}

// The hermit's hut: a stone shell under a ridge roof with a hearth at the back, his bunk, books and tablets, and a hatchling's basket.
function hermit(args, rng, d) {
  const hx = half(d.hz * 1.3), hz = half(d.hx * 1.25), wallH = 2.7, rise = 1.5
  const room = new Room(args, { round: 0, rects: [rect(-hx, hx, -hz, hz)] }, (x) => wallH + rise * (1 - Math.min(1, Math.abs(x) / hx)), { z: hz, w: d.w, h: d.h }, wallH)
  room.span = { hx, hz, wallH, rise }
  room.item({ kind: 'hearth', x: 0, z: -hz + 0.5, hx: 1.4, hz: 0.4 }, [1.4, 0.4, 0.2])
  room.light(0, 0.45, -hz + 0.5, 3.4, 2.2, { height: 0.5, radius: 0.22 })
  room.item({ kind: 'bunk', x: -hx + 0.6, z: -hz + 2.0, hx: 0.55, hz: 1.05 }, [0.55, 1.05, 0.55])
  room.item({ kind: 'table', x: hx - 1.1, z: 0.2, hx: 0.65, hz: 0.45, h: 0.78 }, [0.65, 0.45, 0.78])
  // The bunk's pillow end is -z: the bed spot's yaw points (sin, cos) at it, as vitals.js takes beds.
  room.spots.push({ kind: 'bed', x: -hx + 0.6, z: -hz + 2.0, top: 0.45, floor: 0, yaw: PI, len: 2.1, wid: 1.1, lookX: 0, lookZ: -1, level: 0 })
  for (const [x, z] of [[hx - 2.1, 0.2], [hx - 1.1, 1.05]]) {
    room.item({ kind: 'stool', x, z, r: 0.2, h: 0.46 }, [0.2, 0.2, 0.46])
    room.seat(x, z, 0.46, hx - 1.1 - x, 0.2 - z)
  }
  room.light(hx - 1.1, 0.9, 0.2, 1.4, 1.1, { height: 0.07, radius: 0.03 })
  room.item({ kind: 'wall-shelf', side: 1, z: -1.0, w: 1.8, y: 1.45 })
  room.item({ kind: 'wall-shelf', side: -1, z: 0.6, w: 1.6, y: 1.3 })
  room.item({ kind: 'herbs', n: 7 })
  room.item({ kind: 'salvage', x: hx - 0.7, z: -hz + 1.0 }, [0.55, 0.7, 0.9])
  room.item({ kind: 'egg-basket', x: 1.3, z: -hz + 1.6 })
  room.item({ kind: 'sack', x: -hx + 0.45, z: hz - 1.2 }, [0.3, 0.3, 0.55])
  room.item({ kind: 'sack', x: -hx + 0.5, z: hz - 1.8 }, [0.3, 0.3, 0.5])
  room.window(-hx + 0.02, 1.5, 1.0, [1, 0, 0], 0.5, 0.6)
  room.window(hx - 0.02, 1.5, -1.2, [-1, 0, 0], 0.5, 0.6)
  room.window(0, 1.9, -hz + 0.02, [0, 0, 1], 0.5, 0.5)
  room.folk.push({ role: 'hermit', pose: 'seated', x: hx - 2.1, y: 0.46, z: 0.2, yaw: 0 })
  return room
}

// The Vault's hall (design/pocket/systems/corruption.md, Vault): a cold, wide hall of black stone, an apex's rune pillar to a side wall each, the keystone on its ledge at the back over a glyph disc, and the seed well before the door. No one lives here.
function vault(args, rng, d) {
  const hx = 5, hz = 7, wallH = 5.2, rise = 1.6
  const room = new Room(args, { round: 0, rects: [rect(-hx, hx, -hz, hz)] }, (x) => wallH + rise * Math.max(0, 1 - (x / hx) ** 2), { z: hz, w: d.w, h: d.h }, wallH)
  room.span = { hx, hz, rise }
  room.item({ kind: 'glyph-disc', x: 0, z: -2.2, r: 1.9 })
  room.item({ kind: 'ledge', x: 0, z: -hz + 1.2, hx: 1.3, hz: 0.9 }, [1.3, 0.9, 0.45])
  room.item({ kind: 'seed-well', x: 0, z: 2.9, r: 1.1 }, [1.1, 1.1, 0.8])
  room.item({ kind: 'tablets', x: -hx + 0.7, z: -hz + 0.9, n: 7 }, [0.4, 0.3, 0.3])
  for (const sx of [-1, 1]) for (const z of [-4.2, 0, 4.2]) room.item({ kind: 'rune-pillar', x: sx * 3.6, z, h: 4.4 }, [0.3, 0.3, 4.4])
  for (const x of [-1.6, 1.6]) { room.item({ kind: 'stool', x, z: 1.2, r: 0.25, h: 0.44 }, [0.25, 0.25, 0.44]); room.seat(x, 1.2, 0.44, 0, -2.2 - 1.2) }
  room.item({ kind: 'glyph-wall', n: 14, seed: rng() })
  room.item({ kind: 'rings', x: hx - 0.08, z: -2.2 })
  room.light(0, 0.2, -2.2, 1.4, 4.2)
  room.light(0, 1.4, 3.2, 0.8, 3.0)
  room.window(0, wallH + rise - 0.03, -2.2, [0, -1, 0], 1.6, 3.0, 'sky')
  return room
}

/** Collision for a dwelling room at (ox, oy, oz), as TownInteriorStone: spans per column as [bottom, top] pairs, the ceiling over the floor and the whole height off the plan. */
export class DwellingStone {
  constructor(room, ox, oy, oz) {
    Object.assign(this, { room, ox, oy, oz, spans: new Float64Array(64) })
    const b = room.bounds
    this.bx = Math.floor(b.x0)
    this.bz = Math.floor(b.z0)
    this.bw = Math.ceil(b.x1) - this.bx
    this.bd = Math.ceil(b.z1) - this.bz
    this.buckets = Array.from({ length: this.bw * this.bd }, () => [])
    for (const s of room.solids) {
      for (let k = Math.max(0, Math.floor(s.z0) - this.bz); k <= Math.min(this.bd - 1, Math.floor(s.z1) - this.bz); k++) {
        for (let i = Math.max(0, Math.floor(s.x0) - this.bx); i <= Math.min(this.bw - 1, Math.floor(s.x1) - this.bx); i++) this.buckets[k * this.bw + i].push(s)
      }
    }
  }

  /** Local (lx, lz)'s spans into this.spans, sorted and merged; -1 off the floor plan. */
  _local(lx, lz) {
    const room = this.room, sp = this.spans
    if (!room.inside(lx, lz)) return -1
    let n = 0
    sp[n++] = room.ceilingAt(lx, lz); sp[n++] = 1e3
    const i = Math.floor(lx) - this.bx, k = Math.floor(lz) - this.bz
    if (i >= 0 && k >= 0 && i < this.bw && k < this.bd) {
      for (const s of this.buckets[k * this.bw + i]) {
        if (n >= sp.length) break
        if (lx < s.x0 || lx > s.x1 || lz < s.z0 || lz > s.z1) continue
        sp[n++] = s.y0; sp[n++] = s.y1
      }
    }
    const m = n / 2
    for (let a = 1; a < m; a++) {
      const b0 = sp[a * 2], t0 = sp[a * 2 + 1]
      let j = a - 1
      while (j >= 0 && sp[j * 2] > b0) { sp[(j + 1) * 2] = sp[j * 2]; sp[(j + 1) * 2 + 1] = sp[j * 2 + 1]; j-- }
      sp[(j + 1) * 2] = b0; sp[(j + 1) * 2 + 1] = t0
    }
    let out = 0
    for (let a = 0; a < m; a++) {
      const b0 = sp[a * 2], t0 = sp[a * 2 + 1]
      if (out > 0 && b0 <= sp[out * 2 - 1]) sp[out * 2 - 1] = Math.max(sp[out * 2 - 1], t0)
      else { sp[out * 2] = b0; sp[out * 2 + 1] = t0; out++ }
    }
    return out
  }

  columnAt(x, z, minSize, out) {
    const m = this._local(x - this.ox, z - this.oz)
    if (m < 0) { out[0] = this.oy - 10; out[1] = this.oy + 1e3; return 1 }
    const n = Math.min(m, out.length / 2)
    for (let i = 0; i < n * 2; i++) out[i] = this.spans[i] + this.oy
    return n
  }

  blockTopAt(x, z) {
    const m = this._local(x - this.ox, z - this.oz)
    if (m < 0) return this.oy + 1e3
    let y = 0
    for (let i = 0; i < m; i++) if (this.spans[i * 2] <= y + 0.02) y = Math.max(y, this.spans[i * 2 + 1])
    return this.oy + y
  }

  deckAt(x, z) { return this.room.inside(x - this.ox, z - this.oz) }

  stairAt() { return null }
}
