// Danger and the wild levels (bible §2 Progression), design/pocket/systems/danger.md. Pure: callers pass what the
// island queries say about a point. scripts/check-pocket-danger.mjs holds it to the doc on the baked island.

import { smoothstep } from '../sim/mathx.js'
import { TIERS } from './evolution.js'

// Biome tier, as src/v3/caverns.js ranks it; the gate checks they agree.
export const BIOME_TIER = { forest: 1, swamp: 2, canyon: 2, jungle: 3, desert: 3, snow: 4 }

// Danger is counted in tier steps, then divided by TOP to 0..1. The surface adds up to `wildSteps` as you leave the
// safe threads, full at `wildM` from the nearest; underground adds `caveSteps`, plus up to `deepSteps` by `deep`.
export const DANGER = { wildM: 300, wildSteps: 1, caveSteps: 1, deepSteps: 1, top: 5 }

// Per cent of encounters by tier at danger 0, 0.25, 0.5, 0.75 and 1, read linearly between. Hatchlings never drop out.
export const MIX = {
  H: [90, 60, 40, 28, 25],
  C: [10, 30, 32, 25, 15],
  S: [0, 9, 20, 27, 25],
  F: [0, 1, 7, 17, 30],
  A: [0, 0, 1, 3, 5],
}

// A level sits in its tier's wild band at the danger, spread by ±`spread` (triangular). `hatchlingTop` is the
// hatchling band's top at danger 1: TIERS.H.wild's 16, or up to TIERS.H.levels' 24 (an open question for Topher).
export const LEVELS = { spread: 0.12, hatchlingTop: TIERS.H.wild[1] }

/**
 * The danger 0..1 at a point. On the surface pass `{ biome, coastM, roadM, townM }`: metres to the coast (positive
 * inland), the nearest road and the nearest village's edge. Underground pass `{ biome, cave: true, deep }`, with
 * `deep` from CavernQuery.
 */
export function dangerAt(p) {
  const tier = BIOME_TIER[p.biome]
  if (!tier) throw new Error(`dangerAt: no tier for biome ${p.biome}`)
  let steps = tier - 1
  if (p.cave) {
    if (!(p.deep >= 0 && p.deep <= 1)) throw new Error(`dangerAt: deep ${p.deep} is not 0..1`)
    steps += DANGER.caveSteps + DANGER.deepSteps * p.deep
  } else {
    for (const k of ['coastM', 'roadM', 'townM']) if (!Number.isFinite(p[k])) throw new Error(`dangerAt: ${k} is ${p[k]}`)
    steps += DANGER.wildSteps * smoothstep(0, DANGER.wildM, Math.min(p.coastM, p.roadM, Math.max(0, p.townM)))
  }
  return steps / DANGER.top
}

/** Each tier's share of encounters at `danger`, summing to 1. */
export function mixAt(danger) {
  if (!(danger >= 0 && danger <= 1)) throw new Error(`mixAt: danger ${danger} is not 0..1`)
  const u = danger * 4, i = Math.min(3, Math.floor(u)), f = u - i
  const out = {}
  for (const t in MIX) out[t] = (MIX[t][i] * (1 - f) + MIX[t][i + 1] * f) / 100
  return out
}

/** The wild band a tier's levels sit in, with the hatchling top from LEVELS. */
export const wildBand = (tier) => (tier === 'H' ? [TIERS.H.wild[0], LEVELS.hatchlingTop] : TIERS[tier].wild)

/** The level at the middle of the spread for `tier` at `danger`. */
export function levelAt(tier, danger) {
  const [lo, hi] = wildBand(tier)
  return lo + (hi - lo) * danger
}

/** What turns up at `danger`: a tier from the mix, and a level in its wild band. `rand` returns 0..1. */
export function wildRoll(danger, rand) {
  const mix = mixAt(danger)
  let u = rand(), tier = 'H'
  for (const t in mix) {
    tier = t
    if ((u -= mix[t]) < 0) break
  }
  const [lo, hi] = wildBand(tier)
  const at = Math.min(1, Math.max(0, danger + LEVELS.spread * (rand() + rand() - 1)))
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
