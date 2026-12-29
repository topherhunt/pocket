import { LAYER } from '../../textures.js'
import { Tree, V, along, toward } from './kit.js'
import { axisOf, bare, crownShade, drape, rootCrown, seats, stilt } from './parts.js'

// The swamp: dead craggy trees hung with moss, and mangroves walled in by their own roots.

const DEAD = { layer: LAYER.FLORA_MANGROVE_BARK, tint: [0.43, 0.39, 0.34] }
const PALE = { layer: LAYER.FLORA_MANGROVE_BARK, tint: [0.58, 0.54, 0.47] }
const MOSS = { layer: LAYER.MOSS, tint: [3.3, 2.35, 3.2] }
const ROOT = { layer: LAYER.FLORA_STRANGLER_BARK, tint: [0.52, 0.44, 0.36] }
const LEAF = { layer: LAYER.FLORA_MANGROVE_LEAF, tint: [1.15, 1.2, 0.95] }

const sag = (amount) => (d) => { d.y -= amount }
const deadShade = (t) => 0.6 + 0.35 * t

/** A bent trunk whose few limbs kink outward and slightly down, a curtain of moss under each. */
export function crookback(seed) {
  const T = new Tree(seed), lean = T.R(0, 6.28)
  const trunk = [V(0, -0.4, 0), V(0, 0.5, 0), ...T.crook(V(0, 0.5, 0), toward(lean, 2.2), 5.6, 4, 0.5, (d) => { d.y = Math.max(d.y, 0.55) }).slice(1)]
  T.wood(trunk, [0.62, 0.4, 0.31, 0.25, 0.17, 0.08], { ...DEAD, sides: 10, lobes: [5, 0.16], twist: 0.35, shade: deadShade, roots: rootCrown(T, 5, 0.42) })
  T.axis = axisOf(trunk)
  const paths = seats(T, 6, [0.52, 0.98]).flatMap(({ t, azimuth }) => bare(T, along(trunk, t), toward(azimuth, T.R(-0.1, 0.35)), T.R(1.9, 3.1) * (1.15 - 0.35 * t), 0.12 - 0.05 * t, { wood: DEAD, pull: sag(0.12), forks: [1, 2] }))
  drape(T, paths, { moss: MOSS, drop: [0.8, 1.9], share: 0.85 })
  return T.finish()
}

/** One great arm held out over the water, its moss nearly touching it. */
export function gallows(seed) {
  const T = new Tree(seed), a = T.R(0, 6.28)
  const trunk = [V(0, -0.4, 0), V(0, 0.45, 0), ...T.crook(V(0, 0.45, 0), toward(a + Math.PI, 7), 7.2, 4, 0.2, (d) => { d.y = Math.max(d.y, 0.95) }).slice(1)]
  T.wood(trunk, [0.85, 0.5, 0.38, 0.33, 0.27, 0.14], { ...DEAD, sides: 10, lobes: [5, 0.18], twist: 0.2, shade: deadShade, roots: rootCrown(T, 5, 0.5) })
  T.axis = axisOf(trunk)
  const seat = along(trunk, 0.72), arm = T.crook(seat, toward(a, 0.3), 5.4, 5, 0.55, (d) => { d.y *= 0.5 })
  T.wood(arm, [0.24, 0.19, 0.16, 0.12, 0.09, 0.04], { ...DEAD, sides: 5, shade: () => 0.85 })
  const twigs = [0.45, 0.7, 0.92].flatMap((t, i) => bare(T, along(arm, t), toward(a + (i % 2 ? 0.9 : -0.9), 0.5), T.R(1, 1.7), 0.07, { wood: DEAD, depth: i === 1 ? 1 : 0, forks: [1, 1], stretches: 3 }))
  const crown = [0.86, 0.97, 1].flatMap((t, i) => bare(T, along(trunk, t), toward(a + 2 + i * 1.6, T.R(0.4, 1.1)), T.R(1.3, 2.2), 0.09, { wood: DEAD, forks: [1, 2], stretches: 3 }))
  drape(T, [{ points: arm, depth: 1 }], { moss: MOSS, drop: [2.6, 3.2], share: 1, tails: 1, span: [0.12, 0.98], width: [0.2, 0.3] })
  drape(T, [...twigs, ...crown], { moss: MOSS, drop: [0.8, 1.6], share: 0.8 })
  return T.finish()
}

/** A trunk bowed right over like a crone, moss for hair. */
export function hag(seed) {
  const T = new Tree(seed), a = T.R(0, 6.28), o = toward(a), s = V(-o.z, 0, o.x)
  const at = (x, y, z = 0) => V(0, y, 0).addScaledVector(o, x).addScaledVector(s, z + T.R(-0.12, 0.12))
  const trunk = [at(0, -0.4), at(0.05, 0.5), at(-0.35, 1.7), at(-0.5, 3.1), at(0.1, 4.5), at(1.3, 5.2), at(2.5, 4.9), at(3.2, 4.1)]
  T.wood(trunk, [0.8, 0.5, 0.4, 0.37, 0.33, 0.25, 0.16, 0.05], { ...DEAD, sides: 10, lobes: [5, 0.2], twist: 0.5, shade: deadShade, roots: rootCrown(T, 5, 0.48) })
  T.axis = () => o.clone().multiplyScalar(1.4)
  const paths = [0.6, 0.68, 0.76, 0.84, 0.9, 0.96].flatMap((t, i) => bare(T, along(trunk, t), s.clone().multiplyScalar(i % 2 ? 1 : -1).addScaledVector(o, T.R(-0.1, 0.8)).setY(T.R(0, 0.5)), T.R(1.1, 2), 0.09, { wood: DEAD, forks: [1, 2], stretches: 3, pull: sag(0.18) }))
  for (const x of [-0.16, 0.16]) T.curtain([0.6, 0.7, 0.8, 0.9, 0.99].map((t) => along(trunk, t).addScaledVector(s, x)), (t) => 1.6 + 1.1 * Math.sin(3 * t) + (x > 0 ? 0.3 : 0), { ...MOSS, floor: 0.7, step: 0.42 })
  drape(T, paths, { moss: MOSS, drop: [1, 2.1], share: 0.8 })
  // One long finger reaching the other way, so it does not read as a hook on a pole.
  bare(T, along(trunk, 0.44), o.clone().multiplyScalar(-1).setY(0.7), 2.3, 0.1, { wood: DEAD, forks: [2, 2] })
  return T.finish()
}

/** A drowned cypress: a fluted, flaring foot with knees round it, a snapped spire, and moss in clumps on short flat limbs. */
export function cypress(seed) {
  const T = new Tree(seed), H = 11
  const trunk = [0, 0.08, 0.2, 0.45, 0.72, 0.93, 1].map((t, i) => V(i > 2 ? T.R(-0.2, 0.2) : 0, -0.4 + (H + 0.4) * t, i > 2 ? T.R(-0.2, 0.2) : 0))
  T.wood(trunk, [1.35, 0.85, 0.5, 0.36, 0.27, 0.2, 0], { ...PALE, sides: 10, lobes: [5, 0.24], twist: 0.05, shade: deadShade, skirt: [1.6, 2.1] })
  T.axis = axisOf(trunk)
  for (let k = 0; k < 7; k++) { const p = toward(k * 0.9 + T.R(-0.25, 0.25)).multiplyScalar(T.R(1.5, 2.7)), h = T.R(0.45, 1.1), r = T.R(0.16, 0.26); T.wood([V(p.x, -0.3, p.z), V(p.x * 0.99, h, p.z * 0.99)], [r, 0], { ...PALE, sides: 4, shade: (t) => 0.6 + 0.3 * t, skirt: [1, r * 1.5] }) }
  for (const { t, azimuth } of seats(T, 12, [0.5, 0.97], 0.02)) {
    const long = (3.1 - 1.9 * t) * T.R(0.8, 1.2) + 0.5, [limb, ...rest] = bare(T, along(trunk, t), toward(azimuth, T.R(-0.05, 0.25)), long, 0.1, { wood: PALE, forks: [0, 1], stretches: 3, kink: 0.4 })
    for (const { points } of [limb, ...rest]) {
      if (T.rand() < 0.2) continue
      // A clump: strands of every length off one stretch of limb.
      for (let k = 0; k < 5; k++) T.tassel(along(points, T.R(0.45, 1)).add(V(T.R(-0.1, 0.1), 0.05, T.R(-0.1, 0.1))), T.R(0.6, 2.1), T.R(0.1, 0.19), MOSS)
    }
  }
  return T.finish()
}

/** Two trunks from one foot, and long thin limbs clutching at the sky: bare, or the same tree `mossy`, whose moss hangs in two halves an instance can hide (moss.js). */
export function claw(seed, { mossy = false } = {}) {
  const T = new Tree(seed), a = T.R(0, 6.28), paths = []
  for (const [turn, long, r] of [[0, 7, 0.34], [Math.PI + T.R(-0.5, 0.5), 5.4, 0.25]]) {
    const trunk = [V(0, -0.3, 0), ...T.crook(V(0, 0.2, 0), toward(a + turn, 2.4), long, 4, 0.38, (d) => { d.y = Math.max(0.6, d.y) })]
    T.wood(trunk, [r * 1.7, r * 1.15, r * 0.85, r * 0.65, r * 0.45, r * 0.2], { ...DEAD, twist: 0.5, shade: deadShade, ...(turn ? { sides: 6, lobes: [3, 0.15], skirt: [1, r * 1.7] } : { sides: 12, lobes: [6, 0.15], roots: rootCrown(T, 6, 0.4) }) })
    for (const { t, azimuth } of seats(T, long > 6 ? 7 : 5, [0.42, 1])) paths.push(...bare(T, along(trunk, t), toward(azimuth, T.R(0.3, 1.1)), T.R(2, 3.2) * (1.2 - 0.4 * t), 0.1, { wood: DEAD, depth: 1, forks: [2, 3], kink: 0.5, pull: (d) => { d.y += 0.1 } }))
  }
  if (mossy) drape(T, paths, { moss: MOSS, drop: [0.8, 2], share: 0.85 })
  return T.finish()
}

const mangroveCrown = (T, spots, y0, y1, r = [0.95, 1.4], points = 9, look = LEAF) => {
  const shade = crownShade(y0, y1)
  for (const p of spots) { const w = T.R(...r), out = p.clone().sub(T.axis(p)).setY(0); T.dome({ ...look, at: p, face: V(0, 1, 0).addScaledVector(out, 0.14), heading: out.lengthSq() > 0.01 ? out : undefined, r: [w, w * T.R(0.7, 0.9)], drop: T.R(0.35, 0.6), points, shade }) }
}

/** The classic: a slim trunk that never reaches the water, held up on a cage of arching roots that run on 4.5 m under the ground, past the bed of the deepest channel. */
export function stiltMangrove(seed) {
  const T = new Tree(seed)
  const trunk = T.crook(V(0, 2, 0), V(0.1, 1, 0), 3.6, 3, 0.28), wood = { ...ROOT, layer: LAYER.FLORA_MANGROVE_BARK }
  T.wood([V(0.13, 0.7, 0.06), V(0.04, 1.4, 0), ...trunk], [0, 0.17, 0.26, 0.24, 0.17, 0.08], { ...wood, sides: 6, shade: deadShade })
  // The taproot leaves the trunk near its point and carries on down.
  T.ribbon([V(0.04, 1.4, 0), V(0.13, 0.8, 0.06), V(0.08, 0.2, 0.14), V(0.2, -4.5, 0.2)], [0.11, 0.1, 0.09, 0], { ...wood, shade: (t) => 0.6 - 0.15 * t })
  T.axis = axisOf(trunk)
  for (let k = 0; k < 17; k++) {
    const root = stilt(T, V(0, T.R(1.9, 3.1), 0), k * 2.4 + T.R(-0.3, 0.3), T.R(1, 3.4), T.R(0.06, 0.11), { wood: ROOT, sink: 4.5 })
    if (T.rand() < 0.6) stilt(T, along(root, T.R(0.35, 0.6)), k * 2.4 + T.R(-1.3, 1.3), T.R(0.5, 1.3), 0.05, { wood: ROOT, stretches: 3, kink: 0.06, sink: 4.5 })
  }
  const tips = seats(T, 7, [0.45, 1]).map(({ t, azimuth }) => { const [{ points }] = bare(T, along(trunk, t), toward(azimuth, T.R(0.2, 0.8)), T.R(1.5, 2.5), 0.08, { wood: ROOT, depth: 0, stretches: 3, kink: 0.35 }); return points })
  mangroveCrown(T, tips.flatMap((p) => [along(p, 1), along(p, 0.7).add(V(T.R(-0.8, 0.8), 0.4, T.R(-0.8, 0.8))), along(p, 0.35).add(V(T.R(-0.5, 0.5), 0.7, T.R(-0.5, 0.5)))]), 3.6, 6.6, [0.8, 1.2], 8, { ...LEAF, tint: [0.7, 1.08, 0.45] })
  T.shadow(0.35)
  return T.finish()
}

/** A thicket broadside on: several stems lost in one tangle of crossing roots, 8 m wide, under a low unbroken lid of leaves. */
export function mangroveWall(seed) {
  const T = new Tree(seed), stems = [-3, -1.2, 0.7, 2.7].map((x) => V(x + T.R(-0.4, 0.4), T.R(2.1, 2.9), T.R(-0.6, 0.6))), tips = []
  T.axis = (p) => V(p.x * 0.8, p.y, 0)
  for (const [i, from] of stems.entries()) {
    const trunk = T.crook(from, V(T.R(-0.4, 0.4), 1, T.R(-0.3, 0.3)), T.R(1.7, 2.5), 2, 0.3); T.wood(trunk, [0.22, 0.17, 0.09], { ...ROOT, layer: LAYER.FLORA_MANGROVE_BARK, sides: 5, shade: deadShade })
    for (let k = 0; k < 11; k++) {
      const a = (k % 2 ? 0 : Math.PI) + T.R(-1.15, 1.15), root = stilt(T, V(from.x, from.y + T.R(-0.5, 0.7), from.z), a, T.R(0.8, 3), T.R(0.055, 0.12), { wood: { ...ROOT, tint: T.pick([[0.52, 0.44, 0.36], [0.4, 0.34, 0.28], [0.45, 0.42, 0.32]]) }, kink: 0.2 })
      if (T.rand() < 0.35) stilt(T, along(root, T.R(0.3, 0.6)), T.R(0, 6.28), T.R(0.5, 1.4), 0.05, { wood: ROOT, stretches: 3 })
    }
    for (let k = 0; k < 4; k++) { const [{ points }] = bare(T, along(trunk, T.R(0.5, 1)), toward(k * 1.6 + i + T.R(-0.3, 0.3), 0.4), T.R(1.1, 1.8), 0.07, { wood: ROOT, depth: 0, stretches: 2 }); tips.push(along(points, 1)); if (k % 2) tips.push(along(points, 0.4).add(V(T.R(-0.8, 0.8), 0.5, T.R(-0.5, 0.5)))) }
  }
  // Roots that never reach the ground, laced from stem to stem.
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) {
    const a = stems[i], b = stems[i + 1], y = T.R(0.7, 2.6), pts = [0, 0.25, 0.5, 0.75, 1].map((t) => a.clone().lerp(b, t).setY(y + T.R(-0.35, 0.35) - Math.sin(Math.PI * t) * 0.3).add(V(0, 0, T.R(-0.7, 0.7))))
    T.ribbon(pts, [0.07, 0.06, 0.06, 0.06, 0.07], ROOT)
  }
  mangroveCrown(T, tips, 3.2, 5.6, [1.1, 1.55], 8)
  return T.finish()
}

/** A dead mangrove: only the tangle is left, propping up broken limbs and rags of moss. */
export function deadTangle(seed) {
  const T = new Tree(seed), knot = V(0, 2.5, 0), wood = { ...ROOT, tint: [0.47, 0.42, 0.37] }
  T.wood([V(0, 1.9, 0), knot, ...T.crook(knot, V(0.5, 1, 0.1), 2.6, 2, 0.5).slice(1)], [0.2, 0.32, 0.2, 0.05], { ...DEAD, sides: 6, lobes: [3, 0.2], shade: deadShade })
  const roots = []
  for (let k = 0; k < 24; k++) roots.push(stilt(T, V(0, T.R(1.8, 3), 0), k * 2.4 + T.R(-0.4, 0.4), T.R(1, 3.9), T.R(0.055, 0.13), { wood, kink: 0.22, arch: T.R(0.1, 0.6) }))
  for (let k = 0; k < 10; k++) stilt(T, along(T.pick(roots), T.R(0.25, 0.6)), T.R(0, 6.28), T.R(0.6, 1.8), 0.05, { wood, stretches: 3, kink: 0.25 })
  const limbs = seats(T, 6, [0, 1]).flatMap(({ azimuth }) => bare(T, knot.clone().setY(T.R(2.6, 4)), toward(azimuth, T.R(0.4, 1.3)), T.R(1.5, 2.6), 0.09, { wood, forks: [1, 2] }))
  drape(T, [...limbs, ...roots.filter((_, i) => i % 4 === 0).map((points) => ({ points, depth: 0 }))], { moss: MOSS, drop: [0.5, 1.3], share: 0.55, tails: 0.45, span: [0.1, 0.6] })
  return T.finish()
}

/** A mangrove caught mid-stride: a few huge jointed legs high enough to walk under, thin roots trailing between them, a wide flat crown. */
export function walker(seed) {
  const T = new Tree(seed), hip = V(0, 4.6, 0), a0 = T.R(0, 6.28)
  const trunk = [V(0, 4, 0), hip, ...T.crook(hip, V(0.15, 1, 0), 2.6, 2, 0.3).slice(1)]
  T.wood(trunk, [0.18, 0.46, 0.3, 0.14], { ...ROOT, layer: LAYER.FLORA_MANGROVE_BARK, sides: 7, lobes: [3, 0.15], shade: deadShade })
  T.axis = axisOf(trunk)
  for (let k = 0; k < 6; k++) {
    const a = a0 + (k * Math.PI) / 3 + T.R(-0.25, 0.25), o = toward(a), r = T.R(2.6, 3.8), knee = T.R(0.42, 0.6), high = T.R(4.2, 5.2)
    const leg = [V(0, 4.5, 0), o.clone().multiplyScalar(r * knee * 0.6).setY(high * 0.98), o.clone().multiplyScalar(r * knee * 1.25).setY(high * 0.74), o.clone().multiplyScalar(r * 0.86).setY(1.7), o.clone().multiplyScalar(r).setY(-0.3), o.clone().multiplyScalar(r * 1.04).setY(-1.3), o.clone().multiplyScalar(r * 1.06).setY(-2)]
    T.wood(leg, [0.24, 0.2, 0.21, 0.13, 0.16, 0.19, 0], { ...ROOT, sides: 5, shade: (t) => 0.95 - 0.25 * t })
    for (let j = 0; j < 2; j++) stilt(T, along(leg.slice(0, 5), T.R(0.3, 0.75)), a + T.R(-1.4, 1.4), T.R(0.5, 1.5), T.R(0.045, 0.07), { wood: ROOT, stretches: 4, arch: 0.05 })
    if (k % 2) T.tassel(along(leg.slice(0, 5), 0.35), T.R(1, 1.9), 0.2, MOSS)
  }
  const tips = seats(T, 8, [0.6, 1]).map(({ t, azimuth }) => bare(T, along(trunk, t), toward(azimuth, T.R(0.15, 0.5)), T.R(2, 3.1), 0.09, { wood: ROOT, depth: 0, stretches: 3, kink: 0.3 })[0].points)
  mangroveCrown(T, tips.flatMap((p) => [along(p, 1), along(p, 0.55).add(V(0, 0.4, 0))]), 5.8, 8.4, [1, 1.5])
  return T.finish()
}
