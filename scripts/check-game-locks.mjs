// The story's locks at their doors, headless over the baked package (design/pocket/systems/v5-client.md §C Guardians and locks).
//
//   node scripts/check-game-locks.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { SpanWalk } from '../src/world/ground.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { guardRule, sealWalkGround } from '../src/game/play/guardians.js'
import { LOCK_SEAL_M } from '../src/game/play/locks.js'
import { FORMS } from '../src/pocket/stats.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const pkg = readPackage()
const { world, tiles, cover } = pkg
const ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const newGame = (save = memory()) => new PocketGame({ world, ground, rule, clock: new WorldClock(), save, bodies, cover: (x, z) => rasterAt(cover, x, z) / 255, corrupt })

const game = newGame()
const { locks } = game
check(locks.list.length === 8, `every story lock is on a door: ${locks.list.length}`)

// ---- a shut lock refuses the walk through its door
const lock = locks.list.find((l) => l.kind !== 'ability')
const edge = world.graph.edges[lock.edge]
const door = (a, b) => world.walk.nodes.find((n) => n.id === `r${a}:door${b}.0`)
const near = door(edge.a, edge.b), far = door(edge.b, edge.a)
const dx = (far.x - near.x) || 1, dz = far.z - near.z, len = Math.hypot(dx, dz)
const walk = new SpanWalk()
for (const t of tiles.values()) walk.addTile(t)
sealWalkGround(walk, game)
const guarded = guardRule(rule)
const at = (d) => ({ x: lock.x + (dx / len) * d, z: lock.z + (dz / len) * d })
const sealed = (d) => game.sealedAt(at(d).x, at(d).z)
check(lock.key !== null && !locks.open(lock), `lock ${lock.id} (${lock.what}) starts shut`)
check(sealed(0) >= 1000 && sealed(LOCK_SEAL_M - 1) === sealed(0) && sealed(1 - LOCK_SEAL_M) === sealed(0), 'its disc seals both sides of the door')
check(sealed(LOCK_SEAL_M + 1) === -1, 'the ground past the disc is not sealed')
const hopIn = (r = guarded) => {
  const from = walk.spanAt(at(-LOCK_SEAL_M - 1).x, at(-LOCK_SEAL_M - 1).z, ground.surface(at(-LOCK_SEAL_M - 1).x, at(-LOCK_SEAL_M - 1).z), {}), to = walk.spanAt(at(1 - LOCK_SEAL_M).x, at(1 - LOCK_SEAL_M).z, ground.surface(at(1 - LOCK_SEAL_M).x, at(1 - LOCK_SEAL_M).z), {})
  if (from === null || to === null) throw new Error('check-game-locks: no walk span at the door')
  return r.hop(from, to, { swim: false, parasail: false })
}
check(hopIn().ok === false && hopIn().why === 'guardian', 'the walking rule refuses a hop into the seal')

// ---- a key room opens it, for good, and it says what it wants until then
const room = (r) => world.walk.nodes.find((n) => n.room === r)
const put = (g, n) => { g.teleport(n.x, ground.surface(n.x, n.z), n.z, 0); g.update(1 / 60) }
game.takeNotices()
put(game, { x: lock.x, z: lock.z })
const told = game.takeNotices()
check(told.some((t) => t.includes(lock.what)), `a shut lock says what it wants: ${told.at(-1)}`)
put(game, { x: lock.x + 0.1, z: lock.z })
check(game.takeNotices().length === 0, 'it does not repeat itself every frame')
const holder = game.trainers.holderOf(lock.id)
check(holder !== null && holder.role === 'challenger' && holder.room === lock.key, `a trainer in key room ${lock.key} holds its key`)
put(game, room(lock.key))
check(!locks.open(lock), 'standing in the key room does not open it')
game.trainers.fightDone({ winner: 'wild', fled: false, tamed: null, blackout: true }, game.trainers.encounter(holder))
check(!locks.open(lock), 'nor does losing to the holder')
game.trainers.fightDone({ winner: 'players', fled: false, tamed: null, blackout: false }, game.trainers.encounter(holder))
check(locks.open(lock), 'beating the holder opens it')
check(game.takeNotices().some((t) => t.includes(lock.what)), 'and the opening is announced')
check(game.sealedAt(lock.x, lock.z) === -1, 'its door is no longer sealed')
check(hopIn().why !== 'guardian', 'and the walking rule no longer refuses that hop')
const saved = game.progress.save()
const back = newGame()
back.progress.restore(saved)
check(back.locks.open(back.locks.list.find((l) => l.id === lock.id)), 'the save keeps it open')

// ---- an ability lock holds while the party lacks its element, and opens with it
const fresh = newGame()
const ability = fresh.locks.list.find((l) => l.kind === 'ability' && !Object.values(FORMS[[...fresh.party.creatures.values()][0].form].elements).includes(l.element))
check(!fresh.locks.open(ability), `lock ${ability.id} shuts without ${ability.element}`)
const form = Object.keys(FORMS).find((f) => FORMS[f].elements.includes(ability.element))
const held = [...fresh.party.creatures.values()][0], was = held.form
held.form = form
check(fresh.locks.open(ability), `and opens with a ${form} in the party`)
held.form = was
check(!fresh.locks.open(ability), 'and shuts again if she lets it go')

if (failed > 0) { console.error(`check-game-locks: ${failed} failed`); process.exit(1) }
console.log('check-game-locks: ok')
