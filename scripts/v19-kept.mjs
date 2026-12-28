// What one v19 bake leaves for the next: node_modules/.cache/v19/<name>.bin, good until any file it is made by changes.
import v8 from 'node:v8'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync, openSync, readSync, closeSync } from 'node:fs'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

export const DIR = 'node_modules/.cache/v19'
/** A file and every one it imports, however far down. */
export function sources(file, seen = new Set()) {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const [, to] of readFileSync(new URL(file), 'utf8').matchAll(/^(?:import|export) [^'"]*from ['"](\..*?)['"]/gm)) sources(new URL(to, file).href, seen)
  return seen
}

/** files: a '!' before one leaves it out, wherever it is imported from. */
const keyOf = (files, input) => {
  const hash = createHash('sha1').update(process.version)
  for (const f of [...files.filter((f) => f[0] !== '!').reduce((seen, f) => sources(f, seen), new Set())].filter((f) => !files.includes(`!${f}`)).sort()) hash.update(readFileSync(new URL(f)))
  for (const v of input) hash.update(typeof v === 'string' ? v : Buffer.from(v.buffer, v.byteOffset, v.byteLength))
  return hash.digest()
}
const read = (name, key) => { const file = `${DIR}/${name}.bin`; if (!existsSync(file)) return null; const b = readFileSync(file); return b.subarray(0, 20).equals(key) ? v8.deserialize(inflateRawSync(b.subarray(20))) : null }
const write = (name, key, made) => { mkdirSync(DIR, { recursive: true }); writeFileSync(`${DIR}/${name}.bin`, Buffer.concat([key, deflateRawSync(v8.serialize(made), { level: 1 })])) }

/** Whether what was kept under this name is still good. */
export const fresh = (name, files, input) => { const file = `${DIR}/${name}.bin`; if (!existsSync(file)) return false; const f = openSync(file), b = Buffer.alloc(20); readSync(f, b); closeSync(f); return b.equals(keyOf(files, input)) }
/** What keep() last left under this name, or null where the files or the input have changed since. */
export const recall = (name, files, input) => read(name, keyOf(files, input))
/** The same whatever has changed since; null where nothing was kept. */
export const last = (name) => { const file = `${DIR}/${name}.bin`; return existsSync(file) ? v8.deserialize(inflateRawSync(readFileSync(file).subarray(20))) : null }
export const keep = (name, files, input, made) => write(name, keyOf(files, input), made)

/** What make() gave when it was last called with these files as they are now and this `input` (strings and typed arrays), or gives now: [it, whether it was kept]. */
export async function kept(name, files, input, make) {
  const key = keyOf(files, input), was = read(name, key)
  if (was) return [was, true]
  const made = await make()
  write(name, key, made)
  return [made, false]
}
