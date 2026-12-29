// Bakes where the content planning page's trees and boulders stand into public/world-v19/content.bin, and what its live grass, ferns, bushes and pebbles need to know of the ground into cover.bin, and the island's coarse shape, by which far trees are left out, into relief.bin: node scripts/bake-content.mjs. Run it after any v19 pack is baked again and after any change to src/content/scatter.js or a tree's size; about 20 s.
import { renameSync, writeFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { encodeCover } from '../src/content/cover-ground.js'
import { encodePlaced } from '../src/content/placed.js'
import { placeContent, reliefOf, toWrite } from './lib/content-placement.mjs'

const placed = await placeContent()
const write = (name, out, what) => { const path = `public/world-v19/${name}`; writeFileSync(`${path}.part`, out); renameSync(`${path}.part`, path); console.log(`${path}: ${what}, ${(out.length / 1024).toFixed(0)} KB`) }
write('content.bin', encodePlaced(toWrite(placed)), `${placed.trees.length} trees and ${placed.boulders.length} boulders`)
write('cover.bin', encodeCover(placed.packs.map(({ name, stamp, ground }) => { const mask = ground.mask(); return { name, stamp, ...mask, bytes: deflateRawSync(mask.bytes, { level: 9 }) } })), `the ground of ${placed.packs.length} packs`)
const relief = reliefOf()
write('relief.bin', new Uint8Array(relief.buffer), `${Math.sqrt(relief.length)} squares a side`)
