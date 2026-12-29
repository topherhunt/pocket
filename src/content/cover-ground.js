// The ground as live cover (cover.js) reads it: a coarse baked mask of biomes and distances (public/world-v19/cover.bin, written by scripts/bake-content.mjs) and exact heights off the nearest tiles' own triangles. Three-free. Design: design/pocket/27-placing-content.md "Where to look at it".

/** A mask's planes are, in order, the biome (NOWHERE where none) and the metres to a way, to the foot of a wall and to open water, up to `far`, in `unit`ths of a metre, one cell every `res` metres. */
export const MASK = { res: 2, far: 8, unit: 20 }
export const NOWHERE = 255
const BIN = 2, KEPT = 160 // metres a side of a tile's triangle bins, and how many tiles stay decoded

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
  /** `packs` each `{ index, land, mask, owns(x, z), floor }`: a pack's index.json, its land.bin's ArrayBuffer, its mask, whether it draws a place, and its floor's colour a mask cell to a pixel, as RGBA bytes. */
  constructor(packs) {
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

  /** The ground's own colour at (x, z), linear. */
  colour({ mask: { x0, z0, w, h }, floor }, x, z) {
    const o = 4 * (Math.min(h - 1, Math.floor((z - z0) / MASK.res)) * w + Math.min(w - 1, Math.floor((x - x0) / MASK.res)))
    return [0, 1, 2].map((k) => (floor[o + k] / 255) ** 2.2)
  }

  /** The highest surface over (x, z) as `out` = [y, nx, ny, nz], its normal upward; false where there is none. */
  surface(pack, x, z, out) {
    const t = pack.tiles.get(`${Math.floor(x / pack.side)},${Math.floor(z / pack.side)}`)
    if (!t) return false
    const { v, bins, across } = this.#decode(pack, t), bin = bins[Math.floor((z - t.z) / BIN) * across + Math.floor((x - t.x) / BIN)]
    let best = -Infinity, of = null
    for (const tri of bin) {
      const [a, b, c] = tri, ax = v[a], az = v[a + 2], bx = v[b], bz = v[b + 2], cx = v[c], cz = v[c + 2], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
      if (l1 < -1e-4 || l2 < -1e-4 || l1 + l2 > 1.0001) continue
      const y = l1 * v[a + 1] + l2 * v[b + 1] + (1 - l1 - l2) * v[c + 1]
      if (y > best) { best = y; of = tri }
    }
    if (!of) return false
    const [a, b, c] = of, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2]
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) * Math.sign(ny)
    out[0] = best; out[1] = nx / l; out[2] = ny / l; out[3] = nz / l
    return true
  }

  #decode(pack, t) {
    let got = this.decoded.get(t)
    if (got) return got
    const raw = new Uint16Array(pack.land, t.at, t.nv * 4), ix = new Uint16Array(pack.land, t.at + t.nv * 20 + t.is[1] * 2, t.is[2] - t.is[1]), v = new Float32Array(t.nv * 3), wide = t.s * 1.25, across = Math.ceil(t.s / BIN), bins = Array.from({ length: across * across }, () => [])
    for (let i = 0; i < t.nv; i++) { v[i * 3] = t.x - t.s / 8 + (raw[i * 4] / 65535) * wide; v[i * 3 + 1] = t.y0 + (raw[i * 4 + 1] / 65535) * (t.y1 - t.y0); v[i * 3 + 2] = t.z - t.s / 8 + (raw[i * 4 + 2] / 65535) * wide }
    const cell = (m) => Math.min(across - 1, Math.max(0, Math.floor(m / BIN)))
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], xs = [v[a] - t.x, v[b] - t.x, v[c] - t.x], zs = [v[a + 2] - t.z, v[b + 2] - t.z, v[c + 2] - t.z]
      if (Math.abs((zs[1] - zs[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (zs[0] - zs[2])) < 1e-6) continue // upright: nothing stands on it
      for (let q = cell(Math.min(...zs)); q <= cell(Math.max(...zs)); q++) for (let p = cell(Math.min(...xs)); p <= cell(Math.max(...xs)); p++) bins[q * across + p].push([a, b, c])
    }
    got = { v, bins, across }
    this.decoded.set(t, got)
    if (this.decoded.size > KEPT) this.decoded.delete(this.decoded.keys().next().value)
    return got
  }
}
