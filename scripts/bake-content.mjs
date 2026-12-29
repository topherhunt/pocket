// Bakes where the content planning page's trees and boulders stand into public/world-v19/content.bin: node scripts/bake-content.mjs. Run it after any v19 pack is baked again and after any change to src/content/scatter.js or a tree's size; about 20 s.
import { renameSync, writeFileSync } from 'node:fs'
import { encodePlaced } from '../src/content/placed.js'
import { placeContent, toWrite } from './lib/content-placement.mjs'

const placed = await placeContent(), out = encodePlaced(toWrite(placed)), path = 'public/world-v19/content.bin'
writeFileSync(`${path}.part`, out)
renameSync(`${path}.part`, path)
console.log(`${path}: ${placed.trees.length} trees and ${placed.boulders.length} boulders, ${(out.length / 1024).toFixed(0)} KB`)
