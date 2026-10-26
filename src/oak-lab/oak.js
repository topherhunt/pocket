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
  trunkSides: 24,       // spaced densest on the root lobes
  ringHeights: [-0.2, 0.25, 1.0, 2.1, 3.2, 4.4, 5.6],
  woodHeights: [-0.4, -0.15, 0.05, 0.25, 0.5, 0.8, 1.2, 1.7, 2.4, 3.2, 3.8, 4.4, 5.0, 5.6], // trunk rings, resampled from ringHeights
  roots: 5,             // buttress lobes in the trunk's foot rings
  rootReach: 1.2,       // a lobe's outward reach at ground level, metres
  rootFall: 0.45,       // e-folding height of that reach, metres
  limbs: 6,
  limbLen: 0.5,        // longest limb as a fraction of height
  limbSegs: 3,
  limbSides: 8,
  limbCrook: 0.3,
  limbBend: 0.3,        // steady per-joint curl so each limb arcs instead of zig-zagging
  limbRise: 0.09,       // upward turn per joint, so limbs leave sideways and finish reaching up
  twigSides: 5,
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

  // Buttress lobes, each at its own azimuth, reach and width.
  const az1 = rng() * Math.PI * 2
  const roots = Array.from({ length: p.roots }, (_, k) => ({
    a: az1 + (k + (rng() - 0.5) * 0.5) * 2 * Math.PI / p.roots,
    reach: p.rootReach * (0.6 + rng() * 0.6),
    w: 0.32 + rng() * 0.18,
  }))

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
  return { params: p, branches, anchors, crown, roots }
}

// --- wood -------------------------------------------------------------------

/** Catmull-Rom point on a branch's node polyline, t in [0, nodes - 1]. */
function along(ns, t) {
  const i = Math.min(ns.length - 2, Math.floor(t)), f = t - i
  const p0 = ns[Math.max(0, i - 1)].p, p1 = ns[i].p, p2 = ns[i + 1].p, p3 = ns[Math.min(ns.length - 1, i + 2)].p
  const f2 = f * f, f3 = f2 * f
  const p = new THREE.Vector3()
    .addScaledVector(p0, -0.5 * f3 + f2 - 0.5 * f).addScaledVector(p1, 1.5 * f3 - 2.5 * f2 + 1)
    .addScaledVector(p2, -1.5 * f3 + 2 * f2 + 0.5 * f).addScaledVector(p3, 0.5 * f3 - 0.5 * f2)
  return { p, r: ns[i].r + (ns[i + 1].r - ns[i].r) * f }
}

/** Sum of the buttress lobes at world azimuth th, 1 on a lobe's crest at full reach. */
function lobes(roots, th) {
  let s = 0
  for (const rt of roots) {
    const d = Math.atan2(Math.sin(th - rt.a), Math.cos(th - rt.a)) / rt.w
    s += rt.reach * Math.exp(-d * d)
  }
  return s
}

/**
 * The bark mesh: one indexed BufferGeometry, attributes position/normal/uv/color. Each branch is a tube of lumpy
 * rings (radius jitter plus a 3-5 lobed wobble) on a Catmull-Rom curve through its nodes, capped to a point; limbs
 * start inside their parent and widen into a collar. The trunk's rings are horizontal, and its foot rings swell out
 * along the buttress lobes (`roots`), so the root crown is one surface with the trunk. Vertex colour is baked shade.
 */
export function buildOakWood(skel) {
  const { params: p, crown, roots } = skel
  const rng = mulberry32(p.seed * 4801 + 7)
  const pos = [], nrm = [], uv = [], col = [], idx = []

  const shade = (v) => {
    const q = v.clone().sub(crown.center).divide(crown.radii).length()
    const inside = 0.5 + 0.5 * smooth(0.3, 1.1, q)
    return 1 - (1 - inside) * smooth(crown.minY, crown.minY + 2, v.y)
  }

  // Trunk ring azimuths, spaced by a density that peaks on the lobes so each lobe gets several vertices.
  const TS = p.trunkSides, cdf = [0]
  const M = 720
  for (let i = 1; i <= M; i++) cdf.push(cdf[i - 1] + 1 + 3 * lobes(roots, (i - 0.5) / M * 2 * Math.PI) / p.rootReach)
  const trunkAz = Array.from({ length: TS + 1 }, (_, j) => {
    const target = (j / TS) * cdf[M]
    let i = 1
    while (i < M && cdf[i] < target) i++
    return ((i - 1 + (target - cdf[i - 1]) / (cdf[i] - cdf[i - 1])) / M) * 2 * Math.PI
  })

  for (const br of skel.branches) {
    const trunk = br.depth === -1
    const ns = br.nodes
    const S = br.sides
    // Ring centres and base radii along the branch.
    const samples = []
    if (trunk) {
      const hs = ns.map((n) => n.h)
      for (const h of p.woodHeights) {
        if (h <= hs[0]) { samples.push({ p: ns[0].p.clone().setY(h), r: ns[0].r, h }); continue }
        let i = 0
        while (i < hs.length - 2 && hs[i + 1] < h) i++
        const smp = along(ns, i + (h - hs[i]) / (hs[i + 1] - hs[i]))
        samples.push({ ...smp, h })
      }
    } else {
      const sub = 2
      for (let k = 0; k <= (ns.length - 1) * sub; k++) samples.push(along(ns, k / sub))
    }
    const rep = trunk ? 3 : 2
    const tileH = (2 * Math.PI * samples[0].r) / rep
    const v0 = pos.length / 3
    const rings = []
    let e1 = null, arc = 0
    samples.forEach((smp, i) => {
      const a = samples[Math.max(0, i - 1)].p, b = samples[Math.min(samples.length - 1, i + 1)].p
      const tan = b.clone().sub(a).normalize()
      if (!e1) e1 = perp(tan, () => 0.37)
      else e1.addScaledVector(tan, -e1.dot(tan)).normalize()
      const e2 = tan.clone().cross(e1)
      if (i > 0) arc += smp.p.distanceTo(samples[i - 1].p)
      const s = i / (samples.length - 1)
      // Joshua-style lumps; the cap ring is plain so the point closes cleanly.
      const k = i === samples.length - 1 ? 1 : 0.9 + rng() * 0.2
      const wob = [0.07 + rng() * 0.05, 3 + Math.floor(rng() * 3), rng() * 6.28]
      const ring = []
      for (let j = 0; j <= S; j++) {
        const th = trunk ? trunkAz[j] : (j / S) * Math.PI * 2
        const rad = trunk ? new THREE.Vector3(Math.cos(th), 0, -Math.sin(th))
          : e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th))
        let r = smp.r * k * (1 + wob[0] * Math.sin(wob[1] * th + wob[2]))
        if (trunk) r += smp.r * 0.3 * Math.exp(-Math.max(0, smp.h) / 0.8) + lobes(roots, th) * Math.min(1.6, Math.exp(-smp.h / p.rootFall))
        else r *= 1 + 0.35 * Math.exp(-s * 8)
        ring.push(smp.p.clone().addScaledVector(rad, r))
      }
      rings.push(ring)
      const sh = shade(smp.p) * (trunk ? 0.8 + 0.2 * smooth(0, 2, smp.h) : 1)
      ring.forEach((v, j) => {
        pos.push(v.x, v.y, v.z)
        uv.push(((trunk ? trunkAz[j] : (j / S) * Math.PI * 2) / (2 * Math.PI)) * rep, arc / tileH)
        col.push(sh, sh, sh)
      })
    })
    // Normals from the surface's own differences, so lumps and lobes shade.
    const R = rings.length
    rings.forEach((ring, i) => {
      const lo = rings[Math.max(0, i - 1)], hi = rings[Math.min(R - 1, i + 1)]
      const c = samples[i].p
      for (let j = 0; j <= S; j++) {
        const jm = (j + S - 1) % S, jp = (j + 1) % S
        const dTh = ring[jp].clone().sub(ring[jm]), dS = hi[j % S].clone().sub(lo[j % S])
        const n = dTh.cross(dS).normalize()
        if (n.dot(ring[j].clone().sub(c)) < 0) n.negate()
        nrm.push(n.x, n.y, n.z)
      }
    })
    for (let i = 0; i < R - 1; i++) {
      for (let j = 0; j < S; j++) {
        const a = v0 + i * (S + 1) + j, b = a + 1, c = a + S + 1, d = c + 1
        idx.push(a, b, c, b, d, c)
      }
    }
    // Close the end to a point.
    const last = samples[R - 1], prev = samples[R - 2]
    const apex = last.p.clone().addScaledVector(last.p.clone().sub(prev.p).normalize(), last.r * 0.6)
    const ai = pos.length / 3
    const an = last.p.clone().sub(prev.p).normalize()
    pos.push(apex.x, apex.y, apex.z)
    nrm.push(an.x, an.y, an.z)
    uv.push(0.5, arc / tileH + 0.2)
    const g = shade(last.p)
    col.push(g, g, g)
    const ring = v0 + (R - 1) * (S + 1)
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
