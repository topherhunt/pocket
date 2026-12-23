// Free flight round baked terrain, for the terrain viewers: the camera is a ball that slides along whatever ground it meets, and flies the faster the further it is from the nearest ground in any direction (design/pocket/24-terrain-v18.md, "Flying in the viewer"). Three-free.
export const FLY = { low: 10, high: 1000, from: 2, to: 500 } // speed (m/s) at `from` metres from the nearest ground and at `to`
const BALL = 1 // the camera's radius (m): its near plane's corners reach 0.7 m
const REST = 0.6 // a step that leaves less of the ball clear than this is not taken

/** The point of triangle a b c (offsets into v) nearest p, into out. */
function nearestOn(v, a, b, c, px, py, pz, out) {
  const ax = v[a], ay = v[a + 1], az = v[a + 2], ux = v[b] - ax, uy = v[b + 1] - ay, uz = v[b + 2] - az, wx = v[c] - ax, wy = v[c + 1] - ay, wz = v[c + 2] - az
  const at = (s, t) => { out[0] = ax + ux * s + wx * t; out[1] = ay + uy * s + wy * t; out[2] = az + uz * s + wz * t }
  const d1 = ux * (px - ax) + uy * (py - ay) + uz * (pz - az), d2 = wx * (px - ax) + wy * (py - ay) + wz * (pz - az)
  if (d1 <= 0 && d2 <= 0) return at(0, 0)
  const uu = ux * ux + uy * uy + uz * uz, uw = ux * wx + uy * wy + uz * wz, ww = wx * wx + wy * wy + wz * wz
  const d3 = d1 - uu, d4 = d2 - uw, d5 = d1 - uw, d6 = d2 - ww
  if (d3 >= 0 && d4 <= d3) return at(1, 0)
  if (d6 >= 0 && d5 <= d6) return at(0, 1)
  const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0)
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6))
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / (d4 - d3 + d5 - d6); return at(1 - t, t) }
  const sum = va + vb + vc
  if (!(sum > 0)) return at(0, 0) // a sliver with no area
  at(vb / sum, vc / sum)
}

/**
 * tiles(): the tiles to fly among, each { x, z, s, y0, y1 }; mesh(tile): { xyz, idx } in world metres; owns(tile, x, z): whether the tile's ground is drawn there; sea: whether the sea at y 0 holds the camera up, or it may dive.
 * -> { nearest(p, reach), speed(p), move(p, dx, dy, dz), place() }. Call place() when the camera is put somewhere.
 */
export function makeFlight({ tiles, mesh, owns, sea = true }) {
  const q = [0, 0, 0], hit = { d: Infinity, x: 0, y: 0, z: 0, inside: false }
  let fresh = true, buried = false
  /** The nearest ground to p within reach. */
  function nearest(p, reach) {
    const { x, y, z } = p, near = []
    for (const t of tiles()) { const d = Math.hypot(Math.max(t.x - x, 0, x - t.x - t.s), Math.max(t.y0 - y, 0, y - t.y1), Math.max(t.z - z, 0, z - t.z - t.s)); if (d < reach) near.push([d, t]) }
    near.sort((a, b) => a[0] - b[0])
    let best = reach * reach, facing = 0
    hit.d = Infinity; hit.inside = false
    for (const [d, t] of near) {
      if (d * d > best) break
      const { xyz: v, idx } = mesh(t)
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3
        const gx = Math.max(Math.min(v[a], v[b], v[c]) - x, 0, x - Math.max(v[a], v[b], v[c])), gy = Math.max(Math.min(v[a + 1], v[b + 1], v[c + 1]) - y, 0, y - Math.max(v[a + 1], v[b + 1], v[c + 1])), gz = Math.max(Math.min(v[a + 2], v[b + 2], v[c + 2]) - z, 0, z - Math.max(v[a + 2], v[b + 2], v[c + 2]))
        if (gx * gx + gy * gy + gz * gz > best + 1e-6) continue
        nearestOn(v, a, b, c, x, y, z, q)
        const dx = x - q[0], dy = y - q[1], dz = z - q[2], e = dx * dx + dy * dy + dz * dz
        if (e > best + 1e-6 || !owns(t, q[0], q[2])) continue
        // Faces that share the nearest edge or corner tie; the one seen most squarely says which side p is on.
        const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, side = (nx * dx + ny * dy + nz * dz) / (Math.hypot(nx, ny, nz) * Math.sqrt(e) || 1)
        if (e < best - 1e-6 || Math.abs(side) > Math.abs(facing)) facing = side
        if (e < best || hit.d === Infinity) { best = Math.min(best, e); hit.d = Math.sqrt(e); hit.x = q[0]; hit.y = q[1]; hit.z = q[2] }
      }
    }
    hit.inside = facing < 0
    return hit
  }
  /** Pushes the ball off the ground, and up out of a sea that holds; whether it then has room. */
  function settle(p) {
    for (let n = 0; n < 8; n++) {
      if (sea) p.y = Math.max(p.y, BALL)
      const h = nearest(p, BALL)
      if (h.d >= BALL - 1e-3) return true
      const k = (BALL - h.d) / Math.max(h.d, 1e-6)
      p.x += (p.x - h.x) * k; p.y += (p.y - h.y) * k; p.z += (p.z - h.z) * k
    }
    return nearest(p, BALL).d >= REST
  }
  return {
    nearest,
    place() { fresh = true },
    speed(p) {
      const d = Math.min(nearest(p, FLY.to).d, sea ? Math.max(p.y, 0) : Infinity)
      return FLY.low + (FLY.high - FLY.low) * Math.max(0, Math.min(1, (d - FLY.from) / (FLY.to - FLY.from)))
    },
    /** Moves p by (dx, dy, dz), sliding along the ground and never through it. Put inside the rock, it flies free until it is out. */
    move(p, dx, dy, dz) {
      const len = Math.hypot(dx, dy, dz)
      if (fresh) { buried = nearest(p, FLY.to).inside; fresh = false }
      for (let left = len; left > 1e-6;) {
        const h = nearest(p, left + BALL)
        if (buried && !h.inside && h.d < Infinity) buried = false
        const step = Math.min(left, buried ? BALL / 2 : Math.max(BALL / 2, h.d - BALL)), x = p.x, y = p.y, z = p.z
        p.x += (dx / len) * step; p.y += (dy / len) * step; p.z += (dz / len) * step
        left -= step
        if (!buried && !settle(p)) { p.x = x; p.y = y; p.z = z; return }
      }
    },
  }
}
