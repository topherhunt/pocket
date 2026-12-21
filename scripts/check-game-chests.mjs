// Treasure chests (design/pocket/systems/economy.md §Treasure chests): where they stand, what they hold, that it lies inside the shipped mesh without crowding, how the lid follows a hand, and opening, taking, refilling and saving in the real game.
//
//   node scripts/check-game-chests.mjs

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { ITEMS, LOOT, MODEL, SLOT_RELIC, rollLoot } from '../src/pocket/items/index.js'
import { TOWN_PROPS } from '../src/v2/render/town-props.js'
import { worldGround } from '../src/game/play/adapter.js'
import { PocketGame } from '../src/game/play/game.js'
import { CHEST_REACH_M } from '../src/game/play/chests.js'
import { LID, chestFrame, handAngle, hingeOf, into, lay, lidDistance } from '../src/game/play/chest-layout.js'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { readGlbChunks } from '../tools/tripo-pack.mjs'
import { readAccessor } from '../tools/props/gen/delight.mjs'
import { readPackage } from './lib/world-package.mjs'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const refused = (fn, re) => { try { fn() } catch (e) { return re.test(e.message) } return false }
const ROOT = resolve(import.meta.dirname, '..')

// ---- the shipped meshes
const glb = (id) => {
  const { json, bin } = readGlbChunks(resolve(ROOT, `public/gen-props/${id}.glb`)), prim = json.meshes[0].primitives[0]
  const pos = readAccessor(json, bin, prim.attributes.POSITION), min = [Infinity, Infinity, Infinity], max = min.map((v) => -v)
  pos.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v) })
  return { json, bin, prim, pos, min, max }
}
const missing = [...new Set(Object.values(MODEL).map((m) => m.mesh))].filter((id) => !existsSync(resolve(ROOT, `public/gen-props/${id}.glb`)))
check(missing.length === 0, 'every mesh an item lies as is shipped', missing.join())
const feet = new Map(Object.values(MODEL).map(({ mesh, size }) => {
  const { min, max } = glb(mesh), k = size / Math.max(...max.map((v, i) => v - min[i]))
  return [mesh, { hx: ((max[0] - min[0]) * k) / 2, hz: ((max[2] - min[2]) * k) / 2, h: (max[1] - min[1]) * k }]
}))
const tables = Object.keys(LOOT).filter((t) => t.startsWith('chest-'))
const bare = [...new Set(tables.flatMap((t) => LOOT[t].entries.map(([item]) => item)).concat(SLOT_RELIC))].filter((item) => MODEL[item] === undefined)
check(bare.length === 0, 'everything a chest can hold has a mesh to lie as', bare.join())
check(Object.keys(MODEL).every((id) => id === 'coin' || ITEMS[id] !== undefined), 'every item with a mesh is in the catalog')

const chest = glb('treasure-chest'), SIZE = TOWN_PROPS['treasure-chest'].size
const raw = chest.json.meshes[0].extras.hinge, H = hingeOf(raw, chest, SIZE), { box, pivot } = H
const at = (i) => [0, 1, 2].map((k) => (chest.pos[i * 3 + k] + H.move[k]) * H.scale)
const idx = readAccessor(chest.json, chest.bin, chest.prim.indices)
const half = ([from, n]) => Array.from(idx.slice(from, from + n), at)
check(raw.body[1] + raw.lid[1] === idx.length && raw.lid[0] === raw.body[1], 'the chest is a body and a lid and nothing else')
check(half(raw.body).every((p) => p[1] <= box.y1 + 1e-4) && half(raw.lid).every((p) => p[1] >= box.y1 - 1e-4), 'the lid parts from the body along one seam', `${box.y1.toFixed(3)} m up`)
const shut = Object.fromEntries(['x', 'y', 'z'].flatMap((a, k) => [[`${a}0`, Math.min(...half(raw.lid).map((p) => p[k]))], [`${a}1`, Math.max(...half(raw.lid).map((p) => p[k]))]]))
check(Math.abs(pivot.z - shut.z0) < 0.1 && pivot.y === box.y1, 'it is hinged along the back of the seam', `${(pivot.z - shut.z0).toFixed(3)} m in from the lid's back`)

// ---- what lies in one
const clash = (places, list) => places.some((p, i) => {
  const size = (q, k) => (q.yaw === 0 ? [list[k].hx, list[k].hz] : [list[k].hz, list[k].hx])
  const [w, d] = size(p, i)
  if (p.x - w < box.x0 - 1e-9 || p.x + w > box.x1 + 1e-9 || p.z - d < box.z0 - 1e-9 || p.z + d > box.z1 + 1e-9) return true
  return places.slice(i + 1).some((q, j) => { const [w2, d2] = size(q, i + 1 + j); return Math.abs(p.x - q.x) < w + w2 - 1e-9 && Math.abs(p.z - q.z) < d + d2 - 1e-9 })
})
let fullest = 0
for (const t of tables) {
  const seen = new Set()
  let bad = null
  for (let k = 0; k < 20000 && bad === null; k++) {
    const units = [...rollLoot(t, 7, [k, 0, 0], 0), { item: SLOT_RELIC, n: 1 }].flatMap(({ item, n }) => (item === 'coin' ? [item] : Array(n).fill(item)))
    const kind = units.join()
    if (seen.has(kind)) continue
    seen.add(kind)
    fullest = Math.max(fullest, units.length)
    const list = units.map((u) => feet.get(MODEL[u].mesh))
    try { if (clash(lay(list, box), list)) bad = `${kind} overlap` } catch (e) { bad = `${kind}: ${e.message}` }
  }
  check(bad === null, `${t}: everything it can hold, a relic too, lies in the chest with nothing over anything`, bad ?? `${seen.size} fillings`)
}
check([...feet.values()].every((f) => f.h < box.y1 - box.y0 + 0.02), 'the lid shuts over whatever lies in it', `${(box.y1 - box.y0).toFixed(3)} m deep, up to ${fullest} things`)

// ---- the lid under a hand
const front = { x: 0, y: pivot.y, z: shut.z1 }
const swung = (a) => ({ x: 0, y: pivot.y + (front.z - pivot.z) * Math.sin(a), z: pivot.z + (front.z - pivot.z) * Math.cos(a) })
const angles = [0, 0.3, 1, LID.stay, 1.7, LID.open]
check(angles.every((a) => Math.abs(handAngle(pivot, swung(a)) - a) < 1e-9), 'a hand on the front of the lid carries it about the hinge')
check(angles.every((a) => lidDistance(pivot, shut, a, swung(a)) < 0.02), 'the lid is under the hand wherever it has swung to')
check(lidDistance(pivot, shut, LID.open, front) > 0.3, 'an open lid is not grabbed from the front of the chest')

// ---- in the real game
const pkg = readPackage(), { world } = pkg, ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(resolve(pkg.base, 'corrupt.bin'))))
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'public/creatures/roster/roster.json'), 'utf8')).forms
let saved = null
const boot = () => new PocketGame({ world, ground, rule, clock: new WorldClock({ anchorMs: 1 }), save: { read: () => saved, write: (s) => { saved = s } }, bodies, cover: (x, z) => rasterAt(pkg.cover, x, z) / 255, corrupt })
let game = boot()
const { list } = game.chests
check(world.content.rooms.every((r) => list.some((c) => c.room === r.id && c.key[2] === 0)), 'every room has a chest', `${list.length} in ${world.content.rooms.length} rooms`)
const foot = { hx: ((chest.max[0] - chest.min[0]) * H.scale) / 2, hz: ((chest.max[2] - chest.min[2]) * H.scale) / 2 }
const frames = list.map((c) => chestFrame(ground.surface, c, foot))
const buried = list.filter((c, k) => { const f = frames[k]; return [[box.x0, box.z0], [box.x1, box.z0], [box.x0, box.z1], [box.x1, box.z1], [0, 0]].some(([u, w]) => ground.surface(f.x + u * Math.cos(f.yaw) + w * Math.sin(f.yaw), f.z - u * Math.sin(f.yaw) + w * Math.cos(f.yaw)) > f.y + box.y0) })
check(buried.length === 0, 'the ground comes through no chest\'s floor', `${buried.length} of ${list.length}`)
const lofted = list.filter((c, k) => Math.abs(frames[k].y - c.y) > 1)
check(lofted.length === 0, 'every chest stands on the floor she walks on, not on a roof over it', lofted.map((c) => c.key.join()).join(' '))
const back = into(frames[3], ...((f) => [f.x + 0.2 * Math.cos(f.yaw) + 0.5 * Math.sin(f.yaw), f.y + 0.1, f.z - 0.2 * Math.sin(f.yaw) + 0.5 * Math.cos(f.yaw)])(frames[3]))
check(Math.abs(back.x - 0.2) < 1e-9 && Math.abs(back.y - 0.1) < 1e-9 && Math.abs(back.z - 0.5) < 1e-9, 'a point in the world is read in the chest\'s own frame')

const walk = (c, d = 0) => { game.player = { ...game.player, x: c.x + d, y: c.y, z: c.z } }
const first = list.find((c) => c.key[2] === 0), other = list.find((c) => c.key[2] === 1)
walk(first, CHEST_REACH_M + 0.5)
check(refused(() => game.apply({ type: 'open-chest', key: first.key }), /away/), `a chest over ${CHEST_REACH_M} m off is out of reach`)
walk(first)
check(game.chests.holds(first) === null, 'a chest is shut until she opens it')
check(refused(() => game.apply({ type: 'take-from-chest', key: first.key, slot: 0 }), /nothing/), 'nothing comes out of a shut one')
const lies = game.apply({ type: 'open-chest', key: first.key })
check(lies.filter((u) => u.item === SLOT_RELIC).length === 1, 'the first chest of a room holds one builder relic', lies.map((u) => `${u.n} ${u.item}`).join(', '))
check(refused(() => game.apply({ type: 'open-chest', key: first.key }), /open/), 'an open one is not opened again')
const count = (item) => (item === 'coin' ? game.purse.coins : game.purse.items[item] ?? 0)
const before = new Map(lies.map((u) => [u.item, count(u.item)]))
const [one, ...rest] = lies
game.apply({ type: 'take-from-chest', key: first.key, slot: one.slot })
check(count(one.item) === before.get(one.item) + one.n && game.chests.holds(first).length === rest.length, 'taking one thing puts it in her backpack and leaves the rest')
check(refused(() => game.apply({ type: 'take-from-chest', key: first.key, slot: one.slot }), /nothing/), 'and it cannot be taken twice')
game.save()
game = boot()
walk(first)
check(JSON.stringify(game.chests.holds(first)) === JSON.stringify(rest), 'a saved game has the chest open with what she left in it')
for (const u of rest) game.apply({ type: 'take-from-chest', key: first.key, slot: u.slot })
check(game.chests.holds(first).length === 0 && game.chests.relics.has(first.room), 'emptied, it stays open and empty')
game.clock.skip(24 * 60)
check(game.chests.holds(first) === null, 'in time it shuts and fills again')
const again = game.apply({ type: 'open-chest', key: first.key })
check(again.length > 0 && again.every((u) => u.item !== SLOT_RELIC), 'with no second relic', again.map((u) => `${u.n} ${u.item}`).join(', '))
walk(other)
check(game.apply({ type: 'open-chest', key: other.key }).every((u) => u.item !== SLOT_RELIC), 'a room\'s other chests hold none')

console.log(failed ? `\n${failed} FAILED` : '\nchests: ok')
process.exit(failed ? 1 : 0)
