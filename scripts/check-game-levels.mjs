// The danger gradient over the baked package (design/pocket/systems/danger.md, The gradient): each room's roads stand at its baseline and its far corners 5-8 levels over it.
//
//   node scripts/check-game-levels.mjs

import { readPackage } from './lib/world-package.mjs'
import { rasterAt } from '../src/world/raster.js'
import { worldGround } from '../src/game/play/adapter.js'
import { TOWN_DOOR, wildSource } from '../src/game/play/wild-source.js'
import { Stock } from '../src/pocket/stock.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const pkg = readPackage()
const { world, cover } = pkg
const ground = worldGround(pkg)
const source = wildSource({ world, ground, cover: (x, z) => rasterAt(cover, x, z) / 255, woken: () => true, stock: new Stock() })
const C = source.cell
const DAYS = [0, 1, 2, 3], HOURS = [12] // nights stand higher by their own rule
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length

const towns = Object.values(world.places.safe).flat().filter((d) => d.kind === 'town')
const roads = [], corners = [], rises = []
for (const room of world.content.rooms) {
  if (room.hard || room.corrupt || room.level.lo <= 1) continue
  const b = world.roomBounds.find((q) => q.room === room.id), near = [], far = []
  for (const day of DAYS) for (const hour of HOURS) {
    for (let i = Math.floor(b.x0 / C); i <= Math.floor(b.x1 / C); i++) for (let j = Math.floor(b.z0 / C); j <= Math.floor(b.z1 / C); j++) {
      for (const g of source.groups(i, j, { day, hour })) {
        if (g.lair || g.room !== room.id || towns.some((t) => Math.hypot(g.x - t.x, g.z - t.z) - t.r <= TOWN_DOOR.m)) continue // a town's door stands lower by its own rule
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
check(mean(rises) >= 4 && mean(rises) <= 8, 'the far corners stand well over the roads', `+${mean(rises).toFixed(1)} on average, ${Math.min(...rises).toFixed(1)} to ${Math.max(...rises).toFixed(1)}`)
check(world.content.guardians.every((g) => [g.room, g.beyond].some((id) => g.level === world.content.rooms[id].level.lo)), 'a door guardian stands at the baseline of a room it opens')
console.log(failed === 0 ? 'ok' : `${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
