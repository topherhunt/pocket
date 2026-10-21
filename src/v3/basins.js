import { priorityFlood, MinHeap } from '../sim/hydrology.js'
import { NB_DI, NB_DJ } from '../sim/world-grid.js'

const TOL = 1e-3

// ---------------------------------------------------------------------------
// Step D, first of all -- the basins drain. Eleven octaves of height jitter make a landscape that reads beautifully dry and holds water in thousands of places it should not: every dip is a lake. This pass settles them, and it is the first thing that touches the field.
//
//   A BASIN IS JUDGED ON HOW DEEP IT IS AND ON WHETHER THE LAND HOLDS IT. The `keep` deepest keep their water and every other basin is filled until under `pond` metres stands in it. Nothing is judged on shape, roundness, or the widest disc that fits inside it -- a lake picked for its roundness is a round lake, and the shapes the terrain actually offers are the interesting ones. The one other thing asked of a kept lake is containment: ground within `keepRim` of its water may not fall `keepDrop` below that water (`held`), because a pit on a mountainside can be twenty metres deep behind a rim two metres wide, and water in one reads as a plateau standing over the hillside rather than as a lake. Such a body is filled like any other basin, and nothing is promoted in its place.
//   A KEPT BASIN IS STILL FILLED, to `keepDepth` under its surface, so no lake is deeper than that; its surface is its spill.
//   A BASIN IS FILLED, NEVER CUT. Its floor is raised to `pond` metres under its spill (`keepDepth` for a kept one), the way sediment settles a hollow, through a soft max over `soft` metres so the floor eases into the bowl's sides rather than meeting them in a crease. Cutting the rim instead walks a trench down the hillside from a hollow that holds no water: a gouge with no river in it. The router floods every dip to its spill anyway, so filled ground is ground the water already crosses.
//   IT ONLY EVER RAISES A TEXEL, and never past the spill, so it cannot open a new basin or move a divide. A kept lake keeps the surface it had and loses only depth.
//   ONE FLOOD PER SWEEP, THEN LOCAL WORK. `esc` -- the level at which water on a cell gets away to the sea -- is taken from the global priority flood once and then kept true by hand as each pond is settled. Basins are worked lowest spill first, so whatever a basin spills into has already been settled. `solvePond` grows from a seed over its lowest frontier cell, raising the level to whatever it has had to admit, and stops at the first cell under that level whose `esc` is lower -- the ground the water gets away over.
//   THE SWEEP REPEATS while the re-read kept lakes hand back work: a lake the land no longer holds, or two that joined.
//
// Heights are metres. Three-free and DOM-free like the rest of src/v3.
// ---------------------------------------------------------------------------

export const BASINS = {
  keep: 20,          // the deepest basins that keep their water. Everything else is emptied
  pond: 1,           // metres; a basin is filled until less than this stands in it, and less than this was never a basin. What is left under it stays where it is -- a hollow with no water drawn in it
  sweeps: 5,         // enumerate-and-fill passes over the field, each a global re-flood. The second finds what the first's re-read lakes handed back and the third nothing
  keepDepth: 30,     // metres a kept basin may hold. A deeper one has its floor raised to this; its surface stays at its spill
  keepRim: 24,       // metres out from a kept lake's water that the land has to hold it in. Counted in grid steps, so a diagonal reach runs to 1.4x this
  keepDrop: 20,      // metres below the water's plane that counts as the land falling away. Ground that low within `keepRim` means the lake is a shelf on a knife edge, and it is filled like any other basin
  soft: 2,           // metres over which a filled floor eases into the ground it meets; never raises a cell past the spill
  rounds: 3,         // fills per pond before it is reported as stuck. One settles it: filling under the spill cannot move the spill
}

/**
 * `drainBasins(elev, sea, n, cell, opts)` -> { lakes, spare, surface, stats }
 *
 * Works on `elev` in place and may widen `sea` (a pocket the flood fills to the waterline is the sea's). `lakes` is the basins that kept their water, each `{ seed, level, depth, cells }` with `seed` the deepest cell; `spare` marks those cells and `surface` holds their level, which is what keeps a later sweep off them. Every other basin is left holding under `opts.pond` metres.
 */
export function drainBasins(elev, sea, n, cell, opts = BASINS) {
  const O = opts
  const t0 = Date.now()
  const size = n * n
  const cellArea = cell * cell
  if (!(cell > 0)) throw new Error(`drainBasins: cell must be a positive number of metres, got ${cell}`)
  if (sea.length !== size) throw new Error(`drainBasins: sea has ${sea.length} texels, the field ${size}`)
  const before = Float32Array.from(elev)

  const flood = priorityFlood(elev, n)
  for (let c = 0; c < size; c++) if (flood.filled[c] <= 0) sea[c] = 1
  // The level at which water standing on a cell gets away to the sea. The flood gives it for the raw field; a fill never reaches the spill, so it stays true, and the two places it would go stale -- a pond that has been filled, a pond that is kept -- are written by hand as each is settled.
  const esc = Float32Array.from(flood.filled)
  for (let c = 0; c < size; c++) if (sea[c]) esc[c] = elev[c]

  // --- the drain ----------------------------------------------------------------
  const seen = new Uint8Array(size)
  const scan = new Int32Array(size)
  const done = new Uint8Array(size)
  const spare = new Uint8Array(size)
  const surface = new Float32Array(size)
  const visit = new Int32Array(size).fill(-1)
  const heap = new MinHeap()
  const lakes = []
  let stamp = 0
  let fills = 0
  let roundSum = 0
  let roundMax = 0
  let ponds = 0
  let stuck = 0
  let drowned = 0
  let absorbed = 0
  let perched = 0
  // Kept basins that left the set with their water gone: emptied, or settled whole by a neighbour's pond before their own turn.
  let lost = 0
  // Kept basins that became part of another body -- a kept lake, or the sea -- and so left the set without being lost or perched.
  let joined = 0
  let drainedDeepest = 0
  let late = 0

  /**
   * The basins standing on the field right now: connected components of water over `pond` metres deep somewhere in them, read off `esc`. A kept lake is not one -- its cells are `spare` and the water in them is meant to be there.
   *
   * The shallow margin of a component is in it however shallow it is: a basin whose middle is pinched by a saddle under a metre of water is still ONE basin, and splitting it there would mark the deep half for keeping and the shallow half for a drain it cannot have -- the two share a water table, so draining one means draining the other.
   *
   * THE DEPTH TEST CARRIES THE SAME TOL THE DRAIN STOPS ON. `drain` leaves a pond once it is within `pond + TOL`, so a dip a tenth of a millimetre over `pond` is one this enumeration would hand back on every sweep and the drain would cut nothing for: the sweeps then run to their cap on a float's last digit.
   */
  function findBasins() {
    seen.fill(0)
    const out = []
    for (let c0 = 0; c0 < size; c0++) {
      if (seen[c0] || sea[c0] || spare[c0] || esc[c0] - elev[c0] <= TOL) continue
      let top = 0
      scan[top++] = c0
      seen[c0] = 1
      const cells = []
      let depth = 0
      let level = -Infinity
      while (top > 0) {
        const c = scan[--top]
        cells.push(c)
        const d = esc[c] - elev[c]
        if (d > depth) depth = d
        if (esc[c] > level) level = esc[c]
        const ci = c % n
        const cj = (c / n) | 0
        for (let k = 0; k < 8; k++) {
          const ni = ci + NB_DI[k]
          const nj = cj + NB_DJ[k]
          if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue
          const nn = nj * n + ni
          if (seen[nn] || sea[nn] || spare[nn] || esc[nn] - elev[nn] <= TOL) continue
          seen[nn] = 1
          scan[top++] = nn
        }
      }
      if (depth > O.pond + TOL) out.push({ cells, depth, level })
    }
    return out
  }

  /** The pond a seed sits in and the level its water stands at. Grows over the lowest frontier cell each time, raising `level` to whatever it has had to admit, and stops at the first cell under that level that already gets away lower -- the ground the water leaves over. `spill` is the cell that last raised the level, which is the pond's lowest rim point. Every cell it admits is pushed onto `touched`, which is how the drain knows afterwards which ground this pond was responsible for: the pond shrinks as its level falls, so the cells that fall dry on the way are in no later round's region and would otherwise each be re-seeded as a pond of its own. */
  function solvePond(seed, touched) {
    stamp++
    heap.n = 0
    heap.push(elev[seed], seed)
    visit[seed] = stamp
    let level = elev[seed]
    let floor = elev[seed]
    let floorCell = seed
    let spill = seed
    const region = []
    for (;;) {
      if (heap.n === 0) throw new Error(`drainBasins: the water at ${seed % n},${(seed / n) | 0} has nowhere to go`)
      const c = heap.pop()
      if (elev[c] < level - TOL && esc[c] < level - TOL) break
      if (elev[c] > level) {
        level = elev[c]
        spill = c
      }
      if (elev[c] < floor) {
        floor = elev[c]
        floorCell = c
      }
      region.push(c)
      touched.push(c)
      const ci = c % n
      const cj = (c / n) | 0
      for (let k = 0; k < 8; k++) {
        const ni = ci + NB_DI[k]
        const nj = cj + NB_DJ[k]
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue
        const nn = nj * n + ni
        if (visit[nn] === stamp) continue
        visit[nn] = stamp
        heap.push(elev[nn], nn)
      }
    }
    const wet = []
    for (const c of region) if (elev[c] < level - TOL) wet.push(c)
    return { level, floor, floorCell, spill, wet }
  }

  /** Raise the pond's wet cells to `stop` under its level, softly, and never to the level itself. */
  function fillPond(wet, level, stop) {
    const L = level - stop
    const w = O.soft
    for (const c of wet) {
      const a = elev[c]
      const m = Math.min((a + L + Math.sqrt((a - L) ** 2 + w * w)) / 2, level - 2 * TOL)
      if (m > a) elev[c] = m
    }
  }

  /**
   * Does the land hold this lake? A basin can be deep, wide and still be a shelf of water on a knife edge: high on a mountainside the jitter leaves pits whose rim stands a couple of metres proud of ground that falls away tens of metres just past it, and water in one reads from below as a plateau with no land under its far side. The walk goes `keepRim` steps out from the body and fails it on the first cell that stands `keepDrop` under the water. A cliff two texels past the shore trips it.
   */
  function held(cells, level) {
    const steps = Math.max(1, Math.round(O.keepRim / cell))
    const floor = level - O.keepDrop
    stamp++
    for (const c of cells) visit[c] = stamp
    let frontier = cells
    for (let s = 0; s < steps; s++) {
      const next = []
      for (const c of frontier) {
        const ci = c % n
        const cj = (c / n) | 0
        for (let k = 0; k < 8; k++) {
          const ni = ci + NB_DI[k]
          const nj = cj + NB_DJ[k]
          if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue
          const nn = nj * n + ni
          if (visit[nn] === stamp) continue
          visit[nn] = stamp
          if (elev[nn] <= floor) return false
          next.push(nn)
        }
      }
      if (!next.length) break
      frontier = next
    }
    return true
  }

  /**
   * The kept lakes as the field holds them NOW, read off the flood and nothing else: the level at each lake's deepest cell, the body walked out from it, `spare` and `surface` rebuilt from scratch. It runs once per sweep, so a lake is what the ground leaves it and never what was written down before.
   *
   * A lake with no water left is dropped (`lost`), two that became one body come back as one at one level (`joined`), an arm that stopped being part of it becomes ordinary ground the same sweep will fill, one deeper than `keepDepth` is returned to be filled again, and one the land does not hold is dropped for this sweep to fill (`perched`). Nothing here moves the field.
   */
  function refreshLakes(filled) {
    spare.fill(0)
    const again = []
    const out = []
    // A body the land does not hold stays marked while the rest are read, so a second lake's seed inside it is not walked again, and is unmarked at the end for the sweep to find and drain.
    const shelf = []
    for (const lake of lakes) {
      if (spare[lake.seed]) {
        joined++
        continue
      }
      const level = filled[lake.seed]
      if (level - elev[lake.seed] <= O.pond) {
        lost++
        continue
      }
      const cells = []
      let top = 0
      scan[top++] = lake.seed
      spare[lake.seed] = 1
      surface[lake.seed] = level
      let floor = elev[lake.seed]
      let floorCell = lake.seed
      while (top > 0) {
        const c = scan[--top]
        cells.push(c)
        if (elev[c] < floor) {
          floor = elev[c]
          floorCell = c
        }
        const ci = c % n
        const cj = (c / n) | 0
        for (let k = 0; k < 8; k++) {
          const ni = ci + NB_DI[k]
          const nj = cj + NB_DJ[k]
          if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue
          const nn = nj * n + ni
          if (spare[nn] || sea[nn] || filled[nn] !== level || elev[nn] > level) continue
          spare[nn] = 1
          surface[nn] = level
          scan[top++] = nn
        }
      }
      const depth = level - floor
      if (!held(cells, level)) {
        perched++
        for (const c of cells) shelf.push(c)
        continue
      }
      out.push({ seed: floorCell, level, depth, cells })
      if (depth > O.keepDepth + TOL) again.push({ cells, depth, level, keep: true })
    }
    for (const c of shelf) spare[c] = 0
    lakes.length = 0
    for (const l of out) lakes.push(l)
    return again
  }

  /** Drain the given basins, lowest spill first so a basin that spills into another meets it already settled and reads a true `esc` there. A basin with no `keep` flag is filled to under `pond`. */
  function drain(basins) {
    for (const b of basins.slice().sort((x, y) => x.level - y.level)) {
      const keep = !!b.keep
      const stop = keep ? O.keepDepth : O.pond
      // Seeded from the lowest cell of the basin upward: each pass settles the pond round the lowest cell not yet settled, so a basin of several lobes has every lobe settled in turn.
      const foot = Array.from(b.cells).sort((x, y) => elev[x] - elev[y])
      let solved = false
      for (const s of foot) {
        if (done[s]) continue
        solved = true
        ponds++
        let round = 0
        const touched = []
        for (;;) {
          const p = solvePond(s, touched)
          const deep = p.level - p.floor
          // Water standing at or under the waterline is the ocean's, and v2's ocean plane will draw it.
          if (p.level <= 0) {
            for (const c of touched) {
              done[c] = 1
              esc[c] = elev[c]
            }
            for (const c of p.wet) sea[c] = 1
            done[s] = 1
            drowned++
            if (b.keep) joined++
            break
          }
          // The pond has run into a kept lake: its rim point is water the drain has already settled, so there is nothing to fill -- whatever lies under that surface is the lake's bottom.
          if (spare[p.spill]) {
            const lvl = surface[p.spill]
            for (const c of touched) {
              done[c] = 1
              if (elev[c] < lvl - TOL) {
                spare[c] = 1
                surface[c] = lvl
                esc[c] = lvl
              } else esc[c] = elev[c]
            }
            done[s] = 1
            absorbed++
            if (b.keep) joined++
            break
          }
          if (deep <= stop + TOL || round >= O.rounds) {
            if (deep > stop + TOL) stuck++
            if (!keep && deep > drainedDeepest) drainedDeepest = deep
            // Everything the pond ever covered is settled, dry first, escaping at its own elevation. Then the cells still under water, whose escape is the surface if the basin is keeping it.
            for (const c of touched) {
              done[c] = 1
              esc[c] = elev[c]
            }
            for (const c of p.wet) {
              esc[c] = keep ? p.level : elev[c]
              if (keep) {
                spare[c] = 1
                surface[c] = p.level
              }
            }
            done[s] = 1
            if (keep && deep > O.pond) lakes.push({ seed: p.floorCell, level: p.level, depth: deep, cells: p.wet })
            break
          }
          fillPond(p.wet, p.level, stop)
          fills++
          round++
        }
        roundSum += round
        if (round > roundMax) roundMax = round
      }
      if (keep && !solved) lost++
    }
  }

  // The island's own basins, ranked on depth and nothing else: the `keep` deepest hold their water, every other one is emptied.
  const basins = findBasins()
  const byDepth = basins.slice().sort((a, b) => b.depth - a.depth)
  for (let k = 0; k < byDepth.length; k++) byDepth[k].keep = k < O.keep
  const keptBasins = Math.min(O.keep, basins.length)
  drain(basins)

  // Then what the re-read lakes hand back. Each sweep re-floods, re-reads the kept lakes off the new field, forgets which cells it had settled, and fills whatever now stands over `pond` -- none of which may keep its water. `left` is what the last sweep still found: nothing, unless the cap cut the sweeps short.
  let sweeps = 1
  let left = 0
  for (;;) {
    const again = priorityFlood(elev, n)
    const overDeep = refreshLakes(again.filled)
    for (let c = 0; c < size; c++) {
      if (again.filled[c] <= 0) sea[c] = 1
      esc[c] = sea[c] ? elev[c] : again.filled[c]
      done[c] = 0
    }
    const more = findBasins()
    left = more.reduce((d, b) => Math.max(d, b.depth), 0)
    const work = more.concat(overDeep)
    if (!work.length || sweeps >= O.sweeps) break
    sweeps++
    late += more.length
    drain(work)
  }

  let fillCells = 0
  let fillSum = 0
  let deepest = 0
  let lowered = 0
  for (let c = 0; c < size; c++) {
    const d = elev[c] - before[c]
    if (d > 0.01) {
      fillCells++
      fillSum += d
      if (d > deepest) deepest = d
    } else if (d < -1e-6) lowered++
  }

  return {
    lakes,
    spare,
    surface,
    stats: {
      basins: basins.length,
      kept: keptBasins,
      bodies: lakes.length,
      drained: basins.length - keptBasins,
      sweeps,
      late,
      left,
      lost,
      ponds,
      stuck,
      drowned,
      absorbed,
      perched,
      joined,
      fills,
      roundMean: ponds ? roundSum / ponds : 0,
      roundMax,
      drainedDeepest,
      keptKm2: (lakes.reduce((s, l) => s + l.cells.length, 0) * cellArea) / 1e6,
      keptDeepest: lakes.reduce((s, l) => Math.max(s, l.depth), 0),
      fillCells,
      fillKm2: (fillCells * cellArea) / 1e6,
      fillMean: fillCells ? fillSum / fillCells : 0,
      deepest,
      lowered,
      ms: Date.now() - t0,
    },
  }
}
