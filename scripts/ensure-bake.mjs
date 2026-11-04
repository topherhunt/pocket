// Makes sure public/world/latest.json names a package built from the current sources (design/pocket/systems/v5-client.md §A Bake).
//
//   node scripts/ensure-bake.mjs
//
// `npm start`, `npm run dev` and the deploy run it before anything serves the world. It asks the bake itself (world.mjs --check 1, which reuses the stage hashes and writes nothing) and, when the package is stale or missing, runs the full bake with its progress on stderr; a full bake takes about 6 minutes, a current tree a few seconds.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const BAKE = resolve(ROOT, 'scripts/bake/world.mjs')
const run = (args, stdio) => spawnSync(process.execPath, [BAKE, ...args], { cwd: ROOT, stdio, encoding: 'utf8' })

const check = run(['--check', '1'], ['ignore', 'pipe', 'inherit'])
if (check.status === 0) {
  console.log(`ensure-bake: ${check.stdout.trim()}`)
  process.exit(0)
}
if (check.status !== 3) throw new Error(`ensure-bake: the currency check failed (exit ${check.status}${check.signal ? `, ${check.signal}` : ''})\n${check.stdout}`)

console.log(`ensure-bake: ${check.stdout.trim()}; baking the island (about 6 minutes from a cold cache)`)
const bake = run([], ['ignore', 'pipe', 'inherit'])
if (bake.status !== 0) throw new Error(`ensure-bake: the bake failed (exit ${bake.status}${bake.signal ? `, ${bake.signal}` : ''})`)
const done = JSON.parse(bake.stdout.trim().split('\n').at(-1))
console.log(`ensure-bake: baked ${done.key}: ${done.rooms} rooms, ${done.tiles} tiles in ${Math.round(done.wallSeconds)} s`)
