/**
 * Seal, remesh and re-bake one creature mesh candidate into LOD tiers, filed
 * as `meshes/<stem>-lod<k>.glb` so the bench ladder lists them.
 *
 *   node tools/mesh/remesh.mjs <id> [--mesh 1.glb] [--tiers 2000,1000,500] [--tex 512]
 *     [--seal-res 128,96] [--ray m [--ray-far m]] [--cage m] [--focus z>0.85:4] [--normals transfer]
 *
 * --mesh defaults to the picked candidate; remesh from the densest one there
 * is, since every tier's maps are baked from it. Design: design/43-remesh.md.
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { blenderBinary } from '../creatures/blend-rig.mjs'
import { readState, saveLod, workDir } from '../creatures/workspace.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export function remeshCreature(id, { mesh = null, tiers = [2000, 1000, 500], tex = 512, sealRes = null, ray = null, rayFar = null, cage = null, focus = null, normals = null } = {}) {
  const from = mesh ?? readState(id).pickedMesh
  if (!from) throw new Error(`no picked mesh for "${id}" -- pass --mesh`)
  const src = path.join(workDir(id), 'meshes', from)
  if (!fs.existsSync(src)) throw new Error(`no mesh candidate ${src}`)

  const out = fs.mkdtempSync(path.join(os.tmpdir(), `remesh-${id}-`))
  try {
    // Blender exits 0 after a Python exception and prints the traceback on stderr.
    const run = spawnSync(blenderBinary(), [
      '--background', '--factory-startup',
      '--python', path.join(ROOT, 'tools/mesh/remesh.py'),
      '--', '--in', src, '--out-prefix', path.join(out, 't'), '--tiers', tiers.join(','), '--tex', String(tex),
      ...(sealRes ? ['--seal-res', sealRes.join(',')] : []),
      ...(ray != null ? ['--ray', String(ray)] : []),
      ...(rayFar != null ? ['--ray-far', String(rayFar)] : []),
      ...(cage != null ? ['--cage', String(cage)] : []),
      ...(focus ? ['--focus', focus] : []),
      ...(normals ? ['--normals', normals] : []),
    ],{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 })
    if (run.error) throw run.error
    const stages = run.stdout.split('\n').filter((l) => l.startsWith('remesh: ')).map((l) => JSON.parse(l.slice(8)))
    const tierStats = stages.filter((s) => s.stage === 'tier')
    if (tierStats.length !== tiers.length) throw new Error(`Blender finished ${tierStats.length} of ${tiers.length} tiers:\n${run.stderr.slice(-1500)}`)
    const saved = tierStats.map((s, i) => saveLod(id, i + 1, fs.readFileSync(s.file),
      { mesh: from, stats: { tris: s.tris, targetTris: s.targetTris, uvMode: 'baked', kind: 'remesh' } }))
    return { id, from, seals: stages.filter((s) => s.stage === 'seal'), tiers: tierStats, saved }
  } finally {
    fs.rmSync(out, { recursive: true, force: true })
  }
}

function main() {
  const args = process.argv.slice(2)
  const flag = (name) => {
    const i = args.indexOf(name)
    return i < 0 ? null : args[i + 1]
  }
  const id = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
  if (!id) throw new Error('usage: remesh.mjs <id> [--mesh 1.glb] [--tiers 2000,1000,500] [--tex 512] [--seal-res 128,96] [--ray m [--ray-far m]] [--cage m] [--focus z>0.85:4] [--normals transfer]')
  const r = remeshCreature(id, {
    mesh: flag('--mesh'),
    tiers: flag('--tiers')?.split(',').map(Number),
    tex: flag('--tex') ? Number(flag('--tex')) : undefined,
    sealRes: flag('--seal-res')?.split(',').map(Number),
    ray: flag('--ray') ? Number(flag('--ray')) : null,
    rayFar: flag('--ray-far') ? Number(flag('--ray-far')) : null,
    cage: flag('--cage') ? Number(flag('--cage')) : null,
    focus: flag('--focus'),
    normals: flag('--normals'),
  })
  console.log(`${id} <- ${r.from}`)
  for (const s of r.seals) console.log(`  seal ${s.res}  ${s.sealedFaces} faces, genus ${s.genus}  ${s.seconds}s`)
  for (const [i, t] of r.tiers.entries()) console.log(`  lod${i + 1}  ${t.tris} tris (target ${t.targetTris}) from seal ${t.sealRes}, ${t.selfIntersections} crossing face pairs, ${t.focusGain ? `focus ×${t.focusGain}, ` : ''}${t.farShare != null ? `${Math.round(t.farShare * 100)}% from the far ray, ` : ''}${t.charts} UV charts filling ${Math.round(t.fill * 100)}%  ${r.saved[i].bytes} bytes  ${t.seconds}s`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
