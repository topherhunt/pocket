// The lone hermit huts (design/pocket/peoples/dwellings.md, Hermitages): a few stone huts, one biome's roof each, standing off the roads at the end of a footpath that forks away from one. Sited on the island plan after the settlements; each is an `{ id, people: 'hermit', ... }` site, built by dwellings/hermit.js, with the one resident hermit of PocketHost's 'recluse' speakers. Three-free.
import { WORLD_HALF } from '../config.js'
import { HERMIT } from './settlements.js'

export const HERMITAGE = {
  count: 6,
  // Metres the hut stands off the road it forks from.
  off: [60, 170],
  // Metres between huts, and the pad (m) kept clear of every other place's footprint and of the roads and trails.
  spacing: 400,
  clear: 50,
  way: 24,
  // The footpath leaves from the door's front, this many metres out from the hut's middle.
  door: 6,
  // The most the ground may spread (m) over the hut's ring and the door's front, and the least coast distance (m).
  level: 1.6,
  coast: 40,
  // Biomes a hut may stand in: not the desert, whose roads are too far apart for a hut to stand clear of a way.
  biomes: ['forest', 'jungle', 'swamp', 'canyon', 'snow'],
}

function rng(...ns) {
  let h = 2166136261
  for (const n of ns) h = Math.imul(h ^ Math.round(n * 100), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

/**
 * The huts as `{ id, people: 'hermit', biome, x, y, z, r, yaw, seed, foot }`, `yaw` the way the door faces (toward the road it forks from) and `foot` the trail end `{ id, x, z, nx, nz, y }` at the door's front. `roads` are the road ways' points `[x, y, z]` in runs (`[[pt...]...]`), `coast` signed metres inland, `biome` the biome id, `surface` the ground, `wetAt(x, z)` whether it is under water, `keepOut(x, z, r)` whether a placed place is that near, `nearWay(x, z, r)` whether any road or trail is, and `reaches(m)` whether a trail from the end `m` reaches a road. Spread over the biomes in turn so each biome has one before any has two.
 */
export function siteHermitages({ seed, roads, coast, biome, surface, wetAt, keepOut, nearWay, reaches }) {
  const rand = rng(seed, 6101)
  const edge = WORLD_HALF - 200
  const byBiome = Object.fromEntries(HERMITAGE.biomes.map((b) => [b, []]))
  for (const run of roads) {
    for (let i = 2; i < run.length - 2; i += 2) {
      const [px, , pz] = run[i], [ax, , az] = run[i - 2], [bx, , bz] = run[i + 2]
      const t = Math.hypot(bx - ax, bz - az)
      if (t === 0) continue
      for (let k = 0; k < 2; k++) {
        const side = rand() < 0.5 ? -1 : 1
        const off = HERMITAGE.off[0] + rand() * (HERMITAGE.off[1] - HERMITAGE.off[0])
        const nx = -((bz - az) / t) * side, nz = ((bx - ax) / t) * side
        const x = px + nx * off, z = pz + nz * off
        if (Math.max(Math.abs(x), Math.abs(z)) > edge || coast(x, z) < HERMITAGE.coast) continue
        const b = biome(x, z)
        if (b in byBiome) byBiome[b].push({ x, z, biome: b, yaw: Math.atan2(-nz, -nx), jitter: rand() })
      }
    }
  }
  const free = (c, placed) => {
    if (placed.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < HERMITAGE.spacing)) return false
    if (keepOut(c.x, c.z, HERMIT.r + HERMITAGE.clear) || nearWay(c.x, c.z, HERMITAGE.way)) return false
    const c0 = Math.cos(c.yaw), s0 = Math.sin(c.yaw)
    const fx = c.x + c0 * HERMITAGE.door, fz = c.z + s0 * HERMITAGE.door
    const pts = [[c.x, c.z], [fx, fz], ...[3, 5, 7].flatMap((r) => Array.from({ length: 12 }, (_, k) => [c.x + Math.cos((k / 12) * 2 * Math.PI) * r, c.z + Math.sin((k / 12) * 2 * Math.PI) * r]))]
    if (pts.some(([x, z]) => wetAt(x, z) || nearWay(x, z, 6))) return false
    const hs = pts.map(([x, z]) => surface(x, z))
    if (Math.max(...hs) - Math.min(...hs) > HERMITAGE.level) return false
    return reaches({ id: 'probe', x: fx, z: fz, nx: c0, nz: s0, y: surface(fx, fz) })
  }
  const placed = []
  const lists = HERMITAGE.biomes.map((b) => byBiome[b].sort((a, c) => a.jitter - c.jitter))
  let progress = true
  while (placed.length < HERMITAGE.count && progress) {
    progress = false
    for (const list of lists) {
      if (placed.length >= HERMITAGE.count) break
      while (list.length > 0) {
        const c = list.shift()
        if (!free(c, placed)) continue
        const fx = c.x + Math.cos(c.yaw) * HERMITAGE.door, fz = c.z + Math.sin(c.yaw) * HERMITAGE.door
        const id = `hermitage:${placed.length}`
        placed.push({ id, people: 'hermit', biome: c.biome, x: c.x, y: surface(c.x, c.z), z: c.z, r: HERMIT.r, yaw: c.yaw, seed: Math.floor(rng(seed, c.x, c.z, 92)() * 1e9), foot: { id, x: fx, z: fz, nx: Math.cos(c.yaw), nz: Math.sin(c.yaw), y: surface(fx, fz) } })
        progress = true
        break
      }
    }
  }
  return placed
}
