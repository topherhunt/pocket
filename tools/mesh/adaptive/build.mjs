// Builds the shipped LOD0 of each named creature, person, generated prop, village building or generated plant (every shipped one without
// a current build when none is named), one Blender at a time (JOBS) under a 4 GB RSS watchdog, and installs it as the
// work dir's meshes/0-adaptive.glb, the only mesh the ship tools take (design/43-remesh.md); view it in models.html#<id>.
// A prop, building or plant takes one stage, still.py, into tmp/stills/, tmp/buildings/ or tmp/plants/<id>/, and a chest that opens is then cut at its lid (hinge.mjs), or a house given a dark inside behind each doorway (insides.mjs). A creature or person takes two into
// tmp/rigs/<id>/: adaptive_lod.py makes the triangles in shape/, then rig_texels.py gives them their texture.
//   node tools/mesh/adaptive/build.mjs [--cloud] [--compare] [--texels] [id ...] [-- extra adaptive_lod.py args]
// --cloud runs every Blender on Modal, all at once (tools/cloud/run.py; design/43-remesh.md "In the cloud"), and only installs here.
// --compare also scores the prop that ships now, into its metrics.json's `before`. --texels keeps an installed rig's triangles, so its
// binding and clips stand, and only textures it again.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { blenderBinary } from '../../creatures/blend-rig.mjs'
import { PAD, TILE } from '../../creatures/ship-roster.mjs'
import { BUILDING_TEX_PX, shipTexPx } from '../../props/gen/prop-roster.mjs'
import { BUILDINGS, SPECS } from '../../props/gen/specs.mjs'
import { writeLowSource } from '../../props/gen/source.mjs'
import { hinge } from './hinge.mjs'
import { insides } from './insides.mjs'
import { recolour } from './recolour.mjs'
import { glbJson as readJson, METHOD, stampGlb } from './stamp.mjs'
import { FLORA, PLANT_PAGES, PLANT_TEX } from '../../trees/flora-species.js'
import { batchOf } from '../../assets/batch.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
/** A creature's map fills its roster atlas tile inside the bleed (ship-roster.mjs), so it ships unscaled. */
const CREATURE_TEX = TILE - 2 * PAD, PERSON_TEX = 256
const LIMIT_KB = 4 * 1024 * 1024
const JOBS = 1
const exists = f => fs.existsSync(path.join(ROOT, f))
const glbJson = f => readJson(path.join(ROOT, f))
const trisOf = f => {
  const j = glbJson(f)
  return Math.round(j.meshes.flatMap(m => m.primitives).reduce((s, p) => s + j.accessors[p.indices].count / 3, 0))
}

// The budget is the remesh tier's: 1000 triangles for a creature, 2000 for a person.
const rigged = id => {
  const dir = `tools/creatures/work/${id}`
  const plan = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'rig-map.json'))).plan
  const kind = plan === 'human' ? 'humanoid' : 'creature'
  const sheet = `tools/creatures/rigs/${id}.json`, rig = exists(sheet) ? JSON.parse(fs.readFileSync(path.join(ROOT, sheet))) : null
  // `source` in the rig sheet names an edited mesh (tools/creatures/touch-mesh.mjs), whose tier sits beside it.
  const stem = (rig?.source ?? '0.glb').replace(/\.glb$/, '')
  const current = `${dir}/meshes/${stem}-${kind === 'creature' ? 'lod2' : 'lod1'}.glb`
  const head = glbJson(`${dir}/rigged.glb`).nodes.some(n => n.name === 'Head')
  return {
    id, kind, plan, dense: `${dir}/meshes/${stem}.glb`, current, tris: trisOf(current), shipTex: kind === 'creature' ? CREATURE_TEX : PERSON_TEX, install: `${dir}/meshes/0-adaptive.glb`, out: `tmp/rigs/${id}`,
    ...(head ? { rig: `${dir}/rigged.glb`, headBone: 'Head', rigYaw: rig.frame.yaw } : {}),
  }
}
// A still's size, budget and build options come from its concept manifest or the prop roster (specs.mjs). A building is metres across and has its own
// budget. A building's 512 px map is laid out in 2 x 2 pages, so it can split into four layers of the village's 256 px map array.
// A generation under LOW_TRIS (Tripo's) is low-poly already, so it keeps its triangles and only its texels are laid out again.
const BUILDING_TRIS = 4000, PROP_TRIS = 1000, LOW_TRIS = 5000
const prop = id => {
  const dir = `tools/props/gen/work/${id}/meshes`
  const at = { id, dense: `${dir}/0.glb`, install: `${dir}/0-adaptive.glb` }
  if (BUILDINGS.has(id)) {
    const b = BUILDINGS.get(id)
    if (!b.doors?.length) throw new Error(`${id}: give its concept manifest entry doors, boxes in metres round each door and doorframe (still.py game_frame)`)
    const regions = ['doors', 'occluders', 'patches', 'panes', 'openings', 'skirt'].flatMap(k => b[k] ? [`--${k}`, JSON.stringify(b[k])] : [])
    if (b.hangs) regions.push('--hangs')
    return { ...at, kind: 'building', metres: ['--height', b.heightM], regions, openings: b.openings, recolour: b.recolour, tris: BUILDING_TRIS, shipTex: BUILDING_TEX_PX, pages: 2, out: `tmp/buildings/${id}` }
  }
  const spec = SPECS.get(id)
  if (!(spec?.longestM > 0)) throw new Error(`${id}: no size -- give its concept manifest entry a longestM, its longest side in metres`)
  const dense = `${dir}/${spec.source ?? '0.glb'}`, low = trisOf(dense) < LOW_TRIS
  return { ...at, dense, kind: 'prop', spec, low, metres: ['--longest', spec.longestM], tris: low ? null : spec.tris ?? PROP_TRIS, shipTex: shipTexPx(spec), out: `tmp/stills/${id}` }
}
// A plant is named by its flora-species.js id and stands in the creature workspace as flora-<id>; its map ships as pages of flora layers.
const plant = id => {
  const s = FLORA[id], dir = `tools/creatures/work/flora-${id}/meshes`
  if (!(s.tris > 0 && s.heightM > 0)) throw new Error(`${id}: give its flora-species.js entry a tris budget and a heightM`)
  return { id, kind: 'plant', dense: `${dir}/0.glb`, install: `${dir}/0-adaptive.glb`, metres: ['--height', s.heightM], tris: s.tris, shipTex: PLANT_TEX, pages: PLANT_PAGES, out: `tmp/plants/${id}` }
}
const assetOf = id => FLORA[id]?.method === 'paint' ? plant(id) : exists(`tools/creatures/work/${id}/rigged.glb`) ? rigged(id) : exists(`tools/props/gen/work/${id}/meshes/0.glb`) ? prop(id)
  : (() => { throw new Error(`${id}: neither a rigged creature or person, a generated prop with a dense mesh, nor a generated plant in flora-species.js`) })()

const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/creatures/roster/roster.json')))
const creatureIds = (Array.isArray(roster.forms) ? roster.forms.map(f => f.id) : Object.keys(roster.forms)).sort()
const personIds = fs.readdirSync(path.join(ROOT, 'public/creatures')).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4))
  .filter(id => exists(`tools/creatures/work/${id}/rigged.glb`) && exists(`tools/creatures/work/${id}/meshes/0.glb`)).sort()
const stillIds = ['gen-props', 'gen-buildings'].flatMap(d => fs.readdirSync(path.join(ROOT, 'public', d))).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4)).sort()

const plantIds = Object.keys(FLORA).filter(id => FLORA[id].method === 'paint').sort()

export const SHIPPED = [...creatureIds, ...personIds, ...stillIds, ...plantIds].map(assetOf)

// By full path: a bare 'ps' spends a process id on every PATH folder it misses.
function rssKb(pid) {
  try {
    return Number(execFileSync('/bin/ps', ['-o', 'rss=', '-p', String(pid)]).toString().trim()) || 0
  } catch {
    return 0
  }
}

/** An asset's Blender runs, in order, as [script, args]. */
function stagesOf(a, extra) {
  const out = path.join(ROOT, a.out), dense = path.join(ROOT, a.dense)
  fs.mkdirSync(out, { recursive: true })
  if (a.plan) {
    const rig = a.rig ? ['--rig', path.join(ROOT, a.rig), '--head-bone', a.headBone, '--rig-yaw', String(a.rigYaw)] : []
    const shape = ['adaptive_lod.py', ['--dense', dense, '--current', path.join(ROOT, a.current), '--tris', String(a.tris), '--out', path.join(out, 'shape'), ...rig, ...extra]]
    return [...(texels ? [] : [shape]), ['rig_texels.py', ['--dense', dense, '--mesh', texels ? path.join(ROOT, a.install) : path.join(out, 'shape/mesh.glb'), '--px', String(a.shipTex), '--out', out, ...rig]]]
  }
  const shipped = path.join(ROOT, `public/${a.kind === 'building' ? 'gen-buildings' : 'gen-props'}/${a.id}.glb`), source = a.low ? path.join(out, 'source.glb') : dense
  if (a.low) writeLowSource(dense, source, a.spec)
  return [['still.py', ['--dense', source, ...a.metres.map(String), '--px', String(a.shipTex), '--out', out, ...(a.tris ? ['--tris', String(a.tris)] : []),
    ...(a.kind === 'building' ? ['--building', ...a.regions] : []), ...(a.pages ? ['--pages', String(a.pages)] : []), ...(a.spec?.anyWayUp ? ['--any-way-up'] : []), ...['mirror', 'shaft', 'floors', 'smooth', 'seal'].flatMap(k => a.spec?.[k] ? [`--${k}`, JSON.stringify(a.spec[k])] : []), ...(compare && fs.existsSync(shipped) ? ['--against', shipped] : [])]]]
}

const blenderArgs = (script, scriptArgs) => ['--background', '--factory-startup', '--python-exit-code', '1', '--python', path.join(import.meta.dirname, script), '--', ...scriptArgs]

function runBlender(a, script, scriptArgs) {
  const args = blenderArgs(script, scriptArgs)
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
    }, 1000)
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

// Every Blender at once on Modal, each asset installed as it lands; resolves to the ids that failed.
function runCloud(assets, extra) {
  const pythons = ['tools/mesh', 'tools/mesh/adaptive'].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.py')).map(f => `${d}/${f}`))
  const jobs = assets.map(a => {
    const stages = stagesOf(a, extra)
    const inputs = stages.flatMap(s => s[1]).filter(s => s.startsWith(ROOT) && fs.statSync(s, { throwIfNoEntry: false })?.isFile()).map(f => path.relative(ROOT, f))
    return { id: a.id, on: 'blender', files: [...new Set([...pythons, ...inputs])], out: a.out, cmds: stages.map(s => ['blender', '--threads', '8', ...blenderArgs(...s).map(v => v.startsWith(ROOT) ? `/repo${v.slice(ROOT.length)}` : v)]) }
  })
  const list = path.join(ROOT, `tmp/cloud-jobs-${process.pid}.json`)
  fs.writeFileSync(list, JSON.stringify(jobs))
  const waiting = new Map(assets.map(a => [a.id, a]))
  return new Promise((resolve, reject) => {
    const child = spawn('modal', ['run', 'tools/cloud/run.py', '--jobs', list], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] })
    child.on('error', reject)
    createInterface({ input: child.stdout }).on('line', line => {
      if (!line.startsWith('cloud: ')) return console.log(line)
      const { id, code, seconds, cpu, tail } = JSON.parse(line.slice(7))
      console.log(`${id}: exit ${code}, ${seconds} s in the cloud, ${cpu} s of CPU`)
      if (code !== 0) return console.error(tail)
      // One asset's fault must not lose the others still on their way.
      try { install(waiting.get(id)) } catch (e) { return console.error(`${id}: ${e.message}`) }
      waiting.delete(id)
    }).on('close', () => { fs.rmSync(list); resolve([...waiting.keys()]) })
  })
}

function install(a) {
  const { frame, mesh: { curtain = 0 }, textures: { mesh: { rms, detail, fill } } } = JSON.parse(fs.readFileSync(path.join(ROOT, a.out, 'metrics.json')))
  let built = path.join(ROOT, a.out, 'mesh.glb')
  if (a.spec?.hinge) hinge(built, a.spec.hinge, a.spec.longestM, a.shipTex)
  if (a.openings) {
    const housed = path.join(ROOT, a.out, 'housed.glb'), { tris, wide, patch } = insides(built, housed, a.openings, frame, curtain, a.pages)
    built = housed
    console.log(`${a.id}: ${tris} triangles inside, back walls ${wide} times their doorways, wearing the map's ${patch}`)
  }
  const to = path.join(ROOT, a.install)
  if (a.recolour) recolour(built, to, a.recolour)
  stampGlb(a.recolour ? to : built, to, { rms, detail, fill })
}

const sep = process.argv.indexOf('--')
const args = process.argv.slice(2, sep < 0 ? undefined : sep)
const cloud = args.includes('--cloud'), compare = args.includes('--compare'), texels = args.includes('--texels')
const ids = args.filter(a => !a.startsWith('--'))
const extra = sep < 0 ? [] : process.argv.slice(sep + 1)
const picked = ids.length ? ids.map(assetOf) : SHIPPED.filter(a => (!texels || a.plan) && (!exists(a.install) || glbJson(a.install).asset.extras?.mesh?.method !== METHOD))
// Every asset models.html shows is in a review batch (tools/assets/batch.mjs); plants are not shown there.
const batches = batchOf(), untagged = picked.filter(a => a.kind !== 'plant' && !batches.has(a.id)).map(a => a.id)
if (untagged.length) throw new Error(`build: ${untagged.join(' ')} in no review batch; tag them first: node tools/assets/batch.mjs --note "<what they are>" ${untagged.join(' ')}`)
console.log(`${picked.length} assets to build, ${cloud ? 'in the cloud' : `${JOBS} at a time`}`)
const failed = cloud ? await runCloud(picked, extra) : []
const queue = cloud ? [] : [...picked]
await Promise.all(Array.from({ length: JOBS }, async () => {
  for (let a; (a = queue.shift());) {
    try {
      for (const stage of stagesOf(a, extra)) await runBlender(a, ...stage)
      install(a)
    } catch (e) {
      console.error(e.message)
      failed.push(a.id)
    }
  }
}))
if (failed.length) {
  console.error(`failed: ${failed.join(', ')}`)
  process.exit(1)
}
