/**
 * Every image of a mesh manifest (default props-mesh) to its sealed remesh tier, the frame and budget
 * tools/mesh/adaptive/build.mjs builds the shipped LOD0 at (DESIGN §29, §43).
 *
 *   node --env-file=.env tools/props/gen/batch-mesh.mjs trellis [--manifest props-mesh] [--concurrency 6] [ids...]   (paid, ~$0.04 each)
 *   node tools/props/gen/batch-mesh.mjs remesh [--manifest props-mesh] [--tiers 1000] [ids...]                      (local, one Blender at a time)
 *
 * Every manifest shares work/ and its batch records, keyed by id, so an id
 * another mesh manifest also uses is refused.
 * Each phase records per-id results in work/batch-<phase>.json and skips ids
 * already recorded there, so a rerun only redoes failures; delete an id's
 * entry to redo it. A trellis task that timed out is collected, not resubmitted.
 * The remesh is the pipeline session's tools/mesh/remesh.py, run under a 4 GB
 * RSS watchdog and filed into this workspace's meshes/<n>-lod<k>.glb.
 */

import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { blenderBinary } from '../../creatures/blend-rig.mjs'
import { pickCandidate, readState, runTrellis, saveCandidate, saveLod } from './workspace.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const WORK = path.join(ROOT, 'tools/props/gen/work')
const [phase, ...rest] = process.argv.slice(2)
const flag = (name, dflt) => {
  const i = rest.indexOf(name)
  return i < 0 ? dflt : rest.splice(i, 2)[1]
}
const MANIFEST_NAME = flag('--manifest', 'props-mesh')
const readManifest = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, `tools/concept/${name}.json`), 'utf8'))
const MANIFEST = readManifest(MANIFEST_NAME)
const ART = path.join(ROOT, `design/pocket/art/${MANIFEST_NAME}`)
for (const other of fs.readdirSync(path.join(ROOT, 'tools/concept')).filter((f) => f.endsWith('-mesh.json') && f !== `${MANIFEST_NAME}.json`)) {
  const theirs = new Set(readManifest(other.slice(0, -5)).images.map((i) => i.id))
  const shared = MANIFEST.images.filter((i) => theirs.has(i.id)).map((i) => i.id)
  if (shared.length) throw new Error(`${MANIFEST_NAME}.json shares ids with ${other}, and both would write work/<id>: ${shared}`)
}
// Dense source, per design/43-remesh.md "Source density".
const TRELLIS_SETTINGS = { decimationTarget: 300000, textureSize: 2048 }
const RSS_CAP_KB = 4 * 1024 * 1024

// `put` re-reads before writing because several processes may share one file.
const record = (phase) => {
  const file = path.join(WORK, `batch-${phase}.json`)
  const read = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {})
  return { data: read(), put: (id, v) => fs.writeFileSync(file, JSON.stringify({ ...read(), [id]: v }, null, 2)) }
}

const modelOf = (img) => img.model ?? MANIFEST.model

/** The manifest image as this prop's picked candidate; found again by its prompt on a rerun. */
function stageSource(img) {
  const existing = readState(img.id).candidates.find((c) => c.prompt === img.prompt && c.model === modelOf(img))
  if (existing) return pickCandidate(img.id, existing.file)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'props-mesh-'))
  const png = path.join(tmp, `${img.id}.png`)
  execFileSync('sips', ['-s', 'format', 'png', path.join(ART, `${img.id}.jpg`), '--out', png], { stdio: 'ignore' })
  const file = saveCandidate(img.id, fs.readFileSync(png), 0, { prompt: img.prompt, aspectRatio: img.aspect ?? MANIFEST.aspect, model: modelOf(img) })
  fs.rmSync(tmp, { recursive: true })
  return pickCandidate(img.id, file)
}

async function trellisAll(images, concurrency) {
  const rec = record('trellis')
  const todo = images.filter((img) => !rec.data[img.id]?.file)
  console.log(`trellis: ${todo.length} to run, ${concurrency} at a time`)
  let next = 0
  let spent = 0
  const worker = async () => {
    while (next < todo.length) {
      const img = todo[next++]
      const t0 = Date.now()
      try {
        stageSource(img)
        const resume = rec.data[img.id]?.error?.match(/Runware task (\S+) still running/)?.[1] ?? null
        const r = await runTrellis(img.id, TRELLIS_SETTINGS, { resume, timeoutMs: 15 * 60 * 1000 })
        spent += r.credits / 100
        rec.put(img.id, { file: r.file, taskId: r.taskId, usd: r.credits / 100, seconds: Math.round((Date.now() - t0) / 1000) })
        console.log(`ok   ${img.id} -> ${r.file}  $${(r.credits / 100).toFixed(3)}  ${Math.round((Date.now() - t0) / 1000)}s  (total $${spent.toFixed(2)})`)
      } catch (e) {
        const msg = `${e.message ?? e}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ''}`
        rec.put(img.id, { error: msg.slice(0, 600) })
        console.log(`FAIL ${img.id}: ${msg.slice(0, 300)}`)
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  console.log(`trellis done: $${spent.toFixed(2)} this run`)
}

/** Runs Blender to completion, killing it if its resident set passes RSS_CAP_KB. */
function blender(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(blenderBinary(), args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = '', stderr = '', killed = null
    child.stdout.on('data', (d) => { stdout += d })
    child.stderr.on('data', (d) => { stderr += d })
    const watch = setInterval(() => {
      let kb = 0
      try { kb = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(child.pid)], { encoding: 'utf8' }).trim()) } catch { return }
      if (kb > RSS_CAP_KB) { killed = kb; child.kill('SIGKILL') }
    }, 1000)
    child.on('error', (e) => { clearInterval(watch); reject(e) })
    child.on('close', () => {
      clearInterval(watch)
      if (killed) reject(new Error(`Blender killed at ${(killed / 1048576).toFixed(1)} GB RSS`))
      else resolve({ stdout, stderr })
    })
  })
}

async function remeshOne(id, mesh, tiers) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), `remesh-${id}-`))
  try {
    // Blender exits 0 after a Python exception and prints the traceback on stderr.
    const run = await blender([
      '--background', '--factory-startup', '--python', path.join(ROOT, 'tools/mesh/remesh.py'),
      '--', '--in', path.join(WORK, id, 'meshes', mesh), '--out-prefix', path.join(out, 't'), '--tiers', tiers.join(','), '--tex', '512',
    ])
    const tierStats = run.stdout.split('\n').filter((l) => l.startsWith('remesh: ')).map((l) => JSON.parse(l.slice(8))).filter((s) => s.stage === 'tier')
    if (tierStats.length !== tiers.length) throw new Error(`Blender finished ${tierStats.length} of ${tiers.length} tiers:\n${run.stderr.slice(-1500)}`)
    const saved = tierStats.map((s, i) => saveLod(id, i + 1, fs.readFileSync(s.file),
      { mesh, stats: { tris: s.tris, targetTris: s.targetTris, uvMode: 'baked', kind: 'remesh' } }))
    return { tierStats, saved }
  } finally {
    fs.rmSync(out, { recursive: true, force: true })
  }
}

async function remeshAll(images, wantTiers) {
  const meshes = record('trellis').data
  const rec = record('remesh')
  const todo = images.filter((img) => meshes[img.id]?.file && !rec.data[img.id]?.tiers)
  console.log(`remesh: ${todo.length} to run`)
  for (const img of todo) {
    const t0 = Date.now()
    const mesh = meshes[img.id].file
    try {
      // A tier no seal can collapse cleanly is dropped, keeping the coarser-budget tiers above it.
      let tiers = wantTiers, r, dropped = []
      while (!r) {
        try {
          r = await remeshOne(img.id, mesh, tiers)
        } catch (e) {
          const bad = Number(String(e.message).match(/no seal resolution gives a clean (\d+)-tri tier/)?.[1])
          if (!bad || tiers.length === 1) throw e
          dropped.push(bad)
          tiers = tiers.filter((t) => t !== bad)
        }
      }
      rec.put(img.id, {
        mesh,
        ...(dropped.length ? { dropped } : {}),
        seconds: Math.round((Date.now() - t0) / 1000),
        tiers: r.tierStats.map((t, i) => ({ file: r.saved[i].file, tris: t.tris, sealRes: t.sealRes, crossings: t.selfIntersections, charts: t.charts, fill: t.fill, bytes: r.saved[i].bytes })),
      })
      console.log(`ok   ${img.id}  ${r.tierStats.map((t) => `${t.tris}@${t.sealRes}/x${t.selfIntersections}`).join(' ')}  ${Math.round((Date.now() - t0) / 1000)}s`)
    } catch (e) {
      rec.put(img.id, { mesh, error: String(e.message ?? e).slice(-600) })
      console.log(`FAIL ${img.id}: ${String(e.message ?? e).split('\n')[0].slice(0, 300)}`)
    }
  }
}

const concurrency = Number(flag('--concurrency', 6))
const tiers = flag('--tiers', '1000').split(',').map(Number)
const wanted = new Set(rest)
const images = MANIFEST.images.filter((img) => !wanted.size || wanted.has(img.id))
if (wanted.size && images.length !== wanted.size) throw new Error(`not in ${MANIFEST_NAME}.json:${[...wanted].filter((id) => !images.some((i) => i.id === id))}`)
const missing = images.filter((img) => !fs.existsSync(path.join(ART, `${img.id}.jpg`)))
if (phase === 'trellis') {
  if (missing.length) console.log(`no image yet, skipped: ${missing.map((i) => i.id).join(' ')}`)
  await trellisAll(images.filter((img) => !missing.includes(img)), concurrency)
} else if (phase === 'remesh') await remeshAll(images, tiers)
else throw new Error('usage: batch-mesh.mjs trellis|remesh [--concurrency 6] [--tiers 1000] [ids...]')
