// The abandoned hermit's hut by the opening cove (design/pocket/quests/opening.md, peoples/dwellings.md): where the survivor rests and she heals between fights. Sited from the cove, laid out in local metres, placed in world ones. Three-free.

import { WORLD_HALF } from '../config.js'

/** The footprint disc and draw range, as layers/settlements.js specs: drawn like a settlement, not hidden. */
export const HUT = { r: 9, cull: 260, hidden: false }

/** Local metres: `u` runs along the door axis (+u out of the door), `v` across (+v to the door's left). Outer half sizes, the wall's thickness, the roof's rise, the door's width and height, the floor's rise over the highest ground. */
export const PLAN = { hx: 3, hz: 2.3, wall: 0.3, rise: 1.4, door: { w: 1.2, h: 2.0 }, step: 0.12 }

/** Where the hut stands from the cove: metres inland along the cove's inland unit, and metres aside of it (either side). */
const REACH = { along: [38, 120], aside: [12, 50], step: 4 }
/** The most the ground may vary (m) over a ring of radius r about the hut: its walls stand on the foundation below the floor. */
const LEVEL = { spread: 1, r: 3.8 }

const TAU = 2 * Math.PI
const hash = (...ns) => {
  let h = 2166136261
  for (const n of ns) h = Math.imul(h ^ Math.round(n * 100), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * The hut's site `{ id: 'hut', people: 'hut', biome: 'forest', x, y, z, r, yaw, floor, seed }`: the flattest dry ground within REACH of the cove `spawn` ({ x, z, nx, nz }, the unit pointing inland), clear of `sites`, its door (`yaw`) turned to the cove. `floor` is the world height of its floor. `wetAt(x, z)` and `surface(x, z)` take world metres. Throws when there is no ground for it.
 */
export function siteHut({ seed, spawn, surface, wetAt, sites }) {
  let best = null
  for (let a = REACH.along[0]; a <= REACH.along[1]; a += REACH.step) {
    for (let b = REACH.aside[0]; b <= REACH.aside[1]; b += REACH.step) for (const side of [-1, 1]) {
      const x = spawn.x + spawn.nx * a - spawn.nz * b * side, z = spawn.z + spawn.nz * a + spawn.nx * b * side
      if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 24) continue
      const hs = [surface(x, z)]
      let wet = wetAt(x, z)
      for (let k = 0; k < 16; k++) {
        const px = x + Math.cos((k / 16) * TAU) * LEVEL.r, pz = z + Math.sin((k / 16) * TAU) * LEVEL.r
        hs.push(surface(px, pz))
        wet ||= wetAt(px, pz)
      }
      if (wet || sites.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + HUT.r + 20)) continue
      const spread = Math.max(...hs) - Math.min(...hs)
      if (spread > LEVEL.spread) continue
      const score = spread + (a + b) / 150
      if (best !== null && score >= best.score) continue
      best = { score, x, z, y: hs[0], high: Math.max(...hs) }
    }
  }
  if (best === null) throw new Error('siteHut: no level dry ground by the opening cove for the hut')
  const { x, z, y, high } = best
  return { id: 'hut', people: 'hut', biome: 'forest', x, y, z, r: HUT.r, yaw: Math.atan2(spawn.z - z, spawn.x - x), floor: high + PLAN.step, seed: Math.floor(hash(seed, x, z, 93) * 1e9) }
}

/** Local (u, v) of each thing inside: two beds in the back corners (pillows toward the back wall), the survivor's chair facing the door, the table with the diary at the back, the cold hearth in the left wall (+v), the lamp. */
export const INSIDE = {
  beds: [[-1.65, 1.5], [-1.65, -1.5]],
  hearth: [1.3, PLAN.hz],
  bed: { len: 1.9, wid: 0.9, top: 0.45 },
  chair: [-0.9, 0],
  table: [-2.3, 0],
  diary: [-2.3, 0],
  lamp: [-2.3, 0],
}

/** Outside, where he potters: local (u, v) waypoints, looped in order. */
export const POTTER = [[5.2, 1.6], [5.6, -1.4], [3.4, -4.4], [0.2, -4.7], [-3.2, -4.2], [-4.6, 0], [-3.2, 4.2], [0.2, 4.7], [3.4, 4.4]]

/** The world point of local (u, v) on `site`. */
export const hutAt = (site, u, v) => {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw)
  return { x: site.x + c * u - s * v, z: site.z + s * u + c * v }
}

/**
 * The hut's furniture in world metres: `beds` as vitals.js takes them (x, z, top, floor, yaw so that (sin yaw, cos yaw) points at the pillow, len, wid, i, free), the `chair` { x, z, yaw (the way he faces), seat }, the `diary` point, the `door` point and its outward unit, and the `potter` points.
 */
export function hutLayout(site) {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw)
  const { len, wid, top } = INSIDE.bed
  const beds = INSIDE.beds.map(([u, v], i) => {
    const p = hutAt(site, u, v)
    // Pillow toward the back wall: the direction -u in world metres.
    return { x: p.x, z: p.z, top: site.floor + top, floor: site.floor, yaw: Math.atan2(-c, -s), len, wid, i, free: true }
  })
  const ch = hutAt(site, ...INSIDE.chair)
  const door = hutAt(site, PLAN.hx, 0)
  return {
    beds,
    chair: { x: ch.x, z: ch.z, yaw: site.yaw, seat: site.floor },
    diary: hutAt(site, ...INSIDE.diary),
    door: { ...door, nx: c, nz: s },
    potter: POTTER.map(([u, v]) => hutAt(site, u, v)),
  }
}
