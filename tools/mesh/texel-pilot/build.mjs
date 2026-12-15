// Runs error_texels.py on the pilot set (or the ids named), one Blender per asset
// (JOBS at once) under a 4 GB RSS watchdog, into tmp/texel-pilot/assets/<id>/ for
// tmp/texel-pilot/index.html. Reads each asset's adaptive build in tmp/lod-pilot/assets
// and installs nothing. Design: design/43-remesh.md "Pilot: texels by downscale loss".
//   node tools/mesh/texel-pilot/build.mjs [id ...] [-- extra error_texels.py args]
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { blenderBinary } from '../../creatures/blend-rig.mjs'
import { readMeta } from '../../props/gen/workspace.mjs'
import { shipTexPx } from '../../props/gen/prop-roster.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const LOD = path.join(ROOT, 'tmp/lod-pilot/assets')
const OUT = path.join(ROOT, 'tmp/texel-pilot/assets')
const LIMIT_KB = 4 * 1024 * 1024
const JOBS = 2
const PILOT = ['bladewing', 'thistlehog', 'gravelfist', 'tuskbeetle', 'ochrelynx', 'bowerstag',
  'human-male-a', 'human-female-a',
  'barrel', 'crate', 'desert-rugs', 'sea-chest', 'canyon-horno', 'jungle-torch']

const exists = f => fs.existsSync(path.join(ROOT, f))
const glbJson = f => {
  const b = fs.readFileSync(path.join(ROOT, f))
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
}

function assetOf(id) {
  const built = JSON.parse(fs.readFileSync(path.join(LOD, 'index.json'))).find(a => a.id === id)
  if (!built || !fs.existsSync(path.join(LOD, id, 'both.glb'))) throw new Error(`${id}: no adaptive build in tmp/lod-pilot/assets; run tools/mesh/adaptive/build.mjs ${id}`)
  const a = { ...built, shipTex: 256 }
  if (built.kind === 'prop') return { ...a, shipTex: shipTexPx(readMeta(id)) }
  const dir = `tools/creatures/work/${id}`
  if (glbJson(`${dir}/rigged.glb`).nodes.some(n => n.name === 'Head'))
    Object.assign(a, { rig: `${dir}/rigged.glb`, headBone: 'Head', rigYaw: JSON.parse(fs.readFileSync(path.join(ROOT, `tools/creatures/rigs/${id}.json`))).frame.yaw })
  if (!exists(a.dense)) throw new Error(`${id}: ${a.dense} is missing`)
  return a
}

function rssKb(pid) {
  try {
    return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)]).toString().trim()) || 0
  } catch {
    return 0
  }
}

function runOne(a, extra) {
  const out = path.join(OUT, a.id)
  fs.mkdirSync(out, { recursive: true })
  const args = ['--background', '--factory-startup', '--python-exit-code', '1', '--python', path.join(import.meta.dirname, 'error_texels.py'), '--',
    '--dense', path.join(ROOT, a.dense), '--current', path.join(ROOT, a.current), '--pilot', path.join(LOD, a.id), '--out', out,
    '--ship-tex', String(a.shipTex), '--ref-tex', String(a.shipTex * 8),
    ...(a.rig ? ['--rig', path.join(ROOT, a.rig), '--head-bone', a.headBone, '--rig-yaw', String(a.rigYaw)] : []), ...extra]
  return new Promise((resolve, reject) => {
    const t0 = Date.now()
    const child = spawn(blenderBinary(), args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let peak = 0, killed = false, tail = ''
    const watch = setInterval(() => {
      const kb = rssKb(child.pid)
      peak = Math.max(peak, kb)
      if (kb > LIMIT_KB && !killed) {
        killed = true
        child.kill('SIGKILL')
      }
    }, 500)
    child.stdout.on('data', d => {
      for (const line of d.toString().split('\n')) if (line.startsWith('pilot: ')) console.log(`${a.id} ${line.slice(7)}`)
      tail = (tail + d).slice(-4000)
    })
    child.stderr.on('data', d => { tail = (tail + d).slice(-4000) })
    child.on('close', code => {
      clearInterval(watch)
      const summary = `${a.id}: exit ${code}, peak ${(peak / 1048576).toFixed(2)} GB, ${((Date.now() - t0) / 1000).toFixed(0)} s`
      if (killed) return reject(new Error(`${summary} -- killed over the 4 GB limit`))
      if (code !== 0) return reject(new Error(`${summary}\n${tail}`))
      console.log(summary)
      resolve(peak)
    })
  })
}

const sep = process.argv.indexOf('--')
const ids = process.argv.slice(2, sep < 0 ? undefined : sep)
const extra = sep < 0 ? [] : process.argv.slice(sep + 1)
const picked = (ids.length ? ids : PILOT).map(assetOf)
console.log(`${picked.length} assets, ${JOBS} at a time`)
const failed = []
const queue = [...picked]
await Promise.all(Array.from({ length: JOBS }, async () => {
  for (let a; (a = queue.shift());) {
    try {
      await runOne(a, extra)
    } catch (e) {
      console.error(e.message)
      failed.push(a.id)
    }
  }
}))
const all = [...new Set([...PILOT, ...ids])].filter(id => fs.existsSync(path.join(OUT, id, 'metrics.json')))
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(all.map(id => {
  const { kind, plan, dense, tris } = assetOf(id)
  return { id, kind, plan, dense, tris }
}), null, 1))
if (failed.length) {
  console.error(`failed: ${failed.join(', ')}`)
  process.exit(1)
}
