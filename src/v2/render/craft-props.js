// Town props built in code rather than shipped as remeshes: crooked poles of
// several jittered segments lashed into A-frames, carrying the buildings' own
// thatch and fringe (textures.js IMAGE_LAYERS) or the fauna's fish
// (public/fauna/fish.json) decimated to a few dozen triangles. Each builder
// returns a fine and a coarse geometry on one atlas, in metres, centred on the
// box with its feet at y = 0, for town-props.js loadLadder.

import THREE from '../../three-instance.js'
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../../sim/mathx.js'

const CELL = 128
// The atlas's cells, [column, row]. Uploaded unflipped, so v runs down the image as in the buildings' array.
const WOOD = [0, 0], THATCH = [1, 0], FRINGE = [2, 0], ROPE = [3, 0], BASS = [0, 1], PIKE = [1, 1], BAMBOO = [2, 1]
const ATLAS_W = 4 * CELL, ATLAS_H = 2 * CELL
// A texel in from each cell's edge, so bilinear filtering stays in the cell.
const at = ([c, r], u, v) => [(c * CELL + 1 + u * (CELL - 2)) / ATLAS_W, (r * CELL + 1 + v * (CELL - 2)) / ATLAS_H]

// [fine, coarse]: sides round a pole, and the share of a fish's vertices the decimator keeps.
const SIDES = [5, 3]
const FISH_KEEP = [0.15, 0.07]
const FISH = { bass: 'ironscale-bass', pike: 'rime-fangpike' }

// SimplifyModifier welds by position and uv, so a fish's uv seams tear apart
// into floating shards. Decimate the shape welded by position alone, then give
// each triangle the uv map of the nearest source triangle, so none spans a seam.
export function decimate(src, keep) {
  const shape = mergeVertices(new THREE.BufferGeometry().setAttribute('position', src.attributes.position).setIndex(src.index))
  const n = shape.attributes.position.count
  const low = new SimplifyModifier().modify(shape, n - Math.round(n * keep))
  low.computeVertexNormals()
  const sp = src.attributes.position, suv = src.attributes.uv, si = src.index.array
  const tris = []
  for (let t = 0; t < si.length; t += 3) {
    const k = [si[t], si[t + 1], si[t + 2]]
    tris.push({ tri: new THREE.Triangle(...k.map((i) => new THREE.Vector3().fromBufferAttribute(sp, i))), uv: k.map((i) => new THREE.Vector2().fromBufferAttribute(suv, i)) })
  }
  const lp = low.attributes.position, ln = low.attributes.normal, li = low.index.array
  const pos = [], nrm = [], uv = []
  const c = new THREE.Vector3(), q = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3()
  for (let t = 0; t < li.length; t += 3) {
    c.set(0, 0, 0)
    for (let j = 0; j < 3; j++) c.add(p.fromBufferAttribute(lp, li[t + j]))
    c.divideScalar(3)
    let best = null, d = Infinity
    for (const s of tris) {
      const e = s.tri.closestPointToPoint(c, q).distanceToSquared(c)
      if (e < d) { d = e; best = s }
    }
    for (let j = 0; j < 3; j++) {
      p.fromBufferAttribute(lp, li[t + j])
      best.tri.getBarycoord(p, b)
      pos.push(p.x, p.y, p.z)
      nrm.push(ln.getX(li[t + j]), ln.getY(li[t + j]), ln.getZ(li[t + j]))
      uv.push(best.uv[0].x * b.x + best.uv[1].x * b.y + best.uv[2].x * b.z, best.uv[0].y * b.x + best.uv[1].y * b.y + best.uv[2].y * b.z)
    }
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return out.setIndex([...Array(pos.length / 3).keys()])
}

let assets = null
async function loadAssets() {
  const image = async (url) => createImageBitmap(await (await fetch(url)).blob())
  const [wood, thatch, fringe, bass, pike, fish] = await Promise.all([
    image('buildings/timber_beam.png'), image('buildings/thatch.png'), image('buildings/thatch_fringe.png'),
    image('fauna/ironscale-bass.webp'), image('fauna/rime-fangpike.webp'),
    fetch('fauna/fish.json').then((r) => r.json()),
  ])
  const canvas = new OffscreenCanvas(ATLAS_W, ATLAS_H)
  const ctx = canvas.getContext('2d')
  for (const [img, [c, r]] of [[wood, WOOD], [thatch, THATCH], [fringe, FRINGE], [bass, BASS], [pike, PIKE]]) {
    ctx.drawImage(img, c * CELL, r * CELL, CELL, CELL)
    img.close()
  }
  // Twisted hemp: diagonal strands.
  const rope = ctx.createImageData(CELL, CELL)
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const k = 0.72 + 0.28 * Math.cos(((x + y) / 16) * Math.PI * 2)
      rope.data.set([150 * k, 122 * k, 82 * k, 255], (y * CELL + x) * 4)
    }
  }
  ctx.putImageData(rope, ROPE[0] * CELL, ROPE[1] * CELL)
  // Bamboo: u runs along a segment, so a dark node ring falls at each joint.
  const bamboo = ctx.createImageData(CELL, CELL)
  for (let y = 0; y < CELL; y++) {
    const streak = 0.9 + 0.1 * Math.sin(y * 0.9) * Math.sin(y * 0.23)
    for (let x = 0; x < CELL; x++) {
      const e = Math.min(x, CELL - 1 - x)
      const k = streak * (e < 4 ? 0.55 : e < 8 ? 1.1 : 1 - 0.08 * (x / CELL))
      bamboo.data.set([196 * k, 176 * k, 104 * k, 255], (y * CELL + x) * 4)
    }
  }
  ctx.putImageData(bamboo, BAMBOO[0] * CELL, BAMBOO[1] * CELL)
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const species = (id) => {
    const s = fish.species.find((f) => f.id === id)
    if (!s) throw new Error(`craft-props: no fish ${id} in fish.json`)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nrm, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2))
    g.setIndex(s.idx)
    return FISH_KEEP.map((keep) => decimate(g, keep))
  }
  return { map, fish: { bass: species(FISH.bass), pike: species(FISH.pike) } }
}

/** Triangles in flat arrays, written to by the part builders below. */
class Mesh {
  constructor() {
    this.pos = []
    this.nrm = []
    this.uv = []
    this.idx = []
  }

  vert(p, n, uv) {
    this.pos.push(p.x, p.y, p.z)
    this.nrm.push(n.x, n.y, n.z)
    this.uv.push(uv[0], uv[1])
    return this.pos.length / 3 - 1
  }

  quad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d)
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    return g
  }
}

const v3 = (x, y, z) => new THREE.Vector3(x, y, z)

/**
 * The joints of a crooked pole from `a` to `b`: `segs` segments, each interior
 * joint pushed off the line by up to `bend` of the pole's length and slid a
 * little along it. `pin` lists joints (by index) that stay put, where another
 * piece rests on or crosses the pole.
 */
function crooked(rand, a, b, segs, bend, pin = []) {
  const len = a.distanceTo(b)
  const axis = b.clone().sub(a).normalize()
  const side = Math.abs(axis.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)
  const u = side.clone().cross(axis).normalize()
  const w = axis.clone().cross(u)
  const pts = []
  for (let i = 0; i <= segs; i++) {
    const free = i > 0 && i < segs && !pin.includes(i)
    const t = (i + (free ? (rand() - 0.5) * 0.3 : 0)) / segs
    const p = a.clone().lerp(b, t)
    if (free) p.addScaledVector(u, (rand() - 0.5) * 2 * bend * len).addScaledVector(w, (rand() - 0.5) * 2 * bend * len)
    pts.push(p)
  }
  return pts
}

/** Radii down a pole's joints: tapering from `r` and swelling or pinching per joint. */
const radii = (rand, n, r) => Array.from({ length: n }, (_, i) => r * (1 - 0.25 * (i / (n - 1))) * (0.85 + rand() * 0.3))

/**
 * A pole round the joints `pts`, each segment wearing one `cell` tile along
 * its length (the grain runs along u) and a span of v round it. `cap` closes
 * the far end.
 */
function tube(m, pts, rs, sides, cell, { vSpan = 0.5, cap = true } = {}) {
  // A frame carried down the pole so the rings do not twist at a kink.
  const tan = pts.map((_, i) => pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize())
  let n = Math.abs(tan[0].y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)
  n = n.sub(tan[0].clone().multiplyScalar(n.dot(tan[0]))).normalize()
  const frames = tan.map((t) => {
    n = n.sub(t.clone().multiplyScalar(n.dot(t))).normalize()
    return [n.clone(), t.clone().cross(n)]
  })
  const ring = (i, u) => {
    const [a, b] = frames[i]
    const first = m.pos.length / 3
    for (let s = 0; s <= sides; s++) {
      const th = (s / sides) * Math.PI * 2
      const d = a.clone().multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th))
      m.vert(pts[i].clone().addScaledVector(d, rs[i]), d, at(cell, u, (s / sides) * vSpan))
    }
    return first
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const r0 = ring(i, 0), r1 = ring(i + 1, 1)
    for (let s = 0; s < sides; s++) m.quad(r0 + s, r0 + s + 1, r1 + s + 1, r1 + s)
  }
  if (!cap) return
  const e = pts.length - 1
  const [a, b] = frames[e]
  const c = m.vert(pts[e], tan[e], at(cell, 0.5, 0.25))
  for (let s = 0; s < sides; s++) {
    const th0 = (s / sides) * Math.PI * 2, th1 = ((s + 1) / sides) * Math.PI * 2
    const p = (th) => pts[e].clone().addScaledVector(a, Math.cos(th) * rs[e]).addScaledVector(b, Math.sin(th) * rs[e])
    const uv = (th) => at(cell, 0.5 + 0.4 * Math.cos(th), 0.25 + 0.2 * Math.sin(th))
    m.idx.push(c, m.vert(p(th0), tan[e], uv(th0)), m.vert(p(th1), tan[e], uv(th1)))
  }
}

/** The point on a polyline at height `y`, walking down from its first joint (a leg's foot). */
function atHeight(pts, y) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]]
    if ((a.y - y) * (b.y - y) <= 0) return a.clone().lerp(b, (y - a.y) / (b.y - a.y))
  }
  throw new Error(`craft-props: no joint spans y = ${y}`)
}

/** The point on a polyline running along x at `x`. */
function atX(pts, x) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]]
    if ((a.x - x) * (b.x - x) <= 0) return a.clone().lerp(b, (x - a.x) / (b.x - a.x))
  }
  throw new Error(`craft-props: no joint spans x = ${x}`)
}

/** A lashing round the joint at `p`: a short fat rope band along `axis`. */
function lash(m, p, axis, r, sides) {
  const d = axis.clone().normalize().multiplyScalar(0.07)
  tube(m, [p.clone().sub(d), p.clone().add(d)], [r, r], sides, ROPE, { vSpan: 1, cap: false })
}

/** A pair of crossed legs from feet at z = +-spread to a crotch at `crotch`, poking `tip` past it, each `bend` crooked. */
function aFrame(rand, crotch, spread, tip, bend) {
  return [-1, 1].map((side) => {
    const foot = v3(crotch.x + (rand() - 0.5) * 0.25, 0, side * spread * (0.9 + rand() * 0.2))
    const end = crotch.clone().add(crotch.clone().sub(foot).multiplyScalar(tip))
    const pts = crooked(rand, foot, crotch, 3, bend)
    pts.push(end)
    return pts
  })
}

/** Centre the box on x and z with the feet at y = 0. */
function seat(geometries) {
  geometries[0].computeBoundingBox()
  const b = geometries[0].boundingBox
  for (const g of geometries) {
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)
    g.computeBoundingBox()
  }
  return geometries
}

// The fish racks, each two lashed A-frames under a pole resting in their crotches.
// `sides` adds a lower pole lashed outside the legs on each side, as on a Nordic
// hjell. `hangs` is the fish on [top, each side] pole; `bend` how crooked a pole is.
const RACKS = {
  swamp: { seed: 7, span: 3.4, high: 2.25, spread: 0.95, cell: WOOD, legR: 0.075, barR: 0.06, bend: 0.03, sag: 0.05, hangs: [8, 0], sides: null },
  forest: { seed: 3, span: 3.0, high: 2.3, spread: 1.0, cell: WOOD, legR: 0.08, barR: 0.065, bend: 0.025, sag: 0.03, hangs: [4, 2], sides: 1.45 },
  jungle: { seed: 5, span: 2.4, high: 1.7, spread: 0.7, cell: BAMBOO, legR: 0.045, barR: 0.04, bend: 0.004, sag: 0.02, hangs: [6, 0], sides: null },
}

/** Fish hung at irregular gaps along `bar` between x0 and x1, from its underside. */
function hangsAlong(rand, bar, barR, x0, x1, n) {
  const gaps = Array.from({ length: n + 1 }, () => 0.4 + rand())
  const sum = gaps.reduce((a, b) => a + b)
  let along = 0
  return gaps.slice(0, -1).map((g) => {
    along += g / sum
    const top = atX(bar, x0 + (x1 - x0) * along)
    const cord = 0.1 + rand() * 0.4
    const kind = rand() < 0.3 ? 'pike' : 'bass'
    return { top: top.setY(top.y - barR * 0.7), cord, kind, scale: kind === 'pike' ? 0.65 + rand() * 0.25 : 1.5 + rand() * 0.7, spin: rand() * Math.PI * 2 }
  })
}

function rack(fish, o) {
  const rand = mulberry32(o.seed)
  const frames = [-o.span / 2, o.span / 2].map((x) => {
    const crotch = v3(x + (rand() - 0.5) * 0.2, o.high + (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.1)
    const legs = aFrame(rand, crotch, o.spread, 0.14, o.bend)
    const legR = legs.map((l) => radii(rand, l.length, o.legR))
    const tieY = 0.8 + rand() * 0.3
    const tie = crooked(rand, atHeight(legs[0], tieY).setY(tieY - 0.05), atHeight(legs[1], tieY + 0.1).setY(tieY + 0.05), 2, o.bend)
    return { crotch, legs, legR, tie, tieR: radii(rand, 3, o.legR * 0.65) }
  })
  const [l, r] = frames.map((f) => f.crotch)
  const bar = crooked(rand, v3(l.x - 0.45, l.y + 0.05, l.z), v3(r.x + 0.45, r.y + 0.05, r.z), 5, o.bend * 0.4, [1, 4])
  bar[1].copy(l).setY(l.y + o.barR)
  bar[4].copy(r).setY(r.y + o.barR)
  // The middle sags under the catch.
  bar[2].y -= o.sag * 0.8
  bar[3].y -= o.sag
  const bars = [{ pts: bar, rs: radii(rand, bar.length, o.barR), lashes: [] }]
  if (o.sides) {
    for (const k of [0, 1]) {
      const ends = frames.map((f) => atHeight(f.legs[k], o.sides + (rand() - 0.5) * 0.08).add(v3(0, 0, (k ? 1 : -1) * (o.legR + o.barR * 0.8))))
      const pts = crooked(rand, ends[0].clone().add(v3(-0.3, 0, 0)), ends[1].clone().add(v3(0.3, 0, 0)), 5, o.bend * 0.4, [1, 4])
      pts[1].copy(ends[0])
      pts[4].copy(ends[1])
      pts[2].y -= o.sag * 0.6
      pts[3].y -= o.sag * 0.7
      bars.push({ pts, rs: radii(rand, pts.length, o.barR * 0.85), lashes: ends })
    }
  }
  const hangs = bars.flatMap((b, i) => hangsAlong(rand, b.pts, o.barR, l.x + 0.25, r.x - 0.25, o.hangs[Math.min(i, 1)]))

  return seat([0, 1].map((t) => {
    const m = new Mesh()
    const sides = SIDES[t]
    for (const f of frames) {
      f.legs.forEach((leg, k) => tube(m, leg, f.legR[k], sides, o.cell))
      tube(m, f.tie, f.tieR, sides, o.cell)
      if (t === 0) lash(m, f.crotch, v3(1, 0, 0), o.barR * 1.8, 4)
    }
    for (const b of bars) {
      tube(m, b.pts, b.rs, sides, o.cell)
      if (t === 0) for (const p of b.lashes) lash(m, p, v3(1, 0, 0), o.barR * 1.6, 4)
    }
    for (const h of hangs) {
      // The cord runs plumb into the fish's middle; `cord` is the gap above its tail.
      const [fine] = fish[h.kind]
      fine.computeBoundingBox()
      const half = (h.scale * (fine.boundingBox.max.z - fine.boundingBox.min.z)) / 2
      const end = h.top.clone().add(v3(0, -h.cord - half, 0))
      tube(m, [h.top, end], [0.012, 0.012], 3, ROPE, { vSpan: 1, cap: false })
      hang(m, fish[h.kind][t], h.kind === 'pike' ? PIKE : BASS, end, h)
    }
    return m.geometry()
  }))
}

/** A fish centred on `centre`, nose straight down (the shipped fish's nose is at -z), turned only about the vertical. */
function hang(m, geo, cell, centre, { scale, spin }) {
  geo.computeBoundingBox()
  const mid = geo.boundingBox.getCenter(new THREE.Vector3())
  const mat = new THREE.Matrix4()
    .makeTranslation(centre.x, centre.y, centre.z)
    .multiply(new THREE.Matrix4().makeRotationY(spin))
    .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z))
  const g = geo.clone().applyMatrix4(mat)
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  const base = m.pos.length / 3
  for (let i = 0; i < p.count; i++) {
    // The fish's map is loaded flipped (TextureLoader's default); the atlas is not.
    m.vert(v3(p.getX(i), p.getY(i), p.getZ(i)), v3(n.getX(i), n.getY(i), n.getZ(i)), at(cell, uv.getX(i), 1 - uv.getY(i)))
  }
  const idx = g.index.array
  for (let i = 0; i < idx.length; i++) m.idx.push(base + idx[i])
}

/**
 * The desert's ramada: four crooked posts, eave poles along both sides,
 * rafters crossed into an A at each end and the middle with a ridge pole in
 * their crotches, under a sagging thatch sheet whose eaves hang the
 * buildings' fringe (buildings/v2/parts.js thatchFringe).
 */
function ramada(seed = 11) {
  const rand = mulberry32(seed)
  const hx = 1.5, hz = 1.1, post = 2.2, rise = 0.8, overX = 0.4, overZ = 0.35
  const posts = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => {
    const top = v3(sx * hx + (rand() - 0.5) * 0.15, post + (rand() - 0.5) * 0.25, sz * hz + (rand() - 0.5) * 0.15)
    const foot = v3(top.x + (rand() - 0.5) * 0.2, 0, top.z + (rand() - 0.5) * 0.2)
    return { pts: crooked(rand, foot, top, 3, 0.03), rs: radii(rand, 4, 0.09), top }
  }))
  // Each eave pole rests on its side's two post tops.
  const eaves = [-1, 1].map((sz) => {
    const [a, b] = posts.filter((p) => Math.sign(p.top.z) === sz).map((p) => p.top).sort((p, q) => p.x - q.x)
    const pts = crooked(rand, v3(a.x - overX, a.y + 0.04, a.z), v3(b.x + overX, b.y + 0.04, b.z), 5, 0.015, [1, 4])
    pts[1].copy(a).setY(a.y + 0.07)
    pts[4].copy(b).setY(b.y + 0.07)
    return { pts, rs: radii(rand, 6, 0.065) }
  })
  const rafters = [-hx, 0, hx].map((x) => {
    const feet = eaves.map((e) => atX(e.pts, x))
    const crotch = v3(x + (rand() - 0.5) * 0.1, (feet[0].y + feet[1].y) / 2 + rise + (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.08)
    return {
      crotch,
      legs: feet.map((f) => {
        const pts = crooked(rand, f.clone().add(v3(0, 0.05, 0)), crotch, 2, 0.02)
        pts.push(crotch.clone().add(crotch.clone().sub(f).multiplyScalar(0.16)))
        return { pts, rs: radii(rand, 4, 0.055) }
      }),
    }
  })
  const ridgeR = 0.06
  const [c0, c1, c2] = rafters.map((r) => r.crotch)
  const ridge = [v3(c0.x - overX, c0.y + 0.02, c0.z), c0.clone(), c1.clone(), c2.clone(), v3(c2.x + overX, c2.y + 0.02, c2.z)]
  for (const p of ridge.slice(1, 4)) p.y += ridgeR
  const ridgeRs = radii(rand, 5, ridgeR)

  // The sheet: per slope a grid running eave to ridge, every column and row half a thatch tile.
  const cols = 2 * Math.max(1, Math.round((2 * (hx + overX)) / 1.6))
  const rows = 2
  const sheets = [-1, 1].map((sz) => {
    const grid = []
    for (let j = 0; j <= rows; j++) {
      const row = []
      for (let i = 0; i <= cols; i++) {
        const x = -hx - overX + (2 * (hx + overX) * i) / cols
        const top = atX(ridge, Math.min(Math.max(x, ridge[0].x), ridge[4].x)).add(v3(0, ridgeR + 0.03, 0))
        const eave = atX(eaves[sz < 0 ? 0 : 1].pts, Math.min(Math.max(x, eaves[sz < 0 ? 0 : 1].pts[0].x), eaves[sz < 0 ? 0 : 1].pts[5].x))
        const lip = eave.clone().add(v3(0, 0.05, sz * overZ)).setY(eave.y + 0.05 - overZ * 0.3)
        const f = 1 - j / rows
        const p = lip.clone().lerp(top, j / rows)
        // Sag between the rafters, and a little flare kicked up at the lip.
        const between = Math.abs(Math.sin((Math.PI * (x + hx)) / hx))
        p.y -= (0.07 * between + (rand() - 0.5) * 0.03) * Math.sin(Math.PI * f) + (j === 0 ? -0.04 : 0)
        row.push(p)
      }
      grid.push(row)
    }
    return grid
  })

  return seat([0, 1].map((t) => {
    const m = new Mesh()
    const sides = SIDES[t]
    for (const p of posts) tube(m, p.pts, p.rs, sides, WOOD)
    for (const e of eaves) tube(m, e.pts, e.rs, sides, WOOD)
    for (const r of rafters) {
      for (const leg of r.legs) tube(m, leg.pts, leg.rs, sides, WOOD)
      if (t === 0) lash(m, r.crotch, v3(1, 0, 0), 0.085, 4)
    }
    if (t === 0) for (const p of posts) lash(m, p.top.clone().add(v3(0, 0.02, 0)), v3(0, 1, 0), 0.11, 4)
    tube(m, ridge, ridgeRs, sides, WOOD)
    sheets.forEach((grid, s) => {
      const sz = s === 0 ? -1 : 1
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
          const pa = grid[j][i], pb = grid[j][i + 1], pc = grid[j + 1][i]
          const n = pb.clone().sub(pa).cross(pc.clone().sub(pa)).normalize()
          if (n.y < 0) n.negate()
          const vs = corners.map(([ci, cj]) => m.vert(grid[cj][ci], n, at(THATCH, (i % 2) * 0.5 + (ci - i) * 0.5, 1 - cj / rows)))
          m.quad(...vs)
        }
      }
      // The fringe hangs off the lip: v = 0 at the straws' tips, 1 at the eave.
      const drop = 0.42
      for (let i = 0; i < cols; i++) {
        const a = grid[0][i], b = grid[0][i + 1]
        const lo = (p) => p.clone().add(v3(0, -drop, sz * 0.08))
        const n = v3(0, 0.2, sz).normalize()
        const u0 = (i % 2) * 0.5, u1 = u0 + 0.5
        m.quad(m.vert(lo(a), n, at(FRINGE, u0, 0)), m.vert(lo(b), n, at(FRINGE, u1, 0)), m.vert(b, n, at(FRINGE, u1, 1)), m.vert(a, n, at(FRINGE, u0, 1)))
      }
    })
    return m.geometry()
  }))
}

/** The trading post's sign: a crooked post with a crossarm, a hemp sack hung from it by a cord. */
function signSack() {
  const rand = mulberry32(11)
  return seat([0, 1].map((t) => {
    const m = new Mesh()
    const sides = [8, 4][t]
    tube(m, crooked(rand, v3(0, 0, 0), v3(0, 2.3, 0), 3, 0.012), radii(rand, 4, 0.07), SIDES[t], WOOD)
    tube(m, crooked(rand, v3(-0.1, 2.12, 0), v3(1.0, 2.12, 0), 2, 0.01, [1]), radii(rand, 3, 0.05), SIDES[t], WOOD)
    tube(m, [v3(0.85, 2.1, 0), v3(0.85, 1.82, 0)], [0.012, 0.012], 3, ROPE, { vSpan: 1, cap: false })
    tube(m, [v3(0.85, 1.84, 0), v3(0.85, 1.7, 0), v3(0.85, 1.45, 0), v3(0.85, 1.2, 0), v3(0.85, 1.12, 0)], [0.03, 0.11, 0.2, 0.17, 0.02], sides, ROPE, { vSpan: 1 })
    if (t === 0) lash(m, v3(0.85, 1.76, 0), v3(0, 1, 0), 0.06, 6)
    return m.geometry()
  }))
}

/** The inn's mailbox: a post with a square wooden box on top, its flag up. */
function mailbox() {
  const rand = mulberry32(13)
  return seat([0, 1].map((t) => {
    const m = new Mesh()
    tube(m, crooked(rand, v3(0, 0, 0), v3(0, 1.0, 0), 2, 0.008), radii(rand, 3, 0.05), SIDES[t], WOOD)
    tube(m, [v3(-0.3, 1.12, 0), v3(0.3, 1.12, 0)], [0.17, 0.17], 4, WOOD, { vSpan: 1 })
    tube(m, [v3(0.28, 1.15, 0.17), v3(0.28, 1.5, 0.17)], [0.015, 0.015], 3, ROPE, { vSpan: 1 })
    tube(m, [v3(0.28, 1.5, 0.17), v3(0.42, 1.5, 0.17)], [0.04, 0.04], 4, ROPE, { vSpan: 1 })
    return m.geometry()
  }))
}

/** The crafted kinds, each to `{ geometries: [fine, coarse], maps, foliage }` in metres. */
const crafted = (build) => async () => {
  assets ??= loadAssets()
  const { map, fish } = await assets
  return { geometries: build(fish), maps: [map, map], foliage: true }
}

export const CRAFTED = {
  'forest-drying-rack': crafted((fish) => rack(fish, RACKS.forest)),
  'swamp-net-rack': crafted((fish) => rack(fish, RACKS.swamp)),
  'jungle-drying-rack': crafted((fish) => rack(fish, RACKS.jungle)),
  'desert-ramada': crafted(() => ramada()),
  'sign-sack': crafted(() => signSack()),
  mailbox: crafted(() => mailbox()),
}
