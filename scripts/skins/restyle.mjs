// Restyles a 4-view control sheet with an image-edit model. PAID: each call is ~$0.05 on FLUX 3; the cost is appended to
// tools/concept/spend.jsonl (manifest "npc-skins") and a run refuses to start past --budget, counted over that manifest only.
//
//   node --env-file=.env scripts/skins/restyle.mjs <control.png> <out.png> --prompt-file=<file.txt> --budget=2 [--model=id] [--seed=n] [--aspect=1:1]
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { generateImage } from '../../tools/characters/openrouter.mjs'

const LEDGER = new URL('../../tools/concept/spend.jsonl', import.meta.url).pathname
const MODELS = { 'black-forest-labs/flux-3-image': 0.048, 'black-forest-labs/flux-3-image-klein': 0.009 }
const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return [a.slice(2, i), a.slice(i + 1)] }))
const [control, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const model = args.model ?? 'black-forest-labs/flux-3-image'
const prompt = args['prompt-file'] ? readFileSync(args['prompt-file'], 'utf8').trim() : args.prompt
if (!control || !out || !prompt || !(Number(args.budget) > 0)) throw new Error('usage: restyle.mjs <control.png> <out.png> --prompt-file=<file> --budget=<usd>')
if (!MODELS[model]) throw new Error(`unknown model ${model}`)

const spent = existsSync(LEDGER) ? readFileSync(LEDGER, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.manifest === 'npc-skins').reduce((s, r) => s + r.cost, 0) : 0
if (spent + MODELS[model] > Number(args.budget)) throw new Error(`npc-skins spend $${spent.toFixed(3)} + one image would pass the $${args.budget} budget`)

const { buffer, cost } = await generateImage({
  prompt, model, aspectRatio: args.aspect ?? '1:1', resolution: '1K', outputFormat: null,
  seed: args.seed === undefined ? undefined : Number(args.seed), referenceImages: [readFileSync(control)],
})
appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), manifest: 'npc-skins', id: out.split('/').pop(), model, cost }) + '\n')
writeFileSync(out, buffer)
console.log(`wrote ${out} $${cost.toFixed(4)}; npc-skins total $${(spent + cost).toFixed(3)}`)
