// Shared plumbing of the world bake (design/pocket/systems/v5-client.md §A Bake): argument parsing, content hashes of inputs, the stage cache and the bundle file the stages hand each other. Node only.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))
export const CACHE = process.env.WORLD_CACHE || join(ROOT, 'tmp/world-cache')
export const FAR_STEP = 16 // m between far.mesh samples

export function parseArgs(argv, defaults) {
  const out = { ...defaults }
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k]
    if (!a.startsWith('--')) throw new Error(`bake: unexpected argument ${a}`)
    const name = a.slice(2)
    if (!(name in defaults)) throw new Error(`bake: unknown option ${a}; known: ${Object.keys(defaults).map((n) => `--${n}`).join(' ')}`)
    const v = argv[++k]
    if (v === undefined) throw new Error(`bake: ${a} needs a value`)
    out[name] = typeof defaults[name] === 'number' ? Number(v) : v
    if (typeof defaults[name] === 'number' && !Number.isFinite(out[name])) throw new Error(`bake: ${a} wants a number, got ${v}`)
  }
  return out
}

const sha = (parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest('hex') }
export const hashBytes = (bytes) => sha([bytes])
export const hashText = (...texts) => sha(texts.map((t) => String(t)))

function walk(path, out) {
  const st = statSync(path)
  if (st.isDirectory()) for (const f of readdirSync(path).sort()) walk(join(path, f), out)
  else if (/\.(m?js|json)$/.test(path)) out.push(path)
}
/** Content hash of the given files and directories (js and json inside), paths relative to the repo root. */
export function hashSources(paths) {
  const files = []
  for (const p of paths) walk(join(ROOT, p), files)
  return sha(files.flatMap((f) => [relative(ROOT, f), '\0', readFileSync(f), '\0']))
}

/** Hash of the v3 macro files the plan reads (public/world-v3/<seed>/, not its tiles). */
export function macroHash(dir) {
  return sha(['base.u16', 'classes.u8', 'coast.u8', 'island.json'].flatMap((f) => [f, '\0', readFileSync(join(dir, f)), '\0']))
}

// ---- bundle: a JSON meta and named typed arrays in one file, 8-byte aligned.
const TYPES = { Float32Array, Float64Array, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array }
export function writeBundle(file, meta, arrays = {}) {
  const names = Object.keys(arrays)
  const desc = names.map((n) => ({ name: n, type: arrays[n].constructor.name, length: arrays[n].length }))
  for (const d of desc) if (!(d.type in TYPES)) throw new Error(`bundle ${file}: array ${d.name} is a ${d.type}`)
  const head = Buffer.from(JSON.stringify({ meta, desc }))
  const pad = (n) => (8 - (n % 8)) % 8
  const parts = [Buffer.alloc(8), head, Buffer.alloc(pad(head.length))]
  parts[0].writeUInt32LE(head.length, 0)
  for (const n of names) {
    const a = arrays[n]
    const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength)
    parts.push(b, Buffer.alloc(pad(b.length)))
  }
  atomicWrite(file, Buffer.concat(parts))
}
export function readBundle(file) {
  const buf = readFileSync(file)
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)
  const headLen = new DataView(ab).getUint32(0, true)
  const { meta, desc } = JSON.parse(Buffer.from(ab, 8, headLen).toString())
  let o = 8 + headLen + ((8 - (headLen % 8)) % 8)
  const arrays = {}
  for (const d of desc) {
    const T = TYPES[d.type]
    arrays[d.name] = new T(ab, o, d.length)
    const bytes = d.length * T.BYTES_PER_ELEMENT
    o += bytes + ((8 - (bytes % 8)) % 8)
  }
  return { meta, arrays }
}

/** Writes via a temp name so an interrupted bake never leaves a half file that the cache would trust. */
export function atomicWrite(file, data) {
  mkdirSync(join(file, '..'), { recursive: true })
  const tmp = `${file}.part`
  writeFileSync(tmp, data)
  renameSync(tmp, file)
}

export const stageDir = (name, hash) => join(CACHE, `${name}-${hash.slice(0, 16)}`)
export const doneMark = (dir, what) => join(dir, `${what}.done`)
export const isDone = (dir, what) => existsSync(doneMark(dir, what))
export function markDone(dir, what) { atomicWrite(doneMark(dir, what), '') }
