// The terrain ground layers a vertex names (design/07-terrain-material.md; not the walk ground, which is ground.js). Each vertex stores three bytes: layer A, layer B and the weight of B (0-255). Three-free, for node and the browser.

/** Tiling ground textures, in array-texture layer order; public/terrain/ground-<name>.png each. 'rock' is also what the shader blends in on cliffs, from the normal. */
export const LAYERS = ['forest', 'jungle', 'swamp', 'desert', 'canyon', 'snow', 'sand', 'mud', 'path', 'wood', 'rock']
export const LAYER = Object.fromEntries(LAYERS.map((n, i) => [n, i]))
/** Edge of a ground tile in metres; a power of two dividing the 64 m tile so chunk-local UVs meet across chunks. */
export const TILE_M = 4
/** Normal y at and below which a vertex is cliff: rock fades in from CLIFF_FLAT down to CLIFF_FULL. */
export const CLIFF_FLAT = 0.78
export const CLIFF_FULL = 0.7
/** Weights under this many 255ths count as zero (see snapGround), so a triangle of one layer stays on the cheap path. */
export const W_EPS = 2

const BIOMES = ['forest', 'jungle', 'swamp', 'desert', 'canyon', 'snow']

/** Layer id of a biome's ground. */
export function biomeLayer(biome) {
  const id = LAYER[biome]
  if (id === undefined || !BIOMES.includes(biome)) throw new Error(`ground: no layer for biome ${biome}`)
  return id
}

/** A vertex's stored layers with their weights snapped: layer B's weight under W_EPS of 255 is 0, over 255 - W_EPS is all of it. Returns [A, B, w] with w exactly 0 or 255 when one layer is left. */
export function snapGround(a, b, w255) {
  const w = Math.round(w255)
  if (w < W_EPS || a === b) return [a, a, 0]
  if (w > 255 - W_EPS) return [b, b, 0]
  return [a, b, w]
}

/**
 * Which shader path a triangle (vertex indices a, b, c into `ground` and `normal`) takes: 'rock' when every corner is full cliff (rock only, no ground fetch), 'ground' when all three corners hold the same single layer and none is cliff (one fetch), else 'blend' (the dear branch: layer weights and/or cliff weight vary across it).
 */
export function pathOf(ground, normal, a, b, c) {
  if (normal[a * 3 + 1] <= CLIFF_FULL && normal[b * 3 + 1] <= CLIFF_FULL && normal[c * 3 + 1] <= CLIFF_FULL) return 'rock'
  const id = ground[a * 3]
  for (const v of [a, b, c]) {
    if (ground[v * 3 + 2] !== 0 || ground[v * 3] !== id || normal[v * 3 + 1] <= CLIFF_FLAT) return 'blend'
  }
  return 'ground'
}

/** Texture file under public/terrain/ for a layer: two reuse older tiles, the rest come from scripts/make-ground-tiles.mjs. */
export const layerFile = (name) => ({ forest: 'grass.png', snow: 'snow.png' })[name] ?? `ground-${name}.png`
