// Step E -- bake the v3 island to public/world-v3/<seed>/ for the client to boot from (§31, src/v3/bake.js).
//
//   node scripts/bake-v3.mjs [--seed N] [--out dir] [--force]
//
// A bake already made by this VERSION and the default tune is kept unless --force (deploy runs this every time). Written beside the target and swapped in at the end, so a bake killed partway leaves the old one standing.

import { mkdirSync, rmSync, renameSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { SEED } from '../src/v2/config.js'
import { VERSION, generate, tuneKey } from '../src/v3/generate.js'
import { eachTile, pyramid } from '../src/v3/tiles.js'
import { BAKE_DIR, bakeFiles } from '../src/v3/bake.js'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback
}
const seed = Number(opt('seed', SEED))
if (!Number.isInteger(seed)) throw new Error(`bake-v3: --seed must be an integer, got ${opt('seed')}`)
const out = opt('out', join('public', BAKE_DIR, String(seed)))
const part = `${out}.part`
const current = join(out, 'island.json')
if (!args.includes('--force') && existsSync(current)) {
  const m = JSON.parse(readFileSync(current, 'utf8'))
  if (m.v === VERSION && m.bake.tuneKey === tuneKey(null)) {
    console.log(`bake-v3: ${out} is already ${VERSION}, kept (--force to rebake)`)
    process.exit(0)
  }
}

const t0 = Date.now()
const r = generate({ seed, log: (line) => console.log(line) })
rmSync(part, { recursive: true, force: true })
let bytes = 0
const manifest = bakeFiles(pyramid(r), (fn) => eachTile(r.height, r.n, r.cell, fn), (path, data) => {
  const file = join(part, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof data === 'string' ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
  bytes += typeof data === 'string' ? data.length : data.byteLength
})
if (existsSync(out)) rmSync(out, { recursive: true })
renameSync(part, out)
console.log(`baked island ${seed} (${manifest.v}) to ${out}: base ${manifest.n}^2, ${manifest.bake.tiles} tiles, ${(bytes / 1048576).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
