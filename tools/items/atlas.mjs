// Packs the item icons (design/pocket/art/items/<id>.jpg) into one atlas, public/items/atlas.jpg, with the cell order in atlas.json: `node tools/items/atlas.mjs`. Deterministic: the same icons give the same bytes. ImageMagick runs under a 1 GiB cap.
import { execFileSync } from 'node:child_process'
import { writeFileSync, existsSync } from 'node:fs'
import { ALL } from '../../src/pocket/items/index.js'

const CELL = 64
const COLS = 12
const SRC = new URL('../../design/pocket/art/items/', import.meta.url).pathname
const OUT = new URL('../../public/items/', import.meta.url).pathname

const ids = ALL.map((i) => i.id)
const files = ids.map((id) => {
  const f = `${SRC}${id}.jpg`
  if (!existsSync(f)) throw new Error(`atlas: no icon for ${id} at ${f}`)
  return f
})
execFileSync('magick', ['montage', '-limit', 'memory', '1GiB', '-limit', 'map', '1GiB','-define', `jpeg:size=${CELL * 2}x${CELL * 2}`, ...files, '-font', '/System/Library/Fonts/Helvetica.ttc', '-tile', `${COLS}x`, '-geometry', `${CELL}x${CELL}+0+0`, '-background', '#14181f', '-strip', '-sampling-factor', '4:2:0', '-quality', '82', `${OUT}atlas.jpg`], { stdio: 'inherit' })
writeFileSync(`${OUT}atlas.json`, `${JSON.stringify({ cell: CELL, cols: COLS, rows: Math.ceil(ids.length / COLS), ids })}\n`)
console.log(`atlas: ${ids.length} icons, ${COLS}x${Math.ceil(ids.length / COLS)} cells of ${CELL}px`)
