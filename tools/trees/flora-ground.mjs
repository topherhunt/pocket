// Writes the jungle's ground flora to public/flora/ (<id>.bin, <id>-0.webp, and their rows in flora.json),
// built entirely in code: no art is generated and no browser runs. Each species is one small solid mesh
// (a foot on the origin, metres) with one painted 128 px layer; vertex colour tints the layer, so the
// glow at a trumpet's throat or a fiddlehead's tip is geometry, not a second draw.
//
//   node tools/trees/flora-ground.mjs
//
// The bin layout is src/props/flora-bank.js's; the layers are registered in src/textures.js FLORA_LAYERS.
// design/pocket/flora/species.md "Jungle ground" says what each plant is.

import { deflateSync } from 'node:zlib'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { encodeMap } from '../mesh/adaptive/stamp.mjs'

const OUT = resolve(import.meta.dirname, '../../public/flora')
const PX = 128
const TAU = Math.PI * 2

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const lerp = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const clamp01 = (x) => Math.max(0, Math.min(1, x))
const mix = (a, b, t) => a + (b - a) * t

/** Indexed triangles with smooth normals worked out from the faces at the end. */
class Mesh {
  constructor() { this.p = []; this.uv = []; this.c = []; this.i = [] }
  vert(p, uv, c = [1, 1, 1]) { this.p.push(p); this.uv.push(uv); this.c.push(c); return this.p.length - 1 }
  tri(a, b, d) { this.i.push(a, b, d) }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d) }
  /** A tube through `spine`, ring k of radius `r(k / (n - 1))` and tint `tint(t)`, u round and v along `vRange`. */
  tube(spine, r, { sides = 5, uv = [0, 1], vRange = [0, 1], tint = () => [1, 1, 1] } = {}) {
    const n = spine.length
    let side = unit(cross(unit(add(spine[1], mul(spine[0], -1))), Math.abs(spine[1][1] - spine[0][1]) > 0.9 * Math.hypot(...add(spine[1], mul(spine[0], -1))) ? [1, 0, 0] : [0, 1, 0]))
    const rings = []
    for (let k = 0; k < n; k++) {
      const t = unit(add(spine[Math.min(k + 1, n - 1)], mul(spine[Math.max(k - 1, 0)], -1)))
      side = unit(add(side, mul(t, -(side[0] * t[0] + side[1] * t[1] + side[2] * t[2]))))
      const up = cross(t, side)
      const ring = []
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU
        const d = add(mul(side, Math.cos(a)), mul(up, Math.sin(a)))
        ring.push(this.vert(add(spine[k], mul(d, r(k / (n - 1)))), [mix(uv[0], uv[1], j / sides), mix(vRange[0], vRange[1], k / (n - 1))], tint(k / (n - 1))))
      }
      rings.push(ring)
    }
    for (let k = 0; k < n - 1; k++) for (let j = 0; j < sides; j++) this.quad(rings[k][j], rings[k][j + 1], rings[k + 1][j + 1], rings[k + 1][j])
    return rings
  }
  /**
   * A leaf blade along `spine`: width `w(t)`, folded about its midrib by `fold`, across direction `side`.
   * u runs 0..1 edge to edge on `uRange`, v along `vRange`.
   */
  blade(spine, side, w, { fold = 0.2, uRange = [0, 1], vRange = [0, 1], tint = () => [1, 1, 1] } = {}) {
    const n = spine.length
    const rows = []
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1)
      const tan = unit(add(spine[Math.min(k + 1, n - 1)], mul(spine[Math.max(k - 1, 0)], -1)))
      const s = unit(add(side, mul(tan, -(side[0] * tan[0] + side[1] * tan[1] + side[2] * tan[2]))))
      const up = cross(s, tan)
      const half = w(t) / 2, c = tint(t), v = mix(vRange[0], vRange[1], t)
      rows.push([
        this.vert(add(add(spine[k], mul(s, -half)), mul(up, half * fold)), [uRange[0], v], c),
        this.vert(spine[k], [mix(uRange[0], uRange[1], 0.5), v], c),
        this.vert(add(add(spine[k], mul(s, half)), mul(up, half * fold)), [uRange[1], v], c),
      ])
    }
    for (let k = 0; k < n - 1; k++) for (let j = 0; j < 2; j++) this.quad(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j])
  }
  normals() {
    const nrm = this.p.map(() => [0, 0, 0])
    for (let f = 0; f < this.i.length; f += 3) {
      const [a, b, c] = [this.i[f], this.i[f + 1], this.i[f + 2]]
      const n = cross(add(this.p[b], mul(this.p[a], -1)), add(this.p[c], mul(this.p[a], -1)))
      for (const v of [a, b, c]) nrm[v] = add(nrm[v], n)
    }
    return nrm.map((n) => (Math.hypot(...n) ? unit(n) : [0, 1, 0]))
  }
}

/** The curve `at(t)` sampled `n` times. */
const curve = (n, at) => Array.from({ length: n }, (_, k) => at(k / (n - 1)))

// ---- painting -------------------------------------------------------------------------------------

/** A PX x PX RGBA layer from `fn(u, v, rand) -> [r, g, b]` (0-255); v = 0 is the top row. */
function paint(fn, seed) {
  const rand = mulberry32(seed)
  const buf = Buffer.alloc(PX * PX * 4)
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    const [r, g, b] = fn((x + 0.5) / PX, (y + 0.5) / PX, rand)
    buf.set([r, g, b, 255].map((q) => Math.max(0, Math.min(255, Math.round(q)))), (y * PX + x) * 4)
  }
  return buf
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function png(rgba) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(data.length); head.write(type, 4, 'latin1')
    const tail = Buffer.alloc(4)
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])))
    return Buffer.concat([head, data, tail])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(PX, 0); ihdr.writeUInt32BE(PX, 4); ihdr[8] = 8; ihdr[9] = 6
  const raw = Buffer.alloc((PX * 4 + 1) * PX)
  for (let y = 0; y < PX; y++) rgba.copy(raw, y * (PX * 4 + 1) + 1, y * PX * 4, (y + 1) * PX * 4)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const ramp = (stops, t) => {
  const x = clamp01(t) * (stops.length - 1), k = Math.min(Math.floor(x), stops.length - 2)
  return lerp(stops[k], stops[k + 1], x - k)
}
const speck = (rand, amt) => 1 + (rand() - 0.5) * amt

// ---- species --------------------------------------------------------------------------------------

/**
 * Trumpetbloom: arching stalks that each nod a flared trumpet, hot pink at the rim into a pale gold throat, over
 * a rosette of dark blades. Layer: top half the trumpet (v 0 rim .. 0.5 throat), bottom half leaf and stalk green.
 */
function trumpetbloom() {
  const m = new Mesh(), rand = mulberry32(11)
  const stalks = 4
  for (let s = 0; s < stalks; s++) {
    const yaw = (s / stalks) * TAU + rand() * 0.6, lean = 0.28 + rand() * 0.22, h = 0.55 + rand() * 0.3
    const out = [Math.cos(yaw), 0, Math.sin(yaw)]
    const spine = curve(8, (t) => add(mul(out, lean * t * t * 0.9 + 0.03), [0, h * Math.sin(t * Math.PI * 0.5) * 0.98, 0]))
    m.tube(spine, (t) => 0.014 - 0.005 * t, { vRange: [0.6, 0.95], uv: [0.55, 0.95] })
    const tip = spine[7], tan = unit(add(spine[7], mul(spine[6], -1)))
    // The trumpet opens along a heading that nods from the stalk's tip toward the outside and down.
    const head = unit(add(add(mul(tan, 0.5), mul(out, 0.7)), [0, -0.45, 0]))
    const bell = curve(5, (t) => add(tip, mul(head, 0.3 * t)))
    const radii = [0.012, 0.035, 0.07, 0.115, 0.15]
    const wave = rand() * TAU
    const rings = m.tube(bell, (t) => radii[Math.round(t * 4)], { sides: 8, vRange: [0.46, 0.04], uv: [0, 1], tint: () => [1, 1, 1] })
    for (let j = 0; j <= 8; j++) m.p[rings[4][j]] = add(m.p[rings[4][j]], mul(head, 0.03 * Math.sin(j * 1.57 + wave)))
  }
  for (let b = 0; b < 5; b++) {
    const yaw = (b / 5) * TAU + rand() * 0.5, len = 0.42 + rand() * 0.18
    const out = [Math.cos(yaw), 0, Math.sin(yaw)]
    const spine = curve(5, (t) => add(mul(out, len * t * 0.95), [0, len * 0.5 * Math.sin(t * Math.PI * 0.8), 0]))
    m.blade(spine, cross(out, [0, 1, 0]), (t) => 0.2 * Math.sin(Math.PI * (0.15 + 0.85 * t)) ** 0.7, { fold: 0.25, uRange: [0.05, 0.45], vRange: [0.55, 1] })
  }
  const tex = paint((u, v, r) => {
    if (v < 0.5) { // trumpet: pink rim, orange mid, glowing gold-white throat; veins fan out from the throat
      const t = v / 0.5
      const vein = 1 - 0.22 * Math.max(0, Math.sin(u * TAU * 16)) * (1 - t)
      return mul(ramp([[255, 40, 150], [255, 90, 120], [255, 170, 60], [255, 238, 150], [255, 252, 220]], t), vein * speck(r, 0.06))
    }
    if (u < 0.5) { const vein = 1 - 0.5 * Math.exp(-(((u - 0.25) * 28) ** 2)); return mul([60, 175, 70], vein * speck(r, 0.2)) }
    return mul([60, 150, 55], speck(r, 0.15))
  }, 21)
  return { id: 'trumpetbloom-1', m, tex }
}

/**
 * Flamebract: a tall stalk of boat-shaped bracts stacked alternately, red-orange to a yellow tip, over big
 * banana-green leaves. Layer: top 0.6 the bract (v 0 tip .. 0.6 base), below leaf green.
 */
function flamebract() {
  const m = new Mesh(), rand = mulberry32(5)
  const spine = curve(9, (t) => [0.06 * Math.sin(t * 3), 1.45 * t, 0.05 * Math.cos(t * 2.4)])
  m.tube(spine, (t) => 0.024 - 0.012 * t, { vRange: [0.7, 0.95], uv: [0.1, 0.4] })
  const bracts = 7
  for (let k = 0; k < bracts; k++) {
    const t = 0.35 + 0.62 * (k / (bracts - 1))
    const at = Math.min(8, Math.round(t * 8)), base = spine[at]
    const yaw = k * 2.4 + 0.3
    const out = [Math.cos(yaw), 0, Math.sin(yaw)], side = cross(out, [0, 1, 0])
    const L = 0.46 - 0.2 * (k / bracts), Wd = 0.11 - 0.03 * (k / bracts)
    const tipP = add(add(base, mul(out, L * 0.8)), [0, L * 0.5, 0])
    const midP = add(add(base, mul(out, L * 0.4)), [0, L * 0.1, 0])
    const keel = add(midP, [0, -Wd * 0.45, 0])
    const bV = (p, uv, tint) => m.vert(p, uv, tint)
    const B = bV(base, [0.5, 0.58], [1, 1, 1])
    const Lf = bV(add(midP, mul(side, -Wd)), [0.12, 0.3], [1, 1, 1])
    const Rt = bV(add(midP, mul(side, Wd)), [0.88, 0.3], [1, 1, 1])
    const K = bV(keel, [0.5, 0.32], [0.85, 0.85, 0.85])
    const T = bV(tipP, [0.5, 0.02], [1, 1, 1])
    m.tri(B, Lf, K); m.tri(B, K, Rt); m.tri(Lf, T, K); m.tri(K, T, Rt)
  }
  for (let b = 0; b < 4; b++) {
    const yaw = (b / 4) * TAU + rand() * 0.6, len = 0.75 + rand() * 0.25
    const out = [Math.cos(yaw), 0, Math.sin(yaw)]
    const sp = curve(6, (t) => add(mul(out, len * t * 0.7 + 0.04), [0, len * 0.85 * Math.sin(t * Math.PI * 0.62), 0]))
    m.blade(sp, cross(out, [0, 1, 0]), (t) => 0.25 * Math.sin(Math.PI * (0.1 + 0.9 * t)) ** 0.6, { fold: 0.3, uRange: [0.05, 0.95], vRange: [0.62, 0.98] })
  }
  const tex = paint((u, v, r) => {
    if (v < 0.6) {
      const t = v / 0.6, rib = 1 - 0.3 * Math.exp(-(((u - 0.5) * 14) ** 2))
      return mul(ramp([[255, 225, 70], [255, 120, 30], [235, 40, 28], [175, 20, 30]], t), rib * speck(r, 0.08))
    }
    const vein = 1 - 0.35 * Math.exp(-(((u - 0.5) * 20) ** 2))
    return mul([80, 190, 60], vein * speck(r, 0.18))
  }, 22)
  return { id: 'flamebract-1', m, tex }
}

/**
 * Fiddlecrown: a clump of fiddleheads, each a stem rising to a tight curl whose last stretch is a cold
 * glowing cyan, over a ring of low fronds. Layer: u across, v along the head (0 stem foot .. 1 tip).
 */
function fiddlecrown() {
  const m = new Mesh(), rand = mulberry32(8)
  const heads = 5
  for (let k = 0; k < heads; k++) {
    const yaw = (k / heads) * TAU + rand() * 0.5, off = k === 0 ? 0 : 0.1 + rand() * 0.12
    const h = 0.38 + rand() * 0.22, cr = 0.1 + rand() * 0.05
    const dir = [Math.cos(yaw), 0, Math.sin(yaw)], base = mul(dir, off)
    const spine = curve(14, (t) => {
      if (t < 0.55) return add(add(base, mul(dir, 0.06 * (t / 0.55) ** 2)), [0, h * (t / 0.55), 0])
      const a = ((t - 0.55) / 0.45) * 2.3 * Math.PI, r = cr * (1 - 0.65 * (t - 0.55) / 0.45)
      return add(add(base, mul(dir, 0.06 + cr - r * Math.cos(a))), [0, h + r * Math.sin(a), 0])
    })
    m.tube(spine, (t) => 0.026 * (1 - 0.7 * t) + 0.006, { sides: 5, vRange: [0.02, 0.98], uv: [0.1, 0.9] })
  }
  for (let b = 0; b < 6; b++) {
    const yaw = (b / 6) * TAU + rand() * 0.5, len = 0.32 + rand() * 0.12
    const out = [Math.cos(yaw), 0, Math.sin(yaw)]
    const sp = curve(5, (t) => add(mul(out, len * t + 0.03), [0, len * 0.55 * Math.sin(t * Math.PI * 0.75), 0]))
    m.blade(sp, cross(out, [0, 1, 0]), (t) => 0.11 * Math.sin(Math.PI * (0.1 + 0.9 * t)) ** 0.7, { fold: 0.3, uRange: [0.4, 0.6], vRange: [0.05, 0.5] })
  }
  const tex = paint((u, v, r) => {
    const t = v
    const c = ramp([[40, 110, 40], [100, 190, 50], [170, 235, 90], [140, 255, 220], [210, 255, 255]], t < 0.6 ? t * 0.7 : 0.42 + (t - 0.6) * 1.45)
    return mul(c, (1 - 0.15 * Math.abs(u - 0.5) * 2) * speck(r, 0.1))
  }, 23)
  return { id: 'fiddlecrown-1', m, tex }
}

/**
 * Stripeleaf: a fountain of broad understory leaves, emerald banded with cream and rose along the veins,
 * the rims picked out in magenta. u across the blade carries the stripes, so the picture is orientation-free.
 */
function stripeleaf() {
  const m = new Mesh(), rand = mulberry32(14)
  const blades = 7
  for (let b = 0; b < blades; b++) {
    const yaw = (b / blades) * TAU + rand() * 0.4, len = 0.9 + rand() * 0.45, rise = 0.55 + rand() * 0.3
    const out = [Math.cos(yaw), 0, Math.sin(yaw)]
    const sp = curve(6, (t) => add(mul(out, len * 0.9 * Math.sin(t * Math.PI * 0.5) * 0.9 + 0.04), [0, len * rise * Math.sin(t * Math.PI * 0.85) , 0]))
    m.blade(sp, cross(out, [0, 1, 0]), (t) => 0.32 * Math.sin(Math.PI * (0.08 + 0.92 * t)) ** 0.55, { fold: 0.22 })
  }
  const tex = paint((u, v, r) => {
    const band = Math.sin(u * TAU * 4.5 + 0.8)
    const mid = Math.exp(-(((u - 0.5) * 16) ** 2))
    const rim = clamp01(Math.abs(u - 0.5) * 2 - 0.82) / 0.18
    let c = [26, 120, 62]
    c = lerp(c, [250, 232, 190], clamp01((band - 0.35) * 2.8) * 0.6)
    c = lerp(c, [255, 120, 170], clamp01((-band - 0.7) * 3) * 0.55)
    c = lerp(c, [250, 245, 200], mid * 0.8)
    c = lerp(c, [215, 40, 140], rim)
    return mul(c, speck(r, 0.1))
  }, 24)
  return { id: 'stripeleaf-1', m, tex }
}

/**
 * Padlily: three round pads dished at the rim, lying flat on the damp ground, teal with violet freckles, a
 * pink bud standing on the middle one. u,v are the disc's own plane about (0.5, 0.5).
 */
function padlily() {
  const m = new Mesh(), rand = mulberry32(3)
  const pads = [[0, 0, 0.62, 0.05], [0.95, 0.35, 0.5, 0.035], [-0.5, -0.85, 0.42, 0.03]]
  const segs = 16
  for (const [cx, cz, R, lift] of pads) {
    const notch = rand() * TAU
    const ring = (rr, y, tintC) => Array.from({ length: segs + 1 }, (_, j) => {
      const a = (j / segs) * TAU
      const gap = Math.abs(Math.atan2(Math.sin(a - notch), Math.cos(a - notch))) < 0.16 ? 0.0 : 1
      const r = R * rr * (gap ? 1 : rr > 0.5 ? 0.35 : 1)
      return m.vert([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [0.5 + Math.cos(a) * rr * 0.5, 0.5 + Math.sin(a) * rr * 0.5], tintC)
    })
    const c = m.vert([cx, lift * 0.4, cz], [0.5, 0.5], [0.8, 0.8, 0.8])
    const mid = ring(0.55, lift * 0.55, [0.9, 0.9, 0.9]), rim = ring(1, lift * 1.5, [1, 1, 1])
    for (let j = 0; j < segs; j++) {
      m.tri(c, mid[j + 1], mid[j])
      m.quad(mid[j], mid[j + 1], rim[j + 1], rim[j])
    }
  }
  // The bud: a pink cone on a short stalk over the biggest pad.
  m.tube([[0, 0.02, 0], [0.02, 0.2, 0.01], [0.03, 0.34, 0.01]], () => 0.012, { vRange: [0.9, 0.99], uv: [0, 0.05] })
  const cone = curve(4, (t) => [0.03, 0.34 + 0.2 * t, 0.01])
  m.tube(cone, (t) => [0.06, 0.075, 0.05, 0.005][Math.round(t * 3)], { sides: 8, vRange: [0.9, 0.99], uv: [0.1, 0.9], tint: () => [1, 1, 1] })
  const tex = paint((u, v, r) => {
    const x = u - 0.5, y = v - 0.5, d = Math.hypot(x, y) * 2
    if (v > 0.9) return mul(ramp([[255, 240, 200], [255, 90, 190]], (u - 0.1) / 0.8), speck(r, 0.08))
    const ang = Math.atan2(y, x)
    const vein = 1 - 0.28 * Math.max(0, Math.sin(ang * 11)) * clamp01(d * 1.2)
    const spot = Math.sin(x * 61 + Math.sin(y * 37)) * Math.sin(y * 57 - Math.cos(x * 43))
    let c = ramp([[25, 150, 130], [40, 175, 120], [95, 205, 100]], d)
    c = lerp(c, [120, 40, 190], clamp01((spot - 0.55) * 5) * 0.85)
    c = lerp(c, [235, 70, 160], clamp01((d - 0.93) * 12))
    return mul(c, vein * speck(r, 0.1))
  }, 25)
  return { id: 'padlily-1', m, tex }
}

// ---- export ---------------------------------------------------------------------------------------

function pack({ m }) {
  const v = m.p.length, n = m.normals()
  if (v > 65535) throw new Error('flora-ground: more vertices than a u16 index holds')
  const parts = [
    Float32Array.from(m.p.flat()), Float32Array.from(m.uv.flat()), Uint16Array.from(m.i),
    Int8Array.from(n.flat(), (x) => Math.round(x * 127)),
    Uint8Array.from(m.c.flat(), (x) => Math.round(clamp01(x) * 255)),
    new Uint8Array(v),
  ]
  const bin = Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)))
  let r = 0
  for (const p of m.p) r = Math.max(r, Math.abs(p[0]), Math.abs(p[2]))
  return { bin, vertices: v, indices: m.i.length, height: +Math.max(...m.p.map((p) => p[1])).toFixed(3), radius: +r.toFixed(3) }
}

const metaPath = resolve(OUT, 'flora.json')
const meta = JSON.parse(readFileSync(metaPath, 'utf8'))
for (const s of [trumpetbloom(), flamebract(), fiddlecrown(), stripeleaf(), padlily()]) {
  const p = pack(s)
  writeFileSync(resolve(OUT, `${s.id}.bin`), p.bin)
  writeFileSync(resolve(OUT, `${s.id}-0.webp`), encodeMap(png(s.tex)))
  rmSync(resolve(OUT, `${s.id}-0.png`), { force: true })
  meta[s.id] = { biome: 'Jungle', layers: [`${s.id}-0`], vertices: p.vertices, indices: p.indices, wideIndex: false, height: p.height, radius: p.radius }
  console.log(`${s.id}: ${p.vertices} vertices, ${p.indices / 3} tris, ${p.height} m tall, ${p.radius} m reach`)
}
writeFileSync(metaPath, `${JSON.stringify(meta, null, 1)}\n`)
