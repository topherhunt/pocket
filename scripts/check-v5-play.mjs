// The balance sim on v5 (design/pocket/systems/playtest-sim.md, v5 world): the journey sim played over the v5 room graph, content plan and room wild (src/pocket/sim/room-world.js), held to the pacing targets. Seeds 1-2 over 20 and 42 rooms, and the baked package public/world/latest.json (validated by src/world/format.js); a size the graph or content plan cannot produce is a FAILURE with its message, not a skip.

import { planGraph } from '../src/v4/graph.js'
import { ROOM5 } from '../src/v5/room-lab.js'
import { planContent } from '../src/v5/content.js'
import { journey } from '../src/pocket/sim/journey.js'
import { createRoomWorld, planShape, worldShape } from '../src/pocket/sim/room-world.js'
import { validateWorld } from '../src/world/format.js'
import { readFileSync } from 'node:fs'
import { loadMacroNode } from './lib/v4-macro.mjs'

const TARGET = { firstWin: 25, firstTown: 30, blackouts: 0.3, swim: [0.5, 0.75] }
const MINUTES = 1200
const STYLE = 'tamer'
const SEEDS = [1, 2], SIZES = [20, 42]

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const macro = await loadMacroNode()
const runs = []

const plans = []
for (const size of SIZES) for (const seed of SEEDS) {
  const tag = `${size} rooms, seed ${seed}`
  try {
    const graph = planGraph(macro, { seed, rooms: size, minExits: ROOM5.minExits, shares: ROOM5.shares })
    plans.push({ tag, seed, graph, content: planContent(graph, { seed }), shape: planShape(graph) })
  } catch (e) { plans.push({ tag, error: e.message }) }
}
const baked = JSON.parse(readFileSync(new URL('../public/world/latest.json', import.meta.url), 'utf8')).key
try {
  const w = validateWorld(JSON.parse(readFileSync(new URL(`../public/world/${baked}/world.json`, import.meta.url), 'utf8')), baked)
  plans.push({ tag: `baked package ${baked} (${w.graph.rooms.length} rooms, seed ${w.seed})`, seed: w.seed, graph: w.graph, content: w.content, shape: worldShape(w) })
} catch (e) { plans.push({ tag: `baked package ${baked}`, error: `world.json does not validate (rebake): ${e.message}` }) }

for (const { tag, seed, graph, content, shape, error } of plans) {
  console.log(tag)
  if (error) { check(false, `plan: ${error}`); continue }
  let world, rep
  try {
    world = createRoomWorld({ graph, content, seed, shape })
    rep = journey({ seed, minutes: Math.max(MINUTES, Math.round((MINUTES * graph.rooms.length) / SIZES[1])), style: STYLE, world, finale: true })
  } catch (e) { check(false, `journey: ${e.message}`); continue }
  runs.push({ tag, world, rep })
  const f = rep.firsts, blackouts = rep.fights.filter((x) => x.result === 'blackout').length
  const corrupt = content.rooms.filter((r) => r.corrupt).length
  console.log(`  ${world.rooms.length} rooms, ${corrupt} wholly corrupted, ${world.guardians.length} Guardians (${world.required.length} on clean biome doors), ${world.zones.length} zones, ${rep.fights.length} fights, stranded ${rep.stranded ?? 'no'}`)
  check(f.win !== undefined && f.win <= TARGET.firstWin, `first win by play-minute ${TARGET.firstWin} (minute ${f.win})`)
  check(f.town !== undefined && f.town <= TARGET.firstTown, `first town by play-minute ${TARGET.firstTown} (minute ${f.town})`)
  check(blackouts <= TARGET.blackouts, `blackouts per run at most ${TARGET.blackouts} (${blackouts})`)
  const open = world.required.filter((g) => f[`guardian:${g.id}`] === undefined)
  check(open.length === 0, `every biome-door Guardian between clean rooms beaten by the finale (${world.required.length - open.length} of ${world.required.length}${open.length ? `; open: ${open.map((g) => `${g.id}@L${g.level}`).join(' ')}` : ''})`)
  const corruptDoors = world.guardians.filter((g) => !world.required.includes(g))
  console.log(`  note: ${corruptDoors.filter((g) => f[`guardian:${g.id}`] !== undefined).length} of ${corruptDoors.length} Guardians on corrupted doors or inside corrupted rooms beaten (they wait for the finale's clearing)`)
  if (world.swimRoom === null) check(false, 'the plan has a swimquest room')
  else if (f.swim === undefined || f.mainline === undefined) check(false, `swim unlock reached and main line completed (swim ${f.swim}, main line ${f.mainline}, at play-minute ${rep.play})`)
  else {
    const share = f.swim / f.mainline
    check(share >= TARGET.swim[0] && share <= TARGET.swim[1], `swim unlock at ${TARGET.swim[0] * 100}-${TARGET.swim[1] * 100}% of the main line (minute ${f.swim} of ${f.mainline} = ${(share * 100).toFixed(0)}%)`)
  }
  console.log(`  levels at minute 60/120/240: ${[60, 120, 240].map((m) => (rep.curve.filter((c) => c.min <= m).at(-1) ?? { level: 0 }).level).join('/')}, vault at minute ${f.vault}, finale ${rep.finale ? `${rep.finale.guardians} Guardians, ${rep.finale.healed} healed` : 'not played'}`)
}

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1) }
console.log(`\nall ok (${runs.length} runs)`)
