// The level test over the baked package (design/pocket/systems/danger.md): nothing over a room's band on its safest way, terrors elsewhere.
//
//   node scripts/check-game-levels.mjs

import { readPackage } from './lib/world-package.mjs'
import { rasterAt } from '../src/world/raster.js'
import { worldGround } from '../src/game/play/adapter.js'
import { waysOf } from '../src/game/play/sites.js'
import { SAFE_WAY, wildSource } from '../src/game/play/wild-source.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const pkg = readPackage()
const { world, cover } = pkg
const ground = worldGround(pkg)
const source = wildSource({ world, ground, cover: (x, z) => rasterAt(cover, x, z) / 255, woken: () => true })
const C = source.cell
const DAYS = [0, 1, 2, 3], HOURS = [6, 12, 22]

let walked = 0, kept = 0
const bad = new Map()
for (const room of world.content.rooms) {
  const ways = waysOf(world, room.id)
  const b = world.roomBounds.find((q) => q.room === room.id)
  const seen = new Set()
  for (const day of DAYS) for (const hour of HOURS) {
    for (let i = Math.floor(b.x0 / C); i <= Math.floor(b.x1 / C); i++) for (let j = Math.floor(b.z0 / C); j <= Math.floor(b.z1 / C); j++) {
      for (const g of source.groups(i, j, { day, hour })) {
        if (g.lair || g.x < b.x0 || g.x > b.x1 || g.z < b.z0 || g.z > b.z1 || ground.roomAt(g.x, g.z) !== room.id) continue
        const key = `${day},${hour},${g.x},${g.z}`
        if (seen.has(key)) continue
        seen.add(key)
        const top = Math.max(...g.members.map((m) => m.level))
        const over = top > room.level.hi + SAFE_WAY.above
        const onWay = ways.some((p) => Math.hypot(p.x - g.x, p.z - g.z) <= SAFE_WAY.m)
        if (onWay) walked++
        if (over && onWay) bad.set(room.id, (bad.get(room.id) ?? 0) + 1)
        if (over && !onWay) kept++
      }
    }
  }
}
check(walked > 500, 'the safest ways still hold wild groups', `${walked} groups`)
check(bad.size === 0, `no group over a room's band +${SAFE_WAY.above} stands within ${SAFE_WAY.m} m of its safest way`, JSON.stringify([...bad]))
check(kept > 0, 'terrors still roam the rest of the rooms', `${kept} groups`)
console.log(failed === 0 ? 'ok' : `${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
