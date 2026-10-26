import { openBaked } from '../v3/bake.js'
import { BIOMES } from '../v3/biomes.js'

// The macro map (bible §8): v3's bake read down to a coarse grid. It lays out the rooms and draws the backdrop; nobody walks on it. Three-free.

export const MACRO = { stride: 4 }

export class Macro {
  constructor({ n, cell, origin, height, biome, land, river, rivers }) {
    Object.assign(this, { n, cell, origin, height, biome, land, river, rivers })
  }

  x(i) { return this.origin + i * this.cell }
  z(j) { return this.origin + j * this.cell }
  /** The texel nearest world (x, z), clamped to the grid. */
  texel(x, z) {
    const i = Math.min(this.n - 1, Math.max(0, Math.round((x - this.origin) / this.cell)))
    const j = Math.min(this.n - 1, Math.max(0, Math.round((z - this.origin) / this.cell)))
    return j * this.n + i
  }
  heightAt(x, z) {
    const n = this.n
    const fx = Math.min(n - 1.001, Math.max(0, (x - this.origin) / this.cell))
    const fz = Math.min(n - 1.001, Math.max(0, (z - this.origin) / this.cell))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
    const h = this.height, k = j * n + i
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v
  }
}

/** The macro map from openBaked's result: heights averaged over each stride block, biome and land by majority, only the main landmass kept as land, and the texels a river crosses. */
export function macroFromBake(island) {
  const S = MACRO.stride
  const N = island.n
  if ((N - 1) % S) throw new Error(`macro: bake size ${N} is not 1 + a multiple of ${S}`)
  if (island.coast.m !== N) throw new Error(`macro: coast mask is ${island.coast.m}^2, heights ${N}^2`)
  const n = (N - 1) / S + 1
  const cell = island.cell * S
  const origin = -((N - 1) * island.cell) / 2
  const height = new Float32Array(n * n)
  const biome = new Uint8Array(n * n)
  const landVote = new Uint8Array(n * n)
  const votes = new Uint16Array(BIOMES.length)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let sum = 0, count = 0, landCount = 0
      votes.fill(0)
      for (let dz = -S / 2; dz < S / 2; dz++) {
        for (let dx = -S / 2; dx < S / 2; dx++) {
          const I = i * S + dx, J = j * S + dz
          if (I < 0 || J < 0 || I >= N || J >= N) continue
          const k = J * N + I
          sum += island.height[k]; count++
          if (island.coast.land[k]) { landCount++; votes[island.ground[k]]++ }
        }
      }
      const k = j * n + i
      height[k] = sum / count
      landVote[k] = landCount * 2 > count ? 1 : 0
      let best = 0
      for (let b = 1; b < votes.length; b++) if (votes[b] > votes[best]) best = b
      biome[k] = best
    }
  }
  const land = mainLandmass(landVote, n)
  const rivers = island.doc.rivers.map((r) => r.pts)
  const river = new Uint8Array(n * n)
  for (const pts of rivers) {
    for (let p = 1; p < pts.length; p++) {
      const [ax, az] = pts[p - 1], [bx, bz] = pts[p]
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (cell / 2))
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        const i = Math.round((ax + (bx - ax) * t - origin) / cell), j = Math.round((az + (bz - az) * t - origin) / cell)
        if (land[j * n + i]) river[j * n + i] = 1
      }
    }
  }
  return new Macro({ n, cell, origin, height, biome, land, river, rivers })
}

function mainLandmass(vote, n) {
  const comp = new Int32Array(n * n).fill(-1)
  const sizes = []
  const stack = []
  for (let k0 = 0; k0 < n * n; k0++) {
    if (!vote[k0] || comp[k0] >= 0) continue
    const c = sizes.length
    let size = 0
    comp[k0] = c; stack.push(k0)
    while (stack.length) {
      const k = stack.pop(); size++
      const i = k % n, j = (k / n) | 0
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj
        if (a < 0 || b < 0 || a >= n || b >= n) continue
        const q = b * n + a
        if (vote[q] && comp[q] < 0) { comp[q] = c; stack.push(q) }
      }
    }
    sizes.push(size)
  }
  if (!sizes.length) throw new Error('macro: the bake has no land')
  const main = sizes.indexOf(Math.max(...sizes))
  const land = new Uint8Array(n * n)
  for (let k = 0; k < n * n; k++) land[k] = comp[k] === main ? 1 : 0
  return land
}

/** Opens the bake through `get(path)` (fetch, or a node stand-in) and returns the macro map. Throws when there is no current bake. */
export async function loadMacro({ seed, get, root }) {
  const baked = await openBaked({ seed, tune: null, get, root })
  if (baked === null) throw new Error(`macro: no current v3 bake for seed ${seed}; run npm run bake:v3`)
  return macroFromBake(baked.result)
}
