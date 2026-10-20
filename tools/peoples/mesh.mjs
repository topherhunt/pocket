/**
 * One peoples-mesh source image to remeshed LOD tiers, one id per process.
 *
 *   node --env-file=.env tools/peoples/mesh.mjs trellis <id> [--resume <taskId>]   (paid, ~$0.02)
 *   node tools/peoples/mesh.mjs remesh <id> [--seal-res 192,128] [--ray m] [--ray-far m] [--cage m] [--focus z>0.85:4] [--normals transfer]
 *     (local Blender, run under a 4 GB watchdog; flags per design/43-remesh.md)
 *
 * Reuses the creature workspace (tools/creatures/work/<id>/), so state.json records the
 * candidate, the paid mesh and the tiers. tools/creatures/batch-mesh.mjs is the reference.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickCandidate, readState, runTrellis, saveCandidate } from '../creatures/workspace.mjs'
import { remeshCreature } from '../mesh/remesh.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/concept/peoples-mesh.json'), 'utf8'))
// Dense source, per design/43-remesh.md "Source density".
const TRELLIS_SETTINGS = { decimationTarget: 300000, textureSize: 2048 }

function stageSource(img) {
  const existing = readState(img.id).candidates.find((c) => c.prompt === img.prompt && c.model === MANIFEST.model)
  if (existing) return pickCandidate(img.id, existing.file)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'peoples-mesh-'))
  const png = path.join(tmp, `${img.id}.png`)
  execFileSync('sips', ['-s', 'format', 'png', path.join(ROOT, 'design/pocket/art/peoples-mesh', `${img.id}.jpg`), '--out', png], { stdio: 'ignore' })
  const file = saveCandidate(img.id, fs.readFileSync(png), 0, { prompt: img.prompt, aspectRatio: MANIFEST.aspect, model: MANIFEST.model })
  fs.rmSync(tmp, { recursive: true })
  return pickCandidate(img.id, file)
}

const [phase, id, ...rest] = process.argv.slice(2)
const img = MANIFEST.images.find((i) => i.id === id)
if (!img) throw new Error(`usage: mesh.mjs trellis|remesh <id> -- "${id}" is not in peoples-mesh.json`)

if (phase === 'trellis') {
  if (readState(id).meshes?.length) throw new Error(`${id} already has a mesh -- a second TRELLIS run spends money; delete it from state.json first`)
  stageSource(img)
  const ri = rest.indexOf('--resume')
  // A task that timed out was already paid for: collect it with --resume rather than resubmit.
  const r = await runTrellis(id, TRELLIS_SETTINGS, { resume: ri < 0 ? null : rest[ri + 1], timeoutMs: 15 * 60 * 1000 })
  console.log(`ok ${id} -> ${r.path}  $${(r.credits / 100).toFixed(3)}`)
} else if (phase === 'remesh') {
  const flag = (name) => { const i = rest.indexOf(name); return i < 0 ? null : rest[i + 1] }
  const r = remeshCreature(id, {
    sealRes: flag('--seal-res')?.split(',').map(Number),
    ray: flag('--ray') == null ? null : Number(flag('--ray')),
    cage: flag('--cage') == null ? null : Number(flag('--cage')),
    rayFar: flag('--ray-far') == null ? null : Number(flag('--ray-far')),
    focus: flag('--focus'),
    normals: flag('--normals'),
  })
  console.log(`ok ${id} <- ${r.from}  ${r.tiers.map((t) => `${t.tris}@${t.sealRes}/x${t.selfIntersections}${t.focusGain ? ` focus x${t.focusGain}` : ''}${t.farShare != null ? ` far ${(t.farShare * 100).toFixed(0)}%` : ''}`).join(' ')}`)
  for (const s of r.saved) console.log(`   ${s.file}  ${s.bytes} B`)
} else {
  throw new Error('usage: mesh.mjs trellis|remesh <id>')
}
