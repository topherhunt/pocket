import THREE from '../../three-instance.js'
import { mulberry32 } from '../../sim/mathx.js'
import { limbNormal, limbOffset } from './limb.js'
import { fat, thin, zip } from './zip.js'

// What every ragged tree is made of (design/pocket/flora/ragged-trees.md): solid trunks, ribbons that face her for bare limbs, roots and vines, and leaves as connected opaque sheets whose ragged outline is geometry. One tree is one geometry in the prop layout, drawn by `createPropMaterial(tex, { vertexColors: true, limbTurn: true })`.

export const V = (x, y, z) => new THREE.Vector3(x, y, z)
export const UP = Object.freeze(V(0, 1, 0))
const TAU = Math.PI * 2

/** The point a share `t` of the way along a polyline, by length. */
export function along(points, t) {
  const at = [0]; for (let i = 1; i < points.length; i++) at.push(at[i - 1] + points[i].distanceTo(points[i - 1]))
  const want = Math.min(1, Math.max(0, t)) * at[at.length - 1]
  let j = 0; while (j < at.length - 2 && want > at[j + 1]) j++
  return points[j].clone().lerp(points[j + 1], (want - at[j]) / (at[j + 1] - at[j]))
}
const lengthOf = (points) => points.reduce((s, p, i) => s + (i ? p.distanceTo(points[i - 1]) : 0), 0)
/** A direction `azimuth` round the trunk, tilted `rise` (tangent) up. */
export const toward = (azimuth, rise = 0) => V(Math.cos(azimuth), rise, Math.sin(azimuth)).normalize()

// How many points of a bough's spine and of each side's outline a coarse tree keeps between butt and end.
const COARSE = { spine: 1, hem: 3 }
const FOOT_POINT = 0.9

export class Tree {
  /** `coarse` builds the same tree off the same random draws in fewer triangles: its LOD1. */
  constructor(seed, { coarse = false } = {}) {
    this.coarse = coarse
    this.rand = mulberry32(seed)
    this.a = { position: [], normal: [], uvProj: [], color: [], texLayer: [] }
    this.index = []
    /** Per vertex: 0 solid wood, 1 a ribbon, 2 a leaf sheet, 3 hanging moss. */
    this.part = []
    /** Per vertex: the half of its moss it belongs to, 1 or 2, else 0 (moss.js); `mossHalf` is what the moss hung next is given. */
    this.moss = []; this.mossHalf = 0
    /** The line leaves are lit away from; a tree with a bent trunk sets its own. */
    this.axis = (p) => V(0, p.y, 0)
    /** Every dome as a disc and its vertices `[from, to)`, for `shadow`. */
    this.domes = []
  }

  R(a, b) { return a + (b - a) * this.rand() }
  pick(list) { return list[Math.floor(this.rand() * list.length)] }

  vertex(p, n, u, v, shade, layer, tint, part) {
    this.a.position.push(p.x, p.y, p.z); this.a.normal.push(n.x, n.y, n.z); this.a.uvProj.push(u, v)
    this.a.color.push(shade * tint[0], shade * tint[1], shade * tint[2]); this.a.texLayer.push(layer); this.part.push(part); this.moss.push(part === 3 ? this.mossHalf : 0)
    return this.part.length - 1
  }

  /** A crooked line of `n` stretches from `from`: every joint turns up to `kink` radians off the last heading, which `pull(dir, i)` may bend. */
  crook(from, dir, length, n, kink, pull) {
    const out = [from.clone()], d = dir.clone().normalize()
    for (let i = 0; i < n; i++) {
      const side = V(this.R(-1, 1), this.R(-1, 1), this.R(-1, 1)).cross(d).normalize()
      d.applyAxisAngle(side, this.R(0.4, 1) * kink)
      pull?.(d, i); d.normalize()
      out.push(out[i].clone().addScaledVector(d, (length / n) * this.R(0.8, 1.2)))
    }
    return out
  }

  /**
   * Solid wood round `points`, `radii` at each: a trunk or a great limb. `lobes` [count, depth] flutes it, `twist` turns the flutes, radians a metre.
   * `roots` (parts.js rootCrown) draws its foot in the same mesh, one root to a flute, a `round` ring cutting each side in three so its roots come out curved; `skirt` [depth, radius] only runs the foot it has further down. Either foot then draws in to a point, FOOT_POINT of its radius deeper, so no slope shows into it.
   */
  wood(points, radii, { layer, sides = 6, tint = [1, 1, 1], shade = () => 1, lobes, twist = 0, tile = 1, roots, skirt }) {
    if (roots && (roots.each.length !== lobes[0] || sides !== 2 * lobes[0])) throw new Error('ragged tree: a root crown wants one flute a root and two sides a flute')
    const wraps = Math.max(1, Math.round((TAU * Math.max(...radii)) / tile)), foot = roots?.rings ?? []
    if (roots) {
      const top = foot[foot.length - 1].y, keep = points.findIndex((p) => p.y > top + 0.2), line = points
      const centre = (y) => { const h = Math.max(0, y), i = line.findIndex((p) => p.y > h); return line[i - 1].clone().lerp(line[i], (h - line[i - 1].y) / (line[i].y - line[i - 1].y)).setY(y) }
      points = [...foot.map(({ y }) => centre(y)), ...points.slice(keep)]; radii = [...foot.map(({ r }) => r), ...radii.slice(keep)]
    } else if (skirt) { points = [points[0].clone().setY(points[0].y - skirt[0]), ...points]; radii = [skirt[1], ...radii] }
    // Twist and shade both start at ring `base`, the top of the foot.
    const n = points.length, rings = [], base = roots ? foot.length - 1 : skirt ? 1 : 0
    const run0 = -points.slice(0, base).reduce((sum, p, i) => sum + p.distanceTo(points[i + 1]), 0)
    let x = null, run = run0
    for (let i = 0; i < n; i++) {
      const crown = foot[i], t = crown ? UP.clone() : points[Math.min(n - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize()
      x = (x ?? (Math.abs(t.x) < 0.9 ? V(1, 0, 0) : V(0, 0, 1))).clone().addScaledVector(t, -t.dot(x ?? (Math.abs(t.x) < 0.9 ? V(1, 0, 0) : V(0, 0, 1)))).normalize()
      const y = t.clone().cross(x), depth = crown?.depth ?? lobes?.[1]
      if (i) run += points[i].distanceTo(points[i - 1])
      const ring = [], fine = crown?.round ? 3 : 1
      for (let j = 0; j <= sides * fine; j++) {
        const root = crown && roots.at(j / fine, crown), k = root?.side ?? j, wave = root?.wave ?? (lobes ? Math.cos((k / sides) * TAU * lobes[0]) : 0)
        const a = (k / sides) * TAU + Math.max(0, run) * twist + (roots?.turn ?? 0) + (root?.turn ?? 0), flute = lobes ? 1 + depth * wave : 1
        const out = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a))
        ring.push(this.vertex(points[i].clone().addScaledVector(out, radii[i] * flute), out, (k / sides) * wraps, run / tile, shade(Math.max(0, i - base) / (n - 1 - base), flute) * (lobes ? 0.86 + 0.14 * wave : 1), layer, tint, 0))
      }
      rings.push(ring)
    }
    // A coarse trunk keeps every other column, its ridges, and only its foot's lowest and highest rings and its top.
    const step = this.coarse ? 2 : 1, kept = rings.map((_, i) => i).filter((i) => !this.coarse || i === 0 || i === base || i === n - 1)
    kept.slice(1).forEach((hi, at) => {
      const [low, high] = [kept[at], hi].map((i) => rings[i].filter((_, k) => k % step === 0)), a = low.length - 1, b = high.length - 1
      for (let i = 0, j = 0; i < a || j < b;) {
        if (j === b || (i < a && (i + 0.5) / a <= (j + 0.5) / b)) { if (radii[kept[at]] > 0.001) this.index.push(low[i], high[j], low[i + 1]); i++ }
        else { if (radii[hi] > 0.001) this.index.push(low[i], high[j], high[j + 1]); j++ }
      }
    })
    if (!roots && !skirt) return
    const rim = rings[0].filter((_, k) => k % step === 0), deep = FOOT_POINT * radii[0], end = points[0].clone().setY(points[0].y - deep)
    const tip = this.vertex(end, V(0, -1, 0), wraps / 2, (run0 - deep) / tile, shade(0, 1) * 0.7, layer, tint, 0)
    for (let i = 0; i + 1 < rim.length; i++) this.index.push(rim[i], rim[i + 1], tip)
    return end.y
  }

  /** A ribbon along `points` that faces her, `halves` its half width at each; a last half of 0 is a point. Its texture runs in metres: the shader reads uvProj.x as the half width. */
  ribbon(points, halves, { layer, tint = [1, 1, 1], shade = () => 0.42, part = 1 }) {
    let prev = null, run = 0
    points.forEach((p, i) => {
      if (i) run += p.distanceTo(points[i - 1])
      const n = limbNormal(points[Math.min(points.length - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)])), off = limbOffset(n), t = i / (points.length - 1)
      const row = (halves[i] === 0 ? [0] : [-halves[i], halves[i]]).map((x) => this.vertex(p.clone().addScaledVector(off, x), n, x, run, shade(t), layer, tint, part))
      if (prev) { this.index.push(prev[0], prev[1], row[0]); if (row.length > 1) this.index.push(prev[1], row[1], row[0]) }
      prev = row
    })
  }

  /** A ribbon tapering from `half` at its butt to `tip`. */
  limb(points, half, tip, o) { this.ribbon(points, points.map((_, i) => half + (tip - half) * Math.pow(i / (points.length - 1), 0.8)), o) }

  /** A sheet's vertices, lit from the sky side and away from the axis. `uvs` in metres; the texture gets its own turn and place on every sheet. */
  leafVertices(pts, uvs, shades, tris, { layer, tint, sky, outward, part = 2, tile = 1 }) {
    const nrm = pts.map(() => V(0, 0, 0))
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]], f = pts[b].clone().sub(pts[a]).cross(pts[c].clone().sub(pts[a])); if (f.y < 0) f.negate()
      for (const i of [a, b, c]) nrm[i].add(f)
    }
    const turn = this.R(0, TAU), cs = Math.cos(turn) / tile, sn = Math.sin(turn) / tile, du = this.rand(), dv = this.rand(), base = this.part.length
    pts.forEach((p, i) => {
      const n = nrm[i].lengthSq() < 1e-12 ? V(0, 1, 0) : nrm[i].normalize()
      const q = p.clone().sub(this.axis(p)).setY(0); if (q.lengthSq() > 1e-8) q.normalize()
      n.lerp(UP, sky).normalize().addScaledVector(q, outward).normalize()
      const [x, y] = uvs[i]
      this.vertex(p, n, du + x * cs - y * sn, dv + x * sn + y * cs, Math.min(1.25, Math.max(0.08, shades[i])), layer, tint, part)
    })
    this.index.push(...tris.map((i) => i + base))
  }

  /**
   * One bough as one connected sheet: a spine of points, zipped each side to a chain of notch bottoms, with blunt teeth outside it.
   * `hem(side, u)` is the full-width outline, `teeth` a side's count, `cut` how deep ordinary notches go and `split` the rare big ones.
   */
  bough({ spine, hem, teeth, cut, split = [0.45, 0.65], splitChance = 0.2, reach = [1, 1.18], ripple = 0.16, shade, tone = 1, sky = 0.4, outward = 0.3, layer, tint = [1, 1, 1], tile = 1 }) {
    const R = (a, b) => this.R(a, b), base0 = spine[0], run = spine[spine.length - 1].clone().sub(base0).normalize()
    // Texture runs over each half's own flat plane, so a steep fold cannot stretch it.
    const flat = {}; for (const s of [1, -1]) { const d = hem(s, 0.5).sub(base0); flat[s] = d.addScaledVector(run, -d.dot(run)).normalize() }
    const at = [0]; for (let i = 1; i < spine.length; i++) at.push(at[i - 1] + spine[i].distanceTo(spine[i - 1]))
    const L = at[at.length - 1]; for (let i = 0; i < at.length; i++) at[i] /= L
    const ridge = (u) => { let j = 0; while (j < at.length - 2 && u > at[j + 1]) j++; return spine[j].clone().lerp(spine[j + 1], (u - at[j]) / (at[j + 1] - at[j])) }
    const pts = [], uvs = [], sh = [], tris = []
    const add = (p, side, u, edge) => { pts.push(p); const d = p.clone().sub(base0); uvs.push([side ? side * d.dot(flat[side]) : 0, d.dot(run)]); sh.push(shade(u, edge, p) * tone); return pts.length - 1 }
    const last = spine.length - 1, ids = spine.map((p, j) => add(p.clone(), 0, at[j], j === last ? 1 : 0))
    const up = hem(1, 0.5).sub(ridge(0.5)).cross(ridge(0.7).sub(ridge(0.3))); if (up.y < 0) up.negate(); up.normalize()
    for (const side of [1, -1]) {
      const n = Math.max(2, teeth + (this.rand() < 0.3 ? -1 : this.rand() < 0.4 ? 1 : 0))
      const on = (u, t, lift) => { const a = ridge(u), b = hem(side, u), w = a.distanceTo(b); return a.lerp(b, t).addScaledVector(up, lift * w) }
      const us = [0]; for (let i = 1; i < n; i++) us.push(((i + R(-0.24, 0.24)) / n) * 0.93); us.push(1)
      const val = [ids[0]]
      for (let i = 1; i < n; i++) {
        const deep = this.rand() < splitChance, t = 1 - (deep ? R(...split) : R(...cut))
        val.push(add(on(us[i], t, R(-1, 1) * ripple), side, us[i], 0.35 + 0.45 * t * (deep ? 0.6 : 1)))
      }
      val.push(ids[last])
      const face = (a, b, c) => (side > 0 ? tris.push(a, b, c) : tris.push(a, c, b))
      const outline = [ids[0]]
      if (!this.coarse) zip(pts, ids, val, face)
      for (let k = 0; k < n; k++) {
        const du = us[k + 1] - us[k], lift = R(-1, 0.6) * ripple
        const tip = (f, m = 1) => { const u = Math.min(0.97, us[k] + du * f); return add(on(u, R(...reach) * m, lift), side, u, 1) }
        const two = this.rand() < 0.62 && k < n - 1
        // A tooth that comes out as a sliver is drawn again, and left off if it never fills out.
        for (let go = 0; go < 6; go++) {
          const mark = pts.length, x = two ? tip(R(0.2, 0.4), R(0.9, 1)) : tip(R(0.5, 0.85)), y = two ? tip(R(0.72, 0.98)) : x
          const faces = two ? [[val[k], x, y], [val[k], y, val[k + 1]]] : [[val[k], x, val[k + 1]]]
          if (faces.every((f) => fat(pts, ...f) >= 0.07)) { if (!this.coarse) faces.forEach((f) => face(...f)); outline.push(...new Set([x, y])); break }
          pts.length = uvs.length = sh.length = mark
        }
        outline.push(val[k + 1])
      }
      if (this.coarse) zip(pts, thin(pts, ids, COARSE.spine), thin(pts, outline, COARSE.hem), face)
    }
    this.leafVertices(pts, uvs, sh, tris, { layer, tint, sky, outward, tile })
  }

  /** A broadleaf clump: one shallow ragged dome, its top at `at` facing `face`, `r` across [along the limb, across it], its rim `drop` of its radius below. */
  dome({ at, face = UP, heading, r, drop = 0.5, points = 9, cut = [0.78, 0.94], reach = [1.02, 1.2], shade, tone = this.R(0.88, 1.12), sky = 0.35, outward = 0.4, floor = 2.1, layer, tint = [1, 1, 1], tile = 1 }) {
    const n = face.clone().normalize(), x = (heading ?? toward(this.R(0, TAU))).clone().addScaledVector(n, -n.dot(heading ?? V(0, 0, 0)))
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0)
    x.addScaledVector(n, -x.dot(n)).normalize()
    const z = x.clone().cross(n), pts = [], uvs = [], sh = [], tris = [], turn = this.R(0, TAU)
    const add = (a, t, edge) => {
      const c = Math.cos(a) * r[0] * t, s = Math.sin(a) * r[1] * t, p = at.clone().addScaledVector(x, c).addScaledVector(z, s).addScaledVector(n, -drop * ((r[0] + r[1]) / 2) * t * t * this.R(0.85, 1.15))
      p.y = Math.max(floor, p.y); pts.push(p); uvs.push([c, s]); sh.push(shade(t, edge, p) * tone); return pts.length - 1
    }
    const top = add(0, 0, 0), val = []
    const angle = (k) => turn + ((k + this.R(-0.2, 0.2)) / points) * TAU, angles = Array.from({ length: points }, (_, k) => angle(k))
    for (const a of angles) val.push(add(a, this.R(...cut), 0.4))
    for (let k = 0; k < points; k++) {
      const j = (k + 1) % points, a0 = angles[k], a1 = angles[j] + (j ? 0 : TAU)
      tris.push(top, val[j], val[k])
      const tip = (f) => add(a0 + (a1 - a0) * f, this.R(...reach), 1)
      // As a bough's: a sliver is drawn again, and left off if it never fills out.
      const two = this.rand() < 0.6
      for (let go = 0; go < 6; go++) {
        const mark = pts.length, p = two ? tip(this.R(0.12, 0.3)) : tip(this.R(0.3, 0.7)), q = two ? tip(this.R(0.65, 0.88)) : p
        const faces = two ? [[val[k], q, p], [val[k], val[j], q]] : [[val[k], val[j], p]]
        if (faces.every((f) => fat(pts, ...f) >= 0.07)) { faces.forEach((f) => tris.push(...f)); break }
        pts.length = uvs.length = sh.length = mark
      }
    }
    const from = this.part.length
    this.leafVertices(pts, uvs, sh, tris, { layer, tint, sky, outward, tile })
    const size = (r[0] + r[1]) / 2
    this.domes.push({ at: at.clone().addScaledVector(n, -0.35 * drop * size), n, r: size, from, to: this.part.length })
  }

  /** Darkens each dome's leaves by how much of the sky the other domes hide from them, down to `least` where they hide it all. Call it once the crown is whole. */
  shadow(least) {
    const sky = [UP, UP, ...Array.from({ length: 6 }, (_, k) => toward((k * TAU) / 6, 1.1))], { position, color } = this.a
    for (const own of this.domes) for (let i = own.from; i < own.to; i++) {
      const p = V(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]); let open = 0
      for (const d of sky) {
        let light = 1
        for (const o of this.domes) {
          const run = o === own ? -1 : o.at.clone().sub(p).dot(o.n) / d.dot(o.n)
          if (run > 0.1) light *= 1 - Math.min(1, Math.max(0, (1.1 - p.clone().addScaledVector(d, run).distanceTo(o.at) / o.r) / 0.4))
        }
        open += light / sky.length
      }
      for (let k = 0; k < 3; k++) color[i * 3 + k] *= least + (1 - least) * open
    }
  }

  /** Moss hung under `path` as one connected curtain, `drop(t)` metres long: its hem falls to teeth of very different lengths. */
  curtain(path, drop, { layer, tint = [1, 1, 1], step = 0.26, shade = (v) => 0.4 + 0.45 * v, floor = 0.3 }) {
    const L = lengthOf(path), n = Math.max(2, Math.round(L / step)), pts = [], uvs = [], sh = [], tris = []
    const across = path[path.length - 1].clone().sub(path[0]).setY(0).normalize().cross(UP)
    const add = (p, x, v) => { p.y = Math.max(floor, p.y); pts.push(p); uvs.push([x, p.y]); sh.push(shade(v)); return pts.length - 1 }
    const tops = [], vals = []
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = along(path, t), end = i === 0 || i === n
      tops.push(add(p.clone().setY(p.y + 0.03), t * L, 0))
      vals.push(add(p.clone().setY(p.y - drop(t) * (end ? 0.12 : this.R(0.22, 0.5))).addScaledVector(across, this.R(-0.09, 0.09)), t * L, 0.45))
    }
    for (let i = 0; i < n; i++) {
      tris.push(tops[i], vals[i], tops[i + 1], tops[i + 1], vals[i], vals[i + 1])
      const t = (i + this.R(0.35, 0.65)) / n, p = along(path, t), fall = drop(t) * (this.rand() < 0.35 ? this.R(0.85, 1.2) : this.R(0.45, 0.8))
      const low = Math.min(p.y - fall, Math.min(pts[vals[i]].y, pts[vals[i + 1]].y) - 0.18)
      tris.push(vals[i], add(p.setY(low).addScaledVector(across, this.R(-0.14, 0.14)), t * L, 1), vals[i + 1])
    }
    const base = this.part.length, du = this.rand(), dv = this.rand()
    pts.forEach((p, i) => { const q = p.clone().sub(this.axis(p)).setY(0), s = q.dot(across) < 0 ? -1 : 1; this.vertex(p, across.clone().multiplyScalar(0.75 * s).setY(0.65).normalize(), du + uvs[i][0], dv + uvs[i][1], sh[i], layer, tint, 3) })
    this.index.push(...tris.map((i) => i + base))
  }

  /** One hanging tail of moss from `at`, facing her: `half` its widest half width. */
  tassel(at, length, half, o) {
    const s = this.R(-0.12, 0.12), pts = [0, 0.3, 0.68, 1].map((t) => V(at.x + s * t * length, at.y - length * t, at.z + this.R(-0.08, 0.08) * t * length))
    this.ribbon(pts, [half * 0.55, half, half * 0.62, 0], { shade: (t) => 0.34 + 0.22 * t, ...o, part: 3 })
  }

  /** Leaves out the vertices no triangle uses. */
  compact() {
    const at = new Map(), old = this.a, { part, moss } = this
    this.index = this.index.map((i) => { if (!at.has(i)) at.set(i, at.size); return at.get(i) })
    this.part = [...at.keys()].map((i) => part[i]); this.moss = [...at.keys()].map((i) => moss[i])
    this.a = Object.fromEntries(Object.entries(old).map(([k, list]) => { const size = list.length / part.length; return [k, [...at.keys()].flatMap((i) => list.slice(i * size, i * size + size))] }))
  }

  finish() {
    if (this.coarse) this.compact()
    const g = new THREE.BufferGeometry(), n = this.part.length
    for (const [k, size] of [['position', 3], ['normal', 3], ['uvProj', 2], ['color', 3], ['texLayer', 1]]) {
      if (this.a[k].length !== n * size) throw new Error(`ragged tree: ${k} has ${this.a[k].length} values, wants ${n * size}`)
      if (this.a[k].some((x) => !Number.isFinite(x))) throw new Error(`ragged tree: ${k} holds a number that is not finite`)
      g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], size))
    }
    if (this.moss.some((half) => half)) g.setAttribute('aMoss', new THREE.Float32BufferAttribute(this.moss, 1))
    g.setIndex(this.index)
    g.computeBoundingBox(); g.computeBoundingSphere()
    g.userData.part = this.part
    return g
  }
}
