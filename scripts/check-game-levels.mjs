// The danger gradient over the baked package (design/pocket/systems/danger.md, The gradient): each room's roads stand at its baseline, its far corners about 4 over it, and its path blockers on its roads, marked.
//
//   node scripts/check-game-levels.mjs

import { readPackage } from './lib/world-package.mjs'
import { rasterAt } from '../src/world/raster.js'
import { worldGround } from '../src/game/play/adapter.js'
import { doorCut, wildSource } from '../src/game/play/wild-source.js'
import { Stock } from '../src/pocket/stock.js'
import { CONTENT } from '../src/v5/content.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const pkg = readPackage()
const { world, cover } = pkg
const ground = worldGround(pkg)
const source = wildSource({ world, ground, cover: (x, z) => rasterAt(cover, x, z) / 255, woken: () => true, stock: new Stock() })
const C = source.cell
const DAYS = [0, 1, 2, 3], HOURS = [12] // nights stand higher by their own rule
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length

const cutAt = doorCut(world)
const roads = [], corners = [], rises = []
for (const room of world.content.rooms) {
  if (room.hard || room.corrupt || room.level.lo <= 1) continue
  const b = world.roomBounds.find((q) => q.room === room.id), near = [], far = []
  for (const day of DAYS) for (const hour of HOURS) {
    for (let i = Math.floor(b.x0 / C); i <= Math.floor(b.x1 / C); i++) for (let j = Math.floor(b.z0 / C); j <= Math.floor(b.z1 / C); j++) {
      for (const g of source.groups(i, j, { day, hour })) {
        if (g.lair || g.blocker || g.room !== room.id || cutAt(g.x, g.z) > 0) continue // a door stands lower by its own rule
        const lead = g.members[0].level
        if (g.far <= 0.2) near.push(lead)
        if (g.far >= 0.7) far.push(lead)
      }
    }
  }
  if (near.length < 4 || far.length < 4) continue
  roads.push(mean(near) - room.level.lo)
  corners.push(mean(far) - room.level.lo)
  rises.push(mean(far) - mean(near))
}
check(rises.length >= 15, 'rooms with both roads and corners held wild', `${rises.length} rooms`)
check(mean(roads) <= 3, 'wild by the roads stands near the room\'s baseline', `+${mean(roads).toFixed(1)} on average`)
check(mean(corners) >= 2.5 && mean(corners) <= 4.5 && mean(rises) >= 2, 'the far corners stand about 4 over the baseline', `+${mean(rises).toFixed(1)} on average, ${Math.min(...rises).toFixed(1)} to ${Math.max(...rises).toFixed(1)}`)
check(world.content.guardians.every((g) => [g.room, g.beyond].some((id) => g.level === world.content.rooms[id].level.lo + CONTENT.guard.over)), 'a door guardian stands just over the baseline of a room it opens')

const pathBlockers = (r) => r.blockers.filter((b) => b.kind === 'block' || b.kind === 'patrol')
const blockersAt = (room, day, hour) => {
  const b = world.roomBounds.find((q) => q.room === room.id), out = []
  for (let i = Math.floor(b.x0 / C); i <= Math.floor(b.x1 / C); i++) for (let j = Math.floor(b.z0 / C); j <= Math.floor(b.z1 / C); j++) out.push(...source.groups(i, j, { day, hour }).filter((g) => g.blocker && g.room === room.id))
  return out
}
const blocked = world.content.rooms.filter((r) => pathBlockers(r).length > 0)
const wrong = blocked.filter((r) => { const on = blockersAt(r, 0, 12); return on.length < 1 || on.length > pathBlockers(r).length || !on.every((g) => g.share === 0 && g.members.length === 1 && g.members[0].blocks && g.members[0].level >= r.level.lo + CONTENT.blockers.over[0]) })
check(blocked.length >= 20 && wrong.length === 0, 'a planned path blocker stands in its room, alone, marked, well over the road, one where the road is too short for two', `${blocked.length} rooms, ${blocked.flatMap(pathBlockers).length} blockers, wrong in ${wrong.map((r) => r.id).join(' ') || 'none'}`)
const shift = blocked.filter((r) => { const key = (g) => g.members.map((m) => [m.form, m.level, m.slot, g.x, g.z].join()).join(); return blockersAt(r, 0, 12).map(key).sort().join() !== blockersAt(r, 5, 2).map(key).sort().join() })
check(shift.length === 0, 'a path blocker is the same creature in the same spot every day and hour', `${shift.length} rooms differ`)
const packs = []
for (const room of world.content.rooms.filter((r) => r.level.lo >= 20)) {
  const [x0, z0, x1, z1] = ground.bounds(room.id)
  for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) for (const g of source.groups(i, j, { day: 0, hour: 12 })) if (g.members.length >= 3 && !g.lair) packs.push(g)
}
const mixed = packs.filter((g) => new Set(g.members.map((m) => m.level)).size > 1)
check(packs.length >= 100 && mixed.length / packs.length >= 0.8, 'every member of a pack rolls its own level', `${mixed.length} of ${packs.length} packs of three or more differ`)
console.log(failed === 0 ? 'ok' : `${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
