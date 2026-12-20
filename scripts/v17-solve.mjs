// The solved ground of one bake, kept between bakes until any file it is solved by changes. Writes node_modules/.cache/v17/<sectors>.bin, one per set of sectors.
import v8 from 'node:v8'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { makeWorld } from '../src/v16/world.js'
import { solve } from '../src/v17/ground.js'

const DIR = 'node_modules/.cache/v17'
/** ground.js and every file it imports, however far down. */
function sources(file, seen = new Set()) {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const [, to] of readFileSync(new URL(file), 'utf8').matchAll(/^(?:import|export) [^'"]*from ['"](\..*?)['"]/gm)) sources(new URL(to, file).href, seen)
  return seen
}

/** What the bake needs of solve(): { world, plan: { wind }, G, E, links, start, Z, R, line }, and whether it was kept. */
export function solved(seed, sectors, log) {
  const hash = createHash('sha1').update(`${process.version},${seed}`), world = makeWorld(seed), file = `${DIR}/s${sectors.join('-')}.bin`
  for (const f of [...sources(new URL('../src/v17/ground.js', import.meta.url).href)].sort()) hash.update(readFileSync(new URL(f)))
  hash.update(readFileSync(new URL(import.meta.url)))
  const key = hash.digest()
  if (existsSync(file)) { const b = readFileSync(file); if (b.subarray(0, 20).equals(key)) return { ...v8.deserialize(inflateRawSync(b.subarray(20))), world, kept: true } }
  const { plan, G, E, links, start, Z, R, line } = solve(seed, sectors, log, world), J = { plan: { wind: plan.wind }, G, E, links, start, Z, R, line }
  mkdirSync(DIR, { recursive: true }); writeFileSync(file, Buffer.concat([key, deflateRawSync(v8.serialize(J), { level: 1 })]))
  return { ...J, world, kept: false }
}
