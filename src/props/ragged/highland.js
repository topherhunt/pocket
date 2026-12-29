import { LAYER } from '../../textures.js'
import { Tree, V, along, toward } from './kit.js'
import { BLEACHED, axisOf, bare, crownShade, rootCrown, seats } from './parts.js'

// The high canyons and the snow: junipers, bristlecones, thorn bushes.

const JUNIPER = { layer: LAYER.MAT_PINE, tint: [0.92, 1, 1] }
const BRISTLE_WOOD = { layer: LAYER.FLORA_MANGROVE_BARK, tint: [0.62, 0.49, 0.39] }
const BRISTLE = { layer: LAYER.MAT_PINE, tint: [0.72, 0.78, 0.74] }
const THORN = { layer: LAYER.BARK_PINE, tint: [0.8, 0.64, 0.54] }

/** Juniper foliage: tight lumpy pads, taller than a broadleaf's, in twos and threes at a limb's end. */
function pads(T, at, out, r, shade, n = 3) {
  for (let i = 0; i < n; i++) {
    const p = at.clone().addScaledVector(out, i ? T.R(-1.1, 0.3) * r : 0).add(i ? V(T.R(-0.95, 0.95) * r, T.R(0.05, 0.42) * r * i, T.R(-0.95, 0.95) * r) : V(0, 0, 0)), w = r * (i ? T.R(0.62, 0.85) : 1)
    T.dome({ ...JUNIPER, at: p, face: V(0, 1, 0).addScaledVector(out, 0.35), heading: out, r: [w * 1.15, w * 0.85], drop: T.R(0.5, 0.75), points: 8, cut: [0.76, 0.92], reach: [1, 1.18], shade, sky: 0.25 })
  }
}

/** An old juniper: a wrung trunk that forks low into crooked arms, foliage in clumps at their ends, dead spurs between. */
export function juniper(seed) {
  const T = new Tree(seed), fork = V(T.R(-0.2, 0.2), 1.4, T.R(-0.2, 0.2)), a = T.R(0, 6.28), shade = crownShade(2.4, 5.4, [0.5, 0.88])
  T.wood([V(0, -0.35, 0), V(0, 0.35, 0), fork], [0.66, 0.44, 0.36], { ...BLEACHED, sides: 10, lobes: [5, 0.24], twist: 0.9, shade: (t) => 0.75 + 0.2 * t, roots: rootCrown(T, 5, 0.42) })
  for (let k = 0; k < 4; k++) {
    const arm = T.crook(fork.clone().setY(1.2), toward(a + k * 1.6 + T.R(-0.3, 0.3), T.R(0.9, 1.8)), T.R(2.5, 3.7), 4, 0.42, (d) => { d.y = Math.max(d.y, 0.25) })
    T.wood(arm, [0.26, 0.2, 0.15, 0.11, 0.06], { ...BLEACHED, sides: 5, lobes: [2, 0.2], twist: 1.2, shade: () => 0.9 })
    const out = arm[4].clone().sub(arm[2]).setY(0).normalize()
    pads(T, along(arm, 1).add(V(0, 0.3, 0)), out, T.R(0.72, 0.92), shade, 4)
    for (const t of [0.5, 0.75]) {
      const o = toward(a + k * 1.6 + (t < 0.6 ? 1.1 : -1.1), 0.5), [{ points }] = bare(T, along(arm, t), o, T.R(0.9, 1.5), 0.07, { wood: BLEACHED, depth: 0, stretches: 3 })
      if (points[3].y > 2.3 && T.rand() < 0.85) pads(T, along(points, 1), o.setY(0).normalize(), T.R(0.6, 0.85), shade, 2)
    }
  }
  for (let k = 0; k < 4; k++) bare(T, V(fork.x, T.R(0.9, 1.7), fork.z), toward(a + k * 1.6 + 0.8, T.R(0.2, 1)), T.R(0.8, 1.5), 0.07, { wood: BLEACHED, depth: k % 2, forks: [1, 2], stretches: 3 })
  return T.finish()
}

/** A juniper the wind has laid over: everything streams one way off a trunk that crawls before it climbs. */
export function windJuniper(seed) {
  const T = new Tree(seed), a = T.R(0, 6.28), o = toward(a), s = V(-o.z, 0, o.x), at = (x, y, z) => V(0, y, 0).addScaledVector(o, x).addScaledVector(s, z), shade = crownShade(2.2, 4.8, [0.5, 0.88])
  const trunk = [at(-0.2, -0.35, 0), at(0, 0.4, 0), at(0.5, 1.3, 0.2), at(0.9, 2.3, -0.1), at(1.9, 3.2, 0.1), at(3, 3.7, 0)]
  T.wood(trunk, [0.62, 0.42, 0.36, 0.28, 0.18, 0.07], { ...BLEACHED, sides: 10, lobes: [5, 0.24], twist: 1, shade: (t) => 0.75 + 0.2 * t, roots: rootCrown(T, 5, 0.4) })
  T.axis = axisOf(trunk)
  for (const [t, z] of [[0.45, 1], [0.55, -1], [0.66, 0.8], [0.76, -0.8], [0.88, 0.5], [1, 0]]) {
    const dir = o.clone().addScaledVector(s, z * 0.75).setY(0.4), long = T.R(1.2, 2.1), [{ points }] = bare(T, along(trunk, t), dir, long, 0.1, { wood: BLEACHED, depth: 0, stretches: 3, kink: 0.3 })
    for (const u of [1, 0.6]) {
      const p = along(points, u), L = T.R(1.5, 2.1) * (u === 1 ? 1 : 0.8), run = o.clone().addScaledVector(s, z * 0.3).setY(T.R(0.02, 0.2)).normalize(), across = V(-run.z, 0, run.x).normalize(), start = p.clone().addScaledVector(run, -0.45 * L), wide = L * T.R(0.36, 0.46), dome = T.R(0.4, 0.7)
      const line = (v) => start.clone().addScaledVector(run, L * v).add(V(0, 0.3 * Math.sin(Math.PI * v), 0))
      T.bough({ ...JUNIPER, spine: [0, 0.33, 0.68, 1].map(line), hem: (side, v) => { if (v >= 1) return line(1); const w = wide * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.8 * v)), 0.6); const q = line(v).addScaledVector(across, side * w); q.y = Math.max(2.25, q.y - w * dome); return q }, teeth: 4, cut: [0.12, 0.34], splitChance: 0.2, shade: (v, e, q) => shade(v, e, q) })
    }
  }
  for (let k = 0; k < 4; k++) bare(T, along(trunk, T.R(0.3, 0.55)), o.clone().multiplyScalar(T.R(-0.8, 0.1)).addScaledVector(s, T.R(-0.8, 0.8)).setY(T.R(0.5, 1.4)), T.R(0.9, 1.7), 0.065, { wood: BLEACHED, depth: 1, forks: [1, 2], stretches: 3 })
  return T.finish()
}

/** Half dead: a bleached, split spire with one living arm. */
export function spireJuniper(seed) {
  const T = new Tree(seed), a = T.R(0, 6.28), shade = crownShade(2.4, 5.2, [0.5, 0.88])
  const trunk = [V(0, -0.35, 0), V(0, 0.5, 0), ...T.crook(V(0, 0.5, 0), toward(a, 4), 5.6, 4, 0.26).slice(1)]
  T.wood(trunk, [0.72, 0.5, 0.38, 0.26, 0.14, 0], { ...BLEACHED, sides: 10, lobes: [5, 0.28], twist: 0.8, shade: (t) => 0.62 + 0.3 * t, roots: rootCrown(T, 5, 0.46) }); T.axis = axisOf(trunk)
  for (const { t, azimuth } of seats(T, 7, [0.35, 0.95])) bare(T, along(trunk, t), toward(azimuth, T.R(0.6, 1.5)), T.R(0.9, 1.9) * (1.3 - 0.6 * t), 0.08, { wood: BLEACHED, forks: [1, 2], stretches: 3 })
  for (const [t, turn] of [[0.32, 0.4], [0.42, -0.6], [0.55, 0.9]]) {
    const arm = T.crook(along(trunk, t), toward(a + turn, 0.8), T.R(1.6, 2.4), 3, 0.4, (d) => { d.y = Math.max(0.2, d.y) }); T.limb(arm, 0.13, 0.06, BLEACHED)
    pads(T, along(arm, 1), toward(a + turn), T.R(0.75, 1), shade); pads(T, along(arm, 0.6).add(V(0, 0.4, 0)), toward(a + turn), T.R(0.55, 0.75), shade, 2)
  }
  return T.finish()
}

/** One bottlebrush bough: a narrow sheet folded over its limb, light at the tip. */
function brush(T, points, wide, shade) {
  const spine = [0.32, 0.55, 0.78, 1].map((t) => along(points, t).add(V(0, 0.09, 0))), side = points[points.length - 1].clone().sub(points[0]).setY(0).normalize().cross(V(0, 1, 0))
  T.bough({ ...BRISTLE, spine, hem: (s, u) => { if (u >= 1) return spine[3].clone(); const w = wide * Math.pow(Math.sin(Math.PI * Math.min(1, 0.14 + 0.8 * u)), 0.6), q = along(spine, u).addScaledVector(side, s * w); q.y = Math.max(2.05, q.y - w * 0.55); return q }, teeth: 3, cut: [0.15, 0.4], splitChance: 0.25, reach: [1, 1.3], shade })
}

/** A bristlecone: a great bare twisted trunk, polished by wind, with a few ragged boughs that will not die. */
export function bristlecone(seed) {
  const T = new Tree(seed), a = T.R(0, 6.28), trunk = [V(0, -0.35, 0), V(0, 0.45, 0), ...T.crook(V(0, 0.45, 0), toward(a, 3), 5.4, 4, 0.5, (d) => { d.y = Math.max(0.6, d.y) }).slice(1)]
  T.wood(trunk, [0.85, 0.56, 0.42, 0.31, 0.19, 0], { ...BRISTLE_WOOD, sides: 12, lobes: [6, 0.3], twist: 1.1, shade: (t) => 0.6 + 0.35 * t, roots: rootCrown(T, 6, 0.52) }); T.axis = axisOf(trunk)
  const shade = (u, e) => 0.3 + 0.2 * u + 0.3 * e
  seats(T, 9, [0.4, 0.95]).forEach(({ t, azimuth }, i) => {
    const paths = bare(T, along(trunk, t), toward(azimuth, T.R(0.3, 1)), T.R(1.7, 2.7) * (1.25 - 0.5 * t), 0.13 - 0.05 * t, { wood: BRISTLE_WOOD, forks: [1, 2], kink: 0.6, stretches: 4, tip: 0.2 })
    // Two limbs in three still live.
    if (i % 3) for (const { points } of paths) if (points[points.length - 1].y > 2.3) brush(T, points, T.R(0.34, 0.5), shade)
  })
  return T.finish()
}

const CANES = [[0.8, 0.64, 0.54], [0.64, 0.5, 0.42], [0.9, 0.75, 0.64]], THORNS = { ...THORN, tint: [1.6, 1.35, 1.1], shade: () => 0.75 }

/** A thorn fountain: long crossing canes that arch over, set with long thorns. */
export function thornFountain(seed) {
  const T = new Tree(seed)
  for (let k = 0; k < 15; k++) {
    const a = k * 2.4 + T.R(-0.4, 0.4), from = toward(a).multiplyScalar(T.R(0, 0.3)).setY(-0.15), tint = T.pick(CANES)
    const paths = bare(T, from, toward(a, T.R(0.7, 2.2)), 3.8 * T.R(0.75, 1.15), 0.065, { wood: { ...THORN, tint, shade: (t) => 0.5 + 0.2 * t }, forks: [1, 2], kink: 0.6, stretches: 5, pull: (d) => { d.y -= 0.17; if (d.y < -0.5) d.y = -0.5 }, least: 0.034 })
    for (const { points, depth } of paths) for (let j = 0; j < (depth ? 5 : 2); j++) {
      const t = T.R(0.2, 0.95), p = along(points, t), d = V(T.R(-1, 1), T.R(-0.2, 1), T.R(-1, 1)).normalize()
      T.ribbon([p, p.clone().addScaledVector(d, T.R(0.2, 0.36))], [0.032, 0], THORNS)
    }
  }
  return T.finish()
}

/** A thorn knot: crooked bare canes that only ever climb, each grown into the emptiest room left, tapering to a point past its last thorn. */
export function thornKnot(seed) {
  const T = new Tree(seed), placed = []
  // Of a dozen lines `grow` offers, the one whose outer half stands furthest from every cane so far.
  const roomiest = (grow) => {
    let best = null, most = -1
    for (let k = 0; k < 12; k++) {
      const line = grow(), spots = [0.45, 0.6, 0.75, 0.9, 1].map((t) => along(line, t)), room = placed.length ? spots.reduce((sum, p) => sum + Math.min(0.8, ...placed.map((q) => q.distanceTo(p))), 0) : 0
      if (room > most) { most = room; best = { line, spots } }
    }
    placed.push(...best.spots)
    return best.line
  }
  const climb = (d) => { d.y = Math.max(0.42, d.y) }
  // A cane's half width as drawn at `t` of its length: straight between the widths `limb` gives its points. Nothing grows there wider.
  const girth = (line, half, t) => {
    const runs = line.slice(1).map((p, i) => p.distanceTo(line[i])), width = (i) => half * (1 - Math.pow(i / runs.length, 0.8))
    let left = t * runs.reduce((a, b) => a + b), i = 0
    while (i < runs.length - 1 && left > runs[i]) left -= runs[i++]
    return width(i) + (width(i + 1) - width(i)) * (left / runs[i])
  }
  const cane = (line, half, thorns, tint) => {
    T.limb(line, half, 0, { ...THORN, tint, shade: (t) => 0.5 + 0.2 * t })
    for (let j = 0; j < thorns; j++) {
      const t = 0.12 + (0.5 * (j + T.R(0.1, 0.9))) / thorns, butt = Math.min(0.03, 0.85 * girth(line, half, t)), p = along(line, t), run = along(line, t + 0.04).sub(along(line, t - 0.04)).normalize()
      const out = V(T.R(-1, 1), T.R(-0.3, 1), T.R(-1, 1)).cross(run).normalize().addScaledVector(run, 0.35).normalize(), tip = p.clone().addScaledVector(out, T.R(0.2, 0.34) * Math.sqrt(butt / 0.03))
      if (p.y > 0.1 && tip.y > 0.05) T.ribbon([p, tip], [butt, 0], THORNS)
    }
  }
  for (let k = 0; k < 15; k++) {
    const tint = T.pick(CANES), line = roomiest(() => { const a = k * 2.4 + T.R(-0.6, 0.6); return T.crook(toward(a).multiplyScalar(T.R(0.05, 0.35)).setY(-0.1), toward(a, T.R(0.55, 2.4)), T.R(2.1, 2.9), 5, 0.5, climb) })
    cane(line, 0.065, 3, tint)
    T.ribbon([line[0], line[0].clone().addScaledVector(line[0].clone().sub(line[1]).normalize(), 0.5).setY(-1)], [0.065, 0], { ...THORN, tint, shade: () => 0.45 }) // its root, to a point
    for (let f = 0; f < (k % 2 ? 1 : 2); f++) {
      const t = T.R(0.3, 0.6), run = along(line, t + 0.05).sub(along(line, t - 0.05)).normalize()
      cane(roomiest(() => {
        const side = V(T.R(-1, 1), T.R(-1, 1), T.R(-1, 1)).cross(run).normalize()
        return T.crook(along(line, t), run.clone().applyAxisAngle(side, T.R(0.6, 1.2)), T.R(1.1, 1.7), 4, 0.5, climb)
      }), Math.min(0.036, 0.95 * girth(line, 0.065, t)), 4, tint)
    }
  }
  return T.finish()
}
