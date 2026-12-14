// Runs lod_pilot.py over every shipped creature, person and generated prop that
// still has its dense source, one Blender per asset (JOBS at once) under a 4 GB
// RSS watchdog, into tmp/lod-pilot/assets/<id>/ for tmp/lod-pilot/index.html.
// An asset whose metrics.json exists is skipped unless named.
//   node tools/mesh/pilot/run.mjs [id ...] [-- extra lod_pilot.py args]
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { blenderBinary } from '../../creatures/blend-rig.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const OUT = path.join(ROOT, 'tmp/lod-pilot/assets')
const LIMIT_KB = 4 * 1024 * 1024
const JOBS = 3
const exists = f => fs.existsSync(path.join(ROOT, f))
const glbJson = f => {
  const b = fs.readFileSync(path.join(ROOT, f))
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
}
const trisOf = f => {
  const j = glbJson(f)
  return Math.round(j.meshes.flatMap(m => m.primitives).reduce((s, p) => s + j.accessors[p.indices].count / 3, 0))
}

// Rigs without a Head bone (fish, wisps) take the props' colour-gradient region instead.
const rigged = (id, kind) => {
  const dir = `tools/creatures/work/${id}`
  const current = `${dir}/meshes/${kind === 'creature' ? '0-lod2' : '0-lod1'}.glb`
  const head = glbJson(`${dir}/rigged.glb`).nodes.some(n => n.name === 'Head')
  return {
    id, kind, plan: JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'rig-map.json'))).plan, dense: `${dir}/meshes/0.glb`, current, tris: trisOf(current), shipTex: 256,
    ...(head ? { rig: `${dir}/rigged.glb`, headBone: 'Head', rigYaw: JSON.parse(fs.readFileSync(path.join(ROOT, `tools/creatures/rigs/${id}.json`))).frame.yaw, uvK: 2.2 } : {}),
  }
}
const prop = id => {
  const dir = `tools/props/gen/work/${id}/meshes`
  const shipTex = Number(execFileSync('magick', ['identify', '-format', '%w', path.join(ROOT, `public/gen-props/${id}-lod1.webp`)]).toString())
  return { id, kind: 'prop', plan: 'prop', dense: `${dir}/0.glb`, current: `${dir}/0-lod1.glb`, tris: trisOf(`${dir}/0-lod1.glb`), shipTex }
}

const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/creatures/roster/roster.json')))
const creatureIds = (Array.isArray(roster.forms) ? roster.forms.map(f => f.id) : Object.keys(roster.forms)).sort()
const personIds = fs.readdirSync(path.join(ROOT, 'public/creatures')).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4))
  .filter(id => exists(`tools/creatures/work/${id}/rigged.glb`) && exists(`tools/creatures/work/${id}/meshes/0.glb`)).sort()
const propIds = [...new Set(fs.readdirSync(path.join(ROOT, 'public/gen-props')).filter(f => /-lod1\.glb$/.test(f)).map(f => f.slice(0, -9)))]
  .filter(id => exists(`tools/props/gen/work/${id}/meshes/0.glb`) && exists(`tools/props/gen/work/${id}/meshes/0-lod1.glb`)).sort()

export const ASSETS = [...creatureIds.map(id => rigged(id, 'creature')), ...personIds.map(id => rigged(id, 'humanoid')), ...propIds.map(prop)]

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
    ...(a.rig ? ['--rig', path.join(ROOT, a.rig), '--head-bone', a.headBone, '--rig-yaw', String(a.rigYaw)] : []),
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
const picked = ids.length ? ids.map(id => ASSETS.find(a => a.id === id) ?? (() => { throw new Error(`unknown pilot asset ${id}`) })())
  : ASSETS.filter(a => !fs.existsSync(path.join(OUT, a.id, 'metrics.json')))
console.log(`${picked.length} of ${ASSETS.length} assets to build, ${JOBS} at a time`)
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
// The viewer lists only assets with metrics: a failed build leaves none.
const built = ASSETS.filter(a => fs.existsSync(path.join(OUT, a.id, 'metrics.json')))
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(built.map(({ id, kind, plan, dense, current, tris }) => ({ id, kind, plan, dense, current, tris })), null, 1))
if (failed.length) {
  console.error(`failed: ${failed.join(', ')}`)
  process.exit(1)
}
