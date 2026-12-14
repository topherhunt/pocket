// Shared pieces of the NPC skin workflow (design/pocket/systems/npc-skins.md): the mesh read from
// its GLB, an orthographic software rasteriser that renders a view plus its depth buffer, and PNG io via ImageMagick.

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { readTiers, readAtlas, CREATURES_DIR } from '../../tools/peoples/uvbake.mjs'
import path from 'node:path'

export { readTiers, readAtlas, CREATURES_DIR }
/** A skin master's side: the mesh's UV square, projected at twice the shipped 256 px so the pack's downsample antialiases it. */
export const ATLAS_W = 512, ATLAS_H = 512

/** Raw RGBA bytes of any image file: { width, height, data }. */
export function readRgba(file) {
  const [w, h] = execFileSync('magick', ['identify', '-format', '%w %h', file + '[0]']).toString().split(' ').map(Number)
  const data = execFileSync('magick', [file + '[0]', '-depth', '8', 'rgba:-'], { maxBuffer: 1 << 29 })
  return { width: w, height: h, data }
}

export function writePng(file, { width, height, data }) {
  execFileSync('magick', ['-size', `${width}x${height}`, '-depth', '8', 'rgba:-', file], { input: Buffer.from(data.buffer ?? data, data.byteOffset, data.byteLength), maxBuffer: 1 << 29 })
}

/** Bilinear sample of an RGBA image at pixel-space (x, y); wraps nothing, clamps. Returns [r,g,b,a] 0-255. */
export function sample(img, x, y, out = [0, 0, 0, 0]) {
  const { width: W, height: H, data } = img
  x = Math.min(Math.max(x - 0.5, 0), W - 1); y = Math.min(Math.max(y - 0.5, 0), H - 1)
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1)
  const fx = x - x0, fy = y - y0
  for (let c = 0; c < 4; c++) {
    const a = data[(y0 * W + x0) * 4 + c], b = data[(y0 * W + x1) * 4 + c], d = data[(y1 * W + x0) * 4 + c], e = data[(y1 * W + x1) * 4 + c]
    out[c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy
  }
  return out
}

/** Orthographic view of the figure from azimuth `az` (radians about Y; 0 looks down -x, the mesh's face side). Maps body (x,y,z) to pixel and depth. */
export function makeView(az, W, H, { halfH = 0.56, cy = 0.5 } = {}) {
  const dir = [-Math.cos(az), 0, -Math.sin(az)] // camera looks along dir
  const right = [-Math.sin(az), 0, Math.cos(az)] // pixel x grows along right
  const s = H / (2 * halfH)
  return {
    W, H, az, dir, right,
    project(p, i, out) { // out = [px, py, depth]; depth grows away from the camera
      out[0] = W / 2 + (p[i] * right[0] + p[i + 2] * right[2]) * s
      out[1] = H / 2 - (p[i + 1] - cy) * s
      out[2] = p[i] * dir[0] + p[i + 2] * dir[2]
      return out
    },
  }
}

/** Rasterise tier `t` of a mesh into `view`; `shade(tri, l0, l1, l2, nrm)` returns [r,g,b]. Result: rgba + depth (Infinity where empty). */
export function rasterise(t, view, shade) {
  const { W, H } = view
  const rgba = new Uint8ClampedArray(W * H * 4), depth = new Float32Array(W * H).fill(Infinity)
  const pa = [0, 0, 0], pb = [0, 0, 0], pc = [0, 0, 0]
  for (let i = 0, tri = 0; i < t.indices.length; i += 3, tri++) {
    const a = t.indices[i], b = t.indices[i + 1], c = t.indices[i + 2]
    view.project(t.positions, a * 3, pa); view.project(t.positions, b * 3, pb); view.project(t.positions, c * 3, pc)
    const den = (pb[1] - pc[1]) * (pa[0] - pc[0]) + (pc[0] - pb[0]) * (pa[1] - pc[1])
    if (Math.abs(den) < 1e-9) continue
    const x0 = Math.max(0, Math.floor(Math.min(pa[0], pb[0], pc[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(pa[0], pb[0], pc[0])))
    const y0 = Math.max(0, Math.floor(Math.min(pa[1], pb[1], pc[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(pa[1], pb[1], pc[1])))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const cx = x + 0.5, cy = y + 0.5
      const l0 = ((pb[1] - pc[1]) * (cx - pc[0]) + (pc[0] - pb[0]) * (cy - pc[1])) / den
      const l1 = ((pc[1] - pa[1]) * (cx - pc[0]) + (pa[0] - pc[0]) * (cy - pc[1])) / den
      const l2 = 1 - l0 - l1
      if (l0 < 0 || l1 < 0 || l2 < 0) continue
      const z = l0 * pa[2] + l1 * pb[2] + l2 * pc[2]
      const o = y * W + x
      if (z >= depth[o]) continue
      depth[o] = z
      const nrm = [0, 0, 0]
      for (let d = 0; d < 3; d++) nrm[d] = l0 * t.normals[a * 3 + d] + l1 * t.normals[b * 3 + d] + l2 * t.normals[c * 3 + d]
      const col = shade(a, b, c, l0, l1, l2, nrm)
      rgba[o * 4] = col[0]; rgba[o * 4 + 1] = col[1]; rgba[o * 4 + 2] = col[2]; rgba[o * 4 + 3] = 255
    }
  }
  return { width: W, height: H, data: rgba, depth }
}

/** The point l0*a + l1*b + l2*c of mesh t in `img`'s pixels, whatever its size (a 256 px shipped atlas or a 512 px master). */
export function uvAt(t, a, b, c, l0, l1, l2, img) {
  return [(l0 * t.uvs[a * 2] + l1 * t.uvs[b * 2] + l2 * t.uvs[c * 2]) * img.width, (l0 * t.uvs[a * 2 + 1] + l1 * t.uvs[b * 2 + 1] + l2 * t.uvs[c * 2 + 1]) * img.height]
}

/** Pixel size of a whole-atlas image at which a texel sampled at (u, v) in [0,1] reads. */
export function lambert(n, light = [-0.45, 0.65, -0.6]) {
  const l = Math.hypot(...light), len = Math.hypot(...n) || 1
  return Math.max(0, (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / (l * len))
}
