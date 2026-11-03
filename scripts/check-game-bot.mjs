// The main-line bot (src/game/bot/) walks a headless PocketGame from the wreck to the first town over the baked package (design/pocket/systems/v5-client.md §C), through public actions only.
//
//   node scripts/check-game-bot.mjs
//
// The package is public/world/latest.json's. A package that does not validate fails the check with the validator's message: rebake first.

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { Bot } from '../src/game/bot/bot.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms

let pkg = null
try { pkg = readPackage() } catch (e) { check(false, 'the baked package validates', e.message) }
if (pkg !== null) {
  const { world, cover } = pkg
  check(true, `the baked package ${world.key} validates: ${world.graph.rooms.length} rooms`)
  const ground = worldGround(pkg)
  const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
  const game = new PocketGame({ world, ground, rule, clock: new WorldClock(), save: memory(), bodies, cover: (x, z) => rasterAt(cover, x, z) / 255 })
  const town = world.places.towns.find((t) => t.first)
  const { spawn } = world.places
  const apart = Math.hypot(spawn.x - town.disc.x, spawn.z - town.disc.z) - town.disc.r
  check(apart > 0, 'the wreck lies outside the first town\'s disc, so the walk is a journey', `${apart.toFixed(0)} m beyond the rim`)
  let r = null, err = null
  try { r = new Bot(game, ground).run() } catch (e) { err = e }
  check(err === null, 'the bot walks from the wreck to the first town', err ? err.message : `${r.legs} legs, ${r.fights} fights, ${r.blackouts} blackouts, ${r.minutes.toFixed(1)} min`)
  if (err === null) {
    check(game.world.places.towns.length > 0 && Math.hypot(game.player.x - town.disc.x, game.player.z - town.disc.z) <= town.disc.r, 'she stands inside the first town\'s disc', `${town.disc.r} m`)
    check(game.host.facts.opened === true || game.host.seen.opened !== undefined, 'the Pocket was opened on the way')
    check(game.log.every((e) => ['tick', 'move', 'speak', 'choose', 'press'].includes(e.type)), 'every action the bot took is an event in the game log')
  }
}
console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
