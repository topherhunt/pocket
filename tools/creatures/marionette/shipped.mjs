// Where the marionettes ship, and the fingerprint of all they are made from.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../../..')
export const SHIPPED = resolve(ROOT, 'public/creatures/marionettes')
/** Every people's mesh that ships: each has its variety atlas beside it. */
export const PEOPLE_IDS = readdirSync(resolve(ROOT, 'public/creatures')).filter((f) => f.endsWith('.vary.json')).map((f) => f.slice(0, -'.vary.json'.length)).sort()
const people = PEOPLE_IDS.flatMap((id) => [`${id}.glb`, `${id}.vary.json`, `${id}.vary.webp`, `skins/${id}.json`, `skins/${id}.webp`].map((f) => `public/creatures/${f}`)).filter((f) => !f.includes('/skins/') || existsSync(resolve(ROOT, f)))
const SOURCES = ['public/creatures/roster/roster.json', 'public/creatures/roster/geo.bin', 'public/creatures/roster/atlas.webp', 'tools/creatures/marionette/rigs.json', 'tools/creatures/marionette/marionette.js', 'tools/creatures/marionette/people.js', ...people]

export function sourceHash() {
  const h = createHash('sha256')
  for (const f of SOURCES) h.update(readFileSync(resolve(ROOT, f)))
  return h.digest('hex').slice(0, 16)
}
