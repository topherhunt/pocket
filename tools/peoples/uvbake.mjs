// ---------------------------------------------------------------------------
// A shipped people's mesh seen from its texture: the GLB's tiers rasterised into
// the colour atlas's UV space, so every texel knows the body point, normal and
// dominant bone behind it. The variety painter (paint-variety.mjs) classifies
// regions and draws skin-layer overlays from that, in the same space the shader
// reads them.
// ---------------------------------------------------------------------------

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readAccessor, readGlb } from '../creatures/apply-rig-edit.mjs'
import { ATLAS_TILES } from '../creatures/ship-skinned.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const CREATURES_DIR = path.join(ROOT, 'public/creatures')

/** The shipped atlas decoded to RGBA bytes: { width, height, data }. */
export function readAtlas(id) {
  const file = path.join(CREATURES_DIR, `${id}.webp`)
  const [w, h] = execFileSync('magick', ['identify', '-format', '%w %h', file]).toString().split(' ').map(Number)
  const data = execFileSync('magick', [file, '-alpha', 'off', '-depth', '8', 'rgba:-'], { maxBuffer: 1 << 28 })
  if (data.length !== w * h * 4) throw new Error(`${file}: decoded ${data.length} bytes for ${w}x${h}`)
  return { width: w, height: h, data }
}

/** Tiers of the shipped GLB, top first: positions, normals, uvs, indices, joints, weights; and the joint names in skin order. */
export function readTiers(id) {
  const { json, bin } = readGlb(path.join(CREATURES_DIR, `${id}.glb`))
  const joints = json.skins[0].joints.map((n) => json.nodes[n].name)
  const tiers = json.meshes.map((m) => {
    const a = m.primitives[0].attributes
    return {
      name: m.name,
      positions: readAccessor(json, bin, a.POSITION), normals: readAccessor(json, bin, a.NORMAL), uvs: readAccessor(json, bin, a.TEXCOORD_0),
      joints: readAccessor(json, bin, a.JOINTS_0), weights: readAccessor(json, bin, a.WEIGHTS_0), indices: readAccessor(json, bin, m.primitives[0].indices),
    }
  }).sort((a, b) => b.indices.length - a.indices.length)
  const extras = json.scenes[0].extras.biped
  return { tiers, joints, extras }
}

/** Atlas rows of each tier's tile: [{ y0, side }], in the atlas's own pixels. */
export function tileRects() {
  let y0 = 0
  return ATLAS_TILES.map((side) => { const r = { y0, side }; y0 += side; return r })
}

/**
 * Every tier rasterised into a `scale` fraction of the atlas: per texel its body point (x, y, z), normal, dominant joint (-1 where no triangle reaches), the tier index and the tile-local uv. Triangle texels are filled by barycentric centre test, then holes one texel from a filled one are closed by copying a neighbour, so a texel on a seam still has a body behind it.
 */
export function bakeTexels(tiers, atlasW, atlasH, scale) {
  const W = Math.round(atlasW * scale), H = Math.round(atlasH * scale)
  const N = W * H
  const out = { W, H, pos: new Float32Array(N * 3), nor: new Float32Array(N * 3), bone: new Int16Array(N).fill(-1), tier: new Int8Array(N).fill(-1), filled: new Uint8Array(N) }
  tiers.forEach((t, k) => {
    const { uvs, positions, normals, joints, weights, indices } = t
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2]
      const px = [a, b, c].map((v) => uvs[v * 2] * W)
      const py = [a, b, c].map((v) => uvs[v * 2 + 1] * H)
      const minX = Math.max(0, Math.floor(Math.min(...px)) - 1), maxX = Math.min(W - 1, Math.ceil(Math.max(...px)) + 1)
      const minY = Math.max(0, Math.floor(Math.min(...py)) - 1), maxY = Math.min(H - 1, Math.ceil(Math.max(...py)) + 1)
      const den = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2])
      if (Math.abs(den) < 1e-9) continue
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const cx = x + 0.5, cy = y + 0.5
          const l0 = ((py[1] - py[2]) * (cx - px[2]) + (px[2] - px[1]) * (cy - py[2])) / den
          const l1 = ((py[2] - py[0]) * (cx - px[2]) + (px[0] - px[2]) * (cy - py[2])) / den
          const l2 = 1 - l0 - l1
          const e = -0.35 // a texel centre just outside still counts: islands are tiny
          if (l0 < e || l1 < e || l2 < e) continue
          const o = y * W + x
          if (out.filled[o] && out.tier[o] !== k) continue
          const inside = l0 >= 0 && l1 >= 0 && l2 >= 0
          if (out.filled[o] === 2 && !inside) continue
          out.filled[o] = inside ? 2 : 1
          out.tier[o] = k
          const bl = [l0, l1, l2], vs = [a, b, c]
          for (let d = 0; d < 3; d++) {
            let p = 0, n = 0
            for (let q = 0; q < 3; q++) { p += bl[q] * positions[vs[q] * 3 + d]; n += bl[q] * normals[vs[q] * 3 + d] }
            out.pos[o * 3 + d] = p
            out.nor[o * 3 + d] = n
          }
          const best = bl.indexOf(Math.max(...bl)), v = vs[best]
          let bw = -1
          for (let q = 0; q < 4; q++) if (weights[v * 4 + q] > bw) { bw = weights[v * 4 + q]; out.bone[o] = joints[v * 4 + q] }
        }
      }
    }
  })
  return out
}
