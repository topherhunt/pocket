import { seaMask } from './hydrology.js'

// THE COAST-DISTANCE QUERY: metres from (x, z) to the nearest coastline, positive inland and negative at sea, for village and wreck siting. One seam every reader calls, so they agree. The coast is the edge of the sea `seaMask` floods in from the box edge, so a lake shore is not coast even where the lake's bed is under sea level.
//
// It is an exact Euclidean distance transform (Felzenszwalb-Huttenlocher) on a grid COAST.spacing metres apart, read bilinearly. A node's distance runs to the nearest node of the other side, so half a step is taken off each side to put the zero between them, where the coast is.
export const COAST = { spacing: 8 }

/** The nodes the query is built on, 1 land and 0 sea, `m`^2 of them `h` metres apart, read at single texels of the drained field. The bake ships this rather than the client rebuilding it from the 8 m base, whose texels are averages and move the coast by up to 112 m round stacks and islets. */
export function coastMask(height, n, cell) {
  const step = Math.max(1, Math.round(COAST.spacing / cell))
  if ((n - 1) % step !== 0) throw new Error(`coast: a ${n}^2 field does not divide into steps of ${step} texels`)
  const m = (n - 1) / step + 1
  const sea = seaMask(height, n)
  const land = new Uint8Array(m * m)
  for (let J = 0; J < m; J++) for (let I = 0; I < m; I++) land[J * m + I] = sea[J * step * n + I * step] ? 0 : 1
  return { land, m, h: step * cell }
}

export class CoastDistance {
  /** `height` is the drained field `generate` returns, `n` its side and `cell` its spacing in metres. */
  constructor(height, n, cell) {
    this.#build(coastMask(height, n, cell))
  }

  /** The query over a `coastMask` result, as the bake ships it. */
  static fromMask(mask) {
    const q = Object.create(CoastDistance.prototype)
    q.#build(mask)
    return q
  }

  #build({ land, m, h }) {
    if (land.length !== m * m) throw new Error(`coast: mask has ${land.length} nodes, ${m}^2 needs ${m * m}`)
    const toSea = new Float64Array(m * m)
    const toLand = new Float64Array(m * m)
    for (let k = 0; k < m * m; k++) {
      toSea[k] = land[k] ? FAR : 0
      toLand[k] = land[k] ? 0 : FAR
    }
    edt(toSea, m)
    edt(toLand, m)
    this.m = m
    this.h = h
    this.half = ((m - 1) * h) / 2
    this.d = new Float32Array(m * m)
    for (let k = 0; k < m * m; k++) this.d[k] = land[k] ? Math.sqrt(toSea[k]) * h - h / 2 : h / 2 - Math.sqrt(toLand[k]) * h
  }

  /** Signed metres to the coast at a world point inside the box. */
  at(x, z) {
    const u = (x + this.half) / this.h
    const v = (z + this.half) / this.h
    const top = this.m - 1
    if (!(u >= 0 && v >= 0 && u <= top && v <= top)) throw new Error(`coast: (${x}, ${z}) is outside the field`)
    const i = Math.min(top - 1, Math.floor(u))
    const j = Math.min(top - 1, Math.floor(v))
    const fu = u - i
    const fv = v - j
    const d = this.d
    const k = j * this.m + i
    const a = d[k] + (d[k + 1] - d[k]) * fu
    const b = d[k + this.m] + (d[k + this.m + 1] - d[k + this.m]) * fu
    return a + (b - a) * fv
  }
}

// Finite because the lower envelope subtracts one parabola from another, and Infinity minus Infinity is NaN.
const FAR = 1e20

/** In place: each 0 stays 0, each FAR becomes the squared distance in nodes to the nearest 0. */
function edt(g, m) {
  const f = new Float64Array(m)
  const v = new Int32Array(m)
  const z = new Float64Array(m + 1)
  const line = (base, stride) => {
    for (let q = 0; q < m; q++) f[q] = g[base + q * stride]
    let k = 0
    v[0] = 0
    z[0] = -Infinity
    z[1] = Infinity
    for (let q = 1; q < m; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]))
      while (s <= z[k]) {
        k--
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]))
      }
      k++
      v[k] = q
      z[k] = s
      z[k + 1] = Infinity
    }
    k = 0
    for (let q = 0; q < m; q++) {
      while (z[k + 1] < q) k++
      g[base + q * stride] = (q - v[k]) * (q - v[k]) + f[v[k]]
    }
  }
  for (let i = 0; i < m; i++) line(i, m)
  for (let j = 0; j < m; j++) line(j * m, 1)
}
