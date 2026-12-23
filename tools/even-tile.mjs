// Takes the slow light and dark out of a tile that already repeats, which is what shows as a grid from mid distance: each pixel is divided by its neighbourhood's mean, in linear light, the neighbourhood wrapping round the edges.
//   node tools/even-tile.mjs in.webp out.webp [reach in px, default 12]
import { execFileSync } from 'node:child_process'
const [src, out, reach = '12'] = process.argv.slice(2), R = Number(reach)
const [w, h] = execFileSync('magick', ['identify', '-format', '%w %h', src]).toString().split(' ').map(Number)
const raw = execFileSync('magick', [src, '-depth', '8', 'rgb:-'], { maxBuffer: 1e8 }), px = Float32Array.from(raw, (v) => ((v / 255 + 0.055) / 1.055) ** 2.4)
/** Three box passes along one axis: close to a Gaussian. */
function blur(a, n, m, step, across) {
  for (let pass = 0; pass < 3; pass++) {
    const o = new Float32Array(a.length)
    for (let j = 0; j < m; j++) for (let c = 0; c < 3; c++) {
      const at = (i) => (j * across + (((i % n) + n) % n) * step) * 3 + c
      let s = 0
      for (let i = -R; i <= R; i++) s += a[at(i)]
      for (let i = 0; i < n; i++) { o[at(i)] = s / (2 * R + 1); s += a[at(i + R + 1)] - a[at(i - R)] }
    }
    a = o
  }
  return a
}
const slow = blur(blur(px, w, h, 1, w), h, w, w, 1), mean = [0, 1, 2].map((c) => { let s = 0; for (let i = c; i < px.length; i += 3) s += px[i]; return (s * 3) / px.length })
const even = Uint8ClampedArray.from(px, (v, i) => { const l = Math.min(1, (v / slow[i]) * mean[i % 3]); return 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055) })
execFileSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgb:-', '-quality', '88', out], { input: Buffer.from(even) })
