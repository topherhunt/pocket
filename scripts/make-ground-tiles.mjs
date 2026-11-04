// Writes the tiling ground textures public/terrain/ground-<layer>.png (src/world/ground.js LAYERS), deterministic from the layer name: 128 px RGBA, seamless. Run: node scripts/make-ground-tiles.mjs
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { LAYERS, layerFile } from '../src/world/ground-layers.js'
import { hash32 } from '../src/sim/score.js'

const SIZE = 128
const OUT = fileURLToPath(new URL('../public/terrain/', import.meta.url))

const rnd = (seed, x, y) => (hash32(x * 73856093 ^ y * 19349663, seed) >>> 0) / 4294967296
const fade = (t) => t * t * (3 - 2 * t)
/** Value noise with `cells` lattice cells across the tile, wrapping so the tile repeats. */
function vnoise(seed, cells, x, y) {
  const fx = x * cells, fy = y * cells, ix = Math.floor(fx), iy = Math.floor(fy), tx = fade(fx - ix), ty = fade(fy - iy)
  const h = (i, j) => rnd(seed, ((i % cells) + cells) % cells, ((j % cells) + cells) % cells)
  return (h(ix, iy) * (1 - tx) + h(ix + 1, iy) * tx) * (1 - ty) + (h(ix, iy + 1) * (1 - tx) + h(ix + 1, iy + 1) * tx) * ty
}
function fbm(seed, base, oct, x, y) {
  let v = 0, a = 0.5, n = 0
  for (let o = 0; o < oct; o++) { v += a * vnoise(seed + o * 101, base << o, x, y); n += a; a *= 0.5 }
  return v / n
}
/** Distance to the nearest of one jittered point per cell, wrapping: 0 at a point, about 1 between them. */
function cellular(seed, cells, x, y) {
  const fx = x * cells, fy = y * cells, ix = Math.floor(fx), iy = Math.floor(fy)
  let best = 9
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, wx = ((cx % cells) + cells) % cells, wy = ((cy % cells) + cells) % cells
    best = Math.min(best, Math.hypot(cx + rnd(seed, wx, wy) - fx, cy + rnd(seed + 1, wx, wy) - fy))
  }
  return Math.min(1, best)
}

// Per layer: [r, g, b] base 0-1 and the pattern v(x, y) in 0-1; the shader divides the tile by its mean, so only the variation matters.
const PATTERNS = {
  jungle: { c: [0.3, 0.5, 0.2], v: (s, x, y) => 0.5 * fbm(s, 6, 4, x, y) + 0.5 * (1 - cellular(s, 8, x, y)) },
  swamp: { c: [0.32, 0.38, 0.22], v: (s, x, y) => fbm(s, 3, 5, x, y) * (0.6 + 0.4 * fbm(s + 9, 12, 2, x, y)) },
  desert: { c: [0.82, 0.68, 0.46], v: (s, x, y) => 0.7 * (0.5 + 0.5 * Math.sin((x + 0.35 * fbm(s, 3, 3, x, y)) * Math.PI * 8)) * 0.5 + 0.5 * fbm(s, 16, 2, x, y) },
  canyon: { c: [0.62, 0.34, 0.22], v: (s, x, y) => 0.55 * (0.5 + 0.5 * Math.sin((y + 0.2 * fbm(s, 4, 3, x, y)) * Math.PI * 12)) + 0.45 * fbm(s, 10, 3, x, y) },
  sand: { c: [0.86, 0.78, 0.6], v: (s, x, y) => 0.6 * fbm(s, 32, 1, x, y) + 0.4 * (0.5 + 0.5 * Math.sin((x + y + 0.15 * fbm(s, 4, 2, x, y)) * Math.PI * 6)) },
  mud: { c: [0.3, 0.24, 0.17], v: (s, x, y) => 0.5 * fbm(s, 4, 4, x, y) + 0.5 * cellular(s, 7, x, y) },
  path: { c: [0.5, 0.42, 0.3], v: (s, x, y) => 0.6 * (1 - Math.pow(1 - cellular(s, 14, x, y), 2)) + 0.4 * fbm(s, 24, 2, x, y) },
  wood: { c: [0.45, 0.32, 0.2], v: (s, x, y) => { const plank = Math.floor(x * 4); return 0.55 * (0.7 + 0.3 * rnd(s, plank, 0)) + 0.3 * fbm(s + plank, 2, 3, y, x * 0.1) + 0.15 * (Math.abs((x * 4) % 1 - 0.5) < 0.04 ? 0 : 1) } },
  rock: { c: [0.5, 0.5, 0.48], v: (s, x, y) => 0.5 * fbm(s, 5, 5, x, y) + 0.5 * (1 - Math.abs(2 * fbm(s + 7, 4, 4, x, y) - 1)) },
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function png(rgba) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8), tail = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data])
    head.writeUInt32BE(data.length, 0); head.write(type, 4)
    tail.writeUInt32BE(crc(body), 0)
    return Buffer.concat([head, data, tail])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4); ihdr[8] = 8; ihdr[9] = 6
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
  for (let y = 0; y < SIZE; y++) { raw[y * (SIZE * 4 + 1)] = 0; rgba.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4) }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

mkdirSync(OUT, { recursive: true })
for (const name of LAYERS) {
  const file = layerFile(name)
  if (!file.startsWith('ground-')) continue
  const p = PATTERNS[name]
  if (!p) throw new Error(`make-ground-tiles: no pattern for layer ${name}`)
  const seed = hash32(name.length * 131 + name.charCodeAt(0), name.charCodeAt(1)) >>> 0, rgba = Buffer.alloc(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const v = 0.35 + 0.9 * p.v(seed, x / SIZE, y / SIZE), o = (y * SIZE + x) * 4
    for (let c = 0; c < 3; c++) rgba[o + c] = Math.max(0, Math.min(255, Math.round(255 * p.c[c] * v)))
    rgba[o + 3] = 255
  }
  writeFileSync(join(OUT, file), png(rgba))
  console.log(`wrote ${file}`)
}
