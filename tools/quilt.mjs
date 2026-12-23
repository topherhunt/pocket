// Makes a picture tile by cutting it, not blurring it: finds the repeat length whose overlap matches best, then swaps along the path of least difference through that overlap.
//   node tools/quilt.mjs in.jpg out.jpg [size]
import { execFileSync } from 'node:child_process'
const [src, out, size = '1024'] = process.argv.slice(2)
const N = 1000, S = 110, LO = 760, HI = N - S, SOFT = 3
let px = new Float32Array(execFileSync('magick', [src, '-resize', `${N}x${N}!`, '-depth', '8', 'rgb:-'], { maxBuffer: 1e8 }))
let w = N, h = N
const turn = () => { const o = new Float32Array(px.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) o[(x * h + y) * 3 + c] = px[(y * w + x) * 3 + c]; px = o; [w, h] = [h, w] }
// even out slow light and dark across the picture, which is what shows as a grid from far off
{ const B = 20, g = new Float32Array(B * B * 3), n = N / B, all = [0, 0, 0]
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 3; c++) { const v = px[(y * N + x) * 3 + c]; g[((y / n | 0) * B + (x / n | 0)) * 3 + c] += v / n / n; all[c] += v / N / N }
  for (let k = 0; k < 6; k++) { const o = g.slice(); for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) for (let c = 0; c < 3; c++) { let s = 0, m = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (y + j >= 0 && y + j < B && x + i >= 0 && x + i < B) { s += o[((y + j) * B + x + i) * 3 + c]; m++ } g[(y * B + x) * 3 + c] = s / m } }
  const at = (y, x, c) => g[(Math.min(B - 1, Math.max(0, y)) * B + Math.min(B - 1, Math.max(0, x))) * 3 + c]
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const fy = y / n - .5, fx = x / n - .5, y0 = Math.floor(fy), x0 = Math.floor(fx), ty = fy - y0, tx = fx - x0
    for (let c = 0; c < 3; c++) { const m = (at(y0, x0, c) * (1 - tx) + at(y0, x0 + 1, c) * tx) * (1 - ty) + (at(y0 + 1, x0, c) * (1 - tx) + at(y0 + 1, x0 + 1, c) * tx) * ty; px[(y * N + x) * 3 + c] *= 1 + .85 * (all[c] / m - 1) } } }
function seam(loop) {
  const diff = (P) => { const e = new Float32Array(h * S); for (let y = 0; y < h; y++) for (let x = 0; x < S; x++) { let d = 0; for (let c = 0; c < 3; c++) d += (px[(y * w + P + x) * 3 + c] - px[(y * w + x) * 3 + c]) ** 2; e[y * S + x] = d } return e }
  const walk = (e, only) => { const D = new Float32Array(h * S).fill(Infinity); for (let x = 4; x < S - 4; x++) if (only === undefined || x === only) D[x] = e[x]
    for (let y = 1; y < h; y++) for (let x = 4; x < S - 4; x++) D[y * S + x] = e[y * S + x] + Math.min(D[(y - 1) * S + x - 1], D[(y - 1) * S + x], D[(y - 1) * S + x + 1])
    return D }
  const least = (D) => { let b = 4; for (let x = 4; x < S - 4; x++) if (D[(h - 1) * S + x] < D[(h - 1) * S + b]) b = x; return b }
  let best = { cost: Infinity }
  for (let P = LO; P <= HI; P += 2) { const D = walk(diff(P)), cost = D[(h - 1) * S + least(D)]; if (cost < best.cost) best = { P, cost } }
  const { P } = best, e = diff(P)
  let D = walk(e), x = least(D), cost = best.cost
  if (loop) { cost = Infinity; let from; for (let s = 4; s < S - 4; s += 2) { const E = walk(e, s), v = E[(h - 1) * S + s]; if (v < cost) { cost = v; from = s } } D = walk(e, from); x = from }
  const o = new Float32Array(P * h * 3)
  for (let y = h - 1; y >= 0; y--) {
    for (let i = 0; i < P; i++) { const k = i < S ? Math.min(1, Math.max(0, (i - x) / SOFT + .5)) : 1; for (let c = 0; c < 3; c++) o[(y * P + i) * 3 + c] = px[(y * w + i) * 3 + c] * k + (k < 1 ? px[(y * w + P + i) * 3 + c] * (1 - k) : 0) }
    if (y) { let b = x; for (const n of [x - 1, x + 1]) if (n >= 4 && n < S - 4 && D[(y - 1) * S + n] < D[(y - 1) * S + b]) b = n; x = b }
  }
  px = o; w = P
  return `${P}px, off by ${Math.sqrt(cost / h / 3).toFixed(1)} of 255 along the cut`
}
const a = seam(false); turn(); const b = seam(true); turn()
execFileSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgb:-', '-resize', `${size}x${size}!`, '-quality', '88', out], { input: Buffer.from(Uint8ClampedArray.from(px)) })
console.log(out.split('/').pop(), '| across', a, '| down', b)
