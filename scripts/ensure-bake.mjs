// Makes sure public/world/latest.json names a package built from the current sources (design/pocket/systems/v5-client.md §A Bake).
//
//   node scripts/ensure-bake.mjs [--local]
//
// `npm start`, `npm run dev` and the deploy run it before anything serves the world. It asks the bake itself (world.mjs --check 1, which reuses the stage hashes and writes nothing) and, when the package is stale or missing, runs the full bake with its progress on stderr; a full bake takes about 6 minutes, a current tree a few seconds.
// A failed bake stops the deploy. With --local (`npm start`, `npm run dev`) it is reported and the last good package is served instead; with no such package it still stops.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const BAKE = resolve(ROOT, 'scripts/bake/world.mjs')
const run = (args, stdio) => spawnSync(process.execPath, [BAKE, ...args], { cwd: ROOT, stdio, encoding: 'utf8' })
const LATEST = resolve(ROOT, 'public/world/latest.json')
const fail = (why) => {
  const key = process.argv.includes('--local') && existsSync(LATEST) ? JSON.parse(readFileSync(LATEST, 'utf8')).key : null
  if (key === null || !existsSync(resolve(ROOT, 'public/world', key, 'manifest.json'))) throw new Error(`ensure-bake: ${why}`)
  console.error(`\n${'!'.repeat(80)}\nensure-bake: ${why}\nStarting anyway on the last good world, ${key}. It is OUT OF DATE, and a deploy will refuse until the bake passes.\n${'!'.repeat(80)}\n`)
  process.exit(0)
}

const check = run(['--check', '1'], ['ignore', 'pipe', 'inherit'])
if (check.status === 0) {
  console.log(`ensure-bake: ${check.stdout.trim()}`)
  process.exit(0)
}
if (check.status !== 3) fail(`the currency check failed (exit ${check.status}${check.signal ? `, ${check.signal}` : ''})\n${check.stdout}`)

console.log(`ensure-bake: ${check.stdout.trim()}; baking the island (about 6 minutes from a cold cache)`)
const bake = run([], ['ignore', 'pipe', 'inherit'])
if (bake.status !== 0) fail(`the bake failed (exit ${bake.status}${bake.signal ? `, ${bake.signal}` : ''})`)
const done = JSON.parse(bake.stdout.trim().split('\n').at(-1))
console.log(`ensure-bake: baked ${done.key}: ${done.rooms} rooms, ${done.tiles} tiles in ${Math.round(done.wallSeconds)} s`)
