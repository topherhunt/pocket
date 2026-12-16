// The paths layer's displacement Δ (design/pocket/17-paths-v11.md "Sculpting"): metres added to the coast layer's ground, on a 1 m lattice stored in 32 m blocks where a way was brushed and zero elsewhere. File: Int32 block count, then per block Int16 bx, bz and Int16[32 * 32] in centimetres, rows along x. Three-free.
export const BLOCK = 32

/** A Δ sampler over the decoded file, bilinear between lattice points (x + 0.5 on cell centres is not used: point (i, j) is at x = i, z = j metres). */
export function readLift(buf) {
  const head = new Int32Array(buf, 0, 1), n = head[0], v = new Int16Array(buf, 4), blocks = new Map()
  for (let b = 0, o = 0; b < n; b++, o += 2 + BLOCK * BLOCK) blocks.set(key(v[o], v[o + 1]), v.subarray(o + 2, o + 2 + BLOCK * BLOCK))
  return sampler((bx, bz) => blocks.get(key(bx, bz)), 0.01)
}

/** The writer's side: a Map of key -> Float32Array(BLOCK * BLOCK) in metres, encoded as readLift reads it. */
export function writeLift(blocks) {
  const keys = [...blocks.keys()], v = new Int16Array(keys.length * (2 + BLOCK * BLOCK))
  keys.forEach((k, b) => {
    const o = b * (2 + BLOCK * BLOCK), a = blocks.get(k)
    v[o] = Math.floor(k / 65536) - 32768; v[o + 1] = (k % 65536) - 32768
    for (let i = 0; i < a.length; i++) v[o + 2 + i] = Math.max(-32767, Math.min(32767, Math.round(a[i] * 100)))
  })
  const out = new Uint8Array(4 + v.byteLength)
  new DataView(out.buffer).setInt32(0, keys.length, true)
  out.set(new Uint8Array(v.buffer), 4)
  return out
}

export const key = (bx, bz) => (bx + 32768) * 65536 + bz + 32768

/** Bilinear sampler over blocks: get(bx, bz) returns a block's values or undefined; scale converts them to metres. */
export function sampler(get, scale) {
  const at = (i, j) => { const bx = Math.floor(i / BLOCK), bz = Math.floor(j / BLOCK), a = get(bx, bz); return a ? a[(j - bz * BLOCK) * BLOCK + i - bx * BLOCK] * scale : 0 }
  return (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fz) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fz
  }
}
