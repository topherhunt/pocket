// v4 rooms (bible §8) on a sample covering landmarks, caves, rivers and both ends of a drop: deterministic, at most 30 path nodes, a corridor's feature, treasures and lair, every node but a waypoint joined on foot, no walking out of the room except down an exit channel, every band edge a sheer step, a room mostly open but broken up, and a finite mesh.

import { loadMacroNode } from './lib/v4-macro.mjs'
import { planGraph } from '../src/v4/graph.js'
import { planRoom, ROOM, LO } from '../src/v4/room.js'
import { meshRoom } from '../src/v4/room-mesh.js'
import { segDist } from '../src/v4/fields.js'

const macro = await loadMacroNode()
let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }

const graph = planGraph(macro, { seed: 2, rooms: 90 })
const pick = new Set([graph.start, 5, 17, 40])
const first = (f) => { const r = graph.rooms.find((r) => !pick.has(r.id) && f(r)); if (!r) throw new Error('no room for the sample'); pick.add(r.id) }
first((r) => r.place?.kind === 'vault')
first((r) => r.place?.first)
first((r) => r.cave != null)
first((r) => graph.edges.some((e) => e.kind === 'drop' && (e.a === r.id || e.b === r.id)))
first((r) => r.biome === 'snow')
first((r) => r.biome === 'desert')

for (const id of pick) {
  const p = planRoom(graph, macro, id)
  const r = graph.rooms[id]
  const { w, h, V, F, Hh, Hl, sd, walk, loKind } = p
  const N = w * h
  console.log(`room ${id}: ${r.biome} ${r.place?.kind ?? '-'}${r.cave != null ? ' cave' : ''}, ${p.params.floorHa.toFixed(1)} ha, exits ${p.exits.map((e) => `${e.kind}/${e.dir}`).join(' ')}, barriers ${p.strokes.map((s) => s.kind).join(' ') || '-'}, ${p.blobs.length} blobs, ${p.ms.toFixed(0)} ms`)

  check(p.nodes.length <= ROOM.maxNodes, `${p.nodes.length} path nodes (<= ${ROOM.maxNodes})`)
  if (!r.place) check(p.feature && p.treasures.length >= 2 && p.lair, `corridor has a feature (${p.feature?.kind}), ${p.treasures.length} treasures and a lair`)

  const q = [p.nodes[0].k], seen = new Uint8Array(N)
  seen[q[0]] = 1
  while (q.length) {
    const k = q.pop(), x = k % w, z = (k / w) | 0
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = x + dx, b = z + dz, n = b * w + a
      if (a >= 0 && b >= 0 && a < w && b < h && walk[n] === walk[k] && !seen[n]) { seen[n] = 1; q.push(n) }
    }
  }
  const cut = p.nodes.filter((n) => n.kind !== 'way' && !seen[n.k])
  check(cut.length === 0, `exits, landmark, cave, feature and hidden spots joined on foot (${p.nodes.filter((n) => n.kind !== 'way').length} nodes; cut: ${cut.map((n) => n.kind).join(',') || 'none'})`)

  let leak = 0
  for (let k = 0; k < N; k++) {
    if (!walk[k] || sd[k] >= -10) continue
    const x = p.x0 + (k % w) * p.g, z = p.z0 + ((k / w) | 0) * p.g
    if (!p.exits.some((e) => segDist(x, z, e.door[0], e.door[1], e.out[0], e.out[1]) < 12)) leak++
  }
  check(leak === 0, `no walkable ground outside the room but exit channels (${leak} nodes)`)

  let short = 0, edges = 0
  const band = (v) => (v < 0.5 ? 0 : v > 1.5 ? 2 : 1)
  for (let k = 0; k < N; k++) {
    if (sd[k] <= 0 || band(V[k]) !== 1) continue
    for (const n of [k + 1, k + w]) {
      if (n >= N || sd[n] <= 0) continue
      const b = band(V[n])
      if (b === 1) continue
      edges++
      if (b === 2 ? Hh[n] - F[k] < ROOM.minStep - 0.01 : F[k] - Hl[n] < (loKind[n] === LO.river || loKind[n] === LO.water ? ROOM.minBank : ROOM.minStep) - 0.01) short++
    }
  }
  check(short === 0, `floor meets wall or drop with a sheer step of ${ROOM.minStep} m or more, river beds ${ROOM.minBank} m (${short} of ${edges} short)`)

  let inside = 0, open = 0
  for (let k = 0; k < N; k++) if (sd[k] > 0) { inside++; if (walk[k]) open++ }
  if (r.place?.kind !== 'labyrinth') check(open / inside >= 0.55 && open / inside <= 0.9, `standable ground is ${(100 * open / inside).toFixed(0)}% of the inside (55-90%)`)
}

const again = planRoom(graph, macro, 17), once = planRoom(graph, macro, 17)
check(['V', 'F', 'walk', 'trees'].every((f) => again[f].every((v, i) => v === once[f][i])) && JSON.stringify(again.nodes) === JSON.stringify(once.nodes), 'same seed, same room')

for (const id of [graph.start, 40]) {
  const m = meshRoom(planRoom(graph, macro, id))
  let bad = 0, tris = 0
  for (const L of Object.values(m)) { tris += L.index.length / 3; for (const v of L.position) if (!Number.isFinite(v)) bad++ }
  check(bad === 0 && tris > 1000, `room ${id} meshes finite (${(tris / 1e3).toFixed(0)}k triangles)`)
}

if (failed) { console.log(`${failed} FAILED`); process.exit(1) }
console.log('check-v4-rooms: all ok')
