// The v6 terrain as a signed field over a rasterized plan window: negative in the ground, positive in the air. Wherever two floors of the plan differ, the higher one's footprint is carried up as a cliff whose face is pushed in and out with height (lean, strata, flutes, bulges, chisel), so cliffs batter, overhang and die out where the floors meet. Three-free.
import { noise2, noise3, cell3, hash2, clamp, lerp, smoothstep } from './noise.js'
import { KIND } from './plan.js'

export const OMAX = 12 // the furthest (m) a cliff face is ever pushed from its plan line

// Per biome: lean [mean, spread] (face travel per metre of height, + overhangs), bulge [m, wavelength], strata [m, band thickness], flute [m, wavelength, creased], chisel [m, block size], rim and foot rounding radii.
export const STYLE = [
  { name: 'downs', lean: [-0.12, 0.3], bulge: [4, 30], strata: [0.7, 4.5], flute: [1.6, 13, 0], chisel: [0.5, 5], rim: 6, foot: 3.5 },
  { name: 'canyon', lean: [0.06, 0.34], bulge: [4.5, 38], strata: [1.5, 3.4], flute: [2.2, 17, 0], chisel: [0.6, 6], rim: 1.1, foot: 4 },
  { name: 'karst', lean: [-0.1, 0.2], bulge: [5.5, 23], strata: [0.9, 8], flute: [2.4, 6, 1], chisel: [0.6, 4.5], rim: 4, foot: 2 },
  { name: 'ember', lean: [-0.2, 0.32], bulge: [5.5, 30], strata: [0.6, 7], flute: [1.5, 15, 0], chisel: [0.9, 8], rim: 5, foot: 3.5 },
  { name: 'fen', lean: [0, 0.1], bulge: [1.8, 24], strata: [0.5, 13], flute: [1.3, 2.6, 1], chisel: [0.35, 3], rim: 1, foot: 1.5 },
  { name: 'crown', lean: [-0.22, 0.36], bulge: [4.5, 26], strata: [1.1, 4], flute: [2.4, 9, 1], chisel: [0.9, 6], rim: 2.6, foot: 3.5 },
]

const smin = (a, b, k) => { if (k < 1e-3) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const smax = (a, b, k) => { if (k < 1e-3) return Math.max(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25 }

export function makeField(plan, R) {
  const { x0, z0, nx, nz, res, label, other, F1, F2, b, biome } = R, n = nx * nz, S = plan.S
  // lo/hi: the lower and higher of the two floors meeting near each point. sg: signed distance to the higher one's footprint (negative inside). All three run smoothly across the border between the two labels.
  const lo = new Float32Array(n), hi = new Float32Array(n), sg = new Float32Array(n), labLo = new Uint16Array(n), labHi = new Uint16Array(n)
  const lean = new Float32Array(n), flute = new Float32Array(n), shift = new Float32Array(n)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * res, z = z0 + j * res, up = F1[k] >= F2[k], o = other[k] < 0 ? label[k] : other[k], st = STYLE[biome[k]]
    lo[k] = up ? F2[k] : F1[k]; hi[k] = up ? F1[k] : F2[k]; sg[k] = up ? -b[k] : b[k]
    labLo[k] = up ? o : label[k]; labHi[k] = up ? label[k] : o
    lean[k] = st.lean[0] + st.lean[1] * (1.3 * noise2(x / 95, z / 95, S + 200) + 0.5 * noise2(x / 31, z / 31, S + 201))
    const f = noise2(x / st.flute[1], z / st.flute[1], S + 202)
    flute[k] = st.flute[0] * (st.flute[2] ? 1 - 2.4 * Math.abs(f) : f * 1.4) * (0.55 + 0.45 * noise2(x / 60, z / 60, S + 203))
    shift[k] = 4 * noise2(x / 160, z / 160, S + 204) + 0.03 * x + 0.015 * z
  }

  function strata(st, bi, ys) {
    const t = ys / st.strata[1], i = Math.floor(t), w = smoothstep(0.7, 1, t - i)
    return st.strata[0] * (lerp(hash2(i, bi, S), hash2(i + 1, bi, S), w) / 2147483648 - 1)
  }

  // under: where a trail runs in a cut deep enough, the height of a rock roof's underside over it (else NONE). The roof fills from there up to the higher floor, so the cut becomes a tunnel, and a short roofed stretch a land arch; toward its ends the underside flares up to nothing.
  const NONE = 1e5, under = new Float32Array(n).fill(NONE), kindOf = (l) => (l < 2 ? l : plan.rooms[l - 2].kind)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i
    if (kindOf(labLo[k]) !== KIND.TRAIL || kindOf(labHi[k]) !== KIND.ROCK || sg[k] < 0) continue
    const x = x0 + i * res, z = z0 + j * res, m = smoothstep(9, 14, hi[k] - lo[k]) * smoothstep(-0.2, 0.1, noise2(x / 60, z / 60, S + 220))
    if (m > 0.3) under[k] = lo[k] + 3.4 + 0.55 * Math.min(sg[k], 4) + 16 * (1 - smoothstep(0.3, 0.9, m))
  }

  function core(L, H, s, ln, fl, sh, bi, U, x, y, z) {
    const d = open(L, H, s, ln, fl, sh, bi, x, y, z)
    return U < H - 2.5 ? smin(d, smax(U - y, y - H, 1.2), 1.5) : d
  }

  function open(L, H, s, ln, fl, sh, bi, x, y, z) {
    if (s > OMAX + 3) return y - L
    if (s < -(OMAX + 3)) return y - H
    const st = STYLE[bi], tall = H - L, h = clamp(y - L, 0, tall + 4)
    const e = smoothstep(0, 3, h) * smoothstep(0.5, 5, tall)
    let o = ln * h * smoothstep(0, 4, tall)
    if (e > 0) o += e * (fl + strata(st, bi, y + sh) + st.bulge[0] * noise3(x / st.bulge[1], y / (st.bulge[1] * 0.55), z / st.bulge[1], S + 210))
    let face = s - clamp(o, -OMAX, OMAX)
    if (e > 0 && Math.abs(face) < 3.5) {
      const q = st.chisel[1], c = cell3(x / q, y / (q * 0.8), z / q, S + 211)
      face += e * st.chisel[0] * (0.9 - 2.2 * Math.min(c[1] - c[0], 0.8))
    }
    return smin(y - L, smax(face, y - H, Math.min(st.rim, tall * 0.5)), Math.min(st.foot, tall * 0.6))
  }

  /** The field at lattice point k of the window, at height y. */
  const at = (k, x, y, z) => core(lo[k], hi[k], sg[k], lean[k], flute[k], shift[k], biome[k], under[k], x, y, z)

  /** The field anywhere in the window. */
  function field(x, y, z) {
    const u = clamp((x - x0) / res, 0, nx - 1.001), v = clamp((z - z0) / res, 0, nz - 1.001), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j
    const k = j * nx + i, w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv
    const mix = (a) => a[k] * w00 + a[k + 1] * w10 + a[k + nx] * w01 + a[k + nx + 1] * w11
    return core(mix(lo), mix(hi), mix(sg), mix(lean), mix(flute), mix(shift), biome[fu < 0.5 ? (fv < 0.5 ? k : k + nx) : fv < 0.5 ? k + 1 : k + nx + 1], mix(under), x, y, z)
  }

  // bot..top: the span of heights in which each column's surface can lie. shade: the height that blocks sunlight over each point; near a plan line it is the lower floor, so a face pushed off its line is not shadowed by its own footprint.
  const bot = new Float32Array(n), top = new Float32Array(n), shade = new Float32Array(n)
  const bins = new Map() // roofed trail by 64 m square: [m2, sum x, sum z, sum floor]
  for (let k = 0; k < n; k++) {
    const roof = under[k] < hi[k] - 2.5
    bot[k] = sg[k] > -(OMAX + 3) ? lo[k] : hi[k]; top[k] = sg[k] < OMAX + 3 ? hi[k] + 1 : lo[k]; shade[k] = sg[k] < -7 || roof ? hi[k] : lo[k]
    if (!roof) continue
    const x = x0 + (k % nx) * res, z = z0 + Math.floor(k / nx) * res, key = Math.floor(z / 64) * 4096 + Math.floor(x / 64), a = bins.get(key) ?? bins.set(key, [0, 0, 0, 0]).get(key)
    a[0] += res * res; a[1] += x; a[2] += z; a[3] += lo[k]
  }
  const roofs = [...bins.values()].map((a) => { const c = a[0] / (res * res); return { x: Math.round(a[1] / c), z: Math.round(a[2] / c), y: Math.round(a[3] / c), area: a[0] } })

  return { plan, R, at, field, lo, hi, sg, labLo, labHi, shift, bot, top, shade, roofs }
}
