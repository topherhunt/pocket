// Renders the mannequin control sheet for a mesh: four views (front, left, back, right) in a 2x2 grid, flat region colours from the
// vary mask (skin / hair / cloth / accent) with soft lambert shading. Usage: node scripts/skins/render-control.mjs <mesh-id> <out.png> [cell=512]
import { readTiers, readRgba, rasterise, makeView, uvAt, sample, lambert, writePng, CREATURES_DIR } from './lib.mjs'
import path from 'node:path'

export const VIEWS = [0, Math.PI / 2, Math.PI, -Math.PI / 2] // front, +z side, back, -z side
const REGION = { skin: [201, 148, 110], hair: [70, 48, 34], cloth: [190, 186, 176], accent: [150, 130, 100] }

export function maskColor(mask, base, u, v) {
  // the mask atlas's column 0, a square tile of its height: red skin, green hair, blue cloth, yellow accent, black kept
  const k = mask.height / base.height
  const [r, g, b] = sample(mask, u * k, v * k)
  const m = [r, g, b]
  const hi = (x) => x > 140
  if (hi(m[0]) && hi(m[1]) && !hi(m[2])) return REGION.accent
  if (hi(m[0]) && !hi(m[1])) return REGION.skin
  if (hi(m[1]) && !hi(m[0])) return REGION.hair
  if (hi(m[2])) return REGION.cloth
  return null
}

export function renderSheet(id, cell = 512) {
  const { tiers } = readTiers(id)
  const t = tiers[0]
  const mask = readRgba(path.join(CREATURES_DIR, `${id}.vary.webp`))
  const base = readRgba(path.join(CREATURES_DIR, `${id}.webp`))
  const views = VIEWS.map((az) => makeView(az, cell, cell))
  return views.map((view) => rasterise(t, view, (a, b, c, l0, l1, l2, n) => {
    const [pu, pv] = uvAt(t, a, b, c, l0, l1, l2, base)
    const mc = maskColor(mask, base, pu, pv)
    const col = mc ?? sample(base, pu, pv)
    const k = 0.5 + 0.5 * lambert(n, [view.dir[0] * -1 - 0.35 * view.right[0], 0.6, view.dir[2] * -1 - 0.35 * view.right[2]])
    return [col[0] * k, col[1] * k, col[2] * k]
  }))
}

export function composeGrid(images, cols, cell, bg = [235, 235, 235]) {
  const rows = Math.ceil(images.length / cols), W = cols * cell, H = rows * cell
  const out = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) { out[i * 4] = bg[0]; out[i * 4 + 1] = bg[1]; out[i * 4 + 2] = bg[2]; out[i * 4 + 3] = 255 }
  images.forEach((im, k) => {
    const ox = (k % cols) * cell, oy = Math.floor(k / cols) * cell
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const s = (y * im.width + x) * 4
      if (im.data[s + 3] === 0) continue
      const d = ((oy + y) * W + ox + x) * 4
      out[d] = im.data[s]; out[d + 1] = im.data[s + 1]; out[d + 2] = im.data[s + 2]
    }
  })
  return { width: W, height: H, data: out }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [id, out, cell = '512'] = process.argv.slice(2)
  if (!id || !out) throw new Error('usage: render-control.mjs <mesh-id> <out.png> [cell]')
  const views = renderSheet(id, Number(cell))
  writePng(out, composeGrid(views, 2, Number(cell)))
  console.log('wrote', out)
}
