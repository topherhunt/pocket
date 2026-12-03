// The v5 landform lab (bible §9 build steps 1-4): deterministic, a finite mesh wound to face the air, the walk reaching exactly what the graph says with no step in a forbidden band and no stray off the floor, at least 80% of the patch walkable and all of that floor reached, ravines deep, no rock floating free, the cave's back wall dark, and real air under the bridge. Then the same walk over the patch restyled per biome and over rooms fitted to the macro terrain, steep and flat (build step 3), and the island's seams: most exits meet the room beyond's door, and a matched doorway stands open at the cell line (build step 4).

import { LAB } from '../src/v5/lab-graph.js'
import { sculpt, KIND, MOVE, dist2 } from '../src/v5/sculpt.js'
import { meshField, gridAt } from '../src/v5/mesh.js'
import { verify } from '../src/v5/verify.js'
import { ROOM5, islandLabel } from '../src/v5/room-lab.js'
import { terraRoom, CROSS_LEAST, shoreAt, TERRA } from '../src/v5/terra.js'
import { styleOf } from '../src/v5/style.js'
import { topSurface } from '../src/v5/island.js'
import { planGraph } from '../src/v4/graph.js'
import { loadMacroNode } from './lib/v4-macro.mjs'
import { underSea } from './lib/v5-dry.mjs'

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }

const field = sculpt(LAB), grid = field.fillGrid(), mesh = meshField(field, grid)
const again = sculpt(LAB), grid2 = again.fillGrid(), mesh2 = meshField(again, grid2)
check(grid.every((v, i) => v === grid2[i]) && mesh.position.length === mesh2.position.length && mesh.position.every((v, i) => v === mesh2.position[i]), 'deterministic: the same lattice and mesh twice')
check(mesh.position.every(Number.isFinite) && mesh.color.every(Number.isFinite) && mesh.index.length > 0, `finite mesh, ${(mesh.index.length / 3000).toFixed(0)}k tris`)

// Winding: a step off each face along its normal lands in air, a step back in rock. Probed in the lattice the mesh was built from, since the field holds sub-metre joints and strata the 1 m mesh cannot.
const lattice = (x, y, z) => gridAt(field, grid, x, y, z)
let facing = 0, inverted = 0, sampled = 0
for (let t = 0; t < mesh.index.length; t += 3 * 97) {
  const [a, b, c] = [mesh.index[t] * 3, mesh.index[t + 1] * 3, mesh.index[t + 2] * 3], P = mesh.position
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
  const l = Math.hypot(nx, ny, nz)
  if (l < 1e-6) continue
  nx /= l; ny /= l; nz /= l
  const cx = (P[a] + P[b] + P[c]) / 3, cy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, cz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3
  sampled++
  const out = lattice(cx + nx * 0.4, cy + ny * 0.4, cz + nz * 0.4) < 0, inn = lattice(cx - nx * 0.4, cy - ny * 0.4, cz - nz * 0.4) >= 0
  if (out && inn) facing++
  if (!out && !inn) inverted++
}
check(facing / sampled > 0.95 && inverted / sampled < 0.01, `faces wound toward the air: ${((facing / sampled) * 100).toFixed(1)}% of ${sampled} sampled, ${inverted} inverted`)

const gate = verify(field, grid)
check(gate.mismatches.length === 0, `every node reaches exactly its graph closure${gate.mismatches.length ? ': ' + gate.mismatches.slice(0, 8).join('; ') : ''}`)
check(gate.forbidden.length === 0, `no step in a forbidden band beside walkable ground (${gate.forbidden.length}${gate.forbidden.length ? ', first ' + JSON.stringify(gate.forbidden.slice(0, 4)) : ''})`)
check(gate.leaks.length === 0, `no walkable ground off the intended floor (${gate.leaks.length}${gate.leaks.length ? ', first ' + JSON.stringify(gate.leaks.slice(0, 4)) : ''})`)

// The patch's 4 m border wall stands in for its neighbours, so the share is of the inside.
let inside = 0, open = 0
for (let k = 0; k < field.N; k++) {
  const i = k % field.n, j = (k / field.n) | 0
  if (i < 4 || j < 4 || i > field.n - 5 || j > field.n - 5) continue
  inside++
  if (field.kind[k] === KIND.FLOOR) open++
}
check(open / inside >= 0.8, `at least 80% of the patch is floor: ${((open / inside) * 100).toFixed(1)}%`)
check(gate.stranded.length <= gate.floor * 0.003, `the walk reaches all the floor: ${gate.stranded.length} of ${gate.floor} px stranded${gate.stranded.length ? ', first ' + JSON.stringify(gate.stranded.slice(0, 4).map(([x, y, z]) => [x, +y.toFixed(1), z])) : ''}`)

// The topmost surface over a column.
const { n, ny, yMin } = field
const topOf = (k) => { for (let y = ny - 2; y >= 0; y--) if (grid[k * ny + y] >= 0 && grid[k * ny + y + 1] < 0) return yMin + y; return -Infinity }
let ravine = 0, shallow = 0
for (let k = 0; k < field.N; k++) {
  if (field.kind[k] !== KIND.RAVINE || field.deckY[k] === field.deckY[k]) continue
  ravine++
  if (topOf(k) > field.F[k] - 15) shallow++
}
check(ravine > 500 && shallow === 0, `ravine floors at least 15 m under their rims (${ravine} px, ${shallow} shallow)`)

// Floating rock: solid lattice cells the bottom layer cannot reach through solid neighbours (6-connected, as the mesh joins them).
{
  const solid = (c) => grid[c] >= 0, seen = new Uint8Array(grid.length), stack = []
  for (let k = 0; k < field.N; k++) if (solid(k * ny)) { seen[k * ny] = 1; stack.push(k * ny) }
  while (stack.length) {
    const c = stack.pop(), y = c % ny, k = (c - y) / ny, i = k % n
    for (const d of [y > 0 ? -1 : 0, y < ny - 1 ? 1 : 0, i > 0 ? -ny : 0, i < n - 1 ? ny : 0, k >= n ? -n * ny : 0, k < field.N - n ? n * ny : 0]) {
      if (d && !seen[c + d] && solid(c + d)) { seen[c + d] = 1; stack.push(c + d) }
    }
  }
  const loose = []
  for (let c = 0; c < grid.length; c++) if (solid(c) && !seen[c]) loose.push(c)
  const where = loose.slice(0, 4).map((c) => { const y = c % ny, k = (c - y) / ny; return [k % n, yMin + y, (k / n) | 0] })
  check(loose.length === 0, `no rock floating free: ${loose.length} loose cells${loose.length ? ', first ' + JSON.stringify(where) : ''}`)
}

const cave = field.cave
let back = 0, bright = 0
for (let v = 0; v < mesh.position.length / 3; v++) {
  const x = mesh.position[v * 3], y = mesh.position[v * 3 + 1], z = mesh.position[v * 3 + 2]
  const rx = x - cave.x, rz = z - cave.z, a = rx * cave.dx + rz * cave.dz, e = Math.abs(rx * cave.dz - rz * cave.dx)
  if (a < cave.len - 1.5 || a > cave.len + 0.5 || e > cave.half || y < cave.y + 0.5 || y > cave.y + 3) continue
  back++
  if (mesh.color[v * 3] + mesh.color[v * 3 + 1] + mesh.color[v * 3 + 2] > 0.06) bright++
}
check(back > 4 && bright === 0, `the cave's back wall shades to black (${back} vertices, ${bright} lit)`)

for (const dk of field.decks) {
  const [x, z, y] = field.deckPoint(dk, 0.5), k = Math.round(z) * n + Math.round(x)
  let below = -Infinity
  for (let h = Math.floor(y - 2.5 - yMin); h >= 0; h--) if (grid[k * ny + h] >= 0) { below = yMin + h; break }
  const s = gate.spans, onDeck = [...s.top.subarray(s.start[k], s.start[k + 1])].some((h) => Math.abs(h - y) < 0.3)
  check(onDeck && y - below >= 10, `bridge ${dk.e.a}-${dk.e.b}: standable deck with ${(y - below).toFixed(1)} m of air under its middle`)
}

// The walk alone, as above, for another patch.
function walkGate(name, f) {
  const grid = f.fillGrid(), g = verify(f, grid), bad = []
  if (g.mismatches.length) bad.push(`${g.mismatches.length} mismatches, first ${g.mismatches.slice(0, 3).join('; ')}`)
  if (g.forbidden.length) bad.push(`${g.forbidden.length} forbidden steps, first ${JSON.stringify(g.forbidden.slice(0, 2))}`)
  if (g.leaks.length) bad.push(`${g.leaks.length} leaks`)
  if (g.stranded.length > g.floor * 0.003) bad.push(`${g.stranded.length} of ${g.floor} px stranded`)
  check(!bad.length, `${name}: walks as its graph says${bad.length ? ' -- ' + bad.join(', ') : ''}`)
  return grid
}
for (const biome of ['jungle', 'canyon', 'snow']) walkGate(`the patch restyled ${biome}`, sculpt({ ...LAB, biome }))

const macro = await loadMacroNode(), graph = planGraph(macro, { seed: 1, rooms: 42, minExits: ROOM5.minExits, shares: ROOM5.shares })
const many = graph.rooms.filter((r) => r.exits.length >= 3).length
check(many >= graph.rooms.length * 0.9, `most rooms have at least 3 exits: ${many} of ${graph.rooms.length}`)
// Rooms on one sheet (09-terrain-v5.md "One sheet"): seed 1's 42-room graph: the steepest forest (11), snow (18) and canyon (6), the flat swamp (34) and forest (30), the jungle settlement room 15, the wreck room 5, and the rocky-coast desert room 21.
const built = new Map(), room = (id) => { if (!built.has(id)) built.set(id, terraRoom(graph, macro, id).field); return built.get(id) }
const kinds = new Set(), LEDGE_LEAST = { swamp: 0.3, desert: 0.3 } // the least ledge per metre of path, 0.5 elsewhere
let dropRooms = 0, ropeRooms = 0
for (const id of [11, 18, 6, 34, 30, 21, 5, 15]) {
  const f = room(id), { lab, terra } = f, grid = walkGate(`room ${id} (${lab.biome})`, f), top = topSurface(f, grid), sp = verify(f, grid).spans
  terra.borders.forEach((b) => kinds.add(b))
  check(!lab.room.lost.length && terra.traps === 0, `room ${id} has an exit beside every door and no ground walked into but not out of (${lab.room.lost.length} lost, ${terra.traps} trapped spans)`)
  // One sheet, and no pocket of floor walled off by cliffs all round (a canyon's may be).
  const big = terra.pieces.filter((c) => c >= 200).length, pockets = terra.pieces.filter((c) => c >= 40 && c < 200).length
  check(big === 1 && (lab.biome === 'canyon' || !pockets), `room ${id}'s floor is one walkable sheet: ${big} of ${terra.pieces.length} pieces of 200 m2 or more, ${pockets} wrapped pockets of 40 m2 or more`)
  const hops = lab.edges.filter((e) => e.kind === 'rope' || e.kind === 'ladder').length
  // A crossover: a deck standing at least MOVE.death over walkable ground under its middle, its ends on cliffs that run on 8 m both ways along the low path (no bridge over a pit in a flat sheet).
  const over = f.decks.filter((dk, d) => {
    const [x, z, y] = f.deckPoint(dk, 0.5), k = Math.round(z) * f.n + Math.round(x), tops = [...sp.top.subarray(sp.start[k], sp.start[k + 1])]
    const e = lab.edges[terra.crossings[d].under], A = lab.nodes.find((q) => q.id === e.a).at, B = lab.nodes.find((q) => q.id === e.b).at, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]
    const t = [(dk.P1[0] - dk.P0[0]) / dk.len, (dk.P1[1] - dk.P0[1]) / dk.len], at = (px, pz) => top[Math.round(pz) * f.n + Math.round(px)]
    const walled = [-8, 8].every((s) => [-1, 1].every((sg) => at(x + sg * t[0] * dk.len / 2 + u[0] * s, z + sg * t[1] * dk.len / 2 + u[1] * s) - at(x + u[0] * s, z + u[1] * s) >= MOVE.ledge))
    return walled && tops.some((h) => Math.abs(h - y) < 0.3) && tops.some((h) => y - h >= MOVE.death)
  }).length
  check(over >= CROSS_LEAST[lab.biome] && over <= 4, `room ${id} (${lab.biome}) has ${CROSS_LEAST[lab.biome]} to 4 crossovers: ${over} of ${f.decks.length} decks over a lower path`)
  check(hops + (terra.drops > 0) >= 1, `room ${id} has a ladder, rope or harmless drop: ${hops} ladders and ropes, ${terra.drops} m of 1.8-3 m drop`)
  if (lab.edges.some((e) => e.kind === 'drop') || terra.drops > 0) dropRooms++
  if (lab.edges.some((e) => e.kind === 'rope')) ropeRooms++
  const least = styleOf(lab.biome).barriers
  check(terra.barriers >= least && terra.barriers <= 3, `room ${id} holds ${least} to 3 barrier cliffs, rubble with nothing walkable on top: ${terra.barriers}`)
  const crooked = terra.crossings.flatMap((c) => [c.over, c.under].filter((i) => !honest(lab, i, c.at)).map((i) => `${lab.edges[i].a}-${lab.edges[i].b}`))
  check(!crooked.length, `room ${id}'s crossed paths loop back or run on past the crossing${crooked.length ? ': not ' + crooked.join(', ') : ''}`)
  check(terra.faces.walled >= 0.7 * terra.faces.count, `room ${id} walls most gaps between its paths: ${terra.faces.walled} of ${terra.faces.count}`)
  const glades = lab.nodes.filter((d) => d.kind !== 'exit'), gap = glades.map((d) => Math.min(...glades.filter((o) => o !== d).map((o) => Math.hypot(o.at[0] - d.at[0], o.at[1] - d.at[1]))))
  const mean = gap.reduce((a, b) => a + b) / gap.length, cv = Math.sqrt(gap.reduce((a, b) => a + (b - mean) ** 2, 0) / gap.length) / mean
  check(cv <= 0.3, `room ${id}'s glades spread evenly: nearest-neighbour spacing ${mean.toFixed(0)} m, varying ${(cv * 100).toFixed(0)}%`)
  const bends = f.links.filter((L) => !L.gap).map((L) => { const p = f.route(L); let s = 0; for (let t = 1; t < p.length; t++) s += Math.hypot(p[t][0] - p[t - 1][0], p[t][2] - p[t - 1][2]); return s / Math.hypot(p.at(-1)[0] - p[0][0], p.at(-1)[2] - p[0][2]) })
  const bend = bends.reduce((a, b) => a + b) / bends.length
  check(bend >= 1.05, `room ${id}'s paths meander: ${bend.toFixed(3)} times as long as straight, on average`)
  // Thicket is two bushes (about 5 m) thick, now and then three: few of its pixels lie over 3.6 m from its edge. A massif's footprint (peaks.js) is not the room's space to fill (00-requirements.md C52).
  const edge = Float32Array.from(dist2(Array.from(f.kind, (k) => (k === KIND.THICKET ? 0 : 1)), f.n), Math.sqrt)
  let own = 0, open = 0, thick = 0, deep = 0
  for (let k = 0; k < f.N; k++) if (terra.label[k] === id && !(terra.rock[k] > 0)) { own++; if (f.kind[k] === KIND.FLOOR) open++; else if (f.kind[k] === KIND.THICKET) { thick++; if (edge[k] > 3.6) deep++ } }
  check(open >= 0.7 * own, `room ${id}'s floor fills its space: ${((100 * open) / own).toFixed(0)}% of its ground`)
  check(deep <= 0.05 * thick, `room ${id}'s thicket stays two bushes thick: ${deep} of ${thick} px deeper than 3.6 m`)
  const cl = cliffs(f, id, top), pc = (A) => A.map((v) => Math.round((100 * v) / A.reduce((x, y) => x + y)))
  const hp = pc(cl.heights), sl = floorSlope(f, id)
  check(hp[1] <= 5, `room ${id}'s ledges skip 3-4 m: ${hp.join('/')}% of ${cl.heights.reduce((x, y) => x + y)} m of ledge foot 1.8-3, 3-4 and 4 m or more high`)
  check(sl.steep <= 0.25, `room ${id}'s floor slopes 20 degrees or less on 75% of it: ${(100 * sl.steep).toFixed(0)}% steeper, median ${sl.p50.toFixed(0)} degrees`)
  const path = f.links.filter((L) => !L.gap).reduce((a, L) => { const p = f.route(L); let s = 0; for (let t = 1; t < p.length; t++) s += Math.hypot(p[t][0] - p[t - 1][0], p[t][2] - p[t - 1][2]); return a + s }, 0)
  check(cl.ledge >= (LEDGE_LEAST[lab.biome] ?? 0.5) * path, `room ${id} has unclimbable ledges ${(LEDGE_LEAST[lab.biome] ?? 0.5) * 100}% or more of its path length: ${cl.ledge} m of ledge, ${path.toFixed(0)} m of path`)
  const w = styleOf(lab.biome).cliffs, want = pc([w.back, w.sheer, w.over]), lp = pc(cl.lean)
  if (!lp.every((p, q) => Math.abs(p - want[q]) <= 15)) console.log(`  warn room ${id}'s cliffs lean back, stand sheer and overhang as ${lab.biome} weighs them: ${lp.join('/')}% against ${want.join('/')}% (a target, not a gate)`)
  const shut = lab.nodes.filter((d) => d.kind === 'exit' && !(Math.abs(top[d.door.at[1] * f.n + d.door.at[0]] - d.door.y) < 1.5))
  check(!shut.length, `room ${id}'s doorways stand open at the cell line${shut.length ? ': not to ' + shut.map((d) => d.to).join(', ') : ''}`)
  const plugged = doorsUnreached(f, id)
  check(!plugged.length, `room ${id}'s floor walks from each exit to within 2 m of its door point${plugged.length ? ': not to ' + plugged.join(', ') : ''}`)
  if (id === 21) check(f.kind.some((k) => k === KIND.WATER), `room 21 meets the sea: ${f.kind.filter((k) => k === KIND.WATER).length} px of water`)
  const sea = underSea(f, id, verify(f, grid))
  check(!sea.walked && !sea.route, `room ${id} stays above the sea: ${sea.text}`)
}
{ // The 45-room plan's coastal forest 5 crossed a sunk ravine under the sea; scripts/check-v5-dry.mjs sweeps every room.
  const g45 = planGraph(macro, { seed: 1, rooms: 45, minExits: ROOM5.minExits, shares: ROOM5.shares }), f = terraRoom(g45, macro, 5).field, w = underSea(f, 5, verify(f, f.fillGrid()))
  check(!w.walked && !w.route, `rooms=45 room 5 (${f.lab.biome}) stays above the sea: ${w.text}`)
}
check(kinds.size >= 4 && kinds.has('step'), `borders vary, with a step cliff between a higher and a lower room: ${[...kinds].join(', ')}`)
check(dropRooms >= ropeRooms, `rooms take a 1.8-3 m drop for their one-way hop at least as often as a rope: ${dropRooms} drops, ${ropeRooms} ropes in 7 rooms`)
// Shores and places (09-terrain-v5.md "One sheet", Coast and Places).
{ // The share of coast rocky: island points every 4 m with sea 4 m off, each under its own room's dials (no border blend), so a share of points, not of metres.
  const L = islandLabel(graph, macro), s = ROOM5.scale, g0 = macro.origin * s, g1 = g0 + (macro.n - 1) * macro.cell * s
  let pts = 0, rock = 0
  for (let gz = g0; gz < g1; gz += 4) for (let gx = g0; gx < g1; gx += 4) {
    const l = L(gx / s, gz / s)
    if (l < 0 || ![[4, 0], [-4, 0], [0, 4], [0, -4]].some(([a, b]) => L((gx + a) / s, (gz + b) / s) < 0)) continue
    const sh = styleOf(graph.rooms[l].biome).shore
    pts++; rock += shoreAt(gx, gz, l === graph.start ? { ...sh, rocky: 0 } : sh).w > 0.5
  }
  check(rock >= 0.4 * pts && rock <= 0.6 * pts, `the coast is about half beach, half rocky: ${((100 * rock) / pts).toFixed(0)}% rocky of ${pts} coast points`)
}
for (const id of [graph.start, 21, 30]) { // A rocky shore's lip stands a droppable 1.8-3 m over the sea, never 0.8-1.8 or 3-4 (R9); the share allows the lip's ends, where it eases into beach. Lip: the room's floor 0-2 m in from the waterline where the coast is rocky.
  const f = room(id), t = f.terra, lip = []
  for (let k = 0; k < f.N; k++) if (t.label[k] === id && t.coast[k] > 0.9 && t.signed[k] >= 0 && t.signed[k] < 2 && f.kind[k] === KIND.FLOOR) lip.push(f.F[k])
  const bad = lip.filter((y) => (y > MOVE.step && y < MOVE.ledge) || (y > MOVE.safe && y < MOVE.death)).length
  check(bad <= 0.1 * lip.length && (TERRA.banks || lip.every((y) => y < MOVE.death)), `room ${id}'s rocky shore drops 1.8-3 m to the sea: ${bad} of ${lip.length} lip px in a forbidden band${TERRA.banks ? '' : ', none 4 m or more'}`)
}
{ // The opening: a wreck glade on the start room's sand, a straight floor walk from it down into the sea (a line, not verify's flood), and a level hut glade 10-30 m from the shore.
  const f = room(graph.start), t = f.terra, n = f.n, lab = f.lab, wreck = lab.nodes.find((d) => d.place === 'wreck'), hut = lab.nodes.find((d) => d.place === 'hut')
  const sg = (x, z) => t.signed[Math.round(z) * n + Math.round(x)]
  let [x, z] = wreck.at, walked = true, wet = false
  for (let q = 0; q < 40 && !wet; q++) {
    const gx = sg(x + 2, z) - sg(x - 2, z), gz = sg(x, z + 2) - sg(x, z - 2), g = Math.hypot(gx, gz) || 1, k0 = Math.round(z) * n + Math.round(x)
    x -= gx / g; z -= gz / g
    const k = Math.round(z) * n + Math.round(x)
    if (f.kind[k] === KIND.WATER) wet = true
    else if (f.kind[k] !== KIND.FLOOR || Math.abs(f.F[k] - f.F[k0]) > MOVE.step) walked = false
  }
  check(wreck.y < 1.5 && walked && wet && lab.edges.some((e) => e.a === wreck.id || e.b === wreck.id), `room ${graph.start}'s wreck glade stands on its beach and walks down into the sea: y ${wreck.y.toFixed(2)}, ${walked && wet ? 'walked' : 'blocked'}`)
  const hs = sg(...hut.at), lv = disc(f, hut)
  check(hs >= 10 && hs <= 30 && lv.level >= 0.9, `room ${graph.start}'s hut glade is level, 10-30 m from the shore: ${hs.toFixed(1)} m, ${(100 * lv.level).toFixed(0)}% within 0.75 m`)
}
for (const id of [12, 16, 15]) { // Towns and settlements: the place glade's disc is floor, 90% of it within 0.75 m of its centre, at least 20 m (settlements 14 m) across in radius, reached by 2 paths.
  const f = room(id), d = f.lab.nodes.find((q) => q.place === graph.rooms[id].place.kind), lv = disc(f, d), deg = f.lab.edges.filter((e) => e.a === d.id || e.b === d.id).length
  check(d.r >= (d.place === 'town' ? 20 : 14) && lv.floor >= 0.95 && lv.level >= 0.9 && deg >= 2, `room ${id}'s ${d.place} glade is flat: radius ${d.r.toFixed(0)} m, ${(100 * lv.floor).toFixed(0)}% floor, ${(100 * lv.level).toFixed(0)}% within 0.75 m, ${deg} paths`)
}
// Seams: two neighbouring rooms' fields agree within 8 m of the line they share (where both draw), inside both patches, wherever the value is within 3 m of the surface (deeper air or rock is never meshed).
for (const id of [11, 33]) {
  const a = room(id), to = a.lab.nodes.find((d) => d.kind === 'exit').to, b = room(to), [ax, az] = a.lab.room.origin, [bx, bz] = b.lab.room.origin, la = a.terra.label, lb = b.terra.label
  const inside = (f, i, j) => i >= 16 && j >= 16 && i <= f.n - 17 && j <= f.n - 17, C = (v) => Math.max(-3, Math.min(3, v))
  let probed = 0, worst = 0
  for (let k = 0; k < a.N; k += 2) {
    const i = k % a.n, j = (k / a.n) | 0, x = i + ax - bx, z = j + az - bz, L = la[k]
    if ((L !== id && L !== to) || !inside(a, i, j) || !inside(b, x, z) || lb[z * b.n + x] !== L) continue
    let line = false
    for (let dz = -8; dz <= 8 && !line; dz += 2) for (let dx = -8; dx <= 8 && !line; dx += 2) { if (la[(j + dz) * a.n + i + dx] === (L === id ? to : id)) line = true }
    if (!line) continue
    for (let y = a.F[k] - 6; y <= a.F[k] + 12; y += 1.5) { worst = Math.max(worst, Math.abs(C(a.at(i, y, j)) - C(b.at(x, y, z)))); probed++ }
  }
  check(probed > 2000 && worst < 1e-3, `rooms ${id} and ${to} agree along their seam: worst ${worst.toExponential(1)} over ${probed} probes`)
}

// The rooms an exit leads to whose door point the room's own floor, flooded from that exit node (8-neighbour, MOVE.step, no cut corners), comes no nearer than 2 m to: a door plugged on this side.
function doorsUnreached(f, id) {
  const { n, kind, F } = f, floor = (k) => kind[k] === KIND.FLOOR && f.terra.label[k] === id
  return f.lab.nodes.filter((d) => {
    if (d.kind !== 'exit') return false
    const seen = new Uint8Array(f.N), st = [d.at[1] * n + d.at[0]]
    seen[st[0]] = 1
    while (st.length) {
      const k = st.pop(), i = k % n, j = (k / n) | 0
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const q = (j + dj) * n + i + di
        if (i + di < 0 || j + dj < 0 || i + di >= n || j + dj >= n || seen[q] || !floor(q) || Math.abs(F[q] - F[k]) > MOVE.step || (di && dj && (!floor(k + di) || !floor(k + dj * n)))) continue
        seen[q] = 1; st.push(q)
      }
    }
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dz * dz <= 4 && seen[(d.door.at[1] + dz) * n + d.door.at[0] + dx]) return false
    return true
  }).map((d) => d.to)
}

// A room's cliffs, by metre of foot on its floor: each a rise of 1.8 m or more climbed straight from the foot while each metre rises more than a step (a deck overhead is no cliff). Ledge and heights count cliffs topped by floor; lean, only cliffs of MOVE.death or more (the rugged face of a shorter drop reads as leaning back whatever its profile), classes every cliff, rock and ridge as overhanging (somewhere above a quarter of its height it juts out past that height's face by a tenth of its height, at least 0.75 m), else leaning back (its face 30% further back per metre between a quarter and three quarters up), else sheer.
function disc(f, d) {
  let c = 0, floor = 0, level = 0
  for (let j = -d.r; j <= d.r; j++) for (let i = -d.r; i <= d.r; i++) {
    if (i * i + j * j > d.r * d.r) continue
    const k = Math.round(d.at[1] + j) * f.n + Math.round(d.at[0] + i)
    c++; floor += f.kind[k] === KIND.FLOOR; level += Math.abs(f.F[k] - d.y) <= 0.75
  }
  return { floor: floor / c, level: level / c }
}
function cliffs(f, id, top) {
  const n = f.n, heights = [0, 0, 0], lean = [0, 0, 0]
  let ledge = 0
  for (let k = n; k < f.N - n; k++) {
    if (f.terra.label[k] !== id || f.kind[k] !== KIND.FLOOR) continue
    const i = k % n, j = (k / n) | 0
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const d = di + dj * n
      if (!(top[k + d] - f.F[k] > MOVE.step)) continue
      let c = k + d, s = 1
      for (; s < 25 && c + d >= 0 && c + d < f.N && top[c + d] - top[c] > MOVE.step; s++) c += d
      const h = top[c] - f.F[k]
      if (h < MOVE.ledge || (f.kind[c] === KIND.FLOOR && h > f.F[c] - f.F[k] + 0.5)) continue
      if (f.kind[c] === KIND.FLOOR) { ledge++; heights[h < 3 ? 0 : h < 4 ? 1 : 2]++ }
      if (h < MOVE.death) continue
      const reach = (y) => { for (let t = -3; t <= s + 3; t += 0.25) if (f.at(i + di * t, y, j + dj * t) >= 0) return t; return s + 3 }
      const r25 = reach(f.F[k] + 0.25 * h), out = r25 - Math.min(...[0.5, 0.65, 0.8, 0.95].map((q) => reach(f.F[k] + q * h)))
      lean[out > Math.max(0.75, 0.1 * h) ? 2 : (reach(f.F[k] + 0.75 * h) - r25) / (0.5 * h) > 0.3 ? 0 : 1]++
    }
  }
  return { heights, lean, ledge }
}

// A room's floor slope: the share of its floor pixels (off decks) steeper than 20 degrees, by central differences over floor neighbours within a step, and the median in degrees.
function floorSlope(f, id) {
  const n = f.n, fl = (k) => f.terra.label[k] === id && f.kind[k] === KIND.FLOOR && f.deckY[k] !== f.deckY[k], m = []
  for (let k = n; k < f.N - n; k++) {
    if (!fl(k)) continue
    const g = [[k - 1, k + 1], [k - n, k + n]].map(([a, b]) => { const ok = [a, b].filter((q) => fl(q) && Math.abs(f.F[q] - f.F[k]) <= MOVE.step); return ok.length === 2 ? (f.F[b] - f.F[a]) / 2 : ok.length === 1 ? f.F[ok[0]] - f.F[k] : 0 })
    m.push(Math.hypot(...g))
  }
  m.sort((a, b) => a - b)
  return { steep: m.filter((v) => v > Math.tan(Math.PI / 9)).length / m.length, p50: (Math.atan(m[m.length >> 1]) * 180) / Math.PI }
}

// A crossed path is honest (09-terrain-v5.md "One sheet") if it lies on a loop, or each side of the crossing leads out of the room or runs on, its farthest walk from the crossing, at least as far as the other side came from its last junction.
function honest(lab, i, X) {
  const e = lab.edges[i], at = new Map(lab.nodes.map((d) => [d.id, d.at])), adj = new Map(lab.nodes.map((d) => [d.id, []]))
  lab.edges.forEach((f, j) => { if (j !== i) { adj.get(f.a).push(f.b); adj.get(f.b).push(f.a) } })
  const len = (u, v) => Math.hypot(at.get(u)[0] - at.get(v)[0], at.get(u)[1] - at.get(v)[1]), fromX = (v) => Math.hypot(X[0] - at.get(v)[0], X[1] - at.get(v)[1])
  const side = (s) => {
    const D = new Map([[s, fromX(s)]]), open = [s]
    while (open.length) { open.sort((u, v) => D.get(v) - D.get(u)); const v = open.pop(); for (const o of adj.get(v)) if (!D.has(o) || D.get(v) + len(v, o) < D.get(o)) { D.set(o, D.get(v) + len(v, o)); open.push(o) } }
    return D
  }
  const came = (s, from) => {
    let c = fromX(s), prev = from
    for (let v = s, seen = new Set([s]); ; ) { const o = adj.get(v).filter((u) => u !== prev); if (o.length !== 1 || seen.has(o[0])) return c; c += len(v, o[0]); prev = v; v = o[0]; seen.add(v) }
  }
  const A = side(e.a)
  if (A.has(e.b)) return true
  const B = side(e.b), ok = (S, other, from) => [...S.keys()].some((v) => lab.nodes.find((d) => d.id === v).kind === 'exit') || Math.max(...S.values()) >= came(other, from)
  return ok(A, e.b, e.a) && ok(B, e.a, e.b)
}

console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)
