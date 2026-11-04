// Contact sheet: each skin atlas drawn on its mesh (tier 0, atlas as the albedo, headlamp shading) from front, back and side.
//   node scripts/skins/contact-sheet.mjs <out.png> <mesh-id>:<skin.webp>[:label] ...
import { execFileSync } from 'node:child_process'
import { readTiers, readRgba, rasterise, makeView, uvAt, sample, lambert, writePng } from './lib.mjs'
import { composeGrid } from './render-control.mjs'

const [out, ...specs] = process.argv.slice(2)
if (!out || !specs.length) throw new Error('usage: contact-sheet.mjs <out.png> <mesh-id>:<skin.webp>[:label] ...')
const CELL = 360, ANGLES = [0, Math.PI, Math.PI / 2]
const cells = []
const meshes = new Map()
for (const spec of specs) {
  const [id, file] = spec.split(':')
  if (!meshes.has(id)) meshes.set(id, readTiers(id).tiers[0])
  const t = meshes.get(id)
  const skin = readRgba(file)
  for (const az of ANGLES) {
    const view = makeView(az, CELL, CELL, { halfH: 0.54 })
    cells.push(rasterise(t, view, (a, b, c, l0, l1, l2, n) => {
      const [u, v] = uvAt(t, a, b, c, l0, l1, l2)
      const col = sample(skin, u, v)
      const k = 0.78 + 0.22 * lambert(n, [-view.dir[0] - 0.35 * view.right[0], 0.6, -view.dir[2] - 0.35 * view.right[2]])
      return [col[0] * k, col[1] * k, col[2] * k]
    }))
  }
}
const grid = composeGrid(cells, 3, CELL)
const labels = specs.map((s) => s.split(':')[2] ?? s.split(':')[1].split('/').pop().replace(/\.webp$/, ''))
writePng(out, grid)
const draw = labels.flatMap((l, i) => ['-annotate', `+6+${i * CELL + 16}`, l])
execFileSync('magick', [out, '-font', '/System/Library/Fonts/Helvetica.ttc', '-fill', 'black', '-pointsize', '15', ...draw, out])
console.log('wrote', out)
