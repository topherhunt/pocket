// ---------------------------------------------------------------------------
// Concept art for the Pocket workstreams (design/pocket/workstreams/). Reads a
// manifest of prompts, generates each missing image on OpenRouter with the manifest's `model`
// (FLUX 3 if it names none),
// and writes it as a JPEG, `px` on its long side (1000 if the manifest names none), to design/pocket/art/<manifest>/<id>.jpg.
//
// THIS SCRIPT SPENDS REAL MONEY (~$0.01-0.05 an image). Every call's reported cost
// is appended to tools/concept/spend.jsonl, and a run refuses to start the
// next image once that ledger's total plus one image would pass --budget.
// Existing images are skipped, so a re-run only pays for what is missing.
// An image's `from: { image, crop: [x, y, w, h] }` (image under design/pocket/art/) sends that piece
// of an earlier picture along as the reference to redraw; an array of them sends several, in order.
//
// Usage:
//   node --env-file=.env tools/concept/generate.mjs creatures --dry-run
//   node --env-file=.env tools/concept/generate.mjs creatures --budget=10 [--model=id] [--only=id,id] [--force]
// ---------------------------------------------------------------------------

import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateImage } from '../characters/openrouter.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
// Per-image estimates at 1K, for the budget check only; the ledger records the billed cost.
const MODELS = {
  'black-forest-labs/flux-3-1-image': 0.0225,
  'black-forest-labs/flux-3-image': 0.048,
  'black-forest-labs/flux-3-image-klein': 0.009,
  'google/gemini-nano-banana-2.1': 0.04,
  'google/gemini-nano-banana-3': 0.04,
}
const DEFAULT_MODEL = 'black-forest-labs/flux-3-image'
const LEDGER = resolve(ROOT, 'tools/concept/spend.jsonl')
const CONCURRENCY = 4

function parseArgs(argv) {
  const opts = { manifest: null, model: null, budget: null, only: null, force: false, dryRun: false }
  for (const arg of argv) {
    if (arg === '--force') opts.force = true
    else if (arg === '--dry-run') opts.dryRun = true
    else if (arg.startsWith('--budget=')) opts.budget = Number(arg.slice(9))
    else if (arg.startsWith('--model=')) opts.model = arg.slice(8)
    else if (arg.startsWith('--only=')) opts.only = arg.slice(7).split(',')
    else if (!arg.startsWith('--') && !opts.manifest) opts.manifest = arg
    else throw new Error(`unknown arg "${arg}"`)
  }
  if (!opts.manifest) throw new Error('name a manifest: tools/concept/<name>.json')
  if (!opts.dryRun && !(opts.budget > 0)) throw new Error('--budget=<usd> is required for a paid run')
  return opts
}

function spent() {
  if (!existsSync(LEDGER)) return 0
  return readFileSync(LEDGER, 'utf8').split('\n').filter(Boolean).reduce((sum, line) => sum + JSON.parse(line).cost, 0)
}

// The manifest's `style` is appended to every prompt so a stream reads as one set; an image that names one of its `styles` takes that instead.
const styleOf = (m, img) => img.style ? m.styles[img.style] : m.style
function loadManifest(name) {
  const m = JSON.parse(readFileSync(resolve(ROOT, 'tools/concept', `${name}.json`), 'utf8'))
  if (m.model && !MODELS[m.model]) throw new Error(`${name}.json: unknown model "${m.model}"`)
  if (!m.style || !Array.isArray(m.images)) throw new Error(`${name}.json needs "style" and "images"`)
  const ids = new Set()
  for (const img of m.images) {
    if (!img.id || !img.prompt) throw new Error(`${name}.json: every image needs id and prompt`)
    if (img.style && !m.styles?.[img.style]) throw new Error(`${name}.json: ${img.id} has unknown style "${img.style}"`)
    if (img.model && !MODELS[img.model]) throw new Error(`${name}.json: ${img.id} has unknown model "${img.model}"`)
    if (ids.has(img.id)) throw new Error(`${name}.json: duplicate id ${img.id}`)
    ids.add(img.id)
  }
  return m
}

// The crop is enlarged to 1024 px on its long side, since a building in a lineup is only about 300 px wide.
function reference({ image, crop: [x, y, w, h] }) {
  const dir = mkdtempSync(resolve(tmpdir(), 'concept-ref-'))
  const png = resolve(dir, 'ref.png')
  execFileSync('sips', ['-s', 'format', 'png', '-c', String(h), String(w), '--cropOffset', String(y), String(x), resolve(ROOT, 'design/pocket/art', image), '--out', png], { stdio: 'ignore' })
  execFileSync('sips', ['-Z', '1024', png], { stdio: 'ignore' })
  const buffer = readFileSync(png)
  rmSync(dir, { recursive: true })
  return buffer
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const manifest = loadManifest(opts.manifest)
  const ownModel = manifest.model || DEFAULT_MODEL
  if (opts.model && !MODELS[opts.model]) throw new Error(`unknown model "${opts.model}" -- one of ${Object.keys(MODELS).join(', ')}`)
  // An image's own `model` wins over the manifest's. --model overrides both and writes beside the
  // manifest's own set, in art/<manifest>@<model>/.
  const override = opts.model && opts.model !== ownModel
  const modelOf = (img) => override ? opts.model : img.model || ownModel
  const outDir = resolve(ROOT, 'design/pocket/art', override ? `${opts.manifest}@${opts.model.split('/')[1]}` : opts.manifest)
  mkdirSync(outDir, { recursive: true })

  const todo = manifest.images.filter((img) =>
    (!opts.only || opts.only.includes(img.id)) && (opts.force || !existsSync(resolve(outDir, `${img.id}.jpg`))))
  const est = todo.reduce((sum, img) => sum + MODELS[modelOf(img)], 0)
  console.log(`${opts.manifest}: ${todo.length} to generate, est $${est.toFixed(2)}; ledger so far $${spent().toFixed(2)}`)
  if (opts.dryRun) {
    for (const img of todo) console.log(`  ${img.id} [${modelOf(img)}]: ${img.prompt} ${styleOf(manifest, img)}`)
    return
  }

  let failures = 0
  let inFlightEst = 0
  const queue = [...todo]
  async function worker() {
    while (queue.length) {
      // Calls still in flight are not in the ledger yet, so they count at the estimate.
      const nextEst = MODELS[modelOf(queue[0])]
      if (spent() + inFlightEst + nextEst > opts.budget) {
        console.log(`STOP: ledger $${spent().toFixed(2)} + one image would pass the $${opts.budget} budget`)
        queue.length = 0
        return
      }
      const img = queue.shift()
      inFlightEst += nextEst
      try {
        const { buffer, cost } = await generateImage({
          prompt: `${img.prompt} ${styleOf(manifest, img)}`,
          model: modelOf(img),
          aspectRatio: img.aspect || manifest.aspect || '1:1',
          resolution: '1K',
          outputFormat: null,
          referenceImages: img.from ? [img.from].flat().map(reference) : undefined,
        })
        appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), manifest: opts.manifest, id: img.id, model: modelOf(img), cost }) + '\n')
        const png = resolve(outDir, `${img.id}.png`)
        writeFileSync(png, buffer)
        execFileSync('sips', ['-Z', String(manifest.px || 1000), '-s', 'format', 'jpeg', '-s', 'formatOptions', '85', png, '--out', resolve(outDir, `${img.id}.jpg`)], { stdio: 'ignore' })
        unlinkSync(png)
        console.log(`  ok ${img.id} $${cost.toFixed(4)}`)
      } catch (err) {
        failures++
        console.error(`  FAIL ${img.id}: ${err.message}`)
      } finally {
        inFlightEst -= nextEst
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  console.log(`done; ledger total $${spent().toFixed(2)}; ${failures} failed`)
  if (failures) process.exitCode = 1
}

main()
