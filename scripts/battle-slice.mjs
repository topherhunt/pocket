// Copies a square of a baked v17 sector into public/battle/slice/, the battle simulator's own piece of ground (battle.html).
// Run: node --max-old-space-size=3500 scripts/battle-slice.mjs [sector] [x] [z]. Seconds; the copy is committed, so a re-bake of the sector never moves it.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { makeGround, LAYERS, RES } from './v17-mesh.mjs'

const SIZE = 256 // the square walked on (m), whole level-0 tiles
const AROUND = 256 // the country drawn beyond it (m), whole level-2 tiles
const OUT = 'public/battle/slice'
const sector = process.argv[2] ?? 's0', X = Number(process.argv[3] ?? 1088), Z = Number(process.argv[4] ?? -384)
const dir = `public/world-v17/${sector}`

const ground = makeGround(dir), { index } = ground, map = index.map
const land = readFileSync(`${dir}/land.bin`)
const within = (t, x, z, size) => t.x >= x && t.z >= z && t.x + t.s <= x + size && t.z + t.s <= z + size
const near = index.tiles.filter((t) => t.l === 0 && within(t, X, Z, SIZE))
if (near.length !== (SIZE / 32) ** 2) throw new Error(`battle-slice: ${near.length} fine tiles at ${X}, ${Z}; the square needs ${(SIZE / 32) ** 2}`)
const far = index.tiles.filter((t) => t.l === 2 && within(t, X - AROUND, Z - AROUND, SIZE + 2 * AROUND) && !within(t, X, Z, SIZE))

let at = 0
const parts = [], tiles = [...near, ...far].map((t) => {
  const bytes = t.nv * 20 + t.ni * 2, pad = (4 - (bytes % 4)) % 4
  parts.push(land.subarray(t.at, t.at + bytes), Buffer.alloc(pad))
  const tile = { l: t.l, x: t.x, z: t.z, s: t.s, y0: t.y0, y1: t.y1, nv: t.nv, ni: t.ni, at }
  at += bytes + pad
  return tile
})

// The two floor maps, cropped to the country drawn.
const px = Math.max(0, Math.round((X - AROUND - map.x0) / map.res)), pz = Math.max(0, Math.round((Z - AROUND - map.z0) / map.res))
const crop = { w: Math.min(map.w - px, (SIZE + 2 * AROUND) / map.res), h: Math.min(map.h - pz, (SIZE + 2 * AROUND) / map.res) }
mkdirSync(OUT, { recursive: true })
for (const name of ['floor', 'light']) execFileSync('cwebp', ['-quiet', '-q', '90', '-crop', px, pz, crop.w, crop.h, `${dir}/${name}.webp`, '-o', `${OUT}/${name}.webp`].map(String))

// The top floor's height at every half metre, in centimetres; -32768 where there is none.
const n = SIZE / RES, i0 = Math.ceil((X - ground.x0) / RES), j0 = Math.ceil((Z - ground.z0) / RES), H = new Int16Array(n * n)
let lost = 0
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const h = ground.H[((j0 + j) * map.w + i0 + i) * LAYERS]
  if (Number.isNaN(h)) lost++
  H[j * n + i] = Number.isNaN(h) ? -32768 : Math.round(h * 100)
}

const b = readFileSync(`${dir}/trees.bin`), all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), trees = []
for (let i = 0; i < all.length; i += 5) if (all[i] > X - AROUND && all[i] < X + SIZE + AROUND && all[i + 2] > Z - AROUND && all[i + 2] < Z + SIZE + AROUND) trees.push(...all.subarray(i, i + 5))

writeFileSync(`${OUT}/land.bin`, Buffer.concat(parts))
writeFileSync(`${OUT}/ground.bin`, Buffer.from(H.buffer))
writeFileSync(`${OUT}/trees.bin`, Buffer.from(new Float32Array(trees).buffer))
writeFileSync(`${OUT}/slice.json`, JSON.stringify({
  sun: index.sun, square: { x: X, z: Z, size: SIZE }, grid: { x0: ground.x0 + i0 * RES, z0: ground.z0 + j0 * RES, n, res: RES },
  map: { x0: map.x0 + px * map.res, z0: map.z0 + pz * map.res, w: crop.w, h: crop.h, res: map.res }, tiles,
}))
const kb = ['land.bin', 'ground.bin', 'trees.bin', 'floor.webp', 'light.webp', 'slice.json'].map((f) => `${f} ${(statSync(`${OUT}/${f}`).size / 1024).toFixed(0)} KB`)
console.log(`${near.length} fine tiles, ${far.length} coarse, ${trees.length / 5} trees and boulders, ${lost} columns with no floor\n${kb.join(', ')}`)
