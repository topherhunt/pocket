// Danger and the wild levels (bible §2 Progression), design/pocket/systems/danger.md. Pure: callers pass what the
// island queries say about a point. scripts/check-pocket-danger.mjs holds it to the doc on the baked island.

import { smoothstep } from '../sim/mathx.js'
import { TIERS } from './evolution.js'

// Biome tier, as src/v3/caverns.js ranks it; the gate checks they agree. TierField averages it, by the biome query's
// soft weights, over the point and BLEND's rings, so danger ramps across a border instead of stepping.
export const BIOME_TIER = { forest: 1, swamp: 2, canyon: 2, jungle: 3, desert: 3, snow: 4 }
export const BLEND = { ringsM: [100, 200], per: 8 }

// Danger is counted in tier steps, then divided by TOP to 0..1. The surface adds up to `wildSteps` as you leave the
// safe threads, full at `wildM` from the nearest; underground adds `caveSteps`, plus up to `deepSteps` by `deep`.
export const DANGER = { wildM: 300, wildSteps: 1, caveSteps: 1, deepSteps: 1, top: 5 }

// A gate is a road passage on a biome border: where the blended tier is within `bandTier` of a half-integer (the middle of
// a forest-swamp, swamp-jungle or jungle-snow ramp) and the road is within `roadM`, the road's safety discount is void and
// danger gains `steps`. It fades out within `townClearM` of any village, so no settlement's own approaches are gated.
export const GATE = { steps: 1.5, bandTier: [0.12, 0.35], roadM: [50, 160], townClearM: [40, 300] }

// The starting ring: within `m` metres of the opening cove only level-1 hatchlings, in packs of at most `pack`, are found (design/pocket/systems/danger.md, The starting ring), so the first fights are safe XP for a level-2 starter. Past it the gradient resumes.
export const START_RING = { m: 400, level: 1, pack: 1 }

// Per cent of encounters by tier at each danger in `at`, read linearly between. Every tier is in by 0.2, the forest's
// most remote ground, so each biome's surface holds them all; hatchlings never drop out.
export const MIX = {
  at: [0, 0.1, 0.2, 0.4, 0.6, 0.8, 1],
  H: [90, 75, 60, 45, 35, 28, 25],
  C: [10, 21, 28.5, 32, 30, 24, 15],
  S: [0, 3, 8, 15, 20, 25, 25],
  F: [0, 1, 3, 6, 11, 18, 30],
  A: [0, 0, 0.5, 2, 4, 5, 5],
}

// A level sits `danger` of the way from its tier's first wild level (TIERS.wild) to its `top`, spread by ±`spread`
// (triangular). The tops pass the tiers' evolution bands: a hatchling whose condition never came grows on unevolved.
// `lowTail` of hatchling rolls take a level drawn evenly from 1 up to that, so danger lifts their ceiling, not floor.
export const LEVELS = { spread: 0.12, lowTail: 0.25, top: { H: 60, C: 70, S: 80, F: 90, A: 100 } }

/** The blended biome tier over a BiomeQuery (`at(x, z, out)` filling class weights); `ids` are its classes' biome ids. */
export class TierField {
  constructor(query, ids) {
    this.query = query
    this.tiers = ids.map((id) => {
      if (!BIOME_TIER[id]) throw new Error(`TierField: no tier for biome ${id}`)
      return BIOME_TIER[id]
    })
    this.w = new Float32Array(ids.length)
  }

  at(x, z) {
    let sum = this.#one(x, z), n = 1
    for (const r of BLEND.ringsM) for (let k = 0; k < BLEND.per; k++, n++) {
      const a = ((k + 0.5) / BLEND.per) * 2 * Math.PI
      sum += this.#one(x + r * Math.cos(a), z + r * Math.sin(a))
    }
    return sum / n
  }

  #one(x, z) {
    this.query.at(x, z, this.w)
    let t = 0
    for (let c = 0; c < this.tiers.length; c++) t += this.w[c] * this.tiers[c]
    return t
  }
}

/**
 * How much of a gate holds a surface point, 0..1: the band across the border times nearness to a road times distance from
 * villages. Derived from what dangerAt already has, so every caller that asks it for danger gets the gates.
 */
export function gateAt({ tier, roadM, townM }) {
  const off = Math.abs((tier % 1) - 0.5) // 0 in the middle of a border ramp, 0.5 at a biome's heart
  const band = tier < 1.5 || tier > 3.5 ? 0 : 1 - smoothstep(GATE.bandTier[0], GATE.bandTier[1], off)
  return band * (1 - smoothstep(GATE.roadM[0], GATE.roadM[1], roadM)) * smoothstep(GATE.townClearM[0], GATE.townClearM[1], Math.max(0, townM))
}

/**
 * The danger 0..1 at a point, from its biome `tier` (1..4, blended by TierField). On the surface pass `{ tier, coastM,
 * roadM, townM }`: metres to the coast (positive inland), the nearest road and the nearest village's edge. Underground
 * pass `{ tier, cave: true, deep }`, with `deep` from CavernQuery.
 */
export function dangerAt(p) {
  if (!(p.tier >= 1 && p.tier <= 4)) throw new Error(`dangerAt: tier ${p.tier} is not 1..4`)
  let steps = p.tier - 1
  if (p.cave) {
    if (!(p.deep >= 0 && p.deep <= 1)) throw new Error(`dangerAt: deep ${p.deep} is not 0..1`)
    steps += DANGER.caveSteps + DANGER.deepSteps * p.deep
  } else {
    for (const k of ['coastM', 'roadM', 'townM']) if (!Number.isFinite(p[k])) throw new Error(`dangerAt: ${k} is ${p[k]}`)
    const gate = gateAt(p)
    const safeM = Math.max(Math.min(p.coastM, p.roadM, Math.max(0, p.townM)), gate * DANGER.wildM)
    steps += DANGER.wildSteps * smoothstep(0, DANGER.wildM, safeM) + GATE.steps * gate
  }
  return Math.min(1, steps / DANGER.top)
}

/** Each tier's share of encounters at `danger`, summing to 1. */
export function mixAt(danger) {
  if (!(danger >= 0 && danger <= 1)) throw new Error(`mixAt: danger ${danger} is not 0..1`)
  let i = 0
  while (i < MIX.at.length - 2 && danger > MIX.at[i + 1]) i++
  const f = (danger - MIX.at[i]) / (MIX.at[i + 1] - MIX.at[i])
  const out = {}
  for (const t of 'HCSFA') out[t] = (MIX[t][i] * (1 - f) + MIX[t][i + 1] * f) / 100
  return out
}

/** The levels a tier is found wild at, from danger 0 to 1. */
export const wildBand = (tier) => [TIERS[tier].wild[0], LEVELS.top[tier]]

/** The level at the middle of the spread for `tier` at `danger`. */
export function levelAt(tier, danger) {
  const [lo, hi] = wildBand(tier)
  return lo + (hi - lo) * danger
}

/** What turns up at `danger`: a tier from the mix, and a level in its wild band. `rand` returns 0..1. */
export function wildRoll(danger, rand) {
  const mix = mixAt(danger)
  let u = rand(), tier = 'H'
  for (const t of 'HCSFA') {
    tier = t
    if ((u -= mix[t]) < 0) break
  }
  const [lo, hi] = wildBand(tier)
  let at = Math.min(1, Math.max(0, danger + LEVELS.spread * (rand() + rand() - 1)))
  if (tier === 'H' && rand() < LEVELS.lowTail) at *= rand()
  return { tier, level: Math.round(lo + (hi - lo) * at) }
}

/**
 * Distances to the safe threads from the world plan: `roads` are [x, y, z] points, `towns` have { x, z, radius }.
 * Both read 0 inside and are capped at DANGER.wildM, past which danger no longer cares.
 */
export function safeThreads({ roads, towns }) {
  const CELL = 64, R = Math.ceil(DANGER.wildM / CELL)
  const grid = new Map()
  for (const [x, , z] of roads) {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(x, z)
  }
  return {
    roadM(x, z) {
      const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL)
      let best = DANGER.wildM ** 2
      for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
        const pts = grid.get(`${i},${j}`)
        if (pts) for (let n = 0; n < pts.length; n += 2) best = Math.min(best, (pts[n] - x) ** 2 + (pts[n + 1] - z) ** 2)
      }
      return Math.sqrt(best)
    },
    townM: (x, z) => Math.min(DANGER.wildM, ...towns.map((t) => Math.max(0, Math.hypot(t.x - x, t.z - z) - t.radius))),
  }
}

/**
 * The gates on a road network, as `[{ x, z, tier, from, to, points }]` sorted by `from` then distance from `origin`: road
 * points that `gateAt` holds at least half, joined into one gate when within `GATE_JOIN_M` of each other. `tier(x, z)` is
 * the TierField; `from` and `to` are the biome tiers either side of the border. For gates, not for danger, which asks gateAt.
 */
export const GATE_JOIN_M = 150
export function findGates({ roads, towns, tier, origin }) {
  const { townM } = safeThreads({ roads: [], towns })
  const hits = []
  for (const [x, , z] of roads) {
    const t = tier(x, z)
    if (gateAt({ tier: t, roadM: 0, townM: townM(x, z) }) >= 0.5) hits.push({ x, z, t })
  }
  const gates = []
  const seen = new Set()
  for (let i = 0; i < hits.length; i++) {
    if (seen.has(i)) continue
    const group = [], queue = [i]
    seen.add(i)
    while (queue.length) {
      const a = hits[queue.pop()]
      group.push(a)
      for (let j = 0; j < hits.length; j++) if (!seen.has(j) && Math.hypot(hits[j].x - a.x, hits[j].z - a.z) <= GATE_JOIN_M) { seen.add(j); queue.push(j) }
    }
    const x = group.reduce((s, h) => s + h.x, 0) / group.length, z = group.reduce((s, h) => s + h.z, 0) / group.length
    const t = group.reduce((s, h) => s + h.t, 0) / group.length
    gates.push({ x, z, tier: t, from: Math.floor(t), to: Math.floor(t) + 1, points: group.length })
  }
  const d = (g) => Math.hypot(g.x - origin.x, g.z - origin.z)
  return gates.sort((a, b) => a.from - b.from || d(a) - d(b))
}
