// Writes the concept-art gallery in design/pocket/art/: one <manifest>.html per manifest, every generated image captioned
// with its id and prompt, and index.html, a contents page of thumbnails. Open index.html in a browser.
//
// Usage: node tools/concept/gallery.mjs

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MANIFESTS = ['old-ones-mesh', 'old-ones', 'villages-mesh', 'villages-desert', 'villages-canyon', 'villages-jungle', 'villages-swamp', 'leafkin-mesh', 'villages-leafkin', 'windsworn-mesh', 'villages-bonewardens', 'villages-windsworn', 'villages-rememberers', 'villages-mirefolk', 'leafkin-style-tests', 'villages-v2', 'villages-v1', 'creatures', 'mesh-sources', 'peoples', 'architecture', 'flora']
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

// Pages written by hand or by another tool, listed in the contents beside the generated ones.
const OTHER_PAGES = { 'town-props': 'town-props-mesh/forest-well.jpg', 'old-props': 'props-mesh/forest-well.jpg', 'desert-walls': 'desert-walls/painted-waves.jpg', 'grass-tiles': 'grass-tiles/forest-1.jpg', bakeoff: 'bakeoff/pebblepup.jpg' }
const ART = resolve(ROOT, 'design/pocket/art')

const page = (title, body) => `<!doctype html>
<meta charset="utf-8"><title>${title}</title>
<style>
body { font: 14px/1.4 system-ui, sans-serif; background: #1b1a18; color: #ddd; margin: 16px; }
a { color: #e9b872; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 16px; }
.toc { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.toc a { text-decoration: none; }
figure { margin: 0; } img { width: 100%; display: block; border-radius: 4px; object-fit: contain; }
.toc img { aspect-ratio: 16 / 9; object-fit: cover; margin-bottom: 4px; }
figcaption { font-size: 12px; color: #aaa; margin-top: 4px; } figcaption b { color: #fff; }
small { color: #888; font-weight: normal; }
</style>
${body}
`

const entry = (name, thumb, note) => {
  if (!existsSync(resolve(ART, thumb))) throw new Error(`no thumbnail for ${name}: ${thumb}`)
  return `<a href="${name}.html"><img loading="lazy" src="${thumb}">${name} <small>${note}</small></a>`
}

const toc = MANIFESTS.map((name) => {
  const { images, aspect } = JSON.parse(readFileSync(resolve(ROOT, 'tools/concept', `${name}.json`), 'utf8'))
  const made = images.filter((img) => existsSync(resolve(ART, name, `${img.id}.jpg`)))
  const count = `${made.length} of ${images.length}`
  // The aspect ratio holds each picture's place before it loads, so a refresh keeps the scroll position.
  const figs = made.map((img) => `<figure id="${img.id}"><a href="${name}/${img.id}.jpg"><img loading="lazy" style="aspect-ratio: ${(img.aspect || aspect || '1:1').replace(':', ' / ')}" src="${name}/${img.id}.jpg"></a><figcaption><b>${img.id}</b> ${esc(img.prompt)}</figcaption></figure>`)
  writeFileSync(resolve(ART, `${name}.html`), page(`${name} -- concept art`, `<p><a href="index.html">All concept art</a></p>
<h1>${name} <small>${count}</small></h1>
<div class="grid">
${figs.join('\n')}
</div>
<script src="lightbox.js"></script>`))
  return entry(name, `${name}/${made[0].id}.jpg`, count)
})
const others = Object.entries(OTHER_PAGES).map(([name, thumb]) => entry(name, thumb, 'review page'))
writeFileSync(resolve(ART, 'index.html'), page('Pocket concept art', `<h1>Pocket concept art</h1>
<div class="grid toc">
${[...toc, ...others].join('\n')}
</div>`))
console.log(`wrote design/pocket/art/index.html and ${MANIFESTS.length} pages`)
