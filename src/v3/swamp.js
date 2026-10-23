import { Noise } from '../sim/noise.js'
import { clamp01, smoothstep } from '../sim/mathx.js'
import { FineJitter } from './fine.js'

// ---------------------------------------------------------------------------
// THE SWAMP'S RELIEF, added at READ time on top of the baked island (design/pocket/workstreams/terrain.md, "Swamp relief").
//
// Where the swamp is flat enough, the ground is lifted to a still-water table `W` and given hummocks, and a rivulet network plus round pools are cut below `W`. The water over them is one mesh drawn by WaterSurfaces from `swampSheet`, and `waterAt` is the one wet test, so the ground and the water cannot disagree.
//
// `SwampDetail` stands where `FineJitter` stands as V2Height's `detail` and answers the same `at`, plus the base height as a sixth argument: the main thread's field, each terrain worker's and the gates' all build it from the same 8 m base and class grid, so the surface walked and the surface drawn are one. Evaluated, never stored: no tile or bake changes, and `cell` band-limits it like the jitter rungs.
// ---------------------------------------------------------------------------

const SWAMP_CLASS = 3

export const SWAMP = {
  // Texel radii of the box blurs (3 passes each): the class mask, and the ground the water table is read off.
  maskBlur: 2,
  tableBlur: 6,
  // The table sits this far under the blurred ground, so only real hollows are under it.
  drop: 1.2,
  // Ground outside the carved lines is kept at least this far over the table.
  bank: 0.3,
  // Relief fades out where the blurred ground is steeper than slope[0] and is gone at slope[1] (tan), and where it is lower than height[1] and gone under height[0] (the coast keeps the baked shore).
  slope: [Math.tan((3.5 * Math.PI) / 180), Math.tan((9 * Math.PI) / 180)],
  height: [3.5, 7],
  // The relief is gone where the ground is this far off the table's expected height (a gully or a ridge inside a flat patch), full inside the first and gone at the second.
  off: [4, 8],
  // Hummocks, wavelength and rise in metres.
  hummocks: [
    { wave: 26, amp: 0.9, fade: [8, 20] },
    { wave: 11, amp: 0.3, fade: [3, 8] },
  ],
  // Rivulets run along the zero contour of one simplex field warped by another: |n| under `core` is bed, out to `edge` is bank.
  line: { wave: 120, warp: 22, warpWave: 70, core: 0.03, edge: 0.1, depth: 1.1, fade: [3.5, 9] },
  // Pools are where a second field is high.
  pool: { wave: 55, from: 0.5, to: 0.68, depth: 1.9, fade: [3.5, 9] },
  // Water stands where the relief is at least wetGate strong and the ground is wetMargin under the table.
  wetGate: 0.4,
  wetMargin: 0.02,
  // The sheet's quad size in metres.
  sheetCell: 4,
}

// Salts for the three noise fields; fixed, not the world's seed, so every evaluator agrees.
const SALT = { hummock: 0x53a1, line: 0x53a2, pool: 0x53a3 }

function boxBlur(src, w, h, r, passes) {
  let a = Float32Array.from(src)
  let b = new Float32Array(a.length)
  const win = 2 * r + 1
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < h; j++) {
      const o = j * w
      let sum = 0
      for (let k = -r; k <= r; k++) sum += a[o + Math.min(w - 1, Math.max(0, k))]
      for (let i = 0; i < w; i++) {
        b[o + i] = sum / win
        sum += a[o + Math.min(w - 1, i + r + 1)] - a[o + Math.max(0, i - r)]
      }
    }
    for (let i = 0; i < w; i++) {
      let sum = 0
      for (let k = -r; k <= r; k++) sum += b[Math.min(h - 1, Math.max(0, k)) * w + i]
      for (let j = 0; j < h; j++) {
        a[j * w + i] = sum / win
        sum += b[Math.min(h - 1, j + r + 1) * w + i] - b[Math.max(0, j - r) * w + i]
      }
    }
  }
  return a
}

export class SwampRelief {
  /** `data` is the island's base heights in metres and `classes` its biome class grid, both `n` x `n` over `world` metres. */
  constructor({ data, classes, n, world }) {
    if (data.length !== n * n || classes.length !== n * n) throw new Error(`SwampRelief: ${data.length} heights and ${classes.length} classes for a ${n}^2 grid`)
    this.cell = world / (n - 1)
    this.half = world / 2
    this.hum = SWAMP.hummocks.map((h) => ({ ...h, noise: new Noise(SALT.hummock + Math.round(h.wave)) }))
    this.lineNoise = new Noise(SALT.line)
    this.warpNoise = new Noise(SALT.line + 0x100)
    this.poolNoise = new Noise(SALT.pool)

    let i0 = n, j0 = n, i1 = -1, j1 = -1
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (classes[j * n + i] === SWAMP_CLASS) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j }
    this.empty = i1 < 0
    if (this.empty) return
    const pad = SWAMP.tableBlur * 3 + 2
    i0 = Math.max(0, i0 - pad); j0 = Math.max(0, j0 - pad); i1 = Math.min(n - 1, i1 + pad); j1 = Math.min(n - 1, j1 + pad)
    const w = i1 - i0 + 1
    const h = j1 - j0 + 1
    const mask = new Float32Array(w * h)
    const ground = new Float32Array(w * h)
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = (j0 + j) * n + i0 + i
        mask[j * w + i] = classes[k] === SWAMP_CLASS ? 1 : 0
        ground[j * w + i] = data[k]
      }
    }
    const inside = boxBlur(mask, w, h, SWAMP.maskBlur, 3)
    const B = boxBlur(ground, w, h, SWAMP.tableBlur, 3)
    const gate = new Float32Array(w * h)
    const table = new Float32Array(w * h)
    const span = 2 * this.cell
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const k = j * w + i
        const dx = (B[j * w + Math.min(w - 1, i + 1)] - B[j * w + Math.max(0, i - 1)]) / span
        const dz = (B[Math.min(h - 1, j + 1) * w + i] - B[Math.max(0, j - 1) * w + i]) / span
        const tan = Math.hypot(dx, dz)
        gate[k] = smoothstep(0.55, 0.95, inside[k]) * (1 - smoothstep(SWAMP.slope[0], SWAMP.slope[1], tan)) * smoothstep(SWAMP.height[0], SWAMP.height[1], B[k])
        table[k] = B[k] - SWAMP.drop
      }
    }
    this.i0 = i0; this.j0 = j0; this.w = w; this.h = h
    this.gate = gate
    this.table = table
    // The world box the relief can touch.
    this.box = { minX: -this.half + i0 * this.cell, maxX: -this.half + i1 * this.cell, minZ: -this.half + j0 * this.cell, maxZ: -this.half + j1 * this.cell }
  }

  _bilerp(grid, x, z) {
    const u = (x + this.half) / this.cell - this.i0
    const v = (z + this.half) / this.cell - this.j0
    if (!(u >= 0 && v >= 0 && u <= this.w - 1 && v <= this.h - 1)) return 0
    const i = Math.min(this.w - 2, Math.floor(u))
    const j = Math.min(this.h - 2, Math.floor(v))
    const fu = u - i
    const fv = v - j
    const k = j * this.w + i
    const a = grid[k] + (grid[k + 1] - grid[k]) * fu
    const b = grid[k + this.w] + (grid[k + this.w + 1] - grid[k + this.w]) * fu
    return a + (b - a) * fv
  }

  /** 0..1: how much of the relief applies at (x, z). */
  gateAt(x, z) {
    return this.empty ? 0 : this._bilerp(this.gate, x, z)
  }

  /** The still-water table at (x, z), valid where the gate is. */
  tableAt(x, z) {
    return this._bilerp(this.table, x, z)
  }

  /** 0..1 carve strength of the rivulets and pools at (x, z), and with `out` their depth in metres at full strength. `cell` band-limits. */
  carveAt(x, z, cell, out) {
    const L = SWAMP.line
    const P = SWAMP.pool
    const lineFade = 1 - smoothstep(L.fade[0], L.fade[1], cell)
    const poolFade = 1 - smoothstep(P.fade[0], P.fade[1], cell)
    let cl = 0
    if (lineFade > 0) {
      const wx = x + L.warp * this.warpNoise.simplex2(x / L.warpWave, z / L.warpWave)
      const wz = z + L.warp * this.warpNoise.simplex2(x / L.warpWave + 17.3, z / L.warpWave - 9.1)
      const n = Math.abs(this.lineNoise.simplex2(wx / L.wave, wz / L.wave))
      cl = (1 - smoothstep(L.core, L.edge, n)) * lineFade
    }
    let cp = 0
    if (poolFade > 0) cp = smoothstep(P.from, P.to, this.poolNoise.simplex2(x / P.wave, z / P.wave)) * poolFade
    const c = 1 - (1 - cl) * (1 - cp)
    if (out !== undefined) out.depth = L.depth + (P.depth - L.depth) * (cp > 0 ? cp / (cp + cl + 1e-6) : 0)
    return c
  }

  /** Metres to add to the field's `raw` height (base plus jitter) at (x, z), `flatten01` suppressing it where a layer has levelled the ground. */
  deltaAt(x, z, cell, raw, flatten01) {
    let g = this.gateAt(x, z) * (1 - clamp01(flatten01))
    if (g <= 0) return 0
    const W = this.tableAt(x, z)
    g *= 1 - smoothstep(SWAMP.off[0], SWAMP.off[1], Math.abs(raw - W - SWAMP.drop))
    if (g <= 0) return 0
    // Smooth max with the table's floor, so a hollow fills without a crease.
    const floor = W + SWAMP.bank
    const d = raw - floor
    let top = 0.5 * (raw + floor + Math.sqrt(d * d + 0.25))
    for (const hm of this.hum) top += hm.amp * (0.5 + 0.5 * hm.noise.simplex2(x / hm.wave, z / hm.wave)) * (1 - smoothstep(hm.fade[0], hm.fade[1], cell))
    const depth = _depth
    const c = this.carveAt(x, z, cell, depth)
    const target = top + c * (W - depth.depth - top)
    return g * (target - raw)
  }

  /** The table's height where water stands over ground at height `groundY` at (x, z), else null: the one wet test the mesh, the walker and the scatters share. */
  waterAt(x, z, groundY) {
    if (this.gateAt(x, z) < SWAMP.wetGate) return null
    const W = this.tableAt(x, z)
    return groundY < W - SWAMP.wetMargin ? W : null
  }
}

const _depth = { depth: 0 }

/** V2Height's `detail` for the island: the jitter rungs plus the swamp's relief. `inner` is the FineJitter. */
export class SwampDetail {
  constructor(inner, relief) {
    this.inner = inner
    this.relief = relief
  }

  at(x, z, cell, slope01, flatten01, base) {
    if (base === undefined) throw new Error('SwampDetail.at needs the base height as its sixth argument')
    const jitter = this.inner.at(x, z, cell, slope01, flatten01)
    return jitter + this.relief.deltaAt(x, z, cell, base + jitter, flatten01)
  }
}

/** The island's detail term from its fine-rung descriptor and the base grids; every evaluator builds it here. */
export function islandDetail(fine, base) {
  return new SwampDetail(new FineJitter(fine), new SwampRelief(base))
}

/**
 * The swamp's still water as one flat-shaded sheet: quads of SWAMP.sheetCell over every place the ground (`groundAt(x, z)`, read at the finest terrain cell) is under the table at a corner or the middle, each corner at the table's height. Where the ground is above a quad the depth test hides it, so the sheet needs no clipping and no per-pool geometry.
 */
export function swampSheet(relief, groundAt) {
  if (relief.empty) return { positions: new Float32Array(0), indices: new Uint32Array(0), triangles: 0 }
  const q = SWAMP.sheetCell
  const per = Math.round(relief.cell / q)
  if (per * q !== relief.cell) throw new Error(`swampSheet: the ${relief.cell} m texel is not a whole number of ${q} m quads`)
  const stride = (relief.w - 1) * per + 1
  const ids = new Map()
  const pos = []
  const tris = []
  const x0 = -relief.half + relief.i0 * relief.cell
  const z0 = -relief.half + relief.j0 * relief.cell
  const vertex = (a, b) => {
    const key = b * stride + a
    let id = ids.get(key)
    if (id === undefined) {
      id = pos.length / 3
      const x = x0 + a * q
      const z = z0 + b * q
      pos.push(x, relief.tableAt(x, z), z)
      ids.set(key, id)
    }
    return id
  }
  const wet = (x, z) => relief.waterAt(x, z, groundAt(x, z)) !== null
  for (let j = 0; j < relief.h - 1; j++) {
    for (let i = 0; i < relief.w - 1; i++) {
      const k = j * relief.w + i
      if (relief.gate[k] < SWAMP.wetGate && relief.gate[k + 1] < SWAMP.wetGate && relief.gate[k + relief.w] < SWAMP.wetGate && relief.gate[k + relief.w + 1] < SWAMP.wetGate) continue
      for (let b = 0; b < per; b++) {
        for (let a = 0; a < per; a++) {
          const ga = i * per + a
          const gb = j * per + b
          const x = x0 + ga * q
          const z = z0 + gb * q
          if (!(wet(x, z) || wet(x + q, z) || wet(x, z + q) || wet(x + q, z + q) || wet(x + q / 2, z + q / 2))) continue
          const v00 = vertex(ga, gb)
          const v10 = vertex(ga + 1, gb)
          const v01 = vertex(ga, gb + 1)
          const v11 = vertex(ga + 1, gb + 1)
          // Facing +Y is clockwise seen from above in (x, z), as lakeVertices winds it.
          tris.push(v00, v11, v10, v00, v01, v11)
        }
      }
    }
  }
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(tris), triangles: tris.length / 3 }
}

/**
 * The wild sim's water queries with the swamp's pools in them. `waterLevel(x, z)` answers the table over a pool, else `inner.waterLevel`; `water.at(x, z)` answers still water (negative metres inside a pool, else the distance to the nearest pool within SPAWN.reach, probed on rings) before falling back to `inner.water`. `groundAt(x, z)` is the field's height.
 */
export function swampHabitat(field, inner) {
  const relief = field.detail.relief
  const groundAt = (x, z) => field.heightAt(x, z, 0)
  const wetAt = (x, z) => relief.waterAt(x, z, groundAt(x, z)) !== null
  const RINGS = [3, 8, 16, 28, 40]
  return {
    waterLevel: (x, z) => relief.waterAt(x, z, groundAt(x, z)) ?? inner.waterLevel(x, z),
    water: {
      at(x, z) {
        const base = inner.water.at(x, z)
        if (relief.empty || relief.gateAt(x, z) < SWAMP.wetGate - 0.3) return base
        if (wetAt(x, z)) return { water: 'still', m: -1, x, z }
        for (const r of RINGS) {
          if (r >= base.m) break
          for (let k = 0; k < 8; k++) {
            const px = x + r * Math.cos((k * Math.PI) / 4), pz = z + r * Math.sin((k * Math.PI) / 4)
            if (wetAt(px, pz)) return { water: 'still', m: r, x: px, z: pz }
          }
        }
        return base
      },
    },
  }
}
