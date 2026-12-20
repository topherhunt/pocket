// What one v17 bake leaves for the next: node_modules/.cache/v17/<name>.bin, good until any file it is made by changes.
import v8 from 'node:v8'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

export const DIR = 'node_modules/.cache/v17'
/** A file and every one it imports, however far down. */
export function sources(file, seen = new Set()) {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const [, to] of readFileSync(new URL(file), 'utf8').matchAll(/^(?:import|export) [^'"]*from ['"](\..*?)['"]/gm)) sources(new URL(to, file).href, seen)
  return seen
}

/** What make() gave when it was last called with these files as they are now and this `input` (strings and typed arrays), or gives now: [it, whether it was kept]. */
export async function kept(name, files, input, make) {
  const hash = createHash('sha1').update(process.version), file = `${DIR}/${name}.bin`
  for (const f of [...files.reduce((seen, f) => sources(f, seen), new Set())].sort()) hash.update(readFileSync(new URL(f)))
  for (const v of input) hash.update(typeof v === 'string' ? v : Buffer.from(v.buffer, v.byteOffset, v.byteLength))
  const key = hash.digest()
  if (existsSync(file)) { const b = readFileSync(file); if (b.subarray(0, 20).equals(key)) return [v8.deserialize(inflateRawSync(b.subarray(20))), true] }
  const made = await make()
  mkdirSync(DIR, { recursive: true }); writeFileSync(file, Buffer.concat([key, deflateRawSync(v8.serialize(made), { level: 1 })]))
  return [made, false]
}
