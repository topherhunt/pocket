// Fast travel through portals (design/pocket/systems/v5-client.md §C Portals; 00-requirements.md Portals): a creature that casts a move of the element and the type on a portal's seal opens it for good; an opened portal leads into the travelspace, a 1/20 miniature of the island, and from there to any opened portal. Rules over the baked package (wrong element refuses, the right one opens for good and survives a save, entry and travel are refused until opened, a landing is standable ground beside the portal, the wild does not step in the travelspace, twins stay identical), then the model and its meshes (triangle and draw budget, doorways on the model).
//
//   node scripts/check-game-portals.mjs

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import THREE from '../src/three-instance.js'
import { readPackage } from './lib/world-package.mjs'
import { decodeMesh, dequantize } from '../src/world/mesh.js'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { LAND_M, PORTAL_REACH_M, SEALS, SPACE, casters, landing, nearPortal, sealMove, sealOf, toSpace } from '../src/game/play/portals.js'
import { FORMS, MOVES } from '../src/pocket/stats.js'
import { typeOf } from '../src/pocket/moves.js'
import { buildModel, modelGround, modelHeight, modelTriangles } from '../src/game/world/travel-model.js'
import { DOOR_R, mountTravelspace } from '../src/game/world/travelspace.js'
import { RUNE_COLOR } from '../src/game/world/landmarks.js'
import { splitPortal } from '../src/game/world/portal-door.js'
import { readGlbChunks } from '../tools/tripo-pack.mjs'
import { readAccessor } from '../tools/props/gen/delight.mjs'
import { Progress } from '../src/game/play/progress.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const throws = (f) => { try { f(); return null } catch (e) { return e.message } }

const pkg = readPackage()
const { world } = pkg
const { portals } = world.places
const bodies = JSON.parse(readFileSync(resolve(import.meta.dirname, '../public/creatures/roster/roster.json'), 'utf8')).forms
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const ground = worldGround(pkg)
const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
const memory = (text = null) => ({ read: () => text, write: (s) => { text = s }, text: () => text })
const make = (save = memory()) => new PocketGame({ world: { ...world, seed: 1 }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save, bodies, cover, corrupt })
const at = (g, p) => g.teleport(p.x, p.y, p.z)

// ---- the seals
const { doors: planned } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../design/pocket/architecture/portal-doors.json'), 'utf8'))
const pair = (s) => `${s.element} ${s.type}`, answers = (seal) => Object.values(MOVES).filter((m) => pair({ element: m.element, type: typeOf(m) }) === pair(seal))
check(portals.length === Object.values(SEALS).flatMap(Object.keys).length && new Set(portals.map((p) => pair(sealOf(p)))).size === portals.length, `each of the ${portals.length} portals has a seal, and no two ask for the same pair`)
check(portals.every((p) => RUNE_COLOR[sealOf(p).element] !== undefined && planned.some((d) => d.biome === p.biome && pair(d) === pair(sealOf(p)))), 'every seal is one planned for its biome, and its element has a glow colour', portals.filter((p) => !planned.some((d) => d.biome === p.biome && pair(d) === pair(sealOf(p)))).map((p) => p.id).join())
const thin = portals.filter((p) => answers(sealOf(p)).length < 2 || !Object.values(FORMS).some((f) => sealMove(f, sealOf(p)) !== null))
check(thin.length === 0, 'at least two moves answer every seal, and some creature starts out knowing one', thin.map((p) => `${p.id} ${pair(sealOf(p))}`).join())
check(/no seal/.test(throws(() => sealOf({ id: 'portal0', biome: 'forest' }))), 'a portal the table does not know throws')

// A door some creature can open, and for each of its symbols a creature whose moves answer that one alone; each is added to `g` at a level that is not spent.
const formOf = (seal, test) => Object.keys(FORMS).find((n) => sealMove(FORMS[n], seal) === null && FORMS[n].moves.some((m) => test(MOVES[m])))
const halvesOf = (seal) => [['element', (m) => m.element === seal.element && typeOf(m) !== seal.type], ['type', (m) => m.element !== seal.element && typeOf(m) === seal.type]].map(([name, test]) => ({ name, test, form: formOf(seal, test) }))
const door = portals.find((p) => halvesOf(sealOf(p)).every((h) => h.form !== undefined)), seal = sealOf(door)
const RIGHT = Object.keys(FORMS).find((f) => sealMove(FORMS[f], seal) !== null)
const give = (g, form) => { g.party.syncSlots(7); return g.party.add(form, 30, 80) }

// ---- casting
{
  const g = make()
  const right = give(g, RIGHT), halves = halvesOf(seal).map(({ name, test, form }) => { const id = give(g, form); return { name, id, move: g.party.get(id).moves.find((m) => test(MOVES[m])) } })
  const wrong = halves[0].id, rightMove = sealMove(g.party.get(right), seal)
  at(g, { x: door.x + 40, y: door.y, z: door.z })
  check(/reach/.test(throws(() => g.apply({ type: 'portal-cast', id: door.id, creature: right, move: rightMove }))), 'a cast from beyond reach is refused')
  at(g, door)
  const before = g.log.length
  check(nearPortal(g).id === door.id && PORTAL_REACH_M > 0, 'standing at a portal finds it')
  check(casters(g, door).map((c) => c.id).join() === right, 'only the creature that knows a move of both symbols can cast', casters(g, door).map((c) => c.id).join())
  for (const { name, id, move } of halves) check(throws(() => g.apply({ type: 'portal-cast', id: door.id, creature: id, move })) === `portal-cast: ${move} is ${MOVES[move].element} ${typeOf(MOVES[move])}, the seal of ${door.id} asks for ${pair(seal)}`, `a move with only the right ${name} is refused, and the refusal names both pairs`, move)
  check(/does not know/.test(throws(() => g.apply({ type: 'portal-cast', id: door.id, creature: wrong, move: rightMove }))), 'a move the creature does not know is refused')
  check(/no creature/.test(throws(() => g.apply({ type: 'portal-cast', id: door.id, creature: 'm999', move: rightMove }))), 'a creature that is not hers is refused')
  g.party.get(right).hp = 0
  check(/spent/.test(throws(() => g.apply({ type: 'portal-cast', id: door.id, creature: right, move: rightMove }))), 'a spent creature cannot cast')
  g.party.get(right).hp = g.party.get(right).maxHp
  check(g.log.length === before && !g.progress.portals.has(door.id), 'every refusal logged nothing and opened nothing')
  const purse = JSON.stringify(g.purse), hp = g.party.get(right).hp
  g.apply({ type: 'portal-cast', id: door.id, creature: right, move: rightMove })
  check(g.progress.portals.has(door.id) && g.progress.portals.size === 1, 'the right element and type open the portal and only it')
  check(JSON.stringify(g.purse) === purse && g.party.get(right).hp === hp, 'casting costs nothing')
  check(/already open/.test(throws(() => g.apply({ type: 'portal-cast', id: door.id, creature: right, move: rightMove }))), 'an open portal is not cast at again')
  g.save()
  const text = g.store.text()
  check(JSON.parse(text).portals.join() === door.id, 'the open portal is in the save')
  const resumed = make(memory(text))
  check(resumed.progress.portals.has(door.id) && resumed.progress.portals.size === 1, 'the portal stays open after save and resume')
  check(!('portals' in g.progress.unlocks) && !g.progress.unlocks.parasail, 'portals are not a Vault unlock, and nothing else was granted')
  const p = new Progress(); p.restore(g.progress.save())
  check(p.portals.has(door.id), 'Progress round-trips the portal set')
}

// ---- entering, travelling, leaving
{
  const g = make()
  const caster = give(g, RIGHT), move = sealMove(g.party.get(caster), seal)
  at(g, door)
  check(/not open/.test(throws(() => g.apply({ type: 'portal-enter', id: door.id }))), 'entry is refused until the portal is opened')
  check(/not in the travelspace/.test(throws(() => g.apply({ type: 'portal-travel', to: door.id }))), 'travel is refused outside the travelspace')
  g.apply({ type: 'portal-cast', id: door.id, creature: caster, move })
  at(g, { x: door.x + 40, y: door.y, z: door.z })
  check(/reach/.test(throws(() => g.apply({ type: 'portal-enter', id: door.id }))), 'entry is refused from beyond reach')
  at(g, door)
  g.apply({ type: 'portal-enter', id: door.id })
  const s = toSpace(door.x, door.z)
  check(g.travel !== null && g.travel.from === door.id && Math.hypot(g.player.x - s.x, g.player.z - s.z) < 1e-6, 'entering puts her in the travelspace at the portal\'s real position / 20', `${g.player.x.toFixed(2)}, ${g.player.z.toFixed(2)}`)
  check(/travelspace/.test(throws(() => g.apply({ type: 'portal-enter', id: door.id }))) && /travelspace/.test(throws(() => g.apply({ type: 'portal-cast', id: door.id, creature: caster, move }))), 'in the travelspace there is no entering or casting')
  const closed = portals.find((p) => p.id !== door.id)
  check(/not open/.test(throws(() => g.apply({ type: 'portal-travel', to: closed.id }))), 'travel to an unopened portal is refused')
  check(g.travel !== null, 'a refused travel leaves her in the travelspace')

  // the save made in the travelspace returns her beside the entry portal
  g.save()
  const back = landing(g, door.id)
  const saved = JSON.parse(g.store.text())
  check(Math.abs(saved.pos.x - back.x) < 1e-9 && Math.abs(saved.pos.z - back.z) < 1e-9 && Math.hypot(saved.pos.x - door.x, saved.pos.z - door.z) <= LAND_M + 1e-6 && !('travel' in saved), 'a save made in the travelspace puts her beside the entry portal, and the travelspace is never saved')
  const resumed = make(memory(g.store.text()))
  check(resumed.travel === null && Math.hypot(resumed.player.x - door.x, resumed.player.z - door.z) <= LAND_M + 1e-6, 'resuming it loads her on the island beside the portal')

  // no wild notices her there: the wild, a control game on the island at the same portal, and a fight at the door
  const control = make()
  at(control, door)
  const dump = JSON.stringify(g.wild.dump())
  for (let i = 0; i < 120; i++) { g.apply({ type: 'tick', dt: 1 }); control.apply({ type: 'tick', dt: 1 }) }
  check(JSON.stringify(g.wild.dump()) === dump && !g.fight.on && g.travel !== null, 'no wild creature steps, notices her or starts a fight in the travelspace over 120 s')
  check(JSON.stringify(control.wild.dump()) !== dump || control.fight.on, 'the same two minutes at the door on the island do move the wild, so that check can fail')

  const open = g.progress.portals
  g.apply({ type: 'portal-travel', to: door.id })
  const land = { x: g.player.x, y: g.player.y, z: g.player.z }
  check(g.travel === null, 'travel to an opened portal leaves the travelspace')
  const d = Math.hypot(land.x - door.x, land.z - door.z)
  check(Math.abs(d - LAND_M) < 1e-6 && ground.standable(door.room)(land.x, land.z) === land.y, 'she lands on standable ground beside the portal', `${d.toFixed(2)} m, y ${land.y.toFixed(2)}`)
  check(open.has(door.id) && g.log.map((e) => e.type).filter((t) => t.startsWith('portal')).join() === 'portal-cast,portal-enter,portal-travel', 'the three events are logged in order, the refused ones not')
}

// ---- landing beside every portal, from the rules
{
  const g = make()
  const bad = []
  for (const p of portals) { try { const l = landing(g, p.id); if (ground.standable(p.room)(l.x, l.z) !== l.y || Math.abs(Math.hypot(l.x - p.x, l.z - p.z) - LAND_M) > 1e-6) bad.push(p.id) } catch (e) { bad.push(`${p.id}: ${e.message}`) } }
  check(bad.length === 0, `all ${portals.length} portals have standable ground ${LAND_M} m beside them`, bad.join('; '))
}

// ---- twins: A is played, B is fed A's JSON-round-tripped log
{
  const A = make(), B = make()
  const caster = give(A, RIGHT), move = sealMove(A.party.get(caster), seal)
  give(B, RIGHT)
  const state = (g) => JSON.stringify({ player: g.player, travel: g.travel, portals: [...g.progress.portals], wild: g.wild.dump(), save: g.snapshot() })
  at(A, door)
  A.apply({ type: 'portal-cast', id: door.id, creature: caster, move })
  A.apply({ type: 'portal-enter', id: door.id })
  A.apply({ type: 'tick', dt: 5 })
  A.apply({ type: 'move', x: A.player.x + 1, y: A.player.y, z: A.player.z + 1, yaw: 0.5 })
  A.apply({ type: 'portal-travel', to: door.id })
  const log = JSON.parse(JSON.stringify(A.log))
  for (const ev of log) B.apply(ev)
  check(state(A) === state(B), 'a twin fed the log of cast, enter, move and travel ends byte-identical', `${log.length} events`)
  const C = make(); give(C, RIGHT)
  for (const ev of log.filter((e) => e.type !== 'portal-travel')) C.apply(ev)
  check(state(C) !== state(A) && C.travel !== null, 'a twin that misses the travel diverges, so the comparison can fail')
}

// ---- the shipped portal's door parts from its frame
{
  const { json, bin } = readGlbChunks('public/gen-props/portal-split-hex.glb')
  const prim = json.meshes[0].primitives[0], whole = new THREE.BufferGeometry()
  whole.setAttribute('position', new THREE.BufferAttribute(readAccessor(json, bin, prim.attributes.POSITION), 3))
  whole.setIndex(new THREE.BufferAttribute(readAccessor(json, bin, prim.indices), 1))
  const { frame, door: slab } = splitPortal(whole)
  check(frame.getIndex().count + slab.getIndex().count === whole.getIndex().count, 'every triangle of the portal is in its frame or its door', `${frame.getIndex().count / 3} + ${slab.getIndex().count / 3}`)
  // a ray at the door from the front and the back meets the door first; one at a jamb or the lintel meets the frame
  const meshes = [frame, slab].map((g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })))
  const first = (x, y, side) => new THREE.Raycaster(new THREE.Vector3(x, y, side), new THREE.Vector3(0, 0, -side)).intersectObjects(meshes)[0]?.object
  const wrong = (points, want) => points.flatMap(([x, y]) => [1, -1].filter((s) => first(x, y, s) !== want).map((s) => `${x},${y},${s}`))
  const doorAt = [], frameAt = [[0, 0.42], [-0.15, 0.28], [0.15, 0.28]]
  for (let y = -0.46; y < 0.31; y += 0.0371) { for (let x = -0.155; x < 0.16; x += 0.031) if (Math.abs(x) + y < 0.3) doorAt.push([x, y]); if (y < 0.1) frameAt.push([-0.24, y], [0.24, y]) }
  check(wrong(doorAt, meshes[1]).length === 0, `the door fills the opening on both sides, ${doorAt.length} points`, wrong(doorAt, meshes[1]).slice(0, 5).join(' '))
  check(wrong(frameAt, meshes[0]).length === 0, `the jambs and lintel stay with the frame, ${frameAt.length} points`, wrong(frameAt, meshes[0]).slice(0, 5).join(' '))
}

// ---- the model and its meshes
{
  const mesh = decodeMesh(new Uint8Array(readFileSync(`${pkg.base}/far.mesh`)))
  const model = buildModel({ ...dequantize(mesh), index: mesh.index }, pkg.manifest.bounds)
  const tris = modelTriangles(model)
  check(tris < 20000, `the island model is ${tris} triangles, under 20000`)
  const land = model.h.reduce((n, h) => n + (h > 0 ? 1 : 0), 0)
  check(land > 200 && Math.max(...model.h) > 1, `the model holds the island: ${land} land points, highest ${Math.max(...model.h).toFixed(1)} m`)
  const sx = (x) => x / SPACE.scale + SPACE.x, sz = (z) => z / SPACE.scale + SPACE.z
  check(portals.every((p) => { const s = toSpace(p.x, p.z); return s.x > model.ox && s.x < model.ox + model.nx * model.cell && s.z > model.oz && s.z < model.oz + model.nz * model.cell && sx(p.x) === s.x && sz(p.z) === s.z }), 'every portal stands inside the model at its real x, z over 20')
  const { walk, bounds } = modelGround(model)
  // a column stands at each whole metre, so its top is the drawn height there, not at the portal's own spot up to 0.7 m away
  const off = portals.map((p) => { const s = toSpace(p.x, p.z), cell = {}; return walk.spanAt(s.x, s.z, undefined, cell) === null ? Infinity : Math.abs(cell.top - modelHeight(model, Math.round(s.x), Math.round(s.z))) })
  check(Math.max(...off) < 0.001 && bounds.x0 > model.ox && bounds.z1 < model.oz + model.nz * model.cell, 'she walks the model: the column under every portal is topped at the drawn height, and the rim bounds her', `${off.length} portals, ${Math.max(...off).toFixed(4)} m off at most`)
  const scene = new THREE.Scene()
  const opened = new Set()
  const ts = mountTravelspace({ THREE, scene, world, model, opened: () => opened })
  const draws = (o) => { let n = 0; o.traverse((m) => { if (m.isMesh) n++ }); return n }
  ts.update(false)
  check(ts.group.visible === false, 'the travelspace is hidden while she is on the island')
  ts.update(true)
  check(ts.group.visible && draws(ts.group) === 2 && ts.draws === 2, 'the travelspace is two draws, the terrain and every doorway together')
  const doors = ts.group.getObjectByName('doorways')
  const shut = Float32Array.from(doors.geometry.getAttribute('color').array)
  const doorTris = doors.geometry.getAttribute('position').count / 3
  check(tris + doorTris < 20000, `terrain and ${portals.length} doorways are ${tris + doorTris} triangles, under 20000`)
  const pos = doors.geometry.getAttribute('position')
  const near = (p) => { const s = toSpace(p.x, p.z); let n = 0; for (let v = 0; v < pos.count; v++) if (Math.hypot(pos.getX(v) + model.ox - s.x, pos.getZ(v) + model.oz - s.z) <= DOOR_R + 0.01) n++; return n }
  check(portals.every((p) => near(p) > 0), 'a doorway stands at every portal')
  const lowest = (p) => { const s = toSpace(p.x, p.z); let y = Infinity; for (let v = 0; v < pos.count; v++) if (Math.hypot(pos.getX(v) + model.ox - s.x, pos.getZ(v) + model.oz - s.z) <= DOOR_R + 0.01) y = Math.min(y, pos.getY(v)); return y }
  check(portals.every((p) => { const s = toSpace(p.x, p.z); return Math.abs(lowest(p) - modelHeight(model, s.x, s.z)) <= DOOR_R + 0.01 }), 'every doorway stands on the model\'s ground')
  opened.add(door.id)
  ts.update(true)
  const lit = ts.group.getObjectByName('doorways').geometry.getAttribute('color').array
  const brighter = (() => { let a = 0, b = 0; for (let i = 0; i < lit.length; i++) { a += shut[i]; b += lit[i] } return b > a })()
  check(brighter && ts.group.getObjectByName('doorways') !== doors, 'opening a portal rebuilds the doorways brighter')
  ts.dispose()
  check(scene.children.length === 0, 'dispose removes the travelspace')
}

console.log(failed === 0 ? '\nall portal checks passed' : `\n${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
