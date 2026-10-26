import * as THREE from 'three'
import { mulberry32 } from '../sim/mathx.js'
import { tileRect, PENTA, RIM } from './textures.js'

// Foliage strategies. Each takes a skeleton (oak.js) and returns { geometry, face, opaque }. All geometry carries
// position, normal (the BAKED CROWN normal the foliage shader lights with, not the card's), tint (shade x hue
// jitter) and uv into the atlas. `face` is 'fixed' (world-space cards) or 'camera' (billboards: `bb` is a view-space
// corner offset). `opaque` is foliage drawn without the alpha test before `geometry`, or null. Triangle counts:
// `geometry.index.count / 3`.

const UP = new THREE.Vector3(0, 1, 0)
class Builder {
  /** `cored`: every quad becomes a pentaCard, its centre built into `this.opaque`. */
  constructor(skel, face = 'fixed', cored = false) {
    this.skel = skel
    this.face = face
    this.pos = []; this.nrm = []; this.uv = []; this.tint = []; this.bb = []; this.idx = []
    this.opaque = cored ? new Builder(skel) : null
  }

  /**
   * Crown-ball normal plus baked tint at p. Depth into the crown hull and height set the occlusion; the interior and
   * underside go dark and cool, sunlit outer-top tips go warm; each call jitters value and hue.
   */
  shade(p, rng) {
    const { center, radii } = this.skel.crown
    const q = p.clone().sub(center).divide(radii)
    const n = q.clone().normalize().multiplyScalar(0.8).addScaledVector(UP, 0.35).normalize()
    const outer = Math.min(1, q.length())
    const top = Math.min(1, Math.max(0, (q.y + 0.9) / 1.6))
    const ao = (0.5 + 0.5 * Math.pow(outer, 1.3)) * (0.68 + 0.32 * top) // floor 0.34
    const sun = outer * top
    const v = 0.9 + 0.2 * rng(), h = rng() - 0.5
    const k = ao * v
    return { n, tint: [k * (0.8 + 0.28 * sun + 0.1 * h), k * (0.93 + 0.08 * sun), k * (1.0 - 0.2 * sun - 0.1 * h)] }
  }

  vert(p, s, u, v, corner) {
    this.pos.push(p.x, p.y, p.z)
    this.nrm.push(s.n.x, s.n.y, s.n.z)
    this.uv.push(u, v)
    this.tint.push(...s.tint)
    this.bb.push(corner ? corner[0] : 0, corner ? corner[1] : 0, 0)
  }

  tri(a, b, c) { this.idx.push(a, b, c) }

  /** A quad centred at c spanned by half-vectors hu, hv. */
  quad(c, hu, hv, tile, rng, s = this.shade(c, rng)) {
    if (this.opaque) return this.pentaCard(c, hu, hv, s)
    const [u0, v0, u1, v1] = tileRect(tile)
    const i = this.pos.length / 3
    this.vert(c.clone().sub(hu).sub(hv), s, u0, v0)
    this.vert(c.clone().add(hu).sub(hv), s, u1, v0)
    this.vert(c.clone().add(hu).add(hv), s, u1, v1)
    this.vert(c.clone().sub(hu).add(hv), s, u0, v1)
    this.tri(i, i + 1, i + 2)
    this.tri(i, i + 2, i + 3)
  }

  /** A camera-facing quad of half-size `h` at c, rolled by `roll`. */
  billboardQuad(c, h, roll, tile, rng) {
    const [u0, v0, u1, v1] = tileRect(tile)
    const s = this.shade(c, rng)
    const i = this.pos.length / 3
    const cs = Math.cos(roll), sn = Math.sin(roll)
    const corners = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]
    for (const [x, y, u, v] of corners) this.vert(c, s, u, v, [(x * cs - y * sn) * h, (x * sn + y * cs) * h])
    this.tri(i, i + 1, i + 2)
    this.tri(i, i + 2, i + 3)
  }

  /**
   * The penta tile at c in the plane of half-vectors hu, hv: the 3-triangle PENTA centre into `this.opaque`, the
   * 15-triangle ring from it out to RIM here. The roll comes from c, not the rng, so a cored tree keeps A's layout.
   */
  pentaCard(c, hu, hv, s) {
    const [u0, v0, u1, v1] = tileRect('penta')
    const roll = c.x * 7.3 + c.y * 3.1 + c.z * 5.7, cs = Math.cos(roll), sn = Math.sin(roll)
    const put = (b, [x, y]) => b.vert(c.clone().addScaledVector(hu, x * cs - y * sn).addScaledVector(hv, x * sn + y * cs), s, u0 + (u1 - u0) * (x + 1) / 2, v0 + (v1 - v0) * (y + 1) / 2)
    const i = this.pos.length / 3, o = this.opaque.pos.length / 3
    for (const p of [...PENTA, ...RIM]) put(this, p)
    for (const p of PENTA) put(this.opaque, p)
    for (let k = 0; k < 5; k++) {
      const a = i + k, b = i + (k + 1) % 5, r = i + 5 + 2 * k
      this.tri(a, r, r + 1); this.tri(a, r + 1, b); this.tri(b, r + 1, i + 5 + (2 * k + 2) % 10)
    }
    for (let k = 1; k < 4; k++) this.opaque.tri(o, o + k, o + k + 1)
  }

  /** Two quads crossed on the long axis `a`, centred at c. */
  cross(c, a, size, tile, rng) {
    const b = randPerp(a, rng)
    const b2 = a.clone().cross(b)
    const s = this.shade(c, rng)
    const ha = a.clone().multiplyScalar(size / 2)
    this.quad(c, b.clone().multiplyScalar(size / 2), ha, tile, rng, s)
    this.quad(c, b2.multiplyScalar(size / 2), ha, tile, rng, s)
  }

  /** A displaced icosphere lobe: radial smooth normals, per-face planar UVs into a tile. */
  lobe(c, radii, detail, bump, tile, rng, uvMetres = 1.6) {
    const ico = new THREE.IcosahedronGeometry(1, detail)
    const P = ico.attributes.position
    const [u0, v0, u1, v1] = tileRect(tile)
    const seed = rng() * 100
    const disp = (v) => 1 + bump * (Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 - seed * 0.7) + Math.sin(v.z * 3.7 + v.x * 1.3 + seed * 1.3)) * 0.5
    const verts = []
    for (let i = 0; i < P.count; i++) verts.push(new THREE.Vector3().fromBufferAttribute(P, i))
    for (let f = 0; f < verts.length; f += 3) {
      const tri = verts.slice(f, f + 3)
      const fn = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0])).normalize()
      const tu = randPerp(fn, rng), tv = fn.clone().cross(tu)
      const k = (radii.x + radii.z) / 2 / uvMetres
      const ab = tri.map((v) => [v.dot(tu) * k * 0.5, v.dot(tv) * k * 0.5])
      const minA = Math.min(...ab.map((x) => x[0])), minB = Math.min(...ab.map((x) => x[1]))
      const ext = Math.max(...ab.map((x) => x[0] - minA), ...ab.map((x) => x[1] - minB))
      const sc = ext > 0.9 ? 0.9 / ext : 1
      const ou = rng() * (1 - ext * sc), ov = rng() * (1 - ext * sc)
      const i = this.pos.length / 3
      tri.forEach((v, n) => {
        const dir = v.clone().normalize()
        const pw = c.clone().add(dir.clone().multiplyScalar(disp(dir)).multiply(radii))
        const s = this.shade(pw, rng)
        s.n = dir.clone().multiplyScalar(0.85).addScaledVector(UP, 0.3).normalize()
        this.vert(pw, s, u0 + (u1 - u0) * (ou + (ab[n][0] - minA) * sc), v0 + (v1 - v0) * (ov + (ab[n][1] - minB) * sc))
      })
      this.tri(i, i + 1, i + 2)
    }
  }

  done() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3))
    if (this.face === 'camera') g.setAttribute('bb', new THREE.Float32BufferAttribute(this.bb, 3))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    if (this.face === 'camera') g.boundingSphere.radius += 4
    return { geometry: g, face: this.face, opaque: this.opaque && this.opaque.done().geometry }
  }
}

function randPerp(d, rng) {
  const z = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - z * z)
  const v = new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a))
  v.addScaledVector(d, -v.dot(d))
  return v.normalize()
}

/** The outward direction at p leaning up, the long axis a hanging card tuft grows along. */
function outwardUp(skel, p, bias = 0.5) {
  return p.clone().sub(skel.crown.center).divide(skel.crown.radii).normalize().addScaledVector(UP, bias).normalize()
}

// A: a big crossed card centred on every twig tip (so no tip pokes bare out of the crown), a second smaller one
// on tips and a few cluster cards low in the interior to fill the body.
// E (`cored`) is the same tree with every card a pentaCard.
function tipCrosses(skel, seed, cored = false) {
  const rng = mulberry32(seed * 31 + 1)
  const b = new Builder(skel, 'fixed', cored)
  const { center, radii } = skel.crown
  for (const a of skel.anchors) {
    const out = outwardUp(skel, a.p, 0.6)
    if (!a.tip) {
      // Limb joints wear a smaller card so no span of limb crosses the crown bare.
      if (a.depth === 0) b.cross(a.p.clone(), out, 2.6 + rng() * 0.6, 'clump', rng)
      continue
    }
    const size = 3.4 + rng() * 0.8
    b.cross(a.p.clone().addScaledVector(out, size * 0.12), out.clone().lerp(UP, 0.25).normalize(), size, 'clump', rng)
    if (a.depth === 0) {
      const ax = out.clone().applyAxisAngle(randPerp(out, rng), 0.7)
      b.cross(a.p.clone().addScaledVector(out, -0.4), ax, 2.6 + rng() * 0.6, 'puff', rng)
    }
  }
  for (let k = 0; k < 5; k++) {
    const az = rng() * Math.PI * 2, r = 0.25 + rng() * 0.3
    const c = center.clone().add(new THREE.Vector3(Math.cos(az) * radii.x * r, radii.y * (0.1 + rng() * 0.35), Math.sin(az) * radii.z * r))
    b.cross(c, UP.clone().applyAxisAngle(randPerp(UP, rng), 0.5), 3.6, 'puff', rng)
  }
  return b.done()
}

// B: camera-facing puffs: one quad each, at the twig tips and a few fillers inside the crown.
function billboardPuffs(skel, seed) {
  const rng = mulberry32(seed * 31 + 2)
  const b = new Builder(skel, 'camera')
  const { crown } = skel
  const tips = skel.anchors.filter((a) => a.tip)
  for (const a of tips) b.billboardQuad(a.p.clone().add(outwardUp(skel, a.p, 0.5).multiplyScalar(0.3)), 1.9 + rng() * 0.7, rng() * 6.28, 'puff', rng)
  let fill = 0
  while (fill < 9) {
    const q = new THREE.Vector3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1)
    if (q.length() > 0.95 || q.length() < 0.4) continue
    const p = crown.center.clone().add(q.multiply(crown.radii))
    if (p.y < crown.minY + 1) continue
    b.billboardQuad(p, 1.6 + rng() * 0.7, rng() * 6.28, 'puff', rng)
    fill++
  }
  return b.done()
}

/** Farthest-point sample of `n` lobe centres from the outer anchors. */
function lobeCentres(skel, n, rng) {
  const pts = skel.anchors.map((a) => a.p)
  const chosen = [pts[Math.floor(rng() * pts.length)]]
  while (chosen.length < n) {
    let best = null, bd = -1
    for (const p of pts) {
      const d = Math.min(...chosen.map((c) => c.distanceToSquared(p)))
      if (d > bd) { bd = d; best = p }
    }
    chosen.push(best)
  }
  return chosen
}

// C: a handful of lumpy shells wearing the dense tile.
function shellLobes(skel, seed) {
  const rng = mulberry32(seed * 31 + 3)
  const b = new Builder(skel)
  for (const c of [...lobeCentres(skel, 6, rng), skel.crown.center.clone().add(new THREE.Vector3(0, skel.crown.radii.y * 0.5, 0))]) {
    const r = 2.3 + rng() * 0.7
    b.lobe(c.clone().add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(r * 1.15, r * 0.8, r * 1.15), 1, 0.35, 'dense', rng)
  }
  return b.done()
}

// D: a few coarse core lobes under a fringe of crossed cards on the outermost twigs.
function hybrid(skel, seed) {
  const rng = mulberry32(seed * 31 + 4)
  const b = new Builder(skel)
  for (const c of lobeCentres(skel, 4, rng)) {
    const r = 2.4 + rng() * 0.5
    const lc = c.clone().lerp(skel.crown.center, 0.35)
    b.lobe(lc, new THREE.Vector3(r * 1.15, r * 0.8, r * 1.15), 0, 0.3, 'dense', rng)
    // Cards on the lobe's upper surface hide its facets.
    for (let k = 0; k < 4; k++) {
      const dir = new THREE.Vector3(rng() * 2 - 1, rng() * 1.2 - 0.1, rng() * 2 - 1).normalize()
      b.cross(lc.clone().add(dir.clone().multiply(new THREE.Vector3(r * 1.1, r * 0.8, r * 1.1))), dir, 1.9 + rng() * 0.5, 'clump', rng)
    }
  }
  const { center, radii } = skel.crown
  for (const a of skel.anchors) {
    if (!a.tip) continue
    const q = a.p.clone().sub(center).divide(radii).length()
    if (q < 0.55) continue
    const ax = outwardUp(skel, a.p, 0.6)
    const size = 2.2 + rng() * 0.8
    b.cross(a.p.clone().addScaledVector(ax, size * 0.25), ax, size, 'clump', rng)
  }
  return b.done()
}

export const STRATEGIES = [
  { id: 'A', label: 'Tip crosses', build: tipCrosses, note: 'Two crossed double-sided cards on each twig tip, a lone card on mid twigs.' },
  { id: 'B', label: 'Billboard puffs', build: billboardPuffs, note: 'One camera-facing quad per puff, shader-rolled. Cheapest, flattest from close.' },
  { id: 'C', label: 'Shell lobes', build: shellLobes, note: 'Seven lumpy ico shells in a dense alpha tile; leaves read in the silhouette holes.' },
  { id: 'D', label: 'Hybrid', build: hybrid, note: 'Four coarse core lobes under a fringe of crossed cards on the outer tips.' },
  { id: 'E', label: 'Cored cards', build: (skel, seed) => tipCrosses(skel, seed, true), note: "A's cards as 18-triangle blobs: an opaque pentagon centre drawn first, alpha-tested only on the 15-triangle rim." },
]
