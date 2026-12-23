import * as forest from './forest.js'
import * as highland from './highland.js'
import * as jungle from './jungle.js'
import * as swamp from './swamp.js'
import { pineFacade } from './facade.js'
import { RAGGED_PINE_FACADE } from './pine-ragged-facade.js'
import { SCOTS_PINE_FACADE } from './pine-scots-facade.js'
import { whitened, whitenedFacade } from './snow.js'

const whiteRagged = () => whitened(forest.raggedPine(11)), whiteScots = () => whitened(forest.scotsPine(9))
const tree = (id, biome, name, build, note, more) => ({ id, biome, name, build, note, ...more })

/** Every ragged tree, picked or not (nature.js BIOME_TREES): `build()` gives its one geometry (kit.js), always the same; `tiers` builds its LOD1 and its LOD2, a facade that turns to face her; `snow` marks one painted with snow (snow.js); `discarded` is one Topher turned down; `low` lets its leaves hang to the ground, `giant` gives it 1500 triangles where the rest have 1000, `feet` is how many pieces of solid wood reach the ground where that isn't one. */
export const RAGGED_TREES = [
  tree('pine-ragged', 'forest', 'Ragged pine', () => forest.raggedPine(11), 'Aurora\'s first pine, bough for bough.', { tiers: [() => forest.raggedPine(11, { coarse: true }), () => pineFacade(RAGGED_PINE_FACADE)] }),
  tree('pine-scots', 'forest', 'Scots pine', () => forest.scotsPine(9), 'Aurora\'s second pine: broad pads on bare limbs.', { tiers: [() => forest.scotsPine(9, { coarse: true }), () => pineFacade(SCOTS_PINE_FACADE)] }),
  tree('oak-ragged', 'forest', 'Ragged oak', () => forest.oak(4), 'A broadleaf by the pines\' rules: heaped domes of leaf, sky between the heaps.'),
  tree('oak-copper', 'forest', 'Copper oak', () => forest.oak(12, [5, 0.8, 0.4]), 'The same oak from another seed, in autumn leaf.', { discarded: true }),
  tree('pine-ragged-white', 'snow', 'Ragged pine', whiteRagged, 'The forest\'s pine with snow painted on its boughs\' upper sides by the shader.', { snow: true, tiers: [() => whitened(forest.raggedPine(11, { coarse: true })), () => whitenedFacade(pineFacade(RAGGED_PINE_FACADE), whiteRagged())] }),
  tree('pine-scots-white', 'snow', 'Scots pine', whiteScots, 'The forest\'s pine with snow painted on its boughs\' upper sides by the shader.', { snow: true, tiers: [() => whitened(forest.scotsPine(9, { coarse: true })), () => whitenedFacade(pineFacade(SCOTS_PINE_FACADE), whiteScots())] }),
  tree('bristlecone-bare-a', 'snow', 'Bare bristlecone A', () => highland.bristlecone(3), 'A great twisted bare trunk with a few boughs that will not die.', { discarded: true }),
  tree('bristlecone-bare-b', 'snow', 'Bare bristlecone B', () => highland.bristlecone(8), 'Another seed of the same.', { discarded: true }),
  tree('juniper-old', 'canyon', 'Old juniper', () => highland.juniper(6), 'For the high canyons near snow: a wrung trunk, crooked arms, foliage in clumps at their ends.', { discarded: true }),
  tree('juniper-wind', 'canyon', 'Wind juniper', () => highland.windJuniper(2), 'For the high canyons near snow: laid over by the wind, everything streaming one way.', { discarded: true }),
  tree('juniper-spire', 'canyon', 'Half-dead juniper', () => highland.spireJuniper(4), 'For the high canyons near snow: a bleached spire with one living side.'),
  tree('thorn-knot', 'canyon', 'Thorn knot', () => highland.thornKnot(3), 'Bare crooked canes and thorns, no leaves.', { low: true }),
  tree('thorn-fountain', 'canyon', 'Thorn fountain', () => highland.thornFountain(7), 'Longer canes that arch over.', { low: true, discarded: true }),
  tree('dead-crookback', 'swamp', 'Crookback', () => swamp.crookback(5), 'A bent dead trunk, a curtain of moss under each limb.', { discarded: true }),
  tree('dead-gallows', 'swamp', 'Gallows tree', () => swamp.gallows(3), 'One great arm over the water, its moss nearly touching it.', { discarded: true }),
  tree('dead-hag', 'swamp', 'Hag tree', () => swamp.hag(2), 'A trunk bowed right over, moss for hair.', { discarded: true }),
  tree('dead-cypress', 'swamp', 'Drowned cypress', () => swamp.cypress(4), 'A flaring fluted foot with knees round it, moss in clumps.', { feet: 8, discarded: true }),
  tree('dead-claw', 'swamp', 'Claw tree', () => swamp.claw(6), 'Wholly bare, no moss.', { feet: 2, discarded: true }),
  tree('dead-claw-mossy', 'swamp', 'Claw tree, mossy', () => swamp.claw(6, { mossy: true }), 'One mesh in four states: an instance can hide either half of its moss, or all of it.', { feet: 2 }),
  tree('mangrove-stilt', 'swamp', 'Stilt mangrove', () => swamp.stiltMangrove(3), 'A trunk held clear of the water by a cage of roots.', { feet: 0 }),
  tree('mangrove-wall', 'swamp', 'Mangrove wall', () => swamp.mangroveWall(5), 'An 8 m thicket of crossing roots, made to stand in rows.', { giant: true, feet: 0, discarded: true }),
  tree('mangrove-tangle', 'swamp', 'Dead mangrove tangle', () => swamp.deadTangle(4), 'Only the roots are left, with rags of moss.', { feet: 0, discarded: true }),
  tree('mangrove-walker', 'swamp', 'Walking mangrove', () => swamp.walker(7), 'Huge jointed legs, high enough to walk under.', { feet: 6, discarded: true }),
  tree('jungle-kapok', 'jungle', 'Kapok giant', () => jungle.kapok(4), 'A 21 m emergent on tall buttresses, vines let down from its crown.', { giant: true }),
  tree('jungle-banyan', 'jungle', 'Banyan', () => jungle.banyan(3), 'A low wide roof on a grove of its own hanging roots.', { giant: true }),
  tree('jungle-pagoda', 'jungle', 'Pagoda tree', () => jungle.pagoda(5), 'Flat round tiers of leaves with clear air between.', { discarded: true }),
  tree('jungle-rain', 'jungle', 'Rain tree', () => jungle.rainTree(2), 'A short bole forked into a vase, one thin roof 16 m across.', { discarded: true }),
  tree('jungle-star', 'jungle', 'Star tree', () => jungle.starTree(6), 'Bare candelabra stems, each ending in a huge many-fingered leaf.', { discarded: true }),
  tree('jungle-plantain', 'coast', 'Plantain palm', () => jungle.plantain(3), 'The palm of every shore, sea and oasis alike, but the snow\'s: a fountain of torn paddle leaves.', { low: true }),
]
