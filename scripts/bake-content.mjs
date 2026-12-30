// Bakes where the content planning page's trees and boulders stand into public/world-v19/content.bin, and what its live grass, ferns, bushes and pebbles need to know of the ground into cover.bin, and the island's coarse shape, by which far trees are left out, into relief.bin, the villages into towns.json and the roads between them into roads.json, and the ground split and cobbled under those into road-ground.bin: node scripts/bake-content.mjs. Run it after any v19 pack is baked again and after any change to src/content/scatter.js or a tree's size; about a minute.
import { renameSync, writeFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { encodeCover } from '../src/content/cover-ground.js'
import { encodePlaced } from '../src/content/placed.js'
import { placeContent, reliefOf, roadGround, roadsJson, toWrite, townsJson } from './lib/content-placement.mjs'

const placed = await placeContent()
const write = (name, out, what) => { const path = `public/world-v19/${name}`; writeFileSync(`${path}.part`, out); renameSync(`${path}.part`, path); console.log(`${path}: ${what}, ${(out.length / 1024).toFixed(0)} KB`) }
write('content.bin', encodePlaced(toWrite(placed)), `${placed.trees.length} trees and ${placed.boulders.length} boulders`)
write('cover.bin', encodeCover(placed.packs.map(({ name, stamp, ground }) => { const mask = ground.mask(placed.trodden); return { name, stamp, ...mask, bytes: deflateRawSync(mask.bytes, { level: 9 }) } })), `the ground of ${placed.packs.length} packs`)
write('towns.json', townsJson(placed), `${placed.villages.length} villages, ${placed.villages.reduce((n, v) => n + v.buildings.length, 0)} buildings and ${placed.villages.reduce((n, v) => n + v.props.length, 0)} props`)
const { roads, signs } = placed.roads
write('roads.json', roadsJson(placed), `${(roads.reduce((s, r) => s + r.long, 0) / 1000).toFixed(1)} km of road in ${roads.length} stretches, and ${signs.length} signposts`)
const relief = reliefOf()
write('relief.bin', new Uint8Array(relief.buffer), `${Math.sqrt(relief.length)} squares a side`)
const paved = roadGround(placed)
write('road-ground.bin', paved.bytes, `${paved.tiles} tiles, ${(paved.more / 1000).toFixed(0)}k triangles more than the ground has, ${((100 * paved.square) / paved.laid).toFixed(1)}% of the cobbled ones laid flat`)
