// Builds the adaptive LOD0 of each named creature, person or generated prop (all
// shipped ones without a build when none is named), one Blender per stage and asset
// (JOBS at once) under a 4 GB RSS watchdog: adaptive_lod.py makes the mesh into
// tmp/lod-pilot/assets/<id>/, then error_texels.py lays out its texels into
// tmp/texel-pilot/assets/<id>/. Every weighted.glb is installed as the work dir's
// meshes/0-adaptive.glb, the only mesh the ship tools take (design/43-remesh.md); view it
// in assets.html#<id>.
//   node tools/mesh/adaptive/build.mjs [id ...] [-- extra adaptive_lod.py args]
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { blenderBinary } from '../../creatures/blend-rig.mjs'
import { readMeta } from '../../props/gen/workspace.mjs'
import { shipTexPx } from '../../props/gen/prop-roster.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const OUT = path.join(ROOT, 'tmp/lod-pilot/assets')
const TEXELS = path.join(ROOT, 'tmp/texel-pilot/assets')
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

// The budget is the remesh tier's: 1000 triangles for a creature, 2000 for a person.
// Rigs without a Head bone (fish, wisps) take the props' colour-gradient region instead.
const rigged = id => {
  const dir = `tools/creatures/work/${id}`
  const plan = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'rig-map.json'))).plan
  const kind = plan === 'human' ? 'humanoid' : 'creature'
  const current = `${dir}/meshes/${kind === 'creature' ? '0-lod2' : '0-lod1'}.glb`
  const head = glbJson(`${dir}/rigged.glb`).nodes.some(n => n.name === 'Head')
  return {
    id, kind, plan, dense: `${dir}/meshes/0.glb`, current, tris: trisOf(current), shipTex: 256, install: `${dir}/meshes/0-adaptive.glb`,
    ...(head ? { rig: `${dir}/rigged.glb`, headBone: 'Head', rigYaw: JSON.parse(fs.readFileSync(path.join(ROOT, `tools/creatures/rigs/${id}.json`))).frame.yaw, uvK: 2.2 } : {}),
  }
}
// A village building is metres across, so it is exempt from the props' texture cap.
const BUILDINGS = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/concept/villages-mesh.json'))).images.map(i => i.id))
const BUILDING_TEX = 512
const prop = id => {
  const dir = `tools/props/gen/work/${id}/meshes`
  return { id, kind: 'prop', plan: 'prop', dense: `${dir}/0.glb`, current: `${dir}/0-lod1.glb`, tris: trisOf(`${dir}/0-lod1.glb`), shipTex: BUILDINGS.has(id) ? BUILDING_TEX : shipTexPx(readMeta(id)), install: `${dir}/0-adaptive.glb` }
}
const assetOf = id => exists(`tools/creatures/work/${id}/rigged.glb`) ? rigged(id) : exists(`tools/props/gen/work/${id}/meshes/0.glb`) ? prop(id)
  : (() => { throw new Error(`${id}: neither a rigged creature or person nor a generated prop with a dense mesh`) })()

const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/creatures/roster/roster.json')))
const creatureIds = (Array.isArray(roster.forms) ? roster.forms.map(f => f.id) : Object.keys(roster.forms)).sort()
const personIds = fs.readdirSync(path.join(ROOT, 'public/creatures')).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4))
  .filter(id => exists(`tools/creatures/work/${id}/rigged.glb`) && exists(`tools/creatures/work/${id}/meshes/0.glb`)).sort()
const propIds = fs.readdirSync(path.join(ROOT, 'public/gen-props')).filter(f => /^[a-z0-9-]+\.glb$/.test(f)).map(f => f.slice(0, -4))
  .filter(id => exists(`tools/props/gen/work/${id}/meshes/0.glb`) && exists(`tools/props/gen/work/${id}/meshes/0-lod1.glb`)).sort()

export const SHIPPED = [...creatureIds, ...personIds, ...propIds].map(assetOf)

function rssKb(pid) {
  try {
    return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)]).toString().trim()) || 0
  } catch {
    return 0
  }
}

// The texel stage needs the mesh stage's both.glb, which a mesh-only build (extra args) does not write.
async function runOne(a, extra) {
  const out = path.join(OUT, a.id), texels = path.join(TEXELS, a.id)
  fs.mkdirSync(out, { recursive: true })
  const bakeTex = String(Math.max(512, a.shipTex * 2))
  const rig = a.rig ? ['--rig', path.join(ROOT, a.rig), '--head-bone', a.headBone, '--rig-yaw', String(a.rigYaw)] : []
  await runBlender(a, 'adaptive_lod.py', ['--dense', path.join(ROOT, a.dense), '--current', path.join(ROOT, a.current), '--tris', String(a.tris), '--out', out,
    ...rig, '--tex', bakeTex, '--ship-tex', String(a.shipTex), ...(a.uvK ? ['--uv-k', String(a.uvK)] : []), ...extra])
  if (!fs.existsSync(path.join(out, 'both.glb'))) return
  fs.mkdirSync(texels, { recursive: true })
  await runBlender(a, 'error_texels.py', ['--dense', path.join(ROOT, a.dense), '--current', path.join(ROOT, a.current), '--pilot', out, '--out', texels,
    '--tex', bakeTex, '--ship-tex', String(a.shipTex), '--ref-tex', String(a.shipTex * 8), ...rig])
}

function runBlender(a, script, scriptArgs) {
  const args = ['--background', '--factory-startup', '--python-exit-code', '1', '--python', path.join(import.meta.dirname, script), '--', ...scriptArgs]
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
      const summary = `${a.id} ${script}: exit ${code}, peak ${(peak / 1048576).toFixed(2)} GB, ${((Date.now() - t0) / 1000).toFixed(0)} s`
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
const picked = ids.length ? ids.map(assetOf) : SHIPPED.filter(a => !fs.existsSync(path.join(OUT, a.id, 'metrics.json')))
console.log(`${picked.length} assets to build, ${JOBS} at a time`)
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
// An asset is installed only if both stages left metrics: a failed stage leaves none.
const all = [...SHIPPED, ...picked.filter(a => !SHIPPED.some(s => s.id === a.id))]
const built = all.filter(a => fs.existsSync(path.join(OUT, a.id, 'metrics.json')))
const laid = built.filter(a => !failed.includes(a.id) && fs.existsSync(path.join(TEXELS, a.id, 'metrics.json')))
for (const a of laid) {
  const from = path.join(TEXELS, a.id, 'weighted.glb'), to = path.join(ROOT, a.install)
  if (!fs.existsSync(to) || !fs.readFileSync(from).equals(fs.readFileSync(to))) fs.copyFileSync(from, to)
}
if (failed.length) {
  console.error(`failed: ${failed.join(', ')}`)
  process.exit(1)
}
