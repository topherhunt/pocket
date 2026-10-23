// Node-side gate for the per-person look system (src/v2/render/humans.js, design/pocket/peoples/variety.md).
//
//   node scripts/check-peoples.mjs
//
// A person's look is a pure function of her key: the same key rolls the same look and different keys roll different skins, tints and overlay layers, with a beard on men only; the named characters (survivor, hermit) wear one fixed look whatever their key and refuse the wrong body; humanLook rejects what the shader cannot take; every shipped people mesh has a vary atlas whose layer list is the engine's.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { SettlementFolk } from '../src/v2/render/settlement-folk.js'
import { LAYERS, NAMED, bodyGender, bodyLook, bodyMesh, humanLook, rollHumanLook } from '../src/v2/render/humans.js'

let failures = 0
const check = (ok, what, extra) => {
  if (!ok) failures++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok || extra === undefined ? '' : `  ${extra}`}`)
}
const throws = (fn) => { try { fn() } catch { return true } return false }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

console.log('rolled looks')
const keys = Array.from({ length: 300 }, (_, i) => 0x1000 + i * 7919)
const rolls = keys.map((k) => rollHumanLook(k, 'male'))
check(JSON.stringify(rollHumanLook(keys[5], 'male')) === JSON.stringify(rolls[5]), 'the same key rolls the same look')
check(new Set(rolls.map((r) => r.skin)).size > 250, 'three hundred men roll over 250 different skins', String(new Set(rolls.map((r) => r.skin)).size))
check(new Set(rolls.map((r) => r.hair)).size > 100, 'three hundred men roll over 100 different hair colours')
check(new Set(rolls.map((r) => r.cloth)).size > 100, 'three hundred men roll over 100 different cloth colours')
const layers = new Set(rolls.map((r) => r.layer))
check(LAYERS.every((l) => l === 'elder' || layers.has(l)) && layers.has(null), 'the rolls reach every overlay layer but elder, and some wear none', [...layers].join())
check(rolls.every((r) => r.scale >= 0.97 && r.scale <= 1.03), 'rolled scale stays within three percent')
const women = keys.map((k) => rollHumanLook(k, 'female'))
check(!women.some((r) => r.layer === 'beard'), 'no woman rolls a beard')
check(rolls.some((r) => r.layer === 'beard'), 'some men roll a beard')
check(rolls.every((r) => r.mesh === 'human-male-a') && women.every((r) => r.mesh === 'human-female-a'), 'a look names the mesh of its gender')

console.log('\nbody looks')
check(bodyMesh('blacksmith') === 'human-male-a' && bodyGender('blacksmith') === 'male', 'the blacksmith stands on the male mesh')
check(JSON.stringify(bodyLook('farmer', 11)) !== JSON.stringify(bodyLook('farmer', 12)), 'two farmers with different keys look different')
check(JSON.stringify(bodyLook('farmer', 11)) === JSON.stringify(bodyLook('farmer', 11)), 'one farmer key gives one look')
check(bodyLook('alchemist', 1).skin === bodyLook('alchemist', 2).skin && bodyLook('alchemist', 1).hair === bodyLook('alchemist', 2).hair, 'a shopkeeper keeps her fixed skin and hair whatever her key')

console.log('\nnamed looks')
for (const [name, body] of [['survivor', 'shepherd'], ['hermit', 'skald']]) {
  check(bodyLook(body, 1, name) === bodyLook(body, 999, name), `${name} wears one look whatever her key`)
  check(bodyLook(body, 1, name).gender === NAMED[name].gender, `${name}'s look is of her gender`)
}
check(throws(() => bodyLook('farmer', 1, 'survivor')), 'the survivor refuses a body on the other mesh')
check(throws(() => bodyLook('fisherman', 1, 'nobody')), 'an unknown named look throws')

console.log('\nhumanLook')
const tints = { hair: 0x222222, cloth: 0x335577, accent: 0xaa3322 }
check(humanLook({ gender: 'female', skin: 0xc68642, tints }).mesh === 'human-female-a', 'humanLook picks the female mesh for female')
check(throws(() => humanLook({ gender: 'other', skin: 0, tints })), 'humanLook rejects a gender with no mesh')
check(throws(() => humanLook({ gender: 'male', skin: 0x1000000, tints })), 'humanLook rejects a colour over 24 bits')
check(throws(() => humanLook({ gender: 'male', skin: 1, tints, layer: 'scales' })), 'humanLook rejects an overlay layer the atlas lacks')

console.log('\nsettlement folk')
const sf = new SettlementFolk({ add() {} }, { settlements: { sites: [{ id: 'hermit', people: 'hermit', folk: [{ people: 'hermit', role: 'hermit', x: 0, y: 0, z: 0, yaw: 0 }] }] }, seed: 1 })
sf.assets = new Map()
check(!throws(() => sf.update({ x: 0, y: 0, z: 0 }, 0.016)), "the hermit's folk entry is left to his guest figure, not thrown on")
check(throws(() => { sf.settlements.sites[0].folk[0].people = 'nobody'; sf.update({ x: 0, y: 0, z: 0 }, 0.016) }), 'a folk entry of an unknown people throws')

console.log('\nshipped atlases')
for (const id of ['human-male-a', 'human-female-a', 'mirefolk-male-a', 'mirefolk-female-a', 'bonewardens-male-a', 'bonewardens-female-a', 'windsworn-male-a', 'rememberers-female-e', 'leafkin-female-a']) {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/creatures', `${id}.vary.json`), 'utf8'))
  check(meta.layers.join() === LAYERS.join(), `${id}'s vary atlas carries the engine's layers`, meta.layers.join())
  check(fs.statSync(path.join(ROOT, 'public/creatures', `${id}.vary.webp`)).size > 1000, `${id}'s vary atlas is shipped`)
}

console.log(`\n${failures === 0 ? 'all people checks passed' : `${failures} FAILED`}\n`)
process.exit(failures === 0 ? 0 : 1)
