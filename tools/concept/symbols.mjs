// The Old Ones' 13 symbols, off Flux's sheets of six candidates (old-ones-symbols.json, whose `pick` is the one chosen; design/pocket/architecture/old-ones.md "The symbols").
//   node tools/concept/symbols.mjs   writes public/symbols/flat.webp (white, the shape in alpha, for the UI), cut.webp (cut rough into stone, for the portal doors) and symbols.json, the names in cell order, ATLAS across
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const SHEETS = JSON.parse(fs.readFileSync('tools/concept/old-ones-symbols.json')).images
export const NAMES = SHEETS.map((s) => s.id)
/** Each symbol's chosen candidate, 0 to 5 in reading order. */
export const PICKS = Object.fromEntries(SHEETS.map((s) => [s.id, s.pick - 1]))
const ATLAS = 4
export const CELL = 128
const W = 1200, H = 800
const gap = (blank, n, near) => { let best = null; for (let i = 0; i < n; i++) if (blank(i) && (best === null || Math.abs(i - near) < Math.abs(best - near))) best = i; if (best === null) throw new Error('no gap'); return best }
const hash = (x, y, k) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }
// the flake of stone a texel lies in: its own two random numbers
const flake = (x, y, size, k) => {
  const X = Math.floor(x / size), Y = Math.floor(y / size); let best = 1e9, at = null
  for (let i = X - 1; i <= X + 1; i++) for (let j = Y - 1; j <= Y + 1; j++) { const d = Math.hypot(x / size - i - hash(i, j, k), y / size - j - hash(i, j, k + 1)); if (d < best) { best = d; at = [i, j] } }
  return [hash(...at, k + 2), hash(...at, k + 3), hash(...at, k + 4)]
}
/** The two atlases of every candidate as raw RGBA, 6 across by a row for each of NAMES. */
function candidates() {
  const AW = CELL * 6, AH = CELL * NAMES.length, flat = Buffer.alloc(AW * AH * 4), cut = Buffer.alloc(AW * AH * 4)
  NAMES.forEach((name, row) => {
    const px = execFileSync('magick', [`design/pocket/art/old-ones-symbols/${name}.jpg`, '-resize', `${W}x${H}!`, '-colorspace', 'gray', '-depth', '8', 'gray:-'], { maxBuffer: 1e8 })
    const ink = (x, y) => x >= 0 && y >= 0 && x < W && y < H ? 1 - px[Math.floor(y) * W + Math.floor(x)] / 255 : 0
    const mid = gap((y) => { for (let x = 0; x < W; x++) if (ink(x, y) > 0.5) return false; return true }, H, H / 2)
    for (let r = 0; r < 2; r++) {
      const [y0, y1] = r ? [mid, H] : [0, mid]
      const cols = [W / 3, 2 * W / 3].map((near) => gap((x) => { for (let y = y0; y < y1; y++) if (ink(x, y) > 0.5) return false; return true }, W, near))
      const edges = [0, ...cols, W]
      for (let c = 0; c < 3; c++) {
        let b = [1e9, 1e9, -1, -1]
        for (let y = y0; y < y1; y++) for (let x = edges[c]; x < edges[c + 1]; x++) if (ink(x, y) > 0.5) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]
        const k = Math.max(b[2] - b[0], b[3] - b[1]) / (CELL * 0.86), mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2
        const at = (x, y) => { let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const sx = mx + (x + (i + 0.5) / 3 - CELL / 2) * k, sy = my + (y + (j + 0.5) / 3 - CELL / 2) * k; if (sx > edges[c] && sx < edges[c + 1] && sy > y0 && sy < y1) s += ink(sx, sy) } return s / 9 }
        const seed = row * 60 + (r * 3 + c) * 10
        const worn = (x, y) => { const f = flake(x, y, 13, seed), g = flake(x, y, 4, seed + 5); const v = at(x + (f[0] - 0.5) * 4 + (g[0] - 0.5) * 1.5, y + (f[1] - 0.5) * 4 + (g[1] - 0.5) * 1.5); return v }
        for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
          const o = ((row * CELL + y) * AW + (r * 3 + c) * CELL + x) * 4
          flat.set([255, 255, 255, Math.round(at(x, y) * 255)], o)
          const v = worn(x, y), up = worn(x, y - 3), pale = 0.45 * flake(x, y, 11, seed + 3)[0] ** 2, grain = 0.85 + 0.3 * hash(x >> 1, y >> 1, seed)
          const shade = grain * (0.6 + 0.4 * up)
          const lip = Math.max(0, up - v) * 0.55  // the lower lip catches the light
          const rgb = [[0.27, 0.43], [0.07, 0.24], [0.50, 0.62]].map(([a, p]) => (a + (p - a) * pale) * shade)
          const alpha = Math.min(1, v + lip), mix = v / Math.max(1e-6, v + lip)
          cut.set([...rgb.map((q) => Math.round(255 * Math.min(1, q * mix + 0.42 * (1 - mix)))), Math.round(alpha * 255)], o)
        }
      }
    }
  })
  return { flat, cut, w: AW, h: AH }
}
const webp = ({ raw, w, h }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'symbols-'))
  fs.writeFileSync(`${dir}/a.rgba`, raw)
  execFileSync('magick', ['-size', `${w}x${h}`, '-depth', '8', `rgba:${dir}/a.rgba`, '-quality', '90', `${dir}/a.webp`])
  const out = fs.readFileSync(`${dir}/a.webp`)
  fs.rmSync(dir, { recursive: true })
  return out
}
/** Every candidate as WebP, for a page to pick from. */
export function atlases() {
  const { flat, cut, w, h } = candidates()
  return [flat, cut].map((raw) => webp({ raw, w, h }))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = candidates(), side = CELL * ATLAS
  fs.mkdirSync('public/symbols', { recursive: true })
  for (const kind of ['flat', 'cut']) {
    const raw = Buffer.alloc(side * side * 4)
    NAMES.forEach((name, k) => {
      const x = (k % ATLAS) * CELL, y = Math.floor(k / ATLAS) * CELL
      for (let j = 0; j < CELL; j++) { const from = ((k * CELL + j) * all.w + PICKS[name] * CELL) * 4; all[kind].copy(raw, ((y + j) * side + x) * 4, from, from + CELL * 4) }
    })
    const out = webp({ raw, w: side, h: side })
    fs.writeFileSync(`public/symbols/${kind}.webp`, out)
    console.log(`public/symbols/${kind}.webp ${side} px, ${(out.length / 1024).toFixed(0)} KB`)
  }
  fs.writeFileSync('public/symbols/symbols.json', `${JSON.stringify({ across: ATLAS, names: NAMES })}\n`)
}
