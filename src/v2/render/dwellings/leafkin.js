// A Leafkin hamlet (design/pocket/peoples/dwellings.md, leafkin.md): five or six of the Leafkin houses (render/house-exterior.js) in a ring on a forest hollow, doors to the middle, a trodden clay yard and a hearth ring between them. Each house is built whole and merged in.
import { Build, MAT, TAU, warpFor } from './kit.js'
import { buildHouse, rollHouse } from '../house-exterior.js'

/** The hamlet for `site` (people, x, y, z, r, seed) on `ctx` ({ ground, level }). */
export function buildLeafkin(site, ctx) {
  const b = new Build(site, ctx)
  const rng = b.rng
  const n = 5 + Math.floor(rng() * 2)
  const ring = 11.5
  const solid = [], glass = []
  const { hi } = b.span(0, 0, ring)
  const yard = hi + 0.05
  // The yard: a clay disc, a ring of hearth stones at its middle.
  b.turn(0, 0, 0, [[ring - 3.2, yard - 0.4], [ring - 3.2, yard], [0, yard]], MAT.dirt, { segs: 16 })
  b.turn(0, yard, 0, [[1.5, 0], [1.5, 0.28], [1.1, 0.34], [1.0, 0.05]], MAT.stone, { segs: 10 })
  b.turn(0, yard + 0.02, 0, [[0.9, 0], [0.9, 0.06], [0, 0.1]], MAT.dirt, { segs: 8 })
  b.lamps.push({ x: site.x, y: site.y + yard + 0.9, z: site.z, r: 10 })
  b.foot(0, 0, ring - 3)
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.2 + rng() * 0.6) / n) * TAU, d = ring + (rng() - 0.5) * 2
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    const yaw = a + Math.PI
    const built = buildHouse(rollHouse(Math.floor(site.seed / 7) + k * 31, 3.75 + rng() * 1.75))
    const gy = b.span(x, z, built.trunk.r + 0.8)
    const y = gy.hi - 0.15
    solid.push({ geometry: built.geometry, x, y, z, yaw })
    glass.push({ geometry: built.glow, x, y, z, yaw })
    b.stone(b.frame(x, 0, z, yaw), built.trunk.r * 0.9, built.trunk.r * 0.9, y, y + built.top * 0.8)
    b.foot(x, z, built.reach + 0.5)
    b.lamps.push(...built.lights.map((l) => {
      const c = Math.cos(yaw), s = Math.sin(yaw)
      return { x: site.x + x + l.p[0] * c - l.p[2] * s, y: site.y + y + l.p[1], z: site.z + z + l.p[0] * s + l.p[2] * c, r: 8 }
    }))
    const dx = x + Math.cos(yaw) * (built.trunk.r + 1.6), dz = z + Math.sin(yaw) * (built.trunk.r + 1.6)
    if (k < 4) b.folk.push({ role: ['elder', 'forager', 'weaver', 'child'][k], x: dx, y: b.gy(dx, dz), z: dz, yaw: yaw + Math.PI })
  }
  b.extraSolid = solid
  b.extraGlass = glass
  return b.result(warpFor(site.seed, 0.12))
}
