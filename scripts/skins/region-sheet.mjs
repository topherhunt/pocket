// Region contact sheet: every look of one gender on its mesh, front view, one row per set (region).
//   node scripts/skins/region-sheet.mjs <out.png> <mesh-id> [skinDir=tools/peoples/skins]
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { readTiers, readRgba, rasterise, makeView, uvAt, sample, lambert, writePng } from './lib.mjs'
import { composeGrid } from './render-control.mjs'

const [out, mesh, dir = 'tools/peoples/skins'] = process.argv.slice(2)
if (!out || !mesh) throw new Error('usage: region-sheet.mjs <out.png> <mesh-id> [skinDir]')
const CELL = 200, COLS = 6
const looks = Object.entries(JSON.parse(readFileSync(new URL('./looks.json', import.meta.url))).looks).filter(([, l]) => l.mesh === mesh)
const sets = ['unique', 'common', 'forest', 'snow', 'swamp', 'jungle', 'canyon', 'desert']
const t = readTiers(mesh).tiers[0]
const cells = [], labels = []
for (const set of sets) {
  const row = looks.filter(([, l]) => l.set === set)
  for (let i = 0; i < COLS; i++) {
    const e = row[i]
    if (!e) { cells.push({ width: CELL, height: CELL, data: new Uint8ClampedArray(CELL * CELL * 4) }); labels.push(''); continue }
    const skin = readRgba(`${dir}/${mesh}--${e[0]}.webp`)
    const view = makeView(0, CELL, CELL, { halfH: 0.54 })
    cells.push(rasterise(t, view, (a, b, c, l0, l1, l2, n) => {
      const [u, v] = uvAt(t, a, b, c, l0, l1, l2, skin)
      const col = sample(skin, u, v)
      const k = 0.85 + 0.15 * lambert(n, [-view.dir[0] - 0.35 * view.right[0], 0.6, -view.dir[2] - 0.35 * view.right[2]])
      return [col[0] * k, col[1] * k, col[2] * k]
    }))
    labels.push(`${set}:${e[1].role}`)
  }
}
writePng(out, composeGrid(cells, COLS, CELL))
const draw = labels.flatMap((l, i) => l ? ['-annotate', `+${(i % COLS) * CELL + 4}+${Math.floor(i / COLS) * CELL + 14}`, l] : [])
execFileSync('magick', [out, '-font', '/System/Library/Fonts/Helvetica.ttc', '-fill', 'black', '-pointsize', '13', ...draw, out])
console.log('wrote', out)
