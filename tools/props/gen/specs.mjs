// Every generated prop's entry by id: its size, triangle budget, map width and build options, from the prop roster and the concept manifests
// whose images are props. A nest's id here, as in its workspace and models.html, is nest-<family>. Buildings are apart, in BUILDINGS.
import fs from 'node:fs'
import path from 'node:path'
import { PROPS } from './prop-roster.mjs'

const ROOT = path.resolve(import.meta.dirname, '../../..')
export const readManifest = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, `tools/concept/${name}.json`), 'utf8')).images

export const SPECS = new Map([
  ...PROPS.map((p) => ({ ...p, longestM: p.sizeM })),
  ...['props-mesh', 'town-props-mesh', 'items-mesh', 'old-ones-mesh'].flatMap(readManifest),
  ...readManifest('nests-mesh').map((n) => ({ ...n, id: `nest-${n.id}` })),
].map((p) => [p.id, p]))

/** Every village building's entry by id: the humans' and the Leafkin's. */
export const BUILDINGS = new Map(['villages-mesh', 'leafkin-mesh'].flatMap(readManifest).map((b) => [b.id, b]))
