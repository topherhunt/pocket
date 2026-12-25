// Bakes v19 sectors on Modal, each in its own container, all at once, and checks them there: node scripts/v19-cloud.mjs [--test] <sector ...>, or --solve alone to stop once all ten are solved and stitched, so the plan can be looked at before anything is baked
// Every sector whose solve is not kept is solved there first, and the ten are stitched together here (v19-stitch.mjs), since a bake lays its neighbours' ground over its margin.
// With --test the packs land in public/world-v19/t<N>, without layers, and the shipped ones are left alone. Else they land in public/world-v19/s<N>, and their layers in public/world-v19/layers/s<N>, as a bake on this machine leaves them, byte for byte (design/pocket/23-terrain-v17.md, In the cloud). It spends real money: about $1.20 for a clean bake of all ten, over half of it on s3, s4 and s9, and $0.65 to solve them (`modal billing rates`); less where a kept mesh still fits, which the bake there judges by its key. Each job tells the seconds it took and the core-seconds it used.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { sources, fresh, DIR } from './v19-kept.mjs'
import { SOLVE, PATCH } from './v19-solve.mjs'
import { makeWorld, SECTORS } from '../src/v19/world.js'

const test = process.argv.includes('--test'), plan = process.argv.includes('--solve'), sectors = process.argv.slice(2).filter((a) => !a.startsWith('--')).map(Number), pack = (s) => `${test ? 't' : 's'}${s}`
if ((plan ? sectors.length || test : !sectors.length) || sectors.some((s) => !Number.isInteger(s) || s < 0 || s > 9)) throw new Error('v19-cloud: name the sectors to bake, 0 to 9')
const root = new URL('../', import.meta.url).href, runs = ['v19-bake', 'v19-former', 'v19-painter', 'v19-layers', 'v19-layerer', 'check-v19-walk', 'check-v19-shape', 'check-v19-ladders'].map((f) => `scripts/${f}.mjs`)
const need = (list) => ['package.json', ...[...list.reduce((seen, f) => sources(root + f, seen), new Set())].map((f) => f.slice(root.length)).sort()], files = need([...runs, 'scripts/v19-border.mjs', 'scripts/v19-finish.mjs']) // the bake imports those two as it goes, where sources() does not see it
spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' }).unref() // Modal cancels every job once this Mac has slept a minute or two
const KEPT = `public/world-v19/kept-${process.pid}`, JOBS = `tmp/v19-cloud-${process.pid}.json` // what the next bake here starts from comes back by way of KEPT, removed at the end; both are named by run, as two may go at once
// A failed check is told and its tiles still come back to be looked at; a failed bake brings nothing.
const check = (f, name) => ['sh', '-c', `node scripts/${f}.mjs ${name} || true`]
// A kept mesh is sent along unless something it is made of has been written since; whether it fits is for the bake to say.
const mesh = (s) => { const f = `${DIR}/s${s}-mesh.bin`, at = (q) => statSync(q).mtimeMs; return existsSync(f) && [...need(['scripts/v19-form.mjs', 'scripts/v19-former.mjs', 'scripts/v19-ribbon.mjs']).slice(1), `${DIR}/s${s}.bin`].every((q) => at(q) < at(f)) ? [f] : [] }
const jobs = sectors.map((s) => ({ id: pack(s), on: 'node', files: [...files, `${DIR}/s${s}.bin`, `${DIR}/s${s}-cliffs.bin`, `${DIR}/s${s}-seam.bin`, ...[`${DIR}/s${s}-asks.bin`].filter((f) => existsSync(f)), ...mesh(s)], out: 'public/world-v19', cmds: [['bash', '-o', 'pipefail', '-c', `node --max-old-space-size=6000 scripts/v19-bake.mjs --sector ${s} --name ${pack(s)} 2>&1 | sed -u 's/^/pilot: /'`], check('check-v19-walk', pack(s)), check('check-v19-shape', pack(s)), check('check-v19-ladders', pack(s)), ...(test ? [] : [check('v19-layers', s)]), ['sh', '-c', `mkdir -p ${KEPT} && cp ${DIR}/s${s}-mesh.bin ${KEPT}/`]] }))
const gates = (id) => ['walk', 'shape'].map((g) => `public/world-v19/${id}/${g}-gate.json`)
for (const j of jobs) for (const f of gates(j.id)) rmSync(f, { force: true }) // else a check that crashed there would read as the last one's verdict
const layers = (id) => `public/world-v19/layers/${id}/index.json`
if (!test) for (const j of jobs) rmSync(layers(j.id), { force: true })
for (const d of ['tmp', DIR]) mkdirSync(d, { recursive: true })

const over = (run) => new Promise((r) => (run.exitCode === null ? run.on('exit', r) : r(run.exitCode)))
/** Runs the jobs there, and calls done(job's id, exit code, seconds, last lines, core-seconds) as each comes back. Returns the run's own exit code and the jobs that never did. */
async function there(jobs, done) {
  writeFileSync(JOBS, JSON.stringify(jobs))
  const run = spawn('modal', ['run', 'tools/cloud/run.py', '--jobs', JOBS], { stdio: ['ignore', 'pipe', 'inherit'] }), back = new Set()
  for await (const line of createInterface({ input: run.stdout })) {
    if (/^[st]\d /.test(line)) console.log(line.slice(0, 400)) // the bake's own log
    if (!line.startsWith('cloud: ')) continue
    const { id, code, seconds, tail, cpu } = JSON.parse(line.slice(7))
    back.add(id); done(id, code, seconds, tail, cpu)
  }
  return { code: await over(run), lost: jobs.filter((j) => !back.has(j.id)).map((j) => j.id) }
}
const keep = (f) => renameSync(`${KEPT}/${f}`, `${DIR}/${f}`)

const all = [...Array(SECTORS).keys()], stale = all.filter((s) => !fresh(`s${s}`, SOLVE, ['1']))
if (stale.length) {
  // A solve comes back even where one of its AMENDS names no fault: the stitch here says so, and the list can be weeded without solving again.
  const { code, lost } = await there(stale.map((s) => ({ id: `s${s}`, on: 'node', files: need(['scripts/v19-solve.mjs']), out: KEPT, cmds: [['sh', '-c', `node --max-old-space-size=6000 -e "import('./scripts/v19-solve.mjs').then((m) => m.alone(1, [${s}]))" || true`], ['cp', `${DIR}/s${s}.bin`, `${KEPT}/`]] })), (id, code, seconds, tail, cpu) => { if (!code) keep(`${id}.bin`); console.log(`${id}: ${seconds} s, ${cpu} core-s, ${code ? `the solve failed:\n${tail}` : 'solved'}`) })
  const left = stale.filter((s) => !fresh(`s${s}`, SOLVE, ['1']))
  if (code || lost.length || left.length) throw new Error(`v19-cloud: not solved: ${left.join(', ') || 'none'}; the run ended with ${code}`)
}
if (all.some((s) => !fresh(`s${s}-seam`, PATCH, ['1'])) && (await over(spawn('node', ['--max-old-space-size=3500', 'scripts/v19-stitch.mjs'], { stdio: 'inherit' })))) throw new Error('v19-cloud: the sectors could not be stitched')

if (plan) { rmSync(KEPT, { recursive: true, force: true }); rmSync(JOBS, { force: true }); process.exit() }

let bad = 0
const { code, lost } = await there(jobs, (id, code, seconds, tail, cpu) => {
  if (!code) keep(`s${id.slice(1)}-mesh.bin`)
  const failed = code ? [] : gates(id).flatMap((f) => (existsSync(f) ? JSON.parse(readFileSync(f)) : [`${f}: the check never finished`])).concat(test || existsSync(layers(id)) ? [] : ['its layers were not made'])
  if (code || failed.length) bad++
  console.log(`${id}: ${seconds} s, ${cpu} core-s, ${code ? `the bake failed:\n${tail.split('\n').slice(-15).join('\n')}` : failed.length ? `checks failed:\n${failed.map((f) => JSON.stringify(f)).join('\n')}` : 'all clear'}`)
})
if (lost.length) console.log(`nothing came back from ${lost.join(', ')}`)
rmSync(KEPT, { recursive: true, force: true }); rmSync(JOBS)
writeFileSync('public/world-v19/sectors.bin', makeWorld(1).atlas.sector) // as a bake here writes it
process.exitCode = code || bad || lost.length ? 1 : 0
