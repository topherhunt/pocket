// The Vault and the portals (design/pocket/systems/v5-client.md §C): over the baked package the Vault stands in a snow room with no settlement far up the room graph; its door opens only at the door with the key and then grants the parasail and the portals; the portals are 3 a biome in distinct rooms, inert before and open after; the landmark meshes are two-draw Old Ones stone with glowing runes, and swap state.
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
import { APEXES, PORTAL_REACH_M, VAULT_REACH_M, doorLit, doorTouchers, installVault } from '../src/game/play/vault.js'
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
const newGame = () => new PocketGame({ world: { ...world, seed: 1 }, ground, rule, clock: new WorldClock(), save: { read: () => null, write() {} }, bodies, cover: coverAt })
const CLIFF = [{ top: 10 }, { top: 4 }]
const at = (game, p) => game.teleport(p.x, p.y, p.z)
// Six apexes tuned to her six and all but `leave` touched to the door.
function apexes(game, leave = 0) {
  game.party.syncSlots(7)
  const ids = APEXES.map((a) => game.party.add(a.form, 60, 80))
  game.party.setSix(ids)
  at(game, vault)
  for (const id of ids.slice(0, ids.length - leave)) game.apply({ type: 'door-touch', id })
  return ids
}
const mute = (f) => { const w = console.warn; console.warn = () => {}; try { return f() } finally { console.warn = w } }

{
  const game = newGame()
  const v = installVault(game)
  check(!v.vaultOpen() && !v.portalsOpen() && game.hop(...CLIFF).ok === false && game.hop(...CLIFF).why === 'death', 'before the Vault a 6 m drop is refused as death and the portals are inert', JSON.stringify(game.hop(...CLIFF)))
  at(game, { x: vault.x + 50, y: vault.y, z: vault.z })
  check(/m from the door/.test(throws(() => game.apply({ type: 'vault-open' }))), 'the door refuses from beyond reach')
  at(game, vault)
  check(!v.tryOpen() && /0 of 6 plates lit/.test(throws(() => game.apply({ type: 'vault-open' }))), 'at the door with no plate lit it stays shut and nothing is logged', `log ${game.log.filter((e) => e.type === 'vault-open').length}`)
  check(!game.progress.unlocks.parasail && !game.progress.unlocks.portals, 'a refused door grants neither unlock')
  const p0 = portals[0]
  at(game, p0)
  check(/inert/.test(throws(() => game.apply({ type: 'portal-enter', id: p0.id }))), 'an inert portal cannot be entered')
}

{
  const game = newGame()
  const v = installVault(game)
  check(APEXES.map((a) => a.biome).sort().join() === BIOMES.slice().sort().join(), 'the door has one plate per biome', APEXES.map((a) => a.form).join(', '))
  const starter = [...game.party.creatures.keys()][0]
  at(game, vault)
  check(/is no apex/.test(throws(() => game.apply({ type: 'door-touch', id: starter }))), 'a creature that is no apex cannot light a plate')
  const ids = apexes(game, 1)
  const last = ids.at(-1)
  check(v.nearVault() && VAULT_REACH_M > 0, 'she stands within reach of the door')
  check(/already lit/.test(throws(() => game.apply({ type: 'door-touch', id: ids[0] }))), 'a plate lights once')
  check(!doorLit(game) && !v.tryOpen() && /5 of 6/.test(throws(() => game.apply({ type: 'vault-open' }))), 'five plates lit do not open it')
  check(doorTouchers(game).join() === last, 'only the apex still to touch is offered')
  game.party.setSix(ids.slice(0, 5))
  check(/is not in her six/.test(throws(() => game.apply({ type: 'door-touch', id: last }))), 'an apex sealed outside her six cannot touch the door')
  game.party.setSix(ids)
  at(game, { x: vault.x + 50, y: vault.y, z: vault.z })
  check(/m from the door/.test(throws(() => game.apply({ type: 'door-touch', id: last }))), 'an apex cannot touch the door from beyond reach')
  at(game, vault)
  game.apply({ type: 'door-touch', id: last })
  check(doorLit(game) && game.host.quests.main.facts.apexes.length === 6, 'six touches light the door and tell the quest of six apexes', [...game.progress.touched].join())
  check(new Set(game.progress.save().touched).size === 6 && (() => { const q = newGame().progress; q.restore(game.progress.save()); return q.touched.size === 6 })(), 'the lit plates survive a save')
  check(v.tryOpen() === true, 'with all six lit, tryOpen opens it')
  check(game.host.quests.main.facts.doorOpened === true, 'opening it is the quest event')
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
  const game = newGame()
  const v = installVault(game)
  const scene = new THREE.Scene()
  const door = (g) => ({ plates: APEXES.map((a, i) => ({ biome: a.biome, layer: i })), pics: new THREE.DataArrayTexture(new Uint8Array(4 * 6), 1, 1, 6), touched: () => g.progress.touched })
  const hum = { started: [], stopped: [], start(id) { this.started.push(id) }, stop(id) { this.stopped.push(id) } }
  const lm = mountLandmarks({ THREE, scene, world, open: { vault: v.vaultOpen, portals: v.portalsOpen }, door: door(game), hum })
  check(lm.portals.size === portals.length && hum.started.length === portals.length, 'one doorway and one hum per portal', `${lm.portals.size} doorways, ${hum.started.length} hums`)
  const meshes = (o) => { const out = []; o.traverse((m) => { if (m.isMesh) out.push(m) }); return out }
  const stoneMeshes = meshes(lm.group).filter((m) => m.name !== 'pane')
  check(meshes(lm.vault).length === 4 && [...lm.portals.values()].every((g) => meshes(g).length === 2), 'the door is four draws, two leaves and their plates, and each portal two')
  const [leftLeaf] = lm.vault.userData.leaves
  const leafBox = new THREE.Box3().setFromObject(leftLeaf.children[0])
  const yAt = (mesh, x) => { const q = mesh.geometry.getAttribute('position'); let y = -Infinity; for (let i = 0; i < q.count; i++) if (Math.abs(q.getX(i) - x) < 0.2) y = Math.max(y, q.getY(i)); return y }
  check(yAt(leftLeaf.children[0], 5.5) > yAt(leftLeaf.children[0], 0) + 4 && leafBox.max.y > 13, 'a leaf rises from its outer edge to the peak along the split', `${yAt(leftLeaf.children[0], 0).toFixed(1)} -> ${yAt(leftLeaf.children[0], 5.5).toFixed(1)} m`)
  const lit = (t) => { let n = 0; for (let i = 0; i < t.image.data.length; i += 4) if (t.image.data[i] > 128) n++; return n / (t.image.data.length / 4) }
  const runeFrac = lit(lm.stone.door.emissiveMap)
  check(stoneMeshes.every((m) => m.material === lm.stone.door || m.material === lm.stone.portal) && [lm.stone.door, lm.stone.portal].every((s) => s.isMeshStandardMaterial && s.metalness === 0 && s.roughness >= 0.8 && s.color.getHSL({}).l < 0.45 && s.color.getHSL({}).s < 0.15 && s.vertexColors && s.map !== null), 'every Old Ones surface is dark-gray rough stone, not metal', `${stoneMeshes.length} stone meshes`)
  check([lm.stone.door, lm.stone.portal].every((s) => s.emissiveMap !== null && s.emissive.getHex() !== 0 && s.emissiveIntensity > 0) && runeFrac > 0.005 && runeFrac < 0.1, 'the stone glows only where its runes and cracks are', `${(runeFrac * 100).toFixed(1)}% of texels lit`)
  check(stoneMeshes.every((m) => m.geometry.getAttribute('uv') !== undefined && m.geometry.getAttribute('color') !== undefined), 'the stone geometry carries rune UVs and per-facet shade')
  const lmB = mountLandmarks({ THREE, scene: new THREE.Scene(), world, open: { vault: () => false, portals: () => false }, door: door(game) })
  check(lmB.stone.door.emissiveMap.image.data.every((b, i) => b === lm.stone.door.emissiveMap.image.data[i]) && meshes(lmB.vault)[0].geometry.getAttribute('position').array.every((p, i) => p === meshes(lm.vault)[0].geometry.getAttribute('position').array[i]), 'the stone is deterministic: two mounts build the same runes and facets')
  lmB.update(0, vault.x, vault.z); const humLow = lmB.stone.portal.emissiveIntensity
  lmB.update(2, vault.x, vault.z); const humHigh = lmB.stone.portal.emissiveIntensity
  check(humHigh > humLow + 0.3, 'an inert portal\'s runes pulse with its hum', `${humLow.toFixed(2)} -> ${humHigh.toFixed(2)}`)
  lmB.dispose()
  check(lm.vault.position.x === vault.x && lm.vault.position.z === vault.z, 'the door stands on the Vault site')
  const paneOf = (id) => lm.portals.get(id).getObjectByName('pane')
  lm.update(0.1, vault.x, vault.z)
  const inert = paneOf(portals[0].id).material
  const glow = lm.vault.userData.plates.uniforms.uGlow.value
  check(glow.every((x) => x === 0), 'all six plates start black')
  const ids = apexes(game, 5)
  lm.update(0.1, vault.x, vault.z)
  check(glow[0] === 1 && glow.slice(1).every((x) => x === 0), 'the touched plate glows and only it', [...glow].join())
  const pulses = []
  for (let i = 0; i < 12; i++) { lm.update(0.2, vault.x, vault.z); pulses.push(lm.vault.userData.plates.uniforms.uPulse.value) }
  check(Math.max(...pulses) - Math.min(...pulses) > 0.8, 'the glow pulses')
  for (const id of ids.slice(1)) game.apply({ type: 'door-touch', id })
  v.tryOpen()
  lm.update(0.1, vault.x, vault.z)
  check(paneOf(portals[0].id).material !== inert && leftLeaf.rotation.y > 0 && lm.vault.userData.leaves[1].rotation.y < 0, 'after the Vault the panes read as open and the leaves swing back')
  const far = [...lm.portals.values()].filter((g) => Math.hypot(g.position.x - vault.x, g.position.z - vault.z) > 300)
  lm.dispose()
  const lm2 = mountLandmarks({ THREE, scene, world, open: { vault: v.vaultOpen, portals: v.portalsOpen }, door: door(game), drawM: 300 })
  lm2.update(0.1, vault.x, vault.z)
  check(far.length > 0 && [...lm2.portals.values()].every((g) => g.visible === Math.hypot(g.position.x - vault.x, g.position.z - vault.z) <= 300), 'a portal farther than drawM from her is hidden, a nearer one drawn', `${far.length} far`)
  lm2.dispose()
  check(scene.children.length === 0 && hum.stopped.length === portals.length, 'dispose removes the landmarks and stops the hums')
}

// ---- the hermit's night
for (const [respect, kept] of [[80, true], [20, false]]) {
  const game = newGame()
  const starter = [...game.party.creatures.values()].find((c) => c.starter)
  starter.respect = respect
  game.host.night()
  check(game.clock.hour === 7 && game.host.quests.main.facts.kept === kept && game.party.creatures.has(starter.id) === kept, `a night at the hermit's at Respect ${respect} ends at morning with the starter ${kept ? 'kept' : 'left with him'}`)
}

console.log(failed === 0 ? 'check-game-vault: all ok' : `check-game-vault: ${failed} FAIL`)
process.exit(failed === 0 ? 0 : 1)
