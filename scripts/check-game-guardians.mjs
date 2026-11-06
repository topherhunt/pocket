// Guardians at the biome doors, headless over the baked package (design/pocket/systems/v5-client.md §C Guardians and locks; 00-requirements.md Guardians): the first biome door's guardian refuses passage, a scripted fight beats it, the door opens, and the win survives the save. A corrupted guardian is harder and untameable.
//
//   node scripts/check-game-guardians.mjs


import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { SpanWalk } from '../src/world/ground.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { ENGAGE_M, REARM_S, SEAL_M, guardRule, guardianRoster, sealWalkGround } from '../src/game/play/guardians.js'
import * as THREE from 'three'
import { bodyLook, createBodies, mountGuardianBodies } from '../src/game/world/bodies.js'
import { guardianExtras } from '../src/game/world/creatures.js'
import { tileName, tileOf } from '../src/world/format.js'
import { CLEARING } from '../src/pocket/clearing.js'
import { fighter, wildFighter } from '../src/pocket/stats.js'
import { starterForm } from '../src/v2/fight/party.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms

const pkg = readPackage()
const { world, tiles, cover } = pkg
const ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const coverAt = (x, z) => rasterAt(cover, x, z) / 255
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const newGame = (save = memory()) => new PocketGame({ world, ground, rule, clock: new WorldClock(), save, bodies, cover: coverAt, corrupt })

// ---- the roster
const roster = guardianRoster(world, bodies)
check(roster.length === world.content.guardians.length && roster.length > 0, `every guardian of the package has a creature: ${roster.length}`)
check(roster.every((g) => g.level === world.content.guardians.find((c) => c.id === g.id).level), 'a guardian keeps the level the content plan gave it')
const clean = roster.filter((g) => !g.corrupt).sort((a, b) => a.level - b.level)
const first = clean[0]
check(first !== undefined, `the first biome door is held by a clean guardian: ${first.form} L${first.level} ${first.tier} at door ${first.id} (room ${first.room} to ${first.beyond})`)

// ---- the door refuses passage until the win
const walk = new SpanWalk()
for (const t of tiles.values()) walk.addTile(t)
const game = newGame()
const { guardians } = game
sealWalkGround(walk, guardians)
const guarded = guardRule(rule)
const ctx = { swim: false, parasail: false }

// ---- a guardian on a tile not streamed in yet is not drawn: the renderer seats every extra on the ground, which throws there
const allListed = []
guardianExtras(guardians, ground, () => true).list(allListed)
check(allListed.length === roster.length, `every standing guardian is listed over resident ground: ${allListed.length}`)
const farTile = tileOf(first.x, first.z)
const without = new Map(tiles)
without.delete(tileName(farTile.i, farTile.j))
const partial = worldGround({ ...pkg, tiles: without })
const listed = []
guardianExtras(guardians, partial, () => true).list(listed)
check(listed.length > 0 && !listed.some((e) => e.id === first.id), `the guardian on the missing tile is left out, the others stay: ${listed.length} of ${roster.length}`)
check(listed.every((e) => partial.surface(e.x, e.z) !== undefined), 'the ground reads under every guardian still listed')

// Hops along the guardian -> door -> past-the-door line: [{ x, z, base, guarded }] as the plain rule and the guarded rule rule them.
function walkLine(g) {
  const pts = []
  const len = Math.hypot(g.door.x - g.x, g.door.z - g.z)
  for (let t = 0; t <= len; t += 0.5) pts.push([g.x + ((g.door.x - g.x) * t) / len, g.z + ((g.door.z - g.z) * t) / len])
  for (let t = 0.5; t <= SEAL_M + 2; t += 0.5) pts.push([g.door.x + g.dir.x * t, g.door.z + g.dir.z * t])
  const out = []
  let a = { ...walk.spanAt(g.x, g.z, g.y, {}) }
  for (const [x, z] of pts.slice(1)) {
    const b = walk.spanAt(x, z, a.top, {})
    if (b === null) break
    out.push({ x, z, sealed: b.sealed, base: rule.hop(a, b, ctx).ok, guarded: guarded.hop(a, b, ctx).ok })
    a = { ...b }
  }
  return out
}
const before = walkLine(first)
const refusedAt = before.find((s) => s.base && !s.guarded)
check(refusedAt !== undefined && refusedAt.sealed === first.id, `before the win the guarded rule refuses a step the plain rule allows, at the door's sealed half disc`, refusedAt ? `(${refusedAt.x.toFixed(1)}, ${refusedAt.z.toFixed(1)})` : `${before.length} steps scanned, none refused`)
check(before.every((s) => s.base === s.guarded || s.sealed >= 0), 'the guarded rule differs from the plain rule only inside a sealed disc')
check(guardians.sealedAt(first.door.x - first.dir.x * 2, first.door.z - first.dir.z * 2) === -1, 'the room side of the door, where the guardian stands, is not sealed')

// ---- the guardian challenges her
game.teleport(first.x, first.y, first.z)
check(guardians.due() === first.id, `standing at the guardian, it is due to challenge her (reach ${ENGAGE_M} m)`)
game.teleport(first.x + 40 * first.dir.x, first.y, first.z + 40 * first.dir.z)
check(guardians.due() === null, 'forty metres off, no guardian is due')
let err = null
try { game.challenge(first.id) } catch (e) { err = e }
check(err !== null && err.message.includes('engage reach'), 'a challenge from out of reach is refused', err ? err.message : 'no throw')

// ---- a fled fight leaves it standing and not due until it re-arms
game.teleport(first.x, first.y, first.z)
game.challenge(first.id)
const enc = game.fight.enc
check(game.fight.on && enc.guardian === first.id && enc.pack[0].form === first.form && enc.pack[0].level === first.level, 'the challenge begins a fight with the guardian at its level')
check(game.fight.session.view().buttons.find((b) => b.id === 'tame').enabled === false, 'a guardian cannot be tamed')
game.press('flee')
const you = () => ({ x: game.player.x, z: game.player.z, headY: 1.7, standY: 1.7 })
for (let n = 0; n < 200 && game.fight.on; n++) {
  if (game.fight.session.mode === 'over') game.press('done')
  else game.fight.update(0.1, you())
}
check(!game.fight.on && !guardians.beaten(first.id), 'fleeing ends the fight without the win')
game.teleport(first.x, first.y, first.z) // the flight may have blacked her out and sent her home
check(guardians.due() === null, 'a guardian she fled does not challenge again at once')
game.clock.advance(REARM_S + 1)
check(guardians.due() === first.id, `after ${REARM_S} s it challenges again`)

// ---- the scripted win
const starter = starterForm(world.seed)
game.slots(2)
game.party.add(starter, 100, 50)
const full = game.health.hp
const pressesBefore = game.log.filter((e) => e.type === 'press').length
game.challenge(first.id)
const session = game.fight.session
let presses = 0
for (; presses < 400 && game.fight.on; presses++) {
  const buttons = session.view().buttons.filter((b) => b.enabled)
  const pick = session.mode === 'over' ? buttons.find((b) => b.id === 'done') : buttons.find((b) => b.id.startsWith('tgt:')) ?? buttons.find((b) => b.id.startsWith('move:')) ?? buttons.find((b) => b.id === 'hold') ?? buttons.find((b) => b.id === 'fill' || b.id.startsWith('in:')) ?? buttons.find((b) => b.id === 'brace')
  if (pick === undefined) throw new Error(`stuck in mode ${session.mode}: ${JSON.stringify(buttons.map((b) => b.id))}`)
  game.press(pick.id)
}
console.log(`  fight: ${presses} presses, winner ${session.result.winner}, hp ${full} -> ${game.health.hp}`)
check(!game.fight.on && session.result.winner === 'players', 'the scripted fight beats the guardian')
check(guardians.beaten(first.id) && game.progress.guardians.has(first.id), 'progress records the guardian as beaten')
const opened = world.content.locks.filter((l) => l.kind === 'guardian' && l.edge === first.edge)
check(opened.length > 0 && opened.every((l) => game.progress.isOpen(l.id)), `its door's guardian lock opens: ${opened.map((l) => l.id).join()}`)
check(guardians.sealedAt(first.door.x + first.dir.x * 2, first.door.z + first.dir.z * 2) === -1, 'the half disc past the door is no longer sealed')
const after = walkLine(first)
check(after.length === before.length && after.every((s) => s.base === s.guarded) && after.every((s) => s.sealed === -1), 'after the win the guarded rule agrees with the plain rule on the whole line, door included')
check(guardians.due() === null, 'a beaten guardian does not challenge again')
check(game.log.filter((e) => e.type === 'press').length - pressesBefore === presses, 'every button of the fight is one event in the log', `${presses} presses`)

// ---- the win survives the save
game.save()
const again = newGame(game.store)
const g2 = again.guardians
check(g2.beaten(first.id) && again.progress.isOpen(opened[0].id), 'a new game loaded from the save has the guardian beaten and its lock open')
check(g2.sealedAt(first.door.x + first.dir.x * 2, first.door.z + first.dir.z * 2) === -1 && g2.sealedAt(clean[1].door.x + clean[1].dir.x * 2, clean[1].door.z + clean[1].dir.z * 2) === clean[1].id, 'after the load only the beaten door is open')

// ---- corrupted guardians are harder
const bad = roster.filter((g) => g.corrupt)
check(bad.length > 0, `the package has corrupted guardians: ${bad.length} of ${roster.length}`)
for (const g of bad.slice(0, 3)) {
  const hard = wildFighter({ id: 'x', form: g.form, level: g.level, corrupt: true }), easy = fighter('x', g.form, g.level)
  check(hard.maxHp === 2 * easy.maxHp && hard.might === 2 * easy.might && hard.guard === 2 * easy.guard, `corrupt guardian ${g.id} (${g.form} L${g.level}) doubles the stats of the same creature clean`, `hp ${hard.maxHp} vs ${easy.maxHp}, might ${hard.might.toFixed(1)} vs ${easy.might.toFixed(1)}`)
  const twin = roster.find((q) => q.form === g.form && !q.corrupt)
  if (twin !== undefined) check(Math.abs(g.size / twin.size - (CLEARING.size * (1 + 0.01 * (g.level - 1))) / (1 + 0.01 * (twin.level - 1))) < 1e-9, `corrupt guardian ${g.id} is ${CLEARING.size}x bigger than its level makes it`)
}
const badLook = bodyLook(bad[0].elements, true), cleanLook = bodyLook(first.elements, false)
check(badLook.color === 0x050505 && badLook.emissive !== 0 && cleanLook.emissive === 0 && cleanLook.color !== badLook.color, 'a corrupted body is black with a red glow, a clean one tinted by its element')
const g3 = newGame()
g3.teleport(bad[0].x, bad[0].y, bad[0].z)
g3.challenge(bad[0].id)
const s3 = g3.fight.session
check(s3.fight.corrupt === true && s3.enc.corrupt !== null, 'a corrupted guardian fight is a corrupt fight')
const tame = s3.view().buttons.find((b) => b.id === 'tame')
check(tame.enabled === false, 'a corrupted guardian cannot be tamed')
const foe = [...s3.fight.creatures.values()].find((c) => c.side === 'wild')
check(foe.level === bad[0].level && foe.maxHp === 2 * fighter('x', bad[0].form, bad[0].level).maxHp, 'the fight enrols the corrupted guardian at its planned level and doubled stats', `L${foe.level} hp ${foe.maxHp}`)

// ---- the placeholder bodies stand at their doors and vanish when beaten
const scene = new THREE.Scene()
const body = createBodies(THREE)
const view = mountGuardianBodies({ scene, bodies: body, roster, beaten: (id) => game.progress.guardians.has(id) })
view.sync(first.x, first.z)
const mesh = scene.children[roster.findIndex((g) => g.id === first.id)]
check(scene.children.length === roster.length && roster.every((g, i) => Math.hypot(scene.children[i].position.x - g.x, scene.children[i].position.z - g.z) < 1e-9), 'one body stands at each guardian\'s place')
check(mesh.visible === false && roster.filter((g) => g.id !== first.id).every((g) => scene.children[roster.indexOf(g)].visible), 'only the beaten guardian\'s body is hidden')
const badMesh = scene.children[roster.findIndex((g) => g.corrupt)]
check(badMesh.material.color.getHex() === 0x050505 && badMesh.material.emissive.getHex() !== 0, 'the corrupted guardian\'s body is black and glowing')
view.dispose()
const near = mountGuardianBodies({ scene, bodies: body, roster, beaten: () => false, drawM: 100 })
near.sync(first.x, first.z)
check(roster.every((g, i) => scene.children[i].visible === Math.hypot(g.x - first.x, g.z - first.z) <= 100), 'a body farther than drawM from her is hidden, a nearer one drawn')
near.dispose(); body.dispose()

// ---- wild creatures in the goo fight as corrupt
const inGoo = game.wild.corruptAt !== null
let gooPoint = null
for (let i = 0; i < corrupt.w && gooPoint === null; i++) for (let j = 0; j < corrupt.h; j++) if (corrupt.data[j * corrupt.w + i] === 255) { gooPoint = [corrupt.x0 + (i + 0.5) * corrupt.cell, corrupt.z0 + (j + 0.5) * corrupt.cell]; break }
const zone = game.wild.corruptAt(...gooPoint)
check(inGoo && zone !== null, `corrupt.bin goo at (${gooPoint.map((v) => v.toFixed(0))}) makes WildWorld.corruptAt answer a zone`, zone ? zone.id : 'null')
check(game.wild.corruptAt(world.places.spawn.x, world.places.spawn.z) === null, 'the opening cove is clean')

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
