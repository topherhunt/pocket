// Back-projects a restyled 4-view sheet (render-control.mjs layout) onto a mesh's colour atlas, all three LOD tiers at once.
// Per texel: body point + normal from uvbake's rasteriser, then a visibility-tested, normal-weighted blend over the four views.
// Texels no view sees well take the colour of the nearest well-seen texel in 3D. Islands are dilated so linear filtering never reads black.
//
//   node scripts/skins/project.mjs <mesh-id> <styled-sheet.png> <out.webp> [--png=debug.png]
import { execFileSync } from 'node:child_process'
import { bakeTexels, tileRects } from '../../tools/peoples/uvbake.mjs'
import { readTiers, readRgba, makeView, rasterise, sample, writePng, ATLAS_W, ATLAS_H } from './lib.mjs'
import { VIEWS } from './render-control.mjs'

const MIN_COS = 0.2 // views grazing a surface closer than this (cosine to the normal) contribute nothing
const BG_TOL = 30 // summed channel distance from the sheet's background colour that counts as background
const TRUST_W = 0.12 // total weight below which a texel is "unseen" and borrows from a neighbour in 3D

export function projectSheet(id, styled) {
  const cell = styled.width / 2
  const { tiers } = readTiers(id)
  const texels = bakeTexels(tiers, ATLAS_W, ATLAS_H, 1)
  const views = VIEWS.map((az, k) => {
    const view = makeView(az, cell, cell)
    // depth buffer of tier 0 gives visibility; its coverage, eroded, keeps texels off the silhouette where the restyle may drift
    const r = rasterise(tiers[0], view, () => [255, 255, 255])
    const ox = (k % 2) * cell, oy = Math.floor(k / 2) * cell
    const bgp = (sample(styled, ox + 3, oy + 3), sample(styled, ox + 3, oy + 3, [0, 0, 0, 0]))
    return { view, depth: r.depth, ox, oy, bg: bgp }
  })
  const N = texels.W * texels.H
  const acc = new Float32Array(N * 3), wsum = new Float32Array(N)
  const p = [0, 0, 0], rgb = [0, 0, 0, 0]
  const inside = (v, x, y, m) => {
    for (const [dx, dy] of [[m, 0], [-m, 0], [0, m], [0, -m]]) {
      const xx = Math.round(x + dx), yy = Math.round(y + dy)
      if (xx < 0 || yy < 0 || xx >= cell || yy >= cell || v.depth[yy * cell + xx] === Infinity) return false
    }
    return true
  }
  for (let o = 0; o < N; o++) {
    if (!texels.filled[o]) continue
    const n = [texels.nor[o * 3], texels.nor[o * 3 + 1], texels.nor[o * 3 + 2]]
    const nl = Math.hypot(...n) || 1
    for (const v of views) {
      const cosv = -(n[0] * v.view.dir[0] + n[2] * v.view.dir[2]) / nl
      if (cosv < MIN_COS) continue
      v.view.project(texels.pos, o * 3, p)
      const x = p[0], y = p[1]
      if (x < 0 || y < 0 || x >= cell || y >= cell) continue
      const d = v.depth[Math.min(cell - 1, Math.floor(y)) * cell + Math.min(cell - 1, Math.floor(x))]
      if (!(d > p[2] - 0.012)) continue // something nearer the camera hides this texel
      if (!inside(v, x, y, 4)) continue
      sample(styled, v.ox + x, v.oy + y, rgb)
      if (Math.abs(rgb[0] - v.bg[0]) + Math.abs(rgb[1] - v.bg[1]) + Math.abs(rgb[2] - v.bg[2]) < BG_TOL) continue // background bled in
      const w = cosv * cosv * cosv
      acc[o * 3] += rgb[0] * w; acc[o * 3 + 1] += rgb[1] * w; acc[o * 3 + 2] += rgb[2] * w; wsum[o] += w
    }
  }
  const out = new Uint8ClampedArray(N * 4)
  const good = new Uint8Array(N)
  const grid = new Map(), key = (x, y, z) => `${Math.floor(x / 0.03)},${Math.floor(y / 0.03)},${Math.floor(z / 0.03)}`
  for (let o = 0; o < N; o++) {
    if (!texels.filled[o] || wsum[o] < TRUST_W) continue
    good[o] = 1
    for (let c = 0; c < 3; c++) out[o * 4 + c] = acc[o * 3 + c] / wsum[o]
    out[o * 4 + 3] = 255
    const k = key(texels.pos[o * 3], texels.pos[o * 3 + 1], texels.pos[o * 3 + 2])
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(o)
  }
  let borrowed = 0, unfilled = 0
  for (let o = 0; o < N; o++) {
    if (good[o] || !texels.filled[o]) continue
    const px = texels.pos[o * 3], py = texels.pos[o * 3 + 1], pz = texels.pos[o * 3 + 2]
    let best = -1, bd = Infinity
    for (let r = 1; r <= 6 && best < 0; r++) {
      const cx = Math.floor(px / 0.03), cy = Math.floor(py / 0.03), cz = Math.floor(pz / 0.03)
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
        const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`)
        if (!list) continue
        for (const q of list) {
          const d = (texels.pos[q * 3] - px) ** 2 + (texels.pos[q * 3 + 1] - py) ** 2 + (texels.pos[q * 3 + 2] - pz) ** 2
          if (d < bd) { bd = d; best = q }
        }
      }
    }
    if (best < 0) { unfilled++; continue }
    borrowed++
    for (let c = 0; c < 3; c++) out[o * 4 + c] = out[best * 4 + c]
    out[o * 4 + 3] = 255
  }
  dilate(out, texels.W, texels.H, 4)
  // tile gutters outside every island stay mid-grey rather than black so a stray sample is not a hole
  for (let o = 0; o < N; o++) if (out[o * 4 + 3] === 0) { out[o * 4] = out[o * 4 + 1] = out[o * 4 + 2] = 110; out[o * 4 + 3] = 255 }
  return { image: { width: texels.W, height: texels.H, data: out }, stats: { texels: texels.filled.reduce((s, v) => s + (v ? 1 : 0), 0), seen: good.reduce((s, v) => s + v, 0), borrowed, unfilled } }
}

function dilate(data, W, H, passes) {
  for (let pass = 0; pass < passes; pass++) {
    const src = data.slice()
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = y * W + x
      if (src[o * 4 + 3]) continue
      let r = 0, g = 0, b = 0, n = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue
        const q = yy * W + xx
        if (src[q * 4 + 3]) { r += src[q * 4]; g += src[q * 4 + 1]; b += src[q * 4 + 2]; n++ }
      }
      if (n) { data[o * 4] = r / n; data[o * 4 + 1] = g / n; data[o * 4 + 2] = b / n; data[o * 4 + 3] = 255 }
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [id, sheet, out, ...rest] = process.argv.slice(2)
  if (!id || !sheet || !out) throw new Error('usage: project.mjs <mesh-id> <styled-sheet.png> <out.webp> [--png=debug.png]')
  const styled = readRgba(sheet)
  if (styled.width !== styled.height) throw new Error(`${sheet}: expected a square 2x2 sheet, got ${styled.width}x${styled.height}`)
  const { image, stats } = projectSheet(id, styled)
  const png = rest.find((a) => a.startsWith('--png='))?.slice(6) ?? out.replace(/\.webp$/, '.png')
  writePng(png, image)
  execFileSync('magick', [png, '-quality', '88', '-define', 'webp:method=6', out])
  console.log(`wrote ${out}`, JSON.stringify(stats))
}
