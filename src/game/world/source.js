// The world package as the shell opens it: manifest, world.json and the .walk tiles around the spawn, through src/world/format.js. Past that window, walk tiles stream in walk-tiles.js and drawn tiles in stream.js (v5-client.md §B).
import { validateManifest, validateWorld, decodeWalkTile, tileName, tileOf, TILE } from '../../world/format.js'
import { SpanWalk, emptyWalkTile, flatWalkTile } from '../../world/ground.js'

// The bake names the current package here (scripts/bake/world.mjs); ?pkg= overrides it, ?pkg=flat asks for no package.
const LATEST = '/world/latest.json'
// Tiles loaded about the spawn, Chebyshev distance.
export const WINDOW_TILES = 2
// How far inside the window's edge the body stops, so a probe a few metres ahead stays on a resident tile.
export const EDGE_INSET_M = 4
const FLAT_SPAWN = Object.freeze({ x: 0, y: 0, z: 0 })

const fetchJson = async (url) => {
  const res = await fetch(url)
  // Vite answers a missing path with index.html and 200, so only JSON counts as present.
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null
  return res.json()
}

async function baseOf(pkgParam) {
  if (pkgParam !== null) return pkgParam.endsWith('/') ? pkgParam : `${pkgParam}/`
  const latest = await fetchJson(LATEST)
  if (latest === null) throw new Error(`${LATEST} is missing: run scripts/bake/world.mjs, or open with ?pkg=<dir> or ?pkg=flat`)
  return `/world/${latest.key}/`
}

/** The package at ?pkg=, else the one /world/latest.json names; null for ?pkg=flat. A missing or malformed package throws. */
export async function loadSource(pkgParam) {
  if (pkgParam === 'flat') return null
  const base = await baseOf(pkgParam)
  const raw = await fetchJson(`${base}manifest.json`)
  if (raw === null) throw new Error(`${base}: no manifest.json there`)
  const manifest = validateManifest(raw, null)
  const worldRaw = await fetchJson(`${base}world.json`)
  if (worldRaw === null) throw new Error(`${base}: manifest but no world.json`)
  const world = validateWorld(worldRaw, manifest.key)
  const spawn = world.places.spawn
  const home = tileOf(spawn.x, spawn.z)
  const wanted = manifest.tiles.filter((t) => Math.abs(t.i - home.i) <= WINDOW_TILES && Math.abs(t.j - home.j) <= WINDOW_TILES)
  const tiles = new Map()
  await Promise.all(wanted.map(async (t) => {
    const res = await fetch(`${base}tiles/${tileName(t.i, t.j)}.walk`)
    if (!res.ok) throw new Error(`${base}tiles/${tileName(t.i, t.j)}.walk: HTTP ${res.status}`)
    tiles.set(tileName(t.i, t.j), decodeWalkTile(new Uint8Array(await res.arrayBuffer())))
  }))
  return { base, manifest, world, spawn, tiles }
}

/**
 * The ground the Player walks, the rectangle she stays in and where she starts: `source` (null: the flat stub) as a SpanWalk over the window of tiles about the spawn, the sea beyond the package as empty tiles. `bounds` is one object the streamer may move in place; the Player holds it by reference.
 */
export function createGround(source) {
  const spawn = source === null ? FLAT_SPAWN : source.spawn
  const home = tileOf(spawn.x, spawn.z)
  const ground = new SpanWalk()
  for (let j = home.j - WINDOW_TILES; j <= home.j + WINDOW_TILES; j++) {
    for (let i = home.i - WINDOW_TILES; i <= home.i + WINDOW_TILES; i++) {
      if (source === null) ground.addTile(flatWalkTile(i, j))
      else ground.addTile(source.tiles.get(tileName(i, j)) ?? emptyWalkTile(i, j))
    }
  }
  const bounds = {
    x0: (home.i - WINDOW_TILES) * TILE + EDGE_INSET_M, x1: (home.i + WINDOW_TILES + 1) * TILE - EDGE_INSET_M,
    z0: (home.j - WINDOW_TILES) * TILE + EDGE_INSET_M, z1: (home.j + WINDOW_TILES + 1) * TILE - EDGE_INSET_M,
  }
  return { ground, bounds, spawn }
}
