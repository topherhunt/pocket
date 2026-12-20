// Bakes v17 sectors on Modal, each in its own container, all at once, and checks them there: node scripts/v17-cloud.mjs <sector ...>
// The packs land in public/world-v17/s<N>, and their layers in public/world-v17/layers/s<N>, as a bake on this machine leaves them, byte for byte (design/pocket/23-terrain-v17.md, In the cloud). It spends real money: about $0.03 a sector.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { sources } from './v17-kept.mjs'
import { makeWorld } from '../src/v16/world.js'

const sectors = process.argv.slice(2).map(Number)
if (!sectors.length || sectors.some((s) => !Number.isInteger(s) || s < 0 || s > 9)) throw new Error('v17-cloud: name the sectors to bake, 0 to 9')
const root = new URL('../', import.meta.url).href, runs = ['v17-bake', 'v17-former', 'v17-painter', 'v17-layers', 'v17-layerer', 'check-v17-walk', 'check-v17-shape'].map((f) => `scripts/${f}.mjs`)
const files = [...runs.reduce((seen, f) => sources(root + f, seen), new Set())].map((f) => f.slice(root.length)).sort()
// A failed check is told and its tiles still come back to be looked at; a failed bake brings nothing.
const check = (f, name) => ['sh', '-c', `node scripts/${f}.mjs ${name} || true`]
const jobs = sectors.map((s) => ({ id: `s${s}`, on: 'node', files: ['package.json', ...files], out: 'public/world-v17', cmds: [['node', '--max-old-space-size=6000', 'scripts/v17-bake.mjs', '--sector', `${s}`, '--name', `s${s}`], check('check-v17-walk', `s${s}`), check('check-v17-shape', `s${s}`), check('v17-layers', s)] }))
const gates = (id) => ['walk', 'shape'].map((g) => `public/world-v17/${id}/${g}-gate.json`)
for (const j of jobs) for (const f of gates(j.id)) rmSync(f, { force: true }) // else a check that crashed there would read as the last one's verdict
mkdirSync('tmp', { recursive: true }); writeFileSync('tmp/v17-cloud.json', JSON.stringify(jobs))

const run = spawn('modal', ['run', 'tools/cloud/run.py', '--jobs', 'tmp/v17-cloud.json'], { stdio: ['ignore', 'pipe', 'inherit'] }), done = new Set()
let bad = 0
for await (const line of createInterface({ input: run.stdout })) {
  if (!line.startsWith('cloud: ')) continue
  const { id, code, seconds, tail } = JSON.parse(line.slice(7)), failed = code ? [] : gates(id).flatMap((f) => (existsSync(f) ? JSON.parse(readFileSync(f)) : [`${f}: the check never finished`]))
  done.add(id)
  if (code || failed.length) bad++
  console.log(`${id}: ${seconds} s, ${code ? `the bake failed:\n${tail.split('\n').slice(-15).join('\n')}` : failed.length ? `checks failed:\n${failed.map((f) => JSON.stringify(f)).join('\n')}` : 'all clear'}`)
}
const code = await new Promise((r) => (run.exitCode === null ? run.on('exit', r) : r(run.exitCode))), lost = jobs.filter((j) => !done.has(j.id)).map((j) => j.id)
if (lost.length) console.log(`nothing came back from ${lost.join(', ')}`)
writeFileSync('public/world-v17/sectors.bin', makeWorld(1).atlas.sector) // as a bake here writes it
process.exitCode = code || bad || lost.length ? 1 : 0
