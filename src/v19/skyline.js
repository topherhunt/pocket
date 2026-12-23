// public/world-v19/skyline.bin: what each patch of water sees along every compass direction, baked at probe points over the sea and each inland sheet. scripts/v19-skyline.mjs writes it, water.js reflects it (design/pocket/24-terrain-v18.md, Water). After Aurora's src/v2/skyline-file.js. No three in here: the bake runs it in node.
//   near: what stands within NEAR metres, 128 directions. RGB = sqrt(albedo), A = sqrt(sine of elevation).
//   far: from there to FAR metres, 512 directions. R, G = sqrt(albedo), B = sqrt(mean distance / FAR), A as above.
// Each volume is W x H x D RGBA8 texels: x, y the probe's place, z its compass direction.
export const NEAR = 170, FAR = 4000

/** A compass bearing in [0, 1) without an atan: the arithmetic water.js's shader does. */
export const diamondOf = (x, z) => { const s = x / (Math.abs(x) + Math.abs(z)); return z >= 0 ? 0.25 * (1 - s) : 0.75 + 0.25 * s }
/** The unit direction [x, z] at diamond bearing a. */
export function diamondDir(a) {
  const s = a < 0.5 ? 1 - 4 * a : (a - 0.75) * 4, t = (1 - Math.abs(s)) * (a < 0.5 ? 1 : -1), l = Math.hypot(s, t)
  return [s / l, t / l]
}

/** [scaleX, offsetX, scaleZ, offsetZ, loU, hiU, loV, hiV]: world metres to the texel centres of grid g ({ x0, x1, nx, u0, z0, z1, nz, v0 }) in a W x H volume, and the bounds its probes fill. */
export function gridTransform(g, W, H) {
  const sx = (g.nx - 1) / (g.x1 - g.x0) / W, sz = (g.nz - 1) / (g.z1 - g.z0) / H
  return [sx, (g.u0 + 0.5) / W - g.x0 * sx, sz, (g.v0 + 0.5) / H - g.z0 * sz, (g.u0 + 0.5) / W, (g.u0 + g.nx - 0.5) / W, (g.v0 + 0.5) / H, (g.v0 + g.nz - 0.5) / H]
}

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
const size = ({ W, H, D }) => W * H * D * 4

export async function packSkyline(header, near, far) {
  if (near.length !== size(header.near) || far.length !== size(header.far)) throw new Error(`packSkyline: ${near.length} and ${far.length} bytes, the header says ${size(header.near)} and ${size(header.far)}`)
  const head = new TextEncoder().encode(JSON.stringify(header)), out = new Uint8Array(4 + head.length + near.length + far.length)
  new DataView(out.buffer).setUint32(0, head.length, true)
  out.set(head, 4); out.set(near, 4 + head.length); out.set(far, 4 + head.length + near.length)
  return through(out, new CompressionStream('gzip'))
}

export async function unpackSkyline(bytes) {
  const raw = await through(bytes, new DecompressionStream('gzip')), n = 4 + new DataView(raw.buffer).getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(raw.subarray(4, n))), a = size(header.near), b = size(header.far)
  if (n + a + b !== raw.length) throw new Error(`skyline.bin holds ${raw.length} bytes, its header says ${n + a + b}`)
  return { header, near: raw.subarray(n, n + a), far: raw.subarray(n + a) }
}

/** The baked sheet a point of inland water lies on, the smallest where their boxes overlap, or undefined. */
export const sheetAt = (header, x, y, z) => header.sheets.filter((s) => y >= s.y0 - 0.02 && y <= s.y1 + 0.02 && x >= s.x0 - 0.1 && x <= s.x1 + 0.1 && z >= s.z0 - 0.1 && z <= s.z1 + 0.1).sort((a, b) => (a.x1 - a.x0) * (a.z1 - a.z0) - (b.x1 - b.x0) * (b.z1 - b.z0))[0]
