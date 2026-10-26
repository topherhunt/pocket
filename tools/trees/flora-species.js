/**
 * The shipping flora build: per species, how its tree is made and every 128 px texture layer its one
 * draw samples, with where each layer comes from. design/pocket/flora/species.md has the why per species;
 * tmp/flora-review.html renders these. Tile ids name design/pocket/art/flora-tiles/<id>-128.png: the
 * <id>.jpg prompted from tools/concept/flora-tiles.json, made seamless by tools/trees/flora-tiles.mjs.
 *
 * method `paint` (flora-paint.js `paintTier`): a remesh tier (tools/creatures/work/flora-<id>/meshes/<tier>,
 *   meshed from design/pocket/art/flora-mesh/<id>.jpg) repainted. Bark is a tile, or `barkPack: k` keeps
 *   the TRELLIS bake's bark charts repacked into k layers; with no `leaf` every face is bark, so the whole
 *   bake is kept. `foliage` swaps the crown for a generated one.
 * method `proc` (flora-proc.js): built in code; `tiles` maps each part to its tile, or with `painted` to
 *   a layer the builder's own tile painter (flora-export.js PAINTED) draws in code.
 * `fruit`: facing fruit cards (flora-fruit.js), drawn in code, folded into the same draw.
 * Tile lists put the shipping pick first; the rest are alternates the review page offers.
 */

export const FLORA = {
  'oak-trunk-3': {
    biome: 'Forest', method: 'paint', tier: '0-lod3.glb', heightM: 16,
    bark: ['oak-bark-1', 'oak-bark-2'], leaf: ['oak-leaf-1', 'oak-leaf-2'], barkTile: 2.4, leafTile: 3,
    foliage: { tris: 2000, from: 0.45, radius: 2.2, round: 0.4, fold: 1.6, foldScale: 2.2, cell: 0.6, cover: 1.6, tipCover: true, dome: 3 },
  },
  'mangrove-3': {
    biome: 'Swamp', method: 'paint', tier: '0-lod1.glb', heightM: 9,
    bark: ['mangrove-bark-2', 'mangrove-bark-1'], leaf: ['mangrove-leaf-1', 'mangrove-leaf-2'], barkTile: 1, leafTile: 2,
  },
  'strangler-proc': { biome: 'Jungle', method: 'proc', build: 'strangler', image: 'strangler-1', tiles: { bark: 'strangler-vine-1', leaf: 'strangler-leaf-1', vine: 'strangler-vine-2' } },
  'palm-proc': { biome: 'Jungle', method: 'proc', build: 'palm', image: 'palm-1', tiles: { bark: 'palm-bark-1', frond: 'palm-frond-2' } },
  'joshua-proc': { biome: 'Canyon', method: 'proc', build: 'joshua', painted: true, tiles: { bark: 'joshua-bark', leaf: 'joshua-leaf', beard: 'joshua-bark' } },
  'lanternfruit-4': {
    biome: 'Jungle', method: 'paint', tier: '0-lod1.glb', heightM: 4,
    bark: ['lanternfruit-bark-2', 'lanternfruit-bark-1'], leaf: ['lanternfruit-leaf-2', 'lanternfruit-leaf-1'], barkTile: 0.5, leafTile: 0.8,
    fruit: { count: 24 },
  },
  'juniper-2': {
    biome: 'Canyon', method: 'paint', tier: '0-lod1.glb', heightM: 6, barkPack: 4,
    leaf: ['juniper-needle-2', 'juniper-needle-1'], leafTile: 1.2, leafTest: { r: 1.03, b: 1.05, gap: 0.02 },
  },
  'bristlecone-1': {
    biome: 'Snow', method: 'paint', tier: '0-lod1.glb', heightM: 7, barkPack: 4,
    leaf: ['bristlecone-needle-2', 'bristlecone-needle-1'], leafTile: 1.2, leafTest: { r: 0.96, b: 1.06, gap: 0, above: 0.35 },
  },
  // The solid bodies keep their whole TRELLIS bake (no `leaf`), packed like the juniper's bark.
  'drowned-1': { biome: 'Swamp', method: 'paint', tier: '0-lod2.glb', heightM: 10, barkPack: 4 },
  'candelabra-1': { biome: 'Desert', method: 'paint', tier: '0-lod2.glb', heightM: 5, barkPack: 4 },
  'antlerbush-1': { biome: 'Forest', method: 'paint', tier: '0-lod2.glb', heightM: 1.8, barkPack: 4 },
  'gulletwort-3': { biome: 'Swamp', method: 'paint', tier: '0-lod2.glb', heightM: 1.8, barkPack: 4 },
  'mistpuff-1': { biome: 'Swamp', method: 'paint', tier: '0-lod2.glb', heightM: 0.6, barkPack: 2 },
  'snapjaw-1': { biome: 'Jungle', method: 'paint', tier: '0-lod2.glb', heightM: 1.1, barkPack: 4 },
  'saltspire-4': { biome: 'Desert', method: 'paint', tier: '0-lod2.glb', heightM: 0.9, barkPack: 2 },
  'wellbarrel-1': { biome: 'Desert', method: 'paint', tier: '0-lod2.glb', heightM: 2, barkPack: 4 },
  'stonecup-1': { biome: 'Canyon', method: 'paint', tier: '0-lod2.glb', heightM: 0.45, barkPack: 2 },
  'snowcandle-1': { biome: 'Snow', method: 'paint', tier: '0-lod2.glb', heightM: 2.5, barkPack: 4 },
}

/** A species' texture layers in draw order (its `texLayer` indices), each `{ name, from, why }`. */
export function floraLayers(id) {
  const s = FLORA[id]
  if (!s) throw new Error(`flora: no species ${id}`)
  const tile = (t, why) => ({ name: t, from: s.painted ? `painted in code by flora-proc.js ${s.build}Tiles` : `flora-tiles/${t}-128.png`, why })
  if (s.method === 'proc') return Object.entries(s.tiles).map(([part, t]) => tile(t, `${part} part`))
  const layers = s.barkPack
    ? Array.from({ length: s.barkPack }, (_, k) => ({ name: `${id}-bark-${k}`, from: `TRELLIS bake of ${s.tier}, packed by packBark`, why: `bark charts, layer ${k + 1} of ${s.barkPack}` }))
    : [tile(s.bark[0], 'bark, wrapped along each limb')]
  if (s.leaf) layers.push(tile(s.leaf[0], s.foliage ? 'generated crown' : 'leaf faces of the remesh'))
  if (s.fruit) layers.push({ name: `${id}-fruit`, from: 'drawn by flora-fruit.js fruitTexture', why: 'fruit cards, unlit' })
  return layers
}
