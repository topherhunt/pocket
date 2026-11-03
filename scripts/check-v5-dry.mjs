// Every room of seed 1's plans keeps its walked ground and paths above the sea, ravines and slots included (00-requirements.md, World and rooms). check-v5-lab.mjs checks its gate rooms; this sweeps them all.
//
//   node scripts/check-v5-dry.mjs            # the 45- and 90-room plans
//   ROOMS=45 node scripts/check-v5-dry.mjs   # one plan
import { ROOM5 } from '../src/v5/room-lab.js'
import { terraRoom } from '../src/v5/terra.js'
import { verify } from '../src/v5/verify.js'
import { planGraph } from '../src/v4/graph.js'
import { loadMacroNode } from './lib/v4-macro.mjs'
import { underSea } from './lib/v5-dry.mjs'

const macro = await loadMacroNode()
let failed = 0
for (const rooms of (process.env.ROOMS ?? '45,90').split(',').map(Number)) {
  const graph = planGraph(macro, { seed: 1, rooms, minExits: ROOM5.minExits, shares: ROOM5.shares })
  for (const { id } of graph.rooms) {
    let f
    try { f = terraRoom(graph, macro, id).field } catch (e) { failed++; console.log(`  FAIL rooms=${rooms} room ${id} does not build: ${e.message}`); continue }
    const w = underSea(f, id, verify(f, f.fillGrid()))
    const ok = !w.walked && !w.route
    if (!ok) failed++
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} rooms=${rooms} room ${id} (${f.lab.biome}) stays above the sea: ${w.text}`)
  }
}
console.log(failed ? `\n${failed} FAILED` : '\nall ok')
process.exit(failed ? 1 : 0)
