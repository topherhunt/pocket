// Runs lod_pilot.py over the pilot assets, one Blender per asset under a 4 GB
// RSS watchdog, into tmp/lod-pilot/assets/<id>/ for tmp/lod-pilot/index.html.
//   node tools/mesh/pilot/run.mjs [id ...] [-- extra lod_pilot.py args]
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { blenderBinary } from '../../creatures/blend-rig.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const OUT = path.join(ROOT, 'tmp/lod-pilot/assets')
const LIMIT_KB = 4 * 1024 * 1024
const creature = id => `tools/creatures/work/${id}`

const rigged = (id, kind, plan) => ({
  id, kind, plan, dense: `${creature(id)}/meshes/0.glb`, rig: `${creature(id)}/rigged.glb`, headBone: 'Head', uvK: 2.2,
  ...(kind === 'creature' ? { current: `${creature(id)}/meshes/0-lod2.glb`, tris: 1000, shipTex: 256 } : { current: `${creature(id)}/meshes/0-lod1.glb`, tris: 2000 }),
})
const prop = id => ({ id, kind: 'prop', plan: 'prop', dense: `tools/props/gen/work/${id}/meshes/0.glb`, current: `tools/props/gen/work/${id}/meshes/0-lod1.glb`, tris: 1000, shipTex: 256 })

export const ASSETS = [
  rigged('rimebear', 'creature', 'quadruped'),
  rigged('bladewing', 'creature', 'bird'),
  rigged('abyssweaver', 'creature', 'spider'),
  rigged('greatcoil', 'creature', 'serpent'),
  rigged('gravelfist', 'creature', 'wyvern'),
  rigged('human-male-a', 'humanoid', 'human'),
  rigged('leafkin-female-a', 'humanoid', 'human'),
  prop('crate'),
  prop('handcart'),
  prop('sign-creature'),
]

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
  const args = ['--background', '--factory-startup', '--python-exit-code', '1', '--python', path.join(import.meta.dirname, 'lod_pilot.py'), '--',
    '--dense', path.join(ROOT, a.dense), '--current', path.join(ROOT, a.current), '--tris', String(a.tris), '--out', out,
    ...(a.rig ? ['--rig', path.join(ROOT, a.rig), '--head-bone', a.headBone] : []),
    ...(a.shipTex ? ['--ship-tex', String(a.shipTex)] : []), ...(a.uvK ? ['--uv-k', String(a.uvK)] : []), ...extra]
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
const picked = ids.length ? ids.map(id => ASSETS.find(a => a.id === id) ?? (() => { throw new Error(`unknown pilot asset ${id}`) })()) : ASSETS
const failed = []
for (const a of picked) {
  try {
    await runOne(a, extra)
  } catch (e) {
    console.error(e.message)
    failed.push(a.id)
  }
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(ASSETS.map(({ id, kind, plan, dense, current, tris }) => ({ id, kind, plan, dense, current, tris })), null, 1))
if (failed.length) {
  console.error(`failed: ${failed.join(', ')}`)
  process.exit(1)
}
