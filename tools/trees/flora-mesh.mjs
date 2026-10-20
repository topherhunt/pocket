/**
 * A flora mesh-source image (design/pocket/art/flora-mesh/<id>.jpg) to remeshed LOD tiers.
 *
 *   node --env-file=.env tools/trees/flora-mesh.mjs trellis <ids...>   (paid, ~$0.02 each)
 *   node tools/trees/flora-mesh.mjs remesh <ids...>                    (local, one Blender at a time)
 *
 * Works in the creature workspace as tools/creatures/work/flora-<id>/, so the bench and its LOD
 * ladder list the tiers. A trellis rerun pays for a new mesh; remesh reads the picked one.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickCandidate, readState, runTrellis, saveCandidate } from '../creatures/workspace.mjs'
import { remeshCreature } from '../mesh/remesh.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/concept/flora-mesh.json'), 'utf8'))
// Dense source, per design/43-remesh.md "Source density".
const TRELLIS_SETTINGS = { decimationTarget: 300000, textureSize: 2048 }
// Per manifest `slot`, the budgets in design/pocket/flora/species.md "Routes".
const SLOTS = { canopy: { tiers: [4000, 2000, 1000], tex: 1024 }, small: { tiers: [2000, 1000, 500], tex: 512 } }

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

function remesh(img, work) {
  // A tier no seal can collapse cleanly is dropped, keeping the coarser-budget tiers above it.
  const slot = SLOTS[img.slot]
  if (!slot) throw new Error(`${img.id}: slot must be one of ${Object.keys(SLOTS)}, got ${img.slot}`)
  let tiers = slot.tiers
  for (;;) {
    try {
      const r = remeshCreature(work, { tiers, tex: slot.tex })
      console.log(`ok   ${img.id}  ${r.tiers.map((t, i) => `${t.tris}@${t.sealRes}/x${t.selfIntersections} ${r.saved[i].file}`).join('  ')}`)
      return
    } catch (e) {
      const bad = Number(String(e.message).match(/no seal resolution gives a clean (\d+)-tri tier/)?.[1])
      if (!bad || tiers.length === 1) throw e
      console.log(`drop ${img.id} ${bad}-tri tier: no clean seal`)
      tiers = tiers.filter((t) => t !== bad)
    }
  }
}

const [phase, ...ids] = process.argv.slice(2)
if (!['trellis', 'remesh'].includes(phase) || !ids.length) throw new Error('usage: flora-mesh.mjs trellis|remesh <ids...>')
for (const id of ids) {
  const img = MANIFEST.images.find((i) => i.id === id)
  if (!img) throw new Error(`not in flora-mesh.json: ${id}`)
  if (phase === 'trellis') await trellis(img, `flora-${id}`)
  else remesh(img, `flora-${id}`)
}
