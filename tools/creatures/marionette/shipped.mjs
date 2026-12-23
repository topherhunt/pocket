// Where the roster's marionettes ship, and the fingerprint of all they are made from.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../../..')
export const SHIPPED = resolve(ROOT, 'public/creatures/marionettes')
const SOURCES = ['public/creatures/roster/roster.json', 'public/creatures/roster/geo.bin', 'public/creatures/roster/atlas.webp', 'tools/creatures/marionette/rigs.json', 'tools/creatures/marionette/marionette.js']

export function sourceHash() {
  const h = createHash('sha256')
  for (const f of SOURCES) h.update(readFileSync(resolve(ROOT, f)))
  return h.digest('hex').slice(0, 16)
}
