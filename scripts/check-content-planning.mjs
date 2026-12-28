// The content planning page's trees over v19's bake: the page keeps no copy of the viewer's markup, every stand-in tree gets one picked tree of its own biome, no spot is planted twice, and a spot keeps its tree whatever else is in the list.
//
//   node scripts/check-content-planning.mjs
import { readFileSync } from 'node:fs'
import { treesAt } from '../src/content/placed-trees.js'
import { BIOME_TREES, TREE_SCALE } from '../src/props/nature.js'
import { HALF } from '../src/v19/world.js'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const file = (p) => { const b = readFileSync(new URL(`../public/world-v19/${p}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }

const owner = new Uint8Array(file('sectors.bin')), side = Math.sqrt(owner.length), cell = (v) => Math.min(side - 1, Math.max(0, Math.floor(((v + HALF) / (2 * HALF)) * side)))
const packs = Array.from({ length: 10 }, (_, s) => ({ spots: new Float32Array(file(`s${s}/trees.bin`)), owns: (x, z) => owner[cell(z) * side + cell(x)] === s }))
const plant = ({ spots, owns }) => treesAt(spots, owns, BIOME_TREES, TREE_SCALE), trees = packs.flatMap(plant)

let standIns = 0
for (const { spots, owns } of packs) for (let i = 0; i < spots.length; i += 5) if (spots[i + 4] < 8 && owns(spots[i], spots[i + 2])) standIns++
check(trees.length === standIns && standIns > 5000, 'every stand-in tree has a picked tree', `${trees.length} of ${standIns}`)
check(new Set(trees.map((t) => `${t.x},${t.z}`)).size === trees.length, 'no spot is planted twice')
check(trees.every((t) => BIOME_TREES[t.biome].includes(t.id)), "every tree is one of its own biome's")
const used = new Set(trees.map((t) => t.id)), missing = Object.values(BIOME_TREES).flat().filter((id) => !used.has(id))
check(missing.length === 0, 'every picked tree stands somewhere', missing.join(', '))
check(trees.every((t) => t.scale >= TREE_SCALE[t.id][0] && t.scale <= TREE_SCALE[t.id][1]), 'every tree is within its sizes')
const first = packs[0], back = new Float32Array(first.spots.length)
for (let i = 0; i < back.length; i += 5) back.set(first.spots.subarray(i, i + 5), back.length - 5 - i)
check(JSON.stringify(plant({ ...first, spots: back }).reverse()) === JSON.stringify(plant(first)), 'a spot keeps its tree when the list changes')
check(!readFileSync(new URL('../content-planning.html', import.meta.url), 'utf8').includes('class="qa-'), "the page's parts are v19.html's own, not a copy that can fall behind view.js")
if (failures) { console.error(`${failures} failed`); process.exit(1) }
