import { LAYER } from '../../textures.js'
import { V, UP, along, toward } from './kit.js'

// Parts more than one ragged tree shares: bare branching limbs, limb seats round a trunk, root crowns, stilt roots, a crown's shade.

/** The bleached, dark-seamed bark of the junipers and the oaks. */
export const BLEACHED = { layer: LAYER.FLORA_MANGROVE_BARK, tint: [0.76, 0.69, 0.6] }

/** `n` seats up a trunk `[y0, y1]` (shares of it), each on the emptiest side of those before it: `{ t, azimuth }`. */
export function seats(tree, n, [t0, t1], crowd = 0.05) {
  const placed = []
  for (let i = 0; i < n; i++) {
    const t = t0 + (t1 - t0) * (n > 1 ? i / (n - 1) : 0.5) + tree.R(-0.02, 0.02)
    let best = 1e9, azimuth = 0
    for (let k = 0; k < 14; k++) {
      const a = tree.R(0, Math.PI * 2); let s = tree.rand() * 0.25
      for (const q of placed) { const d = Math.abs(Math.atan2(Math.sin(a - q.azimuth), Math.cos(a - q.azimuth))); s += Math.exp(-d * d / 0.7 - (t - q.t) ** 2 / crowd) }
      if (s < best) { best = s; azimuth = a }
    }
    placed.push({ t: Math.min(1, t), azimuth })
  }
  return placed
}

/** One bare crooked limb and its forks, `depth` deep, as ribbons, a forked one `tip` of its butt's width at its end. Returns every path, `{ points, depth, half }`, the limb itself first. */
export function bare(tree, from, dir, length, half, { depth = 1, forks = [2, 3], kink = 0.55, spread = [0.6, 1.15], shrink = [0.45, 0.65], pull, wood, stretches = 4, least = 0.022, tip = 0.4 }) {
  const points = tree.crook(from, dir, length, stretches, kink, pull), out = [{ points, depth, half }]
  tree.limb(points, half, depth ? half * tip : 0, wood)
  if (depth) {
    const n = Math.round(tree.R(...forks))
    for (let k = 0; k < n; k++) {
      const t = 0.35 + (0.62 * (k + tree.R(0.2, 0.8))) / n, at = along(points, t), run = along(points, Math.min(1, t + 0.05)).sub(along(points, t - 0.05)).normalize()
      const side = V(tree.R(-1, 1), tree.R(-0.4, 0.8), tree.R(-1, 1)).cross(run).normalize()
      out.push(...bare(tree, at, run.applyAxisAngle(side, tree.R(...spread)), length * tree.R(...shrink), Math.max(least, half * (0.72 - 0.3 * t)), { depth: depth - 1, forks, kink, spread, shrink, pull, wood, stretches: Math.max(2, stretches - 1), least, tip }))
    }
  }
  return out
}

/**
 * The roots a trunk of radius `r` flares into, for `Tree.wood`'s `roots`: `n` ridges that widen to the ground and run on `deep` metres under it, so none shows its end on a slope.
 * `rings` are the foot's own, lowest first, `w` how far each ring follows its roots' own turns and reaches; `tree` lends its random numbers.
 */
export function rootCrown(tree, n, r, { turn = tree.R(0, Math.PI * 2), deep = Math.max(1.4, 3 * r), rings = [
  { y: -deep, r: 2.9 * r, depth: 0.44, w: 1.15 }, { y: 0, r: 2.05 * r, depth: 0.4, w: 1 }, { y: 0.3, r: 1.48 * r, depth: 0.32, w: 0.75 }, { y: 0.9, r: 1.1 * r, depth: 0.2, w: 0.25 }] } = {}) {
  const each = Array.from({ length: n }, () => ({ turn: (tree.R(-0.2, 0.2) / n) * Math.PI * 2, bend: tree.R(-0.14, 0.14), reach: tree.R(0.65, 1.35), high: tree.R(0.6, 1.4) }))
  const angle = (e, w) => e.turn * w + e.bend * w * w
  // Point k of a ring: its `side`, its own turn, and its `wave`, how far out it stands. Even ones ride a root, odd ones the hollow midway between two; a third of the way along is one of a `round` ring's extra two, set to curve the root's tip and the hollow's bottom.
  const at = (k, ring) => {
    if (!Number.isInteger(k)) {
      const ends = [at(Math.floor(k), ring), at(Math.ceil(k), ring)], [root, hollow] = Math.floor(k) % 2 ? ends.reverse() : ends, mix = (key, t) => root[key] + (hollow[key] - root[key]) * t
      const [across, down] = Math.abs(k - root.side) < 0.5 ? [0.23, 0.2] : [0.65, 0.93]
      return { side: mix('side', across), turn: mix('turn', across), wave: mix('wave', down) }
    }
    const { w } = ring, e = each[(k >> 1) % n]
    return k % 2 ? { side: k, turn: (angle(e, w) + angle(each[((k >> 1) + 1) % n], w)) / 2, wave: -1 } : { side: k, turn: angle(e, w), wave: Math.min(1, w) * e.reach + Math.max(0, 1 - w) * e.high }
  }
  return { turn, rings, each, at }
}

/** A stilt root from `from` out along `azimuth` to the ground `reach` away, crooked, its foot buried. With `sink` its last stretch runs on to a point as deep as that, for deep water beside a shore. */
export function stilt(tree, from, azimuth, reach, half, { wood, kink = 0.16, arch = 0.25, stretches = 5, foot = -0.3, sink }) {
  const out = toward(azimuth), side = V(-out.z, 0, out.x), points = []
  for (let i = 0; i <= stretches; i++) {
    const t = i / stretches, loose = i && i < stretches ? kink * reach : 0
    points.push(V(from.x, from.y + (foot - from.y) * Math.pow(t, 1.9) + Math.sin(Math.PI * t) * arch * reach * 0.5 + tree.R(-0.5, 0.5) * loose * 0.6, from.z)
      .addScaledVector(out, reach * Math.pow(t, 0.75) + tree.R(-0.5, 0.5) * loose).addScaledVector(side, tree.R(-1, 1) * loose))
  }
  if (sink) { // Straight on through the ground, held steep enough that the roots do not sprawl.
    const [knee, end] = points.slice(-2), run = end.clone().sub(knee), deep = knee.y + sink, k = Math.min(deep / Math.max(-run.y, 0.01), 0.35 * deep / Math.hypot(run.x, run.z))
    end.set(knee.x + run.x * k, -sink, knee.z + run.z * k)
  }
  tree.ribbon(points, points.map((_, i) => (sink && i === stretches ? 0 : half * (1 - 0.35 * (i / stretches)))), wood)
  return points
}

/** Leaves darker low in the crown and at a clump's heart, lighter high and at its hem. */
export const crownShade = (y0, y1, [low, high] = [0.42, 0.8], hem = 0.24) => (t, edge, p) => (low + (high - low) * Math.min(1, Math.max(0, (p.y - y0) / (y1 - y0)))) * (0.82 + 0.18 * t) + hem * edge

/** Moss off a set of bare paths: a curtain under each long flat stretch, and tails at the ends. Each piece joins whichever half of the moss (moss.js) has fewer triangles, so both halves reach all over the tree. */
export function drape(tree, paths, { moss, drop = [0.8, 1.8], share = 0.7, tails = 0.6, width = [0.09, 0.17], span = [0.18, 0.95], floor = 0.5 }) {
  const halves = [0, 0], hang = (piece) => { const k = halves[0] <= halves[1] ? 0 : 1, from = tree.index.length; tree.mossHalf = k + 1; piece(); halves[k] += tree.index.length - from }
  for (const { points, depth } of paths) {
    const a = along(points, span[0]), b = along(points, span[1]), flat = Math.hypot(b.x - a.x, b.z - a.z)
    if (flat > 0.7 && tree.rand() < share) {
      const line = [0, 0.33, 0.67, 1].map((t) => along(points, span[0] + (span[1] - span[0]) * t)), most = tree.R(...drop), peak = tree.R(0.3, 0.7)
      hang(() => tree.curtain(line, (t) => most * (0.55 + 0.45 * Math.cos((t - peak) * 3)), { ...moss, floor }))
    }
    if (tree.rand() < tails) {
      const at = along(points, tree.R(0.75, 1)), long = Math.min(tree.R(...drop) * (depth ? 0.9 : 0.75), at.y - floor)
      if (long > 0.4) hang(() => tree.tassel(at, long, tree.R(...width), moss))
    }
  }
}

/** The trunk's own line as the axis its leaves are lit away from. */
export const axisOf = (points) => { const top = points[points.length - 1].y; return (p) => along(points, Math.max(0, p.y) / top) }
export { UP }
