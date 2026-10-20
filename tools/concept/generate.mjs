// ---------------------------------------------------------------------------
// Concept art for the Pocket workstreams (design/pocket/workstreams/). Reads a
// manifest of prompts, generates each missing image with FLUX 3 on OpenRouter,
// and writes it as a 1000 px JPEG to design/pocket/art/<manifest>/<id>.jpg.
//
// THIS SCRIPT SPENDS REAL MONEY (~$0.04 an image). Every call's reported cost
// is appended to tools/concept/spend.jsonl, and a run refuses to start the
// next image once that ledger's total plus one image would pass --budget.
// Existing images are skipped, so a re-run only pays for what is missing.
//
// Usage:
//   node --env-file=.env tools/concept/generate.mjs creatures --dry-run
//   node --env-file=.env tools/concept/generate.mjs creatures --budget=10 [--only=id,id] [--force]
// ---------------------------------------------------------------------------

import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateImage } from '../characters/openrouter.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MODEL = 'black-forest-labs/flux-3-image'
const EST_PER_IMAGE = 0.045
const LEDGER = resolve(ROOT, 'tools/concept/spend.jsonl')
const CONCURRENCY = 4

function parseArgs(argv) {
  const opts = { manifest: null, budget: null, only: null, force: false, dryRun: false }
  for (const arg of argv) {
    if (arg === '--force') opts.force = true
    else if (arg === '--dry-run') opts.dryRun = true
    else if (arg.startsWith('--budget=')) opts.budget = Number(arg.slice(9))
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

// The manifest's `style` is appended to every prompt so a stream reads as one set.
function loadManifest(name) {
  const m = JSON.parse(readFileSync(resolve(ROOT, 'tools/concept', `${name}.json`), 'utf8'))
  if (!m.style || !Array.isArray(m.images)) throw new Error(`${name}.json needs "style" and "images"`)
  const ids = new Set()
  for (const img of m.images) {
    if (!img.id || !img.prompt) throw new Error(`${name}.json: every image needs id and prompt`)
    if (ids.has(img.id)) throw new Error(`${name}.json: duplicate id ${img.id}`)
    ids.add(img.id)
  }
  return m
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const manifest = loadManifest(opts.manifest)
  const outDir = resolve(ROOT, 'design/pocket/art', opts.manifest)
  mkdirSync(outDir, { recursive: true })

  const todo = manifest.images.filter((img) =>
    (!opts.only || opts.only.includes(img.id)) && (opts.force || !existsSync(resolve(outDir, `${img.id}.jpg`))))
  console.log(`${opts.manifest}: ${todo.length} to generate, est $${(todo.length * EST_PER_IMAGE).toFixed(2)}; ledger so far $${spent().toFixed(2)}`)
  if (opts.dryRun) {
    for (const img of todo) console.log(`  ${img.id}: ${img.prompt} ${manifest.style}`)
    return
  }

  let failures = 0
  let inFlight = 0
  const queue = [...todo]
  async function worker() {
    while (queue.length) {
      // Calls still in flight are not in the ledger yet, so they count at the estimate.
      if (spent() + (inFlight + 1) * EST_PER_IMAGE > opts.budget) {
        console.log(`STOP: ledger $${spent().toFixed(2)} + one image would pass the $${opts.budget} budget`)
        queue.length = 0
        return
      }
      const img = queue.shift()
      inFlight++
      try {
        const { buffer, cost } = await generateImage({
          prompt: `${img.prompt} ${manifest.style}`,
          model: MODEL,
          aspectRatio: img.aspect || manifest.aspect || '1:1',
          resolution: '1K',
          outputFormat: null,
        })
        appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), manifest: opts.manifest, id: img.id, model: MODEL, cost }) + '\n')
        const png = resolve(outDir, `${img.id}.png`)
        writeFileSync(png, buffer)
        execFileSync('sips', ['-Z', '1000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '85', png, '--out', resolve(outDir, `${img.id}.jpg`)], { stdio: 'ignore' })
        unlinkSync(png)
        console.log(`  ok ${img.id} $${cost.toFixed(4)}`)
      } catch (err) {
        failures++
        console.error(`  FAIL ${img.id}: ${err.message}`)
      } finally {
        inFlight--
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  console.log(`done; ledger total $${spent().toFixed(2)}; ${failures} failed`)
  if (failures) process.exitCode = 1
}

main()
