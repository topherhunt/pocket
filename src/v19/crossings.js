// What is built over v19's ground: fallen logs, plank walks (on legs where they run low over water), sagging rope bridges, and ladders up the walls, each made of stretched boxes and logs. The viewer draws them all (view.js); src/content/crossings.js draws the near ones and cards of the rest.
import THREE from '../three-instance.js'

const ARCH = { rise: [0.035, 0.17], steep: 0.46 } // how high a boardwalk's middle rises, per metre of its length, and the steepest any length of it climbs (m a metre)
const Z = new THREE.Vector3(0, 0, 1), V = (x, y, z) => new THREE.Vector3(x, y, z)
const rnd = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) }

/** The crossings of a pack's `built` whose middle `own(x, z)` holds, each with the `seed` its pieces are knocked about by. Tunnels and arches are the ground's own. */
export function crossingsOf(built, own) {
  const ours = built.filter((k) => own((k.ax + k.bx) / 2, (k.az + k.bz) / 2)), spans = ours.filter((k) => k.kind !== 'ladder' && k.kind !== 'tunnel' && k.kind !== 'arch')
  return [...spans, ...ours.filter((k) => k.kind === 'ladder' && k.feet)].map((k, seed) => ({ ...k, seed }))
}

/** The two unit shapes the pieces are stretched from, by a piece's `shape`: their length along z. */
export function crossingShapes() {
  const box = new THREE.BoxGeometry(1, 1, 1), log = new THREE.CylinderGeometry(0.5, 0.43, 1, 9).rotateX(Math.PI / 2)
  for (const g of [box, log]) g.setAttribute('leaf', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1))
  return { box, log }
}

export const woodOf = (tone) => new THREE.Color(0.55 * tone, 0.4 * tone, 0.25 * tone)

const jointsOf = (len) => (len > 6 ? Math.ceil(len / 4.2) : 1)
/** How far a plank walk's middle stands above the straight line between its ends, in metres. */
export function domeOf(br) {
  const len = Math.hypot(br.bx - br.ax, br.by - br.ay, br.bz - br.az), segs = jointsOf(len), v = rnd(br.ax + br.bz, 220)
  return segs > 2 ? len * Math.min(THREE.MathUtils.lerp(...ARCH.rise, v * v), Math.max(0, ARCH.steep - Math.abs(br.by - br.ay) / len) / (segs * Math.sin(Math.PI / segs))) : 0
}

/** The pieces of one of `crossingsOf`'s: `{ shape, m, tone }`, shape 0 a box and 1 a log. */
export function piecesOf(k) {
  const parts = [], m = new THREE.Matrix4(), qt = new THREE.Quaternion()
  // A unit shape stretched from p to q (its z axis along the span), w wide and h tall.
  const span = (shape, p, q, w, h, tone) => parts.push({ shape, m: m.compose(p.clone().add(q).multiplyScalar(0.5), qt.setFromUnitVectors(Z, q.clone().sub(p).normalize()), V(w, h, p.distanceTo(q))).clone(), tone })
  if (k.kind === 'ladder') layLadder(k, span)
  else laySpan(k, span)
  return parts
}

function laySpan(br, span) {
  const a = V(br.ax, br.ay, br.az), b = V(br.bx, br.by, br.bz), len = a.distanceTo(b), along = b.clone().sub(a).normalize(), side = V(b.z - a.z, 0, a.x - b.x).normalize(), w = br.w, bi = br.seed
  if (br.kind === 'log') {
    // The trunk lies past both banks with its top at the deck, and its middle line clear of the water; a root plate at the thick end, a few broken limbs.
    const lie = (y) => Math.max(y - w / 2 + 0.08, br.water + 0.08), p = a.clone().addScaledVector(along, -1.6).setY(lie(a.y)), q = b.clone().addScaledVector(along, 1.3).setY(lie(b.y))
    span(1, q, p, w, w, 0.8)
    span(1, p.clone().addScaledVector(along, -0.5), p.clone().addScaledVector(along, 0.15), w * 1.9, w * 1.9, 0.6)
    for (let i = 0; i < 4; i++) {
      const t = 0.15 + 0.7 * rnd(bi, i), ang = (rnd(bi, i + 9) - 0.5) * 2.4, from = p.clone().lerp(q, t), out = side.clone().multiplyScalar(Math.sin(ang) * (i & 1 ? 1 : -1)).add(V(0, -0.15 + 0.5 * Math.abs(Math.cos(ang)), 0)).addScaledVector(along, 0.5).normalize()
      span(1, from, from.clone().addScaledVector(out, w * (0.9 + 1.2 * rnd(bi, i + 20))), 0.2 * w, 0.2 * w, 0.65)
    }
    return
  }
  if (br.kind === 'plank') {
    // Past 6 m a walk is jointed: lengths of about 4 m meet on a pair of posts, each joint knocked out of line, to alternate sides. One of three lengths or more is a dome, from nearly flat to steeply arched, no length of it steeper than ARCH.steep. Over water every post is a leg driven into the bed.
    const segs = jointsOf(len), J = [], dome = domeOf(br)
    for (let k = 0; k <= segs; k++) {
      const mid = k > 0 && k < segs, c = a.clone().lerp(b, k / segs).addScaledVector(side, mid ? (0.45 + 0.5 * rnd(bi, k + 200)) * ((k + bi) % 2 ? 1 : -1) : 0)
      c.y += 0.12 + (mid ? (rnd(bi, k + 210) - 0.5) * 0.1 : 0) + dome * Math.sin((Math.PI * k) / segs)
      if (br.low) c.y = Math.max(c.y, br.water + 0.3)
      J.push(c)
    }
    J.forEach((c, k) => {
      const post = (p, sd) => p.clone().addScaledVector(side, (w / 2 + 0.05) * sd)
      for (const sd of [-1, 1]) {
        const e = post(c, sd)
        if (br.low) span(1, e.clone().setY(br.water - 5), e.clone().setY(e.y + (rnd(bi, k * 2 + sd) < 0.5 ? 0.25 : 0.95)), 0.2, 0.2, 0.6)
        else { span(0, e.clone().setY(e.y - 0.2), e.clone().setY(e.y + 1.05), 0.12, 0.12, 0.65); if (k < segs) span(0, e.clone().setY(e.y + 1), post(J[k + 1], sd).setY(J[k + 1].y + 1), 0.08, 0.1, 0.7) }
      }
      if (k === segs) return
      const d = J[k + 1], fwd = d.clone().sub(c).normalize(), n = Math.ceil(c.distanceTo(d) / 0.42)
      for (let i = 0; i < n; i++) { const o = c.clone().lerp(d, (i + 0.5) / n), q = k * 40 + i, skew = (rnd(bi, q) - 0.5) * 0.12, wide = w / 2 + 0.12 * rnd(bi, q + 50); span(0, o.clone().addScaledVector(side, -wide).addScaledVector(fwd, skew), o.clone().addScaledVector(side, wide).addScaledVector(fwd, -skew), 0.36, 0.07, 0.75 + 0.4 * rnd(bi, q + 100)) }
      for (const sd of [-0.32, 0.32]) span(1, c.clone().addScaledVector(side, sd * w).setY(c.y - 0.14), d.clone().addScaledVector(side, sd * w).setY(d.y - 0.14), 0.2, 0.2, 0.55)
    })
    return
  }
  const n = Math.ceil(len / 0.7), sag = (t) => -br.sag * 4 * t * (1 - t), deck = (t) => a.clone().lerp(b, t).add(V(0, 0.3 + sag(t), 0))
  for (let i = 0; i < n; i++) span(0, deck(i / n).addScaledVector(side, -0.9), deck(i / n).addScaledVector(side, 0.9), 0.55, 0.09, 0.8 + 0.4 * ((i * 7) % 5) / 5)
  for (const sd of [-0.95, 0.95]) {
    for (let i = 0; i < n; i += 3) span(0, deck(i / n).addScaledVector(side, sd).setY(deck(i / n).y + 1.05), deck(Math.min(1, (i + 3) / n)).addScaledVector(side, sd).setY(deck(Math.min(1, (i + 3) / n)).y + 1.05), 0.07, 0.07, 0.6)
    for (const e of [a, b]) span(0, e.clone().addScaledVector(side, sd).setY(e.y - 0.5), e.clone().addScaledVector(side, sd).setY(e.y + 1.7), 0.24, 0.24, 0.7)
  }
}

function layLadder(k, span) {
  // Leant by scripts/v19-finish.mjs: feet and tops lie in the plane that touches the lip, and the wood stands just in front of it.
  const [fl, fr] = k.feet.map((p) => V(...p)), [tl, tr] = k.tops.map((p) => V(...p)), up = tl.clone().sub(fl).normalize(), side = tr.clone().sub(tl).normalize(), out = up.clone().cross(side).multiplyScalar(0.045)
  if (out.x * (k.ax - k.bx) + out.z * (k.az - k.bz) < 0) out.negate()
  for (const [p, q] of [[fl, tl], [fr, tr]]) span(0, p.clone().add(out), q.clone().add(out), 0.08, 0.08, 0.7)
  const tall = Math.min(tl.distanceTo(fl), tr.distanceTo(fr)), n = Math.floor((tall - 0.2) / 0.36)
  for (let i = 0; i < n; i++) { const c = tl.clone().add(tr).multiplyScalar(0.5).addScaledVector(up, -0.2 - i * 0.36).add(out); span(0, c.clone().addScaledVector(side, -0.3), c.clone().addScaledVector(side, 0.3), 0.05, 0.05, 0.85) }
}
