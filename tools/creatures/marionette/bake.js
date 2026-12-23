// The page bake.mjs drives: every roster form's marionette in one set, its pictures as opaque sheets. `window.__bake` is `{ index, table, sheet( name ) }` once ready, tables and sheets in base64.
import * as THREE from 'three'
import { loadRoster, lodGeometry } from '/src/v2/render/wild-creatures.js'
import { BUMP, TILES } from '/src/v2/render/marionettes.js'
import { buildSet } from './marionette.js'

const PX = 32
const ACROSS = 8 // layers side by side in a sheet: a WebP may be 16383 texels tall at most

const [{ roster, geo, atlas }, rigs] = await Promise.all([loadRoster(), fetch(new URL('./rigs.json', import.meta.url)).then((r) => r.json())])
atlas.flipY = false
atlas.colorSpace = THREE.SRGBColorSpace
const ids = Object.keys(roster.forms)
const renderer = new THREE.WebGLRenderer()
const set = buildSet(renderer, { sources: ids.map((id) => ({ body: roster.forms[id], rig: rigs[id], geometry: lodGeometry(geo, roster.forms[id].lods[0]), skins: null })), atlas, px: PX, angled: false })
const layers = set.pics.image.depth

const base64 = (blob) => new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(blob) })

/** `texture`'s layers as one opaque picture, `take(rgba, at)` the three bytes of the texel at byte `at`. */
function sheet({ image: { data, width } }, take) {
  const c = new OffscreenCanvas(ACROSS * width, Math.ceil(layers / ACROSS) * width), g = c.getContext('2d')
  for (let l = 0; l < layers; l++) {
    const px = new ImageData(width, width)
    for (let i = 0, at = l * width * width * 4; i < px.data.length; i += 4) { px.data.set(take(data, at + i), i); px.data[i + 3] = 255 }
    g.putImageData(px, (l % ACROSS) * width, Math.floor(l / ACROSS) * width)
  }
  return c.convertToBlob({ type: 'image/png' }).then(base64)
}
const colour = (d, at) => d.subarray(at, at + 3), alpha = (d, at) => [d[at + 3], d[at + 3], d[at + 3]]
const SHEETS = { colour: [set.pics, colour], cover: [set.pics, alpha], bumps: [set.bumps, colour], glow: [set.bumps, alpha] }

const rows = set.kinds.flatMap((k) => k.rows)
window.__bake = {
  index: { px: PX, bump: BUMP, tiles: TILES, across: ACROSS, layers, pictures: set.pictures, kinds: ids.map((id, k) => ({ id, quads: set.kinds[k].rows.length })) },
  table: await base64(new Blob(rows)),
  sheet: (name) => sheet(...SHEETS[name]),
}
