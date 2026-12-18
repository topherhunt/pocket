/**
 * The shipping flora build: per species, how its tree is made and every 128 px texture layer its one
 * draw samples, with where each layer comes from. design/pocket/flora/species.md has the why per species;
 * tmp/flora-review.html renders these. Tile ids name design/pocket/art/flora-tiles/<id>-128.png: the
 * <id>.jpg prompted from tools/concept/flora-tiles.json, made seamless by tools/trees/flora-tiles.mjs.
 *
 * method `paint` (flora-paint.js `paintTier`): a generated mesh (design/pocket/art/flora-mesh/<id>.jpg through
 *   TRELLIS, tools/trees/flora-mesh.mjs) built by tools/mesh/adaptive/build.mjs <id> to `tris` triangles and a
 *   PLANT_TEX map laid out as PLANT_PAGES x PLANT_PAGES pages, then repainted. Bark is a tile, or with no `bark`
 *   the built map's pages, each one layer; with no `leaf` every face is bark, so the whole map is kept.
 *   `foliage` swaps the crown for a generated one.
 * method `proc` (flora-proc.js, flora-oak.js): built in code; `tiles` maps each part to its tile, with `trees`
 *   to public/trees/<name>.png instead, or with `painted` to a layer the builder's own tile painter
 *   (flora-export.js PAINTED) draws in code. `cutout` parts keep their alpha; every other layer is made opaque.
 * `fruit`: facing fruit cards (flora-fruit.js), drawn in code, folded into the same draw.
 * Tile lists put the shipping pick first; the rest are alternates the review page offers.
 */

/** A generated plant's built map, and the pages along each side it is cut into, each a LAYER_PX flora layer. */
export const PLANT_TEX = 256, PLANT_PAGES = 2

export const FLORA = {
  'oak-proc': { biome: 'Forest', method: 'proc', build: 'oak', tiles: { bark: 'bark_oak_lab', leaf: 'oak_lab_leaves' }, trees: true, cutout: ['leaf'] },
  'mangrove-3': {
    biome: 'Swamp', method: 'paint', tris: 4000, heightM: 9,
    bark: ['mangrove-bark-2', 'mangrove-bark-1'], leaf: ['mangrove-leaf-1', 'mangrove-leaf-2'], barkTile: 1, leafTile: 2,
  },
  'strangler-proc': { biome: 'Jungle', method: 'proc', build: 'strangler', image: 'strangler-1', tiles: { bark: 'strangler-vine-1', leaf: 'strangler-leaf-1', vine: 'strangler-vine-2' } },
  'palm-proc': { biome: 'Jungle', method: 'proc', build: 'palm', image: 'palm-1', tiles: { bark: 'palm-bark-1', frond: 'palm-frond-2' } },
  'joshua-proc': { biome: 'Canyon', method: 'proc', build: 'joshua', painted: true, tiles: { bark: 'joshua-bark', leaf: 'joshua-leaf', beard: 'joshua-bark' } },
  'lanternfruit-4': {
    biome: 'Jungle', method: 'paint', tris: 2000, heightM: 4,
    bark: ['lanternfruit-bark-2', 'lanternfruit-bark-1'], leaf: ['lanternfruit-leaf-2', 'lanternfruit-leaf-1'], barkTile: 0.5, leafTile: 0.8,
    fruit: { count: 24 },
  },
  'juniper-2': {
    biome: 'Canyon', method: 'paint', tris: 4000, heightM: 6,
    leaf: ['juniper-needle-2', 'juniper-needle-1'], leafTile: 1.2, leafTest: { r: 1.03, b: 1.05, gap: 0.02 },
  },
  'bristlecone-1': {
    biome: 'Snow', method: 'paint', tris: 4000, heightM: 7,
    leaf: ['bristlecone-needle-2', 'bristlecone-needle-1'], leafTile: 1.2, leafTest: { r: 0.96, b: 1.06, gap: 0, above: 0.35 },
  },
  // The solid bodies keep their whole built map (no `leaf`).
  'drowned-1': { biome: 'Swamp', method: 'paint', tris: 2000, heightM: 10 },
  'candelabra-1': { biome: 'Desert', method: 'paint', tris: 2000, heightM: 5 },
  'antlerbush-1': { biome: 'Forest', method: 'paint', tris: 1000, heightM: 1.8 },
  'gulletwort-3': { biome: 'Swamp', method: 'paint', tris: 1000, heightM: 1.8 },
  'mistpuff-1': { biome: 'Swamp', method: 'paint', tris: 1000, heightM: 0.6 },
  'snapjaw-1': { biome: 'Jungle', method: 'paint', tris: 1000, heightM: 1.1 },
  'saltspire-4': { biome: 'Desert', method: 'paint', tris: 1000, heightM: 0.9 },
  'wellbarrel-1': { biome: 'Desert', method: 'paint', tris: 1000, heightM: 2 },
  'stonecup-1': { biome: 'Canyon', method: 'paint', tris: 1000, heightM: 0.45 },
  'snowcandle-1': { biome: 'Snow', method: 'paint', tris: 1000, heightM: 2.5 },
}

/** A species' texture layers in draw order (its `texLayer` indices), each `{ name, from, why }`. */
export function floraLayers(id) {
  const s = FLORA[id]
  if (!s) throw new Error(`flora: no species ${id}`)
  const tile = (t, why) => ({ name: t, from: s.painted ? `painted in code by flora-proc.js ${s.build}Tiles` : s.trees ? `public/trees/${t}.png` : `flora-tiles/${t}-128.png`, why })
  if (s.method === 'proc') return Object.entries(s.tiles).map(([part, t]) => tile(t, `${part} part`))
  const layers = s.bark
    ? [tile(s.bark[0], 'bark, wrapped along each limb')]
    : Array.from({ length: PLANT_PAGES ** 2 }, (_, k) => ({ name: `${id}-page-${k}`, from: 'its built map (tools/mesh/adaptive/build.mjs)', why: `page ${k + 1} of ${PLANT_PAGES ** 2}` }))
  if (s.leaf) layers.push(tile(s.leaf[0], s.foliage ? 'generated crown' : 'leaf faces of the remesh'))
  if (s.fruit) layers.push({ name: `${id}-fruit`, from: 'drawn by flora-fruit.js fruitTexture', why: 'fruit cards, unlit' })
  return layers
}
