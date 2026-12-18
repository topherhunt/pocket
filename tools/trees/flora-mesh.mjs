/**
 * A flora mesh-source image (design/pocket/art/flora-mesh/<id>.jpg) to a dense TRELLIS mesh, meshes/0.glb in the creature workspace
 * tools/creatures/work/flora-<id>/. A rerun pays for a new mesh. What ships is built from it, like every generated mesh
 * (design/43-remesh.md): give the species a flora-species.js entry, then node tools/mesh/adaptive/build.mjs <species id>.
 *
 *   node --env-file=.env tools/trees/flora-mesh.mjs <ids...>   (paid, ~$0.02 each)
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickCandidate, readState, runTrellis, saveCandidate } from '../creatures/workspace.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/concept/flora-mesh.json'), 'utf8'))
// Dense source, per design/43-remesh.md "Source density".
const TRELLIS_SETTINGS = { decimationTarget: 300000, textureSize: 2048 }

/** The manifest image as the picked candidate; found again by its prompt on a rerun. */
function stageSource(img, work) {
  const existing = readState(work).candidates.find((c) => c.prompt === img.prompt && c.model === MANIFEST.model)
  if (existing) return pickCandidate(work, existing.file)
  const jpg = path.join(ROOT, 'design/pocket/art/flora-mesh', `${img.id}.jpg`)
  if (!fs.existsSync(jpg)) throw new Error(`no mesh-source image ${jpg} -- generate it first`)
  const png = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flora-mesh-')), `${img.id}.png`)
  execFileSync('sips', ['-s', 'format', 'png', jpg, '--out', png], { stdio: 'ignore' })
  const file = saveCandidate(work, fs.readFileSync(png), 0, { prompt: img.prompt, aspectRatio: img.aspect ?? MANIFEST.aspect, model: MANIFEST.model })
  fs.rmSync(path.dirname(png), { recursive: true })
  return pickCandidate(work, file)
}

async function trellis(img, work) {
  stageSource(img, work)
  const r = await runTrellis(work, TRELLIS_SETTINGS, { timeoutMs: 15 * 60 * 1000 })
  console.log(`ok   ${img.id} -> ${r.path}  $${(r.credits / 100).toFixed(3)}`)
}

const ids = process.argv.slice(2)
if (!ids.length) throw new Error('usage: flora-mesh.mjs <ids...>')
for (const id of ids) {
  const img = MANIFEST.images.find((i) => i.id === id)
  if (!img) throw new Error(`not in flora-mesh.json: ${id}`)
  await trellis(img, `flora-${id}`)
}
