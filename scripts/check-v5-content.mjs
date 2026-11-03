// The v5 content plan (design/pocket/systems/room-content.md "Content plan"): the opening, places, level bands and guardians that src/v5/content.js lays over the room graph, for several seeds.

import { planGraph, reachable } from '../src/v4/graph.js'
import { ROOM5 } from '../src/v5/room-lab.js'
import { planContent } from '../src/v5/content.js'
import { loadMacroNode } from './lib/v4-macro.mjs'

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }

const macro = await loadMacroNode()
const PEOPLE = ['leafkin', 'windsworn', 'mirefolk', 'bonewardens']

for (const seed of [1, 2, 3, 4]) {
  console.log(`seed ${seed}, 90 rooms`)
  const graph = planGraph(macro, { seed, rooms: 90, minExits: ROOM5.minExits, shares: ROOM5.shares })
  const before = JSON.stringify([graph.rooms, graph.edges, graph.locks, graph.caves])
  const plan = planContent(graph, { seed })
  const { rooms: R, edges: E } = graph
  check(JSON.stringify(plan) === JSON.stringify(planContent(graph, { seed })), 'deterministic: the same plan twice')
  check(JSON.stringify([graph.rooms, graph.edges, graph.locks, graph.caves]) === before, 'the graph is left untouched')
  check(plan.rooms.length === R.length && plan.rooms.every((r, i) => r.id === i && r.biome === R[i].biome && r.tier === R[i].tier && r.sphere === R[i].sphere), 'one entry per graph room, in order, with its biome, tier and sphere')

  const { wreckRoom, townRoom, edge } = plan.opening
  const wreck = plan.rooms[wreckRoom], town = plan.rooms[townRoom], door = E[edge]
  const kindsIn = (r) => r.places.map((p) => p.kind)
  check(wreck.biome === 'forest' && wreck.coast && wreck.shore === 'beach', `the wreck room ${wreckRoom} is a coastal forest room on a beach`)
  check(['wreck', 'survivor', 'hut'].every((k) => kindsIn(wreck).filter((x) => x === k).length === 1) && wreckRoom === graph.start, 'the wreck room holds the wreck, the survivor and the hut once each')
  check([door.a, door.b].sort().join() === [wreckRoom, townRoom].sort().join(), `the first town ${townRoom} is one hop from the wreck over edge ${edge}`)
  check(door.kind === 'path' && !door.oneWay && door.lock === null && !plan.guardians.some((g) => g.edge === edge) && !plan.locks.some((l) => l.edge === edge), 'the opening edge is a plain two-way path with no lock and no guardian')
  check(town.places.some((p) => p.kind === 'town' && p.first && p.people === 'human') && plan.rooms.filter((r) => r.places.some((p) => p.first)).length === 1 && town.safe, 'exactly one first town, human, in the town room, safe')
  check(wreck.level.hi <= 2 && town.level.hi <= 2 && wreck.level.lo === 1, 'the opening pair has wild levels 1-2')

  // Levels.
  check(plan.rooms.every((r) => Number.isInteger(r.level.lo) && Number.isInteger(r.level.hi) && r.level.lo >= 1 && r.level.lo <= r.level.hi), 'every room has an integer level band, 1 or more, lo at most hi')
  const band = { 1: [1, 12], 2: [13, 24], 3: [25, 36], 4: [37, 48] }
  check(plan.rooms.every((r) => r.level.hi <= band[r.tier][1]), 'no room tops its biome tier band (forest 12, swamp/canyon 24, jungle/desert 36, snow 48)')
  const mean = [1, 2, 3, 4].map((t) => { const l = plan.rooms.filter((r) => r.tier === t).map((r) => (r.level.lo + r.level.hi) / 2); return l.reduce((a, b) => a + b, 0) / l.length })
  check(mean.every((m, i) => i === 0 || m > mean[i - 1]), `mean level rises with biome tier: ${mean.map((m) => m.toFixed(1)).join(' < ')}`)
  const top = (t) => Math.max(...plan.rooms.filter((r) => r.tier === t).map((r) => r.level.hi))
  check(top(1) <= 12 && top(4) >= 37 && top(2) > top(1) && top(3) > top(2) && top(4) > top(3), `the highest room band climbs by tier: ${[1, 2, 3, 4].map(top).join(', ')}`)

  // Guardians.
  const ring = new Set([wreckRoom, townRoom])
  check(plan.guardians.length >= 5 && plan.guardians.every((g, i) => g.id === i), `${plan.guardians.length} guardians, ids in order`)
  check(plan.guardians.every((g) => [E[g.edge].a, E[g.edge].b].sort().join() === [g.room, g.beyond].sort().join() && !ring.has(g.room) && !ring.has(g.beyond) && E[g.edge].lock === null && !E[g.edge].oneWay), 'each guardian stands at an unlocked two-way door, its room and beyond the edge ends, clear of the opening pair')
  check(plan.guardians.every((g) => ['seasoned', 'formidable'].includes(g.tier) && g.biome === R[g.room].biome && g.level >= plan.rooms[g.room].level.hi + 2), 'each guardian is seasoned or formidable and at least 2 levels over its room\'s top')
  check(new Set(plan.guardians.map((g) => g.edge)).size === plan.guardians.length, 'at most one guardian per edge')
  const tierJumps = E.filter((e) => e.lock === null && !e.oneWay && R[e.a].tier !== R[e.b].tier && !ring.has(e.a) && !ring.has(e.b))
  const jumpGuarded = tierJumps.filter((e) => plan.guardians.some((g) => g.edge === e.id)).length
  check(jumpGuarded >= tierJumps.length * 0.5, `most unlocked biome-tier doors are guarded: ${jumpGuarded} of ${tierJumps.length}`)
  check(plan.guardians.every((g) => plan.rooms[g.beyond].tier > plan.rooms[g.room].tier), 'each guardian bars the way into a higher biome tier')

  // Locks.
  check(plan.locks.length === graph.locks.length + plan.guardians.length && plan.locks.every((l) => typeof l.kind === 'string') && plan.locks.filter((l) => l.kind === 'guardian').length === plan.guardians.length, 'locks are graph.locks plus one guardian lock each, all with a kind')

  // Solvability: everything opens, and each guardian's ground holds levels within 3 of it.
  const everything = reachable(R, E, graph.start)
  check(everything.size === R.length, 'every room is reachable once all keys and guardians are satisfied')
  const flood = (blocked, maxLevel) => {
    const gate = new Map(plan.guardians.map((g) => [g.edge, g.level]))
    const seen = new Set([graph.start])
    for (let changed = true; changed; ) {
      changed = false
      for (const e of E) {
        if (e.id === blocked || (e.lock !== null && !seen.has(graph.locks[e.lock].key)) || (gate.has(e.id) && gate.get(e.id) > maxLevel)) continue
        if (seen.has(e.a) && !seen.has(e.b)) { seen.add(e.b); changed = true } else if (seen.has(e.b) && !seen.has(e.a) && !e.oneWay) { seen.add(e.a); changed = true }
      }
    }
    return seen
  }
  check(flood(-1, Infinity).size === R.length, 'with locks opened by keys in reached rooms and every guardian beaten, all rooms are reached')
  const unsolved = plan.guardians.filter((g) => {
    const seen = flood(g.edge, g.level)
    return seen.has(g.room) ? Math.max(...[...seen].map((id) => plan.rooms[id].level.hi)) < g.level - 3 : true
  })
  check(!unsolved.length, `ground reachable without a guardian, past only weaker guardians, holds wild levels within 3 of it${unsolved.length ? ': ' + unsolved.map((g) => g.id).join(',') : ''}`)

  // Places.
  const all = plan.rooms.flatMap((r) => r.places.map((p) => [r, p]))
  const count = (k) => all.filter(([, p]) => p.kind === k).length
  const vault = all.filter(([, p]) => p.kind === 'vault')
  const snowTop = Math.max(...plan.rooms.filter((r) => r.biome === 'snow').map((r) => r.level.hi))
  check(vault.length === 1 && vault[0][0].biome === 'snow' && vault[0][0].level.hi === snowTop, `the vault sits in a snow room at the highest snow level (${snowTop})`)
  check(PEOPLE.every((p) => all.filter(([, x]) => x.kind === 'settlement' && x.people === p).length === 1) && count('settlement') === 4, 'one settlement for each of leafkin, windsworn, mirefolk and bonewardens')
  check(all.filter(([r, p]) => p.kind === 'settlement').every(([r, p]) => r.biome === { leafkin: 'forest', windsworn: 'canyon', mirefolk: 'swamp', bonewardens: 'snow' }[p.people]), 'each settlement lies in its people\'s biome')
  check(count('ruin') === 1 && all.filter(([, p]) => p.kind === 'ruin').every(([r]) => r.biome === 'jungle'), 'one Builder ruin, in the jungle')
  check(all.filter(([, p]) => p.kind === 'town').every(([, p]) => p.people === 'human') && count('town') >= 6, `${count('town')} human towns`)
  check(plan.rooms.every((r) => r.safe === r.places.some((p) => p.kind === 'town' || p.kind === 'settlement')), 'safe is true exactly for rooms holding a town or a settlement')
  check(all.every(([r, p]) => ['wreck', 'survivor', 'hut', 'town', 'settlement', 'ruin', 'hermitage', 'labyrinth', 'cave', 'vault'].includes(p.kind)) && count('wreck') === 1 && count('survivor') === 1 && count('hut') === 1, 'only known place kinds, and the opening places once')
  check(graph.caves.every((c) => c.mouths.every((m) => all.some(([r, p]) => p.kind === 'cave' && p.cave === c.id && r.id === m))) && count('cave') === graph.caves.reduce((a, c) => a + c.mouths.length, 0), 'every cave mouth in the graph is a cave place in its room')
  const rem = all.filter(([, p]) => p.rememberers), speaker = all.filter(([, p]) => p.speaks === 'rememberers')
  check(rem.length === 1 && rem[0][1].kind === 'cave' && speaker.length === 1 && speaker[0][1].kind === 'hermitage', 'one cave mouth leads to the Rememberers, and one hermit speaks their tongue')
  const hops = (() => { const d = new Map([[rem[0][0].id, 0]]); const q = [rem[0][0].id]; for (let i = 0; i < q.length; i++) for (const e of E) { const o = e.a === q[i] ? e.b : e.b === q[i] ? e.a : null; if (o !== null && !d.has(o)) { d.set(o, d.get(q[i]) + 1); q.push(o) } } return d.get(speaker[0][0].id) })()
  check(hops >= 2 && hops <= 4, `the Rememberer hermit is ${hops} hops from the cave`)
  check(all.filter(([, p]) => p.kind === 'labyrinth').length === graph.rooms.filter((r) => r.place && r.place.kind === 'labyrinth').length && count('labyrinth') > 0, 'the graph\'s labyrinths are kept')
  check(plan.rooms.filter((r) => r.shore !== null).every((r) => r.coast && ['beach', 'rocky'].includes(r.shore)) && plan.rooms.filter((r) => r.coast).every((r) => r.shore), 'shore is set exactly on coast rooms')
  const kinds = {}
  for (const [, p] of all) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1
  console.log(`  places ${JSON.stringify(kinds)}; guardians ${plan.guardians.map((g) => `${g.level}${g.tier[0]}`).join(' ')}; opening ${JSON.stringify(plan.opening)}`)
}

console.log(failed ? `\n${failed} FAILED` : '\nall ok')
process.exit(failed ? 1 : 0)
