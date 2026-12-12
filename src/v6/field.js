// The v6 terrain as a signed field over a window of the plan: negative in the ground, positive in the air. Each room near a column is a prism (its footprint, up to its floor); the ground is their union. A room's footprint is pushed in and out with depth below its floor (lean, strata, flutes, bulges, blocks), so the ledges between rooms become battered, overhung, jagged rock and die out where two floors meet. Design: design/pocket/10-terrain-v6.md. Three-free.
import { noise2, noise3, cell3, hash2, clamp, lerp, smoothstep } from './noise.js'
import { NEAR, makeColumn } from './plan.js'

export const OMAX = 4.5 // the furthest (m) a face is ever pushed from its plan line; under plan.js REACH with room for the rounding

// Per biome (world.js order). lean [mean, spread]: face travel per metre of depth, + batters, - overhangs. bulge [m, wavelength]. strata [m, band thickness]. flute [m, wavelength, creased]. block [m, size]. rim and foot rounding radii.
export const STYLE = [
  { name: 'forest', lean: [0.1, 0.24], bulge: [2.0, 24], strata: [0.7, 3.2], flute: [1.1, 11, 0], block: [0.65, 4.4], rim: 1.3, foot: 2.2 },
  { name: 'canyon', lean: [-0.02, 0.2], bulge: [2.2, 34], strata: [1.5, 3.0], flute: [1.5, 15, 0], block: [0.75, 5.5], rim: 0.6, foot: 2.6 },
  { name: 'jungle', lean: [0, 0.2], bulge: [2.4, 20], strata: [0.8, 6], flute: [2.0, 6, 1], block: [0.6, 4.4], rim: 1.5, foot: 1.5 },
  { name: 'desert', lean: [0.12, 0.24], bulge: [2.2, 28], strata: [1.0, 5], flute: [1.2, 14, 0], block: [0.8, 6.2], rim: 1.2, foot: 3 },
  { name: 'swamp', lean: [0, 0.1], bulge: [1.0, 20], strata: [0.4, 6], flute: [0.7, 3.5, 1], block: [0.35, 4.4], rim: 0.7, foot: 1.2 },
  { name: 'snow', lean: [0.14, 0.3], bulge: [2.2, 24], strata: [1.0, 3.6], flute: [2.0, 8, 1], block: [0.9, 5.5], rim: 1.0, foot: 2.6 },
]

const smax = (a, b, k) => { if (k < 1e-3) return Math.max(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25 }

/** R: { x0, z0, nx, nz, res }, a lattice window. Its points must lie on the world lattice of that res, so neighbouring windows agree. */
export function makeField(plan, R) {
  const { x0, z0, nx, nz, res } = R, n = nx * nz, S = plan.S, rB = plan.rooms.biome
  // Per column: its rooms (count, border distance u, floor f, style slot), the two biomes whose rock styles it uses (bu: how far off the second one's border lies), and those styles' lean and flute here.
  const cn = new Uint8Array(n), cu = new Float32Array(n * NEAR), cf = new Float32Array(n * NEAR), cs = new Uint8Array(n * NEAR)
  const bio = new Uint8Array(n * 2), ln = new Float32Array(n * 2), fl = new Float32Array(n * 2), shift = new Float32Array(n)
  const own = new Int32Array(n), wet = new Float32Array(n), bu = new Float32Array(n).fill(1e9), bot = new Float32Array(n), top = new Float32Array(n), arch = new Int16Array(n).fill(-1)
  const C = makeColumn()
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * res, z = z0 + j * res, o = k * NEAR
    plan.column(x, z, C)
    cn[k] = C.n; own[k] = C.r[0]; wet[k] = C.wet
    const bA = C.r[0] < 0 ? 0 : rB[C.r[0]]
    let bB = bA, lo = C.f[0], hi = C.f[0]
    for (let q = 0; q < C.n; q++) {
      const b = q ? rB[C.r[q]] : bA
      if (b !== bA && bB === bA) { bB = b; bu[k] = C.u[q] }
      cu[o + q] = C.u[q]; cf[o + q] = C.f[q]; cs[o + q] = b !== bA && b === bB ? 1 : 0
      if (C.u[q] < OMAX + 3.5) { lo = Math.min(lo, C.f[q]); hi = Math.max(hi, C.f[q]) }
    }
    bot[k] = lo; top[k] = hi + (hi > lo ? 1 : 0)
    bio[k * 2] = bA; bio[k * 2 + 1] = bB
    shift[k] = 4 * noise2(x / 160, z / 160, S + 204) + 0.03 * x + 0.015 * z
    if (C.n < 2) continue
    for (let s = 0; s < (bB === bA ? 1 : 2); s++) {
      const st = STYLE[s ? bB : bA], f = noise2(x / st.flute[1], z / st.flute[1], S + 202)
      ln[k * 2 + s] = st.lean[0] + st.lean[1] * (1.3 * noise2(x / 95, z / 95, S + 200) + 0.5 * noise2(x / 31, z / 31, S + 201))
      fl[k * 2 + s] = st.flute[0] * (st.flute[2] ? 1 - 2.4 * Math.abs(f) : f * 1.4) * (0.55 + 0.45 * noise2(x / 60, z / 60, S + 203))
    }
  }

  // Rock arches crossing the window: per column the arch overhead, and room for it in the column's span of heights.
  const arches = plan.arches.filter((a) => Math.max(a.ax, a.bx) > x0 - 8 && Math.min(a.ax, a.bx) < x0 + nx * res + 8 && Math.max(a.az, a.bz) > z0 - 8 && Math.min(a.az, a.bz) < z0 + nz * res + 8).map((a) => {
    const dx = a.bx - a.ax, dz = a.bz - a.az, len = Math.hypot(dx, dz)
    return { ...a, dx: dx / len, dz: dz / len, len, end: 3.5 }
  })
  function archAt(a, x, y, z) {
    const px = x - a.ax, pz = z - a.az, t = px * a.dx + pz * a.dz, l = Math.abs(px * a.dz - pz * a.dx), q = clamp(t / a.len, 0, 1), c = (2 * q - 1) ** 2
    const yt = lerp(a.ay, a.by, q) + 0.5 * (1 - c), thick = 1.3 + (1 + 0.16 * a.len) * c + 0.5 * noise3(x / 5, y / 5, z / 5, S + 230)
    const hw = a.w * (1 + 0.6 * c) + 0.5 * noise3(x / 6, y / 4, z / 6, S + 231)
    return Math.max(smax(smax(y - yt, yt - thick - y, 0.5), l - hw, 0.7), Math.max(-t, t - a.len) - a.end)
  }
  arches.forEach((a, ai) => {
    const r = a.w * 1.6 + 1.5 + res
    for (let j = Math.max(0, Math.floor((Math.min(a.az, a.bz) - z0 - 8) / res)); j <= Math.min(nz - 1, Math.ceil((Math.max(a.az, a.bz) - z0 + 8) / res)); j++) {
      for (let i = Math.max(0, Math.floor((Math.min(a.ax, a.bx) - x0 - 8) / res)); i <= Math.min(nx - 1, Math.ceil((Math.max(a.ax, a.bx) - x0 + 8) / res)); i++) {
        const px = x0 + i * res - a.ax, pz = z0 + j * res - a.az, t = px * a.dx + pz * a.dz
        if (t < -a.end - res || t > a.len + a.end + res || Math.abs(px * a.dz - pz * a.dx) > r) continue
        const k = j * nx + i
        arch[k] = ai
        bot[k] = Math.min(bot[k], Math.min(a.ay, a.by) - 3 - 0.16 * a.len); top[k] = Math.max(top[k], Math.max(a.ay, a.by) + 1.5)
      }
    }
  })

  // Blocks: each 3D cell pushed its own amount, with a crease between neighbours. An octave runs only where the mesh can hold it (two cells per block).
  const octaves = STYLE.map((st) => [[st.block[0], st.block[1]], [st.block[0] * 0.55, st.block[1] / 2.2], [st.block[0] * 0.32, st.block[1] / 4.4]].filter((o) => res * 2 <= o[1]))
  function blocks(b, x, y, z) {
    let v = 0
    for (const [amp, q] of octaves[b]) { const c = cell3(x / q, y / (q * 0.8), z / q, S + 211); v += amp * ((c[2] & 1023) / 511.5 - 1) * smoothstep(0.03, 0.22, c[1] - c[0]) }
    return v
  }
  function strata(st, b, ys) {
    const t = ys / st.strata[1], i = Math.floor(t), w = smoothstep(0.8, 1, t - i)
    return st.strata[0] * (lerp(hash2(i, b, S), hash2(i + 1, b, S), w) / 2147483648 - 1)
  }

  const q = new Float64Array(NEAR), e = new Float64Array(NEAR), tm = new Float64Array(NEAR), G = [0, 0], B = [0, 0]
  /** The field at lattice column k of the window, at the point (x, y, z) (which may lie off the column, within a cell or so). */
  function at(k, x, y, z) {
    const m = cn[k], o = k * NEAR
    let d = y - cf[o]
    if (m > 1) {
      // q: each room's border distance with its face pushed; a room seen from another stands back by its depth below its own floor, so no face is cut between two rooms that are both rock at this height.
      let got = 0, q1 = 1e9, q2 = 1e9
      for (let i = 0; i < m; i++) {
        const t = cf[o + i] - y
        e[i] = 0; q[i] = cu[o + i]
        if (t > 0) {
          const s = cs[o + i], b = bio[k * 2 + s], st = STYLE[b]
          if (!(got & (1 << s))) { got |= 1 << s; G[s] = fl[k * 2 + s] + strata(st, b, y + shift[k]) + st.bulge[0] * noise3(x / st.bulge[1], y / (st.bulge[1] * 0.55), z / st.bulge[1], S + 210) }
          e[i] = smoothstep(0, 2.2, t)
          q[i] -= clamp(e[i] * G[s] + ln[k * 2 + s] * Math.min(t, 18), -OMAX, OMAX)
        }
        if (q[i] < q1) { q2 = q1; q1 = q[i] } else if (q[i] < q2) q2 = q[i]
      }
      // The blocks cost the most, and matter only where two rooms' pushed borders pass close.
      if (q2 - q1 < 4) {
        got = 0
        for (let i = 0; i < m; i++) {
          if (e[i] <= 0) continue
          const s = cs[o + i]
          if (!(got & (1 << s))) { got |= 1 << s; B[s] = blocks(bio[k * 2 + s], x, y, z) }
          q[i] -= e[i] * B[s]
        }
      }
      let o1 = 1e9, o2 = 1e9, i1 = -1, i2 = -1
      for (let i = 0; i < m; i++) {
        const v = q[i] + Math.max(0, cf[o + i] - y)
        if (v < o1) { o2 = o1; i2 = i1; o1 = v; i1 = i } else if (v < o2) { o2 = v; i2 = i }
      }
      let a = 0
      d = 1e9
      for (let i = 0; i < m; i++) {
        const j = i === i1 ? i2 : i1, phi = q[i] - (i === i1 ? o2 : o1), tall = cf[o + i] - cf[o + j]
        tm[i] = smax(y - cf[o + i], phi, tall > 0 ? Math.min(STYLE[bio[k * 2 + cs[o + i]]].rim, tall * 0.5) : 0)
        if (tm[i] < d) { d = tm[i]; a = i }
      }
      // A fillet where the lowest term meets another across a difference in floor height: the foot of a cliff.
      let fil = 0
      for (let j = 0; j < m; j++) {
        if (j === a) continue
        const hiR = cf[o + j] > cf[o + a] ? j : a, kk = Math.min(STYLE[bio[k * 2 + cs[o + hiR]]].foot, 0.6 * Math.abs(cf[o + j] - cf[o + a]))
        if (kk < 1e-3) continue
        const h = Math.max(kk - (tm[j] - d), 0) / kk
        fil = Math.max(fil, h * h * kk * 0.25)
      }
      d -= fil
    }
    if (arch[k] >= 0) {
      const s = archAt(arches[arch[k]], x, y, z), h = Math.max(1 - Math.abs(d - s), 0)
      d = Math.min(d, s) - h * h * 0.25
    }
    return d
  }

  /** The field anywhere in the window, from the nearest lattice column. */
  function field(x, y, z) {
    const i = clamp(Math.round((x - x0) / res), 0, nx - 1), j = clamp(Math.round((z - z0) / res), 0, nz - 1)
    return at(j * nx + i, x, y, z)
  }

  return { plan, R, at, field, bot, top, own, wet, bio, bu, shift, cf }
}
