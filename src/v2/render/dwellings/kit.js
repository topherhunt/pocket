// The shared kit of the nonhuman peoples' dwellings (design/pocket/peoples/dwellings.md): the Leafkin house's mesher and primitives (render/house-exterior.js), the dwelling materials, and `Build`, the one place a settlement's solid and glass meshes are written and finished. Settlement-local metres: origin at the site's (x, z) and ground height, y up, a frame's +x its door. Three comes only through finish and mergeBuilt.
import THREE from '../../../three-instance.js'
import { LAYER } from '../../../textures.js'
import { mulberry32 } from '../../../sim/mathx.js'
import { Mesher, TAU, add, basis, block, cross, finish, jit, lathe, lerp, log, mat, mul, noise3, norm, panel, pebble, put, rot, scaled, slab, sub, tip, torus, tube } from '../house-exterior.js'

export { TAU, add, basis, jit, lathe, lerp, log, mat, mul, norm, pebble, put, rot, scaled, sub, tip, torus, tube }

// One value per tint, over the building layers' mid-grey tiles: a tint only darkens, so a light material runs above 1.
export const MAT = {
  stone: mat(LAYER.STONE, [1.5, 1.45, 1.35], 1),
  cliff: mat(LAYER.STONE, [1.2, 1.15, 1.1], 1),
  slate: mat(LAYER.STONE, [0.8, 0.8, 0.9]),
  basalt: mat(LAYER.STONE, [0.3, 0.3, 0.36]),
  jet: mat(LAYER.PLASTER, [0.1, 0.1, 0.13]),
  redrock: mat(LAYER.STONE, [1.9, 1.25, 0.95], 1),
  wood: mat(LAYER.TIMBER_HEWN, [1.5, 1.3, 1.05]),
  grey: mat(LAYER.TIMBER_HEWN, [1.2, 1.15, 1.05]),
  dark: mat(LAYER.TIMBER_HEWN, [0.65, 0.52, 0.42]),
  plank: mat(LAYER.TIMBER_PLANK, [1.5, 1.3, 1.0]),
  wetplank: mat(LAYER.TIMBER_PLANK, [0.7, 0.68, 0.55], 1),
  beam: mat(LAYER.TIMBER_BEAM, [0.95, 0.82, 0.68]),
  pale: mat(LAYER.TIMBER_BEAM, [1.7, 1.6, 1.4]),
  blackwood: mat(LAYER.TIMBER_BEAM, [0.22, 0.2, 0.22]),
  cord: mat(LAYER.TIMBER_BEAM, [0.95, 0.82, 0.58]),
  straw: mat(LAYER.THATCH, [1.15, 1.05, 0.8]),
  reed: mat(LAYER.THATCH, [0.78, 0.82, 0.55]),
  rustThatch: mat(LAYER.THATCH, [1.7, 0.7, 0.4]),
  creamThatch: mat(LAYER.THATCH, [1.9, 1.7, 1.35]),
  cream: mat(LAYER.PLASTER, [1.7, 1.55, 1.25]),
  rust: mat(LAYER.PLASTER, [1.9, 0.75, 0.4]),
  bone: mat(LAYER.PLASTER, [1.8, 1.7, 1.45]),
  snow: mat(LAYER.PLASTER, [1.9, 2.0, 2.1]),
  frost: mat(LAYER.PLASTER, [0.7, 1.3, 2.1]),
  egg: mat(LAYER.PLASTER, [1.3, 1.22, 1.05]),
  clay: mat(LAYER.DIRT, [1.2, 0.86, 0.66]),
  moss: mat(LAYER.MOSS, [0.8, 0.95, 0.6]),
  dirt: mat(LAYER.DIRT, [0.7, 0.6, 0.48]),
  glow: mat(0, [1, 1, 1]),
}
// The tallest rise of a stair's tread: under WALK.reach (1.2 m), comfortable for a person.
const RISE = 0.42
export const FLOWERS = [[1.45, 0.45, 0.5], [1.4, 1.1, 0.4], [0.9, 0.6, 1.4], [1.4, 0.8, 0.95], [1.4, 1.35, 1.2]]
const flower = (k) => mat(LAYER.PLASTER, FLOWERS[k % FLOWERS.length])

/** A settlement under construction: `m` the solid mesh, `g` the glass, `rng` the seeded dice, and the ground as the dwellings see it. `site` is the siting's `{ x, y, z, seed }`; `ground(x, z)` and `level(x, z)` (the water's surface, or null) take world metres. */
export class Build {
  constructor(site, ctx) {
    this.site = site
    this.m = new Mesher()
    this.g = new Mesher()
    this.rng = mulberry32(site.seed)
    this.ctx = ctx
    // What the build reports: solid boxes for the walker, footprints for the siting gate, lamps, and the inhabitants.
    this.stones = []
    this.footprints = []
    this.folk = []
    this.lamps = []
    this.doors = []
    this.extraSolid = []
    this.extraGlass = []
  }

  /** The ground at settlement-local (lx, lz), local y. */
  gy(lx, lz) { return this.ctx.ground(this.site.x + lx, this.site.z + lz) - this.site.y }

  /** The water's surface at (lx, lz), local y, or null. */
  wy(lx, lz) {
    const l = this.ctx.level(this.site.x + lx, this.site.z + lz)
    return l === null ? null : l - this.site.y
  }

  /** The lowest and highest ground over the disc `r` about (lx, lz). */
  span(lx, lz, r) {
    let lo = this.gy(lx, lz), hi = lo
    for (const f of [0.5, 1]) for (let k = 0; k < 12; k++) {
      const h = this.gy(lx + Math.cos((k / 12) * TAU) * r * f, lz + Math.sin((k / 12) * TAU) * r * f)
      if (h < lo) lo = h
      if (h > hi) hi = h
    }
    return { lo, hi }
  }

  /** A frame at (lx, y, lz) whose +x points at yaw `yaw`. */
  frame(lx, y, lz, yaw) { return basis([lx, y, lz], [Math.cos(yaw), 0, Math.sin(yaw)]) }

  box(F, h, mt, opts = {}) { block(this.m, this.rng, F, h, mt, opts) }

  /** A solid box the walker meets (`tag` names a part for the gates), on the frame's footprint (half extents hx, hz along its x, z), from y0 to y1. `s` is the negated sine: Settlements.columnAt tests along x as dx * c - dz * s. */
  stone(F, hx, hz, y0, y1, tag = null) {
    const o = F.o, yaw = Math.atan2(F.ax[2], F.ax[0])
    this.stones.push({ x: this.site.x + o[0], z: this.site.z + o[2], hx, hz, r: 0, c: Math.cos(yaw), s: -Math.sin(yaw), y0: this.site.y + y0, y1: this.site.y + y1, tag })
  }

  /** A solid disc the walker meets (a terrace she stands on): radius r about (lx, lz), from y0 to y1. */
  disc(lx, lz, r, y0, y1) {
    this.stones.push({ x: this.site.x + lx, z: this.site.z + lz, hx: r, hz: r, r, c: 1, s: 0, y0: this.site.y + y0, y1: this.site.y + y1, tag: 'terrace' })
  }

  /** The bearing about the origin at which the ground at radius `rc` is lowest while still a slope a person walks up (under 30 degrees along 2 m of the radius and of the arc): where a stair up a drum's wall has the most to climb. */
  footBearing(rc) {
    let best = null, low = Infinity
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * TAU, c = Math.cos(a), s = Math.sin(a)
      const g = this.gy(c * rc, s * rc)
      const rad = Math.abs(this.gy(c * (rc + 2), s * (rc + 2)) - g) / 2, arc = Math.abs(this.gy(c * rc - s * 2, s * rc + c * 2) - g) / 2
      if (g < low && Math.max(rad, arc) < 0.58) { low = g; best = a }
    }
    if (best === null) throw new Error(`Build.footBearing: no walkable ground at radius ${rc} about ${this.site.id}`)
    return best
  }

  /** A stair winding round a drum from the ground at bearing `a0` up to `top`, treads `w` wide about radius `rc` and `run` long, each risen at most RISE m and turning the way the ground falls. A plank tread (`thick`) hangs `thick` m under its top; without it the tread is a block down to the ground. Every tread is a walker box tagged 'stair'; a disc is tagged 'terrace'. Returns `[{ lx, lz, a, y1 }]` per tread. */
  stair(rc, a0, top, { w, run, mt, thick = null }) {
    const at = (a, r = rc) => this.gy(Math.cos(a) * r, Math.sin(a) * r)
    const g0 = Math.min(at(a0), top - 0.4)
    const n = Math.max(3, Math.ceil((top - g0) / RISE))
    const dir = at(a0 + 0.3) <= at(a0 - 0.3) ? 1 : -1
    const treads = []
    for (let k = 0; k < n; k++) {
      const a = a0 + (dir * run * (k + 0.5)) / rc
      const lx = Math.cos(a) * rc, lz = Math.sin(a) * rc
      const y1 = g0 + ((top - g0) * (k + 1)) / n
      const y0 = thick === null ? Math.min(at(a), at(a, rc - w / 2), at(a, rc + w / 2)) - 0.3 : y1 - thick - 0.2
      const F = this.frame(lx, (y0 + y1) / 2, lz, a + Math.PI / 2)
      this.box(F, [run / 2 + 0.04, (y1 - y0) / 2, w / 2], mt, { sides: 4, bevel: 0.03, crook: 0.01 })
      this.stone(F, run / 2 + 0.04, w / 2, y0, y1, 'stair')
      if (k % 3 === 1) this.foot(lx, lz, 1.9)
      treads.push({ lx, lz, a, y1 })
    }
    return treads
  }

  /** An enterable door on frame F's x = d plane (its outward normal the frame's +x, its foot at F's y): `kind` is the interior's name, `variant` picks its roll, `w` x `h` the leaf, `size` the exterior's footprint numbers the room follows. World metres once `result` has run. */
  door(F, d, w, h, kind, variant = 0, size = {}) {
    const o = F.o, nx = F.ax[0], nz = F.ax[2]
    this.doors.push({ id: `${this.site.id}:${this.doors.length}`, people: this.site.people, kind, variant, seed: this.site.seed * 31 + this.doors.length, x: this.site.x + o[0] + nx * d, y: this.site.y + o[1], z: this.site.z + o[2] + nz * d, nx, nz, w, h, ...size })
  }

  /** A footprint the gate keeps within the disc: (lx, lz) and radius. */
  foot(lx, lz, r) { this.footprints.push({ x: this.site.x + lx, z: this.site.z + lz, r }) }

  /** A straight log from `a` to `b`. */
  beam(a, b, r, mt, sides = 5) { tube(this.m, [a, b], [r, r], mt, { sides }) }

  /** A rope or cord from `a` to `b` hanging `sag` m at its middle. */
  rope(a, b, sag, r, mt = MAT.cord) {
    const pts = [], radii = []
    for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]); radii.push(r) }
    tube(this.m, pts, radii, mt, { sides: 4 })
  }

  /** A post standing from the ground (or `y0`) at (lx, lz) up to `y1`. */
  post(lx, lz, y1, r, mt, y0 = null) {
    const lo = y0 === null ? this.gy(lx, lz) - 0.5 : y0
    tube(this.m, [[lx, lo, lz], [lx, y1, lz]], [r * 1.12, r], mt, { sides: 6 })
  }

  /** A rubble drum of radius r from the lowest ground about it up to `top`, tapering a little. */
  plinth(lx, lz, r, top, mt = MAT.stone, segs = 12) {
    const { lo } = this.span(lx, lz, r)
    lathe(this.m, basis([lx, 0, lz], [1, 0, 0]), [[r * 1.02, lo - 0.4], [r * 1.02, top - 0.12], [r, top], [0, top]], mt, { segs })
  }

  /** A cone or dome: `prof` [[r, y]] turned about a vertical at (lx, y, lz). */
  turn(lx, y, lz, prof, mt, opts = {}) { lathe(this.m, basis([lx, y, lz], [1, 0, 0]), prof, mt, opts) }

  /** A flat polygon of 3D points `pts` (convex), facing `hint`, filled by a fan from its centre; with `uvs` it keeps them instead of being box-projected. */
  poly(pts, hint, mt, m = this.m, uvs = null) {
    const n = pts.length
    const c = pts.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / n)
    const cuv = uvs && [uvs.reduce((s, u) => s + u[0], 0) / n, uvs.reduce((s, u) => s + u[1], 0) / n]
    const ci = m.v(c, hint, mt, cuv)
    const ids = pts.map((p, i) => m.v(p, hint, mt, uvs && uvs[i]))
    for (let i = 0; i < n; i++) m.tri(ci, ids[i], ids[(i + 1) % n])
  }

  /** A gabled roof over a span of half sizes (hx along the ridge, hz across) with its eave on the frame's y = 0: two slabs meeting at the ridge `rise` up, overhanging `ov` past the eave and the gable ends. The gable end walls are gableEnd's. */
  gable(F, hx, hz, rise, ov, mt, thick = 0.07) {
    const Lc = Math.hypot(hz, rise)
    for (const s of [-1, 1]) {
      const d = norm(add(mul(F.az, s * hz), mul(F.ay, -rise)))
      const n = mul(norm(cross(d, F.ax)), s)
      const ridge = add(F.o, F.ay, rise), end = add(add(F.o, F.az, s * hz), d, ov)
      const o = add(mul(add(ridge, end), 0.5), n, thick)
      this.box({ o, ax: F.ax, ay: n, az: d }, [hx + ov, thick, (Lc + ov) / 2 + 0.03], mt, { sides: 4, bevel: 0.03, crook: 0.015 })
    }
  }

  /** A pointed gable wall: the triangle from half width hz at y 0 up `rise`, on the frame's x = d plane. */
  gableEnd(F, d, hz, rise, mt) {
    this.poly([put(F, d, 0, -hz), put(F, d, 0, hz), put(F, d, rise, 0)], F.ax, mt)
  }

  /** An arched door `w` x `h` on the frame's x = d plane: a dark leaf in a round timber frame. */
  arch(F, d, w, h, frame, leaf, fr = 0.09) {
    const hs = h - w / 2, pts = [[-w / 2, 0], [-w / 2, hs]]
    for (let k = 1; k < 8; k++) { const a = (Math.PI * k) / 8; pts.push([-Math.cos(a) * (w / 2), hs + Math.sin(a) * (w / 2)]) }
    pts.push([w / 2, hs], [w / 2, 0])
    this.poly(pts.map(([lat, up]) => put(F, d + 0.02, up, lat)), F.ax, leaf)
    tube(this.m, pts.map(([lat, up]) => put(F, d + 0.06, up, lat)), pts.map(() => fr), frame, { sides: 5 })
  }

  /** A feather: a flat leaf `len` long and `w` wide up the frame's y axis. */
  feather(F, len, w, mt) {
    lathe(this.m, scaled(F, [1, 1, 0.18]), [[0, 0], [w, len * 0.3], [w * 0.7, len * 0.75], [0, len]], mt, { segs: 6 })
  }

  /** A lit window: a rectangle of glass `w` x `h` on the frame's x = d plane, its foot at y. */
  glass(F, d, y, w, h) {
    this.poly([put(F, d, y, -w / 2), put(F, d, y, w / 2), put(F, d, y + h, w / 2), put(F, d, y + h, -w / 2)], F.ax, MAT.glow, this.g, [[0, 0], [1, 0], [1, 1], [0, 1]])
  }

  /** The build as the renderer and the gate take it: both geometries, the walker's boxes, the footprints, the lamps, the enterable doors and the folk, `folk` entries in local metres turned to world ones. */
  result(warp) {
    const { geometry, glow } = this.finish(warp, this.extraSolid, this.extraGlass)
    const folk = this.folk.map((f) => ({ ...f, people: this.site.people, x: this.site.x + f.x, y: this.site.y + f.y, z: this.site.z + f.z }))
    return { geometry, glow, stones: this.stones, footprints: this.footprints, lamps: this.lamps, doors: this.doors, folk, triangles: geometry.index.count / 3 + (glow ? glow.index.count / 3 : 0) }
  }

  /** The finished solid and glass geometries about the site origin, `warp` bending every vertex. */
  finish(warp, extraSolid = [], extraGlass = []) {
    const noop = (p) => p
    const w = warp ?? noop
    const solid = finish(this.m, w, this.site.seed, false)
    const glow = this.g.count ? finish(this.g, w, this.site.seed, true) : null
    return { geometry: extraSolid.length ? mergeBuilt([{ geometry: solid }, ...extraSolid], false) : solid, glow: glow === null && !extraGlass.length ? null : extraGlass.length ? mergeBuilt([...(glow ? [{ geometry: glow }] : []), ...extraGlass], true) : glow }
  }
}

/** A gentle low-frequency bend over everything, so no wall is true. `amp` metres. */
export function warpFor(seed, amp) {
  const nx = noise3(seed + 5), ny = noise3(seed + 9), nz = noise3(seed + 13)
  return (p) => [p[0] + nx(p[0] * 0.17, p[1] * 0.17, p[2] * 0.17) * amp, p[1] + ny(p[0] * 0.17, p[1] * 0.17, p[2] * 0.17) * amp * 0.5, p[2] + nz(p[0] * 0.17, p[1] * 0.17, p[2] * 0.17) * amp]
}

/** `parts` (each `{ geometry, x, y, z, yaw }`, a missing placement the origin) merged into one BufferGeometry of the first's attributes, each turned `yaw` about y (its +x towards (cos yaw, sin yaw)) and moved to (x, y, z). `glow` merges the glass layout (position, normal, uv) instead of the prop material's. */
export function mergeBuilt(parts, glow) {
  const names = glow ? ['position', 'normal', 'uv'] : ['position', 'normal', 'uvProj', 'texLayer', 'color']
  let nv = 0, ni = 0
  for (const p of parts) { nv += p.geometry.getAttribute('position').count; ni += p.geometry.index.count }
  const out = {}
  for (const n of names) out[n] = new Float32Array(nv * parts[0].geometry.getAttribute(n).itemSize)
  const index = new Uint32Array(ni)
  let vo = 0, io = 0
  for (const p of parts) {
    const geo = p.geometry, cnt = geo.getAttribute('position').count
    const yaw = p.yaw ?? 0, c = Math.cos(yaw), s = Math.sin(yaw), x0 = p.x ?? 0, y0 = p.y ?? 0, z0 = p.z ?? 0
    for (const n of names) {
      const a = geo.getAttribute(n), size = a.itemSize
      for (let i = 0; i < cnt; i++) {
        if (n === 'position' || n === 'normal') {
          const x = a.getX(i), y = a.getY(i), z = a.getZ(i)
          const o = (vo + i) * 3
          out[n][o] = x * c - z * s + (n === 'position' ? x0 : 0)
          out[n][o + 1] = y + (n === 'position' ? y0 : 0)
          out[n][o + 2] = x * s + z * c + (n === 'position' ? z0 : 0)
        } else for (let k = 0; k < size; k++) out[n][(vo + i) * size + k] = a.array[i * size + k]
      }
    }
    for (let i = 0; i < geo.index.count; i++) index[io + i] = geo.index.array[i] + vo
    vo += cnt
    io += geo.index.count
  }
  const g = new THREE.BufferGeometry()
  for (const n of names) g.setAttribute(n, new THREE.BufferAttribute(out[n], parts[0].geometry.getAttribute(n).itemSize))
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? index : Uint16Array.from(index), 1))
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

export { flower, slab, panel, block }
