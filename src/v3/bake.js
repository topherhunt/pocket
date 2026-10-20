import { VERSION, tuneKey } from './generate.js'
import { TileStore, tileCount } from './tiles.js'

// Step E -- the baked island (§31): the worker's record as static files under `public/world-v3/<seed>/`, written by `scripts/bake-v3.mjs` and read back by fetch, a tile at a time. Heights are 16-bit over the field's `minY..maxY` (2.4 cm a step), the base and the tiles on the same scale so they still agree where they share a texel.

export const BAKE_DIR = 'world-v3'
const FILE = { record: 'island.json', base: 'base.u16', classes: 'classes.u8', coast: 'coast.u8' }
export const tileFile = (key) => `tiles/${key.replace(',', '_')}.u16`

/** The 16-bit scale for a field whose extremes are `lo..hi` metres. */
export function heightScale(lo, hi) {
  if (!(hi > lo)) throw new Error(`bake: height range ${lo}..${hi} is empty`)
  const floor = Math.floor(lo) - 1
  return { lo: floor, step: (Math.ceil(hi) + 1 - floor) / 65535 }
}

export function encodeHeights(data, { lo, step }) {
  const out = new Uint16Array(data.length)
  for (let k = 0; k < data.length; k++) {
    const q = Math.round((data[k] - lo) / step)
    if (!(q >= 0 && q <= 65535)) throw new Error(`bake: height ${data[k]} at ${k} is outside the scale's ${lo} m + 65535 x ${step}`)
    out[k] = q
  }
  return out
}

export function decodeHeights(u16, { lo, step }) {
  const out = new Float32Array(u16.length)
  for (let k = 0; k < u16.length; k++) out[k] = lo + u16[k] * step
  return out
}

/**
 * The files of one bake, as [path, bytes or string] pairs for the caller to write. `record` is the pyramid record (tiles.js `pyramid`) and `eachFine(fn)` hands every fine tile to `fn` as `{ key, data }`, so the tiles are written one at a time rather than held. A record carrying a typed array anywhere but the two grids and the coast mask throws: JSON would write it as an object of indices.
 */
export function bakeFiles(record, eachFine, write) {
  const scale = heightScale(record.meta.minY, record.meta.maxY)
  const { height, ground, coast, ...rest } = record
  const manifest = { ...rest, bake: { tuneKey: tuneKey(record.tune), scale, files: FILE, tiles: tileCount() ** 2, coast: { m: coast.m, h: coast.h } } }
  const json = JSON.stringify(manifest, (k, v) => {
    if (ArrayBuffer.isView(v)) throw new Error(`bake: record field ${k} is a typed array`)
    return v
  })
  write(FILE.base, encodeHeights(height, scale))
  write(FILE.classes, ground)
  write(FILE.coast, coast.land)
  let tiles = 0
  eachFine(({ key, data }) => {
    write(tileFile(key), encodeHeights(data, scale))
    tiles++
  })
  if (tiles !== manifest.bake.tiles) throw new Error(`bake: wrote ${tiles} tiles, the grid has ${manifest.bake.tiles}`)
  // Last, so a bake killed partway leaves no record to boot from.
  write(FILE.record, json)
  return manifest
}

/**
 * The baked island for `seed`, or null when none is there or it was baked by another VERSION or tune. `get(path)` is `fetch` or a stand-in returning a Response-like `{ ok, status, headers, json(), arrayBuffer() }`; `root` is the bake's directory. The result is load()'s `{ result, from: 'baked', key, readTile }`.
 */
export async function openBaked({ seed, tune, get, root = `${BAKE_DIR}/${seed}`, log = () => {} }) {
  const res = await get(`${root}/${FILE.record}`)
  // A server with an SPA fallback answers a missing file with the page itself.
  if (!res.ok || !String(res.headers.get('content-type')).includes('json')) {
    log(`no baked island for seed ${seed} (${res.status})`)
    return null
  }
  const manifest = await res.json()
  if (manifest.v !== VERSION || manifest.bake.tuneKey !== tuneKey(tune)) {
    log(`the baked island is ${manifest.v} ${manifest.bake.tuneKey}, this build wants ${VERSION} ${tuneKey(tune)} -- run npm run bake:v3`)
    return null
  }
  const { scale, files } = manifest.bake
  const bytes = async (path) => {
    const r = await get(`${root}/${path}`)
    if (!r.ok) throw new Error(`v3 bake: ${root}/${path} answered ${r.status}`)
    return r.arrayBuffer()
  }
  const [base, classes, land] = await Promise.all([bytes(files.base), bytes(files.classes), bytes(files.coast)])
  const height = decodeHeights(new Uint16Array(base), scale)
  if (height.length !== manifest.n * manifest.n) throw new Error(`v3 bake: base has ${height.length} texels, the record says ${manifest.n}^2`)
  const S = new TileStore({ cell: manifest.fineCell }).S
  const coast = { ...manifest.bake.coast, land: new Uint8Array(land) }
  if (coast.land.length !== coast.m * coast.m) throw new Error(`v3 bake: coast mask has ${coast.land.length} nodes, the record says ${coast.m}^2`)
  const result = { ...manifest, height, ground: new Uint8Array(classes), coast }
  delete result.bake
  // A tile the bake does not have is a 404 and reads as missing, the pager's own failure row.
  const readTile = async (key) => {
    const r = await get(`${root}/${tileFile(key)}`)
    if (r.status === 404) return null
    if (!r.ok) throw new Error(`v3 bake: tile ${key} answered ${r.status}`)
    const data = decodeHeights(new Uint16Array(await r.arrayBuffer()), scale)
    if (data.length !== S * S) throw new Error(`v3 bake: tile ${key} has ${data.length} texels, a tile is ${S}^2`)
    return data
  }
  log(`island ${seed} from the bake (${manifest.v})`)
  return { result, from: 'baked', key: `baked:${root}`, readTile }
}
