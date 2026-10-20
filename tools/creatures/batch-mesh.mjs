/**
 * Every roster form from its mesh-source image to remeshed LOD tiers.
 *
 *   node --env-file=.env tools/creatures/batch-mesh.mjs trellis [--concurrency 12] [ids...]   (paid, ~$0.04 each)
 *   node tools/creatures/batch-mesh.mjs remesh [ids...]                                      (local, one Blender at a time)
 *
 * Each phase records per-id results in its own file under work/ (batch-trellis.json,
 * batch-remesh.json) and skips ids already recorded there, so a rerun only redoes
 * failures, and collects a timed-out task instead of resubmitting it. Run trellis as one process
 * per id (xargs -P 6): one TLS failure poisons a process's shared HTTP/2 session for every later
 * request. Delete an id's entry to redo it. creature-review.html reads both files.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickCandidate, readState, runTrellis, saveCandidate } from './workspace.mjs'
import { remeshCreature } from '../mesh/remesh.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const WORK = path.join(ROOT, 'tools/creatures/work')
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/concept/mesh-sources.json'), 'utf8'))
// Dense source, per design/43-remesh.md "Source density".
const TRELLIS_SETTINGS = { decimationTarget: 300000, textureSize: 2048 }

// `put` re-reads before writing because several processes may share one file (one per id under xargs -P).
const record = (phase) => {
  const file = path.join(WORK, `batch-${phase}.json`)
  const read = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {})
  return { data: read(), put: (id, v) => fs.writeFileSync(file, JSON.stringify({ ...read(), [id]: v }, null, 2)) }
}

/** The manifest image as this creature's picked candidate; found again by its prompt on a rerun. */
function stageSource(img) {
  const existing = readState(img.id).candidates.find((c) => c.prompt === img.prompt && c.model === MANIFEST.model)
  if (existing) return pickCandidate(img.id, existing.file)
  const png = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'batch-mesh-')), `${img.id}.png`)
  execFileSync('sips', ['-s', 'format', 'png', path.join(ROOT, 'design/pocket/art/mesh-sources', `${img.id}.jpg`), '--out', png], { stdio: 'ignore' })
  const file = saveCandidate(img.id, fs.readFileSync(png), 0, { prompt: img.prompt, aspectRatio: MANIFEST.aspect, model: MANIFEST.model })
  fs.rmSync(path.dirname(png), { recursive: true })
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
        // A task that timed out was already paid for: collect it rather than resubmit.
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

function remeshAll(images) {
  const meshes = record('trellis').data
  const rec = record('remesh')
  const todo = images.filter((img) => meshes[img.id]?.file && !rec.data[img.id]?.tiers)
  console.log(`remesh: ${todo.length} to run`)
  for (const img of todo) {
    const t0 = Date.now()
    try {
      // A tier no seal can collapse cleanly is dropped, keeping the coarser-budget tiers above it.
      let tiers = [2000, 1000, 500], r, dropped = []
      while (!r) {
        try {
          r = remeshCreature(img.id, { mesh: meshes[img.id].file, tiers })
        } catch (e) {
          const bad = Number(String(e.message).match(/no seal resolution gives a clean (\d+)-tri tier/)?.[1])
          if (!bad || tiers.length === 1) throw e
          dropped.push(String(e.message).match(/RuntimeError: (no seal.*)/)?.[1] ?? `${bad}`)
          tiers = tiers.filter((t) => t !== bad)
        }
      }
      rec.put(img.id, {
        mesh: r.from,
        ...(dropped.length ? { dropped } : {}),
        seconds: Math.round((Date.now() - t0) / 1000),
        tiers: r.tiers.map((t, i) => ({ file: r.saved[i].file, tris: t.tris, sealRes: t.sealRes, crossings: t.selfIntersections, charts: t.charts, fill: t.fill, bytes: r.saved[i].bytes })),
      })
      console.log(`ok   ${img.id}  ${r.tiers.map((t) => `${t.tris}@${t.sealRes}/x${t.selfIntersections}`).join(' ')}  ${Math.round((Date.now() - t0) / 1000)}s`)
    } catch (e) {
      rec.put(img.id, { mesh: meshes[img.id].file, error: String(e.message ?? e).slice(-600) })
      console.log(`FAIL ${img.id}: ${String(e.message ?? e).split('\n')[0].slice(0, 300)}`)
    }
  }
}

const [phase, ...rest] = process.argv.slice(2)
const ci = rest.indexOf('--concurrency')
const concurrency = ci < 0 ? 12 : Number(rest.splice(ci, 2)[1])
const wanted = new Set(rest)
const images = MANIFEST.images.filter((img) => !wanted.size || wanted.has(img.id))
if (wanted.size && images.length !== wanted.size) throw new Error(`not in mesh-sources.json: ${[...wanted].filter((id) => !images.some((i) => i.id === id))}`)
if (phase === 'trellis') await trellisAll(images, concurrency)
else if (phase === 'remesh') remeshAll(images)
else throw new Error('usage: batch-mesh.mjs trellis|remesh [--concurrency 12] [ids...]')
