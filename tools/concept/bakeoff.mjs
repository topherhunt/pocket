// Image-model bake-off for single-creature mesh sources. The first run picks 20 random forms from
// mesh-sources.json into bakeoff.json (white backdrop); every run writes design/pocket/art/bakeoff.html,
// one row per form: its family's biome lineup, then each model's image. Spends nothing.
//
// Usage: node tools/concept/bakeoff.mjs, then per model:
//   node --env-file=.env tools/concept/generate.mjs bakeoff --budget=N [--model=id]

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const COUNT = 20
const COLUMNS = [
  { dir: 'bakeoff', label: 'FLUX 3 ($0.048)' },
  { dir: 'bakeoff@flux-3-image-klein', label: 'FLUX 3 Klein ($0.009)' },
  { dir: 'bakeoff@gemini-nano-banana-2.1', label: 'Nano Banana 2.1 (~$0.034)' },
]
const read = (name) => JSON.parse(readFileSync(resolve(ROOT, 'tools/concept', `${name}.json`), 'utf8'))
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

// A form's look is quoted verbatim inside its family's lineup prompt, so a hand-tuned
// mesh-sources prompt has no lineup to find and is left out of the draw.
const lineups = read('creatures').images
const lineupOf = (prompt) => lineups.find((l) => l.prompt.toLowerCase().includes(prompt.slice(0, -1).toLowerCase()))?.id

const manifestPath = resolve(ROOT, 'tools/concept/bakeoff.json')
if (!existsSync(manifestPath)) {
  const mesh = read('mesh-sources')
  const pool = mesh.images.map((img) => ({ ...img, lineup: lineupOf(img.prompt) })).filter((img) => img.lineup)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const style = mesh.style.replace('plain seamless light grey studio backdrop', 'plain seamless white studio backdrop')
  if (style === mesh.style) throw new Error('mesh-sources style no longer names the grey backdrop to swap')
  writeFileSync(manifestPath, JSON.stringify({ style, aspect: '1:1', images: pool.slice(0, COUNT) }, null, 2) + '\n')
  console.log(`wrote tools/concept/bakeoff.json: ${COUNT} of ${pool.length} forms`)
}

const { images } = read('bakeoff')
const cell = (src, label) => existsSync(resolve(ROOT, 'design/pocket/art', src))
  ? `<a href="${src}"><img loading="lazy" src="${src}"></a><div class="lbl">${label}</div>`
  : `<div class="missing">not generated</div><div class="lbl">${label}</div>`
const rows = images.map((img) => `<section>
<h2>${img.id} <small>${esc(img.prompt)}</small></h2>
<div class="row">
<figure class="lineup">${cell(`creatures/${img.lineup}.jpg`, `existing lineup: ${img.lineup}`)}</figure>
${COLUMNS.map((c) => `<figure>${cell(`${c.dir}/${img.id}.jpg`, c.label)}</figure>`).join('\n')}
</div>
</section>`)

writeFileSync(resolve(ROOT, 'design/pocket/art/bakeoff.html'), `<!doctype html>
<meta charset="utf-8"><title>Mesh source bake-off</title>
<style>
body { font: 14px/1.4 system-ui, sans-serif; background: #1b1a18; color: #ddd; margin: 16px; }
h2 { font-size: 16px; margin: 28px 0 8px; } h2 small { color: #999; font-weight: normal; font-size: 13px; }
.row { display: grid; grid-template-columns: 1.6fr 1fr 1fr 1fr; gap: 10px; align-items: start; }
figure { margin: 0; } img { width: 100%; display: block; border-radius: 4px; }
.lbl { font-size: 12px; color: #aaa; margin-top: 4px; }
.missing { aspect-ratio: 1; display: grid; place-items: center; background: #2a2825; color: #777; border-radius: 4px; }
@media (max-width: 800px) { .row { grid-template-columns: 1fr 1fr; } .lineup { grid-column: 1 / -1; } }
</style>
<h1>Mesh source bake-off</h1>
<p>${images.length} random forms, one creature on a white backdrop. Left: the family's existing biome lineup.</p>
${rows.join('\n')}
<script src="lightbox.js"></script>
`)
console.log('wrote design/pocket/art/bakeoff.html')
