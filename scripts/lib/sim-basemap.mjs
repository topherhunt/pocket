// The playthrough viewer's top-down base map: shaded height, biome tint, sea, lakes and room borders, rendered once per package to a PNG (cached in tmp/runs/_cache).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { resolve } from 'node:path'

export const BASEMAP_M = 2
const TINT = { forest: [74, 124, 62], jungle: [40, 128, 84], swamp: [88, 100, 62], desert: [204, 178, 110], canyon: [176, 108, 70], snow: [226, 232, 238] }
const SEA = [30, 62, 104]
const LAKE = [56, 100, 150]
const BORDER = [20, 22, 28]

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c })
const crc = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

/** An RGB PNG (Buffer) of `rgb`, w*h*3 bytes. */
export function encodePng(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3) }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** `{ png: Buffer, x0, z0, w, h, m }` for the package: the manifest's bounds at BASEMAP_M metres a pixel. Cached by world key. */
export function baseMap(pkg, ground, cacheDir) {
  const { world, manifest } = pkg
  const b = manifest.bounds, m = BASEMAP_M
  const w = Math.ceil((b.x1 - b.x0) / m), h = Math.ceil((b.z1 - b.z0) / m)
  const file = resolve(cacheDir, `basemap-${world.key}-${m}m.png`)
  const meta = { x0: b.x0, z0: b.z0, w, h, m }
  if (existsSync(file)) return { ...meta, png: readFileSync(file) }
  const biome = new Map(world.graph.rooms.map((r) => [r.id, r.biome]))
  const sea = world.sea
  const height = new Float32Array(w * h), room = new Int16Array(w * h), lake = new Uint8Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = b.x0 + (i + 0.5) * m, z = b.z0 + (j + 0.5) * m, k = j * w + i
    height[k] = ground.surface(x, z)
    const r = ground.roomAt(x, z)
    room[k] = r === null ? -1 : r
    lake[k] = r !== null && ground.waterLevel(x, z) !== null ? 1 : 0
  }
  let top = 1
  for (let k = 0; k < height.length; k++) if (height[k] > top) top = height[k]
  const rgb = Buffer.alloc(w * h * 3)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i
    let c
    if (room[k] < 0 && height[k] <= sea + 0.05) c = SEA
    else if (lake[k] || height[k] <= sea + 0.05) c = LAKE
    else {
      const t = TINT[biome.get(room[k])] ?? [120, 120, 120]
      const e = height[Math.min(h - 1, j + 1) * w + Math.min(w - 1, i + 1)] - height[Math.max(0, j - 1) * w + Math.max(0, i - 1)]
      const shade = Math.max(0.55, Math.min(1.35, 1 - e * 0.05)) * (0.8 + 0.3 * Math.min(1, (height[k] - sea) / top))
      c = [t[0] * shade, t[1] * shade, t[2] * shade]
    }
    if (room[k] >= 0 && ((i + 1 < w && room[k + 1] !== room[k] && room[k + 1] >= 0) || (j + 1 < h && room[k + w] !== room[k] && room[k + w] >= 0))) c = [c[0] * 0.45 + BORDER[0] * 0.55, c[1] * 0.45 + BORDER[1] * 0.55, c[2] * 0.45 + BORDER[2] * 0.55]
    rgb[k * 3] = c[0]; rgb[k * 3 + 1] = c[1]; rgb[k * 3 + 2] = c[2]
  }
  const png = encodePng(w, h, rgb)
  mkdirSync(cacheDir, { recursive: true })
  writeFileSync(file, png)
  return { ...meta, png }
}
