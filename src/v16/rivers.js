// Rivers through the v16 swamps: each swamp patch is split by one winding line (two in a large patch), and the borders between swamp rooms on opposite sides of a line become a wide, deep channel. design/pocket/13-terrain-v8.md, "Swamp".
import { noise2, hash2 } from './noise.js'
import { sin, cos } from './num.js'

export const RIVERS = true // off: no swamp has a river

/** side(x, z): a bit per river of the swamp nearest the point, set on its far bank. Two rooms whose sides differ stand across a river. */
export function makeRivers(world, S) {
  const AR = world.atlas.res
  const R = world.swamps.map((W, i) => {
    const m2 = W.cells * AR * AR, a = (hash2(i, 7, S + 90) / 4294967296) * Math.PI
    return { x: W.x, z: W.z, ux: cos(a), uz: sin(a), two: m2 > 9e4, wind: 0.35 * Math.sqrt(m2) }
  })
  return (x, z) => {
    if (!RIVERS || !R.length) return 0
    let W = R[0], bd = Infinity
    for (const Q of R) { const d = (x - Q.x) ** 2 + (z - Q.z) ** 2; if (d < bd) { bd = d; W = Q } }
    const dx = x - W.x, dz = z - W.z
    const f = dx * W.ux + dz * W.uz + W.wind * noise2(x / 170, z / 170, S + 91), g = dz * W.ux - dx * W.uz + W.wind * (0.3 + noise2(x / 170, z / 170, S + 92))
    return (f > 0 ? 1 : 0) | (W.two && g > 0 ? 2 : 0)
  }
}
