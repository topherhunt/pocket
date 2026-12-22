import { LAYER } from '../../textures.js'
import { Tree, V, UP, along, toward } from './kit.js'
import { axisOf, bare, crownShade, seats, stilt } from './parts.js'

// The jungle: rainforest giants to stand over the palms, and one big-leaved tree at their feet.

const GREY = { layer: LAYER.FLORA_LANTERN_BARK, tint: [0.8, 0.78, 0.72] }
const FIG = { layer: LAYER.FLORA_STRANGLER_BARK, tint: [0.85, 0.76, 0.66] }
const VINE = { layer: LAYER.FLORA_STRANGLER_VINE, tint: [0.55, 0.62, 0.4] }
const GLOSS = { layer: LAYER.FLORA_LANTERN_LEAF, tint: [1.4, 1.45, 1.05], tile: 1.5 }
const DEEP = { layer: LAYER.FLORA_STRANGLER_LEAF, tint: [1.15, 1.35, 0.9], tile: 1.5 }

const spray = (T, look, p, r, shade, o = {}) => { const out = p.clone().sub(T.axis(p)).setY(0); T.dome({ ...look, at: p, face: V(0, 1, 0).addScaledVector(out.clone().normalize(), 0.16), heading: out.lengthSq() > 0.05 ? out : undefined, r: [r, r * T.R(0.75, 0.95)], drop: T.R(0.35, 0.6), points: 10, shade, ...o }) }

/** Hanging vines, nearly to the ground. */
const liana = (T, at, to, half = 0.05) => { const s = T.R(0.3, 0.8), a = T.R(0, 6.28); T.ribbon([0, 0.3, 0.65, 1].map((t) => V(at.x + Math.cos(a) * s * Math.sin(t * 3), at.y + (to - at.y) * t, at.z + Math.sin(a) * s * Math.sin(t * 3))), [half, half, half * 0.8, 0.02], VINE) }

/** A buttress: a thin fin of root, two faces and a worn top edge, from the trunk down to the ground. */
function buttress(T, azimuth, high, reach, r, look) {
  const o = toward(azimuth), s = V(-o.z, 0, o.x), bend = T.R(-0.35, 0.35)
  const line = [[r * 0.6, high], [r + reach * 0.16, high * 0.52], [r + reach * 0.45, high * 0.2], [r + reach, -0.25]].map(([x, y], i) => o.clone().multiplyScalar(x).addScaledVector(s, bend * (i / 3) ** 2 * reach).setY(y))
  for (const side of [1, -1]) {
    const n = s.clone().multiplyScalar(side).setY(0.25).normalize()
    const top = line.map((p, i) => T.vertex(p, n, p.length(), p.y, 0.72 + 0.1 * i, look.layer, look.tint, 0)), foot = line.slice(0, 3).map((p, i) => { const q = p.clone().addScaledVector(s, side * (0.3 - 0.07 * i)).setY(-0.25); return T.vertex(q, n, q.length(), q.y, 0.5, look.layer, look.tint, 0) })
    T.index.push(top[0], foot[0], top[1], top[1], foot[0], foot[1], top[1], foot[1], top[2], top[2], foot[1], foot[2], top[2], foot[2], top[3])
  }
}

/** The emergent giant: a clear grey column on tall buttresses, one wide layered crown at 20 m, vines let down from it. */
export function kapok(seed) {
  const T = new Tree(seed), H = 17
  const trunk = [-0.4, 3, 8, 13, H, H + 2.6].map((y, i) => V(i ? T.R(-0.25, 0.25) : 0, y, i ? T.R(-0.25, 0.25) : 0))
  T.wood(trunk, [1.05, 0.82, 0.7, 0.6, 0.42, 0], { ...GREY, sides: 9, shade: (t) => 0.7 + 0.25 * t, tile: 1.6 })
  T.axis = axisOf(trunk)
  for (let k = 0; k < 7; k++) buttress(T, k * 0.9 + T.R(-0.2, 0.2), T.R(3.4, 5.4), T.R(1.9, 3.4), 0.7, GREY)
  const shade = crownShade(15.5, 21.5, [0.4, 0.82])
  seats(T, 9, [0.64, 0.88], 0.02).forEach(({ t, azimuth }) => {
    const long = T.R(4.6, 6.6), limb = T.crook(along(trunk, t), toward(azimuth, T.R(0.45, 0.8)), long, 3, 0.28, (d) => { d.y *= 0.8 })
    T.limb(limb, 0.26, 0.1, { ...GREY, shade: () => 0.45 })
    const w = toward(azimuth + 1.57)
    for (const [u, off, up] of [[1, 0, 0], [0.7, 1.5, 0.7], [0.74, -1.5, 0.5], [0.42, T.R(-0.8, 0.8), 1.7]]) spray(T, GLOSS, along(limb, u).addScaledVector(w, off + T.R(-0.4, 0.4)).add(V(0, up + T.R(-0.2, 0.2), 0)), T.R(1.7, 2.5), shade)
    if (T.rand() < 0.7) liana(T, along(limb, T.R(0.4, 0.9)), T.R(1, 7))
  })
  for (let k = 0; k < 6; k++) { const o = toward(k * 1.05).multiplyScalar(T.R(0.8, 2.6)); spray(T, GLOSS, o.setY(21.2 - o.length() * 0.45), T.R(1.8, 2.4), shade) }
  return T.finish()
}

/** A banyan: one low spreading roof on a grove of its own aerial roots, room to walk between them. */
export function banyan(seed) {
  const T = new Tree(seed), trunk = [V(0, -0.4, 0), V(0, 1.5, 0), V(0.15, 4, 0.1), V(0, 6.8, 0), V(0.1, 8.8, 0)]
  T.wood(trunk, [1.5, 0.95, 0.75, 0.4, 0], { ...FIG, sides: 10, lobes: [5, 0.22], twist: 0.18, shade: (t) => 0.62 + 0.35 * t, tile: 1.4 })
  T.axis = axisOf(trunk)
  const shade = crownShade(6, 10.5, [0.38, 0.84])
  seats(T, 9, [0.44, 0.79]).forEach(({ t, azimuth }, i) => {
    const long = T.R(4.8, 7), limb = T.crook(along(trunk, t), toward(azimuth, T.R(0.35, 0.6)), long, 4, 0.25, (d) => { d.y = Math.max(0.02, d.y * 0.75) })
    T.limb(limb, 0.27, 0.1, FIG)
    const w = toward(azimuth + 1.57)
    for (const [u, off, up] of [[1, 0, 0.1], [0.72, 1.3, 0.7], [0.7, -1.3, 0.8], [0.4, T.R(-0.5, 0.5), 1.3]]) spray(T, DEEP, along(limb, u).addScaledVector(w, off + T.R(-0.3, 0.3)).add(V(0, up, 0)), T.R(1.5, 2.1), shade, { points: 8 })
    // Pillar roots to the ground, and thinner ones still on their way down.
    const foot = along(limb, T.R(0.55, 0.8)), r = T.R(0.1, 0.2)
    if (i % 3) T.ribbon([foot, foot.clone().add(V(T.R(-0.2, 0.2), -foot.y * 0.45, T.R(-0.2, 0.2))), foot.clone().setY(0.5), foot.clone().setY(-0.3)], [r * 0.7, r * 0.8, r, r * 1.7], FIG)
    for (let k = 0; k < 3; k++) { const p = along(limb, T.R(0.25, 0.95)); T.ribbon([p, p.clone().add(V(T.R(-0.15, 0.15), -T.R(0.9, 1.6), T.R(-0.15, 0.15))), p.clone().setY(T.R(1.2, 3))], [0.05, 0.045, 0.02], FIG) }
  })
  for (let k = 0; k < 5; k++) { const o = toward(k * 1.257).multiplyScalar(T.R(0.5, 2)); spray(T, DEEP, o.setY(10 - o.length() * 0.35), T.R(1.6, 2.1), shade) }
  return T.finish()
}

/** A pagoda: flat round tiers of leaves on wheel-spoke limbs, clear air between tiers. */
export function pagoda(seed) {
  const T = new Tree(seed), H = 15, trunk = [-0.4, 4, 9, H].map((y, i) => V(i ? T.R(-0.2, 0.2) : 0, y, i ? T.R(-0.2, 0.2) : 0))
  T.wood(trunk, [0.62, 0.4, 0.28, 0.06], { ...GREY, sides: 7, shade: (t) => 0.7 + 0.25 * t }); T.axis = axisOf(trunk)
  for (let k = 0; k < 5; k++) buttress(T, k * 1.26 + T.R(-0.2, 0.2), T.R(1.4, 2.2), T.R(1, 1.7), 0.4, GREY)
  const tiers = [[4.9, 4.3, 7], [7.6, 3.7, 6], [10.1, 2.9, 6], [12.4, 2.1, 5], [14.3, 1.2, 4]]
  tiers.forEach(([y, r, n], i) => {
    const turn = T.R(0, 6.28), shade = (t, edge) => 0.4 + 0.07 * i + 0.16 * t + 0.26 * edge
    for (let k = 0; k < n; k++) {
      const a = turn + (k / n) * 6.283 + T.R(-0.15, 0.15), long = r * T.R(0.82, 1.1), from = along(trunk, (y + 0.4) / (H + 0.4)), limb = [from, from.clone().addScaledVector(toward(a, 0.22), long * 0.55), from.clone().addScaledVector(toward(a, 0.16), long)]
      T.limb(limb.map((p, i) => p.clone().setY(p.y - 0.12 * i)), 0.1, 0.03, GREY)
      spray(T, GLOSS, along(limb, 0.76).add(V(0, 0.18, 0)), long * 0.47, shade, { face: UP, drop: 0.2, points: 8 })
    }
  })
  return T.finish()
}

/** A rain tree: a short bole that forks at once into a great vase, and one thin dome 16 m across for a roof. */
export function rainTree(seed) {
  const T = new Tree(seed), bole = [V(0, -0.4, 0), V(0, 0.7, 0), V(0.1, 2.8, 0)]
  T.wood(bole, [1.1, 0.72, 0.62], { ...FIG, layer: LAYER.BARK, sides: 8, lobes: [4, 0.15], shade: (t) => 0.75 + 0.2 * t }); T.axis = () => V(0, 0, 0)
  const shade = crownShade(6.6, 10.4, [0.45, 0.85]), wood = { layer: LAYER.BARK, tint: [0.85, 0.8, 0.7] }
  for (let k = 0; k < 6; k++) {
    const a = k * 1.047 + T.R(-0.2, 0.2), limb = T.crook(V(0.1, 2.5, 0), toward(a, 1.15), T.R(5.6, 6.6), 4, 0.22, (d, i) => { if (i > 1) d.y *= 0.7 })
    T.limb(limb, 0.32, 0.12, wood)
    for (const [u, turn] of [[0.55, 0.7], [0.75, -0.7]]) {
      const [{ points }] = bare(T, along(limb, u), toward(a + turn, 0.45), T.R(2, 2.8), 0.11, { wood, depth: 0, stretches: 2, kink: 0.25 })
      spray(T, DEEP, along(points, 1), T.R(1.6, 2.1), shade, { points: 7, drop: 0.35 })
    }
    spray(T, DEEP, along(limb, 1), T.R(1.8, 2.3), shade, { points: 8, drop: 0.35 })
    if (k % 2) { const p = along(limb, 0.6); liana(T, p, T.R(2, 4), 0.045) }
  }
  for (let k = 0; k < 6; k++) { const a = k * 1.047 + 0.5, r = k % 2 ? 2.4 : 1.1; spray(T, DEEP, V(Math.cos(a) * r, 9.6 - r * 0.25, Math.sin(a) * r), T.R(1.7, 2.1), shade, { points: 7, drop: 0.3 }) }
  return T.finish()
}

/** A star tree: bare candelabra stems, each ending in one huge many-fingered leaf wheel. */
export function starTree(seed) {
  const T = new Tree(seed), trunk = [V(0, -0.3, 0), V(0, 2.4, 0), V(0.1, 5.6, 0), V(0, 9, 0.1)]
  T.wood(trunk, [0.34, 0.24, 0.2, 0.12], { ...GREY, tint: [0.92, 0.9, 0.84], sides: 6, shade: (t) => 0.75 + 0.2 * t }); T.axis = axisOf(trunk)
  for (let k = 0; k < 9; k++) stilt(T, V(0, T.R(0.9, 1.7), 0), k * 0.7, T.R(0.6, 1.3), 0.06, { wood: GREY, stretches: 3, kink: 0.06 })
  const star = (p, face, r) => {
    const n = 9, x = V(1, 0, 0).addScaledVector(face, -face.x).normalize(), z = x.clone().cross(face), pts = [p], uvs = [[0, 0]], sh = [0.9], tris = [], turn = T.R(0, 6.28)
    const add = (a, t, down, s) => { pts.push(p.clone().addScaledVector(x, Math.cos(a) * r * t).addScaledVector(z, Math.sin(a) * r * t).addScaledVector(face, -down * r)); uvs.push([Math.cos(a) * r * t, Math.sin(a) * r * t]); sh.push(s); return pts.length - 1 }
    const at = (k) => turn + (k / n) * 6.283, val = Array.from({ length: n }, (_, k) => add(at(k), 0.24, 0.05, 0.5))
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n, m = at(k + 0.5) + T.R(-0.06, 0.06), long = T.R(0.85, 1.1), l = add(m - 0.17, 0.66 * long, 0.12, 0.72), q = add(m + 0.17, 0.66 * long, 0.12, 0.8), tip = add(m, long, T.R(0.32, 0.5), 1)
      tris.push(0, val[j], val[k], val[k], q, l, val[k], val[j], q, l, q, tip)
    }
    T.leafVertices(pts, uvs, sh, tris, { layer: LAYER.MAT_BIRCH, tint: [1.05, 1.15, 0.75], sky: 0.3, outward: 0.2, tile: 1.3 })
  }
  for (const { t, azimuth } of seats(T, 9, [0.52, 1], 0.02)) {
    const limb = T.crook(along(trunk, t), toward(azimuth, 0.35), T.R(1.6, 3), 3, 0.2, (d) => { d.y += 0.28 })
    T.limb(limb, 0.09, 0.06, { ...GREY, tint: [0.92, 0.9, 0.84] })
    star(along(limb, 1), toward(azimuth, 2.2), T.R(1.15, 1.6))
    if (T.rand() < 0.6) star(along(limb, 0.6).add(V(0, 0.35, 0)), toward(azimuth + 1, 2.5), T.R(0.8, 1.1))
  }
  star(V(0, 9.3, 0.1), UP.clone(), 1.5)
  return T.finish()
}

/** A plantain: a stout green stem and a fountain of paddle leaves, each torn to its rib here and there. */
export function plantain(seed) {
  const T = new Tree(seed)
  for (const [x, z, high, n] of [[0, 0, 2.9, 9], [1.1, 0.5, 1.7, 6]]) {
    const stem = [V(x, -0.2, z), V(x, high * 0.5, z), V(x + 0.05, high, z)]
    T.wood(stem, [0.24, 0.18, 0.13].map((r) => r * (high > 2 ? 1 : 0.7)), { layer: LAYER.FLORA_PALM_BARK, tint: [0.72, 0.85, 0.42], sides: 7, shade: (t) => 0.7 + 0.25 * t })
    const turn = T.R(0, 6.28)
    for (let k = 0; k < n; k++) {
      const a = turn + k * 2.4, o = toward(a), s = V(-o.z, 0, o.x), rise = 0.75 + (0.9 * k) / n, long = T.R(2.4, 3.2) * (high > 2 ? 1 : 0.72), wide = long * T.R(0.15, 0.19), roll = T.R(-0.35, 0.35)
      const at = (t) => stem[2].clone().addScaledVector(o, long * (0.82 * t - 0.06 * t * t) / Math.sqrt(1 + rise * 0.5)).add(V(0, long * (rise * t - (0.78 + 0.25 * rise) * t * t), 0))
      T.ribbon([at(0), at(0.13), at(0.24)], [0.05, 0.045, 0.03], { layer: LAYER.FLORA_PALM_BARK, tint: [0.75, 0.95, 0.4], shade: () => 0.5 })
      // A row every eighth of the blade; a torn row steps in to near the rib, so each lap of leaf hangs on its own.
      const N = 7, pts = [], uv = [], sh = [], tris = [], put = (p, u, v, q) => { pts.push(p); uv.push([u, v]); sh.push(q); return pts.length - 1 }
      const rib = Array.from({ length: N + 1 }, (_, i) => put(at(0.2 + (0.8 * i) / N), 0.5, i * 0.45, 0.62 + 0.03 * i))
      for (const side of [1, -1]) {
        const edge = (t, w, down) => at(0.2 + 0.8 * t).addScaledVector(s, side * wide * w * Math.cos(roll)).add(V(0, side * wide * w * Math.sin(roll) - wide * down * w, 0))
        const full = (t) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + 0.86 * t)), 0.55)
        for (let i = 0; i < N; i++) {
          const t0 = i / N, t1 = (i + 1) / N, torn = i > 0 && T.rand() < 0.5, d = T.R(0.35, 0.65)
          const a0 = put(edge(t0 + (torn ? 0.045 : 0), full(t0) || 0.1, d), 0.5 + side * 0.48, i * 0.45, 0.85), a1 = i === N - 1 ? rib[N] : put(edge(t1, full(t1), d + 0.05), 0.5 + side * 0.48, (i + 1) * 0.45, 0.95)
          const f = (x, y, w) => (side > 0 ? tris.push(x, y, w) : tris.push(x, w, y))
          f(rib[i], a0, rib[i + 1]); if (a1 !== rib[N]) f(a0, a1, rib[i + 1])
        }
      }
      const base = T.part.length
      pts.forEach((p, i) => { const side = Math.sign(uv[i][0] - 0.5), nn = V(0, 1, 0).addScaledVector(s, side * 0.45).addScaledVector(o, 0.25).normalize(); T.vertex(p, nn, uv[i][0], uv[i][1], sh[i], LAYER.FLORA_PALM_FROND, [1.0, 1.1, 0.7], 2) })
      T.index.push(...tris.map((i) => i + base))
    }
  }
  return T.finish()
}
