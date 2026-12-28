// The swamp hermit's rite: Morrowmaw stays out of the world until she has swum to the hermit (00-requirements.md Quest gates). And no apex quest can be failed for good: each lair's apex is back a day after a fight.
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

const lairs = game.lairs()
for (const [how, end, stays] of [
  ['beats her', (w, c) => w.release([c.id]), true],
  ['is beaten', (w, c) => w.fall([c.id], { x: c.x + 2, z: c.z }), false],
  ['breaks away', (w, c) => w.bolt([c.id], { x: c.x + 2, z: c.z }), false],
  ['is tamed', (w, c) => w.remove([c.id]), false],
]) {
  const wrong = []
  for (const l of lairs) {
    const w = game.wild, you = { x: l.x + 60, z: l.z, yaw: 0, aloft: true }
    // Day 9 at noon: far enough in that a lair, whose roll is always 0, is older than any roll the world remembers.
    const time = (h) => ({ day: 9 + Math.floor((12 + h) / 24), hour: (12 + h) % 24, seconds: (9 * 24 + 12 + h) * 3600 })
    const up = () => w.creatures.find((c) => c.form === l.form && c.level === l.level && c.dying === null && Math.hypot(c.x - l.x, c.z - l.z) < 80)
    const go = (h) => { for (let k = 0; k < 3; k++) w.update(you, { ...time(h), seconds: time(h).seconds + k }, 0.25, Infinity) }
    w.reset()
    go(0)
    const c = up()
    if (c === undefined) { wrong.push(`${l.form} never stood`); continue }
    w.freeze([c.id])
    end(w, c)
    const seen = [1, 5, 23, 25].map((h) => { go(h); return up() !== undefined })
    if (JSON.stringify(seen) !== JSON.stringify([stays, stays, stays, true])) wrong.push(`${l.form} at 1, 5, 23, 25 h: ${seen}`)
  }
  check(wrong.length === 0, `an apex that ${how} ${stays ? 'stays at its lair' : 'is gone for a day, then back at its lair'}: all ${lairs.length}`, wrong.join('; '))
}

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1) }
console.log('\nrite holds')
