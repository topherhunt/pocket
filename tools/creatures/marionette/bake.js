// The page bake.mjs drives: the marionettes of every roster form and every people in one set, their pictures as opaque sheets. `window.__bake` is `{ index, table, sheet( name ) }` once ready, tables, poses and sheets in base64.
import * as THREE from 'three'
import { loadRoster, lodGeometry } from '/src/v2/render/wild-creatures.js'
import { BUMP, TILES } from '/src/v2/render/marionettes.js'
import { longestM } from '/src/v2/render/marionettes.js'
import { buildSet } from './marionette.js'
import { loadPeople } from './people.js'

const PX = 32
const ACROSS = 8 // layers side by side in a sheet: a WebP may be 16383 texels tall at most

const [{ roster, geo, atlas }, rigs] = await Promise.all([loadRoster(), fetch(new URL('./rigs.json', import.meta.url)).then((r) => r.json())])
atlas.flipY = false
atlas.colorSpace = THREE.SRGBColorSpace
const ids = Object.keys(roster.forms)
const renderer = new THREE.WebGLRenderer()
const { people, texels } = await loadPeople(renderer, { fps: roster.fps, all: true })
const creatures = ids.map((id) => ({ body: roster.forms[id], rig: rigs[id], geometry: lodGeometry(geo, roster.forms[id].lods[0]), skins: null }))
const set = buildSet(renderer, { sources: [...creatures, ...people], atlas, px: PX, angled: false })

const base64 = (blob) => new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(blob) })

/** `texture`'s layers as one opaque picture, `take(rgba, at)` the three bytes of the texel at byte `at`. */
function sheet({ image: { data, width, depth: layers } }, take) {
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

/** What the game must know of a person before it has their mesh. */
const personOf = ({ body, color, regions, skins }) => ({ joints: body.joints, sizeM: body.sizeM, longestM: longestM(body), color, regions, clips: body.clips, looks: skins.looks.map(({ name, look }) => look ?? { name }) })
const kinds = set.kinds.map(({ rows, block, more }, k) => (k < ids.length ? { id: ids[k], quads: rows.length } : { id: people[k - ids.length].id, quads: rows.length, block, more, person: personOf(people[k - ids.length]) }))
const rows = set.kinds.flatMap((k) => k.rows)
window.__bake = {
  index: { px: PX, bump: BUMP, tiles: TILES, across: ACROSS, layers: set.pics.image.depth, bumpLayers: set.bumps.image.depth, pictures: set.pictures, poses: texels.length / 4, kinds },
  table: await base64(new Blob(rows)),
  poses: await base64(new Blob([Uint16Array.from(texels)])),
  sheet: (name) => sheet(...SHEETS[name]),
}
