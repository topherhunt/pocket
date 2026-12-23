import { LAYER } from '../../textures.js'
import { buildFoliageV8, buildTrunkV8, treeV8Species } from '../tree-v8.js'
import { Tree, V, along, toward } from './kit.js'
import { BLEACHED, axisOf, crownShade, rootCrown, seats } from './parts.js'

// The forest: Aurora's two pines, bough for bough (aurora-game design/55-ragged-trees.md), and a broadleaf by the same rules.

const NEEDLES = { layer: LAYER.MAT_PINE }
const PINE_WOOD = { layer: LAYER.BARK_PINE, tint: [0.78, 0.76, 0.76] }

/** A tree on tree-v8.js's pine trunk line, with a root crown of its own: `{ T, params, frame, at(t) }`. */
function onPineTrunk(seed, o) {
  const T = new Tree(seed, o), params = treeV8Species('pine'), { geometry, frame } = buildTrunkV8(params), r = params.trunkRadius * params.height
  geometry.dispose()
  const up = [0, 0.12, 0.35, 0.65, 1]
  T.wood(up.map((f) => frame.at(f)), up.map((f) => r * (1 - f)), { ...PINE_WOOD, sides: 10, lobes: [5, 0.1], tile: params.height / params.barkRepeat, roots: rootCrown(new Tree(seed + 100), 5, r * 0.95) })
  T.axis = (p) => frame.at(Math.min(1, Math.max(0, p.y / frame.height)))
  return { T, params, frame }
}

/** The ragged pine (`{ coarse }` for its LOD1, as scotsPine's): tree-v8.js's boughs in their own seats, each one a connected sheet with a mildly ragged hem, and a closed tip. */
export function raggedPine(seed, o) {
  const { T, params, frame } = onPineTrunk(seed, o), cur = buildFoliageV8(params, frame), at0 = cur.attributes.position, R = (a, b) => T.R(a, b), P = (i) => V().fromBufferAttribute(at0, i), Y = V(0, 1, 0)
  // One bough's ten vertices are its spine of four, butt to tip, then each side's hem of three.
  const BOUGH = 10, N = at0.count / BOUGH
  if (!Number.isInteger(N)) throw new Error(`ragged pine: tree-v8.js's boughs no longer have ${BOUGH} vertices each`)
  for (let b = 0; b < N - 3; b++) {
    const v = b * BOUGH, whorl = Math.floor(b / 3), low = whorl === 0, top = whorl > 8
    const S = [0, 1, 2, 3].map((j) => P(v + j)), H = [[4, 5, 6], [7, 8, 9]].map((a) => a.map((j) => P(v + j)))
    // Each bough its own length, turn, roll and pitch, so whorls stop reading as rings.
    const butt = S[0].clone(), ax = S[3].clone().sub(butt).setY(0).normalize(), cross = ax.clone().cross(Y).normalize()
    const len = top ? R(0.95, 1.1) : R(0.84, 1.16), wide = R(0.86, 1.06), yaw = R(-0.2, 0.2), roll = R(-0.22, 0.22), pitch = top ? 0 : R(-0.08, 0.16), y = low || top ? 0 : R(-0.16, 0.16)
    const seat = (p) => { p.sub(butt); if (!top) p.y *= 0.86; const c = p.dot(cross); p.addScaledVector(cross, c * (wide - 1)).multiplyScalar(len).applyAxisAngle(ax, roll).applyAxisAngle(cross, pitch).applyAxisAngle(Y, yaw).add(butt); p.y = Math.max(p.y + y, 2.2); return p }
    S.forEach(seat); H.flat().forEach(seat)
    const rows = H.map((h) => [S[0], ...h, S[3]]), at = [0, 0.24, 0.55, 0.83, 1]
    const hem = (side, u) => { const h = rows[side > 0 ? 0 : 1]; let j = 0; while (j < 3 && u > at[j + 1]) j++; return h[j].clone().lerp(h[j + 1], (u - at[j]) / (at[j + 1] - at[j])) }
    // A coarse bough misses the dark notches, so it is toned down to the full one's brightness.
    const s = [0, 1, 2, 3].map((j) => cur.attributes.color.getX(v + j)), L = S[0].distanceTo(S[3])
    T.bough({ ...NEEDLES, spine: S, hem, teeth: Math.round(Math.min(5, Math.max(2, L * 1.25))), cut: [0.08, 0.3], split: [0.42, 0.62], splitChance: 0.2, reach: [1.02, 1.2], ripple: 0.16, tone: R(0.86, 1.1) * (T.coarse ? 0.87 : 1), sky: 0.5, outward: 0.2,
      shade: (u, e) => { const k = Math.min(2.999, u * 3), j = Math.floor(k), a = s[j] + (s[j + 1] - s[j]) * (k - j); return (0.25 + 0.75 * u) * (a + (1 - a) * e * 0.9) } })
  }
  cur.dispose()
  pineCap(T, frame.at(1))
  return T.finish()
}

// The tip: one closed cone with a toothed hem, in place of the top three boughs, which meet only at their butts and stick out as hooks.
function pineCap(T, tip) {
  const R = (a, b) => T.R(a, b), SIDES = 6, du = T.rand(), dv = T.rand(), base = T.part.length
  const add = (a, r, y, shade, turn = a) => {
    const slant = Math.hypot(r, 11.2 - y), t = turn * 0.45
    return T.vertex(V(tip.x + Math.cos(a) * r, y, tip.z + Math.sin(a) * r), V(Math.cos(a) * 0.75, 0.85, Math.sin(a) * 0.75).normalize(), du + slant * Math.cos(t), dv + slant * Math.sin(t), shade, NEEDLES.layer, [1, 1, 1], 2) - base
  }
  // Column k = SIDES repeats column 0 in place, so the texture can wrap.
  const col = Array.from({ length: SIDES }, (_, k) => ({ a: (k + R(-0.15, 0.15)) / SIDES * Math.PI * 2, r: R(0.17, 0.22), y: R(10.66, 10.78), hr: R(0.33, 0.38), hy: R(10.22, 10.32), tr: R(0.43, 0.54), ty: R(9.98, 10.14), lean: R(0.35, 0.65) }))
  const top = add(0, 0, 11.2, 1), ring = [], notch = []
  for (let k = 0; k <= SIDES; k++) { const c = col[k % SIDES], turn = c.a + (k === SIDES ? Math.PI * 2 : 0); ring.push(add(c.a, c.r, c.y, 0.85, turn)); notch.push(add(c.a, c.hr, c.hy, 0.8, turn)) }
  for (let k = 0; k < SIDES; k++) {
    const c = col[k], next = col[(k + 1) % SIDES].a + (k === SIDES - 1 ? Math.PI * 2 : 0), tooth = add(c.a + (next - c.a) * c.lean, c.tr, c.ty, 1)
    const body = T.coarse ? [top, notch[k + 1], notch[k]] : [top, ring[k + 1], ring[k], ring[k], ring[k + 1], notch[k + 1], ring[k], notch[k + 1], notch[k]]
    for (const i of [...body, notch[k], notch[k + 1], tooth]) T.index.push(base + i)
  }
}

// `rise`, `sag` and `lift` bend a limb; `wide` is a pad's half width as [base, per metre of limb, most]; `bare` is the share of a limb left without needles; `dome` drops a pad's edges. `turn` spins the crown round its trunk, radians.
const C = { turn: -Math.PI * 0.75, limbs: 36, yLow: 3.2, yHigh: 10.1, crowd: 0.92, R: 3.1, taper: 0.7, skirt: 0.85, runt: 0.15, rise: [-0.05, 0.5], sag: 0.16, lift: 0.1, wide: [0.36, 0.34, 1.35], roll: 0.5, dome: [0, 0.42], bare: 0.18, butt: 0.1, dark: 0.32, light: 0.38, teeth: 1.7, cut: [0.1, 0.34], split: 0.25 }

/** The Scots pine: grown limb by limb, each limb taking the emptiest side of the trunk and carrying one broad ragged pad, with bare wood showing inside. */
export function scotsPine(seed, o) {
  const { T, frame } = onPineTrunk(seed, o), H = frame.height, { rand } = T, Y = V(0, 1, 0), R = (a, b) => T.R(a, b)
  const axis = (y) => frame.at(Math.min(1, Math.max(0, y / H)))
  const envelope = (y) => C.R * Math.pow(Math.max(0, (H + 0.3 - y) / (H - C.yLow)), C.taper) * (y < C.yLow + 0.6 ? C.skirt : 1)
  const placed = [], pads = []
  for (let i = 0; i < C.limbs; i++) {
    const h = i / (C.limbs - 1), y = C.yLow + (C.yHigh - C.yLow) * Math.pow(h, C.crowd) + R(-0.15, 0.15), base = axis(y)
    const len = envelope(y) * (rand() < C.runt ? R(0.65, 0.8) : R(0.88, 1.12)), rise = C.rise[0] + (C.rise[1] - C.rise[0]) * h + R(-0.1, 0.1)
    // The emptiest side of the trunk at this height gets the limb.
    let az = 0, best = 1e9
    for (let k = 0; k < 14; k++) {
      const a = C.turn + R(0, Math.PI * 2); let s = rand() * 0.25
      for (const q of placed) { const d = Math.abs(Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a))); s += Math.exp(-d * d / 0.7 - (y - q.y) ** 2 / 1.1) }
      if (s < best) { best = s; az = a }
    }
    placed.push({ a: az, y })
    const dir = V(Math.cos(az), 0, Math.sin(az)), side = V(-dir.z, 0, dir.x), kink = R(-0.12, 0.12)
    const at = (t) => base.clone().addScaledVector(dir, len * t).addScaledVector(side, len * kink * Math.sin(t * 2.6)).addScaledVector(Y, len * (rise * t - C.sag * t * t + C.lift * t * t * t))
    pads.push({ at, len, side, half: Math.min(C.wide[2], C.wide[0] + len * C.wide[1]) * R(0.9, 1.12), roll: R(-C.roll, C.roll), dome: R(...C.dome), bare: len > 1.4 ? C.bare + R(-0.04, 0.08) : 0.04 })
  }
  for (const p of pads) {
    const U = (u) => p.bare + (1 - p.bare) * u
    const spine = [0, 0.32, 0.68, 1].map((u) => p.at(U(u)).addScaledVector(Y, 0.16 * Math.sin(Math.PI * u) * p.len * 0.5))
    const hem = (s, u) => { const w = p.half * Math.pow(Math.sin(Math.PI * Math.min(1, C.butt + (0.94 - C.butt) * Math.pow(u, 0.85))), 0.7); const q = p.at(U(u)).addScaledVector(p.side, s * w * Math.cos(p.roll)).addScaledVector(Y, s * w * Math.sin(p.roll) - w * p.dome); if (u >= 1) return spine[3].clone(); q.y = Math.max(q.y, 2.2); return q }
    T.bough({ ...NEEDLES, spine, hem, teeth: Math.round(Math.min(5, Math.max(2, p.len * C.teeth))), cut: C.cut, split: [0.45, 0.68], splitChance: C.split, reach: [1.0, 1.18], ripple: 0.17, tone: R(0.88, 1.12), sky: 0.4, outward: 0.35,
      shade: (u, e, q) => {
        let above = 0; for (const o of pads) if (o !== p) { const c = o.at(0.6), dy = c.y - q.y; if (dy > 0.3 && dy < 2 && Math.hypot(c.x - q.x, c.z - q.z) < o.half) above++ }
        return (C.dark + C.light * u + 0.4 * e * (0.4 + 0.6 * u)) * (1 - 0.11 * Math.min(3, above))
      } })
    // The limb under the pad, bare from the trunk to a third of the way in.
    if (p.len > 1.2) { const w = 0.035 + p.len * 0.017, end = p.bare + 0.3; T.ribbon([0, ...(T.coarse ? [] : [end * 0.6]), end].map(p.at), [w * 0.7, ...(T.coarse ? [] : [w * 0.65]), 0], { ...PINE_WOOD, shade: (t) => 0.3 + 0.1 * t }) }
  }
  // The leader: one small tuft closing the top.
  for (let k = 0; k < 4; k++) {
    const a = C.turn + k * 1.7 + 0.4, d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x), b = axis(10.2 + k * 0.17), l = 0.8 - k * 0.12, r = 0.35 + k * 0.4
    const at = (t) => b.clone().addScaledVector(d, l * t).addScaledVector(Y, l * r * t)
    T.bough({ ...NEEDLES, spine: [at(0), at(0.5), at(1)], hem: (q, u) => at(u).addScaledVector(s, q * 0.36 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.86 * u))).addScaledVector(Y, -0.1), teeth: 2, cut: [0.1, 0.3], split: [0.4, 0.5], splitChance: 0, reach: [1, 1.2], ripple: 0.15, sky: 0.4, outward: 0.3, shade: (u, e) => 0.45 + 0.25 * u + 0.35 * e })
  }
  return T.finish()
}

/** An oak: heavy crooked limbs, and ragged domes of leaf heaped at their ends with sky between the heaps. `tint` colours its leaves. */
export function oak(seed, tint = [1.25, 1.25, 1.05]) {
  const T = new Tree(seed), wood = BLEACHED
  const trunk = [V(0, -0.4, 0), V(0, 0.5, 0), ...T.crook(V(0, 0.5, 0), V(0.1, 1, 0), 5.4, 3, 0.25).slice(1)]
  T.wood(trunk, [0.72, 0.46, 0.38, 0.3, 0.05], { ...wood, sides: 10, lobes: [5, 0.12], shade: (t) => 0.75 + 0.2 * t, roots: rootCrown(T, 5, 0.44) }); T.axis = axisOf(trunk)
  const shade = crownShade(3, 9, [0.4, 0.84])
  for (const { t, azimuth } of seats(T, 9, [0.42, 1], 0.04)) {
    const long = (4.2 - 1.3 * t) * T.R(0.85, 1.15), limb = T.crook(along(trunk, t), toward(azimuth, 0.35 + 0.9 * t), long, 3, 0.4)
    T.limb(limb, 0.17 - 0.05 * t, 0, wood)
    const out = limb[3].clone().sub(limb[0]).setY(0).normalize()
    // The first dome hangs right over the limb's own tip, so no limb ends in the open.
    for (const [u, r] of [[1, T.R(1.4, 1.85)], [0.62, T.R(1.15, 1.5)], [0.88, T.R(1.1, 1.4)]]) {
      const off = V(T.R(-0.95, 0.95), u === 1 ? 0 : T.R(0.5, 1.2), T.R(-0.95, 0.95)), p = along(limb, u).add(u === 1 ? V(0, 0.25, 0) : off)
      T.dome({ layer: LAYER.MAT_OAK, tint, at: p, face: V(0, 1, 0).addScaledVector(out, u === 1 ? 0.3 : 0.2), heading: out, r: [r, r * T.R(0.8, 0.95)], drop: T.R(0.45, 0.75), points: 9, shade })
    }
  }
  return T.finish()
}
