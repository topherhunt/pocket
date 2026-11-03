// Reads a baked world package in node (design/pocket/systems/v5-client.md §A): the manifest, world.json, every .walk tile and the cover raster, through src/world/format.js. The gates share it.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { validateManifest, validateWorld, decodeWalkTile, tileName } from '../../src/world/format.js'
import { decodeRaster } from '../../src/world/raster.js'

const ROOT = resolve(import.meta.dirname, '../..')

/** The package public/world/latest.json names (or `dir`, or the directory in $WORLD_PKG), with `tiles` a Map of name to WalkTile. */
export function readPackage(dir = null) {
  const base = dir ?? process.env.WORLD_PKG ?? resolve(ROOT, 'public/world', JSON.parse(readFileSync(resolve(ROOT, 'public/world/latest.json'), 'utf8')).key)
  const json = (f) => JSON.parse(readFileSync(resolve(base, f), 'utf8'))
  const manifest = validateManifest(json('manifest.json'), null)
  const world = validateWorld(json('world.json'), manifest.key)
  const tiles = new Map()
  for (const t of manifest.tiles) {
    const name = tileName(t.i, t.j)
    tiles.set(name, decodeWalkTile(new Uint8Array(readFileSync(resolve(base, `tiles/${name}.walk`)))))
  }
  const cover = decodeRaster(new Uint8Array(readFileSync(resolve(base, 'cover.bin'))))
  return { base, manifest, world, tiles, cover }
}
