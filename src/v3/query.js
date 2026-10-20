import { BIOMES } from './biomes.js'
import { boxBlur } from './generate.js'

// THE BIOME QUERY: (x, z) -> the class and its soft weights, the one seam flora, props, towns, wrecks and corruption all read, so they agree. The class is the ground grid's own label at the nearest texel, which is what the mesher tints. The weights are each class's share of the ground within about BIOME_QUERY.blend metres, so a scatter can fade one biome's species into the next across a border instead of cutting at it; they sum to 1.
//
// The shares are area means over each node of a BIOME_QUERY.spacing grid, box-blurred, held as Uint16 and read bilinearly. A class is counted over every texel of a node's footprint, not sampled at the node, so a sliver narrower than the spacing still carries weight where it is the class.
export const BIOME_QUERY = { spacing: 8, blend: 48 }

const ONE = 65535

export class BiomeQuery {
  /** `ground` is the class grid `generate` returns, `n` its side and `cell` its spacing in metres. */
  constructor(ground, n, cell) {
    const step = Math.max(1, Math.round(BIOME_QUERY.spacing / cell))
    if ((n - 1) % step !== 0) throw new Error(`biome query: a ${n}^2 grid does not divide into steps of ${step} texels`)
    const m = (n - 1) / step + 1
    const K = BIOMES.length
    const r = Math.floor(step / 2)
    const share = Array.from({ length: K }, () => new Float32Array(m * m))
    for (let J = 0; J < m; J++) {
      for (let I = 0; I < m; I++) {
        let count = 0
        for (let j = Math.max(0, J * step - r); j <= Math.min(n - 1, J * step + r); j++) {
          for (let i = Math.max(0, I * step - r); i <= Math.min(n - 1, I * step + r); i++) {
            share[ground[j * n + i]][J * m + I]++
            count++
          }
        }
        for (let k = 0; k < K; k++) share[k][J * m + I] /= count
      }
    }
    const blur = Math.round(BIOME_QUERY.blend / (step * cell))
    this.w = share.map((s) => Uint16Array.from(boxBlur(s, m, blur), (v) => Math.round(v * ONE)))
    this.ground = ground
    this.n = n
    this.cell = cell
    this.m = m
    this.h = step * cell
    this.half = ((n - 1) * cell) / 2
    this.classes = K
  }

  /** The class at a world point inside the box; with `out` (length BIOMES.length), also fills it with the weights. */
  at(x, z, out = null) {
    const u = (x + this.half) / this.h
    const v = (z + this.half) / this.h
    const top = this.m - 1
    if (!(u >= 0 && v >= 0 && u <= top && v <= top)) throw new Error(`biome query: (${x}, ${z}) is outside the field`)
    const cls = this.ground[Math.round((z + this.half) / this.cell) * this.n + Math.round((x + this.half) / this.cell)]
    if (!out) return cls
    if (out.length !== this.classes) throw new Error(`biome query: out has ${out.length} slots for ${this.classes} classes`)
    const i = Math.min(top - 1, Math.floor(u))
    const j = Math.min(top - 1, Math.floor(v))
    const fu = u - i
    const fv = v - j
    const k = j * this.m + i
    let sum = 0
    for (let c = 0; c < this.classes; c++) {
      const d = this.w[c]
      const a = d[k] + (d[k + 1] - d[k]) * fu
      const b = d[k + this.m] + (d[k + this.m + 1] - d[k + this.m]) * fu
      out[c] = a + (b - a) * fv
      sum += out[c]
    }
    for (let c = 0; c < this.classes; c++) out[c] /= sum
    return cls
  }
}
