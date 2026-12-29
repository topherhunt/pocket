// Every generated prop's entry by id: its size, triangle budget, map width and build options, from the prop roster and the concept manifests
// whose images are props. A nest's id here, as in its workspace and models.html, is nest-<family>. Buildings are apart, in BUILDINGS.
import fs from 'node:fs'
import path from 'node:path'
import { PROPS } from './prop-roster.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
export const readManifest = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, `tools/concept/${name}.json`), 'utf8')).images

const LIGHTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/concept/night-lights.json'), 'utf8'))
/** The entry with its `lights`, the boxes round what glows at night (window-mask.mjs), where it has any. */
const withLights = (e) => LIGHTS[e.id] ? { ...e, lights: LIGHTS[e.id] } : e

export const SPECS = new Map([
  ...PROPS.map((p) => ({ ...p, longestM: p.sizeM })),
  ...['props-mesh', 'town-props-mesh', 'items-mesh', 'old-ones-mesh'].flatMap(readManifest),
  ...readManifest('nests-mesh').map((n) => ({ ...n, id: `nest-${n.id}` })),
].map((p) => [p.id, withLights(p)]))

/** Every village building's entry by id: the humans', the Leafkin's and the Windsworn's. */
export const BUILDINGS = new Map(['villages-mesh', 'leafkin-mesh', 'windsworn-mesh'].flatMap(readManifest).map((b) => [b.id, withLights(b)]))
for (const id of Object.keys(LIGHTS)) if (!SPECS.has(id) && !BUILDINGS.has(id)) throw new Error(`night-lights.json: ${id} is in no roster or manifest`)
