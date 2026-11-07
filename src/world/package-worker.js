// The world package's decode worker (src/world/package.js owns it): fetches package files through Cache Storage, decodes them and merges terrain chunks off the main thread, handing back transferable buffers.
import { decodeWalkTile, decodeFloraTile, tileName } from './format.js'
import { decodeMesh } from './mesh.js'
import { mergeMeshes } from './merge.js'

const CACHE_PREFIX = 'pocket-world-'
let base = null
let files = null
let cache = null
let usesCache = false

// Vite answers a missing path with index.html and 200, so size against the manifest is the presence test.
async function bytesOf(path) {
  const url = `${base}${path}`
  const want = files[path]
  if (want === undefined) throw new Error(`${path}: not in the manifest's files`)
  const hit = usesCache ? await cache.match(url) : undefined
  const res = hit ?? await fetch(url)
  self.postMessage({ log: { path, status: res.status, cached: hit !== undefined } })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  const bytes = new Uint8Array(await (hit === undefined ? res.clone() : res).arrayBuffer())
  if (bytes.length !== want.bytes) throw new Error(`${url}: ${bytes.length} bytes, the manifest says ${want.bytes}`)
  if (hit === undefined && usesCache) await cache.put(url, res)
  return bytes
}

async function init(msg) {
  base = msg.base
  files = msg.files
  usesCache = typeof caches !== 'undefined'
  if (!usesCache) return { cache: false }
  const name = `${CACHE_PREFIX}${msg.key}`
  for (const k of await caches.keys()) if (k.startsWith(CACHE_PREFIX) && k !== name) await caches.delete(k)
  cache = await caches.open(name)
  return { cache: true }
}

// A tile with no way in it has no .ways file: data null.
async function terrain(msg) {
  const meshes = await Promise.all(msg.paths.map(async (p) => decodeMesh(await bytesOf(p))))
  const m = mergeMeshes(meshes, msg.origin)
  const ways = await Promise.all(msg.ways.map(async ({ i, j }) => {
    const path = `tiles/${tileName(i, j)}.ways`
    return { i, j, data: files[path] === undefined ? null : await bytesOf(path) }
  }))
  return { value: { ...m, ways }, transfer: [m.position.buffer, m.normal.buffer, m.color.buffer, m.ground.buffer, m.index.buffer, ...ways.flatMap((w) => (w.data === null ? [] : [w.data.buffer]))] }
}

// One tile's flora: `groups` (items by `species/form`, 5 floats each: x, y, z, scale, yaw) and `trunks` ({ x, z, r } obstacles for the walk).
async function flora(msg) {
  const path = `tiles/${tileName(msg.i, msg.j)}.flora`
  if (files[path] === undefined) return { value: null, transfer: [] }
  const t = decodeFloraTile(await bytesOf(path))
  const groups = new Map()
  for (const q of t.items) {
    const key = `${q.species}/${q.form}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(q.x, q.y, q.z, q.scale, q.yaw)
  }
  const out = [...groups.keys()].sort().map((key) => ({ key, data: Float32Array.from(groups.get(key)) }))
  return { value: { groups: out, trunks: t.trunks }, transfer: out.map((g) => g.data.buffer) }
}

async function walk(msg) {
  const t = decodeWalkTile(await bytesOf(`tiles/${tileName(msg.i, msg.j)}.walk`))
  return { value: t, transfer: ['start', 'top', 'ceil', 'slide', 'kind', 'flags', 'region', 'water'].map((k) => t[k].buffer) }
}

const OPS = { terrain, flora, walk }

self.onmessage = async ({ data }) => {
  try {
    if (data.op === 'init') { self.postMessage({ id: data.id, value: await init(data) }); return }
    if (base === null) throw new Error('package worker: used before init')
    const op = OPS[data.op]
    if (op === undefined) throw new Error(`package worker: unknown op ${data.op}`)
    const { value, transfer } = await op(data)
    self.postMessage({ id: data.id, value }, transfer)
  } catch (e) {
    self.postMessage({ id: data.id, error: `${e.message}` })
  }
}
