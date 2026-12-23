// v19's land: v16's (src/v16/world.js) with rugged hills on the sea's bed (design/pocket/26-terrain-v19.md, "The sea's bed"). Nothing shallower than CRAG.from changes, so the coast, the wading water and the land stand as they were. Three-free.
import { makeWorld as makeLand } from '../v16/world.js'
export * from '../v16/world.js' // its constants; the makeWorld below stands in for its own
import { noise2, ridged2, cell2, hash2, smoothstep } from '../v16/noise.js'

const CRAG = { from: 3, full: 11, clear: 3.6, room: 0.85 } // the depth (m) the hills start at and are whole by; the depth none rises past, and the share of the water above that one may take
const RIDGE = [[130, 27], [49, 13]], BUMP = [[18, 3], [8, 1.1]] // ridges, then lumps: how long (m) and how tall (m)
const LEDGE = { size: 24, tall: 10, tilt: 0.35 }, STONE = { size: 13, tall: [1.6, 5], share: 0.45 } // broken slabs of rock, and boulders: the cell (m) and how tall (m); how far a slab leans, metres a metre; the share of cells that hold one
const PLAIN = 300 // sand lies between the hills in patches about this wide (m)

/** v16's makeWorld, whose T has the hills in every layer but the macro and 'plan', the coast's land with a plain bed. The rooms are planned from that one, as a floor fitted over a hill's edge moves by a hair, and a river's whole way with it. */
export function makeWorld(seed = 1) {
  const land = makeLand(seed), S = seed * 1000
  let res = 0
  /** What the hills add to a bed `deep` m down. */
  const crag = (x, z, deep) => {
    const wx = x + 16 * noise2(x / 70, z / 70, S + 901), wz = z + 16 * noise2(x / 70, z / 70, S + 902)
    const wild = 0.4 + 0.6 * smoothstep(-0.35, 0.15, noise2(x / PLAIN, z / PLAIN, S + 903))
    let h = 0
    RIDGE.forEach(([l, a], i) => { h += a * (ridged2(wx / l, wz / l, S + 904 + i, 2) - 0.42) * 1.6 })
    if (res < LEDGE.size / 3) { const c = cell2(wx / LEDGE.size, wz / LEDGE.size, S + 906), own = (c[2] >>> 9 & 255) / 255, lean = (c[2] >>> 17 & 255) / 40.6, edge = smoothstep(0.02, 0.14, c[1] - c[0]); if (own > 0.45) h += (LEDGE.tall * (own - 0.45) / 0.55 * 1.2 + LEDGE.tilt * LEDGE.size * ((wx / LEDGE.size - c[4]) * Math.cos(lean) + (wz / LEDGE.size - c[5]) * Math.sin(lean))) * edge }
    BUMP.forEach(([l, a], i) => { if (res < l / 2.5) h += a * noise2(x / l, z / l, S + 907 + i) })
    h *= wild
    if (res < STONE.size / 2.5) {
      const c = cell2(x / STONE.size, z / STONE.size, S + 910), u = (hash2(c[2] & 0xffff, 5, S + 911) >>> 12) / 1048576
      if (u < STONE.share * wild) { const tall = STONE.tall[0] + (STONE.tall[1] - STONE.tall[0]) * (u / STONE.share), r = 0.16 + 0.12 * (tall / STONE.tall[1]); h += tall * smoothstep(r, r * 0.45, c[0]) }
    }
    const most = Math.max(0, deep - CRAG.clear) * CRAG.room
    return (h > 0 ? (most ? most * (1 - Math.exp(-h / most)) : 0) : h) * smoothstep(CRAG.from, CRAG.full, deep)
  }
  const T = (x, z, layer) => { const y = land.T(x, z, layer); return layer === 'macro' || layer === 'plan' || y > -CRAG.from ? y : y + crag(x, z, -y) }
  return { ...land, T, grain: (r) => { res = r; land.grain(r) } }
}
