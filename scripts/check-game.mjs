// The v5 game gate runner (npm run check-game; design/pocket/systems/v5-client.md Testing). Runs each layer's gate in order as its own node process; a listed gate whose file is missing fails, and a scripts/check-game-*.mjs left off the list throws.
//
//   node scripts/check-game.mjs                run every gate, report all failures at the end
//   node scripts/check-game.mjs --only a,b     run just those gates (names as listed below)
//   node scripts/check-game.mjs --bail         stop at the first failure
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const GATES = ['check-move', 'check-world-format', 'check-world-package', 'check-world-view', 'check-game-walk', 'check-game-beds', 'check-game-gates', 'check-game-medals', 'check-game-play', 'check-game-rules', 'check-game-twins', 'check-game-portals', 'check-game-room', 'check-v5-play', 'check-game-guardians', 'check-game-town', 'check-game-swamp', 'check-game-vault', 'check-game-bot', 'check-game-imports', 'check-game-browser', 'check-game-boot-browser', 'check-game-talk', 'check-game-tour', 'check-game-mainline-browser', 'check-game-pacing', 'check-game-party', 'check-game-fights', 'check-game-locks', 'check-game-rite', 'check-game-shop', 'check-game-trainers', 'check-game-levels', 'check-game-gather']
const TAIL_LINES = 6
const unlisted = readdirSync(resolve(ROOT, 'scripts')).filter((f) => /^check-game-.+\.mjs$/.test(f)).map((f) => f.slice(0, -4)).filter((n) => !GATES.includes(n))
if (unlisted.length > 0) throw new Error(`check-game: ${unlisted.join(', ')} not in GATES; every check-game-* gate runs here`)

const args = process.argv.slice(2)
const bail = args.includes('--bail')
const onlyAt = args.indexOf('--only')
const only = onlyAt === -1 ? null : args[onlyAt + 1].split(',')
if (only !== null) for (const n of only) if (!GATES.includes(n)) throw new Error(`--only: unknown gate ${n}; known: ${GATES.join(', ')}`)

const results = []
for (const name of GATES) {
  if (only !== null && !only.includes(name)) continue
  const file = `scripts/${name}.mjs`
  if (!existsSync(resolve(ROOT, file))) {
    console.log(`\n== ${name}: FAILED, ${file} does not exist`)
    results.push([name, 'FAILED'])
    if (bail) break
    continue
  }
  console.log(`\n== ${name}`)
  const t0 = Date.now()
  const r = spawnSync('node', [file], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
  const out = `${r.stdout}${r.stderr}`.trimEnd().split('\n')
  console.log(out.slice(-TAIL_LINES).join('\n'))
  const ok = r.status === 0
  console.log(`-- ${name}: ${ok ? 'ok' : `FAILED (exit ${r.status ?? r.signal})`} in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  results.push([name, ok ? 'ok' : 'FAILED'])
  if (!ok && bail) break
}

console.log('\nsummary')
for (const [name, state] of results) console.log(`  ${state.padEnd(8)} ${name}`)
const failed = results.filter(([, s]) => s === 'FAILED').length
console.log(failed === 0 ? '\nall ok' : `\n${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
