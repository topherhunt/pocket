// The v4 room graph (bible §8) on the baked island: deterministic, one connected world, every room reachable once its keys are found and none a trap, every key reachable before its lock, landmarks two hops apart, each lock opening onto ground above the level it is reached at.

import { loadMacroNode } from './lib/v4-macro.mjs'
import { planGraph, reachable } from '../src/v4/graph.js'

const macro = await loadMacroNode()
let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }

for (const [seed, rooms] of [[1, 60], [2, 90], [3, 120]]) {
  const t0 = performance.now()
  const g = planGraph(macro, { seed, rooms })
  const ms = performance.now() - t0
  console.log(`seed ${seed}, ${rooms} rooms: ${g.edges.length} edges, ${g.locks.length} locks, ${g.caves.length} caves, ${ms.toFixed(0)} ms`)
  const again = planGraph(macro, { seed, rooms })
  check(JSON.stringify(again.rooms) === JSON.stringify(g.rooms) && JSON.stringify(again.edges) === JSON.stringify(g.edges), 'same seed, same graph')
  check(g.rooms.length === rooms, `${g.rooms.length} rooms`)

  const all = reachable(g.rooms, g.edges, g.start)
  check(all.size === rooms, `every room reachable from the wreck with every lock open (${all.size})`)
  const traps = g.rooms.filter((r) => !reachable(g.rooms, g.edges, r.id).has(g.start))
  check(traps.length === 0, `no room is a trap: each walks back to the wreck (${traps.map((r) => r.id).join(',') || 'none'})`)

  const open = new Set()
  let ok = true
  for (const lock of [...g.locks].sort((a, b) => a.order - b.order)) {
    const reach = reachable(g.rooms, g.edges, g.start, (l) => open.has(l))
    if (!reach.has(lock.key)) ok = false
    open.add(lock.id)
  }
  check(ok, 'every key lies in ground reachable before its lock opens')
  check(g.locks.every((l) => l.kind && l.what), 'every lock has a kind and a key')
  const kinds = [...g.locks].sort((a, b) => a.order - b.order).filter((l) => l.opens > 0).map((l) => l.kind)
  check(kinds.every((k, i) => i === 0 || k !== kinds[i - 1]), `no lock into new ground the same kind as the one before (${kinds.join(' ')})`)

  const adj = g.rooms.map(() => [])
  for (const e of g.edges) { adj[e.a].push(e.b); adj[e.b].push(e.a) }
  const landmarks = g.rooms.filter((r) => r.place)
  const close = landmarks.filter((r) => adj[r.id].some((n) => g.rooms[n].place))
  check(close.length === 0, `no two landmarks adjacent (${landmarks.length} landmarks)`)
  check(g.rooms[g.start].place?.kind === 'wreck' && g.rooms.some((r) => r.place?.first), 'the wreck and the first village are placed')
  check(g.rooms.some((r) => r.place?.kind === 'vault'), 'the vault is placed')

  let ahead = true
  for (const lock of g.locks) {
    const e = g.edges[lock.edge]
    const [inside, beyond] = g.rooms[e.a].sphere <= g.rooms[e.b].sphere ? [e.a, e.b] : [e.b, e.a]
    if (g.rooms[beyond].sphere > g.rooms[inside].sphere) {
      const before = g.rooms.filter((r) => r.sphere < g.rooms[beyond].sphere).map((r) => r.level).sort((a, b) => a - b)
      if (g.rooms[beyond].level <= before[before.length >> 1]) ahead = false
    }
  }
  check(ahead, 'every lock opens onto rooms above the median level of the ground before it')
  const areas = g.rooms.map((r) => r.area / 1e4).sort((a, b) => a - b)
  console.log(`    room area ha: min ${areas[0].toFixed(1)}, median ${areas[areas.length >> 1].toFixed(1)}, max ${areas.at(-1).toFixed(1)}; levels ${Math.min(...g.rooms.map((r) => r.level))}-${Math.max(...g.rooms.map((r) => r.level))}`)
}

if (failed) { console.log(`${failed} FAILED`); process.exit(1) }
console.log('check-v4-graph: all ok')
