// The terrain ground layers a vertex names (design/07-terrain-material.md; not the walk ground, which is ground.js). Each vertex stores four bytes: layer A, layer B, the weight of B (0-255) and its baked light. Three-free, for node and the browser.

/** Tiling ground textures, in array-texture layer order. 'rock' is also what the shader blends in on cliffs, from the normal; 'cobble' and 'path' come from the way overlay, or from vertices in a way's solid core (scripts/bake/ways.mjs); no biome names them. */
export const LAYERS = ['forest', 'jungle', 'swamp', 'cobble', 'canyon', 'snow', 'sand', 'mud', 'path', 'wood', 'rock']
export const LAYER = Object.fromEntries(LAYERS.map((n, i) => [n, i]))
/** Metres one repeat of a layer's tile covers on the ground. */
export const layerMetres = (name) => ({ forest: 2, cobble: 3, path: 2 })[name] ?? 4
/** Normal y at and below which a vertex is cliff: rock fades in from CLIFF_FLAT (45 degrees) down to CLIFF_FULL (50). */
export const CLIFF_FLAT = 0.707
export const CLIFF_FULL = 0.64
/** The fourth ground byte is baked light (ao, sun, cave dark) over this scale. */
export const LIGHT_SCALE = 1.2
/** Half-widths of the ways drawn by the overlay, and the distance a .ways byte spans (scripts/bake/ways.mjs). */
export const ROAD_HALF_M = 1.5
export const PATH_HALF_M = 0.5
export const WAY_RANGE_M = 4
/** How far a dark stone gap in the cobble tile lets the ground show inward of the road's edge. */
export const ROAD_FRAY_M = 0.6
/** Per way kind (0 road, 1 path), metres from the centreline: inside `inner` the overlay covers the ground solidly whatever the tile says, past `outer` it never reaches. The ragged edge lives between them, in the blend shader. */
export const WAY_BAND = [{ inner: 0.85, outer: 1.7 }, { inner: 0.27, outer: 0.95 }]
/** The coarsest LOD the bake cuts along ways, and the coarsest a chunk may hold and still earn the extra draw of two ground programs. Coarser chunks are one blend draw. */
export const SPLIT_LOD = 1
/** Texels per tile edge in a .ways file, 2 bytes each (road, path), 0.5 m a texel. */
export const WAY_TEXELS = 128
/** Weights under this many 255ths count as zero (see snapGround), so a triangle of one layer stays on the cheap path. */
export const W_EPS = 2

const BIOME_LAYER = { forest: 'forest', jungle: 'jungle', swamp: 'swamp', desert: 'sand', canyon: 'canyon', snow: 'snow' }

/** Layer id of a biome's ground. */
export function biomeLayer(biome) {
  const name = BIOME_LAYER[biome]
  if (name === undefined) throw new Error(`ground: no layer for biome ${biome}`)
  return LAYER[name]
}

/** A vertex's stored layers with their weights snapped: layer B's weight under W_EPS of 255 is 0, over 255 - W_EPS is all of it. Returns [A, B, w] with w exactly 0 or 255 when one layer is left. */
export function snapGround(a, b, w255) {
  const w = Math.round(w255)
  if (w < W_EPS || a === b) return [a, a, 0]
  if (w > 255 - W_EPS) return [b, b, 0]
  return [a, b, w]
}

/**
 * Which program a triangle (vertex indices a, b, c into `ground`, 4 bytes a vertex, and `normal`) takes, ways aside: 'rock' when every corner is full cliff, 'ground' when all three corners hold the same single layer and none is cliff, both one fetch; else 'blend' (layer weights and/or cliff weight vary across it).
 */
export function pathOf(ground, normal, a, b, c) {
  if (normal[a * 3 + 1] <= CLIFF_FULL && normal[b * 3 + 1] <= CLIFF_FULL && normal[c * 3 + 1] <= CLIFF_FULL) return 'rock'
  const id = ground[a * 4]
  for (const v of [a, b, c]) {
    if (ground[v * 4 + 2] !== 0 || ground[v * 4] !== id || normal[v * 3 + 1] <= CLIFF_FLAT) return 'blend'
  }
  return 'ground'
}

/** Texture file under public/terrain/ for a layer: painted tiles (design/07-terrain-material.md), the rest from scripts/make-ground-tiles.mjs. */
export const layerFile = (name) => ({ forest: 'forest.webp', cobble: 'cobble.webp', sand: 'sand.webp', path: 'path.webp', rock: 'rock.webp', snow: 'snow.png' })[name] ?? `ground-${name}.png`
