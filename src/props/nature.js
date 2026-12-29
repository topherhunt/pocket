import THREE from '../three-instance.js'
import { TEX_SIZE } from '../textures.js'
import { buildDeadwoodBank } from './deadwood-bank.js'
import { DEADWOOD_TINT } from './deadwood.js'
import { buildShipFernTiers } from './fern-bank.js'
import { buildGrassBank } from './grass-bank.js'
import { MUSHROOM_NAMES, buildMushroomBank } from './mushroom-bank.js'
import { RAGGED_TREES } from './ragged/index.js'
import { ENV_TINTS, TINT_GAIN, capParams, rockParams } from './rock-bank.js'
import { ROCK_DEFAULTS, buildRock } from './rock.js'

// Every plant, rock and other natural thing that is no GLB, as models.html lists it (tools/assets/index.mjs) and draws it (src/models-nature.js). Runs in node and the browser.

// The flora bank's species (public/flora/): Topher's verdict on each is its kind. A discarded one is kept only for its contours; none may be planted in the game he is building.
const FLORA = {
  'palm-proc': ['discarded', 'tree', 'Palm'],
  'joshua-proc': ['tree', 'tree', 'Joshua tree'],
  'drowned-1': ['discarded', 'tree', 'Drowned tree'],
  'candelabra-1': ['tree', 'tree', 'Candelabra cactus'],
  'wellbarrel-1': ['tree', 'tree', 'Wellbarrel'],
  'stonecup-1': ['tree', 'tree', 'Stonecup'],
  'gulletwort-3': ['nature', 'plant', 'Gulletwort'],
  'snapjaw-1': ['nature', 'plant', 'Snapjaw'],
  'trumpetbloom-1': ['nature', 'plant', 'Trumpetbloom'],
  'flamebract-1': ['nature', 'plant', 'Flamebract'],
  'fiddlecrown-1': ['nature', 'plant', 'Fiddlecrown'],
  'stripeleaf-1': ['nature', 'plant', 'Stripeleaf'],
  'padlily-1': ['nature', 'plant', 'Padlily'],
  'mangrove-3': ['discarded', 'tree', 'Mangrove'],
  'strangler-proc': ['discarded', 'tree', 'Strangler fig'],
  'lanternfruit-4': ['discarded', 'tree', 'Lanternfruit'],
  'juniper-2': ['discarded', 'tree', 'Juniper'],
  'bristlecone-1': ['discarded', 'tree', 'Bristlecone'],
  'oak-proc': ['discarded', 'tree', 'Oak'],
  'antlerbush-1': ['discarded', 'plant', 'Antlerbush'],
  'mistpuff-1': ['discarded', 'plant', 'Mistpuff'],
  'snowcandle-1': ['discarded', 'plant', 'Snowcandle'],
  'saltspire-4': ['discarded', 'tree', 'Saltspire'],
}

/** The trees Topher picked for each biome (design/pocket/00-requirements.md "The trees of each biome"). The desert's claw trees are all in the mossless state, the swamp's an even mix of the four (ragged/moss.js). The coast's stands on every biome's shore but the snow's, and round the desert's oases. */
export const BIOME_TREES = {
  desert: ['candelabra-1', 'dead-claw-mossy'],
  canyon: ['joshua-proc', 'juniper-spire'],
  forest: ['oak-ragged', 'pine-ragged', 'pine-scots'],
  jungle: ['jungle-banyan', 'jungle-kapok'],
  snow: ['pine-ragged-white', 'pine-scots-white'],
  swamp: ['dead-claw-mossy', 'mangrove-stilt'],
  coast: ['jungle-plantain'],
}
/** The bushes of each biome, which are worked out live as she walks (src/content/cover.js), not baked with the trees. */
export const BIOME_BUSHES = { desert: ['thorn-knot'], canyon: ['thorn-knot'] }
/** How large each picked tree is planted, as [least, most] times the size it is built (design/pocket/00-requirements.md "How large the trees are"). */
export const TREE_SCALE = {
  'candelabra-1': [0.8, 1.25],
  'dead-claw-mossy': [0.8, 1.2],
  'joshua-proc': [0.7, 1],
  'juniper-spire': [0.85, 1.3],
  'oak-ragged': [1.4, 1.75],
  'pine-ragged': [0.85, 1.2],
  'pine-scots': [0.85, 1.2],
  'pine-ragged-white': [0.55, 1.5],
  'pine-scots-white': [0.55, 1.5],
  'jungle-banyan': [0.85, 2.4],
  'jungle-kapok': [0.65, 1.15],
  'mangrove-stilt': [0.8, 1.25],
  'jungle-plantain': [0.85, 1.25],
}
export const BUSH_SCALE = { 'thorn-knot': [0.45, 0.65] }
/** How much brighter each picked tree's or bush's far card is photographed, so it is as bright as its mesh over the day and all round the sun; scripts/check-tree-cards-browser.mjs measures it. A white pine takes its green twin's: seen from the ground its card shows more snow than its mesh, and dimming that would only grey the snow. */
export const CARD_GAIN = {
  'candelabra-1': 1.47,
  'thorn-knot': 1.34,
  'dead-claw-mossy': 1.17,
  'joshua-proc': 1.07,
  'juniper-spire': 1.13,
  'oak-ragged': 0.875,
  'pine-ragged': 0.79,
  'pine-scots': 0.745,
  'pine-ragged-white': 0.79,
  'pine-scots-white': 0.745,
  'jungle-banyan': 0.93,
  'jungle-kapok': 0.82,
  'mangrove-stilt': 0.96,
  'jungle-plantain': 0.86,
}

const BUSHES = new Set(Object.values(BIOME_BUSHES).flat())
const picked = (id) => Object.keys(BIOME_TREES).filter((biome) => BIOME_TREES[biome].includes(id) || BIOME_BUSHES[biome]?.includes(id))

const BOULDER_M = 1.8 // as foliage-art.js stands them

const tinted = (g, rgb) => g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => rgb).flat(), 3))
const scaled = (g, k) => g.scale(k, k, k)
const rock = (params) => tinted(scaled(buildRock(params), BOULDER_M / ROCK_DEFAULTS.size), TINT_GAIN[ENV_TINTS.forest[0]])
const deadwood = (i) => tinted(buildDeadwoodBank({ billboard: false }).tiers[0].geometries[i], new THREE.Color(DEADWOOD_TINT).toArray())
const coded = (id, set, biome, name, file, build, note, card = false) => ({ id, kind: 'nature', stage: 'shipped', set, biome, name, files: [`src/props/${file}`], build, note, card })

const CODED = [
  coded('fern', 'plant', 'forest', 'Fern', 'fern-bank.js', () => buildShipFernTiers().tiers[1].geometry, null, true),
  coded('grass-tuft', 'plant', 'forest', 'Grass tuft', 'grass-bank.js', () => buildGrassBank().tiers[0].geometry, null),
  ...MUSHROOM_NAMES.map((name, i) => coded(`mushroom-${name.replace(/ /g, '-')}`, 'mushroom', 'forest', name.replace(/^./, (c) => c.toUpperCase()), 'mushroom-bank.js', () => buildMushroomBank().tiers[0].geometries[i], null)),
  coded('boulder', 'rock', null, 'Boulder', 'rock-bank.js', () => rock(rockParams()), 'One shape; each one placed takes its own proportions and tint.', true),
  coded('rock-slab', 'rock', null, 'Rock slab', 'rock-bank.js', () => rock(capParams()), 'The flat rock that caps cliff tops.'),
  coded('log-oak', 'deadwood', 'forest', 'Oak log', 'deadwood-bank.js', () => deadwood(0), null),
  coded('stump-oak', 'deadwood', 'forest', 'Broken oak trunk', 'deadwood-bank.js', () => deadwood(1), null),
]

const RAGGED_FILES = ['facade', 'forest', 'highland', 'index', 'jungle', 'kit', 'limb', 'moss', 'parts', 'pine-ragged-facade', 'pine-scots-facade', 'snow', 'swamp', 'zip'].map((f) => `src/props/ragged/${f}.js`)
const RAGGED = RAGGED_TREES.map((t) => ({ id: t.id, kind: t.discarded ? 'discarded' : BUSHES.has(t.id) ? 'nature' : 'tree', stage: picked(t.id).length ? 'picked' : 'candidate', set: BUSHES.has(t.id) ? 'bush' : 'tree', biome: t.biome, name: t.name, files: RAGGED_FILES, build: t.build, tiers: t.tiers, note: t.note, card: true }))

const BUILT = new Map([...CODED, ...RAGGED].map((t) => [t.id, t]))

/** A code-built one's geometry at mesh tier `lod`, carrying every attribute the prop material reads. */
export function buildNature(id, lod = 0) {
  const t = BUILT.get(id)
  if (!t) throw new Error(`nature: nothing here builds "${id}"`)
  if (lod && !t.tiers?.[lod - 1]) throw new Error(`nature: ${id} has no LOD${lod}`)
  const g = lod ? t.tiers[lod - 1]() : t.build(), n = g.attributes.position.count
  if (!g.getAttribute('color')) tinted(g, [1, 1, 1])
  if (!g.getAttribute('hem')) g.setAttribute('hem', new THREE.Float32BufferAttribute(n, 1))
  g.computeBoundingBox()
  return g
}

let sizes = null // code-built id -> { tris, heightM }, measured once
const measured = () => sizes ??= new Map([...BUILT].map(([id, t]) => {
  const g = buildNature(id), b = g.boundingBox
  return [id, { tris: (g.index ?? g.attributes.position).count / 3, heightM: t.set === 'tree' ? b.max.y : b.max.y - Math.min(0, b.min.y) }]
}))

// A tree's name leads with its biome, so a list sorted by name groups them.
const named = ({ set, biome, name }) => (set === 'tree' ? `${biome[0].toUpperCase()}${biome.slice(1)} - ${name}` : name)

/** Every one as `{ id, kind, stage, set, biome, name, note, card, picked, lods, tris, heightM, texPx, files, mesh }`, `lods` how many mesh tiers it has, `picked` the biomes it is picked for, `files` what its picture is made from and `mesh` its adaptive build's stamp or null; `flora` is public/flora/flora.json. */
export function natureList(flora) {
  const lost = Object.keys(FLORA).filter((id) => !flora[id])
  if (lost.length) throw new Error(`nature: flora.json has no ${lost.join(', ')}`)
  const bank = Object.entries(flora).map(([id, m]) => {
    if (!FLORA[id]) throw new Error(`nature: ${id} is in flora.json but nature.js FLORA gives it no kind`)
    const [kind, set, name] = FLORA[id]
    return { id, kind, stage: kind === 'discarded' ? 'candidate' : 'shipped', set, biome: m.biome.toLowerCase(), name, note: null, card: true, lods: 1, tris: m.indices / 3, heightM: m.height, files: [`public/flora/${id}.bin`, ...m.layers.map((_, k) => `public/flora/${id}-${k}.webp`)], mesh: m.mesh ?? null }
  })
  const code = [...BUILT.values()].map(({ build, tiers = [], ...t }) => ({ ...t, lods: 1 + tiers.length, ...measured().get(t.id), mesh: null }))
  return [...bank, ...code].map((t) => ({ ...t, name: named(t), picked: picked(t.id), files: [...t.files, 'src/models-nature.js'], texPx: TEX_SIZE }))
}
