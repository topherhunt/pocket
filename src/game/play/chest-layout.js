// Where a treasure chest stands, how its lid swings and where the things in it lie. Three-free. The mesh is cut and hinged by tools/mesh/adaptive/hinge.mjs, whose extras `hingeOf` reads.
// A chest's own frame: metres, the middle of its foot at the origin, its front on +z, turned `yaw` about y as three turns it.

const DEG = Math.PI / 180

/** The lid's angles from shut, radians: `open` as far as it goes, `crack` past which the chest counts as opened, `stay` past which it falls open and not shut when she lets go. */
export const LID = { open: 110 * DEG, crack: 8 * DEG, stay: 35 * DEG }

/** Clear floor round each thing in the chest, metres, and the most the things are spread apart to fill it. */
const GAP = 0.012
const SPREAD = 1.5
const STEP = 0.02

/** How far before it a chest's yaw looks for level ground, metres: the furthest from its middle `chestFrame` reads. */
export const FRONT_M = 1.4

/** How much of the ground's rise the chest may stand sunk in: its inside floor is 0.2 m up. */
const SINK = 0.12

/** A chest's hinge in its own frame, from the mesh's `extras.hinge`, the mesh's bounds and its longest side in metres: { scale, move, pivot: { y, z }, box: { x0, y0, z0, x1, y1, z1 } }, `move` taking the mesh to its foot before `scale`. */
export function hingeOf(hinge, { min, max }, size) {
  const scale = size / Math.max(...max.map((v, k) => v - min[k]))
  const move = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2]
  const [x0, y0, z0, x1, y1, z1] = hinge.box.map((v, k) => (v + move[k % 3]) * scale)
  return { scale, move, pivot: { y: (hinge.pivot[0] + move[1]) * scale, z: (hinge.pivot[1] + move[2]) * scale }, box: { x0, y0, z0, x1, y1, z1 } }
}

/** `chest`'s frame { x, y, z, yaw } on `surface(x, z)`: its front to the levellest ground beside it, its foot sunk no deeper than SINK. */
export function chestFrame(surface, chest, { hx, hz }) {
  const at = (yaw, u, w) => surface(chest.x + u * Math.cos(yaw) + w * Math.sin(yaw), chest.z - u * Math.sin(yaw) + w * Math.cos(yaw))
  const mid = surface(chest.x, chest.z)
  let yaw = 0, best = Infinity
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, off = Math.max(...[0.8, FRONT_M].map((w) => Math.abs(at(a, 0, w) - mid)))
    if (off < best - 0.02) { best = off; yaw = a }
  }
  const under = [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]].map(([u, w]) => at(yaw, u, w)).concat(mid)
  return { x: chest.x, y: Math.max(Math.min(...under), Math.max(...under) - SINK), z: chest.z, yaw }
}

/** World point (x, y, z) in frame `f`. */
export function into(f, x, y, z) {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), dx = x - f.x, dz = z - f.z
  return { x: dx * c - dz * s, y: y - f.y, z: dx * s + dz * c }
}

/** The lid angle at which its front would point at `p` (in the chest's frame) from the hinge, in (-90, 270] degrees. */
export function handAngle(pivot, p) {
  const a = Math.atan2(p.y - pivot.y, p.z - pivot.z)
  return a < -Math.PI / 2 ? a + 2 * Math.PI : a
}

/** Metres from `p` to the lid opened by `angle`, `lid` being its box shut { x0, y0, z0, x1, y1, z1 }; 0 inside it. */
export function lidDistance(pivot, lid, angle, p) {
  const c = Math.cos(angle), s = Math.sin(angle), dy = p.y - pivot.y, dz = p.z - pivot.z
  const q = [p.x, pivot.y + dy * c - dz * s, pivot.z + dy * s + dz * c]
  return Math.hypot(...[['x0', 'x1'], ['y0', 'y1'], ['z0', 'z1']].map(([a, b], k) => Math.max(lid[a] - q[k], 0, q[k] - lid[b])))
}

/** Where each of `feet` ([{ hx, hz }], half extents) lies on the floor of `box`: [{ x, z, yaw }] in the chest's frame, none over another. The biggest are laid first, from the back left, and the lot spread over the floor. */
export function lay(feet, box) {
  const W = box.x1 - box.x0, D = box.z1 - box.z0
  const put = []
  const order = feet.map((_, i) => i).sort((a, b) => feet[b].hx * feet[b].hz - feet[a].hx * feet[a].hz || a - b)
  for (const i of order) {
    const { hx, hz } = feet[i], both = [[hx, hz, 0], [hz, hx, Math.PI / 2]].map(([w, d, yaw]) => ({ w: w + GAP / 2, d: d + GAP / 2, yaw }))
    let spot = null
    for (let z = 0; z <= D && spot === null; z += STEP) for (let x = 0; x <= W && spot === null; x += STEP) for (const t of both) {
      const p = { i, x: x + t.w, z: z + t.d, ...t, yaw: t.yaw }
      if (p.x + t.w > W || p.z + t.d > D || put.some((q) => Math.abs(p.x - q.x) < t.w + q.w && Math.abs(p.z - q.z) < t.d + q.d)) continue
      spot = p
      break
    }
    if (spot === null) throw new Error(`chest-layout: ${feet.length} things do not fit in a chest`)
    put.push(spot)
  }
  const span = (at, half, room) => {
    const lo = Math.min(...put.map((p) => p[at] - p[half])), hi = Math.max(...put.map((p) => p[at] + p[half])), a = Math.min(...put.map((p) => p[at])), b = Math.max(...put.map((p) => p[at]))
    const k = b > a ? Math.min(SPREAD, 1 + (room - (hi - lo)) / (b - a)) : 1
    const mid = (a + b) / 2, left = Math.min(...put.map((p) => mid + (p[at] - mid) * k - p[half])), right = Math.max(...put.map((p) => mid + (p[at] - mid) * k + p[half]))
    return (v) => mid + (v - mid) * k + (room - left - right) / 2
  }
  const [ox, oz] = put.length === 0 ? [] : [span('x', 'w', W), span('z', 'd', D)]
  const out = []
  for (const p of put) out[p.i] = { x: box.x0 + ox(p.x), z: box.z0 + oz(p.z), yaw: p.yaw }
  return out
}
