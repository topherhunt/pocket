// The ground as live cover (cover.js) reads it: a coarse baked mask of biomes and distances (public/world-v19/cover.bin, written by scripts/bake-content.mjs) and exact heights off the nearest tiles' own triangles. Three-free. Design: design/pocket/27-placing-content.md "Where to look at it".
import { smoothstep } from '../v16/noise.js'
import { BLEND, REACH } from '../v19/edges.js'

/** A mask's planes are, in order, the biome (NOWHERE where none) and the metres to a way, to the foot of a wall and to open water, up to `far`, in `unit`ths of a metre, one cell every `res` metres. */
export const MASK = { res: 2, far: 8, unit: 20 }
export const NOWHERE = 255
const BIN = 2, KEPT = 160 // metres a side of a tile's triangle bins, and how many tiles stay decoded
const SUN = [-0.52, 0.6, 0.61].map((v) => v / Math.hypot(0.52, 0.6, 0.61)) // src/v19/view.js's
const RIM = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]
const PAINT = 11 // numbers a corner's paint takes
// The lights of src/v19/view.js's ground shader, and of its snow: in shade on a wall and on the level, in sun, and the snow colour they are for.
const SUNLIGHT = [1, 0.9, 0.72], LOW = [0.34, 0.4, 0.62], HIGH = [0.5, 0.64, 0.9], BOUNCE = [0.5, 0.42, 0.26], SHADED = [0.11, 0.17, 0.33], OPEN = [0.2, 0.28, 0.46], SNOWLIT = [2.3, 2.15, 1.95], SNOW = [0.89, 0.93, 1]

/** The light on ground as open as `ao` and as sunlit as `lit`, `ny` up its normal and `ndl` toward the sun, to multiply a linear colour by. */
function lightOn(ao, lit, ny, ndl, snowy) {
  if (snowy) { const k = Math.min(1, Math.max(0, (0.5 * ndl) / SUN[1])) * lit; return SHADED.map((dark, c) => { const shade = dark + (OPEN[c] - dark) * ny * ny; return ((shade + (SNOWLIT[c] - shade) * k * k) / SNOW[c]) * (0.5 + 0.5 * ao) }) }
  const direct = 1.5 * smoothstep(-0.05, 0.4, ndl) * (0.55 + 0.45 * Math.max(ndl, 0)) * lit * (0.6 + 0.4 * ao), up = ny * 0.5 + 0.5, sky = 0.6 * (0.35 + 0.65 * ao), bounce = 0.5 * (1 - up) * ao
  return SUNLIGHT.map((c, k) => c * direct + (LOW[k] + (HIGH[k] - LOW[k]) * up) * sky + BOUNCE[k] * bounce)
}
const FULL = [false, true].map((snowy) => lightOn(1, 1, 1, SUN[1], snowy)) // on open, level, sunlit ground

/** `packs` each `{ name, stamp, x0, z0, w, h, bytes }`, `bytes` its planes deflated, to the file's bytes: a Uint32 header length, the header as JSON, then each pack's bytes. */
export function encodeCover(packs) {
  const head = new TextEncoder().encode(JSON.stringify(packs.map(({ bytes, ...p }) => ({ ...p, size: bytes.length })))), out = new Uint8Array(4 + head.length + packs.reduce((s, p) => s + p.bytes.length, 0))
  new DataView(out.buffer).setUint32(0, head.length, true)
  out.set(head, 4)
  let at = 4 + head.length
  for (const { bytes } of packs) { out.set(bytes, at); at += bytes.length }
  return out
}

/** The file's ArrayBuffer as a Map from a pack's name to its `{ stamp, x0, z0, w, h, bytes }`, inflated. */
export async function decodeCover(buffer) {
  const length = new DataView(buffer).getUint32(0, true), packs = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
  let at = 4 + length
  return new Map(await Promise.all(packs.map(async ({ name, size, ...p }) => {
    const part = new Uint8Array(buffer, at, size); at += size
    const bytes = new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
    if (bytes.length !== 4 * p.w * p.h) throw new Error(`cover: ${name}'s mask holds ${bytes.length} bytes for ${p.w} x ${p.h} cells`)
    return [name, { ...p, bytes }]
  })))
}

export class CoverGround {
  /** `packs` each `{ index, land, mask, owns(x, z), floor, light }`: a pack's index.json, its land.bin's ArrayBuffer, its mask, whether it draws a place, and `floor(x, z)` its floor map's colour there, sRGB from 0 to 1, and `light(x, z)` its light map's: how open to the sky it is and how sunlit. `verge(x, y, z)`: metres past the edge of a road's stones, less than 0 on them and Infinity with none near, at any height with y null. */
  constructor(packs, verge = () => Infinity) {
    this.verge = verge
    this.packs = packs.map((p) => {
      const fine = p.index.tiles.filter((t) => t.l === 0), side = fine[0].s
      return { ...p, side, tiles: new Map(fine.map((t) => [`${Math.floor(t.x / side)},${Math.floor(t.z / side)}`, t])) }
    })
    this.decoded = new Map()
  }

  /** What grows at (x, z) may ask: `{ biome, way, wall, pool, pack }`, or null where no biome's ground is. */
  at(x, z) {
    const pack = this.packs.find((p) => p.owns(x, z))
    if (!pack) return null
    const { x0, z0, w, h, bytes } = pack.mask, u = (x - x0) / MASK.res, v = (z - z0) / MASK.res, i = Math.floor(u), j = Math.floor(v), n = w * h
    if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return null
    const biome = bytes[Math.round(v) * w + Math.round(u)]
    if (biome === NOWHERE) return null
    const fu = u - i, fv = v - j, k = j * w + i, near = (plane) => { const o = plane * n + k; return ((bytes[o] * (1 - fu) + bytes[o + 1] * fu) * (1 - fv) + (bytes[o + w] * (1 - fu) + bytes[o + w + 1] * fu) * fv) / MASK.unit }
    return { biome, way: near(1), wall: near(2), pool: near(3), pack }
  }

  /** The ground's own colour, linear, at the (x, z) that `surface` gave `s` for: mixed as the viewer's ground shader (src/v19/view.js) mixes it, or a tuft on a ledge takes the colour of what lies under it. */
  colour({ floor }, x, z, s) {
    const f = s[4] < 1 ? floor(x, z) : s
    return [0, 1, 2].map((k) => (f === s ? s[5 + k] : f[k] + (s[5 + k] - f[k]) * s[4]) ** 2.2)
  }

  /** What grass at (x, z) takes as its ground's: the greenest of the floor there and 2 m round (RIM), for the floor map holds one colour a place, and at a ledge's lip that is half the sand's below. */
  turf({ floor }, x, z) {
    let best = null, most = -Infinity
    for (const [a, b] of RIM) { const c = floor(x + a, z + b), green = c[1] - (c[0] + c[2]) / 2; if (green > most) { most = green; best = [...c] } }
    return best.map((c) => c ** 2.2)
  }

  /** The light on the ground at the (x, z) that `surface` gave `s` for, to multiply a linear colour by: as the viewer's ground shader lights it, or, `snowy`, its snow (snowLight). */
  light({ light }, x, z, s, snowy) {
    const [ao, lit] = s[13] >= 0.5 ? light(x, z) : [s[11], s[12]], l = Math.hypot(s[8], s[9], s[10])
    return lightOn(ao, lit, s[9] / l, (s[8] * SUN[0] + s[9] * SUN[1] + s[10] * SUN[2]) / l, snowy)
  }

  /** That light as a share of what open, level, sunlit ground gets: for a thing the scene's own sun and sky light. */
  shade(pack, x, z, s, snowy) { return this.light(pack, x, z, s, snowy).map((c, k) => c / FULL[+snowy][k]) }

  /** The highest surface over (x, z) as `out` = [y, nx, ny, nz, bare, r, g, b, sx, sy, sz, open, sunlit, floor]: its normal upward, how far it is bare rock, 0 to 1, that rock's sRGB, the normal it is shaded by (not unit), the light on it if it is no floor, and whether it is one (0.5 up); false where there is none. */
  surface(pack, x, z, out) {
    const t = pack.tiles.get(`${Math.floor(x / pack.side)},${Math.floor(z / pack.side)}`)
    if (!t) return false
    const { v, paint, bins, across } = this.#decode(pack, t), bin = bins[Math.floor((z - t.z) / BIN) * across + Math.floor((x - t.x) / BIN)]
    let best = -Infinity, of = null, k1 = 0, k2 = 0
    for (const tri of bin) {
      const [a, b, c] = tri, ax = v[a], az = v[a + 2], bx = v[b], bz = v[b + 2], cx = v[c], cz = v[c + 2], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
      if (l1 < -1e-4 || l2 < -1e-4 || l1 + l2 > 1.0001) continue
      const y = l1 * v[a + 1] + l2 * v[b + 1] + (1 - l1 - l2) * v[c + 1]
      if (y > best) { best = y; of = tri; k1 = l1; k2 = l2 }
    }
    if (!of) return false
    const [a, b, c] = of, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2]
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) * Math.sign(ny)
    out[0] = best; out[1] = nx / l; out[2] = ny / l; out[3] = nz / l
    const mix = (k) => k1 * paint[(a / 3) * PAINT + k] + k2 * paint[(b / 3) * PAINT + k] + (1 - k1 - k2) * paint[(c / 3) * PAINT + k]
    out[4] = mix(5) >= 0.5 ? 0 : Math.min(smoothstep(0, BLEND[0], mix(3)), smoothstep(0, BLEND[1], mix(4)))
    for (let k = 0; k < 3; k++) out[5 + k] = mix(k)
    for (let k = 0; k < 5; k++) out[8 + k] = mix(6 + k)
    out[13] = mix(5)
    return true
  }

  #decode(pack, t) {
    let got = this.decoded.get(t)
    if (got) return got
    const raw = new Uint16Array(pack.land, t.at, t.nv * 4), ix = new Uint16Array(pack.land, t.at + t.nv * 20 + t.is[1] * 2, t.is[2] - t.is[1]), v = new Float32Array(t.nv * 3), tint = new Uint8Array(pack.land, t.at + t.nv * 12, t.nv * 4), aux = new Uint8Array(pack.land, t.at + t.nv * 16, t.nv * 4), turn = new Int8Array(pack.land, t.at + t.nv * 8, t.nv * 4), paint = new Float32Array(t.nv * PAINT), wide = t.s * 1.25, across = Math.ceil(t.s / BIN), bins = Array.from({ length: across * across }, () => [])
    for (let i = 0; i < t.nv; i++) { v[i * 3] = t.x - t.s / 8 + (raw[i * 4] / 65535) * wide; v[i * 3 + 1] = t.y0 + (raw[i * 4 + 1] / 65535) * (t.y1 - t.y0); v[i * 3 + 2] = t.z - t.s / 8 + (raw[i * 4 + 2] / 65535) * wide }
    // Per corner: the rock's colour, the metres to the top of its wall and to its foot, whether it is floor, its shading normal, and how open and how sunlit it is.
    for (let i = 0; i < t.nv; i++) paint.set([tint[i * 4] / 255, tint[i * 4 + 1] / 255, tint[i * 4 + 2] / 255, REACH * (tint[i * 4 + 3] / 255) ** 2, REACH * (aux[i * 4 + 2] / 255) ** 2, aux[i * 4 + 3] / 255, turn[i * 4] / 127, turn[i * 4 + 1] / 127, turn[i * 4 + 2] / 127, aux[i * 4] / 255, aux[i * 4 + 1] / 255], i * PAINT)
    const cell = (m) => Math.min(across - 1, Math.max(0, Math.floor(m / BIN)))
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], xs = [v[a] - t.x, v[b] - t.x, v[c] - t.x], zs = [v[a + 2] - t.z, v[b + 2] - t.z, v[c + 2] - t.z]
      if (Math.abs((zs[1] - zs[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (zs[0] - zs[2])) < 1e-6) continue // upright: nothing stands on it
      for (let q = cell(Math.min(...zs)); q <= cell(Math.max(...zs)); q++) for (let p = cell(Math.min(...xs)); p <= cell(Math.max(...xs)); p++) bins[q * across + p].push([a, b, c])
    }
    got = { v, paint, bins, across }
    this.decoded.set(t, got)
    if (this.decoded.size > KEPT) this.decoded.delete(this.decoded.keys().next().value)
    return got
  }
}
