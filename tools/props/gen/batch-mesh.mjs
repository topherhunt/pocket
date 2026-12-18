/**
 * Every image of a mesh manifest (default props-mesh) to its dense source mesh, which tools/mesh/adaptive/build.mjs then builds the
 * shipped LOD0 from (DESIGN §29, §43).
 *
 *   node --env-file=.env tools/props/gen/batch-mesh.mjs trellis [--manifest props-mesh] [--concurrency 6] [ids...]   (paid, ~$0.04 each)
 *
 * Every manifest shares work/ and work/batch-trellis.json, keyed by id, so an id another mesh manifest also uses is refused. A rerun
 * skips the ids recorded there and so only redoes failures; delete an id's entry to redo it. A task that timed out is collected, not
 * resubmitted.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickCandidate, readState, runTrellis, saveCandidate } from './workspace.mjs'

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

const concurrency = Number(flag('--concurrency', 6))
const wanted = new Set(rest)
const images = MANIFEST.images.filter((img) => !wanted.size || wanted.has(img.id))
if (wanted.size && images.length !== wanted.size) throw new Error(`not in ${MANIFEST_NAME}.json:${[...wanted].filter((id) => !images.some((i) => i.id === id))}`)
const missing = images.filter((img) => !fs.existsSync(path.join(ART, `${img.id}.jpg`)))
if (phase !== 'trellis') throw new Error('usage: batch-mesh.mjs trellis [--manifest props-mesh] [--concurrency 6] [ids...]')
if (missing.length) console.log(`no image yet, skipped: ${missing.map((i) => i.id).join(' ')}`)
await trellisAll(images.filter((img) => !missing.includes(img)), concurrency)
