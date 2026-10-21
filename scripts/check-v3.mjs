// Gate for the v3 island generator -- §31.
//
//   node scripts/check-v3.mjs
//
// The generator is judged by eye on /terrain-v3-map; this asserts the things an eye cannot, and the things §31 step A promised in numbers: the same seed gives the same field, the field is finite and inside its encoding, the island is an island (a summit near the centre, a sea that falls to the box edge, a coast that is not a circle), the water drains (every river runs downhill to the sea, a lake or another river, every lake is a bowl the ellipse round it does not overrun), the doc validates, the rg16 round trip is exact to a quantum, and v2's V2Height will stand on the result, since that is what /terrain-v3 boots.

import { generate, MIN_Y, MAX_Y, TEXELS, CELL } from '../src/v3/generate.js'
import { WORLD_SIZE, WORLD_HALF, CHUNK_RES } from '../src/v2/config.js'
import { APRON, DECIMATE, TILE_M, TileStore, baseTexelsFor, cutTile, decimate, eachTile, pageRadius, pyramid, storedTexels, subsampleClasses, tileKey, tileTexels, tilesForRadius, tilesWithin } from '../src/v3/tiles.js'
import { MIN_TRI_DEG, selectNodes } from '../src/v2/terrain/quadtree-v2.js'
import { JITTER, TEXELS_PER_NODE, octaveTable, splitOctaves, octaveAt } from '../src/v3/island.js'
import { FineJitter } from '../src/v3/fine.js'
import { BIOMES, deserialise, rasterise } from '../src/v3/biomes.js'
import { LAKES, RIVERS, seaMask } from '../src/v3/hydrology.js'
import { DELTA, TRUNKS } from '../src/v3/trunks.js'
import { SHORE } from '../src/v3/shore.js'
import { bakeFiles, openBaked, tileFile } from '../src/v3/bake.js'
import { COAST, CoastDistance } from '../src/v3/coast.js'
import { BIOME_QUERY, BiomeQuery } from '../src/v3/query.js'
import { CavernQuery } from '../src/v3/caverns.js'
import { BASINS } from '../src/v3/basins.js'
import { CLIFFS, table } from '../src/v3/cliffs.js'
import { NB_DI, NB_DJ } from '../src/sim/world-grid.js'
import { inRing } from '../src/sim/rings.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_DEFAULTS } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { RIVER_WIDEN, RIVER_WIDEN_FRAC } from '../src/v2/layers/paths.js'
import { ribbonVertices } from '../src/v2/render/ribbon.js'
import { decodePng } from '../src/v2/height/png.js'

let failures = 0
function check(ok, what) {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`)
  if (!ok) failures++
}

export async function run() {
  const SEED = 20260824
  // The shipped grid is 4097^2 and a generate on it costs 37 s, so the gate runs it ONCE, as `a`, and every check that needs a second island runs at COARSE. That is sound for the two that do. Determinism is a property of the hashes, which are keyed on world coordinates and the seed and know nothing of the grid. And the cliff block's numbers -- a 12 m fall between neighbouring texels is a 56 degree face at 8 m and an 81 degree one at 2 m -- were fitted on the 8 m grid and mean nothing on another.
  const COARSE = 1025
  console.log('\n[v3] determinism')
  const a = generate({ seed: SEED })
  const b = generate({ seed: SEED, n: COARSE })
  const b2 = generate({ seed: SEED, n: COARSE })
  const c = generate({ seed: SEED + 1, n: COARSE })
  let same = b.height.length === b2.height.length
  for (let i = 0; same && i < b.height.length; i++) same = b.height[i] === b2.height[i]
  check(same, `seed ${SEED} twice gives the identical field`)
  let differ = 0
  for (let i = 0; i < b.height.length; i++) if (b.height[i] !== c.height[i]) differ++
  check(differ > b.height.length * 0.9, `seed ${SEED + 1} differs on ${((differ / b.height.length) * 100).toFixed(1)}% of texels`)
  let sameGround = b.ground.length === b2.ground.length
  for (let i = 0; sameGround && i < b.ground.length; i++) sameGround = b.ground[i] === b2.ground[i]
  check(sameGround, 'and the identical class grid')
  check(a.n === TEXELS && a.height.length === TEXELS * TEXELS && a.cell === WORLD_SIZE / (TEXELS - 1), `${a.n}^2 texels at ${a.cell} m`)
  console.log(`       ${a.ms.toFixed(0)} ms per generate at ${a.n}^2, ${b.ms.toFixed(0)} ms at ${b.n}^2`)

  console.log('\n[v3] the field')
  const s = a.stats
  check(s.min > MIN_Y && s.max < MAX_Y, `extremes ${s.min.toFixed(0)}..${s.max.toFixed(0)} m inside the rg16 range ${MIN_Y}..${MAX_Y}`)
  check(s.landFraction > 0.22 && s.landFraction < 0.5, `land ${(s.landFraction * 100).toFixed(1)}% of the box (${s.landKm2.toFixed(1)} km2)`)
  check(s.edgeMargin > 500, `${s.edgeMargin.toFixed(0)} m of open sea between the nearest land and the box edge, where the terrain mesh ends`)
  check(s.summit.h > 350 && s.summit.offset < 700,`summit ${s.summit.h.toFixed(0)} m, ${s.summit.offset.toFixed(0)} m off centre`)
  check(s.seaFloor.offshore1km < -30 && s.seaFloor.boxEdge < s.seaFloor.offshore1km - 50, `sea floor ${s.seaFloor.offshore1km.toFixed(0)} m a kilometre out, ${s.seaFloor.boxEdge.toFixed(0)} m at the box edge`)
  check(s.coast.irregularity > 1.6, `coast ${s.coast.lengthKm.toFixed(1)} km long, x${s.coast.irregularity.toFixed(2)} the circle of the same area`)
  check(s.bowls.count >= 6 && s.bowls.km2 > 0.2, `${s.bowls.count} closed bowls over 2 ha, ${s.bowls.km2.toFixed(2)} km2 ponded, largest ${s.bowls.largest ? s.bowls.largest.km2.toFixed(3) : 0} km2`)
  const relief = s.relief.map((r) => `${r.radius} m: ${r.rms.toFixed(1)}`).join(', ')
  let rising = true
  for (let i = 1; i < s.relief.length; i++) if (!(s.relief[i].rms > s.relief[i - 1].rms)) rising = false
  check(rising, `relief by blur radius rises with the radius (${relief})`)

  // The layer model itself (§31 step B): one ladder of eleven rungs, cut by the grid into what the image can hold and what is read back per sample, and the cut is a storage decision that moves no ground.
  console.log('\n[v3] the ladder')
  const rungs = octaveTable(SEED)
  const finest = JITTER.start / 2 ** (JITTER.amps.length - 1)
  check(rungs.length === 11 && rungs[0].spacing === JITTER.start && rungs[rungs.length - 1].spacing === finest, `${rungs.length} rungs, ${JITTER.start} m down to ${finest} m`)
  // A quarter of the spacing above 16 m and an eighth from 16 m down to 2 m, with the 1 m rung back at a quarter because an eighth of a metre is under the field's own quantum. The macro rungs are what the island's shape is; the fine ones at a quarter read as grit.
  const eighth = (o) => o.spacing <= 16 && o.spacing >= 2
  check(rungs.every((o) => Math.abs(o.amp - o.spacing / (eighth(o) ? 8 : 4)) < 1e-9), `every rung moves its lattice by a quarter of its own spacing down to 32 m and an eighth from 16 m to 2 m (${rungs.map((o) => o.amp).join('/')} m)`)
  const cut = splitOctaves(rungs, a.cell)
  const floor = TEXELS_PER_NODE * a.cell
  check(
    cut.coarse.length + cut.fine.length === rungs.length &&
      cut.coarse.every((o) => o.spacing >= floor) &&
      cut.fine.every((o) => o.spacing < floor),
    `the ${a.cell} m image bakes the ${cut.coarse.length} rungs down to ${floor} m (${TEXELS_PER_NODE} texels to a node) and leaves ${cut.fine.map((o) => o.spacing).join('/')} m to read time`,
  )
  {
    const px = 1234.5
    const pz = -678.25
    const smooth = JITTER.interp === 'smooth'
    const whole = rungs.reduce((t, o) => t + octaveAt(o, px, pz, smooth), 0)
    const halves = [...cut.coarse, ...cut.fine].reduce((t, o) => t + octaveAt(o, px, pz, smooth), 0)
    check(Math.abs(whole - halves) < 1e-9, 'the cut is a storage decision: the two halves sum to the whole ladder')
    const fine = new FineJitter({ seed: SEED, cell: a.cell })
    check(fine.octaves.length === cut.fine.length && Math.abs(fine.reach - cut.fine.reduce((t, o) => t + o.amp, 0)) < 1e-9, `FineJitter carries those ${fine.octaves.length} rungs, reach ${fine.reach} m`)
    const all = fine.at(px, pz, 0, 0, 0)
    // The LOD. A rung is at full weight once the sample spacing is a quarter of it -- the same four-samples-to-a-node rule that cut the ladder -- and gone once the spacing reaches half of it. cell 0 is what collision, picking and the editor pass, and means every rung.
    check(all !== 0 && Math.abs(all) <= fine.reach, `cell 0 reads every read-time rung: ${all.toFixed(3)} m of ${fine.reach} m of reach`)
    check(fine.at(px, pz, finest / 4, 0, 0) === all, `a ${finest / 4} m probe reads the same ${all.toFixed(3)} m`)
    check(fine.at(px, pz, 128, 0, 0) === 0 && fine.at(px, pz, cut.fine[0].spacing, 0, 0) === 0, `a 128 m chunk vertex reads none of them, and neither does one at ${cut.fine[0].spacing} m`)
    check(fine.at(px, pz, 0, 0, 1) === 0, 'and flattened ground (a road, a lake shore) reads none of them')
  }

  console.log('\n[v3] the water')
  const hs = s.hydrology
  const ba = hs.basins
  // THE DRAIN IS JUDGED ON DEPTH AND NOTHING ELSE. The jitter leaves hundreds of closed dips a flood would pond, so every basin over `pond` metres has its lowest rim cut with a broad dish until its water is under a metre -- all but the `keep` deepest, which are held to `keepDepth` instead. Like the carve it only ever lowers a texel, so `raised` is a count and not a tolerance. `stuck` is a basin the round cap gave up on, and it must be none of them: a basin left with water in it is water the doc does not draw.
  check(ba.raised === 0, `the drain never raised a texel (${ba.raised} did)`)
  check(ba.stuck === 0 && ba.drainedDeepest <= BASINS.pond + 1e-3, `${ba.drained} of ${ba.basins} basins drained to ${ba.drainedDeepest.toFixed(2)} m of the ${BASINS.pond} m asked, none stuck at the ${BASINS.rounds}-round cap`)
  // A kept basin can still be emptied by a dish cut for one of its neighbours -- erosion has collateral effects and the drain does not protect a lake from them -- so `lost` is allowed. `perched` is the other way a deep basin leaves the set: the land within `keepRim` of its water falls `keepDrop` below that water, so it is a pit on a hillside rather than a lake, and it is drained with nothing promoted in its place. `joined` is the third: a kept basin a cut ran into another kept lake or out to the sea. What is asserted is that no kept basin went untracked: a lake the sweeps stopped following would be water the doc draws at a level the ground no longer holds.
  //
  // `lost` COUNTS RECORDS AND NOT BASINS, which is why this is a range and not an equality. A kept basin that falls into lobes as its level drops is drained lobe by lobe and each lobe still over `pond` deep is recorded, so a dish can empty one of them without the basin losing its water: on seed 20260824 at 4097 the drop is a three-texel puddle 2.07 m deep and its basin comes back as a lake regardless. Each kept basin holding one body is the normal case and the upper bound here.
  check(ba.kept === Math.min(BASINS.keep, ba.basins) && ba.bodies <= ba.kept && ba.bodies + ba.lost + ba.perched + ba.joined >= ba.kept && ba.lost <= 2 && ba.keptDeepest <= BASINS.keepDepth + 1e-3, `the ${ba.kept} deepest kept as ${ba.bodies} bodies over ${ba.keptKm2.toFixed(2)} km2 (${ba.lost} records emptied by a neighbour's dish, ${ba.perched} drained as perched, ${ba.joined} joined to another lake or the sea), ${ba.keptDeepest.toFixed(1)} m deep of the ${BASINS.keepDepth} m they are held to`)
  // The dish is half the pond's width and never under `minBrush`, because a narrow one cuts a slot down the rim where a broad one takes a saddle out of it. So the drain's footprint is wide and shallow -- a couple of km2 at a few metres mean -- and the one deep figure is the rim of the deepest basin it emptied, which is that basin's own depth and cannot be less.
  check(ba.cutMean > 1 && ba.cutMean < 15 && ba.cutKm2 > 0.5 && ba.cutKm2 < s.landKm2 * 0.3 && ba.brushMean > BASINS.minBrush * 0.5, `the drain cut ${ba.cutMean.toFixed(1)} m mean over ${ba.cutKm2.toFixed(2)} km2 with a ${ba.brushMean.toFixed(0)} m mean dish (widest ${ba.brushMax.toFixed(0)} m), ${ba.deepest.toFixed(0)} m at the deepest`)
  // WHAT THE DRAIN LEAVES IS LEFT LYING WHERE IT IS. No step of the hydrology raises a texel, so water the drain stopped short of still stands in its hollow with nothing drawn in it. On ordinary ground that is the drain's own threshold and the sweeps are what hold it there: a dish digs dips outside the pond it was cutting for, so the field is re-flooded and swept until an enumeration comes up empty, and anything deeper than `pond` left standing means a sweep ran out.
  check(ba.left <= BASINS.pond + 1e-3 && ba.sweeps < BASINS.sweeps, `the drain swept ${ba.sweeps} times of the ${BASINS.sweeps} allowed, re-draining ${ba.late} dips its own dishes dug, and left ${ba.left.toFixed(2)} m standing`)
  check(hs.puddles.deepest <= BASINS.pond + 1e-3 && hs.puddles.km2 < s.landKm2 * 0.05, `${hs.puddles.km2.toFixed(3)} km2 ponds on ordinary ground, ${hs.puddles.mean.toFixed(2)} m mean and ${hs.puddles.deepest.toFixed(2)} m deepest of the ${BASINS.pond} m the drain allows`)
  // The other kind must be none of it, and is structural rather than tuned: ground the drain marked as a kept lake's water that the finished field ponds at some OTHER level, a lobe a later dish cut off from the lake. The doc draws nothing in such a cell. It cannot survive a sweep, because every sweep re-reads each lake off the flood of the field as it then stands -- a cut arm stops being part of the body and is drained as ordinary ground -- and the last sweep always follows the last cut. A count here means that stopped being true.
  check(hs.stranded.cells === 0, `no cell the drain marked as a kept lake's water ponds at another level (${hs.stranded.cells} do)`)

  // The tabling is off by default (generate.js STEPS), so it is judged on an island generated with it switched back on, and the default is asserted to carry none of it. Everything below reads `cliffy` for that reason.
  console.log('\n[v3] the cliffs')
  check(hs.cliffs.cells === 0 && hs.cliffs.km2 === 0, 'the default island tables nothing: the cliff pass is off')
  const cliffy = generate({ seed: SEED, n: COARSE, tune: { steps: { cliffs: true } } })
  const cl = cliffy.stats.hydrology.cliffs
  const cliffyLandKm2 = cliffy.stats.landKm2
  const lift = Math.max(...Object.values(CLIFFS.byBiome).map((k) => (k.snap[1] - k.riser) * k.step))
  check(cl.maxMove <= lift + 1e-3, `the tabling lifted a texel ${cl.maxMove.toFixed(1)} m at the most, inside the ${lift.toFixed(1)} m a shelf can stand above the foot of its own band`)
  check(cl.km2 > 0.5 && cl.km2 < cliffyLandKm2 * 0.25, `${cl.km2.toFixed(2)} km2 tabled of ${cliffyLandKm2.toFixed(1)}, ${cl.meanMove.toFixed(1)} m mean lift`)
  check(cl.byBiome.every((b) => Math.abs(b.share - CLIFFS.byBiome[b.id].share) < 0.02), `every class banded its own share of its steep ground, of which the sparse ladder moves about a third: ${cl.byBiome.map((b) => `${b.id} ${(b.share * 100).toFixed(0)}%`).join(', ')}`)
  check(cl.byBiome.find((b) => b.id === 'swamp').cells === 0, 'the swamp is left alone')
  // The two promises the ramp's shape makes, on a clean 32-degree ramp of canyon with the band gate held open: it only ever lifts, so nothing is dug out under a face, and no face stands in the band above another, so a hillside is not a staircase.
  {
    const m = 96
    const fall = cliffy.cell * Math.tan((32 * Math.PI) / 180)
    const ramp = new Float32Array(m * m)
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) ramp[j * m + i] = 10 + j * fall
    const was = Float32Array.from(ramp)
    const T = { ...CLIFFS, byBiome: { ...CLIFFS.byBiome, canyon: { ...CLIFFS.byBiome.canyon, share: 1 } } }
    table(ramp, new Uint8Array(m * m), new Uint8Array(m * m).fill(BIOMES.findIndex((b) => b.id === 'canyon')), m, cliffy.cell, SEED, T)
    let cut = 0
    for (let c = 0; c < ramp.length; c++) if (ramp[c] < was[c] - 1e-4) cut++
    check(cut === 0, `the tabling only ever lifts: ${cut} of ${m * m} texels on that ramp finished below where they started`)
    const deep = []
    for (let j = 1; j < m; j++) { const c = j * m + (m >> 1); if (ramp[c] - ramp[c - m] >= 12) deep.push(j) }
    // Neighbouring texels are the same face; a gap is the climb from one face to the next.
    const gaps = []
    for (let k = 1; k < deep.length; k++) if (deep[k] - deep[k - 1] > 1) gaps.push(deep[k] - deep[k - 1])
    const bandCells = CLIFFS.byBiome.canyon.step / fall
    check(gaps.length >= 2 && Math.min(...gaps) > bandCells * 1.4, `no face stands in the band above another: ${gaps.length + 1} faces up that ramp, the nearest two ${Math.min(...gaps)} texels apart where a band is ${bandCells.toFixed(1)}`)
  }
  // The face each land texel presents, as the steepest of its four axis neighbours read through the 8 m grid. A cliff biome should not merely be steeper on average: it should be BIMODAL, bench and wall, with the 40-50 degree ground it abhors thinned out under the wall it prefers.
  const faces = BIOMES.map(() => [])
  for (let j = 1; j < cliffy.n - 1; j++) {
    for (let i = 1; i < cliffy.n - 1; i++) {
      const c = j * cliffy.n + i
      if (cliffy.height[c] <= 0) continue
      let d = 0
      for (const k of [c - 1, c + 1, c - cliffy.n, c + cliffy.n]) { const dd = cliffy.height[c] - cliffy.height[k]; if (dd > d) d = dd }
      faces[cliffy.ground[c]].push((Math.atan(d / cliffy.cell) * 180) / Math.PI)
    }
  }
  const band = (k, lo, hi) => faces[k].filter((v) => v >= lo && v < hi).length / faces[k].length
  const CANYON = BIOMES.findIndex((b) => b.id === 'canyon')
  const FOREST = BIOMES.findIndex((b) => b.id === 'forest')
  const wallToRamp = (k) => band(k, 60, 90) / band(k, 40, 50)
  check(wallToRamp(CANYON) > wallToRamp(FOREST) * 3, `the canyon stands its steep ground up where the forest lays it down: ${(wallToRamp(CANYON) * 100).toFixed(0)} texels over 60 deg per 100 at 40-50, against the forest's ${(wallToRamp(FOREST) * 100).toFixed(0)}`)
  check(band(CANYON, 70, 90) > band(FOREST, 70, 90) * 8, `the canyon walls where the forest slopes: ${(band(CANYON, 70, 90) * 100).toFixed(2)}% of canyon against ${(band(FOREST, 70, 90) * 100).toFixed(2)}% of forest over 70 deg`)
  // Only the canyon's shelves snap near flat; every other class keeps a grade on its, so the gap here is narrower than the one over 70 degrees and is meant to be.
  check(band(CANYON, 40, 50) < band(FOREST, 40, 50) * 0.8 && band(CANYON, 0, 10) > band(FOREST, 0, 10) * 1.2, `the canyon abhors the 45-degree slope and keeps its mesa tops: ${(band(CANYON, 40, 50) * 100).toFixed(1)}% at 40-50 deg and ${(band(CANYON, 0, 10) * 100).toFixed(1)}% under 10, against the forest's ${(band(FOREST, 40, 50) * 100).toFixed(1)}% and ${(band(FOREST, 0, 10) * 100).toFixed(1)}%`)
  // A per-texel coin flip would leave every face isolated. Bands leave runs.
  const face = new Uint8Array(cliffy.n * cliffy.n)
  for (let j = 1; j < cliffy.n - 1; j++) for (let i = 1; i < cliffy.n - 1; i++) { const c = j * cliffy.n + i; if (cliffy.height[c] > 0) for (const k of [c - 1, c + 1, c - cliffy.n, c + cliffy.n]) if (cliffy.height[c] - cliffy.height[k] > 12) face[c] = 1 }
  const seen = new Uint8Array(cliffy.n * cliffy.n)
  let longest = 0
  let runs = 0
  let faceCells = 0
  for (let c = 0; c < face.length; c++) {
    if (!face[c] || seen[c]) continue
    let size = 0
    const stack = [c]
    seen[c] = 1
    while (stack.length) {
      const p = stack.pop()
      size++
      const pi = p % cliffy.n
      const pj = (p / cliffy.n) | 0
      for (let k = 0; k < 8; k++) {
        const ni = pi + NB_DI[k]
        const nj = pj + NB_DJ[k]
        if (ni < 0 || nj < 0 || ni >= cliffy.n || nj >= cliffy.n) continue
        const nn = nj * cliffy.n + ni
        if (face[nn] && !seen[nn]) { seen[nn] = 1; stack.push(nn) }
      }
    }
    runs++
    faceCells += size
    if (size > longest) longest = size
  }
  check(faceCells > 2000 && longest > 60 && faceCells / runs > 3, `faces over 12 m run in bands, not specks: ${faceCells} texels in ${runs} runs, ${(faceCells / runs).toFixed(1)} mean and ${longest} at the longest`)
  // The lakes are the basins the drain kept and there is no other source of one, so `keep` is the whole ceiling. Some of the kept can still lose their water afterwards, to the outlet notch or to a chain cutting their rim, and those are dropped from the doc rather than drawn dry.
  check(hs.lakes.count >= 3 && hs.lakes.count <= BASINS.keep && hs.lakes.count === hs.lakes.spared - hs.lakes.drained, `${hs.lakes.count} lakes of the ${hs.lakes.spared} basins the drain kept (${hs.lakes.drained} drained out from under their water afterwards)`)
  check(hs.lakes.bodies.every((l) => l.level > 0 && l.deepest >= LAKES.minDepth && l.km2 > 0), `every lake stands above the sea and is ${LAKES.minDepth} m or deeper: levels ${hs.lakes.bodies.map((l) => l.level.toFixed(0)).join(', ')} m`)
  // A LAKE IS ITS OWN SHORE, so there is no fit to be wrong about: the ring is the contour round the texels the flood wetted, and v2 triangulates it and reads no ground of its own. What is left to assert is what the simplification cost -- `offKm2`, the texels the ring puts on the dry side of the waterline or the wet side of the bank -- and that is a length times `tolerance` and so lands on the shore and nowhere else. One record per body, one outer ring per record, and nothing an island (a negative-area hole) is not.
  check(hs.lakes.records === hs.lakes.count && hs.lakes.offKm2 < hs.lakes.km2 * 0.03, `${hs.lakes.km2.toFixed(3)} km2 of lake as ${hs.lakes.records} rings, ${hs.lakes.vertices} shore vertices round ${hs.lakes.islands} islands, ${hs.lakes.offKm2.toFixed(4)} km2 of texel on the wrong side of the waterline`)
  // THE SHORE IS CUT FINER WHERE IT IS COMPLICATED AND NO COARSER THAN `spacing` ANYWHERE. The simplification keeps a vertex wherever the waterline leaves the chord by `tolerance`, and every segment that survives it is then split to at most `spacing` -- so the longest segment on the island is the bound itself, and a mean well under it is the crooked bank asking for more.
  const ringSegs = []
  const ringOuters = []
  for (const l of a.doc.lakes) {
    if (l.ring === undefined) continue
    let outers = 0
    for (const c of l.ring) {
      let area = 0
      for (let i = 0, m = c.length; i < m; i += 2) {
        const j = (i + 2) % m
        area += c[i] * c[j + 1] - c[j] * c[i + 1]
        ringSegs.push(Math.hypot(c[j] - c[i], c[j + 1] - c[i + 1]))
      }
      if (area > 0) outers++
    }
    if (outers !== 1) outers = -1
    ringOuters.push(outers)
  }
  const segMax = Math.max(...ringSegs)
  const segMean = ringSegs.reduce((t, d) => t + d, 0) / ringSegs.length
  check(ringOuters.length === hs.lakes.count && ringOuters.every((o) => o === 1) && segMax <= LAKES.spacing + 1e-6, `every lake carries one outer shore and ${ringSegs.length} segments of at most ${LAKES.spacing} m: ${segMax.toFixed(2)} m at the longest, ${segMean.toFixed(2)} m mean`)
  check(hs.rivers.count >= 20 && hs.rivers.km > 10 && hs.rivers.km / s.landKm2 > 1 && hs.rivers.km / s.landKm2 < 6, `${hs.rivers.count} rivers, ${hs.rivers.km.toFixed(1)} km on ${s.landKm2.toFixed(1)} km2 of land, longest ${hs.rivers.longestKm.toFixed(1)} km`)
  check(hs.rivers.intoSea + hs.rivers.intoLake + hs.rivers.fromLake > 0 && hs.rivers.intoSea >= 5 && hs.rivers.fromLake <= hs.lakes.count, `${hs.rivers.intoSea} reach the sea, ${hs.rivers.intoLake} a lake, ${hs.rivers.fromLake} leave one`)
  // TWO CHANNELS A FEW TEXELS APART ARE ONE RIVER. D8 gives every cell one receiver, so without the join a tributary runs a hundred metres beside its own trunk over a divide no higher than the water, and v2 cuts a bed under each polyline: two trenches with a wall between them. The gap is what says the pass is doing that and not reaching across country -- it is a mean over the edges it drew and cannot exceed `joinReach`.
  check(hs.joins.joined > 0 && hs.joins.gapMean <= RIVERS.joinReach, `${hs.joins.joined} river cells drain into a bigger channel within ${RIVERS.joinReach} m instead of running beside it, over a ${hs.joins.gapMean.toFixed(1)} m mean gap`)
  // A RIVER GROWS DOWNSTREAM, which is `tip` and not the catchment exponent: a chain is walked up its largest donor and so keeps a median 0.84 of its mouth's catchment nearly to its head, and no width law honest enough to keep its exponent near a half can flare on that alone. So the taper carries it, and `flare` -- a mouth over that river's own mean width, averaged over the trunks that reach the sea -- is the number that says whether it did. The landforms take it from 1.86 to 2.1: a jungle river runs narrow down its gorge and spreads on the coast strip the landforms leave alone, its mouth x2.6 its mean against the other wedges' 1.8-2.0.
  check(hs.rivers.flare >= 1.5 && hs.rivers.flare <= 2.3 && hs.rivers.widthMean > 4 && hs.rivers.widthMax <= RIVERS.maxHalf * 2 + 1e-6, `water ${hs.rivers.widthMean.toFixed(1)} m wide mean (widest ${hs.rivers.widthMax.toFixed(0)} m), mouths x${hs.rivers.flare.toFixed(2)} their own river's mean`)
  // A RIVER FALLS FROM SOURCE TO MOUTH ON THE FIELD ITSELF, EXCEPT ACROSS WATER THAT IS STANDING IN IT. The route is D8 on the FLOODED surface, so over a hollow the drain left the surface is level while the ground under it rises, and the path climbs by at most what is standing there -- `BASINS.pond`, which is the drain's whole contract. Nothing carves that hollow out afterwards (v2 cuts the bed at render time from the polyline), so the bound is the assertion: a climb past it is a river running uphill on dry ground. A source in a lake sits under its own outlet, so that first step is free.
  //
  // THE MEANDERS MAKE THIS A TEST OF THE PAIR AND NOT OF THE ROUTE. The drawn line stands off the channel, so a bound on how far each node may stand above its own channel cell says nothing about two neighbours pushed opposite ways; the pair-wise pass `descend` runs over the simplified line is what holds this. The one node it lets go is a tributary's last, which IS the trunk's own node and carries the trunk's offset so the two lines meet -- v2 pins that node to the trunk's water, so the ground under it is nobody's bed. It is bounded separately, by the relief a bend is allowed to stand off its channel in the first place.
  const half = ((a.n - 1) * a.cell) / 2
  const groundAt = (x, z) => a.height[Math.round((z + half) / a.cell) * a.n + Math.round((x + half) / a.cell)]
  let climbs = 0
  let worstClimb = 0
  let worstJoin = 0
  let widths = 0
  let mouths = 0
  let spoutSum = 0
  let spouts = 0
  let flareSum = 0
  let flared = 0
  let onWash = 0
  const desert = BIOMES.findIndex((b) => b.id === 'desert')
  const classAt = (x, z) => a.ground[Math.round((z + half) / a.cell) * a.n + Math.round((x + half) / a.cell)]
  const lakes = a.doc.lakes.filter((l) => l.y > 0)
  // Walking from one end of a polyline inward, the first node more than `flareLen` of arc from it.
  const pastFlare = (pts, from) => {
    const step = from === 0 ? 1 : -1
    let arc = 0
    for (let k = from + step; k >= 0 && k < pts.length; k += step) {
      arc += Math.hypot(pts[k][0] - pts[k - step][0], pts[k][1] - pts[k - step][1])
      if (arc > RIVERS.flareLen) return k
    }
    return -1
  }
  const inLakeRing = (l, x, z) => inRing(l.ring[0], x, z) && !l.ring.some((c, k) => k > 0 && inRing(c, x, z))
  // Distance from a point to a lake's outer shore, however the point lies to it.
  const ringGap = (l, x, z) => {
    const c = l.ring[0]
    let best = Infinity
    for (let i = 0, m = c.length; i < m; i += 2) {
      const j = (i + 2) % m
      const dx = c[j] - c[i]
      const dz = c[j + 1] - c[i + 1]
      const len2 = dx * dx + dz * dz
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - c[i]) * dx + (z - c[i + 1]) * dz) / len2))
      const d = Math.hypot(x - c[i] - dx * t, z - c[i + 1] - dz * t)
      if (d < best) best = d
    }
    return best
  }
  for (const r of a.doc.rivers) {
    for (const p of r.pts) if (!(p[2] >= RIVERS.minHalf && p[2] <= RIVERS.maxHalf)) widths++
    const [mx, mz] = r.pts[r.pts.length - 1]
    const inSea = groundAt(mx, mz) <= 0
    // IN A LAKE MEANS INSIDE ITS BAKED SHORE, OR ON IT. The ring is the waterline itself, so there is no fit to leave a margin for; what is left is the half-texel the contour stands off the cell centres it was traced from and the `tolerance` the simplification may move it by. A mouth inside the ring is in the water; one within a texel of the ring standing under the lake's level is on the shore the ring rounded off. A mouth on dry ground stands ABOVE every lake's level and still fails.
    const inLake = lakes.some((l) => inLakeRing(l, mx, mz) || (l.y - groundAt(mx, mz) > 0 && ringGap(l, mx, mz) <= a.cell))
    const onRiver = a.doc.rivers.some((o) => o !== r && o.pts.some(([x, z]) => Math.hypot(x - mx, z - mz) < a.cell))
    const inWash = !inSea && !inLake && !onRiver && classAt(mx, mz) === desert
    if (inWash) onWash++
    else if (!(inSea || inLake || onRiver)) mouths++
    const onTrunk = !inSea && !inLake && onRiver
    for (let k = 2; k < r.pts.length - (onTrunk ? 1 : 0); k++) {
      const rise = groundAt(r.pts[k][0], r.pts[k][1]) - groundAt(r.pts[k - 1][0], r.pts[k - 1][1])
      if (rise > 0.01) {
        climbs++
        if (rise > worstClimb) worstClimb = rise
      }
    }
    if (onTrunk && r.pts.length > 2) {
      const e = r.pts.length - 1
      const rise = groundAt(mx, mz) - groundAt(r.pts[e - 1][0], r.pts[e - 1][1])
      if (rise > worstJoin) worstJoin = rise
    }
    // Each end against the reach just past where its own flare has eased out, so the taper's slow trend is nearly cancelled and what is left is the flare.
    if (lakes.some((l) => inLakeRing(l, r.pts[0][0], r.pts[0][1]))) {
      const k = pastFlare(r.pts, 0)
      if (k > 0) {
        spoutSum += r.pts[0][2] / r.pts[k][2]
        spouts++
      }
    }
    if (inSea || inLake) {
      const k = pastFlare(r.pts, r.pts.length - 1)
      if (k >= 0) {
        flareSum += r.pts[r.pts.length - 1][2] / r.pts[k][2]
        flared++
      }
    }
  }
  check(worstClimb <= BASINS.pond + 1e-3 && worstJoin <= RIVERS.meanderClimb + 1e-3, `no river climbs past the ${BASINS.pond} m the drain leaves standing: ${climbs} of its nodes climb at all, the worst by ${worstClimb.toFixed(2)} m, and a tributary meets its trunk ${worstJoin.toFixed(2)} m up of the ${RIVERS.meanderClimb} m a bend may stand off its channel`)
  check(widths === 0, `every river node carries a half-width in ${RIVERS.minHalf}..${RIVERS.maxHalf} m (${widths} outside)`)
  check(mouths === 0 && onWash === hs.rivers.intoWash, `every mouth is in the sea, in a lake, on another river or on the desert's washes (${onWash} on a wash of the ${hs.rivers.intoWash} that end on one, ${mouths} elsewhere)`)
  // BOTH ENDS OPEN OUT WHERE THEY MEET STANDING WATER, and the two need different shares because the taper runs with the mouth and against the source: `tip` makes a source the narrowest point of its river, so `spout` has to overcome that before the outlet of a lake reads as water leaving a lake. Read off the shipped record, where the decimetre rounding is already in. The mean is the assertion and not the worst of them: a source with a tributary joining thirty metres below it is legitimately narrower than that reach whatever its flare.
  check(spouts === hs.rivers.fromLake && spoutSum / spouts > 1.1 && flareSum / flared > 1.15, `a source out of a lake stands x${(spoutSum / spouts).toFixed(2)} the reach ${RIVERS.flareLen} m below it (${spouts} of them) and a mouth x${(flareSum / flared).toFixed(2)} the reach above it (${flared})`)
  // THE WIDTH WAVERS AND THE LINE WANDERS. `waverMax` is the wobble at its bound -- the share of its own width a reach may vary by along the line, measured off the term that did it rather than off the profile, where the catchment's trend and the flares would swamp it. `sinuosity` is the drawn length over the chord and `bend` is how far the line was moved off the steepest descent D8 actually walked; the apex of every bend is pinned against the simplification, or `tolerance` would straighten out exactly the bends this adds. Each number falls to nothing with its own knob at zero: at 1025 meander=0 takes sinuosity from 1.165 to 1.145 and bend to 0, wobble=0 takes waverMax to 0. The sinuosity floor sits just under what the meanders now give, and honestly so: a line that doubles back on itself counts the doubling as its own length, so before `limitBends` this read 1.188 with cusps in it (see the ribbon check below) and 1.152 without them. The bend floor allows for the gorges and slot canyons, whose walls hold a bend to their floor: the landforms take the mean from 2.7 m to 2.5.
  check(hs.rivers.waverMax <= RIVERS.wobble + 1e-6 && hs.rivers.waver > RIVERS.wobble * 0.2 && hs.rivers.sinuosity > 1.15 && hs.rivers.bend > RIVERS.tolerance * 0.4, `banks waver ${(hs.rivers.waver * 100).toFixed(1)}% of their width and up to ${(hs.rivers.waverMax * 100).toFixed(0)}% of the ${(RIVERS.wobble * 100).toFixed(0)}% allowed; the line runs x${hs.rivers.sinuosity.toFixed(3)} its chord, ${hs.rivers.bend.toFixed(1)} m off the descent at the mean and ${hs.rivers.bendMax.toFixed(0)} m at the most`)
  // AND A SOURCE OUT OF A LAKE IS INSIDE THE WATER THE DOC DRAWS, AT THE SURFACE IT DRAWS IT AT. The ring is the sheet, so being inside it is being on the water however the ground lies -- and the level is the other half of it: the source is the cell the lake spills over, which stands EXACTLY at the surface, and one chosen deeper in the water would have v2 gouge a channel down through the lake bed to reach it, since paths.js cuts a bed under every node it is handed. No tolerance on either count: the outlet is a cell the flood named and there is always one.
  let onWater = 0
  let sunk = 0
  for (const r of a.doc.rivers) {
    const [sx, sz] = r.pts[0]
    const own = lakes.find((l) => inLakeRing(l, sx, sz))
    if (own === undefined) continue
    onWater++
    if (own.y - groundAt(sx, sz) > 0.05) sunk++
  }
  check(onWater === hs.rivers.fromLake && sunk === 0, `all ${hs.rivers.fromLake} rivers leaving a lake start inside its shore (${onWater} do), on its surface and not cut into its bed (${sunk} start under the water)`)

  console.log('\n[v3] the document')
  const layers = Layers.deserialize(a.doc)
  check(layers.lakes.lakes.size === 1 + hs.lakes.records && layers.paths.paths.size === hs.rivers.count + s.trunks.delta.arms - s.trunks.delta.dropped, `${layers.lakes.lakes.size} lake records (${hs.lakes.count} bodies) and ${layers.paths.paths.size} rivers (the drain's ${hs.rivers.count} and ${s.trunks.delta.arms} delta arms, ${s.trunks.delta.dropped} dropped under them) deserialise`)
  const sea = layers.lakes.lakes.get('l1')
  check(sea.y === 0 && sea.carve === false && sea.rx >= 8192, `the sea is an uncarved rectangle at y 0, ${sea.rx * 2} m across`)
  let above = 0
  let land = 0
  for (let i = 0; i < a.height.length; i++) if (a.height[i] > 0) { land++; if (a.height[i] > a.doc.snow.base) above++ }
  check(Math.abs(above / land - s.biomes.landShare[0]) < 0.01, `snow line ${a.doc.snow.base.toFixed(0)} m, ${((above / land) * 100).toFixed(1)}% of the land above it against the snow class's ${(s.biomes.landShare[0] * 100).toFixed(1)}%`)

  console.log('\n[v3] the coast')
  const coast = new CoastDistance(a.height, a.n, a.cell)
  const seaAt = seaMask(a.height, a.n)
  const ch = coast.h
  // Off the grid's nodes, so the bilinear read is what is judged; inside one spacing of the coast the sign is the grid's to get wrong.
  let wrongSide = 0
  let judged = 0
  for (let c = 0; c < seaAt.length; c += 7919) {
    const d = coast.at((c % a.n) * a.cell - coast.half, ((c / a.n) | 0) * a.cell - coast.half)
    if (Math.abs(d) <= ch) continue
    judged++
    if (d > 0 === Boolean(seaAt[c])) wrongSide++
  }
  check(ch === COAST.spacing && judged > 1000 && wrongSide === 0, `coast distance on a ${coast.m}^2 grid at ${ch} m: ${wrongSide} of ${judged} texels over ${ch} m from the coast read the wrong side of it`)
  // Brute force at a few nodes: the nearest node of the other side, less the half step the zero sits at.
  const side = (k) => (coast.d[k] > 0 ? 1 : 0)
  let worstNode = 0
  for (let t = 0; t < 12; t++) {
    const k = Math.floor(((t + 0.5) / 12) * coast.m * coast.m)
    let best = Infinity
    for (let q = 0; q < coast.d.length; q++) if (side(q) !== side(k)) best = Math.min(best, ((q % coast.m) - (k % coast.m)) ** 2 + (((q / coast.m) | 0) - ((k / coast.m) | 0)) ** 2)
    worstNode = Math.max(worstNode, Math.abs(Math.abs(coast.d[k]) - (Math.sqrt(best) * ch - ch / 2)))
  }
  check(worstNode < 0.01, `the transform is exact: 12 nodes against brute force, ${worstNode.toFixed(4)} m worst`)
  let edgeMost = -Infinity
  for (let q = 0; q < coast.m; q++) for (const k of [q, (coast.m - 1) * coast.m + q, q * coast.m, q * coast.m + coast.m - 1]) edgeMost = Math.max(edgeMost, coast.d[k])
  const atSummit = coast.at(s.summit.x, s.summit.z)
  // A boulder on the shelf is land the 8 m grid can miss, so the two may differ by its width as well as a step.
  check(Math.abs(-edgeMost - s.edgeMargin) < ch + 2 * SHORE.boulder.radius[1] && atSummit > 1000, `the summit reads ${atSummit.toFixed(0)} m inland, and the box edge ${(-edgeMost).toFixed(0)} m out at its nearest to land, against the ${s.edgeMargin.toFixed(0)} m the field measures`)

  console.log('\n[v3] the biomes')
  const polygons = deserialise(a.biomes)
  check(polygons.length === s.biomes.polygons && polygons.length > 5 && polygons.length < 400, `${polygons.length} polygons, ${s.biomes.vertices} vertices, deserialise validates them`)
  check(a.ground instanceof Uint8Array && a.ground.length === a.n * a.n, 'the class grid is a Uint8Array over the field')
  const rebuilt = rasterise(polygons, a.n, a.cell)
  let agree = 0
  for (let i = 0; i < rebuilt.length; i++) if (rebuilt[i] === a.ground[i]) agree++
  check(agree === rebuilt.length, 'the grid rasterised from the cached polygons is the cached grid')
  check(s.biomes.agree > 0.98, `the polygons carry the traced classes on ${(s.biomes.agree * 100).toFixed(2)}% of texels`)
  const shares = s.biomes.landShare.map((f, k) => `${BIOMES[k].id} ${(f * 100).toFixed(1)}%`).join(', ')
  // The shares follow the climate, so these are bands and not targets: wide enough for the seeds to differ (snow ran 6-19% and the wedges 10-32% over four of them at 1025), narrow enough that a class swallowed or starved fails.
  check(s.biomes.landShare[0] > 0.04 && s.biomes.landShare[0] < 0.25 && s.biomes.landShare.slice(1).every((f) => f > 0.08 && f < 0.36), `every class holds its share of the land: ${shares}`)
  const si = Math.round((s.summit.x + half) / a.cell)
  const sj = Math.round((s.summit.z + half) / a.cell)
  check(a.ground[sj * a.n + si] === 0, `the summit texel is ${BIOMES[a.ground[sj * a.n + si]].id}`)
  // THE LAYOUT IS BIBLE §2's DIAGRAM: wet wedges to windward (-x), dry to leeward, the warm ends (+z) jungle and desert and the cool ends swamp and canyon, every wedge on the sea and every wedge but the lowland swamp climbing to the snow.
  const id = Object.fromEntries(BIOMES.map((b, k) => [b.id, k]))
  const K = BIOMES.length
  const mass = new Float64Array(K)
  const cx = new Float64Array(K)
  const cz = new Float64Array(K)
  const onSea = new Float64Array(K)
  const onSnow = new Float64Array(K)
  for (let j = 1; j < a.n - 1; j++) {
    for (let i = 1; i < a.n - 1; i++) {
      const c = j * a.n + i
      if (a.height[c] <= 0) continue
      const g = a.ground[c]
      mass[g]++
      cx[g] += i * a.cell - half
      cz[g] += j * a.cell - half
      for (const d of [1, -1, a.n, -a.n]) {
        if (a.height[c + d] <= 0) onSea[g] += a.cell
        else if (a.ground[c + d] === 0 && g !== 0) onSnow[g] += a.cell
      }
    }
  }
  for (let k = 0; k < K; k++) {
    cx[k] /= mass[k]
    cz[k] /= mass[k]
  }
  const where = (k) => `${BIOMES[k].id} (${cx[k].toFixed(0)}, ${cz[k].toFixed(0)})`
  const wet = [id.forest, id.jungle, id.swamp]
  const dry = [id.canyon, id.desert]
  check(Math.max(...wet.map((k) => cx[k])) < Math.min(...dry.map((k) => cx[k])) && cz[id.jungle] > cz[id.forest] && cz[id.forest] > cz[id.swamp] && cz[id.desert] > cz[id.canyon], `the wedges lie as the diagram draws them, by centroid: ${[...wet, ...dry].map(where).join(', ')}`)
  check([...wet, ...dry].every((k) => onSea[k] > 2000) && [id.forest, id.jungle, id.canyon, id.desert].every((k) => onSnow[k] > 300), `every wedge has a coast (${[...wet, ...dry].map((k) => `${BIOMES[k].id} ${(onSea[k] / 1000).toFixed(1)} km`).join(', ')}) and all but the swamp meet the snow (${[id.forest, id.jungle, id.canyon, id.desert].map((k) => `${BIOMES[k].id} ${(onSnow[k] / 1000).toFixed(1)} km`).join(', ')})`)

  console.log('\n[v3] the biome query')
  const query = new BiomeQuery(a.ground, a.n, a.cell)
  const weights = new Float32Array(K)
  let worstSum = 0
  let unowned = 0
  let argmaxOff = 0
  let blended = 0
  let asked = 0
  const tally = new Float64Array(K)
  for (let c = 0; c < a.ground.length; c += 997) {
    if (a.height[c] <= 0) continue
    // Off the texel centres, so the bilinear read and the nearest pick are both exercised.
    const x = (c % a.n) * a.cell - half + 0.37 * a.cell
    const z = ((c / a.n) | 0) * a.cell - half - 0.21 * a.cell
    const cls = query.at(x, z, weights)
    asked++
    tally[cls]++
    let sum = 0
    let best = 0
    for (let k = 0; k < K; k++) {
      sum += weights[k]
      if (weights[k] > weights[best]) best = k
    }
    worstSum = Math.max(worstSum, Math.abs(sum - 1))
    if (!(weights[cls] > 0)) unowned++
    if (best !== cls) argmaxOff++
    if (weights[cls] < 0.99) blended++
  }
  check(worstSum < 1e-5 && unowned === 0, `at ${asked} land points the weights sum to 1 (worst off by ${worstSum.toExponential(1)}) and the class's own weight is never 0 (${unowned} are)`)
  check(argmaxOff / asked < 0.03 && blended / asked > 0.03 && blended / asked < 0.3, `the heaviest weight is the class at ${(100 - (argmaxOff / asked) * 100).toFixed(1)}% of them, and ${((blended / asked) * 100).toFixed(1)}% sit within the ${BIOME_QUERY.blend} m blend of a border`)
  const queried = Array.from(tally, (t) => t / asked)
  check(queried.every((f, k) => Math.abs(f - s.biomes.landShare[k]) < 0.01), `the query's classes hold the land's shares: ${queried.map((f, k) => `${BIOMES[k].id} ${(f * 100).toFixed(1)}%`).join(', ')}`)
  let outside = false
  try {
    query.at(WORLD_HALF + 1, 0)
  } catch {
    outside = true
  }
  check(outside, 'and a point outside the box throws rather than reading an edge')

  console.log('\n[v3] the caverns')
  // Bible §2: caverns under every biome, deepest under the massif, a tier harder than the ground above.
  const caverns = new CavernQuery(query, coast)
  const deepBy = new Float64Array(K)
  const countBy = new Float64Array(K)
  let shoreDeep = 0
  let shoreN = 0
  let fewLooks = 0
  let tierOff = 0
  for (let c = 0; c < a.ground.length; c += 997) {
    if (a.height[c] <= 0) continue
    const x = (c % a.n) * a.cell - half
    const z = ((c / a.n) | 0) * a.cell - half
    const cv = caverns.at(x, z)
    const k = BIOMES.findIndex((b) => b.id === cv.biome)
    deepBy[k] += cv.deep
    countBy[k]++
    if (cv.palettes.length < 3) fewLooks++
    if (cv.tier < 2 || cv.tier > 5) tierOff++
    if (coast.at(x, z) < 150) { shoreDeep += cv.deep; shoreN++ }
  }
  const meanDeep = Array.from(deepBy, (d, k) => d / countBy[k])
  const underSummit = caverns.at(s.summit.x, s.summit.z)
  check(countBy.every((c) => c > 0) && fewLooks === 0 && tierOff === 0, `every biome has caverns under it, each with at least three looks and a tier of 2-5: ${meanDeep.map((d, k) => `${BIOMES[k].id} deep ${d.toFixed(2)}`).join(', ')}`)
  check(underSummit.deep === 1 && underSummit.tier === 5 && meanDeep[id.snow] === Math.max(...meanDeep) && shoreDeep / shoreN < 0.15, `they fall hardest under the massif (deep ${underSummit.deep.toFixed(2)}, tier ${underSummit.tier} at the summit) and least at the coast (${(shoreDeep / shoreN).toFixed(2)} within 150 m)`)

  console.log('\n[v3] the landforms')
  // EVERY BIOME READS FROM ITS HEIGHTFIELD ALONE, measured against the same island with step C2 off. Slopes are central differences over 2 m, every other texel.
  const plain = generate({ seed: SEED, tune: { steps: { landforms: false } } })
  const form = (H) => {
    const sl = Array.from({ length: K }, () => [])
    const hs = Array.from({ length: K }, () => [])
    for (let j = 1; j < a.n - 1; j += 2) {
      for (let i = 1; i < a.n - 1; i += 2) {
        const c = j * a.n + i
        if (a.height[c] <= 0 || plain.height[c] <= 0) continue
        const g = a.ground[c]
        sl[g].push((Math.atan(Math.hypot(H[c + 1] - H[c - 1], H[c + a.n] - H[c - a.n]) / (2 * a.cell)) * 180) / Math.PI)
        hs[g].push(H[c])
      }
    }
    return sl.map((v, k) => {
      const h = hs[k].sort((p, q) => p - q)
      v.sort((p, q) => p - q)
      return { p50: v[v.length >> 1], flat: v.filter((d) => d < 5).length / v.length, steep: v.filter((d) => d > 45).length / v.length, h50: h[h.length >> 1] }
    })
  }
  const shaped = form(a.height)
  const unshaped = form(plain.height)
  for (let k = 0; k < K; k++) console.log(`       ${BIOMES[k].id.padEnd(7)} slope p50 ${unshaped[k].p50.toFixed(1)} -> ${shaped[k].p50.toFixed(1)}, <5 deg ${(unshaped[k].flat * 100).toFixed(1)} -> ${(shaped[k].flat * 100).toFixed(1)}%, >45 deg ${(unshaped[k].steep * 100).toFixed(1)} -> ${(shaped[k].steep * 100).toFixed(1)}%, height p50 ${unshaped[k].h50.toFixed(0)} -> ${shaped[k].h50.toFixed(0)} m`)
  let dug = 0
  let canyonLand = 0
  for (let c = 0; c < a.height.length; c++) {
    if (a.ground[c] !== id.canyon || a.height[c] <= 0 || plain.height[c] <= 0) continue
    canyonLand++
    if (a.height[c] < plain.height[c] - 5) dug++
  }
  const sw = [unshaped[id.swamp], shaped[id.swamp]]
  check(sw[1].flat > 0.25 && sw[1].flat > 3 * sw[0].flat && sw[1].h50 < 0.6 * sw[0].h50, `the swamp lies flat and low: ${(sw[1].flat * 100).toFixed(0)}% of it under 5 degrees, half of it under ${sw[1].h50.toFixed(0)} m`)
  check(dug / canyonLand > 0.2 && shaped[id.canyon].steep > unshaped[id.canyon].steep, `the canyon country is floor and wall: ${((dug / canyonLand) * 100).toFixed(0)}% of it cut 5 m or more below the mesa`)
  check(shaped.every((f, k) => k === id.jungle || f.p50 < shaped[id.jungle].p50) && shaped[id.jungle].steep > 0.4, `the jungle is the steepest ground on the island: ${(shaped[id.jungle].steep * 100).toFixed(0)}% of it over 45 degrees`)
  check(shaped[id.snow].steep > 3 * unshaped[id.snow].steep, `the snow is broken rock: ${(shaped[id.snow].steep * 100).toFixed(0)}% of it over 45 degrees against ${(unshaped[id.snow].steep * 100).toFixed(0)}% bare`)
  check([id.forest, id.desert].every((k) => Math.abs(shaped[k].p50 - unshaped[k].p50) < 3 && Math.abs(shaped[k].h50 - unshaped[k].h50) < 15), 'forest and desert keep the ground they were raised with')
  const settled = s.landforms.settledKm2
  check(settled > 0 && settled < 2, `the settle pass fills ${settled.toFixed(2)} km2 of the hollows the landforms dug`)

  console.log('\n[v3] the trunk rivers')
  // A FEW RIVERS RUN FROM THE MASSIF TO THE SEA (§31 Step C3). Wet is within 40 m of a river node, inside a kept lake's shore or in the sea, and a trunk's line is wet from the first wet node below its head: the head itself is the dry upper valley the drain's channels have not yet gathered in.
  const TR = s.trunks
  check(TR.trunks.length === TRUNKS.count && TR.trunks.every((t) => classAt(...t.pts[0]) === BIOMES.findIndex((b) => b.id === 'snow') && t.length > 1500), `${TR.trunks.length} trunks run to the sea from heads on the massif's snow: ${TR.trunks.map((t) => `${(t.length / 1000).toFixed(1)} km from ${t.top.toFixed(0)} m`).join(', ')}, under a ${s.summit.h.toFixed(0)} m summit`)
  const G = 40
  const nodes = new Map()
  const gkey = (x, z) => `${Math.floor(x / G)},${Math.floor(z / G)}`
  for (const r of a.doc.rivers) for (const p of r.pts) nodes.set(gkey(p[0], p[1]), [...(nodes.get(gkey(p[0], p[1])) ?? []), p])
  const nearNode = (x, z) => {
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const p of nodes.get(`${Math.floor(x / G) + di},${Math.floor(z / G) + dj}`) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < G) return true
    return false
  }
  const wetAt = (x, z) => groundAt(x, z) <= 0 || nearNode(x, z) || lakes.some((l) => inLakeRing(l, x, z))
  const cover = TR.trunks.map((t) => {
    const w = t.pts.map(([x, z]) => wetAt(x, z))
    const first = w.indexOf(true)
    let gap = 0
    let run = 0
    let dry = 0
    for (let k = first; k < w.length; k++) {
      run = w[k] ? 0 : run + 1
      if (!w[k]) dry++
      gap = Math.max(gap, run)
    }
    return { share: 1 - dry / (w.length - first), gap: gap * TRUNKS.step }
  })
  check(cover.every((c) => c.share > 0.9 && c.gap <= 200), `and water runs down each of them: ${cover.map((c) => `${(c.share * 100).toFixed(1)}%`).join(', ')} of the line below its dry head, ${Math.max(...cover.map((c) => c.gap))} m the longest dry run`)
  // The delta: a swamp trunk's arms each reach the sea, and their records are the last `arms` of the doc's rivers, which the climb check above already walked. A merged arm is one the trunk's own river runs down, and the mouth check above walked that.
  const armRecs = a.doc.rivers.slice(a.doc.rivers.length - TR.delta.arms)
  check(TR.arms.length >= 1 && TR.arms.length <= DELTA.arms && TR.arms.length === TR.delta.arms + TR.delta.merged && armRecs.every((r) => r.pts.length >= 2 && groundAt(...r.pts[r.pts.length - 1]) <= 0), `the swamp trunk splits into a delta of ${TR.arms.length} arms (${TR.arms.map((x) => `${(x.length / 1000).toFixed(2)} km`).join(', ')}, ${TR.delta.merged} of them the trunk's own river), every one reaching the sea, ${TR.delta.trimmed} drain rivers ending on an arm instead of running down its bed`)
  // THE DESERT'S WATER IS A WASH AND NOT A RIVER: no node of a drawn river stands on desert ground but the last of one that ends on its wash.
  let desertNodes = 0
  for (const r of a.doc.rivers) for (let k = 0; k < r.pts.length - 1; k++) if (classAt(r.pts[k][0], r.pts[k][1]) === desert) desertNodes++
  check(hs.washes.km > 1 && hs.washes.depth > 0.5 && hs.rivers.intoWash > 0 && desertNodes === 0, `the desert carries ${hs.washes.km.toFixed(1)} km of dry wash ${hs.washes.depth.toFixed(2)} m deep mean, ${hs.rivers.intoWash} rivers ending on it, and ${desertNodes} drawn river nodes on desert ground`)
  // THE TRUNKS CUT VALLEYS, NOT SLOTS, read at COARSE against the same island with them off: the worst step between 4-neighbours on ground the trunks lowered is no steeper than the worst the island already has.
  const noTrunks = generate({ seed: SEED, n: COARSE, tune: { steps: { trunks: false } } })
  const stepAt = (H, c) => Math.max(Math.abs(H[c + 1] - H[c]), Math.abs(H[c - 1] - H[c]), Math.abs(H[c + b.n] - H[c]), Math.abs(H[c - b.n] - H[c]))
  let cutStep = 0
  let rawStep = 0
  for (let j = 1; j < b.n - 1; j++) {
    for (let i = 1; i < b.n - 1; i++) {
      const c = j * b.n + i
      if (noTrunks.height[c] <= 0) continue
      rawStep = Math.max(rawStep, stepAt(noTrunks.height, c))
      if (b.height[c] < noTrunks.height[c] - 1) cutStep = Math.max(cutStep, stepAt(b.height, c))
    }
  }
  check(cutStep <= rawStep, `the trunks cut valleys and not slots: ${cutStep.toFixed(1)} m the worst step on ground they lowered at ${COARSE}^2, against ${rawStep.toFixed(1)} m on the island without them`)

  console.log('\n[v3] the rocky coast')
  // THE COAST IS ROCK (bible §2, §31 Step C4), read off the shipped field by the coast query: the ground 14 m in from each shore texel stands as a cliff outside the swamp, a little of it is a cove's sand, the swamp's shore stays its low mud, and the cliff foot is a shelf under the waterline.
  const shoreQ = new CoastDistance(a.height, a.n, a.cell)
  const swampK = BIOMES.findIndex((x) => x.name === 'swamp')
  const canyonK = BIOMES.findIndex((x) => x.name === 'canyon')
  const inland = { rock: [], canyon: [], swamp: [] }
  let shelfSea = 0
  let shelfShallow = 0
  for (let j = 1; j < a.n - 1; j++) {
    for (let i = 1; i < a.n - 1; i++) {
      const c = j * a.n + i
      const h = a.height[c]
      const d = shoreQ.at(i * a.cell - half, j * a.cell - half)
      if (h > 0 && Math.abs(d - 14) < a.cell / 2) (a.ground[c] === swampK ? inland.swamp : inland.rock).push(h)
      if (h > 0 && Math.abs(d - 14) < a.cell / 2 && a.ground[c] === canyonK) inland.canyon.push(h)
      if (h <= 0 && d > -12 && d < -2 && a.ground[c] !== swampK) {
        shelfSea++
        if (h > -2.5) shelfShallow++
      }
    }
  }
  const median = (v) => v.sort((p, q) => p - q)[v.length >> 1]
  const sandy = inland.rock.filter((h) => h < 2.5).length / inland.rock.length
  check(median(inland.rock) > 10 && median(inland.canyon) > 20, `cliffs: the ground 14 m inland stands ${median(inland.rock).toFixed(1)} m median outside the swamp and ${median(inland.canyon).toFixed(1)} m on the canyon's coast`)
  check(sandy > 0.02 && sandy < 0.2, `a little sand: ${(sandy * 100).toFixed(1)}% of the rocky shore is under 2.5 m 14 m inland, the coves and the river mouths`)
  check(median(inland.swamp) < 8 && s.shore.flatsKm2 > 0.5, `the swamp's shore stays low, ${median(inland.swamp).toFixed(1)} m median 14 m inland, over ${s.shore.flatsKm2.toFixed(2)} km2 of mud flats`)
  check(shelfShallow / shelfSea > 0.4, `a shelf at the cliff foot: ${((shelfShallow / shelfSea) * 100).toFixed(0)}% of the rocky coast's sea 2-12 m out is under 2.5 m deep`)
  // A stack stands apart: its centre is rock and most of a ring just outside its radius is water.
  const apart = s.shore.stacks.filter(([x, z, r]) => {
    let wet = 0
    for (let t = 0; t < 16; t++) if (groundAt(x + (r + 4) * Math.cos((t * Math.PI) / 8), z + (r + 4) * Math.sin((t * Math.PI) / 8)) <= 0) wet++
    return groundAt(x, z) > 4 && wet >= 12
  }).length
  check(s.shore.stacks.length >= 20 && s.shore.stacks.length <= 150 && apart >= 0.8 * s.shore.stacks.length, `${s.shore.stacks.length} sea stacks, ${apart} of them standing in water`)
  check(s.shore.cutKm2 < 2, `the sea took ${s.shore.cutKm2.toFixed(2)} km2 of land`)

  console.log('\n[v3] into v2')
  const hm = Heightmap.fromRaw({ width: a.n, height: a.n, data: a.height, meta: a.meta })
  check(hm.min === s.min && hm.max === s.max, 'Heightmap.fromRaw carries the extremes')
  const png = await hm.toPng()
  const back = Heightmap.fromDecoded(await decodePng(png), a.meta)
  let worst = 0
  for (let i = 0; i < a.height.length; i++) worst = Math.max(worst, Math.abs(back.field[i] - a.height[i]))
  const quantum = (MAX_Y - MIN_Y) / 65535
  check(worst <= quantum * 0.5 + 1e-4, `rg16 round trip: worst ${(worst * 100).toFixed(2)} cm against a ${(quantum * 100).toFixed(2)} cm quantum (${(png.length / 1024).toFixed(0)} kB)`)
  // WITH THE FINE RUNGS SUPPLIED, which is how /terrain-v3 boots it: main.js hands the worker `{ seed, cell, jitter }` and the worker makes this same FineJitter from it. Constructing it bare would be testing a configuration the route does not use, and the line below says what the bare one now does instead.
  const height = new V2Height({ heightmap: hm, layers, seed: SEED, relief: RELIEF_DEFAULTS, detail: new FineJitter({ seed: SEED, cell: a.cell }) })
  check(height.detail instanceof FineJitter && height.calibration === null, 'V2Height stands on the supplied rungs and fits no amplitude of its own')
  // WHAT THE BARE FIELD IS FOR: calibrateRough extrapolates the curvature at lags of 4 and 8 m down to a quarter metre and throws if the image already carries more than that, because an import that does is carrying resampling noise and not terrain. It is a NOISE DETECTOR, and it is the one instrument that reads the drain's dishes for smoothness from outside the drain. The field is a terrain by this test: the raw cone and its octaves come to 38% of the extrapolation, and a dish that stood a step at its edge instead of easing into the ground would push the drained field's share up toward it.
  //
  // IT READS AN ISLAND WITHOUT THE LANDFORMS. A canyon wall is no power law, and a few hundred of them swing the fit both ways: 5% of the extrapolation with walls 8 m thick, 230% with walls 20 m thick. Nothing boots the v3 field bare (main.js and the worker hand it FineJitter), so the detector is kept for the drain it was built to read.
  const bare = new V2Height({ heightmap: Heightmap.fromRaw({ width: plain.n, height: plain.n, data: plain.height, meta: plain.meta }), layers: Layers.deserialize(plain.doc), seed: SEED, relief: RELIEF_DEFAULTS })
  check(bare.calibration !== null && bare.calibration.imageShare > 0.2 && bare.calibration.imageShare < 1, `and the bare 2 m import is a terrain, not resampling noise: it carries ${(bare.calibration.imageShare * 100).toFixed(0)}% of the sub-texel roughness the power law extrapolates`)
  const at = height.heightAt(s.summit.x, s.summit.z)
  check(Math.abs(at - s.summit.h) < 5, `V2Height at the summit reads ${at.toFixed(1)} m`)
  // AND EVERY RIVER THE DOC SHIPS CAN BE BUILT AS A RIBBON, which is what /terrain-v3 does with it three lines into meshing (WaterSurfaces.buildRiver). `ribbonVertices` miters the banks and then asserts no triangle inverted: it narrows a corner and collapses a fold, but a polyline that reverses on itself is a cusp it throws on, and a doc with one in it takes the route down at boot.
  //
  // THE TURN IS THE ASSERTION AND THE THROW IS ONLY ITS WORST CASE. Whether a given cusp trips the miter depends on the width there and on where v2's router happened to put its samples, so a doc full of hairpins can build here and throw on a machine that resampled differently. Under 90 degrees the drawn step still has a component along the step before it, which is what 'the line advances' means; past 90 it has begun to come back. The bound belongs on the BAKED samples rather than the record, because the bake is what the ribbon sees, and it is the channel's own line that sets the floor: with `meander` at 0 the sharpest baked turn on this island is 47 degrees, so anything near a reversal is the offset moving faster than the line it is hung on.
  let ribbons = 0
  let worstTurn = 0
  let cusp = null
  for (const river of layers.paths.paths.values()) {
    const samples = layers.paths.drawnSamples(river.id)
    for (let i = 4; i + 8 < samples.length; i += 4) {
      const ax = samples[i] - samples[i - 4]
      const az = samples[i + 2] - samples[i - 2]
      const bx = samples[i + 4] - samples[i]
      const bz = samples[i + 6] - samples[i + 2]
      const la = Math.hypot(ax, az)
      const lb = Math.hypot(bx, bz)
      if (la < 1e-6 || lb < 1e-6) continue
      const turn = (Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)))) * 180) / Math.PI
      if (turn > worstTurn) worstTurn = turn
    }
    try {
      ribbonVertices(samples, { widen: RIVER_WIDEN, widenFrac: RIVER_WIDEN_FRAC })
      ribbons++
    } catch (e) {
      if (cusp === null) cusp = `${river.id}: ${e.message}`
    }
  }
  check(ribbons === layers.paths.paths.size && worstTurn < 90, `all ${layers.paths.paths.size} rivers build a mitered ribbon and no drawn step turns back on the one before it: sharpest turn ${worstTurn.toFixed(0)} deg${cusp === null ? '' : ` -- ${cusp}`}`)
  const bands = height.bands
  check(bands.max === s.max, `bands ${bands.min.toFixed(0)}..${bands.max.toFixed(0)} m`)

  // --- the elevation pyramid, §31 ----------------------------------------------
  //
  // What these assert is the one invariant the paging rests on: THE BASE AND THE
  // TILES ARE THE SAME SURFACE AT TWO PITCHES. Registration first, because a
  // half-texel shift between them reads as the island sliding as a tile pages in
  // and is invisible in any single screenshot; then the disc, against the LOD's
  // real selection rather than against the derivation of it.
  console.log('\n[v3] the pyramid: registration')
  // A PLANE, because a symmetric normalised filter reproduces one exactly and an
  // asymmetric one cannot. This is the whole difference between the binomial 5-tap
  // and the box average that was nearly written instead: the box shifts the coarse
  // grid by (factor - 1) / 2 = 1.5 fine texels, which on this ramp is a 4.5 m error
  // at every texel and on the island is the ground sliding under her.
  const RN = 65
  const ramp = new Float32Array(RN * RN)
  for (let j = 0; j < RN; j++) for (let i = 0; i < RN; i++) ramp[j * RN + i] = i * 3 - j * 2
  const dr = decimate(ramp, RN, DECIMATE)
  check(dr.n === baseTexelsFor(RN) && dr.n === 17, `decimate takes ${RN}^2 to ${dr.n}^2, both edges kept`)
  let shift = 0
  // Interior only: the 5-tap clamps at the edges, which bends a plane there on purpose.
  for (let r = 1; r < dr.n - 1; r++) {
    for (let c = 1; c < dr.n - 1; c++) shift = Math.max(shift, Math.abs(dr.data[r * dr.n + c] - ramp[r * DECIMATE * RN + c * DECIMATE]))
  }
  check(shift < 1e-3, `coarse texel c lands exactly on fine texel ${DECIMATE}c: worst ${shift.toExponential(1)} against the 4.5 m a box average would cost`)

  const base = decimate(a.height, a.n, DECIMATE)
  const baseCell = WORLD_SIZE / (base.n - 1)
  check(base.n === baseTexelsFor(a.n) && Math.abs(baseCell - a.cell * DECIMATE) < 1e-9, `the island's base is ${base.n}^2 at ${baseCell.toFixed(1)} m, ${(base.data.byteLength / 1048576).toFixed(2)} MB against ${(a.height.byteLength / 1048576).toFixed(1)} MB`)
  let sq = 0
  let worstBase = 0
  for (let r = 0; r < base.n; r++) {
    for (let c = 0; c < base.n; c++) {
      const d = base.data[r * base.n + c] - a.height[r * DECIMATE * a.n + c * DECIMATE]
      sq += d * d
      worstBase = Math.max(worstBase, Math.abs(d))
    }
  }
  const rms = Math.sqrt(sq / (base.n * base.n))
  // What the filter removed is the 8 m and 16 m jitter rungs and the terrain's own
  // curvature at those lags -- metres, not tens of metres. A failure here means the
  // decimation is describing different ground, not merely smoother ground.
  check(rms < 3 && worstBase < 40, `base against fine at shared texels: ${rms.toFixed(2)} m rms, ${worstBase.toFixed(1)} m worst`)

  console.log('\n[v3] the pyramid: a tile is a window on the same texels')
  const [TX, TZ] = [19, 11]
  const T = tileTexels(a.cell)
  const S = storedTexels(a.cell)
  const tile = cutTile(a.height, a.n, a.cell, TX, TZ)
  check(tile.length === S * S && S === T + 2 * APRON + 1, `a ${TILE_M} m tile at ${a.cell} m is ${S}^2 = ${(tile.byteLength / 1024).toFixed(1)} kB`)
  let exact = true
  for (let j = 0; j <= T && exact; j++) {
    for (let i = 0; i <= T; i++) {
      if (tile[(APRON + j) * S + APRON + i] !== a.height[(TZ * T + j) * a.n + TX * T + i]) {
        exact = false
        break
      }
    }
  }
  check(exact, 'every texel of the tile is the generator\'s own metre, apron included')

  const store = new TileStore({ cell: a.cell })
  store.put(tileKey(TX, TZ), tile)
  // On a texel, where bilinear has to return that texel and nothing else.
  const px = -WORLD_HALF + (TX * T + 7) * a.cell
  const pz = -WORLD_HALF + (TZ * T + 5) * a.cell
  const want = a.height[(TZ * T + 5) * a.n + TX * T + 7]
  check(Math.abs(store.sample(px, pz) - want) < 1e-3, `TileStore.sample on a texel reads it exactly: ${store.sample(px, pz).toFixed(2)} m`)
  check(Number.isNaN(store.sample(px + TILE_M * 2, pz)), 'and NaN where no tile is resident, which is what the Heightmap falls through on')
  check(store.bytes === S * S * 4 && store.size === 1, `store.bytes reports ${(store.bytes / 1024).toFixed(1)} kB for the one tile`)

  const hmBase = Heightmap.fromRaw({ width: base.n, height: base.n, data: base.data, meta: { ...a.meta, size: base.n } })
  const coarseRead = hmBase.sample(px, pz)
  hmBase.attachTiles(store)
  check(Math.abs(hmBase.sample(px, pz) - want) < 1e-3, `attachTiles puts sample() on the fine texel (${want.toFixed(2)} m) where the base read ${coarseRead.toFixed(2)} m`)
  check(hmBase.tiled && hmBase.view().tiled, 'and a view carries the tiles, which is what the reconstruction is built on')
  const away = { x: px + TILE_M * 3, z: pz }
  const awayBase = Heightmap.fromRaw({ width: base.n, height: base.n, data: base.data, meta: { ...a.meta, size: base.n } })
  check(hmBase.sample(away.x, away.z) === awayBase.sample(away.x, away.z), 'and outside the resident set it is the base, unchanged')

  console.log('\n[v3] the pyramid: the disc covers every sub-base vertex')
  // THE LOAD-BEARING CHECK. pageRadius is derived from selectNodes' refine test, so
  // this runs the real selectNodes and asserts the derivation: no node drawn at a
  // cell finer than a base texel has a vertex outside the disc. Bounds are left NULL
  // on purpose -- nodeRange without them ignores the camera's height, which is the
  // MOST refinement any camera can provoke, so it is the case to be covered.
  const cams = [
    { x: 0, z: 0 },
    { x: 137, z: -2041 },
    { x: -WORLD_HALF + 3, z: -WORLD_HALF + 3 },
    { x: 1024, z: 1024 },
    { x: 1023.5, z: -128.5 },
  ]
  for (const triDeg of [MIN_TRI_DEG, 3.0, 4.0, 7.0]) {
    const radius = pageRadius(triDeg, baseCell)
    let worst = 0
    let fine = 0
    for (const cam of cams) {
      for (const nd of selectNodes(cam, { triDeg, info: null })) {
        if (nd.size / CHUNK_RES >= baseCell) continue
        fine++
        for (const cx of [nd.x, nd.x + nd.size]) {
          for (const cz of [nd.z, nd.z + nd.size]) worst = Math.max(worst, Math.hypot(cx - cam.x, cz - cam.z))
        }
      }
    }
    check(worst <= radius, `triDeg ${triDeg}: ${fine} sub-base nodes, farthest vertex ${worst.toFixed(0)} m, disc ${radius.toFixed(0)} m`)
  }
  // The margin is the prefetch: a tile is admitted this far before anything over it
  // can refine past the base, which is what keeps a chunk from meshing coarse and
  // then re-meshing as the tile lands.
  check(pageRadius(4, baseCell) - baseCell / Math.tan((4 * Math.PI) / 180) > TILE_M / 2, `the disc leads the reach by ${(pageRadius(4, baseCell) - baseCell / Math.tan((4 * Math.PI) / 180)).toFixed(0)} m at triDeg 4, over half a tile of prefetch`)

  console.log('\n[v3] the pyramid: what stays resident')
  const perTile = storedTexels(a.cell) ** 2 * 4
  const classes = subsampleClasses(a.ground, a.n, DECIMATE)
  check(classes.length === base.n * base.n, `the class grid coarsens to ${base.n}^2, ${(classes.byteLength / 1048576).toFixed(2)} MB against ${(a.ground.byteLength / 1048576).toFixed(1)} MB`)
  let nearest = true
  for (let r = 0; r < base.n && nearest; r++) {
    for (let c = 0; c < base.n; c++) {
      if (classes[r * base.n + c] !== a.ground[r * DECIMATE * a.n + c * DECIMATE]) {
        nearest = false
        break
      }
    }
  }
  check(nearest, 'by taking the label at the kept texel and never a mean of two biomes')
  for (const triDeg of [3.0, 4.0, MIN_TRI_DEG]) {
    const tiles = tilesForRadius(pageRadius(triDeg, baseCell))
    const resident = base.data.byteLength + classes.byteLength + tiles * perTile
    // Three holders: this page for collision and two mesh workers, which do not share
    // memory (see the transfer-list note in terrain-v2.js). The number to beat is the
    // 252 MB the un-paged 2 m island cost across the same three.
    check(resident * 3 < 24 * 1048576, `triDeg ${triDeg}: ${tiles} tiles bounded, ${(resident / 1048576).toFixed(2)} MB a holder, ${((resident * 3) / 1048576).toFixed(1)} MB over three`)
  }
  // `tilesForRadius` is the square bound the memory claim above is made against; the
  // disc clips the corners off that square, so the count actually asked for is lower.
  // Swept over a tile's worth of eye offsets, because the count turns on where in a
  // tile the eye stands, not on which tile it is in.
  const radius3 = pageRadius(3.0, baseCell)
  let peak = 0
  for (let i = 0; i <= 32; i++) {
    for (let j = 0; j <= 32; j++) peak = Math.max(peak, tilesWithin((i * TILE_M) / 32, (j * TILE_M) / 32, radius3).length)
  }
  check(peak <= tilesForRadius(radius3), `the disc never asks for more than the ${tilesForRadius(radius3)}-tile bound: worst of 1089 eye offsets is ${peak}, ${((peak * perTile) / 1024).toFixed(0)} kB`)
  const mid = tilesWithin(-WORLD_HALF + TILE_M * 6.5, -WORLD_HALF + TILE_M * 6.5, radius3)
  check(mid.length < peak, `and standing mid-tile wants ${mid.length}, ${((mid.length * perTile) / 1024).toFixed(0)} kB`)

  console.log('\n[v3] the bake (step E)')
  const record = pyramid(a)
  const files = new Map()
  let bakedBytes = 0
  const manifest = bakeFiles(record, (fn) => eachTile(a.height, a.n, a.cell, fn), (path, data) => {
    files.set(path, data)
    bakedBytes += typeof data === 'string' ? data.length : data.byteLength
  })
  // fetch over the files map, the one surface openBaked reads through.
  const served = (map) => async (url) => {
    const data = map.get(url.slice('bake/'.length))
    if (data === undefined) return { ok: false, status: 404, headers: { get: () => 'text/plain' } }
    return {
      ok: true,
      status: 200,
      headers: { get: () => (typeof data === 'string' ? 'application/json' : 'application/octet-stream') },
      json: async () => JSON.parse(data),
      arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    }
  }
  const baked = await openBaked({ seed: SEED, tune: null, get: served(files), root: 'bake' })
  check(baked !== null && baked.from === 'baked', `the island bakes to ${files.size} files, ${(bakedBytes / 1048576).toFixed(1)} MB, and boots back from them`)
  const tol = manifest.bake.scale.step / 2 + 1e-3
  let baseErr = 0
  for (let k = 0; k < record.height.length; k++) baseErr = Math.max(baseErr, Math.abs(baked.result.height[k] - record.height[k]))
  check(baseErr <= tol, `the base comes back within half a 16-bit step: ${(baseErr * 100).toFixed(2)} cm of ${(tol * 100).toFixed(2)}`)
  check(baked.result.ground.every((v, k) => v === record.ground[k]), 'and the class grid exactly')
  check(JSON.stringify(baked.result.doc) === JSON.stringify(record.doc) && JSON.stringify(baked.result.meta) === JSON.stringify(record.meta) && baked.result.fineCell === record.fineCell && baked.result.n === record.n, 'and the doc, the meta and the pitches as generated')
  let tileErr = 0
  let tilesRead = 0
  for (let tz = 0; tz < 32; tz += 3) {
    for (let tx = 0; tx < 32; tx += 3) {
      const want = cutTile(a.height, a.n, a.cell, tx, tz)
      const got = await baked.readTile(tileKey(tx, tz))
      for (let k = 0; k < want.length; k++) tileErr = Math.max(tileErr, Math.abs(got[k] - want[k]))
      tilesRead++
    }
  }
  check(tileErr <= tol, `${tilesRead} tiles come back within half a step of the field they were cut from: ${(tileErr * 100).toFixed(2)} cm`)
  const bakedCoast = CoastDistance.fromMask(baked.result.coast)
  let coastErr = 0
  for (let z = -3600; z <= 3600; z += 37) for (let x = -3600; x <= 3600; x += 37) coastErr = Math.max(coastErr, Math.abs(bakedCoast.at(x, z) - coast.at(x, z)))
  check(coastErr === 0, `the coast query built from the baked mask is the generated one: ${coastErr.toFixed(3)} m apart at most`)
  const gone = new Map(files)
  gone.delete(tileFile(tileKey(5, 5)))
  const holed = await openBaked({ seed: SEED, tune: null, get: served(gone), root: 'bake' })
  check((await holed.readTile(tileKey(5, 5))) === null, 'a tile the bake lacks reads as missing, not as ground')
  const stale = new Map(files)
  stale.set('island.json', JSON.stringify({ ...JSON.parse(files.get('island.json')), v: 'f0' }))
  check((await openBaked({ seed: SEED, tune: null, get: served(stale), root: 'bake' })) === null, 'a bake from another VERSION is refused')
  check((await openBaked({ seed: SEED, tune: { steps: { shore: false } }, get: served(files), root: 'bake' })) === null, 'and so is one from another tune')
  check((await openBaked({ seed: SEED, tune: null, get: served(new Map()), root: 'bake' })) === null, 'and no bake at all is a miss')

  if (failures) throw new Error(`check-v3: ${failures} failure${failures === 1 ? '' : 's'}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().then(
    () => console.log('\ncheck-v3: all green'),
    (err) => {
      console.error(err.stack || err)
      process.exit(1)
    },
  )
}
