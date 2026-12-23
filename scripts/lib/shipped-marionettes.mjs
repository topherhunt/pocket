// The shipped marionettes from disk, without their pictures: what a headless WildCreatures draws its far creatures from.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setOf } from '../../src/v2/render/marionettes.js'
import { SHIPPED } from '../../tools/creatures/marionette/shipped.mjs'

export const marionetteIndex = () => JSON.parse(readFileSync(join(SHIPPED, 'index.json'), 'utf8'))
export function shippedMarionettes() {
  const bytes = (f) => { const b = readFileSync(join(SHIPPED, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
  return setOf(marionetteIndex(), bytes('table.bin'), bytes('poses.bin'))
}
