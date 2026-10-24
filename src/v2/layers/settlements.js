// The island's nonhuman settlements (design/pocket/peoples/dwellings.md): where each people lives, sited deterministically from the terrain. Three-free.

import { WORLD_HALF } from '../config.js'
import { HUT } from './hut.js'

// Per people: the biomes it lives in with how many sites each, the footprint disc `r` (under 32 so nearWay's grid can see it), the least `coast` m inland, `spacing` m between its own sites, `cull` the draw range, and `pick` the terrain test. A people's site is its dwellings' whole layout, drawn by render/dwellings from the site's seed. A `hidden` people's site draws nothing: it is a glade entered through a hollow boulder pinned to its centre (`hiddenSites`, Rocks `pins`).
export const SETTLEMENTS = {
  leafkin: { biomes: { forest: 3 }, r: 24, coast: 250, spacing: 900, cull: 260, hidden: true },
  windsworn: { biomes: { canyon: 3 }, r: 30, coast: 200, spacing: 800, cull: 1800 },
  mirefolk: { biomes: { swamp: 2, jungle: 1 }, r: 31, coast: 120, spacing: 600, cull: 420 },
  bonewardens: { biomes: { snow: 3 }, r: 28, coast: 1000, spacing: 450, cull: 700 },
  rememberers: { biomes: { snow: 2 }, r: 20, coast: 1300, spacing: 600, cull: 320 },
}

/** The hermit's hut (design/pocket/quests/shipmate.md): one more site, not a people, beside a snow cave mouth. `hidden` is false and it is drawn like a settlement. */
export const HERMIT = { r: 9, cull: 300, hidden: false }
const HERMIT_OUT = 13

/** The Vault (design/pocket/systems/corruption.md, Vault): one more site on the bench pocket/vault.js picks, drawn like a settlement. The seed well stands `WELL_U` m out of its door, on the door axis. */
export const VAULT = { r: 22, cull: 700, hidden: false }
export const WELL_U = 13

/** The footprint spec of site `s`: the hermit's, the opening hut's or its people's. */
export const specOf = (s) => (s.people === 'hermit' ? HERMIT : s.people === 'hut' ? HUT : s.people === 'vault' ? VAULT : SETTLEMENTS[s.people])

const GRID = 32
const TAU = 2 * Math.PI

function hash(...ns) {
  let h = 2166136261
  for (const n of ns) h = Math.imul(h ^ Math.round(n * 100), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

// The ground at the centre and on rings of 8 points at each radius in `radii`, as { h0, rings: [[h]...] }.
function sample(surface, x, z, radii) {
  const rings = radii.map((r) => Array.from({ length: 8 }, (_, k) => surface(x + Math.cos((k / 8) * TAU) * r, z + Math.sin((k / 8) * TAU) * r)))
  return { h0: surface(x, z), rings }
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length
const spread = (a) => Math.max(...a) - Math.min(...a)

/** The downhill unit (dx, dz) and the plane's slope (rise per metre) of the ring `ring` of radius r. */
function gradient(ring, r) {
  let gx = 0, gz = 0
  for (let k = 0; k < 8; k++) { gx += ring[k] * Math.cos((k / 8) * TAU); gz += ring[k] * Math.sin((k / 8) * TAU) }
  gx /= 4 * r; gz /= 4 * r
  const g = Math.hypot(gx, gz)
  return g < 1e-6 ? { dx: 1, dz: 0, slope: 0 } : { dx: -gx / g, dz: -gz / g, slope: g }
}

// Each test returns { score, yaw } for a candidate, or null. `at.wetAt` is whether (x, z) is under water, `at.depth` the water's depth there.
const PICK = {
  // A hollow: flat inside, the ground rising round it.
  leafkin(x, z, { surface, wetAt }) {
    const S = sample(surface, x, z, [14, 30])
    if (spread([S.h0, ...S.rings[0]]) > 2.5 || gradient(S.rings[0], 14).slope > 0.2) return null
    const cup = mean(S.rings[1]) - S.h0
    if (cup < 1.5 || wetAt(x, z)) return null
    return { score: cup, yaw: 0 }
  },
  // A crag top, standing well proud of the ground round it and level enough for a pier-built deck. The doors face the way the ground falls.
  windsworn(x, z, { surface, wetAt }) {
    const S = sample(surface, x, z, [16, 100])
    const relief = spread([S.h0, ...S.rings[0]])
    if (relief > 12 || wetAt(x, z)) return null
    const prom = S.h0 - mean(S.rings[1])
    if (prom < 25) return null
    const g = gradient(S.rings[1], 100)
    return { score: prom - relief * 2, yaw: Math.atan2(g.dz, g.dx) }
  },
  // A wet margin: shallow water over part of the ground, none of it deep.
  mirefolk(x, z, { surface, wetAt, depth }) {
    const pts = [[x, z]]
    for (const r of [10, 20, 28]) for (let k = 0; k < 8; k++) pts.push([x + Math.cos((k / 8) * TAU) * r, z + Math.sin((k / 8) * TAU) * r])
    const wet = pts.filter(([px, pz]) => wetAt(px, pz))
    const share = wet.length / pts.length
    if (share < 0.25 || share > 0.75 || wet.some(([px, pz]) => depth(px, pz) > 2.5)) return null
    const hs = pts.map(([px, pz]) => surface(px, pz))
    if (spread(hs) > 4.5) return null
    return { score: 1 - Math.abs(share - 0.5), yaw: 0 }
  },
  // A mountainside: sloping steadily with a wall of ground behind. The door faces downhill.
  bonewardens(x, z, { surface }) {
    const S = sample(surface, x, z, [12, 24])
    const g = gradient(S.rings[0], 12)
    if (g.slope < 0.3 || g.slope > 0.75) return null
    const back = surface(x - g.dx * 14, z - g.dz * 14) - S.h0
    const fall = S.h0 - surface(x + g.dx * 20, z + g.dz * 20)
    if (back < 4 || fall < 4) return null
    const resid = Math.max(...S.rings[1].map((h, k) => Math.abs(h - (S.h0 + g.slope * -(Math.cos((k / 8) * TAU) * g.dx + Math.sin((k / 8) * TAU) * g.dz) * 24))))
    if (resid > 4) return null
    return { score: 10 - resid - Math.abs(g.slope - 0.5) * 10, yaw: Math.atan2(g.dz, g.dx) }
  },
  // A bench on the massif: level ground for a shaft head.
  rememberers(x, z, { surface }) {
    const S = sample(surface, x, z, [14])
    if (spread([S.h0, ...S.rings[0]]) > 2.5) return null
    return { score: S.h0, yaw: 0 }
  },
}

/**
 * The settlements as `{ id, people, biome, x, y, z, r, yaw, seed }`. `coast` is signed metres to the coastline (positive inland), `biome` the biome id, `surface` the ground, `wetAt(x, z)` whether it is under water and `depth(x, z)` how deep, `keepOut(x, z, r)` whether a sited place is within, `nearWay(x, z, r)` whether a road or trail is (r under 32). Sited people by people, each best candidate first, `spacing` m from its own kind. Deterministic from `seed`.
 */
export function siteSettlements({ seed, coast, biome, surface, wetAt, depth, keepOut, nearWay }) {
  const edge = WORLD_HALF - 200
  const out = []
  const ctx = { surface, wetAt, depth }
  for (const [people, S] of Object.entries(SETTLEMENTS)) {
    const rand = hash(seed, 5303, people.length, people.charCodeAt(0))
    const want = S.biomes
    const cands = []
    for (let gz = -edge; gz < edge; gz += GRID) for (let gx = -edge; gx < edge; gx += GRID) {
      const x = gx + rand() * GRID, z = gz + rand() * GRID
      const jitter = rand()
      if (coast(x, z) < S.coast) continue
      const b = biome(x, z)
      if (!(b in want)) continue
      const hit = PICK[people](x, z, ctx)
      if (hit === null) continue
      cands.push({ x, z, biome: b, score: hit.score + jitter * 0.01, yaw: hit.yaw })
    }
    cands.sort((a, b) => b.score - a.score)
    const mine = []
    const free = (c) => {
      if (mine.some((m) => Math.hypot(m.x - c.x, m.z - c.z) < S.spacing)) return false
      if (keepOut(c.x, c.z, S.r + 8) || out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < S.r + o.r + 40)) return false
      if (nearWay(c.x, c.z, Math.min(31, S.r + 6))) return false
      for (let k = 0; k < 8; k++) if (nearWay(c.x + Math.cos((k / 8) * TAU) * S.r * 0.7, c.z + Math.sin((k / 8) * TAU) * S.r * 0.7, Math.min(31, S.r * 0.5 + 6))) return false
      for (let k = 0; k < 8; k++) {
        const px = c.x + Math.cos((k / 8) * TAU) * S.r, pz = c.z + Math.sin((k / 8) * TAU) * S.r
        if (coast(px, pz) < 4 || (people !== 'mirefolk' && wetAt(px, pz))) return false
      }
      return true
    }
    const left = { ...want }
    for (const c of cands) {
      if (left[c.biome] === 0 || !free(c)) continue
      left[c.biome]--
      const site = { id: `${people}:${Math.round(c.x)},${Math.round(c.z)}`, people, biome: c.biome, x: c.x, y: surface(c.x, c.z), z: c.z, r: S.r, yaw: c.yaw, seed: Math.floor(hash(seed, c.x, c.z, 77)() * 1e9) }
      mine.push(site)
      out.push(site)
      if (Object.values(left).every((n) => n === 0)) break
    }
  }
  return out
}

/**
 * The hermit's site `{ id: 'hermit', people: 'hermit', biome: 'snow', x, y, z, r, yaw, seed, mouth }`: `HERMIT_OUT` m out from the snow-biome cave mouth nearest `from` whose ground there is level and clear of `sites`. `mouths` are `{ id, x, z, nx, nz }` (nx, nz pointing out of the hill). Throws when no mouth will do.
 */
export function siteHermit({ seed, mouths, biome, surface, from, sites, wetAt }) {
  const near = mouths.filter((m) => biome(m.x, m.z) === 'snow').sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))
  for (const m of near) {
    const x = m.x + m.nx * HERMIT_OUT, z = m.z + m.nz * HERMIT_OUT
    if (wetAt(x, z) || sites.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + HERMIT.r + 40)) continue
    const S = sample(surface, x, z, [HERMIT.r])
    if (spread([S.h0, ...S.rings[0]]) > 3) continue
    return { id: 'hermit', people: 'hermit', biome: 'snow', x, y: S.h0, z, r: HERMIT.r, yaw: Math.atan2(m.nz, m.nx), seed: Math.floor(hash(seed, x, z, 91)() * 1e9), mouth: m.id }
  }
  throw new Error('siteHermit: no snow cave mouth has level clear ground for a hut')
}

/** The Vault's site `{ id: 'vault', people: 'vault', biome: 'snow', x, y, z, r, yaw, seed }` at the bench `at` ({ x, z, y }), its door turned to `from` (the opening). */
export function siteVaultRecord({ seed, at, from }) {
  return { id: 'vault', people: 'vault', biome: 'snow', x: at.x, y: at.y, z: at.z, r: VAULT.r, yaw: Math.atan2(from.z - at.z, from.x - at.x), seed: Math.floor(hash(seed, at.x, at.z, 97)() * 1e9) }
}

/** The world (x, z) of the Vault's seed well. */
export const vaultWell = (site) => ({ x: site.x + Math.cos(site.yaw) * WELL_U, z: site.z + Math.sin(site.yaw) * WELL_U })

/** The sites of the hidden peoples: those that are entered, not drawn. */
export function hiddenSites(sites) {
  return sites.filter((s) => specOf(s).hidden === true)
}

/** Whether the disc `pad` m round (x, z) meets a drawn settlement's. */
export function settlementsOccupyAt(sites, x, z, pad) {
  for (const s of sites) if (specOf(s).hidden !== true && Math.hypot(s.x - x, s.z - z) < s.r + pad) return true
  return false
}
