// Gate: most terrain triangles take a cheap ground path: 'ground' (one layer at all three corners, no cliff) or 'rock' (all three corners full cliff); only 'blend' triangles pay for weights (design/07-terrain-material.md). Gates L0, which holds most of the drawn triangles; reports every LOD and far.mesh.
//   node scripts/check-ground-paths.mjs          the package at GAME_PKG, else the one public/world/latest.json names
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodeMesh, dequantize } from '../src/world/mesh.js'
import { pathOf, LAYERS } from '../src/world/ground-layers.js'
import { tileName } from '../src/world/format.js'
import { LOD_COUNT } from '../src/game/world/select.js'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const MIN_SHARE = 0.6
const dir = process.env.GAME_PKG ?? resolve(ROOT, 'public/world', JSON.parse(readFileSync(resolve(ROOT, 'public/world/latest.json'), 'utf8')).key)
const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8'))
const read = (p) => new Uint8Array(readFileSync(resolve(dir, p)))

function share(m) {
  const d = dequantize(m), layers = new Set()
  const n = { ground: 0, rock: 0, blend: 0 }
  for (let f = 0; f < m.index.length; f += 3) n[pathOf(m.ground, d.normal, m.index[f], m.index[f + 1], m.index[f + 2])]++
  for (let v = 0; v < m.ground.length; v += 3) { layers.add(m.ground[v]); if (m.ground[v + 2] > 0) layers.add(m.ground[v + 1]) }
  for (const l of layers) if (l >= LAYERS.length) throw new Error(`ground layer ${l} is past the ${LAYERS.length} layers`)
  return { n, tris: m.index.length / 3, layers }
}

let failures = 0
const used = new Set()
const per = Array.from({ length: LOD_COUNT }, () => ({ ground: 0, rock: 0, blend: 0, tris: 0 }))
for (const t of manifest.tiles) {
  for (let k = 0; k < LOD_COUNT; k++) {
    const s = share(decodeMesh(read(`tiles/${tileName(t.i, t.j)}.L${k}.mesh`)))
    for (const key of ['ground', 'rock', 'blend']) per[k][key] += s.n[key]
    per[k].tris += s.tris
    for (const l of s.layers) used.add(LAYERS[l])
  }
}
console.log(`package ${manifest.key}: ${manifest.tiles.length} tiles`)
per.forEach((p, k) => {
  const r = (p.ground + p.rock) / p.tris, ok = k > 0 || r >= MIN_SHARE, pc = (x) => `${((x / p.tris) * 100).toFixed(1)}%`
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} L${k}: ${(r * 100).toFixed(1)}% of ${p.tris} triangles take a cheap path (ground ${pc(p.ground)}, rock ${pc(p.rock)}; blend ${pc(p.blend)}; ${k === 0 ? `need ${MIN_SHARE * 100}%` : 'no gate: coarser LODs span more of each border'})`)
})
const far = share(decodeMesh(read('far.mesh')))
console.log(`  ok   far.mesh: ${(((far.n.ground + far.n.rock) / far.tris) * 100).toFixed(1)}% of ${far.tris} triangles take a cheap path (no gate)`)
console.log(`  layers used: ${[...used].sort().join(', ')}`)
process.exit(failures ? 1 : 0)
