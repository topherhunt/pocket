// The Vault and the portals (design/pocket/systems/v5-client.md §C): over the baked package the Vault stands in a snow room with no settlement far up the room graph; its door opens only at the door with the key and then grants the parasail and the portals; the portals are 3 a biome in distinct rooms, inert before and open after; the landmark meshes build and swap state.
//
//   node scripts/check-game-vault.mjs

import { readFileSync } from 'node:fs'
import THREE from '../src/three-instance.js'
import { readPackage } from './lib/world-package.mjs'
import { tileName } from '../src/world/format.js'
import { rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { siteTiles, worldGround } from '../src/game/play/adapter.js'
import { PORTAL_REACH_M, VAULT_REACH_M, installVault } from '../src/game/play/vault.js'
import { mountLandmarks } from '../src/game/world/landmarks.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const throws = (f) => { try { f(); return null } catch (e) { return e.message } }

const pkg = readPackage()
const { world, manifest, tiles, cover } = pkg
const { vault, portals, towns, settlements } = world.places
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms

// ---- siting, from the graph alone
const { rooms, start, edges } = world.graph
const adj = new Map(rooms.map((r) => [r.id, new Set()]))
for (const e of edges) { adj.get(e.a).add(e.b); adj.get(e.b).add(e.a) } // r.exits also names rooms that are not baked
const hops = new Map([[start, 0]])
for (const queue = [start]; queue.length;) { const a = queue.shift(); for (const b of adj.get(a)) if (!hops.has(b)) { hops.set(b, hops.get(a) + 1); queue.push(b) } }
const maxHops = Math.max(...hops.values())
const roomOf = new Map(rooms.map((r) => [r.id, r]))
const settled = new Set([...towns, ...settlements].map((s) => s.room))
check(vault !== null, 'the package has a Vault')
check(roomOf.get(vault.room).biome === 'snow', 'the Vault is in a snow room', `room ${vault.room} is ${roomOf.get(vault.room).biome}`)
check(!settled.has(vault.room), 'no town or settlement shares the Vault\'s room')
check(hops.get(vault.room) / maxHops >= 0.55, 'the Vault is at least 0.55 of the longest room distance from the start', `${hops.get(vault.room)} of ${maxHops} hops`)

const byBiome = new Map()
for (const p of portals) byBiome.set(p.biome, [...(byBiome.get(p.biome) ?? []), p])
const BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
check(BIOMES.every((b) => (byBiome.get(b) ?? []).length === 3), 'every biome has exactly 3 portals', BIOMES.map((b) => `${b} ${(byBiome.get(b) ?? []).length}`).join(', '))
check(BIOMES.every((b) => new Set(byBiome.get(b).map((p) => p.room)).size === 3), 'a biome\'s 3 portals stand in 3 distinct rooms')
check(portals.every((p) => roomOf.get(p.room).biome === p.biome), 'each portal stands in a room of its own biome')

// ---- the rules, on a game over the ground
const sited = new Map(siteTiles(world, manifest).map((t) => [tileName(t.i, t.j), tiles.get(tileName(t.i, t.j))]))
const ground = worldGround({ world, manifest, tiles: sited })
const coverAt = (x, z) => rasterAt(cover, x, z) / 255
const YES = () => true
const newGame = (key) => new PocketGame({ world: { ...world, seed: 1 }, ground, rule, clock: new WorldClock(), save: { read: () => null, write() {} }, bodies, cover: coverAt, ...(key === undefined ? {} : { vaultKey: key }) })
const CLIFF = [{ top: 10 }, { top: 4 }]
const at = (game, p) => game.teleport(p.x, p.y, p.z)
const mute = (f) => { const w = console.warn; console.warn = () => {}; try { return f() } finally { console.warn = w } }

{
  const game = newGame()
  const v = installVault(game)
  check(!v.vaultOpen() && !v.portalsOpen() && game.hop(...CLIFF).ok === false && game.hop(...CLIFF).why === 'death', 'before the Vault a 6 m drop is refused as death and the portals are inert', JSON.stringify(game.hop(...CLIFF)))
  at(game, { x: vault.x + 50, y: vault.y, z: vault.z })
  check(/m from the door/.test(throws(() => game.apply({ type: 'vault-open' }))), 'the door refuses from beyond reach')
  at(game, vault)
  check(!v.tryOpen() && /without the key/.test(throws(() => game.apply({ type: 'vault-open' }))), 'at the door without the key it stays shut and nothing is logged', `log ${game.log.filter((e) => e.type === 'vault-open').length}`)
  check(!game.progress.unlocks.parasail && !game.progress.unlocks.portals, 'a refused door grants neither unlock')
  const p0 = portals[0]
  at(game, p0)
  check(/inert/.test(throws(() => game.apply({ type: 'portal-enter', id: p0.id }))), 'an inert portal cannot be entered')
}

{
  const game = newGame(YES)
  const v = installVault(game, { key: YES })
  at(game, vault)
  check(v.nearVault() && VAULT_REACH_M > 0, 'she stands within reach of the door')
  check(v.tryOpen() === true, 'with the key at the door, tryOpen opens it')
  check(game.progress.unlocks.parasail && game.progress.unlocks.portals && v.vaultOpen() && v.portalsOpen(), 'opening the Vault grants the parasail and the portals')
  check(game.hop(...CLIFF).ok === true, 'after the Vault the same 6 m drop is allowed', JSON.stringify(game.hop(...CLIFF)))
  check(/already open/.test(throws(() => game.apply({ type: 'vault-open' }))), 'the door opens once')
  check(game.log.filter((e) => e.type === 'vault-open').length === 1, 'the opening is one logged event')
  const p0 = portals[0]
  at(game, { x: p0.x + 30, y: p0.y, z: p0.z })
  check(v.nearPortal() === null && v.tryEnter() === null, 'away from every portal nothing is entered')
  at(game, p0)
  check(v.nearPortal().id === p0.id && PORTAL_REACH_M > 0, 'standing at a portal finds it')
  const r = mute(() => v.tryEnter())
  check(r.realm === false && r.why === 'portal realm not built', 'entering an open portal reports the realm unbuilt', JSON.stringify(r))
  check(game.log.some((e) => e.type === 'portal-enter' && e.id === p0.id), 'the entry is a logged event, not silent')
  const saved = game.snapshot()
  check(saved.unlocks.parasail && saved.unlocks.portals, 'the unlocks are in the save')
}

// ---- the meshes
{
  const game = newGame(YES)
  const v = installVault(game, { key: YES })
  const scene = new THREE.Scene()
  let alloys = 0
  const hum = { started: [], stopped: [], start(id) { this.started.push(id) }, stop(id) { this.stopped.push(id) } }
  const lm = mountLandmarks({ THREE, scene, world, open: { vault: v.vaultOpen, portals: v.portalsOpen }, alloy: () => { alloys++; return new THREE.MeshBasicMaterial({ color: 0x111111 }) }, hum })
  check(lm.portals.size === portals.length && hum.started.length === portals.length, 'one doorway and one hum per portal', `${lm.portals.size} doorways, ${hum.started.length} hums`)
  check(alloys === portals.length + 4, 'every alloy surface comes from the swappable alloy()', `${alloys} materials`)
  check(lm.vault.position.x === vault.x && lm.vault.position.z === vault.z, 'the door stands on the Vault site')
  const paneOf = (id) => lm.portals.get(id).getObjectByName('pane')
  lm.update(0.1)
  const inert = paneOf(portals[0].id).material
  const slab0 = lm.vault.userData.slab.position.y
  at(game, vault); v.tryOpen()
  lm.update(0.1)
  check(paneOf(portals[0].id).material !== inert && lm.vault.userData.slab.position.y < slab0, 'after the Vault the panes read as open and the slab sinks')
  lm.dispose()
  check(scene.children.length === 0 && hum.stopped.length === portals.length, 'dispose removes the landmarks and stops the hums')
}

console.log(failed === 0 ? 'check-game-vault: all ok' : `check-game-vault: ${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
