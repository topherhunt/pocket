// The swamp's relief and still water (design/pocket/workstreams/terrain.md, "Swamp relief"), on the shipped island bake.
//
// Pins what fails silently: relief that is too flat or too wild, rivulets that do not exist or do not hold water, a walk surface that disagrees with the drawn one (main thread vs terrain worker construction), swamp water that laps or waves like a lake, and a second draw call for the water.
import fs from 'node:fs'
import * as THREE from 'three'
import { loadIslandField } from './lib/island-field.mjs'
import { islandDetail, SWAMP } from '../src/v3/swamp.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_DEFAULTS } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { WaterSurfaces } from '../src/v2/render/water-surfaces.js'
import { WATER } from '../src/water.js'

let failures = 0
function check(ok, title, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? ' ok  ' : ' FAIL'} ${title}${detail ? `   ${detail}` : ''}`)
}

console.log('\nswamp relief')
const { island, field, layers, biome } = await loadIslandField()
const rel = field.detail.relief
check(!rel.empty, 'the island has swamp relief', `box ${JSON.stringify(rel.box)}`)

// Walk the swamp on a 6 m grid.
const step = 6
const deltas = []
let land = 0
let gated = 0
let wet = 0
let wetBelow = 0
const wetSpots = []
for (let z = rel.box.minZ; z < rel.box.maxZ; z += step) {
  for (let x = rel.box.minX; x < rel.box.maxX; x += step) {
    if (biome(x, z) !== 'swamp') continue
    const h = field.heightAt(x, z, 0)
    if (h < 0.3) continue
    land++
    if (rel.gateAt(x, z) < SWAMP.wetGate) continue
    gated++
    deltas.push(rel.deltaAt(x, z, 0, h, 0))
    const w = rel.waterAt(x, z, h)
    if (w !== null) {
      wet++
      if (h < w) wetBelow++
      if (wetSpots.length < 400 && wet % 50 === 0) wetSpots.push([x, z, w])
    }
  }
}
deltas.sort((a, b) => a - b)
const q = (p) => deltas[Math.floor(p * (deltas.length - 1))]
const spread = q(0.95) - q(0.05)
check(gated / land > 0.1, 'the relief reaches a real share of the swamp', `${(gated / land).toFixed(2)} of ${land} land cells`)
check(spread > 1.5 && spread < 12, 'relief amplitude (p5 to p95 of the added height) sits in the 1.5-12 m band', `${spread.toFixed(2)} m, p5 ${q(0.05).toFixed(2)} p95 ${q(0.95).toFixed(2)}`)
check(Math.max(Math.abs(q(0)), Math.abs(q(1))) < 12, 'no single cell is moved more than 12 m', `min ${q(0).toFixed(2)} max ${q(1).toFixed(2)}`)
check(wet / gated > 0.05 && wet / gated < 0.7, 'rivulets and pools hold water over a modest share of the relief area', `${(wet / gated).toFixed(2)}`)
check(wetBelow === wet, 'every wet cell has ground under its table')

console.log('\nwalk height and render height agree')
const sameDetail = islandDetail({ seed: field.seed ?? 0, cell: island.fineCell }, { data: island.height, classes: island.ground, n: island.n, world: (island.n - 1) * island.cell })
check(sameDetail.relief.box.minX === rel.box.minX && sameDetail.relief.w === rel.w, 'a second construction from the same arrays builds the same grid')
const second = new V2Height({ heightmap: field.heightmap, layers: new Layers(), seed: field.seed, relief: RELIEF_DEFAULTS, detail: sameDetail })
second.setLayers(layers)
const sample = [...wetSpots.slice(0, 40), [0, -2000], [800, -2400], [-1300, -2050]]
let worst = 0
for (const [x, z] of sample) for (const cell of [0, 2, 8]) worst = Math.max(worst, Math.abs(field.heightAt(x, z, cell) - second.heightAt(x, z, cell)))
check(worst === 0, 'a field built the worker way walks the same surface at 40+ swamp points', `worst ${worst}`)
for (const f of ['src/v2/terrain/worker.js', 'src/v2/main.js', 'src/v3/main.js', 'scripts/lib/island-field.mjs']) {
  check(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('islandDetail('), `${f} builds its detail through islandDetail`)
}

console.log('\nswamp water')
const ws = new WaterSurfaces({ water: { material: new THREE.MeshBasicMaterial(), group: new THREE.Group() }, layers, field })
ws.rebuild()
const meshes = ws.group.children.filter((m) => m.isMesh)
check(meshes.length === 1, 'all the water, swamp included, is one draw call', `${meshes.length} meshes`)
const aLake = ws.merged.geometry.getAttribute('aLake')
let still = 0
for (let i = 0; i < aLake.count; i++) if (aLake.getX(i) === 2) still++
check(still > 0, 'the swamp sheet is in the merged mesh with aLake 2', `${still} vertices`)
const [wx, wz, W] = wetSpots[wetSpots.length >> 1]
check(Math.abs(ws.levelAt(wx, wz) - W) < 1e-6, 'levelAt answers the swamp table over a rivulet', `${ws.levelAt(wx, wz)} vs ${W}`)
// The ocean is a lake whose footprint runs under the whole island, so lakeLevelAt is never null here; what keeps lapping out is that no lake surface stands near the swamp's table and no lake shore is within lapping reach.
const lakeY = ws.lakeLevelAt(wx, wz)
check(lakeY !== null && lakeY < W - 10, 'the only lake over the swamp is the buried ocean, far under the table (no lap, no lake raise)', `lake ${lakeY} table ${W.toFixed(1)}`)
const reach = 60
check(ws.lakeShoreDistAt(wx, wz, reach, field.heightAt(wx, wz, 0), 0.3) >= reach, 'no lake shore is within lapping reach of the swamp rivulet')
check(WATER.still.tilt <= 0.2 && WATER.still.ripple <= 0.4, 'still water tilt and ripple are scaled down in the shader', `tilt ${WATER.still.tilt} ripple ${WATER.still.ripple}`)
const src = fs.readFileSync(new URL('../src/water.js', import.meta.url), 'utf8')
check(/lake = step\( 0\.5, aLake \) \* step\( aLake, 1\.5 \)/.test(src), 'the vertex lap and raise terms are gated to aLake 1 only')

console.log(failures ? `\n${failures} FAILED` : '\nall passed')
process.exit(failures ? 1 : 0)
