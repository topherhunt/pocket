// The swamp hermit's rite: Morrowmaw stays out of the world until she has swum to the hermit (00-requirements.md Quest gates).
//
//   node scripts/check-game-rite.mjs

import { Stock } from '../src/pocket/stock.js'
import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { riteHermit } from '../src/game/play/rite.js'
import { wildSource } from '../src/game/play/wild-source.js'
import { WILD } from '../src/v5/wild.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const pkg = readPackage()
const { world, tiles, cover } = pkg
const ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const game = new PocketGame({ world, ground, rule, clock: new WorldClock(), save: memory(), bodies, cover: (x, z) => rasterAt(cover, x, z) / 255, corrupt })

const h = riteHermit(world)
const lair = game.lairs().find((l) => l.pool)
check(h.room === lair.room, `the hermit lives in the pool lair's room: ${h.room}`)
check(!game.progress.unlocks.rite, 'a new game has not learned the rite')

let woken = false
const src = wildSource({ world, ground, cover: (x, z) => rasterAt(cover, x, z) / 255, woken: () => woken, stock: new Stock() })
const at = () => src.groups(Math.floor(lair.x / WILD.cell), Math.floor(lair.z / WILD.cell), { day: 0, hour: 12 }).filter((g) => g.pool)
check(at().length === 0, 'the pool lair is out of the world before the rite')
woken = true
check(at().length === 1 && at()[0].members[0].form === lair.form, `the rite brings it into the world: ${lair.form}`)

const stand = (x, z) => game.teleport(x, ground.surface(x, z), z, 0)
stand(h.x, h.z)
let threw = ''
try { game.apply({ type: 'rite' }) } catch (e) { threw = e.message }
check(threw.includes('without swimming'), 'the rite refuses her before she can swim', threw)
game.progress.unlock('swim')
stand(h.x + h.r + 40, h.z)
threw = ''
try { game.apply({ type: 'rite' }) } catch (e) { threw = e.message }
check(threw.includes('from the hermit'), 'the rite is taught only at the hut', threw)
stand(h.x, h.z)
const said = game.apply({ type: 'rite' })
check(game.progress.unlocks.rite && said.text.length > 0, 'at the hut, swimming, she learns it')
check(game.progress.save().unlocks.rite === true, 'the save keeps it')

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1) }
console.log('\nrite holds')
