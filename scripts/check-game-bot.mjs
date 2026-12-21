// The main-line bot (src/game/bot/) plays a headless PocketGame over the baked package from the wreck to the Vault's portal (design/pocket/systems/v5-client.md §C), through public actions only.
//
//   node scripts/check-game-bot.mjs
//
// The package is public/world/latest.json's. A package that does not validate fails the check with the validator's message: rebake first. About two minutes; one process under 1 GB.

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { Bot, nextPress } from '../src/game/bot/bot.js'
import { FORMS } from '../src/pocket/stats.js'

/** The beats before the guardians, in order; then every required guardian with the swim among them, the Vault and the portal. */
const OPENING = ['wreck', 'survivor', 'pocket', 'hut-bed', 'first-win', 'town', 'inn', 'enchanter', 'first-tame']
/** The swim's minute over the Vault's (check-v5-play's share). */
const SWIM_SHARE = [0.5, 0.75]
/** PocketGame's event types (game.js header). */
const EVENTS = new Set(['rite', 'trainer-hail', 'trainer-talk', 'trainer-choose', 'tick', 'warm', 'move', 'pose', 'speak', 'choose', 'press', 'sleep', 'hurt', 'slots', 'challenge', 'town-talk', 'door-touch', 'buy-slot', 'creature-talk', 'creature-lead', 'creature-release', 'creature-feed', 'tend', 'shop-buy', 'shop-sell', 'brew', 'use-item', 'forage', 'open-chest', 'take-from-chest', 'swimquest', 'vault-open', 'portal-cast', 'portal-enter', 'portal-travel'])
const MAX_TICKS = 3_000_000
/** The first creature takes at least this long to L30 (00-requirements, pacing). */
const L30_MINUTES = 180
/** The ruling "Tier beats level": a party of low tiers plateaus, so she finishes on high tiers. */
const TOP_TIERS = new Set(['F', 'A'])

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }

const targeting = { mode: 'target', view: () => ({ buttons: [{ id: 'tgt:foe', enabled: true }, { id: 'back', enabled: true }] }) }
check(nextPress(targeting, { flee: true, actions: {} }) === 'tgt:foe', 'a run that is not on offer still picks a target, not back into the same menu')
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }

let pkg = null
try { pkg = readPackage() } catch (e) { check(false, 'the baked package validates', e.message) }
if (pkg !== null) {
  const { world } = pkg
  check(true, `the baked package ${world.key} validates: ${world.graph.rooms.length} rooms`)
  const ground = worldGround(pkg)
  const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
  const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
  const store = memory()
  // GAP: M2 cannot earn the Vault key (bot.js header), so it is stubbed as held.
  const game = new PocketGame({ world, ground, rule, clock: new WorldClock(), save: store, bodies, cover, corrupt })
  const bot = new Bot(game, ground, { maxTicks: MAX_TICKS })
  const t0 = performance.now()
  let err = null
  try { bot.run() } catch (e) { err = e }
  const { beats, fights } = bot
  check(err === null, 'the bot plays from the wreck to the portal without an exception', err ? err.message : `${bot.minutes.toFixed(0)} played min, ${((performance.now() - t0) / 1000).toFixed(0)} s, fights ${JSON.stringify(fights)}`)
  console.log(`  beats ${beats.map((b) => `${b.name}${b.name === 'guardian' ? ` ${b.detail.split(' ')[0]}` : ''}@${b.minute.toFixed(0)}`).join(' ')}`)

  const names = beats.map((b) => b.name)
  check(OPENING.every((n, i) => names[i] === n), 'the opening beats come in order', names.slice(0, OPENING.length).join(' > '))
  const tail = names.slice(OPENING.length)
  const required = bot.required.map((g) => g.id).sort((a, b) => a - b)
  const beaten = beats.filter((b) => b.name === 'guardian').map((b) => Number(b.detail.split(' ')[0])).sort((a, b) => a - b)
  check(new Set(beaten).size === beaten.length && required.every((id) => beaten.includes(id)), `every required guardian is beaten, and none twice (${required.length} required, ${beaten.length} taken on the climb)`, beaten.join(','))
  check(tail.filter((n) => n === 'swim').length === 1 && tail.every((n) => ['guardian', 'swim', 'apex', 'vault', 'portal'].includes(n)) && tail.at(-2) === 'vault' && tail.at(-1) === 'portal', 'after the opening: guardians and apexes with one swim among them, then the Vault, then the portal', tail.join(' ').replace(/(guardian )+/g, 'guardian* '))

  const at = (n) => { const b = beats.find((q) => q.name === n); return b === undefined ? null : b.minute }
  const swim = at('swim'), vault = at('vault')
  const share = swim === null || vault === null ? null : swim / vault
  check(share !== null && share >= SWIM_SHARE[0] && share <= SWIM_SHARE[1], `the swim falls ${SWIM_SHARE[0] * 100}-${SWIM_SHARE[1] * 100}% of the way to the Vault`, share === null ? 'no swim or no Vault' : `minute ${swim} of ${vault}: ${(share * 100).toFixed(0)}%`)
  check(game.progress.unlocks.swim === true, 'the swim quest unlocked swimming')
  const thirty = beats.find((b) => b.top >= 30)
  const before = beats.filter((b) => b.top < 30).at(-1)
  check(thirty !== undefined && before.minute >= L30_MINUTES, `no creature reaches L30 in the first ${L30_MINUTES} played minutes`, `L${before.top} still at minute ${before.minute}`)
  const best = [...game.party.creatures.values()].sort((a, b) => b.level - a.level).slice(0, 2)
  check(TOP_TIERS.has(FORMS[best[0].form].tier) && FORMS[best[1].form].tier !== 'H', 'her best creature at the end is tier F or A and the next is past hatchling', best.map((c) => `${c.form} ${FORMS[c.form].tier} L${c.level}`).join(', '))

  const types = new Set(game.log.map((e) => e.type))
  check([...types].every((t) => EVENTS.has(t)), 'every action the bot took is a PocketGame event in the log', [...types].sort().join(','))
  check(['challenge', 'sleep', 'town-talk', 'buy-slot', 'swimquest', 'vault-open', 'portal-cast', 'portal-enter', 'portal-travel'].every((t) => types.has(t)), 'the log holds the main line\'s events: challenge, sleep, town-talk, buy-slot, swimquest, vault-open, portal-cast, portal-enter, portal-travel')

  if (err === null) {
    game.save()
    const back = new PocketGame({ world, ground, rule, clock: new WorldClock(), save: store, bodies, cover, corrupt })
    const a = JSON.stringify(game.snapshot()), b = JSON.stringify(back.snapshot())
    check(a === b, 'the final save loads back into a game with the same snapshot', `${a.length} chars`)
    check(back.progress.guardians.size === game.progress.guardians.size && back.progress.unlocks.swim === true, 'the loaded game holds her beaten guardians and the swim', `${back.progress.guardians.size} guardians`)
  }
}
console.log(`  rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`)
console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
