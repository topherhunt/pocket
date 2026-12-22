// The part of the island a v18 bake covers: whole sectors, with a margin so the rooms at their edges are whole.
import { HALF } from '../v16/world.js'

const MARGIN = 40, SHELF = 20 // metres planned past a sector's edge, and out to sea from its shore

/** { within(x, z), core(x, z), box } over the sectors given. core is the sectors alone; within and box add the margin. */
export function region(world, ids) {
  const A = world.atlas, ok = new Set(ids), box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }
  for (let k = 0; k < A.n * A.n; k++) {
    if (!ok.has(A.sector[k]) || A.D[k] < -SHELF) continue
    const x = -HALF + ((k % A.n) + 0.5) * A.res, z = -HALF + (Math.floor(k / A.n) + 0.5) * A.res
    box.x0 = Math.min(box.x0, x - MARGIN); box.x1 = Math.max(box.x1, x + MARGIN); box.z0 = Math.min(box.z0, z - MARGIN); box.z1 = Math.max(box.z1, z + MARGIN)
  }
  const core = (x, z) => ok.has(world.sectorAt(x, z))
  const within = (x, z) => core(x, z) || core(x + MARGIN, z) || core(x - MARGIN, z) || core(x, z + MARGIN) || core(x, z - MARGIN)
  return { within, core, box }
}
