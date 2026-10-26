import { Noise } from '../sim/noise.js'
import { hash32 } from '../sim/score.js'
import { LO } from './room.js'
import { smoothstep } from './fields.js'

// A room plan to triangle soup (bible §8): each grid triangle is clipped into the low, floor and high bands of V, and every band boundary becomes a sheer face from one band's height to the other's. Vertices on a boundary are keyed by grid edge, so faces and surfaces meet exactly. Lighting (sun shadow, sky occlusion, canopy) is baked into vertex colours. Three-free.

export const LOOK = {
  sun: [0.55, 0.62, -0.56], // toward the sun
  ground: { forest: [0.29, 0.36, 0.18], jungle: [0.2, 0.32, 0.13], swamp: [0.27, 0.28, 0.17], snow: [0.84, 0.86, 0.9], canyon: [0.64, 0.42, 0.27], desert: [0.82, 0.69, 0.47] },
  rock: { forest: [0.42, 0.41, 0.38], jungle: [0.35, 0.38, 0.31], swamp: [0.33, 0.33, 0.29], snow: [0.5, 0.53, 0.58], canyon: [0.62, 0.35, 0.22], desert: [0.7, 0.56, 0.38] },
  top: { forest: [0.25, 0.33, 0.16], jungle: [0.17, 0.3, 0.12], swamp: [0.26, 0.3, 0.17], snow: [0.9, 0.92, 0.95], canyon: [0.7, 0.47, 0.3], desert: [0.85, 0.72, 0.5] },
  path: { snow: [0.68, 0.68, 0.7], default: [0.5, 0.42, 0.3] },
  low: [0.2, 0.18, 0.15],
  wallRow: 1.6, wallBump: 1.1,
}

const LEVELS = [0.5, 1.5]
const band = (v) => (v < 0.5 ? 0 : v > 1.5 ? 2 : 1)

export function meshRoom(plan) {
  const { w, h, g, x0, z0, V, F, Hh, Hl, sd, dPath, canopy, biome, loKind, waterY } = plan
  const N = w * h
  const noise = new Noise(hash32(plan.seed, 0x3e5))
  const S = new Float32Array(N)
  for (let k = 0; k < N; k++) S[k] = V[k] > 1.5 ? Hh[k] : V[k] < 0.5 ? Hl[k] : F[k]
  const light = bakeLight(plan, S)

  const layers = { low: newLayer(), floor: newLayer(), high: newLayer(), walls: newLayer(), water: newLayer() }
  const height = [Hl, F, Hh]
  const X = (k) => x0 + (k % w) * g, Z = (k) => z0 + ((k / w) | 0) * g
  const ground = LOOK.ground[biome], rock = LOOK.rock[biome], top = LOOK.top[biome], path = LOOK.path[biome] ?? LOOK.path.default
  const colourOf = (b, k, x, z) => {
    const v = 0.9 + 0.2 * noise.simplex2(x / 7, z / 7)
    let c
    if (b === 1) { const p = Math.max(0, 1 - dPath[k] / 1.2); c = mix(ground, path, p * 0.85) } else if (b === 2) c = top
    else if (loKind[k] === LO.hollow) c = ground
    else c = mix(mix(LOOK.low, ground, 0.35), ground, smoothstep(0, 30, -sd[k])) // past a border drop the low band is the neighbour's land, not a pit
    const l = light[k] * (b === 1 ? 1 - 0.55 * canopy[k] : 1)
    return [c[0] * v * l, c[1] * v * l, c[2] * v * l]
  }
  // A vertex on grid edge (p, q) at level L, or on node p when q < 0.
  const point = (p, q, L) => {
    if (q < 0) return { key: `n${p}`, x: X(p), z: Z(p), t: 0, p, q: p }
    const t = (L - V[p]) / (V[q] - V[p])
    return { key: p < q ? `e${p}_${q}_${L}` : `e${q}_${p}_${L}`, x: X(p) + (X(q) - X(p)) * t, z: Z(p) + (Z(q) - Z(p)) * t, t, p, q }
  }
  // Height of band b at a vertex: the floor interpolates, a cliff band carries its offset from the endpoint on its own side.
  const yOf = (b, pt) => {
    const f = F[pt.p] + (F[pt.q] - F[pt.p]) * pt.t
    if (b === 1) return f
    const s = band(V[pt.p]) === b ? pt.p : pt.q
    return f + height[b][s] - F[s]
  }
  const sideNode = (b, pt) => (band(V[pt.p]) === b ? pt.p : pt.q)

  const tri = (a, b, c) => {
    if (sd[a] < -70 && sd[b] < -70 && sd[c] < -70) return
    const vs = [a, b, c]
    for (let bd = 0; bd < 3; bd++) {
      const poly = clipBand(vs, V, bd, point)
      if (poly.length < 3) continue
      const L = layers[['low', 'floor', 'high'][bd]]
      const ids = poly.map((pt) => L.vertex(`${pt.key}`, () => {
        const k = sideNode(bd, pt)
        return [pt.x, yOf(bd, pt), pt.z, ...colourOf(bd, k, pt.x, pt.z)]
      }))
      fan(L, ids)
      if (bd === 0 && vs.some((k) => loKind[k] === LO.river || loKind[k] === LO.water)) {
        const W = layers.water
        fan(W, poly.map((pt) => W.vertex(pt.key, () => [pt.x, waterY[pt.p] + (waterY[pt.q] - waterY[pt.p]) * pt.t, pt.z, 0, 0, 0])))
      }
    }
    for (const L of LEVELS) wallSegment(vs, L)
  }

  const wallSegment = (vs, L) => {
    const cuts = []
    for (let e = 0; e < 3; e++) {
      const p = vs[e], q = vs[(e + 1) % 3]
      if ((V[p] < L) !== (V[q] < L)) cuts.push(point(p, q, L))
    }
    if (cuts.length !== 2) return
    const [A, B] = cuts
    const lowB = L === 0.5 ? 0 : 1, highB = L === 0.5 ? 1 : 2
    const W = layers.walls
    const column = (pt) => {
      const y0 = yOf(lowB, pt), y1 = yOf(highB, pt)
      const rows = Math.max(1, Math.ceil(Math.abs(y1 - y0) / LOOK.wallRow))
      const [gx, gz] = gradV(plan, pt.x, pt.z)
      const k = sideNode(highB, pt)
      const out = []
      for (let r = 0; r <= rows; r++) {
        const s = r / rows, y = y0 + (y1 - y0) * s
        const bump = Math.sin(Math.PI * s) * Math.min(LOOK.wallBump, 0.12 * Math.abs(y1 - y0)) * noise.simplex2((pt.x + pt.z * 0.6) / 4.5, y / 3.2)
        const shade = light[k] * (0.55 + 0.45 * s) * (0.88 + 0.12 * noise.simplex2(y / 1.3, (pt.x - pt.z) / 9))
        out.push(W.vertex(`${pt.key}_${r}`, () => [pt.x + gx * bump, y, pt.z + gz * bump, rock[0] * shade, rock[1] * shade, rock[2] * shade]))
      }
      return out
    }
    let ca = column(A), cb = column(B)
    // Faces look toward lower V: swap the ends when the winding would face the solid side.
    const [gx, gz] = gradV(plan, (A.x + B.x) / 2, (A.z + B.z) / 2)
    const sx = B.x - A.x, sz = B.z - A.z
    if (-sz * -gx + sx * -gz < 0) [ca, cb] = [cb, ca]
    const n = Math.min(ca.length, cb.length)
    for (let r = 0; r < n - 1; r++) { W.index.push(ca[r], cb[r], cb[r + 1], ca[r], cb[r + 1], ca[r + 1]) }
    // Columns of unequal height (a face that tapers) close with a fan on the taller side.
    for (let r = n - 1; r < ca.length - 1; r++) W.index.push(ca[r], cb[n - 1], ca[r + 1])
    for (let r = n - 1; r < cb.length - 1; r++) W.index.push(ca[n - 1], cb[r], cb[r + 1])
  }

  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i, b = a + 1, c = a + w + 1, d = a + w
      tri(a, b, c); tri(a, c, d)
    }
  }
  return Object.fromEntries(Object.entries(layers).map(([name, L]) => [name, L.finish()]))
}

function newLayer() {
  const keys = new Map(), data = [], index = []
  return {
    index,
    vertex(key, make) {
      let id = keys.get(key)
      if (id === undefined) { id = keys.size; keys.set(key, id); data.push(...make()) }
      return id
    },
    finish() {
      const n = keys.size
      const position = new Float32Array(n * 3), colour = new Float32Array(n * 3)
      for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) { position[v * 3 + c] = data[v * 6 + c]; colour[v * 3 + c] = data[v * 6 + 3 + c] }
      return { position, colour, index: n > 65535 ? Uint32Array.from(index) : Uint16Array.from(index) }
    },
  }
}

/** Upward-facing fan: every grid triangle runs clockwise seen from above, and clipping keeps that order. */
function fan(L, ids) {
  for (let t = 1; t < ids.length - 1; t++) L.index.push(ids[0], ids[t + 1], ids[t])
}

/** Sutherland-Hodgman against lo <= V <= hi along the triangle's edges; a vertex is a node or a grid-edge crossing. */
function clipBand(vs, V, b, point) {
  const lo = b === 0 ? -Infinity : LEVELS[b - 1], hi = b === 2 ? Infinity : LEVELS[b]
  let poly = vs.map((k) => ({ node: k, a: k, b: k, L: null }))
  const value = (pt) => (pt.node >= 0 ? V[pt.node] : pt.L)
  const clip = (poly, keep, L) => {
    const out = []
    for (let i = 0; i < poly.length; i++) {
      const P = poly[i], Q = poly[(i + 1) % poly.length]
      const pin = keep(value(P)), qin = keep(value(Q))
      if (pin) out.push(P)
      if (pin !== qin) {
        // Crossings only ever fall on original triangle edges: the iso line of one level never crosses the other.
        const [a, bb] = P.node >= 0 && Q.node >= 0 ? [P.node, Q.node] : P.node >= 0 ? [P.node, Q.a === P.node ? Q.b : Q.a] : [Q.node, P.a === Q.node ? P.b : P.a]
        out.push({ node: -1, a, b: bb, L })
      }
    }
    return out
  }
  if (lo > -Infinity) poly = clip(poly, (v) => v >= lo, lo)
  if (hi < Infinity && poly.length) poly = clip(poly, (v) => v <= hi, hi)
  return poly.map((pt) => (pt.node >= 0 ? point(pt.node, -1) : point(pt.a, pt.b, pt.L)))
}

function gradV(plan, x, z) {
  const { w, h, g, x0, z0, V } = plan
  const i = Math.min(w - 2, Math.max(1, Math.round((x - x0) / g))), j = Math.min(h - 2, Math.max(1, Math.round((z - z0) / g)))
  const gx = V[j * w + i + 1] - V[j * w + i - 1], gz = V[(j + 1) * w + i] - V[(j - 1) * w + i]
  const l = Math.hypot(gx, gz) || 1
  return [gx / l, gz / l]
}

/** Per node: sun visibility marched over the band surface S, times sky openness from the horizon in eight directions. */
function bakeLight(plan, S) {
  const { w, h, g } = plan
  const N = w * h
  const [sx, sy, sz] = LOOK.sun
  const sl = Math.hypot(sx, sz), tanSun = sy / sl
  const out = new Float32Array(N)
  const dirs = Array.from({ length: 8 }, (_, a) => [Math.cos((a * Math.PI) / 4), Math.sin((a * Math.PI) / 4)])
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i
      if (plan.sd[k] < -80) continue
      const y = S[k] + 0.3
      let lit = 1
      for (let s = 1; s <= 40; s++) {
        const a = Math.round(i + (sx / sl) * s), b = Math.round(j + (sz / sl) * s)
        if (a < 0 || b < 0 || a >= w || b >= h) break
        if (S[b * w + a] > y + tanSun * s * g) { lit = 0; break }
      }
      let occ = 0
      for (const [dx, dz] of dirs) {
        let m = 0
        for (const d of [1, 3, 6]) {
          const a = Math.round(i + dx * d), b = Math.round(j + dz * d)
          if (a < 0 || b < 0 || a >= w || b >= h) break
          m = Math.max(m, (S[b * w + a] - S[k]) / (d * g))
        }
        occ += m / Math.sqrt(1 + m * m)
      }
      out[k] = (0.42 + 0.58 * lit) * (1 - 0.55 * (occ / 8))
    }
  }
  return out
}

function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }
