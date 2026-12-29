// The foliage's art for the game client: the prop atlas, one geometry per species (flora bank, the tree bank's pine, the ship fern), the shared prop material, and each species' far card photographed into the one SharedCards pool (card-pool.js). Species are `{ id, geometry, height, radius, tris, picture, look? }`; geometry stands on y = 0 at metres, and `look(x, z)` when present gives an instance's proportions and tint. Design: design/pocket/systems/v5-client.md §B Foliage.
import THREE from '../../three-instance.js'
import { buildTextureArray, loadImageLayers } from '../../textures.js'
import { createPropMaterial } from '../../material.js'
import { loadFloraBank, floraCard, bakeFloraCards } from '../../props/flora-bank.js'
import { buildTreeBank } from '../../props/tree-bank.js'
import { buildShipFernTiers } from '../../props/fern-bank.js'
import { ROCK_DEFAULTS, buildRock } from '../../props/rock.js'
import { ENV_TINTS, TINT_GAIN, rockParams } from '../../props/rock-bank.js'
import { photograph } from '../../props/card-cache.js'
import { sharedCardsFor } from './card-pool.js'

/** Pitch of a single card toward an eye above it (v2 flora.js CARD_TILT). */
export const CARD_TILT = 0.5
export const PINE_HEIGHT_M = 14
export const FERN_TIER = 1 // FERN_TIERS index of the near fern mesh

const fill = (n, v) => new Float32Array(n).fill(v)

const BOULDER_WIDTH_M = 1.8
const BOULDER_SPREAD = { x: 0.2, y: 0.35, z: 0.2 } // each axis scales 1 +/- this

/** One boulder's proportions and stone tint, a pure function of where it stands: `{ x, y, z, tint: [r, g, b] }`. */
export function boulderLook(px, pz) {
  const roll = (salt) => { const v = Math.sin(px * 12.9898 + pz * 78.233 + salt) * 43758.5453; return v - Math.floor(v) }
  const axis = (salt, spread) => 1 + spread * (2 * roll(salt) - 1)
  const tints = ENV_TINTS.forest
  return { x: axis(1, BOULDER_SPREAD.x), y: axis(2, BOULDER_SPREAD.y), z: axis(3, BOULDER_SPREAD.z), tint: TINT_GAIN[tints[Math.floor(roll(4) * tints.length)]] }
}

/** A bank geometry made to carry the prop material's whole attribute set. */
function propAttributes(g) {
  const n = g.attributes.position.count
  if (g.getAttribute('color') === undefined) g.setAttribute('color', new THREE.BufferAttribute(fill(n * 3, 1), 3))
  if (g.getAttribute('hem') === undefined) g.setAttribute('hem', new THREE.BufferAttribute(fill(n, 0), 1))
  return g
}

function pineSpecies() {
  const bank = buildTreeBank({ billboard: false })
  const geometry = bank.tiers[0].geometries[0]
  const u = geometry.userData.tree
  const k = PINE_HEIGHT_M / u.height
  geometry.scale(k, k, k)
  geometry.computeBoundingSphere()
  return { id: 'pine', geometry: propAttributes(geometry), height: PINE_HEIGHT_M, radius: u.crownWidth * k / 2 }
}

// The one Aurora boulder (rock-bank.js), 1.8 m across at scale 1; `look` is what varies it, instance by instance.
function boulderSpecies() {
  const geometry = propAttributes(buildRock(rockParams()))
  geometry.scale(BOULDER_WIDTH_M / ROCK_DEFAULTS.size, BOULDER_WIDTH_M / ROCK_DEFAULTS.size, BOULDER_WIDTH_M / ROCK_DEFAULTS.size)
  geometry.computeBoundingBox()
  const b = geometry.boundingBox
  return { id: 'boulder', geometry, height: b.max.y, radius: Math.max(b.max.x, b.max.z), look: boulderLook }
}

/** The ship fern: `{ id, geometry, height, radius }`. */
export function fernSpecies() {
  const { tiers } = buildShipFernTiers()
  const geometry = propAttributes(tiers[FERN_TIER].geometry)
  geometry.computeBoundingBox()
  const b = geometry.boundingBox
  return { id: 'fern', geometry, height: b.max.y, radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) }
}

/**
 * Loads the atlas and every species, then claims and photographs one card picture per species. Needs the live renderer for the bake (a load-time hitch, once). Resolves `{ material, species: Map id -> species, cards }`.
 */
export async function loadFoliageArt({ renderer, scene, lighting = null }) {
  const atlas = buildTextureArray()
  await loadImageLayers(atlas)
  const species = new Map()
  for (const s of await loadFloraBank()) species.set(s.id, { id: s.id, geometry: propAttributes(s.geometry), height: s.height, radius: s.radius })
  for (const s of [pineSpecies(), fernSpecies(), boulderSpecies()]) species.set(s.id, s)
  for (const s of species.values()) s.tris = s.geometry.index.count / 3
  const cards = sharedCardsFor(scene)
  const list = [...species.values()]
  for (const s of list) s.picture = cards.addPicture({ ...floraCard(s), tilt: CARD_TILT })
  for (const s of list) {
    const [{ pixels }] = photograph(`flora/${s.id}`, () => bakeFloraCards(renderer, atlas, [s]))
    cards.setPixels(s.picture, pixels)
  }
  const material = createPropMaterial(atlas, { vertexColors: true })
  if (lighting !== null) lighting.patch(material, { mode: 'vertex', cacheKey: 'game-foliage' })
  return { material, species, cards, atlas }
}
