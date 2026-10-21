/**
 * Every flora tile image (design/pocket/art/flora-tiles/<id>.jpg) to a seamless 128 px <id>-128.png.
 *
 *   node tools/trees/flora-tiles.mjs [--force]
 *
 * Seamless by crossfade: the image rolled half a tile has continuous edges and a seam through
 * the middle, so the output is the rolled copy at the edges fading to the original in the
 * centre, where the rolled copy's seam is never shown. A frond (`*-frond-*`) wraps top to bottom
 * only, so its midrib stays down the middle and its side edges stay the leaf's edges.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const DIR = path.join(ROOT, 'design/pocket/art/flora-tiles')
const SIZE = 1000, OUT = 128
const force = process.argv.includes('--force')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flora-tiles-'))
const masks = { box: 'max(abs(i/w-0.5),abs(j/h-0.5))', rows: 'abs(j/h-0.5)' }
for (const [name, q] of Object.entries(masks)) {
  execFileSync('magick', ['-size', `${SIZE}x${SIZE}`, 'xc:', '-fx', `qq=${q}*2; tt=min(max((qq-0.55)/0.4,0),1); tt*tt*(3-2*tt)`, path.join(tmp, `${name}.png`)])
}
for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith('.jpg'))) {
  const id = file.slice(0, -4)
  const out = path.join(DIR, `${id}-${OUT}.png`)
  if (!force && fs.existsSync(out)) continue
  const src = path.join(DIR, file)
  const frond = id.includes('-frond-')
  execFileSync('magick', [src, '-resize', `${SIZE}x${SIZE}!`, '(', src, '-resize', `${SIZE}x${SIZE}!`, '-roll', `+${frond ? 0 : SIZE / 2}+${SIZE / 2}`, ')',
    path.join(tmp, frond ? 'rows.png' : 'box.png'), '-composite', '-filter', 'Lanczos', '-resize', `${OUT}x${OUT}`, out])
  console.log(`ok   ${id}-${OUT}.png`)
}
fs.rmSync(tmp, { recursive: true })
