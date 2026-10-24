// The cave hermit's grove (design/pocket/peoples/dwellings.md, Hermitages): a chamber at the dead end of a long spur, a small stone-and-thatch hut standing free in its middle with its door toward the spur, a torch beside the door and a pool off to one side. Pure layout in the grove's frame: `u` runs along the spur toward the door, `v` across it. graph.js sizes the node, props.js dresses it, cave-room.js draws the hut, door included, as ruins rows.

export const GROVE = {
  rx: 12, rz: 11, h: 8,
  // Metres from the grove's middle to the spur's far end, where the rest of the cave joins.
  run: 38,
  // The pool's bowl: metres across the spur from the middle and back along it, its radius and depth, and its water's level under the floor line.
  bowl: { across: 4.2, back: -5, r: 2.6, depth: 1.6, level: -0.8 },
  // Half the hut's length (along u) and width, wall height, roof rise, wall thickness and the doorway's width.
  hut: { hx: 2.4, hz: 1.8, wall: 2.8, rise: 1.0, thick: 0.3, door: 1.2 },
  // Metres in front of the door's face she arrives.
  arrive: 1.6,
}

// The bench against the front wall beside the door: its centre in the frame and its seat's height over the floor.
const BENCH = { u: 0.55, v: -1.5, seat: 0.45 }
const STONE = [0.13, 0.12, 0.105], WOOD = [0.12, 0.08, 0.05], THATCH = [0.2, 0.15, 0.07], DOOR = [0.09, 0.055, 0.03], IRON = [0.05, 0.05, 0.055]

/** The frame of the grove node `n` ({ x, z, dx, dz }): `at(u, v)` the world plan point, `yawU` and `yawV` the box yaws whose local x runs along u and v. */
export function groveFrame(n) {
  const { dx, dz } = n
  return { at: (u, v) => [n.x + dx * u - dz * v, n.z + dz * u + dx * v], yawU: Math.atan2(-dz, dx), yawV: Math.atan2(-dx, -dz) }
}

/** The pool's bowl for the grove node `n`, on the side `side` (1 or -1) of the spur: `{ x, z, r, depth }`. */
export function groveBowl(n, side) {
  const { across, back, r, depth } = GROVE.bowl
  const [x, z] = groveFrame(n).at(back, across * side)
  return { x, z, r, depth }
}

/** The door's outer face and the arrival spot before it, `{ x, z }` each. */
export function groveDoor(n) {
  const { at } = groveFrame(n)
  const [x, z] = at(GROVE.hut.hx, 0), [ax, az] = at(GROVE.hut.hx + GROVE.arrive, 0)
  return { face: { x, z }, arrive: { x: ax, z: az } }
}

/** The hut's footprint corners' and edge points' plan spots, for sampling the floor under it. */
export function hutFootprint(n) {
  const { at } = groveFrame(n), { hx, hz } = GROVE.hut, pts = []
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) pts.push(at((hx * i) / 2, (hz * j) / 2))
  return pts
}

/**
 * The hut's ruins rows `{ x, y, z, w, h, yaw, tilt, span, color }` on the floor level `y0` under it, with its chimney, woodpile and bench among them, and the plan posts `{ x, z }` that wall it. `groundAt(x, z)` is the floor height there.
 */
export function hutRows(n, y0, groundAt) {
  const { at, yawU, yawV } = groveFrame(n)
  const { hx, hz, wall, rise, thick: T, door } = GROVE.hut
  const rows = []
  const box = (u, v, base, span, w, h, yaw, color, tilt = 0) => {
    const [x, z] = at(u, v)
    rows.push({ x, y: base, z, w, h, yaw, tilt, span, color })
  }
  const base = y0 - 0.2, top = y0 + wall
  // Walls: two sides full length, the back and the front's two halves between them, a lintel over the doorway.
  for (const s of [-1, 1]) box(0, s * (hz - T / 2), base, 2 * hx, T, wall + 0.2, yawU, STONE)
  box(-(hx - T / 2), 0, base, 2 * hz - 2 * T, T, wall + 0.2, yawV, STONE)
  const half = hz - T - door / 2
  for (const s of [-1, 1]) box(hx - T / 2, s * (door / 2 + half / 2), base, half, T, wall + 0.2, yawV, STONE)
  const sill = y0 + 2.3
  box(hx - T / 2, 0, sill, door + 0.1, T, top - sill, yawV, WOOD)
  // The door in its frame, with an iron pull, as rows so it costs no draw of its own.
  box(hx - T / 2, 0, y0, door - 0.1, 0.12, sill - y0, yawV, DOOR)
  box(hx + 0.02, door / 4, y0 + 1.1, 0.1, 0.05, 0.3, yawV, IRON)
  // Gable ends: three steps of stone under the ridge.
  for (const u of [-(hx - T / 2), hx - T / 2]) for (let i = 0; i < 3; i++) box(u, 0, top + (i * rise) / 3, (2 * hz - 2 * T) * (0.8 - 0.3 * i), T, rise / 3, yawV, STONE)
  // Roof: two thatched slabs from the ridge down to eaves past the walls.
  const eave = hz + 0.3, slope = Math.hypot(eave, rise), theta = Math.atan2(rise, eave)
  for (const s of [-1, 1]) box(0, (s * eave) / 2, top + rise / 2 - 0.05, 2 * hx + 0.6, slope, 0.18, yawU, THATCH, s * theta)
  // Chimney on the back gable, a woodpile along the side wall.
  box(-hx + 0.55, 0, base, 0.7, 0.7, wall + rise + 0.9, yawU, STONE)
  for (let k = 0; k < 5; k++) {
    const layer = k < 3 ? 0 : 1, v = hz + 0.45 + (layer === 0 ? k * 0.3 : 0.15 + (k - 3) * 0.3)
    const [x, z] = at(-0.4, v)
    box(-0.4, v, groundAt(x, z) - 0.05 + layer * 0.26, 1.8, 0.26, 0.26, yawU, WOOD)
  }
  const [bx, bz] = at(hx + BENCH.u, BENCH.v), bg = groundAt(bx, bz)
  box(hx + BENCH.u, BENCH.v, bg + BENCH.seat - 0.08, 1.2, 0.3, 0.08, yawV, WOOD)
  // Posts walling the footprint, so she stops at the stone.
  const posts = []
  for (let s = -hx; s <= hx; s += 0.3) for (const v of [-hz + 0.15, hz - 0.15]) posts.push(at(s, v))
  // The doorway is left open: she walks up to the door's face to go in.
  for (let s = -hz; s <= hz; s += 0.3) for (const u of [-hx + 0.15, hx - 0.15]) if (u < 0 || Math.abs(s) > door / 2 + 0.2) posts.push(at(u, s))
  return { rows, posts: posts.map(([x, z]) => ({ x, z })) }
}

/** The hermit's three spots (hermit-day.js), `{ x, y, z, yaw }` each, for the grove node `n` on the floor `groundAt(x, z)`: at the doorstep facing the door, at the woodpile, and on the bench (`y` its seat top) facing out. */
export function hermitSpots(n, groundAt) {
  const { at } = groveFrame(n), { hx, hz } = GROVE.hut
  const out = Math.atan2(n.dz, n.dx), spot = (u, v, yaw, rise = 0) => {
    const [x, z] = at(u, v)
    return { x, y: groundAt(x, z) + rise, z, yaw }
  }
  return { door: spot(hx + 1.2, 1, out + Math.PI), wood: spot(0.6, hz + 1.9, out - Math.PI / 2), bench: spot(hx + BENCH.u, BENCH.v, out, BENCH.seat) }
}
