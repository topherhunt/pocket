// Builds tools/concept/items.json (one inventory icon per catalog item) and tools/concept/items-mesh.json (one mesh source per world object).
// Spends nothing; generate.mjs does that. scripts/check-pocket-items.mjs holds the committed JSON to this output.
//
// Usage: node tools/concept/items-manifest.mjs [--write]

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ALL, MESH } from '../../src/pocket/items/index.js'

const HERE = dirname(fileURLToPath(import.meta.url))

const ICON_STYLE = 'A single hand-painted fantasy inventory item icon, painterly and realistic in true muted natural colour. The one object is centred, seen slightly from above, and fills most of a square frame, with soft even light and a clean neutral dark slate background. One closed solid object, no text, nothing else in frame.'

const MESH_STYLE = 'Photorealistic, weathered and hand-made, in true muted natural colour with dense fine surface detail: grain, cracks, worn edges and dirt. A single object, alone, centred and photographed whole in a seamless neutral light-grey studio cyclorama where floor and background are one continuous flat grey. It rests on the floor with its underside flat on the ground, seen three-quarters from the side and slightly above eye level, the whole object visible with a clear margin of empty background on all sides. It is one closed solid object with every part attached. Soft even shadowless light, sharp focus across the whole subject. Nothing else in frame: no scenery, no other objects, no text.'

/** The town props' look, for a mesh whose `style` is 'bright'. */
const BRIGHT = JSON.parse(readFileSync(resolve(HERE, 'town-props-mesh.json'), 'utf8'))

export function buildManifests() {
  const icons = {
    style: ICON_STYLE,
    aspect: '1:1',
    model: 'black-forest-labs/flux-3-image-klein',
    images: ALL.map((i) => ({ id: i.id, prompt: `${i.name[0].toUpperCase()}${i.name.slice(1)}: ${i.icon}.` })),
  }
  const mesh = {
    style: MESH_STYLE,
    styles: { bright: BRIGHT.style },
    aspect: '1:1',
    model: 'black-forest-labs/flux-3-image',
    images: Object.entries(MESH).map(([id, m]) => ({ id, ...m, ...(m.style ? { model: BRIGHT.model } : {}) })),
  }
  return { icons, mesh }
}

if (process.argv.includes('--write')) {
  const { icons, mesh } = buildManifests()
  writeFileSync(resolve(HERE, 'items.json'), JSON.stringify(icons, null, 2) + '\n')
  writeFileSync(resolve(HERE, 'items-mesh.json'), JSON.stringify(mesh, null, 2) + '\n')
  console.log(`items.json: ${icons.images.length} icons; items-mesh.json: ${mesh.images.length} meshes`)
}
