// Gate: most terrain triangles sit in a mesh's one-fetch run (before blendStart), every triangle there really is one layer or full rock, and no way's mask reaches one that is ground (design/07-terrain-material.md). Gates L0, which holds most of the drawn triangles; reports every LOD and far.mesh.
//   node scripts/check-ground-paths.mjs          the package at GAME_PKG, else the one public/world/latest.json names
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodeMesh, dequantize } from '../src/world/mesh.js'
import { pathOf, LAYER, LAYERS, WAY_BAND, WAY_RANGE_M, WAY_TEXELS } from '../src/world/ground-layers.js'
import { TILE, tileName } from '../src/world/format.js'
import { LOD_COUNT } from '../src/game/world/select.js'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const MIN_SHARE = 0.6
const dir = process.env.GAME_PKG ?? resolve(ROOT, 'public/world', JSON.parse(readFileSync(resolve(ROOT, 'public/world/latest.json'), 'utf8')).key)
const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8'))
const read = (p) => new Uint8Array(readFileSync(resolve(dir, p)))

// A one-fetch ground corner must, by the tile's mask, be solid way when it names a way's layer, and otherwise past the reach of every way. The mask is coarser than the bake's distances, so a texel's width is allowed.
function wayOk(where, tri, ways, m, x, z, layer) {
  const texel = (d) => Math.min(WAY_TEXELS - 1, Math.floor((d / TILE) * WAY_TEXELS))
  const o = (texel(z - m.z0) * WAY_TEXELS + texel(x - m.x0)) * 2
  const metres = (b) => (1 - b / 255) * WAY_RANGE_M
  const road = metres(ways[o]), path = metres(ways[o + 1]), slop = TILE / WAY_TEXELS
  const ok = layer === LAYER.cobble ? road <= WAY_BAND[0].inner + slop : layer === LAYER.path ? path <= WAY_BAND[1].inner + slop : road >= WAY_BAND[0].outer - slop && path >= WAY_BAND[1].outer - slop
  if (!ok) throw new Error(`${where}: one-fetch triangle ${tri} (layer ${LAYERS[layer]}) disagrees with the way mask: road ${road.toFixed(2)} m, path ${path.toFixed(2)} m`)
}

// far.mesh is one draw of the cheap program, so a corner may disagree there; `strict` holds tile meshes to the promise. `ways` is the tile's mask, or null.
function share(m, where, strict, ways) {
  const d = dequantize(m), layers = new Set()
  const n = { ground: 0, rock: 0, blend: 0 }
  for (let f = 0; f < m.index.length; f += 3) {
    const path = pathOf(m.ground, d.normal, m.index[f], m.index[f + 1], m.index[f + 2])
    if (f >= m.blendStart) n.blend++
    else if (path !== 'blend') {
      n[path]++
      if (path === 'ground' && ways !== null) for (const v of [m.index[f], m.index[f + 1], m.index[f + 2]]) {
        wayOk(where, f / 3, ways, m, d.position[v * 3], d.position[v * 3 + 2], m.ground[v * 4])
      }
    }
    else if (strict) throw new Error(`${where}: triangle ${f / 3} is in the one-fetch run but needs the blend program`)
    else n.ground++
  }
  for (let v = 0; v < m.ground.length; v += 4) { layers.add(m.ground[v]); if (m.ground[v + 2] > 0) layers.add(m.ground[v + 1]) }
  for (const l of layers) if (l >= LAYERS.length) throw new Error(`ground layer ${l} is past the ${LAYERS.length} layers`)
  return { n, tris: m.index.length / 3, layers }
}

let failures = 0, wayTiles = 0
const used = new Set()
const per = Array.from({ length: LOD_COUNT }, () => ({ ground: 0, rock: 0, blend: 0, tris: 0 }))
for (const t of manifest.tiles) {
  const waysPath = `tiles/${tileName(t.i, t.j)}.ways`, ways = existsSync(resolve(dir, waysPath)) ? read(waysPath) : null
  if (ways !== null) wayTiles++
  for (let k = 0; k < LOD_COUNT; k++) {
    const path = `tiles/${tileName(t.i, t.j)}.L${k}.mesh`, s = share(decodeMesh(read(path)), path, true, ways)
    for (const key of ['ground', 'rock', 'blend']) per[k][key] += s.n[key]
    per[k].tris += s.tris
    for (const l of s.layers) used.add(LAYERS[l])
  }
}
console.log(`package ${manifest.key}: ${manifest.tiles.length} tiles, ${wayTiles} with ways`)
per.forEach((p, k) => {
  const r = (p.ground + p.rock) / p.tris, ok = k > 0 || r >= MIN_SHARE, pc = (x) => `${((x / p.tris) * 100).toFixed(1)}%`
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} L${k}: ${(r * 100).toFixed(1)}% of ${p.tris} triangles take a cheap path (ground ${pc(p.ground)}, rock ${pc(p.rock)}; blend ${pc(p.blend)}; ${k === 0 ? `need ${MIN_SHARE * 100}%` : 'no gate: coarser LODs span more of each border'})`)
})
const far = share(decodeMesh(read('far.mesh')), 'far.mesh', false, null)
console.log(`  ok   far.mesh: ${(((far.n.ground + far.n.rock) / far.tris) * 100).toFixed(1)}% of ${far.tris} triangles take a cheap path (no gate)`)
console.log(`  layers used: ${[...used].sort().join(', ')}`)
process.exit(failures ? 1 : 0)
