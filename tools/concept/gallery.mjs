// Writes design/pocket/art/index.html: every generated concept image, grouped
// by manifest, captioned with its id and prompt. Open the file in a browser.
//
// Usage: node tools/concept/gallery.mjs

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MANIFESTS = ['old-ones-mesh', 'old-ones', 'villages-mesh', 'villages-desert', 'villages-canyon', 'villages-jungle', 'villages-swamp', 'villages-leafkin', 'villages-v2', 'villages-v1', 'creatures', 'mesh-sources', 'peoples', 'architecture', 'flora']
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

const sections = MANIFESTS.map((name) => {
  const { images } = JSON.parse(readFileSync(resolve(ROOT, 'tools/concept', `${name}.json`), 'utf8'))
  const figs = images.filter((img) => existsSync(resolve(ROOT, 'design/pocket/art', name, `${img.id}.jpg`))).map((img) =>
    `<figure id="${img.id}"><a href="${name}/${img.id}.jpg"><img loading="lazy" src="${name}/${img.id}.jpg"></a><figcaption><b>${img.id}</b> ${esc(img.prompt)}</figcaption></figure>`)
  return `<h2 id="${name}">${name} <small>${figs.length} of ${images.length}</small></h2>\n<div class="grid">\n${figs.join('\n')}\n</div>`
})

writeFileSync(resolve(ROOT, 'design/pocket/art/index.html'), `<!doctype html>
<meta charset="utf-8"><title>Pocket concept art</title>
<style>
body { font: 14px/1.4 system-ui, sans-serif; background: #1b1a18; color: #ddd; margin: 16px; }
nav a { color: #e9b872; margin-right: 1em; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 16px; }
figure { margin: 0; } img { width: 100%; display: block; border-radius: 4px; }
figcaption { font-size: 12px; color: #aaa; margin-top: 4px; } figcaption b { color: #fff; }
small { color: #888; font-weight: normal; }
</style>
<h1>Pocket concept art</h1>
<nav>${MANIFESTS.map((m) => `<a href="#${m}">${m}</a>`).join('')}</nav>
${sections.join('\n')}
`)
console.log('wrote design/pocket/art/index.html')
