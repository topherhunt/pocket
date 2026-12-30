// Moves one paint of a built colour map to another, for a generation whose paint does not match its set's (design/43-remesh.md "Repairs to the
// generated mesh"). `from` and `to` are sRGB hex, the paint's median now and the one wanted. In OKLab, texels of `from`'s hue turn by the hue
// between the two and scale by the ratios of their lightness and chroma, so the paint keeps its wear and shading; the rest stays as it is.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { glbBytes } from '../../props/gen/source.mjs'
import { readGlbChunks, viewOf } from '../../tripo-pack.mjs'
import { decodeMap } from './stamp.mjs'

/** Degrees of hue from `from` that move fully, and at which nothing moves. */
const NEAR = 30, FAR = 55
/** Chroma under which a texel is grey, whose hue is noise, and over which it is paint. */
const GREY = 0.01, PAINT = 0.03

const ramp = (x) => Math.min(1, Math.max(0, x))
const linear = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
const encoded = (c) => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055

/** sRGB bytes to OKLab lightness, chroma and hue in radians. */
function toLch(...rgb) {
  const [r, g, b] = rgb.map((c) => linear(c / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)]
}

function toRgb(L, C, H) {
  const A = C * Math.cos(H), B = C * Math.sin(H)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((c) => Math.round(255 * encoded(ramp(c))))
}

const hex = (h) => toLch(...[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)))
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/** Writes `file`, a build's GLB with its map embedded, to `out` with the paint moved and the map still lossless. */
export function recolour(file, out, { from, to }) {
  const { json, bin } = readGlbChunks(file)
  if (json.images.length !== 1) throw new Error(`recolour: ${json.images.length} images in ${file}, expected one`)
  const image = json.images[0].bufferView, { pam, start } = decodeMap(viewOf(json, bin, image))
  const a = hex(from), b = hex(to), hue = turn(b[2] - a[2])
  for (let i = start; i < pam.length; i += 4) {
    const [L, C, H] = toLch(pam[i], pam[i + 1], pam[i + 2])
    const w = ramp((FAR - Math.abs(turn(H - a[2])) * 180 / Math.PI) / (FAR - NEAR)) * ramp((C - GREY) / (PAINT - GREY))
    if (w > 0) pam.set(toRgb(L * (1 + w * (b[0] / a[0] - 1)), C * (1 + w * (b[1] / a[1] - 1)), H + w * hue), i)
  }
  const r = spawnSync('cwebp', ['-quiet', '-lossless', '-exact', '-m', '6', '-o', '-', '--', '-'], { input: pam, maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`cwebp failed (brew install webp): ${r.error?.message ?? r.stderr}`)
  let at = 0
  const parts = json.bufferViews.map((_, i) => i === image ? r.stdout : viewOf(json, bin, i))
  const bufferViews = json.bufferViews.map((v, i) => { const view = { ...v, byteOffset: at, byteLength: parts[i].length }; at += parts[i].length + (4 - parts[i].length % 4) % 4; return view })
  fs.writeFileSync(out, glbBytes({ ...json, bufferViews, buffers: [{ byteLength: at }] }, Buffer.concat(parts.map((p) => Buffer.concat([p, Buffer.alloc((4 - p.length % 4) % 4)])))))
}
