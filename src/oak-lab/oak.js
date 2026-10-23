import * as THREE from 'three'
import { mulberry32 } from '../sim/mathx.js'

// Procedural oak skeleton and wood. Foliage lives in foliage.js and reads the skeleton's `anchors` and `crown`.
// Metres, ground at y = 0, trunk foot at the origin. Everything is a pure function of the params (seeded).

export const OAK_DEFAULTS = {
  seed: 1,
  height: 10,
  trunkRadius: 0.5,     // waist radius above the flare
  trunkTaper: 0.55,     // top ring radius as a fraction of the waist
  trunkCrook: 0.3,      // per-ring random turn, radians
  trunkLen: 5.6,        // clear bole to the first fork at ~3 m, then the crown forks, metres
  trunkSides: 12,       // needs >= 2 per root lobe to show the flare
  ringHeights: [-0.2, 0.25, 1.0, 2.1, 3.2, 4.4, 5.6],
  flare: 1.5,           // extra radius at the foot, as a fraction of the waist
  flareHeight: 1.15,    // e-folding height of the flare, metres
  roots: 4,             // lobes in the flare and buttress roots
  rootLen: 1.5,
  limbs: 6,
  limbLen: 0.5,        // longest limb as a fraction of height
  limbSegs: 3,
  limbSides: 4,
  limbCrook: 0.3,
  limbBend: 0.3,        // steady per-joint curl so each limb arcs instead of zig-zagging
  limbRise: 0.09,       // upward turn per joint, so limbs leave sideways and finish reaching up
  twigSides: 3,
}

const UP = new THREE.Vector3(0, 1, 0)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

function randUnit(rng) {
  const z = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - z * z)
  return new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a))
}

/** Any unit vector perpendicular to `d`. */
function perp(d, rng) {
  const v = randUnit(rng)
  v.addScaledVector(d, -v.dot(d))
  return v.normalize()
}

/**
 * The tree as data: `branches` (node polylines with radii), `anchors` (every twig node foliage may hang on) and
 * the `crown` ellipsoid. Anchor `tip` is true at a limb's end.
 */
export function buildOakSkeleton(options = {}) {
  const p = { ...OAK_DEFAULTS, ...options }
  const rng = mulberry32(p.seed * 7919 + 13)
  const branches = []
  const anchors = []

  // Trunk: a spring keeps the crook from adding up to a lean.
  const trunk = { depth: -1, sides: p.trunkSides, nodes: [] }
  const dir = UP.clone()
  const pos = new THREE.Vector3()
  const lean = new THREE.Vector3(rng() - 0.5, 0, rng() - 0.5).multiplyScalar(0.4)
  p.ringHeights.forEach((h, i) => {
    if (i > 0) {
      const dy = h - p.ringHeights[i - 1]
      dir.multiplyScalar(0.7).add(UP.clone().multiplyScalar(0.3))
      dir.x += (rng() - 0.5) * p.trunkCrook * 2 + lean.x * 0.15
      dir.z += (rng() - 0.5) * p.trunkCrook * 2 + lean.z * 0.15
      dir.normalize()
      pos.addScaledVector(dir, dy / Math.max(0.5, dir.y))
    } else pos.y = h
    const t = Math.max(0, h) / p.trunkLen
    trunk.nodes.push({ p: pos.clone(), r: p.trunkRadius * (1 - (1 - p.trunkTaper) * t), h })
  })
  branches.push(trunk)

  function limb(start, d0, len, r0, depth) {
    const segs = depth === 0 ? p.limbSegs : 1
    const nodes = [{ p: start.clone(), r: r0 }]
    const d = d0.clone()
    const at = start.clone()
    const bend = perp(d0, rng).multiplyScalar(p.limbBend * (depth ? 0.6 : 1))
    const step = len / segs
    for (let i = 1; i <= segs; i++) {
      d.addScaledVector(randUnit(rng), p.limbCrook * (depth ? 1.3 : 1)).addScaledVector(bend, 1).addScaledVector(UP, p.limbRise)
      d.y = Math.max(d.y, 0.12)
      d.normalize()
      at.addScaledVector(d, step)
      const node = { p: at.clone(), r: r0 * (1 - 0.88 * Math.pow(i / segs, 0.8)) }
      nodes.push(node)
      const tip = i === segs
      if (!tip) anchors.push({ p: node.p, dir: d.clone(), depth, tip: false })
      if (tip) anchors.push({ p: node.p, dir: d.clone(), depth, tip: true })
      if (depth < 1 && !tip && rng() < (depth === 0 ? 0.95 : 0.55)) {
        const cd = d.clone().applyAxisAngle(perp(d, rng), 0.6 + rng() * 0.7)
        cd.y += 0.08
        limb(node.p, cd.normalize(), len * (0.5 + rng() * 0.25), node.r * 0.7, depth + 1)
      }
    }
    branches.push({ depth, sides: depth === 0 ? p.limbSides : p.twigSides, nodes })
  }

  // Crown limbs fork off the upper bole, lower ones longer and flatter; the last is the crooked leader.
  const forkNodes = trunk.nodes.filter((n) => n.h >= 3.2)
  const az0 = rng() * Math.PI * 2
  for (let k = 0; k < p.limbs; k++) {
    const u = k / Math.max(1, p.limbs - 1)
    const n = forkNodes[Math.min(forkNodes.length - 1, Math.floor(u * forkNodes.length))]
    const az = az0 + k * 2.399 + (rng() - 0.5) * 0.6
    const pitch = (1.55 - 0.65 * u) + (rng() - 0.5) * 0.25 // from vertical
    const d = new THREE.Vector3(Math.sin(pitch) * Math.cos(az), Math.cos(pitch), Math.sin(pitch) * Math.sin(az))
    limb(n.p, d, p.height * p.limbLen * (1 - 0.4 * u) * (0.85 + rng() * 0.3), n.r * 0.8, 0)
  }
  const top = trunk.nodes[trunk.nodes.length - 1]
  limb(top.p, new THREE.Vector3((rng() - 0.5) * 0.7, 1, (rng() - 0.5) * 0.7).normalize(), p.height * 0.24, top.r * 0.9, 0)

  // Roots on the lobe maxima of the flare; they dive into the ground.
  const phase = rng() * Math.PI
  const base = trunk.nodes[1]
  for (let k = 0; k < p.roots; k++) {
    const th = 2 * (k * Math.PI - phase) / p.roots + (rng() - 0.5) * 0.15
    const out = new THREE.Vector3(Math.cos(th), 0, Math.sin(th))
    const side = new THREE.Vector3(-out.z, 0, out.x)
    const rb = p.trunkRadius * (1 + p.flare * 0.8)
    const len = p.rootLen * (0.75 + rng() * 0.5)
    const bendR = (rng() - 0.5) * 0.5 * len
    const c = new THREE.Vector3(base.p.x, 0, base.p.z)
    const at = (d, y, sd = 0) => c.clone().addScaledVector(out, d).addScaledVector(side, sd).setY(y)
    branches.push({
      depth: 3,
      sides: 4,
      nodes: [
        { p: at(rb * 0.55, 0.9), r: p.trunkRadius * 0.5 },
        { p: at(rb * 0.95 + len * 0.4, 0.2, bendR * 0.4), r: p.trunkRadius * 0.3 },
        { p: at(rb + len, -0.3, bendR), r: p.trunkRadius * 0.07 },
      ],
    })
  }

  // The crown: an ellipsoid fitted to the outer anchors, centred on them.
  const box = new THREE.Box3()
  for (const a of anchors) if (a.tip) box.expandByPoint(a.p)
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const crown = {
    center,
    radii: new THREE.Vector3(size.x / 2 + 0.9, size.y / 2 + 0.9, size.z / 2 + 0.9),
    minY: box.min.y - 0.3,
  }
  return { params: p, branches, anchors, crown, flarePhase: phase }
}

// --- wood -------------------------------------------------------------------

/** Radius multiplier of the trunk's root flare at height h, azimuth th. */
function flareAt(p, phase, h, th) {
  if (h < 0) return 1 + p.flare * 1.6
  const lobe = 0.25 + 0.75 * Math.pow(Math.abs(Math.cos(p.roots * th / 2 + phase)), 1.5)
  return 1 + p.flare * Math.exp(-h / p.flareHeight) * (0.3 + lobe)
}

/**
 * The bark mesh: one indexed BufferGeometry, attributes position/normal/uv/color. Rings along each branch with
 * transported frames; the foot's radius follows `flareAt`. Vertex colour is baked shade, darker inside the crown.
 */
export function buildOakWood(skel) {
  const { params: p, crown } = skel
  const pos = [], nrm = [], uv = [], col = [], idx = []

  const shade = (v) => {
    const q = v.clone().sub(crown.center).divide(crown.radii).length()
    const inside = 0.5 + 0.5 * smooth(0.3, 1.1, q)
    return 1 - (1 - inside) * smooth(crown.minY, crown.minY + 2, v.y)
  }

  for (const br of skel.branches) {
    const S = br.sides
    const ns = br.nodes
    const trunkLike = br.depth === -1
    const uRep = trunkLike ? 3 : 1
    let e1 = null
    let v0 = pos.length / 3
    let arc = 0
    for (let i = 0; i < ns.length; i++) {
      const a = ns[Math.max(0, i - 1)].p, b = ns[Math.min(ns.length - 1, i + 1)].p
      const tan = b.clone().sub(a).normalize()
      if (!e1) e1 = perp(tan, () => 0.37)
      else e1.addScaledVector(tan, -e1.dot(tan)).normalize()
      const e2 = tan.clone().cross(e1)
      if (i > 0) arc += ns[i].p.distanceTo(ns[i - 1].p)
      // The slope of the radius tilts the normal, so the flare shades as a flare.
      const nx = ns[Math.min(ns.length - 1, i + 1)], pv = ns[Math.max(0, i - 1)]
      const dr = (pv.r - nx.r) / Math.max(1e-3, nx.p.distanceTo(pv.p))
      const sh = shade(ns[i].p)
      for (let j = 0; j <= S; j++) {
        const th = (j / S) * Math.PI * 2
        const rad = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th))
        // Trunk ring angles are in world azimuth so the lobes line up with the roots.
        const wth = Math.atan2(rad.z, rad.x)
        let r = ns[i].r
        if (trunkLike) r *= flareAt(p, skel.flarePhase, ns[i].h, wth)
        const v = ns[i].p.clone().addScaledVector(rad, r)
        const n = rad.clone().addScaledVector(tan, dr).normalize()
        pos.push(v.x, v.y, v.z)
        nrm.push(n.x, n.y, n.z)
        uv.push((j / S) * uRep, arc / 1.3)
        const g = sh * (trunkLike ? 0.8 + 0.2 * smooth(0, 2, ns[i].h) : 1)
        col.push(g, g, g)
      }
    }
    for (let i = 0; i < ns.length - 1; i++) {
      for (let j = 0; j < S; j++) {
        const a = v0 + i * (S + 1) + j, b = a + 1, c = a + S + 1, d = c + 1
        idx.push(a, b, c, b, d, c)
      }
    }
    // Close the end to a point.
    const last = ns[ns.length - 1], prev = ns[ns.length - 2]
    const apex = last.p.clone().addScaledVector(last.p.clone().sub(prev.p).normalize(), last.r * 0.6)
    const ai = pos.length / 3
    pos.push(apex.x, apex.y, apex.z)
    nrm.push(0, 1, 0)
    uv.push(0.5, arc / 1.3 + 0.2)
    const g = shade(last.p)
    col.push(g, g, g)
    const ring = v0 + (ns.length - 1) * (S + 1)
    for (let j = 0; j < S; j++) idx.push(ring + j, ring + j + 1, ai)
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}
