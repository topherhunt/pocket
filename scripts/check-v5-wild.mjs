// The v5 per-room wild creatures (src/v5/wild.js): deterministic, every non-safe room populated, nothing in a safe disc or off the floor, families of the room's biome, levels and tiers rising with the room's level, the starting ring's lone hatchlings, guardians as single fixed creatures, formidable creatures in hard rooms, and one fixed apex lair per apex family. Runs on src/v5/content.js's plan for the 90-room graph over the baked island under public/world-v5/ (a flat synthetic floor without it); the bake is a 90-room one, so this gate stays at 90 rooms.

import { existsSync, readFileSync } from 'node:fs'
import { decodeRoom } from '../src/v5/lab-bake.js'
import { ROOM5 } from '../src/v5/room-lab.js'
import { planGraph } from '../src/v4/graph.js'
import { HABITATS, TIER_ORDER } from '../src/pocket/habitat.js'
import { START_RING } from '../src/pocket/danger.js'
import { planContent } from '../src/v5/content.js'
import { roomWild, bakeFloor, WILD } from '../src/v5/wild.js'
import { loadMacroNode } from './lib/v4-macro.mjs'

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN }
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const BAKE = new URL('../public/world-v5/', import.meta.url)
const SEED = 1

const macro = await loadMacroNode(), graph = planGraph(macro, { seed: 1, rooms: 90, minExits: ROOM5.minExits, shares: ROOM5.shares })
const baked = existsSync(new URL('index.json', BAKE))
const index = baked ? JSON.parse(readFileSync(new URL('index.json', BAKE))) : null
if (!baked) console.log('  note: public/world-v5/ is missing, running on a synthetic flat floor')

// Rooms: the bake's floor and a tree-cover estimate, or a flat 400 m square.
const floors = new Map()
for (const room of graph.rooms) {
  if (baked) {
    const r = index.rooms.find((q) => q.id === room.id)
    const d = decodeRoom(r, readFileSync(new URL(`r${r.id}.bin`, BAKE)).buffer.slice(0))
    const cells = new Map()
    for (let k = 0; k < d.treeData.length; k += 4) {
      const key = `${Math.floor(d.treeData[k] / 16)},${Math.floor(d.treeData[k + 2] / 16)}`
      cells.set(key, (cells.get(key) ?? 0) + 1)
    }
    const cover = (x, z) => {
      let c = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) c += cells.get(`${Math.floor(x / 16) + i},${Math.floor(z / 16) + j}`) ?? 0
      return Math.min(1, c / 8)
    }
    floors.set(room.id, { standable: bakeFloor(d), bounds: [r.origin[0], r.origin[1], r.origin[0] + r.n, r.origin[1] + r.n], cover, doors: r.exits.map((e) => ({ to: e.to, at: e.door.at, y: e.door.y })) })
  } else {
    const ox = room.id * 1000
    floors.set(room.id, { standable: () => 5, bounds: [ox, 0, ox + 400, 400], cover: () => 0.5, doors: room.exits.map((e) => ({ to: e.to, at: [ox + 5, 200], y: 5 })) })
  }
}

const content = planContent(graph, { seed: SEED })
const { wreckRoom, townRoom } = content.opening
console.log(`  ${content.rooms.length} rooms, wreck ${wreckRoom}, town ${townRoom}, ${content.guardians.length} guardians`)

// A safe disc round the room's floor point nearest its middle (a town stand-in) in every room.
const discs = new Map()
for (const room of content.rooms) {
  const { standable, bounds } = floors.get(room.id)
  const cx = (bounds[0] + bounds[2]) / 2, cz = (bounds[1] + bounds[3]) / 2
  let best = null
  for (let R = 0; R < 300 && !best; R += 4) for (let a = 0; a < 16 && !best; a++) {
    const x = cx + R * Math.cos((a * Math.PI) / 8), z = cz + R * Math.sin((a * Math.PI) / 8)
    if (standable(x, z) !== null) best = { x, z, r: 40 }
  }
  if (!best) throw new Error(`check-v5-wild: room ${room.id} has no floor`)
  discs.set(room.id, [best])
}
const run = (id, o = {}) => roomWild({ content, roomId: id, seed: SEED, day: 0, hour: 12, ...floors.get(id), safe: discs.get(id), ...o })
const all = new Map(content.rooms.map((r) => [r.id, run(r.id)]))
const wild = content.rooms.filter((r) => !r.safe)

const twice = content.rooms.every((r) => JSON.stringify(run(r.id)) === JSON.stringify(all.get(r.id)))
check(twice, 'deterministic: every room gives the same groups and guardians twice')
check(JSON.stringify(run(wild[3].id, { day: 4, hour: 12 }).groups) !== JSON.stringify(all.get(wild[3].id).groups), 'a new day re-rolls the groups of a room')

const bare = new Map(wild.map((r) => [r.id, run(r.id, { safe: [] })]))
const empty = wild.filter((r) => bare.get(r.id).groups.length === 0)
check(empty.length === 0, `every non-safe room (${wild.length}) holds creatures${empty.length ? `; empty: ${empty.map((r) => r.id)}` : ''}`)
check(Math.min(...wild.map((r) => run(r.id, { hour: 23, safe: [] }).groups.length)) > 0, 'every non-safe room holds creatures at night too')

let inDisc = 0, offFloor = 0, members = 0
for (const r of content.rooms) {
  const { standable } = floors.get(r.id)
  for (const g of all.get(r.id).groups) for (const m of g.members) {
    members++
    if (discs.get(r.id).some((d) => Math.hypot(m.x - d.x, m.z - d.z) <= d.r)) inDisc++
    if (standable(m.x, m.z) !== m.y) offFloor++
  }
}
check(inDisc === 0, `no member stands inside a safe disc (${members} members checked)`)
check(offFloor === 0, 'every member stands on standable ground at its own height')

const roomOf = new Map(content.rooms.map((r) => [r.id, r]))
let misfit = 0
for (const r of content.rooms) for (const g of all.get(r.id).groups) if (!(g.fit > 0) || !HABITATS[g.family].biomes.includes(r.biome) || g.members.some((m) => HABITATS[g.family].forms[m.form] !== m.tier)) misfit++
check(misfit === 0, 'every group is a family with habitat fit over 0 for its room biome, its members that family\'s forms')

// Levels and tiers against the room's level.
const stat = (r) => {
  const ms = all.get(r.id).groups.filter((g) => !g.lair).flatMap((g) => g.members)
  return { r, groups: all.get(r.id).groups.length, med: median(ms.map((m) => m.level)), tiers: mean(ms.map((m) => TIER_ORDER.indexOf(m.tier))), upper: ms.filter((m) => m.tier !== 'H').length / ms.length, inBand: ms.filter((m) => m.level >= r.level.lo - 3 && m.level <= r.level.hi + 3).length / ms.length, ms }
}
const rows = wild.filter((r) => r.id !== wreckRoom && !r.hard).map(stat)
const mid = (r) => (r.level.lo + r.level.hi) / 2
const corr = (xs, ys) => { const mx = mean(xs), my = mean(ys); return xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0)) }
const rc = corr(rows.map((s) => mid(s.r)), rows.map((s) => s.med))
check(rc > 0.8, `median level rises with room level: correlation ${rc.toFixed(2)} over ${rows.length} rooms`)
const low = rows.filter((s) => mid(s.r) <= 8), high = rows.filter((s) => mid(s.r) >= 16)
check(low.length > 0 && high.length > 0 && median(high.map((s) => s.med)) > median(low.map((s) => s.med)) + 6, `rooms of level 16+ (${high.length}) have a median level over 6 above rooms of level 8 or less (${low.length}): ${median(high.map((s) => s.med))} vs ${median(low.map((s) => s.med))}`)
const bandShare = mean(rows.flatMap((s) => s.ms.map((m) => (m.level >= s.r.level.lo - 3 && m.level <= s.r.level.hi + 3 ? 1 : 0))))
check(bandShare >= 0.7, `${(bandShare * 100).toFixed(0)}% of members are within 3 levels of their room's band (at least 70%)`)
check(mean(high.map((s) => s.upper)) > mean(low.map((s) => s.upper)) + 0.1 && mean(high.map((s) => s.tiers)) > mean(low.map((s) => s.tiers)), `higher rooms hold more above-hatchling members: ${(mean(high.map((s) => s.upper)) * 100).toFixed(0)}% vs ${(mean(low.map((s) => s.upper)) * 100).toFixed(0)}%`)

const ring = [wreckRoom, townRoom].map((id) => [id, run(id).groups])
const ringMembers = ring.flatMap(([, g]) => g.flatMap((q) => q.members))
check(ringMembers.length > 0 && ring.every(([, g]) => g.length > 0) && ringMembers.every((m) => m.tier === 'H' && m.level === START_RING.level) && ring.every(([, g]) => g.every((q) => q.members.length === START_RING.pack)), `the starting ring (rooms ${wreckRoom}, ${townRoom}) holds only lone level-1 hatchlings: ${ringMembers.length} of them`)

// Guardians.
const gs = [0, 4].map((d) => content.guardians.map((g) => run(g.room, { day: d, hour: d * 3 + 9 }).guardians.filter((x) => x.guardian === g.id)))
check(content.guardians.length > 0 && gs[0].every((x) => x.length === 1) && JSON.stringify(gs[0]) === JSON.stringify(gs[1]), `each of ${content.guardians.length} guardians is built once and is the same on another day and hour`)
check(content.guardians.every((g, i) => { const x = gs[0][i][0]; return x.members.length === 1 && x.members[0].level === g.level && x.members[0].tier === { hatchling: 'H', common: 'C', seasoned: 'S', formidable: 'F', apex: 'A' }[g.tier] && x.fixed && HABITATS[x.family].biomes.includes(g.biome) }), 'each guardian is one creature at its stated level and tier, of a family of its biome')
check(content.guardians.every((g, i) => { const x = gs[0][i][0], d = floors.get(g.room).doors.find((q) => q.to === g.beyond); return Math.abs(Math.hypot(x.x - d.at[0], x.z - d.at[1]) - WILD.guardStep) < 1e-6 }), `each guardian stands ${WILD.guardStep} m inside its door`)

check(content.guardians.every((g, i) => gs[0][i][0].corrupt === g.corrupt && gs[0][i][0].visible === g.visible), 'each guardian carries its corrupted and visible flags')

// Hard rooms and apex lairs, swept over eight days.
const days = [0, 1, 2, 3, 4, 5, 6, 7]
const sweep = (r) => days.flatMap((d) => run(r.id, { day: d, hour: 12 }).groups)
const hardRooms = content.rooms.filter((r) => r.hard)
const share = (rs, tiers) => { const ms = rs.flatMap((r) => sweep(r).filter((g) => !g.lair).flatMap((g) => g.members)); return ms.filter((m) => tiers.includes(m.tier)).length / ms.length }
const biomes = [...new Set(content.rooms.map((r) => r.biome))]
const calm = (b) => wild.filter((r) => r.biome === b && !r.hard && !r.corrupt && r.id !== wreckRoom)
const compared = biomes.filter((b) => calm(b).length > 0) // a biome whose every wild room is hard or corrupt has nothing to compare against; it is named, not passed
check(compared.every((b) => share(hardRooms.filter((r) => r.biome === b), ['F']) > share(calm(b), ['F'])), `hard rooms roll more formidable members than the rest of their biome: ${compared.map((b) => `${b} ${(share(hardRooms.filter((r) => r.biome === b), ['F']) * 100).toFixed(0)}% vs ${(share(calm(b), ['F']) * 100).toFixed(0)}%`).join(', ')}${compared.length < biomes.length ? `; no calm room to compare in ${biomes.filter((b) => !compared.includes(b)).join(', ')}` : ''}`)
check(hardRooms.every((r) => sweep(r).some((g) => g.members.some((m) => m.tier === 'F' || m.tier === 'A'))), `each of ${hardRooms.length} hard rooms rolls a formidable or apex member within eight days`)
const lairs = content.rooms.flatMap((r) => r.apex.map((family) => ({ r, family })))
check(lairs.length === 6 && new Set(lairs.map((l) => l.family)).size === 6, `six apex families each have a lair room: ${lairs.map((l) => `${l.family}@${l.r.id}`).join(' ')}`)
const lairGroups = lairs.map(({ r, family }) => ({ r, family, gs: days.map((d) => run(r.id, { day: d, hour: 12 }).groups.filter((g) => g.lair && g.family === family)) }))
check(lairGroups.every((l) => l.r.hard && l.gs.every((g) => g.length === 1 && g[0].members.length === 1 && g[0].members[0].tier === 'A' && g[0].members[0].level >= 80)) && lairGroups.every((l) => JSON.stringify(l.gs[0]) === JSON.stringify(l.gs[7])), 'each apex family spawns one fixed tier-A creature of level 80+ in its hard room, every day')
check(lairGroups.every(({ r, gs: [[g]] }) => { const m = g.members[0]; return floors.get(r.id).standable(m.x, m.z) === m.y && !discs.get(r.id).some((d) => Math.hypot(m.x - d.x, m.z - d.z) <= d.r) }), 'every lair stands on standable ground outside the safe discs')
check(content.rooms.every((r) => r.hard || all.get(r.id).groups.every((g) => !g.lair)), 'no lair outside a hard room')

// What a reader wants to see.
console.log('\n  biome   rooms  lvl     groups/room  median lvl  inband  H/C/S/F/A %')
for (const b of ['forest', 'swamp', 'canyon', 'jungle', 'desert', 'snow']) {
  const bs = rows.filter((s) => s.r.biome === b)
  if (!bs.length) continue
  const ms = bs.flatMap((s) => s.ms), lv = bs.map((s) => mid(s.r))
  console.log(`  ${b.padEnd(7)} ${String(bs.length).padStart(4)}  ${Math.min(...lv)}-${Math.max(...lv)}`.padEnd(26) + `${mean(bs.map((s) => s.groups)).toFixed(1).padStart(8)} ${String(median(bs.map((s) => s.med))).padStart(12)} ${(mean(bs.map((s) => s.inBand)) * 100).toFixed(0).padStart(7)}%   ${TIER_ORDER.map((t) => ((ms.filter((m) => m.tier === t).length / ms.length) * 100).toFixed(0)).join('/')}`)
}
console.log(`\n${failed ? `${failed} FAILED` : 'all passed'}`)
process.exit(failed ? 1 : 0)
